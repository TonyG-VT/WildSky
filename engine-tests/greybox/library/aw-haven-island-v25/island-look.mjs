import { ShaderChunks } from 'playcanvas';

export const RESTART_ISLAND_LOOK = {
    far: { haze: 0.65, normal: 3.0, gain: [1.25, 1.37, 1.41], saturation: 1.00,
        bounce: [0.06166, 0.19827, 0.32733], floor: [0.025, 0.029, 0.036, 0.85] },
    near: { haze: 0.65, normal: 3.0, gain: [1.25, 1.37, 1.41], saturation: 1.00,
        bounce: [0.06166, 0.19827, 0.32733], floor: [0.025, 0.029, 0.036, 0.85] },
    lowRock: { haze: 0.83, normal: 1.0, gain: [1.575, 1.72, 1.735], saturation: 0.91, distanceFill: 0.049,
        bounce: [0.06166, 0.19827, 0.32733], floor: [0.0555, 0.059, 0.0597, 1.0] },
    lawn: {
        rootGain: [1.10, 1.16, 1.40], baseGain: [1.05, 1.14, 1.23], lawnGain: [0.909, 0.95, 0.94], tipGain: [1.00, 1.09, 1.07], dryGain: [1.00, 1.03, 1.10],
        rootFloor: 0.57, saturation: 1.00, groundAir: 0.53, groundGain: [0.835, 0.90, 1.00], groundSaturation: 0.97,
        groundFloor: [0.035, 0.050, 0.016], groundFloorStrength: 0.15,
        groundLightGain: [0.972, 0.98, 0.99],
        tuftGain: [0.80, 1.16, 1.45], tuftSaturation: 1.00, tuftFloor: [0.049, 0.067, 0.035],
        tuftLightGain: [0.79, 1.16, 1.40]
    },
    lowLawn: {
        rootGain: [1.55, 1.78, 1.55], baseGain: [1.50, 1.68, 1.43], lawnGain: [0.91, 0.97, 0.93], tipGain: [1.18, 1.42, 1.22], dryGain: [1.10, 1.28, 1.20],
        rootFloor: 0.75, saturation: 0.96, groundAir: 1.0, groundGain: [1.88, 1.92, 1.87], groundSaturation: 0.88,
        groundFloor: [0.055, 0.075, 0.032], groundFloorStrength: 0.65,
        groundLightGain: [1.46, 1.50, 1.40],
        tuftGain: [0.88, 1.42, 1.42], tuftSaturation: 0.95, tuftFloor: [0.115, 0.145, 0.091],
        tuftLightGain: [0.88, 1.42, 0.98]
    }
};

