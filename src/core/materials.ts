/**
 * Material library (physically based parameters). Colors are linear-ish sRGB hex values chosen to read
 * well in the viewport; `pattern` adds a procedural texture (bricks, wood grain, tiles).
 */
export interface MaterialDef {
  id: string;
  color: number;
  roughness: number;
  metalness: number;
  /** < 1 = transparent (glass) */
  opacity?: number;
  pattern?: 'brick' | 'wood' | 'tiles' | 'concrete';
  /** pattern repeat size in meters */
  scale?: number;
  /** density in kg/m³ (bill of materials) */
  density?: number;
}

export const MATERIALS: MaterialDef[] = [
  { id: 'plaster', color: 0xf1efe9, roughness: 0.9, metalness: 0, density: 1200 },
  { id: 'concrete', color: 0xa9a8a3, roughness: 0.85, metalness: 0, pattern: 'concrete', scale: 2, density: 2400 },
  { id: 'brick', color: 0xa4553b, roughness: 0.85, metalness: 0, pattern: 'brick', scale: 0.5, density: 1800 },
  { id: 'oak', color: 0xc49a6c, roughness: 0.6, metalness: 0, pattern: 'wood', scale: 1, density: 700 },
  { id: 'spruce', color: 0xdcbf8f, roughness: 0.65, metalness: 0, pattern: 'wood', scale: 1, density: 450 },
  { id: 'glulam', color: 0xd2ab74, roughness: 0.6, metalness: 0, pattern: 'wood', scale: 1, density: 430 },
  { id: 'walnut', color: 0x6b4a33, roughness: 0.55, metalness: 0, pattern: 'wood', scale: 1, density: 650 },
  { id: 'tiles', color: 0xe8e8e4, roughness: 0.3, metalness: 0, pattern: 'tiles', scale: 0.6, density: 2000 },
  { id: 'stone', color: 0x8c8f93, roughness: 0.7, metalness: 0, pattern: 'concrete', scale: 1.2, density: 2600 },
  { id: 'steel', color: 0xb8bcc2, roughness: 0.35, metalness: 1, density: 7850 },
  { id: 'aluminium', color: 0xd9dcdf, roughness: 0.25, metalness: 1, density: 2700 },
  { id: 'stainless', color: 0xc9ccd0, roughness: 0.18, metalness: 1, density: 7900 },
  { id: 'brass', color: 0xc8a54a, roughness: 0.3, metalness: 1, density: 8500 },
  { id: 'bronze', color: 0xb07a3c, roughness: 0.35, metalness: 1, density: 8800 },
  { id: 'pom', color: 0xf2f0ea, roughness: 0.45, metalness: 0, density: 1410 },
  { id: 'glazeBlue', color: 0x1f5f8b, roughness: 0.16, metalness: 0, density: 2400 },
  { id: 'black', color: 0x2b2d31, roughness: 0.5, metalness: 0, density: 1050 },
  { id: 'glass', color: 0xbfd9e6, roughness: 0.05, metalness: 0, opacity: 0.35, density: 2500 },
  { id: 'grass', color: 0x5f8f3e, roughness: 0.95, metalness: 0, pattern: 'concrete', scale: 0.6, density: 1500 },
  { id: 'roofTiles', color: 0x6b3a2e, roughness: 0.75, metalness: 0, pattern: 'tiles', scale: 0.33, density: 2000 },
  // machine building: paints (RAL), plastics, tape and markings
  { id: 'machineBlue', color: 0x2a5d9f, roughness: 0.45, metalness: 0.2, density: 7850 },
  { id: 'ral7035', color: 0xc9ccc8, roughness: 0.55, metalness: 0.1, density: 7850 },
  { id: 'safetyYellow', color: 0xf0b400, roughness: 0.5, metalness: 0.05, density: 7850 },
  { id: 'signalRed', color: 0xc0201a, roughness: 0.45, metalness: 0.05, density: 1200 },
  { id: 'rubber', color: 0x26282b, roughness: 0.9, metalness: 0, density: 1200 },
  { id: 'polycarbonate', color: 0xd6e6ee, roughness: 0.1, metalness: 0, opacity: 0.28, density: 1200 },
  { id: 'mesh', color: 0x3a3e44, roughness: 0.6, metalness: 0.3, opacity: 0.3, density: 900 },
  { id: 'tape', color: 0xc9944a, roughness: 0.3, metalness: 0, density: 1100 },
  { id: 'film', color: 0xe6eef2, roughness: 0.15, metalness: 0, density: 910 },
  { id: 'cardboard', color: 0xa77d53, roughness: 0.85, metalness: 0, density: 700 },
  { id: 'flowBlue', color: 0x2f7fd8, roughness: 0.6, metalness: 0, density: 1000 },
  { id: 'flowGreen', color: 0x2ea860, roughness: 0.6, metalness: 0, density: 1000 },
  { id: 'flowOrange', color: 0xe8812a, roughness: 0.6, metalness: 0, density: 1000 },
];

export function materialById(id: string | undefined): MaterialDef | undefined {
  return id ? MATERIALS.find((m) => m.id === id) : undefined;
}

/** Sun direction for an hour of the day (simple model: rises in the east at 6, sets in the west at 20, highest at 13). */
export function sunDirection(hour: number, north = 0): { x: number; y: number; z: number } {
  const t = Math.max(0, Math.min(1, (hour - 6) / 14));
  const elevation = Math.max(0.05, Math.sin(t * Math.PI)) * ((62 * Math.PI) / 180);
  // azimuth: east (90°) → south (180°) → west (270°), measured from north, clockwise seen from above
  const azimuth = ((90 + t * 180 + north) * Math.PI) / 180;
  // world: −Z is north (plan y up = −Z), +X is east
  const h = Math.cos(elevation);
  return { x: Math.sin(azimuth) * h, y: Math.sin(elevation), z: -Math.cos(azimuth) * h };
}
