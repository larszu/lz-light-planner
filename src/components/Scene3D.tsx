import React, { useRef, useState, useEffect, useImperativeHandle, forwardRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { erzeugeDunstStrahl, erzeugeMensch, erzeugeSitze, istSitzend, kelvinZuFarbe, ladePersonModell, tiefsterPunkt, wendeSitzposeAn, Himmel, SZENEN_ZEIT } from '../avplan/scene3d';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { PlacedFixture, Person, StageElement, Truss, Wall, Ceiling, FloorPlan, Layers, CameraView, FloorMaterial, SunSettings } from '../types';
import { computeHeatMap, surfaceLux, sunSurfaceLux, luxToColor, luxToColorTarget, effectiveFieldAngleDeg, peakCandela } from '../core/lightCalc';
import { getBeamColorHex } from '../core/colorTemp';
import { sampleWall, isCurved, pointInPolygon, wallSegments, normalizedWindows, type NormWindow } from '../core/geometry';
import { floorPreset, wallPreset, surfaceCanvas, DEFAULT_FLOOR, backdrop as backdropOf, TECH_BACKDROP, type Backdrop, type BackdropId, type SurfacePreset } from '../core/surfaceTextures';
import { sunInstant, type ResolvedSun } from '../core/sun';
import { EXPOSURE_DEFAULT, LIGHT_K, LUX_PER_UNIT, renderDaylight, renderedDaylightLux } from '../core/daylightRender';
import { PERSON_SCAN_AVAILABLE, figureOf, postureOf } from '../core/personLook';
import { useTranslation } from '../i18n';

// ── Hintergrund-Kuppel ──────────────────────────────────────────────────────
// Ein Verlauf oben → Horizont → unten auf einer Kugel, die der Kamera folgt.
// Vorher war der Hintergrund eine flache Farbe, und der 400-m-Boden endete
// an einer sichtbaren Kante; jetzt laeuft er ueber den Nebel in die
// Horizontfarbe aus.
const DOME_VERT = /* glsl */`
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
const DOME_FRAG = /* glsl */`
  varying vec3 vDir;
  uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uBottom;
  void main() {
    float h = vDir.y;
    vec3 c = h > 0.0
      ? mix(uHorizon, uTop, pow(smoothstep(0.0, 0.85, h), 0.7))
      : mix(uHorizon, uBottom, smoothstep(0.0, 0.25, -h));
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
  }`;

// Kantenlaenge der Himmelsbox; sie folgt der Kamera und muss in camera.far (400) passen.
const SKY_SIZE = 300;
// Bloom: nur ein Hof um die hellsten Stellen; Schwelle hoch, damit Haut nicht gluehen.
const BLOOM_STRENGTH = 0.32;
const BLOOM_THRESHOLD = 0.85;

function applyBackdrop(dome: THREE.Mesh, scene: THREE.Scene, b: Backdrop) {
  const u = (dome.material as THREE.ShaderMaterial).uniforms;
  u.uTop.value.set(b.top);
  u.uHorizon.value.set(b.horizon);
  u.uBottom.value.set(b.bottom);
  const fog = scene.fog as THREE.Fog | null;
  if (fog) { fog.color.set(b.horizon); fog.near = b.fogNear; fog.far = b.fogFar; }
  scene.background = new THREE.Color(b.horizon);
}

// Personen-Modell und Sitzpose kommen aus @avplan/scene3d (ADR-015); dort
// stehen auch die Gruende (XHR fuer file://, Texturlader fuer Electron,
// Ruhepose statt T-Pose, kein eingebackenes Leuchten).
interface PersonModel { scene: THREE.Group; height: number; minY: number }

// Idle motion of the built people; still when the system asks for reduced motion.
const IDLE_MOTION = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1;

function loadPersonModel(): Promise<PersonModel> {
  // Die mitgelieferte Figur traegt ein Scherz-Accessoire (Rentier-Brille mit
  // Nase und Geweih) in einem einzigen Mesh — vor dem Messen der Hoehe weg.
  return ladePersonModell(`${import.meta.env.BASE_URL}models/person.glb`, { entfernen: /glasses/i, umgebung: 1.15 })
    .then((m) => ({ scene: m.szene, height: m.hoehe, minY: m.minY }));
}

export interface Scene3DHandle {
  screenshot: () => string | null;
  getCanvas: () => HTMLCanvasElement | null;
  lookThroughCamera: (cam: ViewPoint) => void;
  /** Groesse des Bilds im Fenster in Pixeln und die groesste Kante, die die Grafikkarte rendert. */
  imageLimits: () => { width: number; height: number; max: number } | null;
  /**
   * Rendert ein Bild in der gewuenschten Groesse, auf Wunsch durch eine andere
   * Kamera. Die Ansicht im Fenster bleibt danach, wie sie war. `null`, wenn die
   * Grafikkarte die Groesse nicht hergibt.
   */
  renderImage: (width: number, height: number, through?: ViewPoint) => HTMLCanvasElement | null;
}

export interface ViewPoint { x: number; y: number; height: number; aimX: number; aimY: number; fov: number }

/** Eine gesetzte Kamera schaut knapp ueber den Boden an ihrem Zielpunkt. */
const AIM_HEIGHT = 0.9;

/** Hintergrund, Sterne und Mond folgen der Kamera, sonst liefe man aus ihnen heraus. */
function skyTo(
  dome: THREE.Object3D,
  sky: { h: { himmel: THREE.Object3D; sterne: THREE.Object3D; mondScheibe: THREE.Object3D }; mond: THREE.Vector3 } | null,
  at: THREE.Vector3,
): void {
  dome.position.copy(at);
  if (!sky) return;
  sky.h.himmel.position.copy(at);
  sky.h.sterne.position.copy(at);
  sky.h.mondScheibe.position.copy(sky.mond).multiplyScalar(SKY_SIZE * 0.4).add(at);
}

// ── Floor / wall finishes (Render view) ──────────────────────────────────────
// Procedural tile textures are expensive-ish to draw, so cache the resulting
// THREE.Texture by preset+colour. Shared across all mounts/instances.
const surfaceTexCache = new Map<string, THREE.Texture>();
// `repeat` is baked into the cache key so the floor (repeat = 400 / tile, mapped
// via the plane's 0..1 UVs) and the walls (repeat = 1, tiling baked into the
// wall UVs) get independent cached textures and never fight over `.repeat`.
function surfaceTexture<Id extends string>(preset: SurfacePreset<Id>, color: string, repeat: number): THREE.Texture | null {
  if (!preset.draw) return null;
  const key = `${preset.id}|${color}|${repeat.toFixed(3)}`;
  let tex = surfaceTexCache.get(key) ?? null;
  if (!tex) {
    const cv = surfaceCanvas(preset, color);
    if (!cv) return null;
    tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8; // keep crisp at grazing floor angles (clamped by GPU)
    tex.repeat.set(repeat, repeat);
    surfaceTexCache.set(key, tex);
  }
  return tex;
}

// Apply the chosen floor finish to the persistent ground mesh. Only the
// realistic (photo) view is textured; plain 3D keeps the dark schematic floor
// so the helper grid and objects stay readable.
function applyFloorMaterial(ground: THREE.Mesh, floor: FloorMaterial, photo: boolean) {
  const m = ground.material as THREE.MeshStandardMaterial;
  if (!photo) {
    m.map = null; m.color.set('#1c2030'); m.roughness = 0.92;
  } else {
    const preset = floorPreset(floor.preset);
    const tex = surfaceTexture(preset, floor.color, 400 / preset.tileMeters); // plane is 400 m across
    if (tex) {
      m.map = tex; m.color.set('#ffffff'); // the tinted texture carries the colour
    } else {
      m.map = null; m.color.set(floor.color);
    }
    m.roughness = preset.roughness;
  }
  m.needsUpdate = true;
}

interface Props {
  /** Hintergrund der Render-Ansicht; die technische 3D-Ansicht hat ihren eigenen. */
  backdrop?: BackdropId;
  /** Render people from the GLB scan instead of the built figures. */
  personScan?: boolean;
  /** Raw sun settings: the sky needs place and time also at night. */
  sunSettings?: SunSettings;
  fixtures: PlacedFixture[];
  persons: Person[];
  stageElements: StageElement[];
  trusses: Truss[];
  walls: Wall[];
  ceilings: Ceiling[];
  floorPlan: FloorPlan | null;
  layers: Layers;
  cameras: CameraView[];
  selectedIds: Set<string>;
  showHeatMap: boolean;
  heatMapScale: number;
  heatMapTarget: number;
  photoMode: boolean;
  exposure: number;
  haze: number;
  showBeams: boolean;
  ambience: number;
  floor: FloorMaterial;
  sun: ResolvedSun | null;
  onSelect: (id: string | null, ctrlKey?: boolean) => void;
  onHoverLux?: (lux: number | null) => void;
}

const Scene3D = forwardRef<Scene3DHandle, Props>(({ fixtures, persons, stageElements, trusses, walls, ceilings, floorPlan, layers, cameras, selectedIds, showHeatMap, heatMapScale, heatMapTarget, photoMode, exposure, haze, showBeams, ambience, floor, sun, onSelect, onHoverLux, backdrop = 'venue', personScan: personScanPref = false, sunSettings }, ref) => {
  const personScan = personScanPref && PERSON_SCAN_AVAILABLE;
  const containerRef = useRef<HTMLDivElement>(null);
  const { t } = useTranslation();
  // Warum die Ansicht leer ist — falls sie leer ist. Siehe die Begruendung am
  // Renderer weiter unten.
  const [fehler, setFehler] = useState<string | null>(null);
  const sceneRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    controls: OrbitControls;
    animId: number;
    composer: EffectComposer;
    bloom: UnrealBloomPass;
    ambient: THREE.AmbientLight;
    hemi: THREE.HemisphereLight;
    dir: THREE.DirectionalLight;
    sun: THREE.DirectionalLight;
    grid: THREE.GridHelper;
    ground: THREE.Mesh;
    env: THREE.Texture;
    pmrem: THREE.PMREMGenerator;
    dome: THREE.Mesh;
  } | null>(null);
  // Whether the camera has been framed to the content yet (once per mount).
  const framedRef = useRef(false);
  // Photo-realism flags read by the animation loop without re-creating it.
  const photoModeRef = useRef(photoMode);
  const exposureRef = useRef(exposure);
  const ambienceRef = useRef(ambience);
  ambienceRef.current = ambience;
  // Current lit fixtures + hover callback, read by the (once-built) pointer
  // handler so the live lux readout always uses fresh data.
  const litRef = useRef<PlacedFixture[]>([]);
  const daylightRef = useRef<{ sun: ResolvedSun | null; walls: Wall[]; ceilings: Ceiling[] }>({ sun: null, walls: [], ceilings: [] });
  daylightRef.current = { sun, walls, ceilings };
  const himmelRef = useRef<{ h: Himmel; mond: THREE.Vector3 } | null>(null);
  const boundsRef = useRef({ center: new THREE.Vector3(), size: 40 });
  const onHoverLuxRef = useRef(onHoverLux);
  onHoverLuxRef.current = onHoverLux;
  // Real human model for the photo view (lazy-loaded on first use).
  const [personModel, setPersonModel] = React.useState<PersonModel | null>(null);
  useEffect(() => {
    // Load the real human only for the photo view (plain 3D / heat-map use the
    // simple stand-in figure, so the heavy GLB isn't needed there).
    if (photoMode && personScan && !personModel) loadPersonModel().then(setPersonModel).catch(() => { /* keep fallback */ });
  }, [photoMode, personScan, personModel]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    framedRef.current = false; // a fresh scene/camera needs framing again

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(TECH_BACKDROP.horizon, TECH_BACKDROP.fogNear, TECH_BACKDROP.fogFar);
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(150, 48, 24),
      new THREE.ShaderMaterial({
        uniforms: { uTop: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uBottom: { value: new THREE.Color() } },
        vertexShader: DOME_VERT, fragmentShader: DOME_FRAG,
        side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
      }),
    );
    dome.renderOrder = -1;
    dome.userData = { noPick: true };
    scene.add(dome);
    applyBackdrop(dome, scene, TECH_BACKDROP);

    const camera = new THREE.PerspectiveCamera(50, container.clientWidth / container.clientHeight, 0.1, 400);
    camera.position.set(15, 15, 15);
    camera.lookAt(0, 0, 0);

    // Wenn hier nichts zu sehen ist, soll DASTEHEN, warum.
    //
    // Nutzer-Meldung 2026-09-09: „3d und render geht in GitHub pages nicht".
    // Der gebaute Stand wurde daraufhin in einem echten Browser unter einem
    // /light-planner/-Unterpfad vermessen — 3D und Render liefen, das Modell
    // kam mit HTTP 200, keine Fehler in der Konsole. Der Fehler liess sich
    // also nicht nachstellen, und genau das ist der Punkt: WENN WebGL beim
    // Nutzer nicht zu haben ist (abgeschaltet, keine GPU, Richtlinie, ein
    // verlorener Kontext nach einem Treiber-Reset), dann warf diese Zeile
    // eine Ausnahme in einen useEffect — die Ansicht blieb schwarz und sagte
    // kein Wort. „Geht nicht" ohne Grund ist nicht diagnostizierbar, weder
    // fuer den Nutzer noch fuer den naechsten Bericht.
    //
    // Es wird hier NICHTS ersetzt oder vorgetaeuscht: ohne WebGL gibt es
    // keine 3D-Ansicht. Es steht nur der Grund da statt einer leeren Flaeche.
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    } catch (e) {
      setFehler(e instanceof Error ? e.message : String(e));
      return;
    }
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.target.set(10, 0, 10);
    // Nicht unter den Boden: von unten ist er unsichtbar, und die Szene
    // schwebt dann ohne Halt im Hintergrund.
    controls.maxPolarAngle = Math.PI * 0.495;

    // Ground grid (hidden in the photo view)
    const grid = new THREE.GridHelper(60, 60, '#4a5270', '#2c3146');
    scene.add(grid);

    // Ground plane – large so it always reads as a real floor; receives shadows.
    const groundGeo = new THREE.PlaneGeometry(400, 400);
    const groundMat = new THREE.MeshStandardMaterial({ color: '#1c2030', roughness: 0.92, metalness: 0 });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    // Image-based ambient light (the "ambience" the photo view was missing).
    // A pre-filtered RoomEnvironment gives every PBR surface a soft, directional
    // fill so people/objects read with real colour and form instead of turning
    // into black silhouettes outside the spotlight cones. Kept subtle (low
    // environmentIntensity) so the fixtures still dominate and cast the mood.
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    const amb0 = ambienceRef.current;
    scene.environmentIntensity = photoModeRef.current ? amb0 * 0.45 : 0;

    // Lighting. In the render view the fill (hemisphere + ambient + IBL) scales
    // with the user's global "Ambiente" setting, so the floor/scene can be made
    // as bright or as moody as wanted while the fixtures still carry the look.
    const ambient = new THREE.AmbientLight('#7a7a92', photoModeRef.current ? amb0 * 0.18 : 0.5);
    scene.add(ambient);
    const hemi = new THREE.HemisphereLight('#7d8aa0', '#1b1f2a', photoModeRef.current ? amb0 * 1.0 : 0.0);
    scene.add(hemi);
    const dirLight = new THREE.DirectionalLight('#ffffff', photoModeRef.current ? amb0 * 0.18 : 0.3);
    dirLight.position.set(20, 30, 10);
    scene.add(dirLight);

    // Global sun (issue #28). Position/colour/intensity are driven by the
    // resolved sun in a dedicated effect; it stays invisible until enabled.
    const sunLight = new THREE.DirectionalLight('#ffffff', 0);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.camera.near = 1;
    sunLight.shadow.camera.far = 400;
    sunLight.shadow.camera.left = -60;
    sunLight.shadow.camera.right = 60;
    sunLight.shadow.camera.top = 60;
    sunLight.shadow.camera.bottom = -60;
    sunLight.visible = false;
    scene.add(sunLight);
    scene.add(sunLight.target);

    // ── Post-processing chain for the photo view (bloom around bright sources) ──
    // Eigenes Ziel MIT Multisampling: der Composer rendert sonst in ein Ziel
    // ohne Kantenglaettung, und `antialias: true` am Renderer wirkt nur auf den
    // direkten Weg (3D). Die Render-Ansicht hatte deshalb Treppenkanten.
    const composerTarget = new THREE.WebGLRenderTarget(container.clientWidth, container.clientHeight, {
      type: THREE.HalfFloatType,
      samples: 4,
    });
    const composer = new EffectComposer(renderer, composerTarget);
    composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    composer.setSize(container.clientWidth, container.clientHeight);
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(container.clientWidth, container.clientHeight),
      BLOOM_STRENGTH,
      0.4,  // radius
      BLOOM_THRESHOLD,
    );
    composer.addPass(bloom);
    composer.addPass(new OutputPass());

    renderer.toneMapping = photoModeRef.current ? THREE.AgXToneMapping : THREE.NoToneMapping;
    renderer.toneMappingExposure = exposureRef.current;

    const animId = 0;
    sceneRef.current = { scene, camera, renderer, controls, animId, composer, bloom, ambient, hemi, dir: dirLight, sun: sunLight, grid, ground, env, pmrem, dome };

    // ── WASD keyboard movement ──
    const keys: Record<string, boolean> = {};
    const MOVE_SPEED = 0.25;
    const handleKeyDown = (e: KeyboardEvent) => {
      // Only handle when no input/textarea is focused
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      // Space would otherwise scroll / trigger focused buttons
      if (e.key === ' ') e.preventDefault();
      keys[e.key.toLowerCase()] = true;
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      keys[e.key.toLowerCase()] = false;
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    const _forward = new THREE.Vector3();
    const _right = new THREE.Vector3();
    const applyWASD = () => {
      // Forward/back direction (horizontal only, from camera look direction)
      camera.getWorldDirection(_forward);
      _forward.y = 0;
      _forward.normalize();
      // Right direction
      _right.crossVectors(_forward, camera.up).normalize();

      let dx = 0, dz = 0, dy = 0;
      if (keys['w'] || keys['arrowup'])    { dx += _forward.x; dz += _forward.z; }
      if (keys['s'] || keys['arrowdown'])  { dx -= _forward.x; dz -= _forward.z; }
      if (keys['a'] || keys['arrowleft'])  { dx -= _right.x;   dz -= _right.z; }
      if (keys['d'] || keys['arrowright']) { dx += _right.x;   dz += _right.z; }
      if (keys['q'] || keys['pagedown'] || keys['shift']) { dy -= 1; } // runter
      if (keys['e'] || keys['pageup']   || keys[' '])     { dy += 1; } // hoch (Leertaste)

      if (dx !== 0 || dz !== 0 || dy !== 0) {
        const move = new THREE.Vector3(dx, dy, dz).normalize().multiplyScalar(MOVE_SPEED);
        camera.position.add(move);
        controls.target.add(move);
      }
    };

    // The view renders every frame anyway, so the scene clock costs nothing
    // extra; it drives breathing of the built people and the drifting haze.
    const sceneStart = performance.now();
    const animate = () => {
      sceneRef.current!.animId = requestAnimationFrame(animate);
      SZENEN_ZEIT.value = (performance.now() - sceneStart) / 1000;
      applyWASD();
      controls.update();
      skyTo(dome, himmelRef.current, camera.position);
      if (photoModeRef.current) {
        renderer.toneMappingExposure = exposureRef.current;
        composer.render();
      } else {
        renderer.render(scene, camera);
      }
    };
    animate();

    const handleResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
      composer.setSize(container.clientWidth, container.clientHeight);
    };
    const obs = new ResizeObserver(handleResize);
    obs.observe(container);

    // Click handling
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();
    const handleClick = (e: MouseEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(mouse, camera);
      const intersects = raycaster.intersectObjects(scene.children, true);
      let found: string | null = null;
      for (const hit of intersects) {
        let obj: THREE.Object3D | null = hit.object;
        while (obj) {
          if (obj.userData?.selectId) { found = obj.userData.selectId; break; }
          obj = obj.parent;
        }
        if (found) break;
      }
      onSelect(found);
    };
    renderer.domElement.addEventListener('click', handleClick);

    // Live lux readout (like the 2D view): illuminance on whatever real surface
    // is under the cursor — floor, podium top/side, wall or a person — computed
    // with the same engine as the heat-map, at the surface's true height/normal.
    const handlePointerMove = (e: MouseEvent) => {
      const cb = onHoverLuxRef.current;
      if (!cb) return;
      const lit = litRef.current;
      if (!lit.length && !daylightRef.current.sun) { cb(null); return; }
      const rect = renderer.domElement.getBoundingClientRect();
      mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(mouse, camera);
      const hits = raycaster.intersectObjects(scene.children, true);
      let hit: THREE.Intersection | null = null;
      for (const h of hits) {
        if (!(h.object as THREE.Mesh).isMesh) continue; // skip lines/sprites
        if (h.object.userData?.noPick) continue;         // skip overlays/beams/heat plane
        if (!h.face) continue;                            // need a surface normal
        hit = h; break;
      }
      if (!hit) { cb(null); return; }
      const p = hit.point;
      const n = hit.face!.normal.clone().transformDirection(hit.object.matrixWorld).normalize();
      // three world (x, yUp, z) + normal → plan space (x, z, height) for surfaceLux.
      const d = daylightRef.current;
      const day = d.sun ? sunSurfaceLux(d.sun, d.walls, d.ceilings, p.x, p.z, p.y, n.x, n.z, n.y) : 0;
      cb(Math.max(0, surfaceLux(lit, p.x, p.z, p.y, n.x, n.z, n.y, false) + day));
    };
    const handlePointerLeave = () => onHoverLuxRef.current?.(null);
    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerleave', handlePointerLeave);

    // Ein verlorener Kontext (Treiber-Reset, GPU-Wechsel, zu viele Kontexte im
    // Browser) hinterlaesst ein eingefrorenes schwarzes Bild — das sieht aus
    // wie „3D geht nicht", ohne dass irgendwo etwas dazu stuende.
    // `preventDefault()` ist die Bedingung dafuer, dass der Browser den
    // Kontext ueberhaupt wiederherstellen DARF; ohne den Aufruf bleibt es
    // schwarz, auch wenn der Grund laengst weg ist.
    const kontextVerloren = (e: Event) => {
      e.preventDefault();
      setFehler('__WEBGL_KONTEXT_VERLOREN__');
    };
    const kontextZurueck = () => setFehler(null);
    renderer.domElement.addEventListener('webglcontextlost', kontextVerloren);
    renderer.domElement.addEventListener('webglcontextrestored', kontextZurueck);

    return () => {
      cancelAnimationFrame(sceneRef.current!.animId);
      renderer.domElement.removeEventListener('click', handleClick);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerleave', handlePointerLeave);
      renderer.domElement.removeEventListener('webglcontextlost', kontextVerloren);
      renderer.domElement.removeEventListener('webglcontextrestored', kontextZurueck);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      obs.disconnect();
      composer.dispose();
      composerTarget.dispose();
      dome.geometry.dispose();
      (dome.material as THREE.Material).dispose();
      env.dispose();
      pmrem.dispose();
      renderer.dispose();
      container.removeChild(renderer.domElement);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Toggle the photo-realistic look: real tone mapping + exposure, dim the
  // generic fill lights so the fixtures carry the scene, hide the helper grid.
  // Light scale and exposure: see core/daylightRender.ts.
  useEffect(() => {
    photoModeRef.current = photoMode;
    exposureRef.current = exposure;
    const s = sceneRef.current;
    if (!s) return;
    // AgX statt ACES: ACES kippt warmes Kunstlicht ins Orange und reisst
    // gesaettigte LED-Farben auf; AgX laesst Farbe und Helligkeit getrennter.
    s.renderer.toneMapping = photoMode ? THREE.AgXToneMapping : THREE.NoToneMapping;
    s.renderer.toneMappingExposure = exposure;
    const skyOn = photoMode && backdrop === 'sky' && !!sunSettings;
    const at = sunSettings ? sunInstant(sunSettings) : null;

    if (skyOn && at && sunSettings) {
      let hm = himmelRef.current;
      if (!hm) {
        hm = { h: new Himmel({ luxProEinheit: LUX_PER_UNIT, himmelGroesse: SKY_SIZE, szenenGroesseM: 60 }), mond: new THREE.Vector3() };
        s.scene.add(hm.h.gruppe);
        himmelRef.current = hm;
      }
      hm.h.passeSchattenAn(boundsRef.current.size, boundsRef.current.center);
      const day = renderDaylight(at, sunSettings.latitude, sunSettings.longitude, sunSettings.weather);
      const trim = exposure / EXPOSURE_DEFAULT;
      const shown = day.exposure * trim;
      const z = hm.h.aktualisiere({ datum: at, lat: sunSettings.latitude, lon: sunSettings.longitude, nordDeg: sunSettings.northDeg, wetter: day.wetter, belichtung: shown });
      hm.mond.copy(z.mond.richtung);
      // Kein vorgefiltertes Himmels-Environment: der Sky-Shader ist nicht auf
      // Lux geeicht und legte bei Tag einen grauen Glanz ueber Boden und Wand.
      // Das Himmelslicht (Hemisphaere, aus `himmelDiffusLux`) ist es.
      s.scene.environment = s.env;
      s.scene.environmentIntensity = 0.15;
      // Der Himmel ist Kulisse: unter der Buehnen-Belichtung (Nacht, blaue
      // Stunde) soll er so aussehen, wie das Paket ihn fuer seine eigene
      // Belichtung meint.
      const u = (hm.h.himmel.material as THREE.ShaderMaterial).uniforms;
      u.uHelligkeit.value *= Math.max(1, (z.belichtung * trim) / shown);
      exposureRef.current = shown;
      s.renderer.toneMappingExposure = shown;
      // Bloom sieht die Werte vor der Belichtung: bei Tag (Belichtung ~0,2)
      // laege der ganze Himmel ueber der Schwelle und schleierte das Bild ein.
      const tag = Math.min(1, day.exposure / EXPOSURE_DEFAULT);
      s.bloom.threshold = BLOOM_THRESHOLD / tag;
      s.bloom.strength = BLOOM_STRENGTH * tag;
      // Linearer Nebel wie bei den anderen Hintergruenden: er verdeckt die
      // Bodenkante; die Dichte des Wetters rueckt ihn naeher.
      const nah = 1 + z.nebelDichte * 300;
      s.scene.fog = new THREE.Fog(0, 60 / nah, 180 / nah);
      (s.scene.fog as THREE.Fog).color.copy(z.nebelFarbe);
      s.scene.background = null;
      s.dome.visible = false;
      s.ambient.intensity = 0;
      s.hemi.intensity = 0;
      s.dir.intensity = 0;
      s.sun.visible = false;
      s.sun.intensity = 0;
    } else {
      if (himmelRef.current) {
        himmelRef.current.h.dispose();
        himmelRef.current = null;
      }
      s.scene.environment = s.env;
      s.dome.visible = true;
      s.bloom.threshold = BLOOM_THRESHOLD;
      s.bloom.strength = BLOOM_STRENGTH;
      // Das Fuelllicht folgt dem Hintergrund: in der Blackbox kaum, bei
      // Tageslicht viel. Vorher hellte es den Boden so weit auf, dass die
      // Lichtpools der Scheinwerfer darauf kaum noch zu sehen waren.
      const bd = photoMode ? backdropOf(backdrop === 'sky' ? 'daylight' : backdrop) : TECH_BACKDROP;
      const fill = ambience * bd.fill;
      s.ambient.intensity = photoMode ? fill * 0.1 : 0.5;
      s.hemi.intensity = photoMode ? fill * 0.45 : 0.0;
      s.hemi.color.set(photoMode ? bd.top : '#7d8aa0');
      s.hemi.color.lerp(new THREE.Color('#ffffff'), 0.6);
      s.dir.intensity = photoMode ? fill * 0.12 : 0.3;
      s.scene.environmentIntensity = photoMode ? fill * 0.3 : 0;
      applyBackdrop(s.dome, s.scene, bd);
      // Global sun (issue #28) through the windows of a hall: same scale as the
      // spotlights, daylight compressed like the sky (core/daylightRender.ts).
      if (sun) {
        const D = 120;
        s.sun.position.set(sun.dir3D.x * D, Math.max(2, sun.dir3D.y * D), sun.dir3D.z * D);
        s.sun.target.position.set(0, 0, 0);
        s.sun.target.updateMatrixWorld();
        kelvinZuFarbe(sun.colorTempK, s.sun.color);
        const real = sun.lux + sun.skyLux;
        const factor = real > 0 ? renderedDaylightLux(real) / real : 1;
        s.sun.intensity = photoMode ? (sun.directNormalLux * factor) / LUX_PER_UNIT : 1.1 * Math.max(0.05, Math.sin(sun.altitude));
        s.sun.visible = true;
      } else {
        s.sun.visible = false;
        s.sun.intensity = 0;
      }
    }
    s.grid.visible = !photoMode;
    applyFloorMaterial(s.ground, floor, photoMode);
    // Tone-mapping change requires existing materials to recompile.
    s.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if (m) (Array.isArray(m) ? m : [m]).forEach((mm) => { mm.needsUpdate = true; });
    });
  }, [photoMode, exposure, ambience, floor, sun, backdrop, sunSettings]);

  useEffect(() => () => {
    himmelRef.current?.h.dispose();
    himmelRef.current = null;
  }, []);

  // Update scene objects when data changes
  useEffect(() => {
    const s = sceneRef.current;
    if (!s) return;
    const { scene } = s;

    // ── Bounding box of all content (used to frame the camera and to size
    //    the heat-map so both always cover the actual rig, wherever it sits) ──
    let bMinX = Infinity, bMinY = Infinity, bMaxX = -Infinity, bMaxY = -Infinity;
    const acc = (x: number, y: number) => { if (x < bMinX) bMinX = x; if (x > bMaxX) bMaxX = x; if (y < bMinY) bMinY = y; if (y > bMaxY) bMaxY = y; };
    for (const f of fixtures) { acc(f.x, f.y); acc(f.aimX, f.aimY); }
    for (const p of persons) acc(p.x, p.y);
    for (const se of stageElements) { acc(se.x, se.y); acc(se.x + se.width, se.y + se.depth); }
    for (const t of trusses) { acc(t.x1, t.y1); acc(t.x2, t.y2); }
    for (const w of walls) { acc(w.x1, w.y1); acc(w.x2, w.y2); }
    for (const c of ceilings) for (const p of c.points) acc(p.x, p.y);
    if (floorPlan) { acc(floorPlan.offsetX, floorPlan.offsetY); acc(floorPlan.offsetX + floorPlan.widthMeters, floorPlan.offsetY + floorPlan.heightMeters); }
    const hasContent = bMinX !== Infinity;
    if (hasContent) {
      boundsRef.current.center.set((bMinX + bMaxX) / 2, 0, (bMinY + bMaxY) / 2);
      boundsRef.current.size = Math.max(10, Math.hypot(bMaxX - bMinX, bMaxY - bMinY) + 6);
      himmelRef.current?.h.passeSchattenAn(boundsRef.current.size, boundsRef.current.center);
    }

    // Remove old dynamic objects (traverse so meshes/lights inside groups are
    // disposed too — including spotlight shadow maps).
    const toRemove = scene.children.filter((c) => c.userData?.dynamic);
    toRemove.forEach((c) => {
      scene.remove(c);
      c.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          // Skip disposing shared, cached surface textures (floor/wall finishes)
          // — they're reused across rebuilds and live in surfaceTexCache.
          mats.forEach((m) => {
            if (!(m as { __keepMap?: boolean }).__keepMap) (m as THREE.MeshBasicMaterial).map?.dispose();
            m.dispose();
          });
        } else if (o instanceof THREE.SpotLight) {
          o.shadow?.map?.dispose();
        }
      });
    });

    // ── Heat-map foundation ──────────────────────────────────────────────
    // Lit lamps drive both the floor map and the surface drape. Compute the
    // floor grid (and its scale) up front so podiums, walls, ceilings and
    // people can be draped on the *same* scale as the floor legend.
    const lit = fixtures.filter((f) => !f.hidden);
    litRef.current = lit; // keep the pointer handler's lux readout fresh
    const heatOn = showHeatMap && lit.length > 0 && hasContent;
    let heatScale = 1000;

    // Three.js world (x, yUp, z) + normal → palette RGBA (0..1), via the plan-
    // space engine (plan x = world x, plan y = world z, plan height = world y).
    const heatColorAt = (
      wx: number, wy: number, wz: number,
      nx: number, ny: number, nz: number,
      twoSided: boolean,
    ): [number, number, number, number] => {
      const lux = surfaceLux(lit, wx, wz, wy, nx, nz, ny, twoSided)
        + (sun ? sunSurfaceLux(sun, walls, ceilings, wx, wz, wy, nx, nz, ny) : 0);
      const [r, g, b, a] = heatMapTarget > 0 ? luxToColorTarget(lux, heatMapTarget) : luxToColor(lux, heatScale);
      return [r / 255, g / 255, b / 255, a / 255];
    };

    // Transparent vertex-coloured overlay from a triangle soup (world coords) +
    // per-vertex normals — drapes heat values onto a surface, see-through where
    // the surface is dark so the real object shows underneath.
    const addHeatOverlay = (positions: number[], normals: number[], twoSided: boolean) => {
      const n = positions.length / 3;
      if (n === 0) return;
      const colors = new Float32Array(n * 4);
      let anyLit = false;
      for (let i = 0; i < n; i++) {
        const [r, g, b, a] = heatColorAt(
          positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2],
          normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2], twoSided,
        );
        colors[i * 4] = r; colors[i * 4 + 1] = g; colors[i * 4 + 2] = b; colors[i * 4 + 3] = a;
        if (a > 0.004) anyLit = true;
      }
      if (!anyLit) return;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        // Always double-sided: these flat drapes have mixed triangle winding, so
        // FrontSide would cull podium/polygon tops when viewed from above. The
        // `twoSided` flag only governs the lux calc (lit from either face).
        vertexColors: true, transparent: true, depthWrite: false, toneMapped: false,
        side: THREE.DoubleSide,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      }));
      mesh.renderOrder = 2;
      mesh.userData = { dynamic: true, noPick: true };
      scene.add(mesh);
    };

    // Subdivide an (optionally rotated, optionally sloped) rectangular top into a
    // grid and drape it. hFront/hBack let ramps slope from front (−d/2) to back.
    const addRectTopHeat = (cx: number, cz: number, w: number, d: number, hFront: number, hBack: number, rotY: number) => {
      const ni = Math.min(48, Math.max(1, Math.ceil(w / 0.3)));
      const nj = Math.min(48, Math.max(1, Math.ceil(d / 0.3)));
      const cosR = Math.cos(rotY), sinR = Math.sin(rotY);
      const slope = (hBack - hFront) / Math.max(d, 1e-6);
      const wx = (lx: number, lz: number) => cx + lx * cosR + lz * sinR;
      const wz = (lx: number, lz: number) => cz - lx * sinR + lz * cosR;
      const nlen = Math.hypot(1, slope);
      const lnx = 0, lny = 1 / nlen, lnz = -slope / nlen; // local top normal
      const nwx = lnx * cosR + lnz * sinR, nwz = -lnx * sinR + lnz * cosR;
      const yAt = (lz: number) => hFront + (lz + d / 2) * slope;
      const pos: number[] = [], nor: number[] = [];
      const push = (lx: number, lz: number) => { pos.push(wx(lx, lz), yAt(lz), wz(lx, lz)); nor.push(nwx, lny, nwz); };
      for (let i = 0; i < ni; i++) for (let j = 0; j < nj; j++) {
        const x0 = -w / 2 + (w * i) / ni, x1 = -w / 2 + (w * (i + 1)) / ni;
        const z0 = -d / 2 + (d * j) / nj, z1 = -d / 2 + (d * (j + 1)) / nj;
        push(x0, z0); push(x1, z0); push(x1, z1);
        push(x0, z0); push(x1, z1); push(x0, z1);
      }
      addHeatOverlay(pos, nor, false);
    };

    // Drape the 4 vertical side faces of a (rotated) box/ramp podium, so the
    // heat-map wraps the whole podium, not just its top. Each side's outward
    // normal is used for the lux, so only the faces actually facing a lamp light up.
    const addBoxSidesHeat = (cx: number, cz: number, w: number, d: number, H: number, rotY: number) => {
      if (H <= 0.01) return;
      const cosR = Math.cos(rotY), sinR = Math.sin(rotY);
      const toW = (lx: number, lz: number): [number, number] => [cx + lx * cosR + lz * sinR, cz - lx * sinR + lz * cosR];
      const nW = (nx: number, nz: number): [number, number] => [nx * cosR + nz * sinR, -nx * sinR + nz * cosR];
      const hw = w / 2, hd = d / 2;
      const vj = Math.min(24, Math.max(1, Math.ceil(H / 0.3)));
      const sides: { a: [number, number]; b: [number, number]; n: [number, number] }[] = [
        { a: [-hw, -hd], b: [hw, -hd], n: [0, -1] }, // front
        { a: [hw, hd], b: [-hw, hd], n: [0, 1] },    // back
        { a: [-hw, hd], b: [-hw, -hd], n: [-1, 0] }, // left
        { a: [hw, -hd], b: [hw, hd], n: [1, 0] },    // right
      ];
      const pos: number[] = [], nor: number[] = [];
      for (const sd of sides) {
        const [ax, az] = toW(sd.a[0], sd.a[1]);
        const [bx, bz] = toW(sd.b[0], sd.b[1]);
        const [nx, nz] = nW(sd.n[0], sd.n[1]);
        const segLen = Math.hypot(bx - ax, bz - az);
        const ui = Math.min(24, Math.max(1, Math.ceil(segLen / 0.3)));
        for (let s = 0; s < ui; s++) for (let t = 0; t < vj; t++) {
          const sa = s / ui, sb = (s + 1) / ui;
          const ya = (t * H) / vj, yb = ((t + 1) * H) / vj;
          const x0 = ax + (bx - ax) * sa, z0 = az + (bz - az) * sa;
          const x1 = ax + (bx - ax) * sb, z1 = az + (bz - az) * sb;
          pos.push(x0, ya, z0, x1, ya, z1, x1, yb, z1, x0, ya, z0, x1, yb, z1, x0, yb, z0);
          for (let k = 0; k < 6; k++) nor.push(nx, 0, nz);
        }
      }
      addHeatOverlay(pos, nor, false);
    };

    // Drape the vertical sides of a free polygon stage (each outline edge → a
    // wall up to height h).
    const addPolySidesHeat = (points: { x: number; y: number }[], h: number) => {
      if (h <= 0.01 || points.length < 2) return;
      const vj = Math.min(24, Math.max(1, Math.ceil(h / 0.3)));
      const pos: number[] = [], nor: number[] = [];
      for (let i = 0; i < points.length; i++) {
        const a = points[i], b = points[(i + 1) % points.length];
        const segLen = Math.hypot(b.x - a.x, b.y - a.y);
        if (segLen < 0.01) continue;
        const nx = -(b.y - a.y) / segLen, nz = (b.x - a.x) / segLen; // outward (CW outline)
        const ui = Math.min(24, Math.max(1, Math.ceil(segLen / 0.3)));
        for (let s = 0; s < ui; s++) for (let t = 0; t < vj; t++) {
          const sa = s / ui, sb = (s + 1) / ui;
          const ya = (t * h) / vj, yb = ((t + 1) * h) / vj;
          const ax = a.x + (b.x - a.x) * sa, az = a.y + (b.y - a.y) * sa;
          const bx = a.x + (b.x - a.x) * sb, bz = a.y + (b.y - a.y) * sb;
          pos.push(ax, ya, az, bx, ya, bz, bx, yb, bz, ax, ya, az, bx, yb, bz, ax, yb, az);
          for (let k = 0; k < 6; k++) nor.push(nx, 0, nz);
        }
      }
      addHeatOverlay(pos, nor, true); // outline winding may vary → light either face
    };

    // Drape a horizontal polygon (free stage outline / ceiling) at a height.
    const addPolyHeat = (points: { x: number; y: number }[], h: number, faceDown: boolean) => {
      let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
      for (const p of points) { if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x; if (p.y < minZ) minZ = p.y; if (p.y > maxZ) maxZ = p.y; }
      const ni = Math.min(64, Math.max(1, Math.ceil((maxX - minX) / 0.3)));
      const nj = Math.min(64, Math.max(1, Math.ceil((maxZ - minZ) / 0.3)));
      const ny = faceDown ? -1 : 1;
      const pos: number[] = [], nor: number[] = [];
      for (let i = 0; i < ni; i++) for (let j = 0; j < nj; j++) {
        const x0 = minX + ((maxX - minX) * i) / ni, x1 = minX + ((maxX - minX) * (i + 1)) / ni;
        const z0 = minZ + ((maxZ - minZ) * j) / nj, z1 = minZ + ((maxZ - minZ) * (j + 1)) / nj;
        if (!pointInPolygon((x0 + x1) / 2, (z0 + z1) / 2, points)) continue;
        pos.push(x0, h, z0, x1, h, z0, x1, h, z1, x0, h, z0, x1, h, z1, x0, h, z1);
        for (let k = 0; k < 6; k++) nor.push(0, ny, 0);
      }
      addHeatOverlay(pos, nor, false);
    };

    // Drape a wall: subdivide along its (possibly curved) run × its height.
    const addWallHeat = (w: Wall) => {
      const pts = sampleWall(w, isCurved(w) ? 18 : 1);
      const vj = Math.min(40, Math.max(1, Math.ceil(w.height / 0.3)));
      const pos: number[] = [], nor: number[] = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const segLen = Math.hypot(b.x - a.x, b.y - a.y);
        if (segLen < 0.01) continue;
        const nx = -(b.y - a.y) / segLen, nz = (b.x - a.x) / segLen; // horizontal normal
        const ui = Math.min(40, Math.max(1, Math.ceil(segLen / 0.3)));
        for (let s = 0; s < ui; s++) for (let t = 0; t < vj; t++) {
          const sa = s / ui, sb = (s + 1) / ui;
          const ya = (t * w.height) / vj, yb = ((t + 1) * w.height) / vj;
          const ax = a.x + (b.x - a.x) * sa, az = a.y + (b.y - a.y) * sa;
          const bx = a.x + (b.x - a.x) * sb, bz = a.y + (b.y - a.y) * sb;
          pos.push(ax, ya, az, bx, ya, bz, bx, yb, bz, ax, ya, az, bx, yb, bz, ax, yb, az);
          for (let k = 0; k < 6; k++) nor.push(nx, 0, nz);
        }
      }
      addHeatOverlay(pos, nor, true);
    };

    // Paint a person's tessellated body (geometry already in world coords) with
    // heat values per vertex — the head, closer to the lamp, reads a different
    // value than the feet. Opaque with a dark fallback so the figure stays solid.
    const paintFigureHeat = (geo: THREE.BufferGeometry, selId: string) => {
      const posAttr = geo.getAttribute('position');
      const normAttr = geo.getAttribute('normal');
      const colors = new Float32Array(posAttr.count * 3);
      for (let i = 0; i < posAttr.count; i++) {
        const [r, g, b, a] = heatColorAt(
          posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i),
          normAttr.getX(i), normAttr.getY(i), normAttr.getZ(i), false,
        );
        if (a > 0.004) { colors[i * 3] = r; colors[i * 3 + 1] = g; colors[i * 3 + 2] = b; }
        else { colors[i * 3] = 0.05; colors[i * 3 + 1] = 0.06; colors[i * 3 + 2] = 0.09; }
      }
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
      mesh.userData = { dynamic: true, selectId: selId };
      scene.add(mesh);
    };

    // Drape the heat-map over the *real* (posed, skinned) human: read each
    // skinned vertex in its final world position, colour it by the lux that
    // actually reaches it, and build a thin see-through shell hugging the body —
    // so the figure stays photo-real while the head/torso/legs show real values.
    const _v = new THREE.Vector3(), _n = new THREE.Vector3();
    const buildPersonHeatOverlay = (root: THREE.Object3D, selId: string) => {
      root.updateMatrixWorld(true);
      root.traverse((o) => {
        const sm = o as THREE.SkinnedMesh;
        if (!(sm as unknown as THREE.Mesh).isMesh) return;
        const geo = sm.geometry;
        const posAttr = geo.getAttribute('position');
        if (!posAttr) return;
        const normAttr = geo.getAttribute('normal');
        if ((sm as unknown as { isSkinnedMesh?: boolean }).isSkinnedMesh && sm.skeleton) sm.skeleton.update();
        const normalMat = new THREE.Matrix3().getNormalMatrix(sm.matrixWorld);
        const count = posAttr.count;
        const wpos = new Float32Array(count * 3);
        const colors = new Float32Array(count * 4);
        let anyLit = false;
        for (let i = 0; i < count; i++) {
          sm.getVertexPosition(i, _v);       // posed (skinned) local position
          _v.applyMatrix4(sm.matrixWorld);   // → world
          if (normAttr) _n.fromBufferAttribute(normAttr, i).applyMatrix3(normalMat).normalize();
          else _n.set(0, 1, 0);
          const [r, g, b, a] = heatColorAt(_v.x, _v.y, _v.z, _n.x, _n.y, _n.z, false);
          // sit the shell a hair outside the skin to avoid z-fighting
          wpos[i * 3] = _v.x + _n.x * 0.012; wpos[i * 3 + 1] = _v.y + _n.y * 0.012; wpos[i * 3 + 2] = _v.z + _n.z * 0.012;
          colors[i * 4] = r; colors[i * 4 + 1] = g; colors[i * 4 + 2] = b; colors[i * 4 + 3] = a;
          if (a > 0.004) anyLit = true;
        }
        if (!anyLit) return;
        const og = new THREE.BufferGeometry();
        og.setAttribute('position', new THREE.Float32BufferAttribute(wpos, 3));
        if (geo.index) og.setIndex(Array.from(geo.index.array as ArrayLike<number>));
        og.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
        const mesh = new THREE.Mesh(og, new THREE.MeshBasicMaterial({
          vertexColors: true, transparent: true, depthWrite: false, toneMapped: false,
          polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
        }));
        mesh.renderOrder = 3;
        mesh.userData = { dynamic: true, selectId: selId, noPick: true };
        scene.add(mesh);
      });
    };

    // Floor heat-map (textured plane), sized to cover the whole rig.
    if (heatOn) {
      const pad = 4;
      const hx0 = bMinX - pad, hz0 = bMinY - pad;
      const hw = Math.max(8, (bMaxX - bMinX) + 2 * pad);
      const hd = Math.max(8, (bMaxY - bMinY) + 2 * pad);
      const hmRes = 180;
      const { data, maxLux } = computeHeatMap(fixtures, hx0, hz0, hw, hd, hmRes, hmRes, walls, ceilings, sun);
      heatScale = heatMapScale > 0 ? heatMapScale : (maxLux || 1000);

      const canvas2d = document.createElement('canvas');
      canvas2d.width = hmRes; canvas2d.height = hmRes;
      const ctx = canvas2d.getContext('2d')!;
      const imgData = ctx.createImageData(hmRes, hmRes);
      for (let i = 0; i < hmRes * hmRes; i++) {
        const [r, g, b, a] = heatMapTarget > 0 ? luxToColorTarget(data[i], heatMapTarget) : luxToColor(data[i], heatScale);
        imgData.data[i * 4] = r; imgData.data[i * 4 + 1] = g; imgData.data[i * 4 + 2] = b; imgData.data[i * 4 + 3] = a;
      }
      ctx.putImageData(imgData, 0, 0);

      const hmTexture = new THREE.CanvasTexture(canvas2d);
      hmTexture.minFilter = THREE.LinearFilter; hmTexture.magFilter = THREE.LinearFilter;
      const hmMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(hw, hd),
        new THREE.MeshBasicMaterial({ map: hmTexture, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
      );
      hmMesh.rotation.x = -Math.PI / 2;
      hmMesh.position.set(hx0 + hw / 2, 0.012, hz0 + hd / 2);
      hmMesh.userData = { dynamic: true, noPick: true };
      scene.add(hmMesh);
    }

    // Imported building plan textured onto the floor (matches 2D placement)
    if (floorPlan && layers.floorPlan.visible) {
      const { offsetX, offsetY, widthMeters, heightMeters } = floorPlan;
      const tex = new THREE.Texture(floorPlan.image);
      tex.needsUpdate = true;
      tex.colorSpace = THREE.SRGBColorSpace;
      const geo = new THREE.PlaneGeometry(widthMeters, heightMeters);
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: floorPlan.opacity, depthWrite: false });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(offsetX + widthMeters / 2, 0.006, offsetY + heightMeters / 2);
      mesh.userData = { dynamic: true };
      scene.add(mesh);
    }

    // Stage elements (podeste) – flat box, a wedge when it's a ramp, or an
    // extruded prism for a free polygon stage.
    if (layers.stage.visible) for (const se of stageElements) {
      const isSel = selectedIds.has(se.id);
      const mat = new THREE.MeshStandardMaterial({ color: isSel ? '#cc8833' : '#8B4513', roughness: 0.7 });

      if (se.points && se.points.length >= 3) {
        const pts = se.points, h = Math.max(0.01, se.height);
        const pos: number[] = [];
        for (let i = 1; i < pts.length - 1; i++) {
          const a = pts[0], b = pts[i], c = pts[i + 1];
          pos.push(a.x, 0, a.y, b.x, 0, b.y, c.x, 0, c.y);   // bottom
          pos.push(a.x, h, a.y, c.x, h, c.y, b.x, h, b.y);   // top
        }
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i], b = pts[(i + 1) % pts.length];
          pos.push(a.x, 0, a.y, b.x, 0, b.y, b.x, h, b.y);   // side
          pos.push(a.x, 0, a.y, b.x, h, b.y, a.x, h, a.y);
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.computeVertexNormals();
        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = true; mesh.receiveShadow = true;
        mesh.userData = { dynamic: true, selectId: se.id };
        scene.add(mesh);
        if (heatOn) { addPolyHeat(se.points, h, false); addPolySidesHeat(se.points, h); }
        continue;
      }

      const w = se.width, d = se.depth;
      const isRamp = se.height2 != null && Math.abs(se.height2 - se.height) > 0.01;
      let geo: THREE.BufferGeometry;
      if (isRamp) {
        // Top sloped from height (front, −d/2) to height2 (back, +d/2); bottom flat at 0.
        const hF = Math.max(0.01, se.height), hB = Math.max(0.01, se.height2!);
        const hw = w / 2, hd = d / 2;
        // 8 corners: 0-3 bottom (y=0), 4-7 top
        const v = [
          [-hw, 0, -hd], [hw, 0, -hd], [hw, 0, hd], [-hw, 0, hd],
          [-hw, hF, -hd], [hw, hF, -hd], [hw, hB, hd], [-hw, hB, hd],
        ];
        const quad = (a: number, b: number, c: number, e: number) => [v[a], v[b], v[c], v[a], v[c], v[e]];
        const faces = [
          ...quad(4, 5, 6, 7), // top (sloped)
          ...quad(1, 0, 3, 2), // bottom
          ...quad(0, 1, 5, 4), // front
          ...quad(2, 3, 7, 6), // back
          ...quad(3, 0, 4, 7), // left
          ...quad(1, 2, 6, 5), // right
        ];
        const pos: number[] = [];
        for (const p of faces) pos.push(p[0], p[1], p[2]);
        geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.computeVertexNormals();
      } else {
        geo = new THREE.BoxGeometry(w, se.height, d);
        geo.translate(0, se.height / 2, 0);
      }
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(se.x + w / 2, 0, se.y + d / 2);
      mesh.rotation.y = -(se.rotation * Math.PI) / 180;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData = { dynamic: true, selectId: se.id };
      scene.add(mesh);
      if (heatOn) {
        const hF = Math.max(0.01, se.height);
        const hB = isRamp ? Math.max(0.01, se.height2!) : hF;
        const rotY = -(se.rotation * Math.PI) / 180;
        addRectTopHeat(se.x + w / 2, se.y + d / 2, w, d, hF, hB, rotY);
        addBoxSidesHeat(se.x + w / 2, se.y + d / 2, w, d, Math.max(hF, hB), rotY);
      }
    }

    // Trusses (rigging / hanging positions)
    if (layers.trusses.visible) for (const t of trusses) {
      const len = Math.hypot(t.x2 - t.x1, t.y2 - t.y1);
      if (len < 0.05) continue;
      const isSel = selectedIds.has(t.id);
      const angle = Math.atan2(t.y2 - t.y1, t.x2 - t.x1);
      const geo = new THREE.BoxGeometry(len, 0.3, 0.3);
      const mat = new THREE.MeshStandardMaterial({ color: isSel ? '#ffcc33' : '#9aa4b2', roughness: 0.6, metalness: 0.4 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set((t.x1 + t.x2) / 2, t.height, (t.y1 + t.y2) / 2);
      mesh.rotation.y = -angle;
      mesh.castShadow = true;
      mesh.userData = { dynamic: true, selectId: t.id };
      scene.add(mesh);
    }

    // Walls (vertical surfaces, straight or curved, that reflect light). In the
    // realistic view they take a tileable finish (Putz/Rauhfaser/Beton/…) tinted
    // to the wall colour; plain 3D keeps the flat schematic colour.
    if (layers.walls.visible) for (const w of walls) {
      if (Math.hypot(w.x2 - w.x1, w.y2 - w.y1) < 0.05) continue;
      const isSel = selectedIds.has(w.id);
      const preset = wallPreset(w.material);
      const tex = photoMode ? surfaceTexture(preset, w.color, 1) : null;
      const tile = preset.tileMeters;
      const { segs, length } = wallSegments(w);
      const wins = normalizedWindows(w, length);
      const pos: number[] = [];
      const uv: number[] = [];
      // Glass panes are grouped per window (one window may span several curve
      // segments) so each keeps its own transmittance/tint.
      const glassByWin = new Map<NormWindow, number[]>();

      // Vertical solid quad a→b between heights y0..y1, UVs in tile units so the
      // texture flows continuously along the run and up the wall.
      const pushSolid = (pa: { x: number; y: number }, pb: { x: number; y: number }, y0: number, y1: number, u0: number, u1: number) => {
        if (y1 - y0 < 1e-4) return;
        const v0 = y0 / tile, v1 = y1 / tile;
        pos.push(pa.x, y0, pa.y, pb.x, y0, pb.y, pb.x, y1, pb.y);
        uv.push(u0, v0, u1, v0, u1, v1);
        pos.push(pa.x, y0, pa.y, pb.x, y1, pb.y, pa.x, y1, pa.y);
        uv.push(u0, v0, u1, v1, u0, v1);
      };

      for (const seg of segs) {
        // Split this segment at any window edge that falls inside it, so each
        // sub-segment is either fully solid or fully inside one opening.
        const bps = [seg.r0, seg.r1];
        for (const win of wins) {
          if (win.r0 > seg.r0 + 1e-6 && win.r0 < seg.r1 - 1e-6) bps.push(win.r0);
          if (win.r1 > seg.r0 + 1e-6 && win.r1 < seg.r1 - 1e-6) bps.push(win.r1);
        }
        bps.sort((a, b) => a - b);
        for (let i = 0; i < bps.length - 1; i++) {
          const s = bps[i], e = bps[i + 1];
          if (e - s < 1e-4) continue;
          const span = seg.r1 - seg.r0;
          const ta = (s - seg.r0) / span, tb = (e - seg.r0) / span;
          const pa = { x: seg.a.x + (seg.b.x - seg.a.x) * ta, y: seg.a.y + (seg.b.y - seg.a.y) * ta };
          const pb = { x: seg.a.x + (seg.b.x - seg.a.x) * tb, y: seg.a.y + (seg.b.y - seg.a.y) * tb };
          const u0 = s / tile, u1 = e / tile;
          const mid = (s + e) / 2;
          const win = wins.find((wn) => mid >= wn.r0 && mid <= wn.r1);
          if (!win) {
            pushSolid(pa, pb, 0, w.height, u0, u1); // full-height solid wall
          } else {
            pushSolid(pa, pb, 0, win.sill, u0, u1);        // below the sill
            pushSolid(pa, pb, win.top, w.height, u0, u1);  // above the head
            let g = glassByWin.get(win); if (!g) { g = []; glassByWin.set(win, g); }
            const y0 = win.sill, y1 = win.top;
            g.push(pa.x, y0, pa.y, pb.x, y0, pb.y, pb.x, y1, pb.y);
            g.push(pa.x, y0, pa.y, pb.x, y1, pb.y, pa.x, y1, pa.y);
          }
        }
      }

      if (pos.length) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        geo.computeVertexNormals();
        const mat = new THREE.MeshStandardMaterial({
          color: isSel ? '#ffcc33' : (tex ? '#ffffff' : w.color),
          roughness: tex ? preset.roughness : 0.85, metalness: 0, side: THREE.DoubleSide,
        });
        if (tex) { mat.map = tex; (mat as { __keepMap?: boolean }).__keepMap = true; }
        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = true; mesh.receiveShadow = true;
        mesh.userData = { dynamic: true, selectId: w.id };
        scene.add(mesh);
      }

      // Translucent glass panes. They do NOT cast shadows, so fixture light (and
      // the sun, once added) passes straight through the opening into the room.
      for (const [win, gpos] of glassByWin) {
        const ggeo = new THREE.BufferGeometry();
        ggeo.setAttribute('position', new THREE.Float32BufferAttribute(gpos, 3));
        ggeo.computeVertexNormals();
        const gmat = new THREE.MeshStandardMaterial({
          color: isSel ? '#ffe08a' : win.tint,
          roughness: 0.06, metalness: 0, side: THREE.DoubleSide,
          transparent: true, opacity: 0.14 + (1 - win.transmittance) * 0.45, depthWrite: false,
        });
        const gmesh = new THREE.Mesh(ggeo, gmat);
        gmesh.castShadow = false; gmesh.receiveShadow = false;
        gmesh.userData = { dynamic: true, selectId: w.id };
        scene.add(gmesh);
      }
      if (heatOn) addWallHeat(w);
    }

    // Ceilings (translucent horizontal polygon at height)
    if (layers.ceilings.visible) for (const c of ceilings) {
      if (c.points.length < 3) continue;
      const isSel = selectedIds.has(c.id);
      const pos: number[] = [];
      for (let i = 1; i < c.points.length - 1; i++) {
        const a = c.points[0], b = c.points[i], d = c.points[i + 1];
        pos.push(a.x, c.height, a.y, b.x, c.height, b.y, d.x, c.height, d.y);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
        color: isSel ? '#ffcc33' : c.color, roughness: 0.9, metalness: 0,
        side: THREE.DoubleSide, transparent: true, opacity: 0.35,
      }));
      mesh.userData = { dynamic: true, selectId: c.id };
      scene.add(mesh);
      if (heatOn) addPolyHeat(c.points, c.height, true);
    }

    // Persons (cylinder body + sphere head)
    if (layers.persons.visible) for (const p of persons) {
      const isSel = selectedIds.has(p.id);
      const group = new THREE.Group();
      group.userData = { dynamic: true, selectId: p.id };

      // Find if person is on a stage element
      let floorH = 0;
      for (const se of stageElements) {
        if (p.x >= se.x && p.x <= se.x + se.width && p.y >= se.y && p.y <= se.y + se.depth) {
          floorH = Math.max(floorH, se.height);
        }
      }

      // Photo view: a built figure from @avplan/scene3d (pose, clothing, build,
      // skin and hair per person) or — if chosen — the photo-scanned GLB.
      // Plain 3D and the heat-map without photo use the simple stand-in
      // figure (below). In photo + heat-map the lux values are draped on top.
      if (photoMode && !personScan) {
        const posture = postureOf(p);
        const { farben, gestalt } = figureOf(p);
        const m = erzeugeMensch(posture, farben, p.height, { ...gestalt, ruhe: IDLE_MOTION });
        const sitzt = istSitzend(posture);
        m.rotation.y = ((90 - (p.facing ?? 270)) * Math.PI) / 180;
        // Die Sitzflaeche liegt in der Geometrie schon bei 0,45 m und waechst nicht mit.
        m.position.set(p.x, floorH + (sitzt ? 0.45 * (1 - p.height / 1.75) : 0), p.y);
        if (isSel && !heatOn) {
          const mat = m.material as THREE.MeshPhysicalMaterial;
          mat.emissive.set('#ffcc33');
          mat.emissiveIntensity = 0.22;
        }
        m.userData = { dynamic: true, selectId: p.id };
        scene.add(m);
        if (sitzt) {
          const sitz = erzeugeSitze([{ x: p.x, y: p.y, z: floorH, blickDeg: p.facing ?? 270 }]);
          sitz.castShadow = true;
          sitz.userData = { dynamic: true, selectId: p.id };
          scene.add(sitz);
        }
        if (heatOn) buildPersonHeatOverlay(m, p.id);
        continue;
      }
      if (photoMode && personModel) {
        const m = cloneSkeleton(personModel.scene) as THREE.Group;
        const s = p.height / personModel.height;
        m.scale.setScalar(s);
        // Facing: plan angle (0 = +X) → rotation about Y (model forward = +Z = plan +Y).
        m.rotation.y = ((90 - (p.facing ?? 270)) * Math.PI) / 180;
        const sitting = p.pose === 'sitting';
        m.position.set(p.x, floorH - personModel.minY * s, p.y); // standing: feet on the surface
        if (sitting) {
          wendeSitzposeAn(m);
          // Re-ground on the seated silhouette (bind-pose minY no longer applies).
          m.position.y += floorH - tiefsterPunkt(m);
        }
        const highlight = (mm: THREE.Material) => {
          const c = (mm as THREE.MeshStandardMaterial).clone();
          c.emissive = new THREE.Color('#ffcc33');
          c.emissiveIntensity = 0.22;
          return c;
        };
        m.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          // Selection glow only in the pure photo view (the heat drape would hide it).
          if (isSel && photoMode && !heatOn) mesh.material = Array.isArray(mesh.material) ? mesh.material.map(highlight) : highlight(mesh.material);
        });
        m.userData = { dynamic: true, selectId: p.id };
        scene.add(m);
        if (heatOn) buildPersonHeatOverlay(m, p.id);
        continue;
      }

      // Heat-map fallback before the model has loaded: a tessellated figure
      // coloured by the lux reaching each body part (head vs feet).
      if (heatOn) {
        const bodyH = p.height * 0.75, headR = p.height * 0.1;
        const cyl = new THREE.CylinderGeometry(0.18, 0.2, bodyH, 16, 18);
        cyl.translate(p.x, floorH + bodyH / 2, p.y);
        paintFigureHeat(cyl, p.id);
        const sph = new THREE.SphereGeometry(headR, 16, 14);
        sph.translate(p.x, floorH + bodyH + headR, p.y);
        paintFigureHeat(sph, p.id);
        continue;
      }

      const bodyH = p.height * 0.75;
      const headR = p.height * 0.1;
      const bodyGeo = new THREE.CylinderGeometry(0.18, 0.18, bodyH, 12);
      const bodyMat = new THREE.MeshStandardMaterial({ color: isSel ? '#ffcc33' : '#ff9633' });
      const body = new THREE.Mesh(bodyGeo, bodyMat);
      body.position.y = floorH + bodyH / 2;
      body.castShadow = true;
      group.add(body);

      const headGeo = new THREE.SphereGeometry(headR, 12, 8);
      const head = new THREE.Mesh(headGeo, bodyMat);
      head.position.y = floorH + bodyH + headR;
      head.castShadow = true;
      group.add(head);

      group.position.set(p.x, 0, p.y);
      scene.add(group);
    }

    // Photo mode: promote the strongest fixtures to real spotlights. Each
    // shadow-casting light is its own render pass, so cap them hard; the rest
    // still emit light (no shadow) so the fill stays believable.
    const litIds = new Set<string>();
    const shadowIds = new Set<string>();
    if (photoMode) {
      const ranked = fixtures
        .filter((f) => !f.hidden && peakCandela(f) > 0)
        .map((f) => ({ id: f.id, cd: peakCandela(f) }))
        .sort((a, b) => b.cd - a.cd);
      const MAX_LIGHTS = 12, MAX_SHADOWS = 4;
      ranked.slice(0, MAX_LIGHTS).forEach((r, i) => { litIds.add(r.id); if (i < MAX_SHADOWS) shadowIds.add(r.id); });
    }

    // Fixtures
    if (layers.fixtures.visible) for (const f of fixtures) {
      const isSel = selectedIds.has(f.id);
      // "off" = emits no light: hidden, dimmed to 0, or fully blocked by gel.
      // Drives both the ghosted body and the (no) beam, so a lamp switched off
      // in a scene reads as off in 3D.
      const off = peakCandela(f) <= 0;
      const group = new THREE.Group();
      group.userData = { dynamic: true, selectId: f.id };

      // Fixture body (small box at mounting height)
      const bodyGeo = new THREE.BoxGeometry(0.4, 0.3, 0.5);
      const bodyMat = new THREE.MeshStandardMaterial({
        color: isSel ? '#ffcc33' : (off ? '#5a6270' : '#4fc3f7'),
        transparent: off, opacity: off ? 0.4 : 1,
      });
      const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
      bodyMesh.position.set(f.x, f.mountingHeight, f.y);
      bodyMesh.castShadow = true;
      group.add(bodyMesh);

      // Aim direction
      const dx = f.aimX - f.x;
      const dy = f.aimY - f.y;
      const angle = Math.atan2(dy, dx);
      bodyMesh.rotation.y = -angle;

      // Beam cone – drawn at the field angle (10 % isophote) so its edge
      // coincides with the heat-map fade-out (σ uses the same angle).
      const fieldAngle = effectiveFieldAngleDeg(f);
      const fixturePos = new THREE.Vector3(f.x, f.mountingHeight, f.y);
      const aimPos = new THREE.Vector3(f.aimX, 0, f.aimY);
      const coneVec = aimPos.clone().sub(fixturePos);
      const coneHeight = coneVec.length();
      const beamRadAtBase = Math.tan((fieldAngle / 2) * (Math.PI / 180)) * coneHeight;
      const dimOpacity = 0.03 + 0.06 * (f.dimming / 100); // visible but not washed out when stacked

      // A beam is only drawn for a lamp that actually emits — peakCandela() is 0
      // when the fixture is hidden OR dimmed to 0 (or fully blocked by gel), so a
      // lamp switched off in a scene shows no cone. In the photo view it also
      // needs haze, and the global showBeams toggle / haze 0 disable all shafts.
      if (!off && coneHeight > 0.1 && (photoMode ? (showBeams && haze > 0.01) : true)) {
        const coneDirNorm = coneVec.clone().normalize();
        const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), coneDirNorm);
        const beamColor = isSel ? new THREE.Color('#ffcc33') : new THREE.Color(getBeamColorHex(f));

        if (photoMode) {
          // Raymarching-Kegel aus @avplan/scene3d. Dichte wie bisher aus dem
          // Dimmer (die Photometrie rechnet der Planer selbst), harter
          // Abschluss am Boden, Vorwaertsstreuung 0,6.
          group.add(erzeugeDunstStrahl({
            von: fixturePos,
            nach: aimPos,
            feldwinkelDeg: fieldAngle,
            farbe: beamColor,
            dunst: haze,
            lichtstaerke: Math.max(0.12, f.dimming / 100),
            endeWeich: false,
            vorwaerts: 0.6,
            schritte: 24,
          }));
        } else {
          // Technical 3D: a faint solid cone as a beam-coverage indicator.
          const geo = new THREE.ConeGeometry(beamRadAtBase, coneHeight, 24, 1, true);
          geo.translate(0, -coneHeight / 2, 0);
          const cone = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
            color: beamColor,
            transparent: true,
            opacity: isSel ? Math.max(dimOpacity, 0.02) : dimOpacity,
            side: THREE.DoubleSide,
            depthWrite: false,
            blending: THREE.NormalBlending,
          }));
          cone.userData = { noPick: true };
          cone.position.copy(fixturePos);
          cone.setRotationFromQuaternion(quat);
          group.add(cone);
        }
      }

      // Photo mode: a real spotlight from this fixture → genuine shadows on
      // people and surfaces. Intensity/colour come from the same photometric
      // engine as the heat-map, so the relit view stays consistent.
      if (photoMode && litIds.has(f.id) && coneHeight > 0.1) {
        const spot = new THREE.SpotLight(new THREE.Color(getBeamColorHex(f)));
        spot.position.copy(fixturePos);
        spot.target.position.copy(aimPos);
        // Soft pool edge via penumbra (NOT a projected map): giving every
        // spotlight its own gobo texture blew past the GPU's texture-unit limit
        // once a rig had a handful of lamps, which made all the lit materials
        // (people, fixtures, floor) fail to render — they vanished, leaving only
        // the unlit heat-map overlays. Penumbra needs no texture and still fades
        // the edge gradually (cone opened a little past the field angle).
        const fieldHalfRad = (fieldAngle / 2) * (Math.PI / 180);
        spot.angle = Math.min(Math.PI / 2.2, fieldHalfRad * 1.15);
        spot.penumbra = 0.85; // soft radial falloff from the centre (textureless gobo substitute)
        spot.decay = 2;
        spot.distance = 0;
        spot.intensity = peakCandela(f) * LIGHT_K;
        if (shadowIds.has(f.id)) {
          spot.castShadow = true;
          spot.shadow.mapSize.set(1024, 1024);
          spot.shadow.bias = -0.0006;
          spot.shadow.camera.near = 0.5;
          spot.shadow.camera.far = Math.max(20, coneHeight * 2 + 10);
          spot.shadow.focus = 1;

          // Flügeltore: invisible shadow-casting flaps 1 m in front of the lens
          // cut the beam for real, at the same angle the heat-map uses
          // ((1−closure)·fieldHalf), oriented in the fixture's own frame.
          if (f.barnDoors) {
            const bd = f.barnDoors;
            const aN = aimPos.clone().sub(fixturePos).normalize();
            let right = new THREE.Vector3().crossVectors(aN, new THREE.Vector3(0, 1, 0));
            if (right.lengthSq() < 1e-6) right.set(1, 0, 0); else right.normalize();
            const up = new THREE.Vector3().crossVectors(right, aN).normalize();
            const br = (f.bodyRotation || 0) * Math.PI / 180;
            const cb = Math.cos(br), sb = Math.sin(br);
            const R = right.clone().multiplyScalar(cb).add(up.clone().multiplyScalar(sb));
            const U = right.clone().multiplyScalar(-sb).add(up.clone().multiplyScalar(cb));
            const L = 1.0;
            const fieldHalf = (fieldAngle / 2) * Math.PI / 180;
            const apR = Math.tan(fieldHalf) * L;
            const base = fixturePos.clone().add(aN.clone().multiplyScalar(L));
            const zAxis = new THREE.Vector3().crossVectors(R, U).normalize();
            const flapQuat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(R, U, zAxis));
            const flapMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, transparent: true, opacity: 0 });
            const addFlap = (closure: number, dir: THREE.Vector3, wide: boolean) => {
              if (closure <= 0) return;
              const cut = Math.tan((1 - closure) * fieldHalf) * L;
              const ext = apR * 2.5, width = apR * 6;
              const center = base.clone().add(dir.clone().multiplyScalar(cut + ext / 2));
              const m = new THREE.Mesh(new THREE.PlaneGeometry(wide ? width : ext, wide ? ext : width), flapMat);
              m.castShadow = true;
              m.quaternion.copy(flapQuat);
              m.position.copy(center);
              m.userData = { dynamic: true };
              group.add(m);
            };
            addFlap(bd.top || 0, U, true);
            addFlap(bd.bottom || 0, U.clone().negate(), true);
            addFlap(bd.right || 0, R, false);
            addFlap(bd.left || 0, R.clone().negate(), false);
          }
        }
        group.add(spot);
        group.add(spot.target);
      }

      // Thin fixture→aim helper line — useful in the technical view, but
      // unrealistic in the photo view, so draw it only when not in photo mode
      // (or when this fixture is selected, to keep the aim editable).
      if (!photoMode || isSel) {
        const lineGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(f.x, f.mountingHeight, f.y),
          new THREE.Vector3(f.aimX, 0, f.aimY),
        ]);
        const lineMat = new THREE.LineBasicMaterial({ color: isSel ? '#ffcc33' : '#888888', opacity: 0.5, transparent: true });
        group.add(new THREE.Line(lineGeo, lineMat));
      }

      scene.add(group);
    }

    // Placeable cameras – a marker + sight line (so you can see the viewpoints).
    for (const cam of cameras) {
      const isSel = selectedIds.has(cam.id);
      const g = new THREE.Group();
      g.userData = { dynamic: true, selectId: cam.id };
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.28, 0.5), new THREE.MeshStandardMaterial({ color: isSel ? '#ffcc33' : '#26c6da' }));
      body.position.set(cam.x, cam.height, cam.y);
      body.rotation.y = -Math.atan2(cam.aimY - cam.y, cam.aimX - cam.x);
      g.add(body);
      const lg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(cam.x, cam.height, cam.y), new THREE.Vector3(cam.aimX, 0.9, cam.aimY)]);
      g.add(new THREE.Line(lg, new THREE.LineBasicMaterial({ color: '#26c6da', transparent: true, opacity: 0.6 })));
      scene.add(g);
    }

    // (The floor heat-map plane is built up front in the "Heat-map foundation"
    //  block so the surface drape can share its lux scale.)

    // ── Dimension annotations (Maßlinien) ──
    // CAD-style size labels — only in the plain 3D view. In the photo/heat-map
    // views they clutter the render and (being depthTest:false) punch through
    // podiums/people, hiding the heat drape on a podium top.
    if (!photoMode && !showHeatMap) for (const se of stageElements) {
      const label = `${se.width}×${se.depth}m h=${se.height}m`;
      const canvas2d = document.createElement('canvas');
      canvas2d.width = 256;
      canvas2d.height = 64;
      const ctx = canvas2d.getContext('2d')!;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(0, 0, 256, 64);
      ctx.fillStyle = '#ffffff';
      ctx.font = '24px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 128, 32);

      const tex = new THREE.CanvasTexture(canvas2d);
      const sprMat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
      const sprite = new THREE.Sprite(sprMat);
      sprite.position.set(se.x + se.width / 2, se.height + 0.5, se.y + se.depth / 2);
      sprite.scale.set(2, 0.5, 1);
      sprite.userData = { dynamic: true };
      scene.add(sprite);
    }

    // ── Frame the camera to the content once per mount, so entering the 3D
    //    view always shows the rig (instead of a fixed faraway viewpoint) ──
    if (hasContent && !framedRef.current) {
      const cx = (bMinX + bMaxX) / 2, cz = (bMinY + bMaxY) / 2;
      const span = Math.max(bMaxX - bMinX, bMaxY - bMinY, 6);
      const dist = span * 1.1 + 10;
      s.camera.position.set(cx + dist * 0.6, dist * 0.7 + 4, cz + dist * 0.85);
      s.controls.target.set(cx, 1, cz);
      s.controls.update();
      framedRef.current = true;
    }
  }, [fixtures, persons, stageElements, trusses, walls, ceilings, floorPlan, layers, cameras, selectedIds, showHeatMap, heatMapScale, heatMapTarget, photoMode, haze, showBeams, personModel, personScan, sun]);

  useImperativeHandle(ref, () => ({
    screenshot: () => {
      const s = sceneRef.current;
      if (!s) return null;
      if (photoModeRef.current) { s.renderer.toneMappingExposure = exposureRef.current; s.composer.render(); }
      else s.renderer.render(s.scene, s.camera);
      return s.renderer.domElement.toDataURL('image/png');
    },
    getCanvas: () => {
      const s = sceneRef.current;
      if (!s) return null;
      // Re-render so the read-back buffer is fresh (use the photo chain if on).
      if (photoModeRef.current) { s.renderer.toneMappingExposure = exposureRef.current; s.composer.render(); }
      else s.renderer.render(s.scene, s.camera);
      return s.renderer.domElement;
    },
    lookThroughCamera: (cam) => {
      const s = sceneRef.current;
      if (!s) return;
      s.camera.fov = cam.fov;
      s.camera.updateProjectionMatrix();
      s.camera.position.set(cam.x, cam.height, cam.y);
      s.controls.target.set(cam.aimX, AIM_HEIGHT, cam.aimY);
      s.controls.update();
      framedRef.current = true; // keep this view; don't auto-frame over it
    },
    imageLimits: () => {
      const s = sceneRef.current;
      if (!s) return null;
      const gl = s.renderer.getContext();
      const [vw, vh] = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array;
      return {
        width: s.renderer.domElement.width,
        height: s.renderer.domElement.height,
        max: Math.min(s.renderer.capabilities.maxTextureSize, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number, vw, vh),
      };
    },
    renderImage: (width, height, through) => {
      const s = sceneRef.current;
      if (!s) return null;
      const { renderer, composer, camera } = s;
      const old = {
        size: renderer.getSize(new THREE.Vector2()),
        ratio: renderer.getPixelRatio(),
        aspect: camera.aspect,
        fov: camera.fov,
        position: camera.position.clone(),
        quaternion: camera.quaternion.clone(),
      };
      const resize = (w: number, h: number, ratio: number) => {
        // `false`: nur der Puffer, nicht die Groesse des Elements im Fenster.
        renderer.setPixelRatio(ratio);
        renderer.setSize(w, h, false);
        composer.setPixelRatio(ratio);
        composer.setSize(w, h);
      };
      const draw = () => {
        skyTo(s.dome, himmelRef.current, camera.position);
        if (photoModeRef.current) { renderer.toneMappingExposure = exposureRef.current; composer.render(); }
        else renderer.render(s.scene, camera);
      };
      let out: HTMLCanvasElement | null = null;
      try {
        resize(width, height, 1);
        if (through) {
          camera.fov = through.fov;
          camera.position.set(through.x, through.height, through.y);
          camera.lookAt(through.aimX, AIM_HEIGHT, through.aimY);
        }
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        draw();
        const gl = renderer.getContext();
        // Der Browser darf einen zu grossen Puffer still verkleinern; das waere
        // ein verzerrtes Bild in der falschen Groesse.
        if (!gl.isContextLost() && gl.drawingBufferWidth === width && gl.drawingBufferHeight === height) {
          const copy = document.createElement('canvas');
          copy.width = width;
          copy.height = height;
          const ctx = copy.getContext('2d');
          if (ctx) { ctx.drawImage(renderer.domElement, 0, 0); out = copy; }
        }
      } finally {
        camera.aspect = old.aspect;
        camera.fov = old.fov;
        camera.position.copy(old.position);
        camera.quaternion.copy(old.quaternion);
        camera.updateProjectionMatrix();
        resize(old.size.x, old.size.y, old.ratio);
        draw();
      }
      return out;
    },
  }));

  // Nichts im Plan heisst: nichts zu sehen — und das soll DASTEHEN.
  //
  // Nutzer-Meldung 2026-09-09: „3d und render geht in GitHub pages nicht".
  // Nachgestellt und abfotografiert: auf einem frisch geoeffneten Plan (und
  // genau der steht auf der Pages-Seite, denn die Daten liegen im
  // `localStorage` des Besuchers) zeigt die 3D-Ansicht ein fast schwarzes
  // Raster und der Render-Modus eine formatfuellende graue Bodentextur. Beides
  // ist technisch korrekt — die Kamera schaut auf einen leeren Boden — und
  // beides sieht aus wie ein Defekt. Wer das sieht, meldet „geht nicht", und
  // er hat recht: die Ansicht beantwortet die Frage nicht, die er hat.
  //
  // Der Hinweis ist ABSICHTLICH durchlaessig (`pointer-events: none` im
  // Stilblatt): die Ansicht bleibt drehbar, waehrend er dasteht. Er
  // verschwindet in dem Moment, in dem das erste Objekt im Plan liegt.
  const planLeer =
    fixtures.length === 0 &&
    persons.length === 0 &&
    stageElements.length === 0 &&
    trusses.length === 0 &&
    walls.length === 0 &&
    ceilings.length === 0 &&
    floorPlan === null;

  return (
    <div className="scene3d-container">
      <div ref={containerRef} className="scene3d-surface" />
      {fehler === null && planLeer && (
        <div className="scene3d-empty">
          {/* Eine Karte mit eigener Flaeche, kein blosser Text: der Hinweis
              steht mal auf dem fast schwarzen Raster der 3D-Ansicht und mal
              auf dem hellen Boden des Render-Modus. Ein Schatten waere das
              naheliegende Mittel und ist im Haus verboten (ADR-007). */}
          <div className="scene3d-empty-card">
            <b>{t('scene3d.emptyTitle', 'Nothing in the plan yet')}</b>
            <span>
              {t(
                'scene3d.emptyHint',
                'The 3D view and the render show what is in the plan. Switch to the 2D plan and drag a fixture, a stage element or a floor plan onto it — it appears here immediately.',
              )}
            </span>
          </div>
        </div>
      )}
      {fehler !== null && (
        <div className="scene3d-failure" role="alert">
          <b>{t('scene3d.failed', 'The 3D view cannot be shown here.')}</b>
          <span>
            {fehler === '__WEBGL_KONTEXT_VERLOREN__'
              ? t(
                  'scene3d.contextLost',
                  'The browser lost the WebGL context — usually a graphics driver reset or too many 3D views open at once. It is restored automatically as soon as the browser hands one back.',
                )
              : t(
                  'scene3d.noWebgl',
                  'This browser did not provide a WebGL context. The 2D plan, the sheets and the export are unaffected.',
                )}
          </span>
          {fehler !== '__WEBGL_KONTEXT_VERLOREN__' && <code>{fehler}</code>}
        </div>
      )}
    </div>
  );
});

export default Scene3D;
