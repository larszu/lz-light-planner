import type { Fixture, Attachment } from '../types';

// ═══════════════════════════════════════════════════════════
// ATTACHMENTS (reusable modifiers, referenced by fixtures)
// ═══════════════════════════════════════════════════════════

export const attachmentLibrary: Attachment[] = [
  // ── Aputure Bowens-Mount Attachments ──
  {
    id: 'aputure-f10-fresnel',
    name: 'Aputure F10 Fresnel',
    type: 'fresnel',
    mountType: 'bowens',
    beamAngleOverride: 15,
    fieldAngleOverride: 45,
    zoomRangeOverride: [15, 45],
    lensTypeOverride: 'fresnel',
    // Measured with LS 600x Pro at 5600K spot 15°: 137,000 lux @ 1m
    photometricOverride: { lux: 137000, distance: 1, beamAngle: 15, colorTemp: 5600 },
    weightAdditional: 3.85,
  },
  {
    id: 'aputure-hyper-reflector',
    name: 'Aputure Hyper-Reflektor',
    type: 'reflector',
    mountType: 'bowens',
    beamAngleOverride: 55,
    fieldAngleOverride: 80,
    // Measured with LS 600x Pro at 5600K: 16,060 lux @ 1m
    photometricOverride: { lux: 16060, distance: 1, beamAngle: 55, colorTemp: 5600 },
    weightAdditional: 0.5,
  },
  {
    id: 'aputure-light-dome-iii',
    name: 'Aputure Light Dome III',
    type: 'softbox',
    mountType: 'bowens',
    beamAngleOverride: 120,
    fieldAngleOverride: 160,
    beamShapeOverride: 'circular',
    weightAdditional: 2.4,
  },
  {
    id: 'aputure-lantern-90',
    name: 'Aputure Lantern 90',
    type: 'lantern',
    mountType: 'bowens',
    beamAngleOverride: 270,
    fieldAngleOverride: 330,
    beamShapeOverride: 'circular',
    weightAdditional: 0.7,
  },
  {
    id: 'aputure-spotlight-mount',
    name: 'Aputure Spotlight Mount',
    type: 'spotlight',
    mountType: 'bowens',
    beamAngleOverride: 19,
    fieldAngleOverride: 30,
    lensTypeOverride: 'interchangeable',
    beamShapeOverride: 'circular',
    weightAdditional: 4.2,
  },
  {
    id: 'generic-barndoors-bowens',
    name: 'Torblende (Bowens)',
    type: 'barndoors',
    mountType: 'bowens',
    weightAdditional: 0.8,
  },
  {
    id: 'generic-snoot-bowens',
    name: 'Snoot (Bowens)',
    type: 'snoot',
    mountType: 'bowens',
    beamAngleOverride: 10,
    fieldAngleOverride: 18,
    weightAdditional: 0.4,
  },
];

// Helper: get attachments by mount type
export function getAttachmentsForMount(mountType: string): Attachment[] {
  return attachmentLibrary.filter((a) => a.mountType === mountType);
}

