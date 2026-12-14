// The mouth, opening and rounded rim are batched with the pipe. Test the
// silhouette of the complete end, including the empty space inside its lip.
import { Mat4, Vec3, type Entity, type RenderComponent } from 'playcanvas';
import { meshPositions } from '../../src/game/morning/mesh-positions.ts';

function pieces(root: Entity) {
    return (root.findComponents('render') as RenderComponent[]).flatMap(rc =>
        rc.meshInstances.flatMap(mi => rc.enabled && mi.visible && mi.mesh ? [{
            name: rc.entity.name, node: mi.node, xyz: meshPositions(mi.mesh)
        }] : []));
}

export function lipCheck(camera: Entity, whistle: Entity, boy: Entity) {
    const toLocal = whistle.getWorldTransform().clone().invert();
    const point = new Vec3(), rim: number[] = [];
    for (const {node, xyz} of pieces(whistle)) {
        const matrix = new Mat4().mul2(toLocal, node.getWorldTransform());
        for (let j = 0; j < xyz.length; j += 3) {
            matrix.transformPoint(point.set(xyz[j],xyz[j+1],xyz[j+2]),point);
            // The top of the outer rim is at 876.7 mm, pivot at 960 mm.
            if (point.y < -.0831) rim.push(point.x, point.y, point.z);
        }
    }
    if (!rim.length) throw new Error('Missing mouthpiece geometry');
    const body = pieces(boy);
    const projection = new Mat4(), clip = new Mat4();
    // Any separating screen axis proves the projected surfaces are disjoint.
    // Sampling axes can only underestimate the available gap. Include X and Y
    // first to skip the many body parts well clear of the grip.
    const axes = Array.from({length: 24}, (_,i) => [Math.cos(i*Math.PI/24),Math.sin(i*Math.PI/24)]);
    const x: number[] = [], y: number[] = [];
    function project(node: typeof body[number]['node'], xyz: number[]) {
        const m = clip.mul2(projection,node.getWorldTransform()).data;
        for (let k = 0, j = 0; k < xyz.length; k += 3, j++) {
            const a = xyz[k], b = xyz[k+1], c = xyz[k+2];
            const w = 1 / (a*m[3] + b*m[7] + c*m[11] + m[15]);
            x[j] = 960 * (1 + w * (a*m[0] + b*m[4] + c*m[8] + m[12]));
            y[j] = 540 * (1 - w * (a*m[1] + b*m[5] + c*m[9] + m[13]));
        }
        return xyz.length/3;
    }
    function span(n: number, u: number, v: number) {
        let min = Infinity, max = -Infinity;
        for (let j = 0; j < n; j++) {
            const p = u*x[j] + v*y[j];
            min = Math.min(min,p);
            max = Math.max(max,p);
        }
        return [min,max];
    }
    return () => {
        projection.mul2(camera.camera!.projectionMatrix, camera.getWorldTransform().clone().invert());
        const vertices = project(whistle,rim);
        const limits = axes.map(([u,v]) => span(vertices,u,v));
        const bounds = [limits[0][0],limits[12][0],limits[0][1],limits[12][1]];
        if (bounds[0] < 0 || bounds[1] < 0 || bounds[2] > 1920 || bounds[3] > 1080) {
            throw new Error('Whistle lip outside the loan view');
        }
        if (body.filter(p => p.name === 'finger' && p.node.enabled).length !== 3 ||
            !body.some(p => p.name === 'thumb' && p.node.enabled)) throw new Error('Missing whistle grip');
        let gap = Infinity, nearest = '';
        for (const {node,xyz,name} of body) {
            if (!node.enabled) continue;
            const n = project(node,xyz);
            let separation = -Infinity;
            for (let i = 0; i < axes.length && separation < gap; i++) {
                const j = i === 1 ? 12 : i === 12 ? 1 : i;
                const [min,max] = span(n,axes[j][0],axes[j][1]);
                separation = Math.max(separation, min-limits[j][1], limits[j][0]-max);
            }
            if (separation < gap) { gap = separation; nearest = name; }
        }
        return {gap,nearest,bounds,vertices};
    };
}
