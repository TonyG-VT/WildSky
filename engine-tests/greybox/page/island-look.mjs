import { Asset, SHADERLANGUAGE_WGSL } from 'playcanvas';
import { ROOT_HEIGHT_SCALE, ROOT_Y_OFFSET } from '../src/pier-roots.mjs';

// The baked near-rock map spans most of the island. Give the spring outcrop
// the smaller fractures and grains from the studio's M1 bedrock texture.
// World coordinates keep the beds level across the atlas seams and steep faces.
const springRockAlbedo = /* wgsl */ `
uniform material_diffuse: vec3f;
var aw_rockGrain: texture_2d<f32>;
var aw_rockGrainSampler: sampler;
fn getAlbedo() {
    let baked = {STD_DIFFUSE_TEXTURE_DECODE}(textureSampleBias({STD_DIFFUSE_TEXTURE_NAME}, {STD_DIFFUSE_TEXTURE_NAME}Sampler, {STD_DIFFUSE_TEXTURE_UV}, {STD_TEXTURE_BIAS})).rgb;
    let p = vPositionW;
    let spring = 1.0 - smoothstep(6.0, 13.0, distance(p.xz, vec2f(-84.0, -80.0)));
    let q = p / 2.45;
    let dx = dpdx(q);
    let dy = dpdy(q);
    if (spring == 0.0) {
        dAlbedo = uniform.material_diffuse.rgb * baked;
        return;
    }
    // Project on all three planes. The steep faces turn through the rock and
    // would stretch a single side projection into streaks.
    let n = pow(abs(dVertexNormalW), vec3f(5.0));
    let weight = n / max(n.x + n.y + n.z, 0.001);
    let east = textureSampleGrad(aw_rockGrain, aw_rockGrainSampler, q.zy, dx.zy, dy.zy).rgb;
    let top = textureSampleGrad(aw_rockGrain, aw_rockGrainSampler, q.xz, dx.xz, dy.xz).rgb;
    let north = textureSampleGrad(aw_rockGrain, aw_rockGrainSampler, q.xy, dx.xy, dy.xy).rgb;
    let stone = east * weight.x + top * weight.y + north * weight.z;
    // Fractures, grains and wet seams read independently of the broad baked
    // moss patches. The grain map carries linear data with a measured mean of 0.46.
    let value = dot(stone, vec3f(0.30, 0.55, 0.15));
    let relief = clamp(1.0 + 6.2 * (value - 0.46), 0.32, 1.8);
    let warmGrey = dot(baked, vec3f(0.33, 0.53, 0.14)) * vec3f(1.04, 1.0, 0.89);
    let moss = smoothstep(0.72, 0.95, baked.g / max(baked.r, 0.01) + 2.8 * (value - 0.46));
    let weathered = mix(warmGrey, baked * vec3f(0.78, 0.95, 0.62), moss * 0.8) * relief;
    dAlbedo = uniform.material_diffuse.rgb * mix(baked, weathered, spring);
}
`;

// The studio's rock study measured these 3.2 m tiles against each tier's UV charts.
// Preserve the original baked normal outside the patch around the spring.
const springRockNormal = /* wgsl */ `
uniform material_bumpiness: f32;
fn getNormal() {
    let baked = {STD_NORMAL_TEXTURE_DECODE}(textureSampleBias({STD_NORMAL_TEXTURE_NAME}, {STD_NORMAL_TEXTURE_NAME}Sampler, {STD_NORMAL_TEXTURE_UV}, {STD_TEXTURE_BIAS}));
    let uv = {STD_NORMALDETAIL_TEXTURE_UV};
    let dx = dpdx(uv);
    let dy = dpdy(uv);
    let spring = 1.0 - smoothstep(6.0, 13.0, distance(vPositionW.xz, vec2f(-84.0, -80.0)));
    let up = vec3f(0.0, 0.0, 1.0);
    let normal = mix(up, baked, uniform.material_bumpiness);
    if (spring == 0.0) {
        dNormalW = normalize(dTBN * normal);
        return;
    }
    let chips = {STD_NORMALDETAIL_TEXTURE_DECODE}(textureSampleGrad({STD_NORMALDETAIL_TEXTURE_NAME}, {STD_NORMALDETAIL_TEXTURE_NAME}Sampler, uv, dx, dy));
    let n1 = normal + up;
    let n2 = normalize(mix(up, chips, 1.28 * spring)) * vec3f(-1.0, -1.0, 1.0);
    dNormalW = normalize(dTBN * (n1 * dot(n1, n2) / n1.z - n2));
}
`;

async function loadStoneDetail(app, name, url) {
    const asset = new Asset(name, 'texture', { url }, {
        srgb: false, mipmaps: true, addressu: 'repeat', addressv: 'repeat',
        minfilter: 'linear_mip_linear', magfilter: 'linear', anisotropy: 4
    });
    await new Promise((resolve, reject) => {
        asset.once('load', resolve);
        asset.once('error', reject);
        app.assets.add(asset);
        app.assets.load(asset);
    });
    return asset.resource;
}

/**
 * Call once after instantiating the terrain, on the Grass instance that plants its COLOR_0.
 * grassColours is the parsed contents of grass-colours.json beside this file.
 * The terrain's existing baked colour, normals, packed AO/roughness and geometry remain in use.
 */
export async function applyIslandLook(app, island, grass, grassColours) {
    grass?.setColours(grassColours);
    const rockNames = new Set(['AW_IslandRockNearGame', 'AW_IslandRockFarGame',
        'AW_IslandRockNearLowGame', 'AW_IslandRockFarLowGame']);
    for (const name of ['island.pier-roots', 'island.pier-ivy', 'island.pier-crowns.collision']) {
        const node = island.findByName(name);
        if (node) {
            node.setLocalScale(1, ROOT_HEIGHT_SCALE, 1);
            node.setLocalPosition(0, ROOT_Y_OFFSET, 0);
        }
    }
    const renders = island.findComponents('render');
    const materials = new Set(renders.flatMap(render => render.meshInstances.map(mesh => mesh.material)));
    const [stone, chips] = await Promise.all([
        loadStoneDetail(app, 'Haven bedrock grain', new URL('./spring-rock-grain.jpg', import.meta.url).href),
        loadStoneDetail(app, 'Spring sandstone chips', new URL('./sandstone-detail-normal.png', import.meta.url).href)
    ]);
    const bark = [...materials].find(material => material.name === 'AW_PierRootBark');
    if (bark) {
        // The UVs follow the length of each fork. Narrower scales put the
        // furrows back along the grain instead of making broad plates of bark.
        for (const map of ['diffuse', 'normal', 'ao', 'gloss', 'metalness']) {
            bark[map + 'MapTiling'].set(2.6, 0.8);
        }
        bark.update();
    }
    const changed = [];
    for (const material of materials) {
        if (!rockNames.has(material.name) || !material.aoMap) continue;
        material.aoIntensity = 0.25;
        if (material.name.includes('Near') && material.normalMap) {
            const repeats = (material.name.includes('Low') ? 149.5 : 155.25) / 3.2;
            material.normalDetailMap = chips;
            material.normalDetailMapUv = material.normalMapUv;
            material.normalDetailMapTiling.set(repeats, repeats);
            const chunks = material.getShaderChunks(SHADERLANGUAGE_WGSL);
            chunks.set('normalMapPS', springRockNormal);
            chunks.set('diffusePS', springRockAlbedo);
            material.setParameter('aw_rockGrain', stone);
        }
        material.update();
        changed.push(material.name);
    }
    return { rockMaterials: changed };
}
