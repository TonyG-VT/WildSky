/**
 * Call once after instantiating the terrain, on the Grass instance that plants its COLOR_0.
 * grassColours is the parsed contents of grass-colours.json beside this file.
 * The terrain's existing baked colour, normals, packed AO/roughness and geometry remain in use.
 */
export function applyIslandLook(island, grass, grassColours) {
    grass?.setColours(grassColours);
    const rockNames = new Set(['AW_IslandRockNearGame', 'AW_IslandRockFarGame',
        'AW_IslandRockNearLowGame', 'AW_IslandRockFarLowGame']);
    const changed = new Set();
    for (const render of island.findComponents('render')) {
        for (const mesh of render.meshInstances) {
            const material = mesh.material;
            if (!rockNames.has(material.name) || !material.aoMap || changed.has(material)) continue;
            material.aoIntensity = 0.25;
            material.update();
            changed.add(material);
        }
    }
    return { rockMaterials: [...changed].map(material => material.name) };
}