// The retained rock uses the exact native bake from Step 3, including its crevice UVs.
// Retain that bake's compensation. Apply the v34 north colour after the inherited atmosphere.
const rockFog = `
#if (FOG == AWHAZE)
    #include "awAirPS"
    uniform aw_rockAir: f32;
    uniform aw_rockDistanceFill: f32;
    uniform aw_rockFloor: vec4f;
    fn addFog(color: vec3f) -> vec3f {
        let luma = dot(color, vec3f(0.2126, 0.7152, 0.0722));
        let deep = 1.0 - smoothstep(0.038, 0.105, luma);
        // Game Z is negative Blender Y. Include dock crevices, then fade
        // to zero before the north control (Blender Y >= 35).
        let south = smoothstep(-35.0, -25.0, vPositionW.z);
        let underside = 1.0 - smoothstep(-4.0, 0.0, vPositionW.y);
        let shadedStone = uniform.aw_rockFloor.rgb + color * 0.22;
        let stone = mix(color, shadedStone, deep * south * underside * uniform.aw_rockFloor.a);
        let a = awHazeAmount(uniform.view_position, vPositionW) * uniform.aw_rockAir;
        let far = smoothstep(130.0, 240.0, distance(vPositionW, uniform.view_position));
        let fill = uniform.aw_rockDistanceFill * far;
        let distantStone = stone * (vec3f(1.0) - fill * vec3f(1.05, 0.70, 0.25));
        let hazed = mix(distantStone, awHazeColour(vPositionW - uniform.view_position), vec3f(a));
        // Low's distant baked ledges retain excess contrast after the normal map fades.
        // Ease only their mid-shadows, leaving the dark joints and lit faces distinct.
        let shade = (dot(hazed, vec3f(0.2126, 0.7152, 0.0722)) - 0.230) / 0.090;
        let original = hazed + vec3f(fill * exp(-shade * shade));
        // North 4 and North 4b. Engine X,Y,Z corresponds to Blender X,Z,-Y.
        let face = normalize(vNormalW);
        let northY = -vPositionW.z;
        let height = vPositionW.y;
        let shoulder = smoothstep(43.0, 57.0, northY - 0.56 * height);
        let flank = smoothstep(-0.075, 0.30, -face.z) * smoothstep(42.0, 50.0, northY - 1.6 * height);
        // Ease the cut around the deep north-east flank below the shoulder.
        let eastBed = smoothstep(-22.0, -12.0, vPositionW.x) * (1.0 - smoothstep(-48.0,-31.0,height))
            * smoothstep(-19.0, -5.0, northY);
        let east = 1.0 - mix(0.37, 0.08, eastBed) * smoothstep(0.57, 0.98, face.x);
        let turn = 1.0 - 0.31 * (1.0 - smoothstep(-15.0, 6.0, northY)) * smoothstep(0.08, 0.65, face.x);
        let curveZ = height - 17.0 * (1.0 - smoothstep(34.0, 65.0, northY));
        let upper = 1.0 - smoothstep(-19.0, -6.0, height);
        let lower = 1.0 - smoothstep(-74.0, -43.0, curveZ);
        let point = 1.0 - smoothstep(-102.0, -78.0, height);
        let amount = 0.158 * upper + 0.622 * lower + 0.22 * point;
        let recess = select(0.0, 0.075, uniform.aw_rockDistanceFill > 0.0) *
            smoothstep(-78.0,-71.0,height) * (1.0 - smoothstep(-62.0,-53.0,height));
        let wrap = smoothstep(-0.86, -0.28, -face.z) * smoothstep(30.0, 49.0, northY - 1.6 * height);
        let uncut = max(shoulder, max(flank, eastBed * 0.80 * wrap));
        let mask = uncut * east * mix(turn, 1.0, eastBed) * (amount + recess + 0.038 * eastBed);
        let foot = smoothstep(0.395, 0.69, amount);
        let response = select(mix(vec3f(0.124,-0.026,-0.144), vec3f(0.276,0.036,-0.231), foot),
            mix(vec3f(0.12,-0.052,-0.22), vec3f(0.248,0.034,-0.175), foot), uniform.aw_rockDistanceFill > 0.0);
        // Reflected sky light is strongest on the recessed, shaded side of this spur.
        let skyCast = smoothstep(-0.025,0.048,original.b-original.r);
        let bed = eastBed * (0.45 + 0.55 * skyCast);
        let sand = select(vec3f(0.026,0.008,-0.034), vec3f(0.019,0.005,-0.024), uniform.aw_rockDistanceFill > 0.0);
        return original * (vec3f(1.0) + mask * response + bed * sand);
    }
#else
    #include "awSceneFogPS"
#endif
`;

