// The ground under the grass: reads the ground mesh's COLOR_0 as the grass amount (data), never as a colour.
//
// glTF says COLOR_0 multiplies the base colour, so a ground that carries the grass amount there draws its paths,
// plaza and bare ground black and its lawn at half brightness (art/3d/m1/world/README.md, known flaws; the
// library's aw-world-haven-ground pitfalls). This replaces the material's diffuse part so the amount instead
// turns the ground's own texture toward a dark turf colour where grass grows, keeping the texture's light and
// shade, so the soil between the blades reads as turf and the paths keep their own colour.
import { SHADERLANGUAGE_WGSL, type StandardMaterial } from 'playcanvas';

/** The turf's colour (linear), close to the grass blades' own bases (grass.ts GRASS_COLOURS). */
export const TURF = [0.07, 0.095, 0.036] as const;

const diffusePS = /* wgsl */ `
uniform material_diffuse: vec3f;
uniform aw_turf: vec4f;
fn awTurfHash(p: vec2f) -> f32 {
    var q = fract(vec3f(p.x, p.y, p.x) * 0.1031);
    q = q + dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}
fn awTurfNoise(p: vec2f) -> f32 {
    let i = floor(p);
    let f = p - i;
    let u = f * f * (3.0 - 2.0 * f);
    return mix(mix(awTurfHash(i), awTurfHash(i + vec2f(1.0, 0.0)), u.x), mix(awTurfHash(i + vec2f(0.0, 1.0)), awTurfHash(i + vec2f(1.0, 1.0)), u.x), u.y);
}
fn getAlbedo() {
    dAlbedo = uniform.material_diffuse.rgb;
    #ifdef STD_DIFFUSE_TEXTURE
        var albedoTexture: vec3f = {STD_DIFFUSE_TEXTURE_DECODE}(textureSampleBias({STD_DIFFUSE_TEXTURE_NAME}, {STD_DIFFUSE_TEXTURE_NAME}Sampler, {STD_DIFFUSE_TEXTURE_UV}, {STD_TEXTURE_BIAS})).{STD_DIFFUSE_TEXTURE_CHANNEL};
        dAlbedo = dAlbedo * albedoTexture;
    #endif
    #ifdef STD_DIFFUSE_VERTEX
        // the grass amount, as data: 0 bare, 0.5 lawn, 1 long grass
        let awAmount = clamp(vVertexColor.r, 0.0, 1.0);
        let awCover = smoothstep(0.0, 0.45, awAmount) * uniform.aw_turf.w;
        // turf: the grass's own green in patches and fine speckle, keeping a little of the soil's light and shade
        let awLuma = dot(dAlbedo, vec3f(0.2126, 0.7152, 0.0722));
        let awBig = awTurfNoise(vPositionW.xz * 0.55);
        let awSmall = awTurfNoise(vPositionW.xz * 9.0);
        let awTurf = uniform.aw_turf.rgb * (0.7 + 0.45 * awBig) * (0.82 + 0.36 * awSmall) * (0.75 + 0.9 * awLuma);
        dAlbedo = mix(dAlbedo, awTurf, awCover);
    #endif
}
`;

/**
 * Makes a ground material read COLOR_0 as the grass amount. `strength` 0..1 is how far the ground under full
 * lawn turns toward the turf colour (1 by default).
 */
export function applyGroundUnderGrass(material: StandardMaterial, options: { turf?: readonly [number, number, number]; strength?: number } = {}): void {
    const turf = options.turf ?? TURF;
    material.diffuseVertexColor = true;
    material.diffuseVertexColorChannel = 'rgb';
    material.vertexColorGamma = false;
    material.getShaderChunks(SHADERLANGUAGE_WGSL).set('diffusePS', diffusePS);
    material.shaderChunksVersion = '2.24';
    material.setParameter('aw_turf', [turf[0], turf[1], turf[2], options.strength ?? 1]);
    material.update();
}
