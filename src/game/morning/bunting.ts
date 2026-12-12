import { DITHER_IGNNOISE, SHADERLANGUAGE_GLSL, SHADERLANGUAGE_WGSL, StandardMaterial, type Entity } from 'playcanvas';

// Square v16 batches the four lines and their flags with pole bindings and
// bench cloth. On both tiers those end below 1.73 m and bunting starts at 2.47 m.
export const BUNTING_MESHES = new Set(['SQ_dressing_rope', 'SQ_dressing_cloth']);
export const BUNTING_ABOVE = 2;

// The lines have no physics bodies. Let the lens pass through them without
// a flag briefly filling the screen. Fade only nearby fragments, leaving the
// rest of each string, the lower dressing and the shadow pass intact.
export function fadeBuntingAtLens(square: Entity) {
    for (const name of BUNTING_MESHES) {
        const entity = square.findByName(name) as Entity | null;
        for (const instance of entity?.render?.meshInstances ?? []) {
            if (!(instance.material instanceof StandardMaterial)) continue;
            // The stall and cart also use the original materials.
            const material = instance.material.clone() as StandardMaterial;
            instance.material = material;
            square.once('destroy', () => material.destroy());
            material.opacityDither = DITHER_IGNNOISE;
            material.shaderChunksVersion = '2.24';
            for (const language of [SHADERLANGUAGE_GLSL, SHADERLANGUAGE_WGSL]) {
                const eye = language === SHADERLANGUAGE_WGSL ? 'uniform.view_position' : 'view_position';
                material.getShaderChunks(language).set('litUserMainEndPS', `
#ifdef FORWARD_PASS
    if (vPositionW.y > ${BUNTING_ABOVE}.0) {
        opacityDither(smoothstep(0.85, 1.75, distance(vPositionW, ${eye})), 0.0);
    }
#endif
`);
            }
            material.update();
        }
    }
}