function rock(material, device, look) {
    const chunks = material.getShaderChunks('wgsl');
    const source = ShaderChunks.get(device, 'wgsl').get('diffusePS');
    if (!source?.includes('fn getAlbedo()')) throw new Error('The registered rock diffuse chunk is missing');
    chunks.set('diffusePS', `uniform aw_rockColour: vec4f;
uniform aw_rockFinish: vec4f;
${source.replace(/\n\}\s*$/, `
    let luma = dot(dAlbedo, vec3f(0.2126, 0.7152, 0.0722));
    dAlbedo = mix(vec3f(luma), dAlbedo, uniform.aw_rockFinish.x);
    dAlbedo = dAlbedo * uniform.aw_rockColour.rgb;
}`)}`);
    chunks.set('fogPS', rockFog);
    const combine = ShaderChunks.get(device, 'wgsl').get('combinePS');
    if (!combine?.includes('ret = ret + (albedo * dDiffuseLight);')) throw new Error('The registered rock lighting chunk is missing');
    chunks.set('combinePS', `uniform aw_rockBounce: vec3f;
${combine.replace('ret = ret + (albedo * dDiffuseLight);', 'ret = ret + albedo * (dDiffuseLight + uniform.aw_rockBounce * clamp(-litArgs_worldNormal.y, 0.0, 1.0) * litArgs_ao);')}`);
    material.shaderChunksVersion = '2.24';
    material.aoIntensity = 0.25;
    material.bumpiness = look.normal;
    material.setParameter('aw_rockAir', look.haze);
    material.setParameter('aw_rockDistanceFill', look.distanceFill ?? 0);
    material.setParameter('aw_rockColour', [...look.gain, 1]);
    material.setParameter('aw_rockFinish', [look.saturation, 0, 0, 0]);
    material.setParameter('aw_rockBounce', look.bounce ?? [0, 0, 0]);
    material.setParameter('aw_rockFloor', look.floor);
    material.update();
}

const meadow = `
fn aw40Meadow(xz: vec2f) -> vec3f {
    let x = xz.x;
    let y = -xz.y;
    let centre = 0.19 * (y - 12.4) + 0.72 * sin(0.61 * (y - 12.4)) + 0.32;
    let field = 1.0 - smoothstep(0.7, 1.0, length((vec2f(x, y) - vec2f(1.0, 30.5)) / vec2f(27.0, 29.0)));
    let lane = (1.0 - smoothstep(0.24, 0.99, abs(x - centre))) * smoothstep(11.9, 14.9, y) * (1.0 - smoothstep(26.0, 30.0, y));
    let wind = 0.5 + 0.34 * sin(0.70*x - 0.89*y + 0.91*sin(0.31*y + 0.08*x)) + 0.16*sin(0.71*x + 0.38*y + 1.2);
    return vec3f(field, wind, lane * field);
}
`;

