// Canvas top points north. Positive Y rotation sends north to west.
const tiles = { isolated: 0, deadEnd: 4, straight: 5, corner: 3, tJunction: 7, cross: 15 } as const;
const rotations = new Map<number, { key: keyof typeof tiles; rotY: number }>();
for (const key of Object.keys(tiles) as Array<keyof typeof tiles>) {
  let ports: number = tiles[key];
  for (let turns = 0; turns < 4 && !rotations.has(ports); turns++) {
    rotations.set(ports, { key, rotY: (turns * Math.PI) / 2 });
    ports = (ports >> 1) | ((ports & 1) << 3);
  }
}
export function selectRoadTextureAndRot(mask: number) {
  return rotations.get(mask)!;
}
