import fs from 'node:fs';
const built = JSON.parse(fs.readFileSync(new URL('../data/built-pieces.json', import.meta.url)));
const read = file => fs.readFileSync(new URL('../../../art/3d/greybox/' + file, import.meta.url));
export function readWorld(tier = 'high') {
    const terrain = built.collision.islandTiers[tier];
    if (!terrain) throw new Error('Unknown island collision tier: ' + tier);
    return { ...built, tier, collisionBytes: read(built.collision.file), islandCollisionBytes: read(terrain.file) };
}
export default readWorld(process.env.HAVEN_TIER ?? 'high');
