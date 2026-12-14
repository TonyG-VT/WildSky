// The handed-over GLBs are already in the island's world frame. Their named
// installation point is the roost origin, including for buildings far from it.
export const WORLD_PIECES = {
    'aw-haven-island-v25': { lane: 'island', replaces: ['haven.', 'grass.long'] },
    'aw-haven-way-in': { lane: 'way-in', replaces: ['way.', 'dock.', 'roost.', 'roost-frame.', 'chalk-board.', 'trellis'] },
    'aw-haven-bakery-v6': { lane: 'bakery', replaces: ['bakery.'], open: { node: 'bakery.door', deg: 88 } },
    'aw-haven-square-v16': { lane: 'square', replaces: ['square.'] },
    'aw-haven-houses-v19': { lane: 'houses', replaces: ['house.'] },
    'aw-haven-clock-tower': { lane: 'clock-tower', replaces: ['tower.'] },
    'aw-haven-map-room': { lane: 'map-room', replaces: ['maproom.'] },
    'aw-haven-windmill-v2': { lane: 'windmill', replaces: ['mill.'] },
    'aw-haven-water-v10': { lane: 'water', replaces: ['water.'] },
    'aw-haven-plants': { lane: 'plants', replaces: ['tree.', 'orchard.'] },
    'aw-haven-spring-tree': { lane: 'spring-tree', replaces: [] },
};

// A kit, collision pack and low-detail mesh can accompany the main visual.
// Use their exported filenames to distinguish them, and reject ambiguous records.
export function displayFiles(id, files) {
    const isLow = (f) => /(?:[-_](?:low|lite|ipad|far)(?:[-_.]|$))/.test(f.split('/').pop());
    const displays = files.filter((f) => f.endsWith('.glb') && !/collision|plants-kit/.test(f));
    const high = displays.filter((f) => !isLow(f));
    const low = displays.filter(isLow);
    if (high.length !== 1 || low.length > 1) throw new Error(`${id}: ambiguous display files: ${files.join(', ')}`);
    return { high: high[0], low: low[0] ?? null };
}