function lawn(grass, look) {
    if (!grass) return;
    const material = grass.material;
    const chunks = material.getShaderChunks('wgsl');
    const declaration = chunks.get('litUserDeclarationVS');
    const vertex = chunks.get('litUserMainEndVS');
    const anchor = 'let awTall = awLen0 > 0.16;';
    const tip = 'let awTipC = mix(uniform.aw_colLawn, uniform.aw_colTip, awTallF);';
    const base = 'var awCol = mix(uniform.aw_colBase, awTipC, mix(smoothstep(0.25, 1.0, awT), 0.8, awPressed * 0.85));';
    const dry = 'awCol = mix(awCol, uniform.aw_colDry * (0.6 + 0.4 * awT), smoothstep(0.55, 0.9, awPatch) * 0.45 * awTallF);';
    const shade = 'let awShade0 = select(mix(0.45, 1.0, smoothstep(0.0, 0.5, awT)), mix(0.26, 1.0, smoothstep(0.0, 0.7, awT)), awTall);';
    const root = 'awCol = mix(uniform.aw_colRoot, awCol, awShade);';
    const colour = 'output.vVertexColor = vec4f(awCol, awT);';
    if (!declaration || ![anchor,tip,base,dry,shade,root,colour].every(source => vertex?.includes(source))) throw new Error('The registered grass colour hook has changed');
    chunks.set('litUserDeclarationVS', declaration + meadow + `
varying awRestartLawn: f32;
uniform aw40Blades: vec3f;\nuniform aw_grassRootGain: vec3f;
uniform aw_grassBaseGain: vec3f;
uniform aw_grassLawnGain: vec3f;
uniform aw_grassTipGain: vec3f;
uniform aw_grassDryGain: vec3f;
uniform aw_grassRootFloor: f32;
uniform aw_restartGrassSaturation: f32;
`);
    chunks.set('litUserMainEndVS', vertex.replace('let awLen = awLenK * awIn;', `
        let meadowField = aw40Meadow(awRootP.xz);
        let awField = meadowField.x * select(0.0, 1.0, awTall);
        let awStand = mix(0.25, 0.99, smoothstep(0.16, 0.86, meadowField.y));
        // The worn approach follows path.roost-long-grass in island-guide.json.
        let y = -awRootP.z;
        let bend = smoothstep(11.9,13.55,y);
        let laneCentre = 0.19 * (y - 12.4) + 0.72 * sin(0.61 * (y - 12.4)) + 0.32;
        let track = mix(-1.0 + 0.72 * smoothstep(0.0, 4.65, abs(y - 8.45)), laneCentre, bend);
        let verge = 1.0 - smoothstep(0.75 - bend * 0.34, 1.10 - bend * 0.14, abs(awRootP.x - track));
        let approach = verge * smoothstep(5.0, 6.5, y) * (1.0 - smoothstep(13.32, 14.96, y));
        let wear = 1.0 - smoothstep(0.04, 0.83, meadowField.z + approach);
        let scale = mix(1.0, awStand, awField) * wear;
        let awLen = awLenK * awIn * scale;
        awWidthK = awWidthK * (0.51 + 0.49 * scale) * smoothstep(0.0,0.30,wear);
    `).replace(anchor, `${anchor}
        let q = (awRoot0.xz - vec2f(0.0, -19.5)) / vec2f(18.0, 21.0);
        output.awRestartLawn = smoothstep(1.0, 1.25, length(q));
    `).replace(tip, `let authoredTip = mix(uniform.aw_colLawn, uniform.aw_colTip, awTallF);
        let shortTip = min(uniform.aw_colLawn * uniform.aw_grassLawnGain, vec3f(0.95));
        let tallTip = uniform.aw_colTip * uniform.aw_grassTipGain;
        let awTipC = mix(authoredTip, mix(shortTip, tallTip, awTallF), output.awRestartLawn);
    `).replace(base, `let authoredBase = mix(uniform.aw_colBase, uniform.aw_colBase * uniform.aw_grassBaseGain, output.awRestartLawn);
        var awCol = mix(authoredBase, awTipC, mix(smoothstep(0.25, 1.0, awT), 0.8, awPressed * 0.85));
    `).replace(dry, `let authoredDry = uniform.aw_colDry * (0.6 + 0.4 * awT);
        let lawnDry = mix(authoredDry, authoredDry * uniform.aw_grassDryGain, output.awRestartLawn);
        awCol = mix(awCol, lawnDry, smoothstep(0.55, 0.9, awPatch) * 0.45 * awTallF);
    `).replace(shade, `let authoredShade = select(mix(0.45, 1.0, smoothstep(0.0, 0.5, awT)), mix(0.26, 1.0, smoothstep(0.0, 0.7, awT)), awTall);
        let awShade0 = mix(authoredShade, max(authoredShade, uniform.aw_grassRootFloor), output.awRestartLawn);
    `).replace(root, `let lawnRoot = mix(uniform.aw_colRoot, uniform.aw_colRoot * uniform.aw_grassRootGain, output.awRestartLawn);
        awCol = mix(lawnRoot, awCol, awShade);
    `).replace(colour, `${colour}
        let awGreen = mix(vec3f(0.044, 0.104, 0.027), vec3f(0.328, 0.425, 0.124), smoothstep(0.0, 0.97, awT));
        let awAmber = mix(vec3f(0.142, 0.151, 0.051), vec3f(0.74, 0.667, 0.262), smoothstep(0.0, 0.97, awT));
        let stained = mix(awGreen, awAmber, meadowField.y) * mix(0.42 + 1.4 * awH2, mix(0.11, 1.98, smoothstep(0.26,0.75,awH2)), 0.63);
        let light = mix(output.vVertexColor.rgb, stained * uniform.aw40Blades, awField * 0.89);
        // Dampen the dry windward swaths. Preserve contrast between individual tips and roots.
        let slope = smoothstep(6.0,16.0,awRootP.x) * smoothstep(14.0,23.0,y) * (1.0 - smoothstep(40.0,48.0,y));
        let bank = smoothstep(0.10,0.35,length(awGround.xz)) * slope;
        let clump = mix(0.32, 1.64, smoothstep(0.14,0.80,awSeed));
        let original = light * mix(vec3f(1.0),vec3f(0.83,0.74,0.73),slope)
            * mix(1.0,clump,bank);
        let luma = dot(original, vec3f(0.2126, 0.7152, 0.0722));
        let muted = mix(vec3f(luma), original, uniform.aw_restartGrassSaturation);
        let peak = max(muted.r, max(muted.g, muted.b));
        let foliage = select(muted * (0.95 / max(0.95, peak)), muted, awTall);
        output.vVertexColor = vec4f(mix(original, foliage, output.awRestartLawn), awT);
    `));
    chunks.set('litUserDeclarationPS', (chunks.get('litUserDeclarationPS') ?? '') + '\nvarying awRestartLawn: f32;');
    material.setParameter('aw40Blades', grass.tier.id === 'low' ? [1.36, 1.63, 1.78] : [1.02, 1.20, 1.27]);
    material.setParameter('aw_grassRootGain', look.rootGain);
    material.setParameter('aw_grassBaseGain', look.baseGain);
    material.setParameter('aw_grassLawnGain', look.lawnGain);
    material.setParameter('aw_grassTipGain', look.tipGain);
    material.setParameter('aw_grassDryGain', look.dryGain);
    material.setParameter('aw_grassRootFloor', look.rootFloor);
    material.setParameter('aw_restartGrassSaturation', look.saturation);
    material.update();
}