export const fixtureLibrary: Fixture[] = [
  // ═══════════════════════════════════════════════════════════
  // PROFILSCHEINWERFER (Ellipsoidal / Profile)
  // Scharfkantige Projektionen, Torblenden, Gobos möglich
  // ═══════════════════════════════════════════════════════════
  {
    id: 'etc-s4-19', name: 'Source Four 19°', manufacturer: 'ETC', category: 'profile',
    manufacturerUrl: 'https://www.etcconnect.com/Products/Entertainment-Fixtures/Source-Four/',
    datasheetUrl: 'https://www.etcconnect.com/WorkArea/DownloadAsset.aspx?id=10737460415',
    wattage: 750, lumens: 17800, beamAngle: 19, fieldAngle: 30,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'interchangeable',
    colorTemp: 3200, cri: 100, weight: 7.7, mountType: 'clamp',
    photometric: { lux: 49300, distance: 1, beamAngle: 19, colorTemp: 3200 },
    powerConnector: 'Stage Pin / Schuko', dmxChannels: 0,
  },
  {
    id: 'etc-s4-26', name: 'Source Four 26°', manufacturer: 'ETC', category: 'profile',
    manufacturerUrl: 'https://www.etcconnect.com/Products/Entertainment-Fixtures/Source-Four/',
    datasheetUrl: 'https://www.etcconnect.com/WorkArea/DownloadAsset.aspx?id=10737460435',
    wattage: 750, lumens: 17800, beamAngle: 26, fieldAngle: 38,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'interchangeable',
    colorTemp: 3200, cri: 100, weight: 7.5, mountType: 'clamp',
    photometric: { lux: 26000, distance: 1, beamAngle: 26, colorTemp: 3200 },
  },
  {
    id: 'etc-s4-36', name: 'Source Four 36°', manufacturer: 'ETC', category: 'profile',
    manufacturerUrl: 'https://www.etcconnect.com/Products/Entertainment-Fixtures/Source-Four/',
    datasheetUrl: 'https://www.etcconnect.com/WorkArea/DownloadAsset.aspx?id=10737460423',
    wattage: 750, lumens: 17800, beamAngle: 36, fieldAngle: 52,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'interchangeable',
    colorTemp: 3200, cri: 100, weight: 7.3, mountType: 'clamp',
    photometric: { lux: 13700, distance: 1, beamAngle: 36, colorTemp: 3200 },
  },
  {
    id: 'etc-s4-50', name: 'Source Four 50°', manufacturer: 'ETC', category: 'profile',
    manufacturerUrl: 'https://www.etcconnect.com/Products/Entertainment-Fixtures/Source-Four/',
    datasheetUrl: 'https://www.etcconnect.com/WorkArea/DownloadAsset.aspx?id=10737460305',
    wattage: 750, lumens: 17800, beamAngle: 50, fieldAngle: 70,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'interchangeable',
    colorTemp: 3200, cri: 100, weight: 7.1, mountType: 'clamp',
    photometric: { lux: 7100, distance: 1, beamAngle: 50, colorTemp: 3200 },
  },
  {
    id: 'etc-s4-zoom-15-30', name: 'Source Four Zoom 15–30°', manufacturer: 'ETC', category: 'profile',
    manufacturerUrl: 'https://www.etcconnect.com/Products/Entertainment-Fixtures/Source-Four/',
    datasheetUrl: 'https://www.etcconnect.com/WorkArea/DownloadAsset.aspx?id=10737460417',
    wattage: 750, lumens: 17800, beamAngle: 22, fieldAngle: 35,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [15, 30],
    colorTemp: 3200, cri: 100, weight: 8.6, mountType: 'clamp',
    photometric: { lux: 26000, distance: 1, beamAngle: 22, colorTemp: 3200 },
  },
  {
    id: 'etc-s4-zoom-25-50', name: 'Source Four Zoom 25–50°', manufacturer: 'ETC', category: 'profile',
    manufacturerUrl: 'https://www.etcconnect.com/Products/Entertainment-Fixtures/Source-Four/',
    datasheetUrl: 'https://www.etcconnect.com/WorkArea/DownloadAsset.aspx?id=10737460396',
    wattage: 750, lumens: 17800, beamAngle: 37, fieldAngle: 55,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [25, 50],
    colorTemp: 3200, cri: 100, weight: 8.6, mountType: 'clamp',
    photometric: { lux: 13700, distance: 1, beamAngle: 37, colorTemp: 3200 },
  },
  {
    id: 'etc-s4led-s3', name: 'Source Four LED S3', manufacturer: 'ETC', category: 'profile',
    manufacturerUrl: 'https://www.etcconnect.com/Products/Lighting-Fixtures/Source-Four-LED-Series-3/Features.aspx',
    datasheetUrl: 'https://www.etcconnect.com/Products/Entertainment-Fixtures/Source-Four-LED-Series-3/Features.aspx',
    wattage: 171, lumens: 8667, beamAngle: 26, fieldAngle: 38,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'interchangeable',
    colorTemp: 0, colorTempRange: [2700, 6500], cri: 95, weight: 8.4, mountType: 'clamp',
    photometric: { lux: 16000, distance: 1, beamAngle: 26, colorTemp: 5600 },
    powerConnector: 'powerCON TRUE1', dmxChannels: 5,
  },
  {
    // Robert Juliat DSEN074_714SX2 (read 2026-09-27): a tungsten PROFILE SPOT,
    // not a followspot. CP91 2500 W, 65,000 lm, 3200 K; zoom 15°–40° field
    // angle; 20 kg (23.2 kg is the shipping weight); Schuko on an attached
    // cord, no DMX. The datasheet gives no beam angle; 8° stays as it was.
    id: 'robert-juliat-714', name: '714SX2', manufacturer: 'Robert Juliat', category: 'profile',
    datasheetUrl: 'https://www.robertjuliat.com/Product_Specifications/Fiches_EN/Standard/DSEN074_714SX2.pdf',
    wattage: 2500, lumens: 65000, beamAngle: 8, fieldAngle: 15,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [15, 40],
    colorTemp: 3200, weight: 20, mountType: 'yoke',
    photometric: { lux: 20000, distance: 5, beamAngle: 15, colorTemp: 3200 },
    powerConnector: 'Schuko (CEE 7/7)', dmxChannels: 0,
  },

  // ═══════════════════════════════════════════════════════════
  // STUFENLINSEN (Fresnel)
  // Weicher Rand, stufenlose Fokussierung, Washlicht
  // ═══════════════════════════════════════════════════════════
  {
    id: 'fresnel-1kw', name: '1 kW Fresnel', manufacturer: 'Generic', category: 'fresnel',
    wattage: 1000, lumens: 20000, beamAngle: 15, fieldAngle: 55,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'fresnel', zoomRange: [15, 55],
    colorTemp: 3200, weight: 5.5, mountType: 'clamp',
  },
  {
    id: 'fresnel-2kw', name: '2 kW Fresnel', manufacturer: 'Generic', category: 'fresnel',
    wattage: 2000, lumens: 44000, beamAngle: 12, fieldAngle: 60,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'fresnel', zoomRange: [12, 60],
    colorTemp: 3200, weight: 10.2, mountType: 'clamp',
  },
  {
    // ETC datasheet "ColorSource Fresnel V" (read 2026-09-27): 5330 lm max,
    // 149 W full on, zoom 13°–44°, spot beam 13° / field 22.8°, 86,166 cd at
    // 13° direct (76,845 cd at 5600 K), 6.24 kg, powerCON TRUE1, 9 DMX profiles (p. 6).
    // CCT range and CRI are not in the datasheet and stay as they were.
    id: 'etc-cs-fresnel', name: 'ColorSource Fresnel V', manufacturer: 'ETC', category: 'fresnel',
    manufacturerUrl: 'https://www.etcconnect.com/Products/Lighting-Fixtures/ColorSource/Fixtures.aspx',
    datasheetUrl: 'https://www.etcconnect.com/Products/Entertainment-Fixtures/ColorSource-Fresnel-V/Features.aspx',
    wattage: 149, lumens: 5330, beamAngle: 13, fieldAngle: 22.8,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'fresnel', zoomRange: [13, 44],
    colorTemp: 0, colorTempRange: [2700, 6500], cri: 92, weight: 6.24, mountType: 'clamp',
    photometric: { lux: 76845, distance: 1, beamAngle: 13, colorTemp: 5600 },
    powerConnector: 'powerCON TRUE1', dmxChannels: 8,
    dmxModes: [
      { id: 'stn', name: 'Stn: Standard', channels: 8, origin: 'manual', evidence: 'ETC datasheet ColorSource Fresnel V, p. 6 (default mode)' },
      { id: 'rgb', name: 'RGB', channels: 4, origin: 'manual', evidence: 'ETC datasheet ColorSource Fresnel V, p. 6' },
      { id: '1ch', name: '1ch: 1-channel', channels: 1, origin: 'manual', evidence: 'ETC datasheet ColorSource Fresnel V, p. 6' },
      { id: 'dir', name: 'Dir: Direct', channels: 10, origin: 'manual', evidence: 'ETC datasheet ColorSource Fresnel V, p. 6' },
      { id: '6ch', name: '6ch: 6-channel', channels: 6, origin: 'manual', evidence: 'ETC datasheet ColorSource Fresnel V, p. 6' },
      { id: 'cct', name: 'CCT: Studio', channels: 8, origin: 'manual', evidence: 'ETC datasheet ColorSource Fresnel V, p. 6' },
      { id: 'st2', name: 'St2: Standard 16-bit', channels: 12, origin: 'manual', evidence: 'ETC datasheet ColorSource Fresnel V, p. 6' },
      { id: 'dr2', name: 'Dr2: Direct 16-bit', channels: 16, origin: 'manual', evidence: 'ETC datasheet ColorSource Fresnel V, p. 6' },
      { id: 'ct2', name: 'CT2: Studio 16-bit', channels: 10, origin: 'manual', evidence: 'ETC datasheet ColorSource Fresnel V, p. 6' },
    ],
  },

  // ═══════════════════════════════════════════════════════════
  // PAR-SCHEINWERFER
  // CP62=NSP (kreisrund), CP61=MFL (elliptisch!), CP60=WFL (elliptisch!)
  // ═══════════════════════════════════════════════════════════
  {
    id: 'par64-cp62-nsp', name: 'PAR64 CP62 (NSP)', manufacturer: 'Generic', category: 'par',
    wattage: 1000, lumens: 33000, beamAngle: 12, fieldAngle: 24,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'reflector',
    colorTemp: 3200, weight: 3.5, mountType: 'clamp',
  },
  {
    id: 'par64-cp61-mfl', name: 'PAR64 CP61 (MFL)', manufacturer: 'Generic', category: 'par',
    wattage: 1000, lumens: 33000, beamAngle: 21, fieldAngle: 28,
    beamShape: 'elliptical', beamRatioWH: 2.0, lensType: 'reflector',
    colorTemp: 3200, weight: 3.5, mountType: 'clamp',
  },
  {
    id: 'par64-cp60-wfl', name: 'PAR64 CP60 (WFL)', manufacturer: 'Generic', category: 'par',
    wattage: 1000, lumens: 33000, beamAngle: 48, fieldAngle: 70,
    beamShape: 'elliptical', beamRatioWH: 1.7, lensType: 'reflector',
    colorTemp: 3200, weight: 3.5, mountType: 'clamp',
  },
  {
    id: 'par56-mfl', name: 'PAR56 MFL 300W', manufacturer: 'Generic', category: 'par',
    wattage: 300, lumens: 6600, beamAngle: 20, fieldAngle: 40,
    beamShape: 'elliptical', beamRatioWH: 1.8, lensType: 'reflector',
    colorTemp: 3200, weight: 1.5, mountType: 'clamp',
  },

  // ═══════════════════════════════════════════════════════════
  // LED WASH / FLÄCHENLEUCHTEN
  // ═══════════════════════════════════════════════════════════
  {
    id: 'adj-mega-hex-par', name: 'Mega HEX Par', manufacturer: 'ADJ', category: 'wash',
    datasheetUrl: 'https://www.adj.com/mega-hex-par',
    wattage: 30, lumens: 680, beamAngle: 25, fieldAngle: 40,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'fixed',
    colorTemp: 0, weight: 1.4, mountType: 'clamp', dmxChannels: 12,
  },
  {
    // Chauvet product page and user manual Rev. 1 (read 2026-09-27): 150 W at
    // 230 V, 5,567 lm, beam 25.4° / field 39°, 1,106 lux at 5 m, 2,800–10,000 K,
    // 6.6 kg, Seetronic Powerkon IP65, personalities 6/8/9/13/14CH.
    id: 'chauvet-colordash-h18ip', name: 'COLORdash PAR H18 XIP', manufacturer: 'Chauvet Professional', category: 'wash',
    datasheetUrl: 'https://chauvetprofessional.com/product/colordash-par-h18-xip/',
    wattage: 150, lumens: 5567, beamAngle: 25.4, fieldAngle: 39,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'fixed',
    colorTemp: 0, colorTempRange: [2800, 10000], ipRating: 'IP65', weight: 6.6, mountType: 'clamp',
    photometric: { lux: 1106, distance: 5, beamAngle: 25.4, colorTemp: 8439 },
    powerConnector: 'Seetronic Powerkon IP65', dmxChannels: 14,
    dmxModes: [
      { id: '6ch', name: '6CH', channels: 6, origin: 'manual', evidence: 'Chauvet user manual COLORdash Par-H18XIP Rev. 1' },
      { id: '8ch', name: '8CH', channels: 8, origin: 'manual', evidence: 'Chauvet user manual COLORdash Par-H18XIP Rev. 1' },
      { id: '9ch', name: '9CH', channels: 9, origin: 'manual', evidence: 'Chauvet user manual COLORdash Par-H18XIP Rev. 1' },
      { id: '13ch', name: '13CH', channels: 13, origin: 'manual', evidence: 'Chauvet user manual COLORdash Par-H18XIP Rev. 1' },
      { id: '14ch', name: '14CH', channels: 14, origin: 'manual', evidence: 'Chauvet user manual COLORdash Par-H18XIP Rev. 1' },
    ],
  },
  {
    id: 'elation-sixpar-300', name: 'SixPar 300', manufacturer: 'Elation', category: 'wash',
    datasheetUrl: 'https://www.elationlighting.com/sixpar-300',
    wattage: 220, lumens: 4200, beamAngle: 15, fieldAngle: 25,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'fixed',
    colorTemp: 0, weight: 8.1, mountType: 'clamp', dmxChannels: 10,
  },
  {
    id: 'generic-led-par-54x3', name: 'LED PAR 54×3 W RGBW', manufacturer: 'Generic', category: 'wash',
    wattage: 162, lumens: 3200, beamAngle: 25, fieldAngle: 45,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'fixed',
    colorTemp: 0, weight: 2.8, mountType: 'clamp', dmxChannels: 8,
  },
  {
    id: 'etc-cs-par', name: 'ColorSource PAR', manufacturer: 'ETC', category: 'wash',
    manufacturerUrl: 'https://www.etcconnect.com/Products/Entertainment-Fixtures/ColorSource-PAR/Features.aspx',
    datasheetUrl: 'https://www.etcconnect.com/Products/Entertainment-Fixtures/ColorSource-PAR/Features.aspx',
    wattage: 90, lumens: 3250, beamAngle: 25, fieldAngle: 50,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'fixed',
    colorTemp: 0, colorTempRange: [2700, 6500], cri: 92, weight: 3.8, mountType: 'clamp', dmxChannels: 5,
  },

  // ═══════════════════════════════════════════════════════════
  // LED SPOT
  // ═══════════════════════════════════════════════════════════

  // ═══════════════════════════════════════════════════════════
  // BEAM-EFFEKTLEUCHTEN
  // ═══════════════════════════════════════════════════════════

  // ═══════════════════════════════════════════════════════════
  // MOVING HEAD WASH
  // ═══════════════════════════════════════════════════════════
  {
    id: 'martin-mac-aura-xb', name: 'MAC Aura XB', manufacturer: 'Martin / Harman', category: 'moving-wash',
    manufacturerUrl: 'https://www.martin.com/en-US/products/mac-aura-xb',
    datasheetUrl: 'https://www.martin.com/en/products/mac-aura-xb',
    wattage: 270, lumens: 6000, beamAngle: 11, fieldAngle: 58,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [11, 58],
    colorTemp: 0, weight: 6.6, mountType: 'yoke', dmxChannels: 23,
  },
  {
    id: 'robe-robin-600-ledwash', name: 'Robin 600 LEDWash', manufacturer: 'Robe', category: 'moving-wash',
    manufacturerUrl: 'https://www.robe.cz/ledwash-600',
    datasheetUrl: 'https://cdn.aws.robe.cz/print/en_product_513.pdf',
    wattage: 270, lumens: 9500, beamAngle: 15, fieldAngle: 60,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [15, 60],
    colorTemp: 0, weight: 9.7, mountType: 'yoke', dmxChannels: 18,
  },
  {
    id: 'robe-robin-ledbeam-150', name: 'Robin LEDBeam 150', manufacturer: 'Robe', category: 'moving-wash',
    manufacturerUrl: 'https://www.robe.cz/ledbeam-150',
    datasheetUrl: 'https://www.robe.cz/ledbeam-150',
    wattage: 220, lumens: 2842, beamAngle: 3.8, fieldAngle: 60,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [3.8, 60],
    colorTemp: 0, colorTempRange: [2700, 8000], weight: 5.7, mountType: 'yoke', dmxChannels: 22,
  },
  {
    id: 'chauvet-rogue-r2-wash', name: 'Rogue R2 Wash', manufacturer: 'Chauvet Professional', category: 'moving-wash',
    manufacturerUrl: 'https://chauvetprofessional.com/product/rogue-r2-wash/',
    datasheetUrl: 'https://www.chauvetprofessional.com/products/rogue-r2-wash/',
    wattage: 270, lumens: 8200, beamAngle: 12, fieldAngle: 49,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [12, 49],
    colorTemp: 0, weight: 10.1, mountType: 'yoke', dmxChannels: 21,
  },
  {
    id: 'martin-mac-aura-pxl', name: 'MAC Aura PXL', manufacturer: 'Martin / Harman', category: 'moving-wash',
    manufacturerUrl: 'https://www.martin.com/en-US/products/mac-aura-pxl',
    datasheetUrl: 'https://www.martin.com/en/products/mac-aura-pxl',
    wattage: 560, lumens: 10500, beamAngle: 6, fieldAngle: 59,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [6, 59],
    colorTemp: 0, colorTempRange: [2000, 10000], weight: 15.6, mountType: 'yoke', dmxChannels: 32,
  },
  {
    id: 'glp-impression-x4', name: 'impression X4', manufacturer: 'GLP', category: 'moving-wash',
    datasheetUrl: 'https://glp.de/en/?view=article&id=848&catid=55',
    wattage: 350, lumens: 5085, beamAngle: 7, fieldAngle: 50,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [7, 50],
    colorTemp: 0, weight: 7.9, mountType: 'yoke',
  },
  {
    id: 'robe-robin-spiider', name: 'Robin Spiider', manufacturer: 'Robe', category: 'moving-wash',
    manufacturerUrl: 'https://www.robe.cz/spiider',
    datasheetUrl: 'https://www.robe.cz/spiider',
    wattage: 600, lumens: 11000, beamAngle: 4, fieldAngle: 50,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [4, 50],
    colorTemp: 0, colorTempRange: [2700, 8000], weight: 13.3, mountType: 'yoke', dmxChannels: 49,
  },

  // ═══════════════════════════════════════════════════════════
  // MOVING HEAD SPOT
  // ═══════════════════════════════════════════════════════════
  {
    id: 'martin-mac-viper-profile', name: 'MAC Viper Profile', manufacturer: 'Martin / Harman', category: 'moving-spot',
    manufacturerUrl: 'https://www.martin.com/en-US/products/mac-viper-profile',
    datasheetUrl: 'https://www.martin.com/en/products/mac-viper-profile',
    wattage: 1000, lumens: 26000, beamAngle: 10, fieldAngle: 44,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [10, 44],
    colorTemp: 6000, weight: 37.2, mountType: 'yoke', dmxChannels: 26,
  },
  {
    id: 'robe-robin-t1-profile', name: 'Robin T1 Profile', manufacturer: 'Robe', category: 'moving-spot',
    manufacturerUrl: 'https://www.robe.cz/t1-profile',
    datasheetUrl: 'https://www.robe.cz/t1-profile',
    wattage: 468, lumens: 12600, beamAngle: 5, fieldAngle: 50,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [5, 50],
    colorTemp: 0, weight: 24.5, mountType: 'yoke', dmxChannels: 35,
  },
  {
    id: 'chauvet-maverick-mk3-profile', name: 'Maverick MK3 Profile', manufacturer: 'Chauvet Professional', category: 'moving-spot',
    manufacturerUrl: 'https://chauvetprofessional.com/product/maverick-mk3-profile/',
    datasheetUrl: 'https://chauvetprofessional.com/product/maverick-mk3-profile/',
    wattage: 1180, lumens: 23000, beamAngle: 5.9, fieldAngle: 7.6,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [5.9, 64.1],
    colorTemp: 7441, weight: 34.7, mountType: 'yoke', dmxChannels: 38,
  },
  // ── Ayrton (LED-Movingheads) ──
  // Read on the manufacturer pages 2026-12-22: power maximum, total luminaire
  // output, CCT, weight, zoom. Two-version models carry the S version. The
  // pages give no beam/field pair, so beamAngle/fieldAngle 10° are placeholders.
  { id: 'ayrton-ghibli', name: 'Ghibli', manufacturer: 'Ayrton', category: 'moving-spot',
  manufacturerUrl: 'https://www.ayrton.eu/produit/ghibli/',
  datasheetUrl: 'https://www.ayrton.eu/products/ghibli/',
    wattage: 800, lumens: 23000, beamAngle: 10, fieldAngle: 10,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [7, 56],
    colorTemp: 7000, weight: 35.6, mountType: 'yoke' },
  { id: 'ayrton-diablo', name: 'Diablo', manufacturer: 'Ayrton', category: 'moving-spot',
  manufacturerUrl: 'https://www.ayrton.eu/produit/diablo/',
  datasheetUrl: 'https://www.ayrton.eu/products/diablo/',
    wattage: 550, lumens: 19000, beamAngle: 10, fieldAngle: 10,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [7, 53],
    colorTemp: 7000, weight: 22, mountType: 'yoke' },
  { id: 'ayrton-khamsin', name: 'Khamsin-S', manufacturer: 'Ayrton', category: 'moving-spot',
  manufacturerUrl: 'https://www.ayrton.eu/produit/khamsin/',
  datasheetUrl: 'https://www.ayrton.eu/products/khamsin-s/',
    wattage: 1150, lumens: 40000, beamAngle: 10, fieldAngle: 10,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [7, 58],
    colorTemp: 7000, weight: 39.8, mountType: 'yoke' },
  { id: 'ayrton-domino-lt', name: 'Domino LT', manufacturer: 'Ayrton', category: 'moving-spot',
  manufacturerUrl: 'https://www.ayrton.eu/produit/domino-lt/',
  datasheetUrl: 'https://www.ayrton.eu/products/domino-lt/',
    wattage: 1600, lumens: 51000, beamAngle: 10, fieldAngle: 10,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [3.5, 53],
    colorTemp: 6700, weight: 60, mountType: 'yoke', ipRating: 'IP65' },
  { id: 'ayrton-mistral', name: 'Mistral', manufacturer: 'Ayrton', category: 'moving-spot',
  manufacturerUrl: 'https://www.ayrton.eu/produit/mistral/',
  datasheetUrl: 'https://www.ayrton.eu/products/mistral/',
    wattage: 550, lumens: 18000, beamAngle: 10, fieldAngle: 10,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [6.7, 53],
    colorTemp: 7000, weight: 18.9, mountType: 'yoke' },
  { id: 'ayrton-perseo-profile', name: 'Perseo Profile', manufacturer: 'Ayrton', category: 'moving-spot',
  manufacturerUrl: 'https://www.ayrton.eu/produit/perseo-profile/',
  datasheetUrl: 'https://www.ayrton.eu/products/perseo-profile/',
    wattage: 800, lumens: 30000, beamAngle: 10, fieldAngle: 10,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [7, 58],
    colorTemp: 6900, weight: 38.8, mountType: 'yoke', ipRating: 'IP65' },
  { id: 'ayrton-karif-lt', name: 'Karif LT', manufacturer: 'Ayrton', category: 'moving-spot',
  manufacturerUrl: 'https://www.ayrton.eu/produit/karif-lt/',
  datasheetUrl: 'https://www.ayrton.eu/products/karif-lt/',
    wattage: 550, lumens: 14000, beamAngle: 10, fieldAngle: 10,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [2.8, 47],
    colorTemp: 7000, weight: 27, mountType: 'yoke' },
  { id: 'ayrton-bora', name: 'Bora-S', manufacturer: 'Ayrton', category: 'moving-wash',
  manufacturerUrl: 'https://www.ayrton.eu/produit/bora/',
  datasheetUrl: 'https://www.ayrton.eu/products/bora-s/',
    wattage: 1150, lumens: 40000, beamAngle: 10, fieldAngle: 10,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [8, 64],
    colorTemp: 6800, weight: 37.8, mountType: 'yoke' },
  // ── Weitere Movingheads/Scheinwerfer ──
  // Power, lumens and weight re-read 2026-12-22; 34 fixtures had carried the
  // same copied values (307 W, 8200 lm, 42.5 kg). The last eight carry a source
  // per value in `specSource`. `lumens: 0` means: the manufacturer states none;
  // those two are calculated from the published illuminance.
  // ETC: weight with shutter barrel, without lens tube. Chauvet: power at 230 V.
  // MAC Encore: typical power, the page gives no maximum.
  { id: 'etc-s4-led-s3-lustr', name: 'Source Four LED Series 3 Lustr X8', manufacturer: 'ETC', category: 'profile',
  manufacturerUrl: 'https://www.etcconnect.com/Products/Lighting-Fixtures/Source-Four-LED-Series-3/Features.aspx',
  datasheetUrl: 'https://www.etcconnect.com/Products/Entertainment-Fixtures/Source-Four-LED-Series-3/Features.aspx',
    wattage: 307, lumens: 10889, beamAngle: 10, fieldAngle: 10,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'interchangeable',
    colorTemp: 0, cri: 90, weight: 8.87, mountType: 'clamp' },
  { id: 'etc-colorsource-spot', name: 'ColorSource Spot', manufacturer: 'ETC', category: 'profile',
  manufacturerUrl: 'https://www.etcconnect.com/workarea/DownloadAsset.aspx?id=10737484146',
  datasheetUrl: 'https://www.etcconnect.com/Products/Lighting-Fixtures/ColorSource-Spot/Features.aspx',
    wattage: 166, lumens: 6932, beamAngle: 10, fieldAngle: 10,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'interchangeable',
    colorTemp: 0, weight: 7.7, mountType: 'clamp' },
  { id: 'chauvet-maverick-storm-1-wash', name: 'Maverick Storm 1 Wash', manufacturer: 'Chauvet Professional', category: 'moving-wash',
  manufacturerUrl: 'https://chauvetprofessional.com/product/maverick-storm-1-wash/',
  datasheetUrl: 'https://chauvetprofessional.com/product/maverick-storm-1-wash/',
    wattage: 461, lumens: 6000, beamAngle: 7, fieldAngle: 11,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [6.7, 56.5],
    colorTemp: 0, colorTempRange: [2800, 10000], weight: 27, mountType: 'yoke', ipRating: 'IP65' },
  { id: 'elation-proteus-maximus', name: 'Proteus Maximus', manufacturer: 'Elation', category: 'moving-spot',
  manufacturerUrl: 'https://www.elationlighting.com/products/proteus-maximus',
  datasheetUrl: 'https://www.elationlighting.com/products/proteus-maximus',
    wattage: 1400, lumens: 38615, beamAngle: 41.2, fieldAngle: 51,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [4.8, 41.2],
    colorTemp: 6500, cri: 70, weight: 53, mountType: 'yoke', ipRating: 'IP65', dmxChannels: 37,
    specSource: {
      wattage: { value: '1400', source: 'Elation product page: "Max Power Consumption 1,400W"' },
      lumens: { value: '38615', source: 'Elation photometric test report PRM992 DL 005 (7/22/2019), zoom out, integrating sphere: 38615 lm; zoom in: 15756 lm. The product page advertises "50,000 Total Lumen Output"' },
      beamAngle: { value: '41.2', source: 'Elation photometric test report, zoom out: 41.2° (50%)' },
      fieldAngle: { value: '51', source: 'Elation photometric test report, zoom out: 51° (10%)' },
      colorTemp: { value: '6500', source: 'Elation product page: "950W 6,500K Bright White LED Engine"' },
      weight: { value: '53', source: 'Elation product page: "117 lbs. (53kg)"' },
    } },
  // Robe iFORTE LTX WB leaflet (read 2026-09-27), XP engine: max. 1,250 W,
  // 43,800 lm (goniophotometer), 355,000 lx at 5 m, 6,700 K, CTO 3,000–6,700 K,
  // CRI 70, zoom 3.5°–52°, 49 kg, powerCON TRUE1, one DMX mode with 54
  // channels. No field angle in the leaflet; 10° stays as it was.
  { id: 'robe-iforte-ltx', name: 'iFORTE LTX WB', manufacturer: 'Robe', category: 'moving-spot',
  manufacturerUrl: 'https://www.robe.cz/products/iforte-ltx',
  datasheetUrl: 'https://www.robe.cz/iforte-ltx-wb',
    wattage: 1250, lumens: 43800, beamAngle: 3.5, fieldAngle: 10,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [3.5, 52],
    colorTemp: 6700, colorTempRange: [3000, 6700], cri: 70, weight: 49, mountType: 'yoke', ipRating: 'IP65',
    photometric: { lux: 355000, distance: 5, beamAngle: 3.5, colorTemp: 6700 },
    powerConnector: 'powerCON TRUE1', dmxChannels: 54,
    dmxModes: [{ id: 'mode-1', name: 'Mode 1', channels: 54, origin: 'manual', evidence: 'Robe iFORTE LTX WB leaflet: DMX protocol modes 1, control channels 54' }] },
  { id: 'martin-mac-encore-perf-cld', name: 'MAC Encore Performance CLD', manufacturer: 'Martin / Harman', category: 'moving-spot',
  datasheetUrl: 'https://www.martin.com/en/products/mac-encore-performance-cld',
    wattage: 596, lumens: 11600, beamAngle: 10, fieldAngle: 10,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [12, 48],
    colorTemp: 6000, weight: 31, mountType: 'yoke' },
  { id: 'martin-mac-aura-xip', name: 'MAC Aura XIP', manufacturer: 'Martin / Harman', category: 'moving-wash',
  manufacturerUrl: 'https://www.martin.com/en-US/products/mac-aura-xip',
  datasheetUrl: 'https://www.martin.com/en/products/mac-aura-xip',
    wattage: 340, lumens: 6000, beamAngle: 6.3, fieldAngle: 8.8,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [6.3, 35.3],
    colorTemp: 0, weight: 8.95, mountType: 'yoke', ipRating: 'IP54' },
  { id: 'elation-fuze-max-profile', name: 'Fuze Max Profile', manufacturer: 'Elation', category: 'moving-spot',
  manufacturerUrl: 'https://www.elationlighting.com/products/fuze-max-profile',
  datasheetUrl: 'https://www.elationlighting.com/products/fuze-max-profile',
    wattage: 1126, lumens: 21000, beamAngle: 50.3, fieldAngle: 55,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [6.6, 50.3],
    colorTemp: 6500, colorTempRange: [2400, 8500], cri: 92, weight: 34.6, mountType: 'yoke', ipRating: 'IP20',
    specSource: {
      wattage: { value: '1126', source: 'Elation data sheet: "1126W Max Power Consumption"' },
      lumens: { value: '21000', source: 'Elation data sheet: "21.000 Total Lumen Output"' },
      beamAngle: { value: '50.3', source: 'Elation data sheet: "Beam Angle 6.6° - 50.3°", wide end' },
      fieldAngle: { value: '55', source: 'Elation data sheet: "Field Angle 7.8° - 55°", wide end' },
      colorTemp: { value: '6500', source: 'Elation data sheet: "800W 6,500K RGBMA LED Engine"' },
      weight: { value: '34.6', source: 'Elation data sheet: "76.3 lbs. (34.6kg)"' },
    } },
  { id: 'sgm-p6', name: 'P-6', manufacturer: 'SGM', category: 'flood',
  datasheetUrl: 'https://www.sgmlighting.com/products/p%c2%b76',
    wattage: 630, lumens: 18297, beamAngle: 11, fieldAngle: 20,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'fixed',
    colorTemp: 0, colorTempRange: [2000, 10000], weight: 14.5, mountType: 'yoke', ipRating: 'IP66' },
  { id: 'adj-vizi-beam-12rx', name: 'Vizi Beam 12RX', manufacturer: 'ADJ', category: 'moving-beam',
  manufacturerUrl: 'https://www.adj.com/products/vizi-beam-12rx',
  datasheetUrl: 'https://www.adj.com/cdn/shop/files/2ca72f044fa2e035f0dc8f48c1a55abdec2db15c_Vizi_Beam_12RX_Photometrics_Test_Report.PDF.pdf',
    wattage: 371, lumens: 9406, beamAngle: 0.8, fieldAngle: 1.8,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'fixed',
    colorTemp: 7800, cri: 73.8, weight: 18, mountType: 'yoke',
    specSource: {
      wattage: { value: '371', source: 'ADJ product page: "Max power consumption: 384W (@120V), 371W (@230V)"' },
      lumens: { value: '9406', source: 'ADJ photometric test report (2/6/2020): "Output: 9406 lm"' },
      beamAngle: { value: '0.8', source: 'ADJ photometric test report: beam angle 50% 0.8°. The product page rounds to a "2-degree beam angle"' },
      fieldAngle: { value: '1.8', source: 'ADJ photometric test report: field angle 10% 1.8°' },
      colorTemp: { value: '7800', source: 'ADJ product page: "Color temperature: 7800K"; test report: 7574 K' },
      weight: { value: '18', source: 'ADJ product page: "39.7 lbs. / 18 kg."' },
    } },
  { id: 'astera-ax1-pixeltube', name: 'AX1 PixelTube', manufacturer: 'Astera', category: 'cyc',
  manufacturerUrl: 'https://astera-led.com/products/ax1-pixeltube/',
  datasheetUrl: 'https://astera-led.com/products/ax1-pixeltube/',
    wattage: 28, lumens: 723, beamAngle: 120, fieldAngle: 180,
    beamShape: 'linear', beamRatioWH: 8, lensType: 'fixed',
    colorTemp: 0, weight: 1, mountType: 'clamp', ipRating: 'IP65' },
  // Values read 2026-12-22 (no page on the maker's own domain, so no link field):
  // https://www.la-bs.com/Objets/ROGUE_R2SPOT_me.pdf
  { id: 'chauvet-rogue-r2-spot', name: 'Rogue R2 Spot', manufacturer: 'Chauvet Professional', category: 'moving-spot',
    wattage: 301, lumens: 0, beamAngle: 16.5, fieldAngle: 16.5,
    photometric: { lux: 5000, distance: 5, beamAngle: 16.5 },
    beamShape: 'circular', beamRatioWH: 1, lensType: 'fixed',
    colorTemp: 6800, weight: 21.2, mountType: 'yoke',
    specSource: {
      wattage: { value: '301', source: 'Chauvet user manual Rev. 4 (2014, copy at la-bs.com), technical specifications: 301 W at 230 V' },
      lumens: { value: '0', source: 'not stated by the manufacturer; the calculation uses 5,000 lux at 5 m from the user manual' },
      beamAngle: { value: '16.5', source: 'Chauvet user manual Rev. 4: "Beam angle 16.5°"' },
      fieldAngle: { value: '16.5', source: 'not stated by the manufacturer; set to the beam angle' },
      colorTemp: { value: '6800', source: 'not stated by the manufacturer' },
      weight: { value: '21.2', source: 'Chauvet user manual Rev. 4: "46.6 lb (21.2 kg)"' },
    } },
  { id: 'chauvet-colordash-par-h12x', name: 'COLORdash Par H12X IP', manufacturer: 'Chauvet Professional', category: 'par',
  manufacturerUrl: 'https://chauvetprofessional.com/product/colordash-par-h12x-ip/',
  datasheetUrl: 'https://chauvetprofessional.com/product/colordash-par-h12x-ip/',
    wattage: 123, lumens: 4532, beamAngle: 22.2, fieldAngle: 36.9,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'fixed',
    colorTemp: 0, colorTempRange: [2800, 10000], weight: 5.4, mountType: 'clamp', ipRating: 'IP65' },
  { id: 'robe-ledbeam-350', name: 'LEDBeam 350', manufacturer: 'Robe', category: 'moving-wash',
  manufacturerUrl: 'https://www.robe.cz/ledbeam-350',
  datasheetUrl: 'https://www.robe.cz/ledbeam-350',
    wattage: 450, lumens: 8200, beamAngle: 10, fieldAngle: 10,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [3.8, 60],
    colorTemp: 0, colorTempRange: [2700, 8000], weight: 9.9, mountType: 'yoke' },
  { id: 'elation-kl-panel-xl', name: 'KL Panel XL', manufacturer: 'Elation', category: 'led-panel',
  manufacturerUrl: 'https://www.elationlighting.com/products/kl-panel-xl',
  datasheetUrl: 'https://www.elationlighting.com/products/kl-panel-xl',
    wattage: 544, lumens: 44000, beamAngle: 111, fieldAngle: 155.4,
    beamShape: 'rectangular', beamRatioWH: 1.33, lensType: 'fixed',
    colorTemp: 0, colorTempRange: [2000, 10000], cri: 95, weight: 17.2, mountType: 'yoke', ipRating: 'IP20',
    specSource: {
      wattage: { value: '544', source: 'Elation data sheet: "Max Power Consumption 544W"' },
      lumens: { value: '44000', source: 'Elation data sheet: "up to 44,000 Total Lumen Output"; test report, no diffuser, 2700K: 43729 lm' },
      beamAngle: { value: '111', source: 'Elation data sheet, without diffuser: 111° (with diffuser 101°)' },
      fieldAngle: { value: '155.4', source: 'Elation data sheet, without diffuser: 155.4° (with diffuser 159.4°)' },
      weight: { value: '17.2', source: 'Elation data sheet: "37.9 lbs. (17.2 kg)"' },
    } },
  { id: 'adj-focus-spot-6z', name: 'Focus Spot 6Z', manufacturer: 'ADJ', category: 'moving-spot',
  manufacturerUrl: 'https://www.adj.com/products/focus-spot-6z',
  datasheetUrl: 'https://www.adj.com/cdn/shop/files/5b03deeea8a3b05cf73b1ff7baade8c25249dd12_Focus_Spot_6Z_Zoom_Out_Photometric_Test_Report.pdf',
    wattage: 380, lumens: 10549, beamAngle: 28.2, fieldAngle: 31.2,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [9, 28.2],
    colorTemp: 15649, cri: 75.4, weight: 20, mountType: 'yoke',
    specSource: {
      wattage: { value: '380', source: 'ADJ product page: "Max power consumption: 380W"' },
      lumens: { value: '10549', source: 'ADJ photometric test report (12/5/2019), zoom out: "Output: 10549 lm"; the product page says "11,000 Lumens"' },
      beamAngle: { value: '28.2', source: 'ADJ photometric test report, zoom out: beam angle 50% 28.2°' },
      fieldAngle: { value: '31.2', source: 'ADJ photometric test report, zoom out: field angle 10% 31.2°' },
      colorTemp: { value: '15649', source: 'ADJ photometric test report, zoom out: "15649 K"; the product page only says "Cool White LED"' },
      weight: { value: '20', source: 'ADJ product page: "43.6 lbs. / 20 kg."' },
    } },
  { id: 'chauvet-rogue-r1-beamwash', name: 'Rogue R1 BeamWash', manufacturer: 'Chauvet Professional', category: 'moving-wash',
  manufacturerUrl: 'https://chauvetprofessional.com/product/rogue-r1-beamwash/',
  datasheetUrl: 'https://chauvetprofessional.com/product/rogue-r1-beamwash/',
    wattage: 284, lumens: 3967, beamAngle: 4, fieldAngle: 5,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [3.4, 67.7],
    colorTemp: 0, colorTempRange: [2800, 10000], weight: 5.35, mountType: 'yoke' },
  // ── Cameo (Adam Hall; rated power, output, CCT and weight from the product pages, 2026-12-22) ──
  { id: 'cameo-opus-s5', name: 'OPUS S5', manufacturer: 'Cameo', category: 'moving-spot',
  datasheetUrl: 'https://www.cameolight.com/en/solutions/rental/moving-lights/spot-moving-heads/19890/opus-s5',
    wattage: 650, lumens: 17500, beamAngle: 10, fieldAngle: 10,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [6, 46],
    colorTemp: 6700, weight: 24, mountType: 'yoke' },
  // Values read 2026-12-22 (no page on the maker's own domain, so no link field):
  // https://www.adamhall.com/shop/en/brands/opus-h5-cloh5
  { id: 'cameo-opus-h5', name: 'OPUS H5', manufacturer: 'Cameo', category: 'moving-beam',
    wattage: 700, lumens: 16000, beamAngle: 10, fieldAngle: 10,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [2, 42],
    colorTemp: 7500, weight: 27, mountType: 'yoke' },
  { id: 'cameo-otos-h5', name: 'OTOS H5', manufacturer: 'Cameo', category: 'moving-beam',
  manufacturerUrl: 'https://www.cameolight.com/en/series/otos-series/26039/otos-h5',
  datasheetUrl: 'https://www.cameolight.com/en/series/otos-series/26039/otos-h5',
    wattage: 700, lumens: 19000, beamAngle: 10, fieldAngle: 10,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [2, 42],
    colorTemp: 6800, weight: 33, mountType: 'yoke', ipRating: 'IP65' },
  { id: 'cameo-otos-sp6', name: 'OTOS SP6', manufacturer: 'Cameo', category: 'moving-spot',
  datasheetUrl: 'https://www.cameolight.com/detail/index/sArticle/29049',
    wattage: 780, lumens: 19000, beamAngle: 10, fieldAngle: 10,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [6, 46],
    colorTemp: 6900, weight: 34, mountType: 'yoke', ipRating: 'IP65' },
  { id: 'cameo-evos-s3', name: 'EVOS S3', manufacturer: 'Cameo', category: 'moving-spot',
  datasheetUrl: 'https://www.adamhall.com/shop/en/evos-s3-cles3',
    wattage: 460, lumens: 12000, beamAngle: 10, fieldAngle: 10,
    photometric: { lux: 41000, distance: 3, beamAngle: 10, colorTemp: 6800 },
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [10, 38],
    colorTemp: 6800, weight: 23.5, mountType: 'yoke', ipRating: 'IP20',
    specSource: {
      wattage: { value: '460', source: 'Adam Hall (Cameo) product page: "Power consumption 460 W"' },
      lumens: { value: '12000', source: 'Adam Hall (Cameo) product page: "Luminous flux 12,000 lm"' },
      beamAngle: { value: '10', source: 'Cameo user manual, technical specifications: 10° - 38°, 41000 lx @ 3 m at 10°' },
      fieldAngle: { value: '10', source: 'not stated by the manufacturer; set to the beam angle' },
      colorTemp: { value: '6800', source: 'Adam Hall (Cameo) product page: "Color temperature 6800"' },
      weight: { value: '23.5', source: 'Cameo user manual, technical specifications: 23.5 kg' },
    } },
  { id: 'cameo-evos-w7', name: 'EVOS W7', manufacturer: 'Cameo', category: 'moving-wash',
  datasheetUrl: 'https://www.cameolight.com/en/solutions/rental/moving-lights/beam-moving-heads/20565/evos-w7',
    wattage: 900, lumens: 12500, beamAngle: 4.5, fieldAngle: 7,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [4.5, 34],
    colorTemp: 0, colorTempRange: [2700, 8000], weight: 23, mountType: 'yoke' },
  { id: 'cameo-otos-b5', name: 'OTOS B5', manufacturer: 'Cameo', category: 'moving-beam',
  manufacturerUrl: 'https://www.cameolight.com/en/beam/otos-b5-clotosb5',
  datasheetUrl: 'https://www.adamhall.com/shop/en/otos-b5-clotosb5',
    wattage: 700, lumens: 0, beamAngle: 1, fieldAngle: 1,
    photometric: { lux: 11500, distance: 100, beamAngle: 1, colorTemp: 6800 },
    beamShape: 'circular', beamRatioWH: 1, lensType: 'fixed',
    colorTemp: 6800, weight: 33, mountType: 'yoke', ipRating: 'IP65',
    specSource: {
      wattage: { value: '700', source: 'Adam Hall (Cameo) product page: "Rated power 700 W"' },
      lumens: { value: '0', source: 'not stated by the manufacturer for the fixture; 24,000 lm belongs to the bare 480 W lamp. The calculation uses 11,500 lx at 100 m' },
      beamAngle: { value: '1', source: 'Adam Hall (Cameo) product page: "Beam: 1°", no zoom' },
      fieldAngle: { value: '1', source: 'not stated by the manufacturer; set to the beam angle' },
      colorTemp: { value: '6800', source: 'Adam Hall (Cameo) product page: "Correlated colour temperature (CCT) 6800 K"' },
      weight: { value: '33', source: 'Adam Hall (Cameo) product page: "Weight 33 kg"' },
    } },
  { id: 'cameo-movo-beam-z100', name: 'MOVO BEAM Z100', manufacturer: 'Cameo', category: 'moving-beam',
  manufacturerUrl: 'https://www.cameolight.com/en/solutions/dj-musicians/moving-lights/moving-heads/17232/movo-beam-z100',
  datasheetUrl: 'https://www.cameolight.com/en/solutions/dj-musicians/moving-lights/moving-heads/17232/movo-beam-z100',
    wattage: 140, lumens: 1220, beamAngle: 10, fieldAngle: 10,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [4, 30],
    colorTemp: 0, weight: 6.5, mountType: 'yoke' },

  // ═══════════════════════════════════════════════════════════
  // MOVING HEAD BEAM / BSW (Beam Spot Wash Hybrid)
  // ═══════════════════════════════════════════════════════════
  {
    id: 'robe-robin-megapointe', name: 'Robin MegaPointe', manufacturer: 'Robe', category: 'moving-beam',
    manufacturerUrl: 'https://www.robe.cz/megapointe',
    datasheetUrl: 'https://www.robe.cz/megapointe',
    wattage: 670, lumens: 20375, beamAngle: 10, fieldAngle: 10,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [1.8, 42],
    colorTemp: 6300, weight: 22, mountType: 'yoke', dmxChannels: 39,
  },
  {
    id: 'robe-robin-pointe', name: 'Robin Pointe', manufacturer: 'Robe', category: 'moving-beam',
    datasheetUrl: 'https://www.robe.cz/pointe',
    wattage: 470, lumens: 9870, beamAngle: 2.5, fieldAngle: 20,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [2.5, 20],
    colorTemp: 7000, cri: 75, weight: 15, mountType: 'yoke', dmxChannels: 30,
  },
  // Values read 2026-12-22 (no page on the maker's own domain, so no link field):
  // https://goknight.com/content/documentation/Mythos2_Datasheet_07.2019.pdf
  {
    id: 'claypaky-mythos2', name: 'Mythos 2', manufacturer: 'Clay Paky', category: 'moving-beam',
    wattage: 700, lumens: 22000, beamAngle: 4, fieldAngle: 50,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [4, 50],
    colorTemp: 7000, weight: 32, mountType: 'yoke', dmxChannels: 34,
  },
  {
    id: 'claypaky-sharpy', name: 'Sharpy', manufacturer: 'Clay Paky', category: 'moving-beam',
    datasheetUrl: 'https://www.claypaky.it/products/sharpy-legacy/',
    wattage: 189, lumens: 7950, beamAngle: 3.8, fieldAngle: 3.8,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'fixed',
    colorTemp: 8000, weight: 19, mountType: 'yoke', dmxChannels: 16,
  },

  // ═══════════════════════════════════════════════════════════
  // BLINDER / STROBE
  // ═══════════════════════════════════════════════════════════
  {
    id: 'molefay-4lite', name: 'Molefay 4-Lite', manufacturer: 'Mole-Richardson', category: 'blinder',
    datasheetUrl: 'https://www.mole.com/5581-2600w-four-light-molefay',
    wattage: 2600, lumens: 65000, beamAngle: 90, fieldAngle: 120,
    beamShape: 'rectangular', beamRatioWH: 2.0, lensType: 'reflector',
    colorTemp: 3200, weight: 6.8, mountType: 'baby',
  },
  {
    id: 'martin-atomic-3000', name: 'Atomic 3000 DMX', manufacturer: 'Martin / Harman', category: 'blinder',
    datasheetUrl: 'https://www.martin.com/en/products/atomic-3000-dmx',
    wattage: 3000, lumens: 200000, beamAngle: 120, fieldAngle: 160,
    beamShape: 'rectangular', beamRatioWH: 1.5, lensType: 'reflector',
    colorTemp: 5600, weight: 7.2, mountType: 'clamp', dmxChannels: 4,
  },

  // ═══════════════════════════════════════════════════════════
  // CYC / HORIZONTLEUCHTEN
  // ═══════════════════════════════════════════════════════════
  {
    id: 'etc-cs-cyc', name: 'ColorSource CYC', manufacturer: 'ETC', category: 'cyc',
    manufacturerUrl: 'https://www.etcconnect.com/Products/Entertainment-Fixtures/ColorSource-CYC/Features.aspx',
    datasheetUrl: 'https://www.etcconnect.com/Products/Entertainment-Fixtures/ColorSource-CYC/Features.aspx',
    wattage: 133, lumens: 4117, beamAngle: 115, fieldAngle: 145,
    beamShape: 'linear', beamRatioWH: 4.0, lensType: 'fixed',
    colorTemp: 0, colorTempRange: [2700, 6500], cri: 92, weight: 4.67, mountType: 'clamp', dmxChannels: 6,
  },
  {
    id: 'arri-cyc-1250', name: 'CYC 1250', manufacturer: 'ARRI', category: 'cyc',
    datasheetUrl: 'https://www.arri.com/resource/blob/163268/de59e7af51831095d387c69361963628/arri-cyc-flood-1250-manual-de-en-data.pdf',
    wattage: 1250, lumens: 28000, beamAngle: 130, fieldAngle: 160,
    beamShape: 'linear', beamRatioWH: 5.0, lensType: 'reflector',
    colorTemp: 3200, weight: 7.4, mountType: 'clamp',
  },

  // ═══════════════════════════════════════════════════════════
  // FLUTER / FLOODLIGHT
  // ═══════════════════════════════════════════════════════════
  {
    id: 'etc-desire-d22', name: 'Desire D22', manufacturer: 'ETC', category: 'flood',
    datasheetUrl: 'https://www.etcconnect.com/Products/Entertainment-Fixtures/Desire-D22/Features.aspx',
    wattage: 22, lumens: 707, beamAngle: 24, fieldAngle: 42,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'fixed',
    colorTemp: 0, cri: 95, weight: 2.9, mountType: 'clamp', dmxChannels: 5,
  },
  {
    id: 'etc-desire-d40', name: 'Desire D40', manufacturer: 'ETC', category: 'flood',
    manufacturerUrl: 'https://www.etcconnect.com/Products/Entertainment-Fixtures/Desire-D40/Features.aspx',
    datasheetUrl: 'https://www.etcconnect.com/Products/Entertainment-Fixtures/Desire-D40/Features.aspx',
    wattage: 100, lumens: 2593, beamAngle: 24, fieldAngle: 42,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'fixed',
    colorTemp: 0, cri: 95, weight: 4.1, mountType: 'clamp', dmxChannels: 5,
  },
  {
    id: 'philips-colorblast-12', name: 'ColorBlast 12', manufacturer: 'Philips / ColorKinetics', category: 'flood',
    datasheetUrl: 'https://www.docs.colorkinetics.com/support/datasheets/ColorBlast12.pdf',
    wattage: 48, lumens: 1200, beamAngle: 10, fieldAngle: 30,
    beamShape: 'rectangular', beamRatioWH: 1.3, lensType: 'fixed',
    colorTemp: 0, weight: 3.0, mountType: 'clamp',
  },

  // ═══════════════════════════════════════════════════════════
  // VERFOLGER (Followspot)
  // ═══════════════════════════════════════════════════════════
  {
    id: 'robert-juliat-cyrano', name: 'Cyrano 2500W', manufacturer: 'Robert Juliat', category: 'followspot',
    datasheetUrl: 'https://www.robertjuliat.com/followspots/cyrano.html',
    wattage: 2500, lumens: 68000, beamAngle: 7, fieldAngle: 14,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [7, 14],
    colorTemp: 6000, weight: 65, mountType: 'yoke',
  },

  // ═══════════════════════════════════════════════════════════
  // LED PANELS / FLÄCHENLEUCHTEN MIT BOWENS-MOUNT
  // Professionelle LED-Scheinwerfer für Film & Bühne
  // ═══════════════════════════════════════════════════════════
  {
    id: 'aputure-ls-600x-pro', name: 'LS 600x Pro', manufacturer: 'Aputure', category: 'led-panel',
    manufacturerUrl: 'https://aputure.com/en-US/products/ls-600x-pro',
    datasheetUrl: 'https://www.aputure.com/products/ls-600x-pro',
    wattage: 600, lumens: 36000, beamAngle: 55, fieldAngle: 80,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'reflector',
    colorTemp: 0, colorTempRange: [2700, 6500], cri: 96, tlci: 98,
    weight: 5.16, mountType: 'bowens',
    // Measured bare (with Hyper Reflector) at 5600K: 16,060 lux @ 1m
    photometric: { lux: 16060, distance: 1, beamAngle: 55, colorTemp: 5600 },
    powerConnector: 'Neutrik TRUE1', dmxChannels: 8,
    compatibleAttachments: [
      attachmentLibrary.find((a) => a.id === 'aputure-f10-fresnel')!,
      attachmentLibrary.find((a) => a.id === 'aputure-hyper-reflector')!,
      attachmentLibrary.find((a) => a.id === 'aputure-light-dome-iii')!,
      attachmentLibrary.find((a) => a.id === 'aputure-lantern-90')!,
      attachmentLibrary.find((a) => a.id === 'aputure-spotlight-mount')!,
      attachmentLibrary.find((a) => a.id === 'generic-barndoors-bowens')!,
      attachmentLibrary.find((a) => a.id === 'generic-snoot-bowens')!,
    ],
  },
  {
    // Aputure product page and LS 300x product manual (read 2026-09-27):
    // 350 W max, 2700–6500 K, CRI/TLCI >= 96, 6,300 lux at 1 m bare at 5500 K,
    // Neutrik powerCON, DMX chart with 6 channels. Lamp-head weight is not
    // given separately (7.315 kg with control box); 3.45 kg stays as it was.
    // Discontinued; the manufacturer names STORM 400x as successor.
    id: 'aputure-ls-300x-ii', name: 'LS 300x', manufacturer: 'Aputure', category: 'led-panel',
    datasheetUrl: 'https://aputure.com/en-US/products/ls-300x',
    wattage: 350, lumens: 18000, beamAngle: 55, fieldAngle: 80,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'reflector',
    colorTemp: 0, colorTempRange: [2700, 6500], cri: 96, tlci: 96,
    weight: 3.45, mountType: 'bowens',
    photometric: { lux: 6300, distance: 1, beamAngle: 55, colorTemp: 5500 },
    powerConnector: 'Neutrik powerCON', dmxChannels: 6,
    compatibleAttachments: [
      attachmentLibrary.find((a) => a.id === 'aputure-f10-fresnel')!,
      attachmentLibrary.find((a) => a.id === 'aputure-hyper-reflector')!,
      attachmentLibrary.find((a) => a.id === 'aputure-light-dome-iii')!,
      attachmentLibrary.find((a) => a.id === 'aputure-lantern-90')!,
      attachmentLibrary.find((a) => a.id === 'aputure-spotlight-mount')!,
      attachmentLibrary.find((a) => a.id === 'generic-barndoors-bowens')!,
      attachmentLibrary.find((a) => a.id === 'generic-snoot-bowens')!,
    ],
  },

  // ═══════════════════════════════════════════════════════════
  // ELATION – aktuelle LED-Serie (KL / Fuze)
  // Werte aus den Hersteller-Datenblättern (Stand 2024/25);
  // Illuminance teils auf 1 m Referenzabstand normiert / geschätzt.
  // ═══════════════════════════════════════════════════════════
  {
    // Values from the Elation KL Fresnel 8 FC photometric test report (3/29/2021).
    // Zoom (beam 50%): 10.4° (spot) … 50.8° (flood); field 10%: 20.6°…66.1°;
    // cutoff 2.5%: 29.2°…88.2°. Peak 158,552 cd @ spot, 25,590 cd @ flood.
    // Max output 16,505 lm / 560 W (flood). CRI 90.3–94.5, TLCI up to 94.
    id: 'elation-kl-fresnel-8-fc', name: 'KL Fresnel 8 FC', manufacturer: 'Elation', category: 'fresnel',
    manufacturerUrl: 'https://www.elationlighting.com/products/kl-fresnel-8-fc',
    datasheetUrl: 'https://www.elationlighting.com/kl-fresnel-8-fc',
    wattage: 514, lumens: 16505, beamAngle: 10.4, fieldAngle: 20.6, cutoffAngle: 29.2,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'fresnel', zoomRange: [10.4, 50.8],
    colorTemp: 0, colorTempRange: [2700, 6500], cri: 92, tlci: 94, weight: 10.5, mountType: 'clamp',
    photometric: { lux: 158522, distance: 1, beamAngle: 10.4, colorTemp: 6500 },
    powerConnector: 'powerCON TRUE1', dmxChannels: 18,
  },
  {
    id: 'elation-kl-fresnel-6-fc', name: 'KL Fresnel 6 FC', manufacturer: 'Elation', category: 'fresnel',
    datasheetUrl: 'https://www.elationlighting.com/kl-fresnel-6-fc',
    wattage: 220, lumens: 7200, beamAngle: 12, fieldAngle: 18,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'fresnel', zoomRange: [12, 60],
    colorTemp: 0, colorTempRange: [2000, 10000], cri: 95, tlci: 94, weight: 7.0, mountType: 'clamp',
    photometric: { lux: 7000, distance: 3, beamAngle: 12, colorTemp: 5600 },
    powerConnector: 'powerCON TRUE1', dmxChannels: 18,
  },
  {
    // Elation KL Panel data sheet (12/11/2025), DMX traits and photometric
    // test report (read 2026-09-27): 295 W, 24,000 lm, with diffuser beam 101°
    // / field 159.4°, 2000–10000 K, CRI 95, 13 kg with barn door; 5600 K with
    // diffuser 7,921 cd peak, TLCI 88. Nine DMX modes; the old 16 was none of
    // them. Power connector is "locking IP65", type not named — unchanged.
    id: 'elation-kl-panel-fc', name: 'KL Panel', manufacturer: 'Elation', category: 'led-panel',
    datasheetUrl: 'https://www.elationlighting.com/products/kl-panel',
    wattage: 295, lumens: 24000, beamAngle: 101, fieldAngle: 159.4,
    beamShape: 'rectangular', beamRatioWH: 1, lensType: 'fixed',
    colorTemp: 0, colorTempRange: [2000, 10000], cri: 95, tlci: 88, weight: 13.0, mountType: 'clamp',
    photometric: { lux: 7921, distance: 1, beamAngle: 101, colorTemp: 5600 },
    powerConnector: 'powerCON TRUE1', dmxChannels: 14,
    dmxModes: [
      { id: '1ch', name: '1-CH Dimmer', channels: 1, origin: 'manual', evidence: 'Elation KL Panel DMX traits' },
      { id: '4ch', name: '4-CH Dimmer Color', channels: 4, origin: 'manual', evidence: 'Elation KL Panel DMX traits' },
      { id: '7ch', name: '7-CH Dimmer Color FX', channels: 7, origin: 'manual', evidence: 'Elation KL Panel DMX traits' },
      { id: '6ch', name: '6-CH RGBWLC', channels: 6, origin: 'manual', evidence: 'Elation KL Panel DMX traits' },
      { id: '12ch', name: '12-CH RGBWLC 16-bit', channels: 12, origin: 'manual', evidence: 'Elation KL Panel DMX traits' },
      { id: '14ch', name: '14-CH Standard', channels: 14, origin: 'manual', evidence: 'Elation KL Panel DMX traits' },
      { id: '23ch', name: '23-CH Extended', channels: 23, origin: 'manual', evidence: 'Elation KL Panel DMX traits' },
      { id: '4ch-hsi', name: '4-CH HSI', channels: 4, origin: 'manual', evidence: 'Elation KL Panel DMX traits' },
      { id: '12ch-hsi', name: '12-CH HSI Extended', channels: 12, origin: 'manual', evidence: 'Elation KL Panel DMX traits' },
    ],
  },
  {
    id: 'elation-kl-profile-fc', name: 'KL Profile FC', manufacturer: 'Elation', category: 'profile',
    manufacturerUrl: 'https://www.elationlighting.com/products/kl-profile-fc',
    datasheetUrl: 'https://www.elationlighting.com/products/kl-profile-fc',
    wattage: 305, lumens: 10600, beamAngle: 6, fieldAngle: 10,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [6, 50],
    colorTemp: 0, colorTempRange: [2400, 8500], cri: 94, tlci: 92, weight: 9.5, mountType: 'clamp',
    photometric: { lux: 15517, distance: 1, beamAngle: 50, colorTemp: 6500 },
    powerConnector: 'powerCON TRUE1', dmxChannels: 24,
  },
  {
    id: 'elation-kl-par-fc', name: 'KL PAR FC', manufacturer: 'Elation', category: 'par',
    manufacturerUrl: 'https://www.elationlighting.com/products/kl-par-fc',
    datasheetUrl: 'https://www.elationlighting.com/products/kl-par-fc',
    wattage: 280, lumens: 11000, beamAngle: 11, fieldAngle: 16,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'interchangeable',
    colorTemp: 0, colorTempRange: [1750, 10000], cri: 93, tlci: 95, weight: 7.7, mountType: 'clamp',
    photometric: { lux: 11520, distance: 5, beamAngle: 11, colorTemp: 6000 },
    powerConnector: 'powerCON TRUE1', dmxChannels: 16,
  },
  {
    id: 'elation-fuze-wash-z350', name: 'Fuze Wash Z350', manufacturer: 'Elation', category: 'moving-wash',
    manufacturerUrl: 'https://www.elationlighting.com/products/fuze-wash-z350',
    datasheetUrl: 'https://www.elationlighting.com/products/fuze-wash-z350',
    wattage: 399, lumens: 13000, beamAngle: 6, fieldAngle: 10,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [6, 46],
    colorTemp: 0, colorTempRange: [2700, 8000], cri: 80, weight: 20.4, mountType: 'yoke',
    photometric: { lux: 60280, distance: 2, beamAngle: 6, colorTemp: 7000 },
    powerConnector: 'powerCON TRUE1', ipRating: '30', dmxChannels: 28,
  },
  {
    id: 'elation-fuze-par-z120', name: 'Fuze Par Z120 IP', manufacturer: 'Elation', category: 'moving-wash',
    manufacturerUrl: 'https://www.elationlighting.com/fuze-par-z120-ip',
    datasheetUrl: 'https://www.elationlighting.com/products/fuze-par-z120-ip',
    wattage: 157, lumens: 4500, beamAngle: 7, fieldAngle: 12,
    beamShape: 'circular', beamRatioWH: 1, lensType: 'zoom', zoomRange: [7, 55],
    colorTemp: 0, colorTempRange: [2700, 8000], cri: 80, weight: 8.6, mountType: 'yoke',
    photometric: { lux: 10640, distance: 3, beamAngle: 7, colorTemp: 7000 },
    powerConnector: 'powerCON TRUE1', ipRating: '65', dmxChannels: 20,
  },
];
