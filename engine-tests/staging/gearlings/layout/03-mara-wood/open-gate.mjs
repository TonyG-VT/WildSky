// The built mill merges the whole scaffold by material. The unloading view
// needs only a single guard bay open. Clip the proposed gate volume in world
// space on temporary material copies, retaining the planks, posts and braces.
// All clipping ends when the next view is set up. There is no GLB or collider edit.
const temporary = new Map();
export function openGate(mill, gate) {
    for (const [instance, original] of temporary) {
        const copy = instance.material;
        instance.material = original;
        copy.destroy();
    }
    temporary.clear();
    if (!gate) return;
    const inside = ['x','y','z'].map((axis,i) =>
        'vPositionW.'+axis+' > '+gate.min[i].toFixed(5)+' && vPositionW.'+axis+' < '+gate.max[i].toFixed(5)
    ).join(' && ');
    for (const rc of mill.findComponents('render')) {
        if (!/^windmill_(scaffold|works)_/.test(rc.entity.name)) continue;
        for (const instance of rc.meshInstances) {
            const copy = instance.material.clone();
            copy.shaderChunksVersion = '2.24';
            for (const lang of ['wgsl','glsl']) {
                const chunks = copy.getShaderChunks(lang);
                const prior = chunks.get('litUserMainStartPS') ?? '';
                chunks.set('litUserMainStartPS',prior+'\nif ('+inside+') { discard; }\n');
            }
            copy.update();
            temporary.set(instance, instance.material);
            instance.material = copy;
        }
    }
    if (!temporary.size) throw Error('Cannot find the west scaffold gate');
}