function ground(material, device, look) {
    const chunks = material.getShaderChunks('wgsl');
    const source = ShaderChunks.get(device, 'wgsl').get('diffusePS');
    if (!source?.includes('fn getAlbedo()')) throw new Error('The registered ground diffuse chunk is missing');
    chunks.set('diffusePS', meadow + `uniform aw_restartGroundLawn: vec3f;
var<private> awTurfMask: f32 = 0.0;
uniform aw_restartGroundSaturation: f32;
uniform aw_groundRootFloor: vec3f;
uniform aw_groundFloorStrength: f32;
uniform aw_groundLightGain: vec3f;
${source.replace(/\n\}\s*$/, `
        let q = (vPositionW.xz - vec2f(0.0, -19.5)) / vec2f(18.0, 21.0);
        let outsideMeadow = smoothstep(1.0, 1.25, length(q));
        let green = smoothstep(0.005, 0.045, dAlbedo.g - dAlbedo.r);
        let mask = outsideMeadow * green;
        awTurfMask = mask;
        let rootShade = 1.0 - smoothstep(0.035, 0.120, dot(dAlbedo, vec3f(0.2126, 0.7152, 0.0722)));
        let correction = mix(uniform.aw_groundLightGain, uniform.aw_restartGroundLawn, rootShade);
        dAlbedo = dAlbedo * mix(vec3f(1.0), correction, mask);
        let luma = dot(dAlbedo, vec3f(0.2126, 0.7152, 0.0722));
        let muted = mix(vec3f(luma), dAlbedo, uniform.aw_restartGroundSaturation);
        dAlbedo = mix(dAlbedo, muted, mask);
        let floored = max(dAlbedo, uniform.aw_groundRootFloor);
        dAlbedo = mix(dAlbedo, floored, mask * uniform.aw_groundFloorStrength);
        let field = aw40Meadow(vPositionW.xz);
        let fieldTurf = mix(vec3f(0.064,0.111,0.034), vec3f(0.39,0.426,0.108), field.y);
        let trampled = mix(vec3f(0.163,0.108,0.052), vec3f(0.286,0.218,0.104), field.y);
        let fieldBase = mix(dAlbedo, fieldTurf, green * 0.52 * field.x);
        let slope = smoothstep(6.0,16.0,vPositionW.x) * smoothstep(14.0,23.0,-vPositionW.z) * (1.0 - smoothstep(40.0,48.0,-vPositionW.z));
        dAlbedo = mix(fieldBase * mix(vec3f(1.0),vec3f(0.80,0.77,0.72),slope * green), trampled, field.z);
}`)}`);
    chunks.set('fogPS', `
#if (FOG == AWHAZE)
    #include "awAirPS"
    uniform aw_groundAir: f32;
    fn addFog(color: vec3f) -> vec3f {
        let a = awHazeAmount(uniform.view_position, vPositionW) * mix(1.0, uniform.aw_groundAir, awTurfMask);
        return mix(color, awHazeColour(vPositionW - uniform.view_position), vec3f(a));
    }
#else
    #include "awSceneFogPS"
#endif
`);
    material.setParameter('aw_groundAir', look.groundAir);
    material.setParameter('aw_restartGroundLawn', look.groundGain);
    material.setParameter('aw_restartGroundSaturation', look.groundSaturation);
    material.setParameter('aw_groundRootFloor', look.groundFloor);
    material.setParameter('aw_groundFloorStrength', look.groundFloorStrength);
    material.setParameter('aw_groundLightGain', look.groundLightGain ?? look.groundGain);
    material.shaderChunksVersion = '2.24';
    material.update();
}

