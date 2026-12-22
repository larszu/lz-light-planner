/**
 * iPhone- und iPad-App (Capacitor, `ios/`): die Einrichtung um die unveraenderte
 * Web-App herum. Siehe docs/ios.md.
 *
 * ─── WARUM DAS NICHT IM BROWSER-ZWEIG MITLAEUFT ──────────────────────────
 *
 * Der Browser-Bau und die Desktop-App sollen sich durch die iPhone-App nicht
 * aendern. Darum tut `nativeVorbereiten()` gar nichts, solange die App nicht in
 * der nativen Huelle laeuft (`window.Capacitor.isNativePlatform()`), und alles,
 * was die Darstellung betrifft, haengt in `mobile.css` unter `html.lzl-ios`.
 *
 * Es laeuft VOR dem ersten Rendern (src/main.tsx) und ist absichtlich synchron:
 * Wer `viewport-fit=cover` erst nach dem ersten Bild setzt, sieht die
 * Oberflaeche einmal springen.
 *
 * ─── WAS ES TUT ──────────────────────────────────────────────────────────
 *
 *  1. `html.lzl-ios` und `data-idiom="phone" | "pad"` setzen — danach greift
 *     mobile.css, und die App kann zwischen Telefon und Tablet unterscheiden.
 *  2. `viewport-fit=cover`, damit die App unter die Dynamic Island und ueber
 *     den Homebalken reicht; die Raender holt mobile.css mit `env(safe-area-*)`
 *     wieder zurueck.
 *  3. `user-scalable=no`: Der Plan hat seinen eigenen Zoom. Kneift jemand
 *     mitten im Plan und zoomt stattdessen die SEITE, steht die Kopfzeile
 *     schief und der Plan ist nicht mehr zu treffen.
 */
import './mobile.css';
import { isNativeShell } from '../utils/fileSave';

export { isNativeShell };

/** Telefon oder Tablet? Gemessen an der kurzen Kante, nicht an der Kennung. */
function idiom(): 'phone' | 'pad' {
  const kurz = Math.min(window.screen.width, window.screen.height);
  // iPhone 16 Pro Max: 440 pt kurze Kante; iPad mini: 744 pt. 600 trennt
  // sauber und bleibt richtig, wenn Apple die Geraete wieder groesser macht.
  return kurz >= 600 ? 'pad' : 'phone';
}

/**
 * Richtet die App fuer die native Huelle ein. Im Browser und in Electron ein
 * No-op. Gibt zurueck, ob sie etwas getan hat.
 */
export function nativeVorbereiten(): boolean {
  if (!isNativeShell()) return false;
  const html = document.documentElement;
  html.classList.add('lzl-native', 'lzl-ios');
  html.dataset.idiom = idiom();
  document
    .querySelector('meta[name=viewport]')
    ?.setAttribute('content', 'width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no');
  console.info(`[lzl-ios] ${html.dataset.idiom} · ${window.screen.width}x${window.screen.height} · dpr ${window.devicePixelRatio} · WebGL2 ${hatWebGL2() ? 'ja' : 'nein'}`);
  return true;
}

/**
 * Kann diese WebView die 3D-Buehnenansicht? Steht im Xcode-/Simulator-Log,
 * damit ein schwarzes 3D-Fenster nicht erst am Geraet auffaellt (der iOS-Lauf
 * in der CI prueft diese Zeile).
 */
function hatWebGL2(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}
