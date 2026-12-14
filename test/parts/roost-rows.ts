// Compare the closest surface at each pixel of each seat and folded friend
// with the foreground of the actual roost. No graphics device or test markings.
import { Mat4, Vec3, type Entity, type RenderComponent } from 'playcanvas';
import { meshPositions } from '../../src/game/morning/mesh-positions.ts';
import { pad } from '../../src/parts/roost/stage-crew.ts';
import type { Point3 } from '../../src/core/child-pose.ts';

const width = 1920, height = 1080;
type Triangle = (a: Point3, b: Point3, c: Point3) => void;
function pixels(depth: Float32Array, owner?: Uint16Array, id = 0): Triangle {
    return ([x,y,z], [u,v,w], [p,q,r]) => {
        const det = (v-q)*(x-p) + (p-u)*(y-q);
        if (Math.abs(det) < 1e-7) return;
        const left = Math.max(0, Math.floor(Math.min(x,u,p))), right = Math.min(width, Math.ceil(Math.max(x,u,p)));
        const top = Math.max(0, Math.floor(Math.min(y,v,q))), bottom = Math.min(height, Math.ceil(Math.max(y,v,q)));
        for (let j = top; j < bottom; ++j) for (let i = left; i < right; ++i) {
            const a = ((v-q)*(i+.5-p) + (p-u)*(j+.5-q)) / det;
            const b = ((q-y)*(i+.5-p) + (x-p)*(j+.5-q)) / det;
            if (a < 0 || b < 0 || a+b > 1) continue;
            // Reciprocal depth is linear in screen space. Larger is nearer.
            const k = width*j + i;
            const next = a*z + b*w + (1-a-b)*r;
            if (next > depth[k]) {
                depth[k] = next;
                if (owner) owner[k] = id;
            }
        }
    };
}
export function sightCheck(camera: Entity, frame: Entity, rafi: Entity) {
    const projection = new Mat4().mul2(camera.camera!.projectionMatrix, camera.getWorldTransform().clone().invert()).data;
    const foreground = new Float32Array(width * height), target = new Float32Array(width * height);
    let x0 = width, y0 = height, x1 = 0, y1 = 0;
    function project(x: number, y: number, z: number, measure: boolean): Point3 {
        const m = projection, w = 1/(x*m[3]+y*m[7]+z*m[11]+m[15]);
        const u = width * .5 * (1 + w*(x*m[0]+y*m[4]+z*m[8]+m[12]));
        const v = height * .5 * (1 - w*(x*m[1]+y*m[5]+z*m[9]+m[13]));
        if (measure) {
            x0 = Math.min(x0, u); x1 = Math.max(x1, u);
            y0 = Math.min(y0, v); y1 = Math.max(y1, v);
        }
        return [u,v,w];
    }
    const item = pixels(target), owner = new Uint16Array(width * height);
    const labels = ['boy'], blockers: Record<string,number> = {};
    // The packed frame batches the pad studs and edge trim with the post bands.
    // Draw those fittings as part of their own pad, keeping the bands as obstacles.
    const trim = Array.from({length:10}, () => [] as Point3[][]);
    function draw(rc: RenderComponent, tri: Triangle) {
        if (!rc.enabled || !rc.entity.enabled) return;
        for (const mi of rc.meshInstances) {
            if (!mi.visible || !mi.mesh) continue;
            const pos = meshPositions(mi.mesh), indices: number[] = [], verts: Point3[] = [];
            const matrix = mi.node.getWorldTransform(), point = new Vec3();
            const fittings = rc.entity.name === 'frame.AWW_brass';
            for (let j = 0; j < pos.length; j += 3) {
                matrix.transformPoint(point.set(pos[j],pos[j+1],pos[j+2]),point);
                verts.push(project(point.x, point.y, point.z, tri === item));
            }
            mi.mesh.getIndices(indices);
            for (let j = 0; j < indices.length; j += 3) {
                const a = verts[indices[j]], b = verts[indices[j+1]], c = verts[indices[j+2]];
                if (fittings) {
                    const k = 3 * indices[j];
                    matrix.transformPoint(point.set(pos[k],pos[k+1],pos[k+2]),point);
                    const n = Math.max(-2,Math.min(2,Math.round(point.x/.64)))+3+(point.y > .8 ? 0 : 5);
                    const [x,y,z] = pad(n);
                    const front = z + (n <= 5 ? .12 : .218);
                    const corner = Math.abs(Math.abs(point.x - x) - .1855) < .033
                        && point.z >= front-.066 && point.z <= front+.01;
                    const peg = Math.abs(Math.abs(point.x - x) - .139) < .01
                        && Math.abs(point.z + .327) < .01;
                    if ((corner || peg) && point.y > y-.064 && point.y < y+.005) {
                        trim[n-1].push([a,b,c]);
                        continue;
                    }
                }
                tri(a,b,c);
            }
        }
    }
    function box(x: number,y: number,z: number, dx: number,dy: number,dz: number, tri: Triangle) {
        const v = Array.from({length:8}, (_,i) => project(x+(i&1?dx:-dx),y+(i&2?dy:-dy),z+(i&4?dz:-dz),tri === item));
        for (const [a,b,c,d] of [[0,1,3,2],[4,5,7,6],[0,1,5,4],[2,3,7,6],[0,2,6,4],[1,3,7,5]]) {
            tri(v[a],v[b],v[c]); tri(v[a],v[c],v[d]);
        }
    }
    // Use the walking route's return area with extra room for arms and pack.
    box(-1.95,.71,1.6,.37,.71,.34,pixels(foreground,owner));
    for (const root of [frame,rafi]) for (const rc of root.findComponents('render') as RenderComponent[]) {
        if (!rc.entity.name.startsWith('seat.')) draw(rc,pixels(foreground,owner,labels.push(rc.entity.name)-1));
    }
    function count() {
        let samples = 0, blocked = 0;
        for (let j = Math.floor(y0); j < y1; ++j) for (let i = Math.floor(x0); i < x1; ++i) {
            const k = width*j+i;
            if (!target[k]) continue;
            samples++;
            if (foreground[k] > target[k] + 1e-6) {
                const name = labels[owner[k]];
                blockers[name] = (blockers[name] ?? 0) + 1;
                blocked++;
            }
            target[k] = 0;
        }
        return {samples,blocked};
    }
    const rows = Array.from({length:10}, (_,i) => {
        const seat = frame.findByName('seat.' + String(i+1).padStart(2,'0')) as Entity;
        for (const rc of seat.findComponents('render') as RenderComponent[]) draw(rc,item);
        for (const [a,b,c] of trim[i]) item(a,b,c);
        const platform = count();
        // A conservative 24 cm envelope around the folded 20 cm case includes
        // the eyes and clasp. Test it separately so its own pad is not a blocker.
        const [x,y,z] = pad(i+1);
        box(x,y+.11,z,.12,.11,.12,item);
        return { pad: i+1, platform, friend: count() };
    });
    return {bounds: [x0,y0,x1,y1].map(Math.round), blockers, rows};
}