function tufts(island, look) {
    // Only the existing grass-card forms in the registered scatter collection share the lawn.
    const plants = island.parent?.children.find(node => node.name === 'drawn.aw-haven-plants');
    const variants = new Map();
    const nodes = [];
    for (const render of plants?.findComponents('render') ?? []) {
        for (const mesh of render.meshInstances) {
            const original = mesh.material;
            const lawnForm = /^aw-plants-scatter-AWP_(Tuft|Meadow)_\d+(?:_L1)?$/.test(mesh.node.name);
            if (!lawnForm || original.name !== 'AWP_Plant.plants-scatter') continue;
            if (!variants.has(original)) {
                const material = original.clone();
                material.name = 'AW_LawnTuftGame';
                const chunks = material.getShaderChunks('wgsl');
                const source = chunks.get('diffusePS') ?? ShaderChunks.get(mesh.mesh.device, 'wgsl').get('diffusePS');
                if (!source?.includes('fn getAlbedo()')) throw new Error('The registered lawn tuft diffuse chunk is missing');
                chunks.set('diffusePS', `uniform aw_tuftGain: vec3f;
uniform aw_tuftSaturation: f32;
uniform aw_tuftFloor: vec3f;
uniform aw_tuftLightGain: vec3f;
${source.replace(/\n\}\s*$/, `
    let q = (vPositionW.xz - vec2f(0.0, -19.5)) / vec2f(18.0, 21.0);
    let mask = smoothstep(1.0, 1.25, length(q));
    let rootShade = 1.0 - smoothstep(0.020, 0.090, dot(dAlbedo, vec3f(0.2126, 0.7152, 0.0722)));
    let correction = mix(uniform.aw_tuftLightGain, uniform.aw_tuftGain, rootShade);
    dAlbedo = dAlbedo * mix(vec3f(1.0), correction, mask);
    let luma = dot(dAlbedo, vec3f(0.2126, 0.7152, 0.0722));
    let muted = mix(vec3f(luma), dAlbedo, uniform.aw_tuftSaturation);
    dAlbedo = mix(dAlbedo, muted, mask);
    dAlbedo = mix(dAlbedo, max(dAlbedo, uniform.aw_tuftFloor), mask);
}`)}`);
                material.shaderChunksVersion = '2.24';
                material.setParameter('aw_tuftGain', look.tuftGain);
                material.setParameter('aw_tuftSaturation', look.tuftSaturation);
                material.setParameter('aw_tuftFloor', look.tuftFloor);
                material.setParameter('aw_tuftLightGain', look.tuftLightGain ?? look.tuftGain);
                material.update();
                variants.set(original, material);
            }
            mesh.material = variants.get(original);
            nodes.push(mesh.node.name);
        }
    }
    return { instances: nodes.length, nodes };
}

