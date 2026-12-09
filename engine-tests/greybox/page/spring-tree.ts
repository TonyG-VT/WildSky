import { Vec3, type Entity } from 'playcanvas';

export interface GrowthNode {
    name?: string;
    extras?: { aw_active_scale?: number | [number, number, number] };
}

/** Keep the delivered spring crown visible initially. The lesson may reveal any branch or deepen the roots. */
export function springTreeGrowth(piece: Entity, source: GrowthNode[]) {
    const nodes = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => {
        const name = prefix + String(i + 1).padStart(3, '0');
        const node = piece.findByName(name) as Entity | null;
        if (!node) throw new Error('Missing spring-tree growth node ' + name);
        return node;
    });
    const branches = nodes('AWST_Branch_', 6);
    const roots = nodes('AWST_RootDepth_', 3);
    const activeScales = roots.map(node => {
        const scale = node.getLocalScale().clone();
        if (!scale.equals(Vec3.ZERO)) return scale;
        // Dormant roots are exported at zero scale. Their reveal scale lives in the glTF extras.
        const active = source.find(raw => raw.name === node.name)?.extras?.aw_active_scale;
        if (active === undefined) throw new Error('Missing active scale for dormant root ' + node.name);
        return typeof active === 'number' ? new Vec3(active, active, active) : new Vec3(active);
    });
    function setBranch(order: number, visible: boolean) {
        if (!Number.isInteger(order) || order < 1 || order > branches.length) throw new RangeError('Branch number must be 1 to 6');
        branches[order - 1]!.enabled = visible;
    }
    function setRootDepth(depth: number) {
        if (!Number.isInteger(depth) || depth < 1 || depth > roots.length) throw new RangeError('Root depth must be 1 to 3');
        roots.forEach((node, i) => {
            node.enabled = i < depth;
            if (i < depth) node.setLocalScale(activeScales[i]!);
        });
    }
    const state = () => ({
        branches: branches.map(node => ({ name: node.name, visible: node.enabled })),
        roots: roots.map(node => ({ name: node.name, visible: node.enabled }))
    });
    setRootDepth(1);
    return { state, setBranch, setRootDepth };
}
