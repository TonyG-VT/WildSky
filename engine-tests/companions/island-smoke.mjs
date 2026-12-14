import { performance } from 'node:perf_hooks';
import { DEFAULT_ISLAND_GLB, loadIsland } from './src/island-loader.mjs';

const ROUTE_POINTS = [
    ['rack', -92.3, -43.3],
    ['pier', -86.8, -41],
    ['spring route', -90.56, -65.96],
    ['mound', -89.75, -71.4],
    ['flume', -78.1, -57.4],
];

const totalStart = performance.now();
const loadStart = totalStart;
const { world, raw, colliders } = await loadIsland();
console.log(`source: ${process.env.AW_ISLAND_GLB ?? DEFAULT_ISLAND_GLB}`);
console.log(`load: ${(performance.now() - loadStart).toFixed(1)} ms`);
console.log(`colliders: ${colliders.map((c) => `${c.name} (${c.triangleCount} triangles)`).join(', ')}`);

let misses = 0;
for (const [name, x, z] of ROUTE_POINTS) {
    const queryStart = performance.now();
    const hit = world.groundAt(x, z);
    const queryMs = performance.now() - queryStart;
    if (!hit) misses++;
    const height = hit ? hit.y.toFixed(6) : 'null';
    const collider = hit ? raw.tagOf(hit.id) : 'none';
    console.log(`${name} [${x}, ${z}]: groundAt.y=${height}, collider=${collider}, query=${queryMs.toFixed(3)} ms`);
}
console.log(`total: ${(performance.now() - totalStart).toFixed(1)} ms`);
if (misses) throw new Error(`${misses} route point(s) had no ground hit`);