// Restore each new surface's authored linear-light range after the normalized GLB colour channel.
// The two root materials share the pier images but have their own vertex pigments and UVs.
const gains = {
    Bark: [[1.15,0.96,0.70], [1.61,2.19,2.81]],
    Ivy: [[3.62,3.73,2.54], [4.15,4.25,6.55]],
    Roll: [[1.10,1.23,0.71],[1.61,1.73,2.06]],
    RimPigment: [[1.21,1.29,0.76],[2.00,2.05,2.25]],
    HillStone: [[1.024,1.09,1.161],[1.165,1.26,1.31]],
    HillBed: [[0.86,0.90,0.96],[1.04,1.17,1.22]],
    HillTurf: [[0.84,1.0,1.02],[1.05,1.20,1.36]],
    Seed: [[1.0,1.0,1.0],[1.37,1.49,1.58]],
    Meadow: [[0.91,1.015,1.00],[1.29,1.45,1.64]],
    Flowers: [[1.0,1.0,1.0],[1.50,1.55,1.73]]
};
function finish(material, device, low) {
    const key = material.name.slice(5);
    // Only the green part of mixed blades and flowers takes the lawn gains.
    const petals = ['RimPigment','Flowers','Seed'].includes(key) ? `
    let blade = smoothstep(0.0, 0.025, dAlbedo.g - max(dAlbedo.r, dAlbedo.b));
    let red = smoothstep(0.54,0.70,dAlbedo.r - max(dAlbedo.g, dAlbedo.b));
    let blue = smoothstep(0.25,0.52,dAlbedo.b - max(dAlbedo.g, dAlbedo.r));
    let white = smoothstep(0.48,0.78,min(dAlbedo.r,min(dAlbedo.g,dAlbedo.b)));
    let clean = mix(vec3f(${low?'1.75,1.72,2.05':'1.05,1.02,1.13'}),vec3f(${low?'1.74,1.69,2.05':'1.10,1.045,1.04'}),white);
    let tinted = mix(mix(clean,vec3f(${low?'1.89,0.54,0.42':'1.20,0.74,0.61'}),red),
        vec3f(${low?'0.40,0.70,1.48':'0.56,0.75,1.55'}),blue);
    let organic = mix(dAlbedo * tinted, max(dAlbedo * uniform.aw40Range, vec3f(0.045,0.080,0.015)), blade);
    let bleach = uniform.aw40Air * blade;
    ` : 'let organic = dAlbedo * uniform.aw40Range; let bleach = uniform.aw40Air;';
    if (key === 'RockJoin') return rock(material, device, low ? RESTART_ISLAND_LOOK.lowRock : RESTART_ISLAND_LOOK.near);
    if (key === 'TurfJoin') return ground(material, device, low ? RESTART_ISLAND_LOOK.lowLawn : RESTART_ISLAND_LOOK.lawn);
    const chunks = material.getShaderChunks('wgsl');
    const source = ShaderChunks.get(device, 'wgsl').get('diffusePS');
    chunks.set('diffusePS', `uniform aw40Range: vec3f;\nuniform aw40Air: f32;
${source.replace(/\n\}\s*$/, `
    ${petals}
    let pigment = organic;
    let neutral = dot(pigment, vec3f(0.2126,0.7152,0.0722));
    dAlbedo = mix(pigment, vec3f(neutral), bleach);
}`)}`);
    // Low has less indirect light. Restore the fill on the new organic surfaces.
    material.setParameter('aw40Air', low ? ({Bark:0.115, Ivy:0.07, RimPigment:0.106, Roll:0.068, Flowers:0.074, Meadow:0.04, Seed:0.05}[key] ?? 0) : 0);
    material.setParameter('aw40Range', gains[key][Number(low)]);
    material.shaderChunksVersion = '2.24';
    material.update();
    if (key === 'RimPigment') {
        // The clear sky reflection on tiny red petals must not wash them out.
        const combine = ShaderChunks.get(device,'wgsl').get('combinePS');
        chunks.set('combinePS',combine.replace('return ret;', `
            let redPetal = smoothstep(0.63,0.88,albedo.r - max(albedo.g,albedo.b)) * ${low?'0.0':'1.0'};
            let bluePetal = smoothstep(0.24,0.80,albedo.b - max(albedo.r,albedo.g)) * ${low?'1.0':'0.0'};
            let gold = smoothstep(0.24,0.42,albedo.r-albedo.g)*smoothstep(0.24,0.42,albedo.g-albedo.b) * ${low?'0.0':'1.0'};
            let buttercup = ret * mix(vec3f(1.0),vec3f(1.10,0.84,0.12),gold);
            let poppy = vec3f(min(1.24,ret.r * 1.98), ret.g * 0.145,ret.b * 0.028);
            let scattered = mix(buttercup,poppy,redPetal);
            let deepBlue = scattered * vec3f(0.24,0.74,1.0);
            return mix(scattered,deepBlue,bluePetal);`));
        material.update();
    }
    if (key === 'HillStone' && material.normalMap) {
        // Tangent frame and all three maps come from the v40 stone bake.
        material.bumpiness = low ? 0.728 : 1.055;
        material.aoIntensity = low ? 0.385 : 0.607;
        const combine = ShaderChunks.get(device, 'wgsl').get('combinePS');
        // Retain the cool diffuse fill from the open sky on vertical and fractured faces.
        const direct = 'ret = ret + (albedo * dDiffuseLight);';
        if (!combine.includes(direct)) throw Error('Missing stone lighting hook');
        chunks.set('combinePS', `uniform aw40Sky: vec3f;
` + combine.replace(direct, `
            let side = 1.0 - smoothstep(0.32,0.93,dVertexNormalW.y);
            let indirect = uniform.aw40Sky * side * litArgs_ao;
            ret = ret + albedo * (dDiffuseLight + indirect);
        `));
        material.setParameter('aw40Sky', low ? [0.107,0.15,0.271] : [0.150,0.194,0.35]);
        material.update();
    }
}

export function applyIslandLook(island, grass, grassColours) {
    grass?.setColours(grassColours);
    const rockNames = new Set(['AW_IslandRockNearGame', 'AW_IslandRockFarGame',
        'AW_IslandRockNearLowGame', 'AW_IslandRockFarLowGame']);
    const changed = new Set();
    const grounds = new Set();
    for (const render of island.findComponents('render')) {
        for (const mesh of render.meshInstances) {
            const material = mesh.material;
            if (material.name === 'AW_GroundGame') grounds.add(material);
            if (!rockNames.has(material.name) || !material.aoMap || changed.has(material)) continue;
            const far = material.name.includes('Far');
            const look = material.name.includes('Low') ? RESTART_ISLAND_LOOK.lowRock : far ? RESTART_ISLAND_LOOK.far : RESTART_ISLAND_LOOK.near;
            rock(material, mesh.mesh.device, look ?? (far ? RESTART_ISLAND_LOOK.far : RESTART_ISLAND_LOOK.near));
            changed.add(material);
        }
    }
    const low = grass?.tier.id === 'low' || [...changed].some(material => material.name.includes('Low'));
    const lawnLook = low ? RESTART_ISLAND_LOOK.lowLawn ?? RESTART_ISLAND_LOOK.lawn : RESTART_ISLAND_LOOK.lawn;
    for (const material of grounds) ground(material, island.findComponents('render')[0].meshInstances[0].mesh.device, lawnLook);
    const restored = new Set();
    for (const render of island.findComponents('render')) for (const mesh of render.meshInstances) {
        const m = mesh.material;
        if (m.name.startsWith('AW40_') && !restored.has(m)) {
            finish(m, mesh.mesh.device, low);
            restored.add(m);
        }
    }
    if (restored.size !== 12) throw new Error('The v40 island is incomplete');
    lawn(grass, lawnLook);
    const lawnTufts = tufts(island, lawnLook);
    return { rockMaterials: [...changed].map(material => material.name), lawn: 'island-wide blades, green turf and existing tuft forms outside the northeast meadow', tuftInstances: new Set(lawnTufts.nodes).size, tuftMeshInstances: lawnTufts.instances, lawnFormNodes: [...new Set(lawnTufts.nodes)].sort(), change: 7, v40: [...restored].map(m=>m.name) };
}
