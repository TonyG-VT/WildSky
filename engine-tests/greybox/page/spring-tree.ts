import type { Entity } from 'playcanvas';

/** Keep the delivered spring crown visible initially. The lesson may reveal any branch or deepen the roots. */
export function springTreeGrowth(piece: Entity) {
    const nodes = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => {
        const name = prefix + String(i + 1).padStart(3, '0');
        const node = piece.findByName(name) as Entity | null;
        if (!node) throw new Error('Missing spring-tree growth node ' + name);
        return node;
    });
    const branches = nodes('AWST_Branch_', 6);
    const roots = nodes('AWST_RootDepth_', 3);
    function setBranch(order: number, visible: boolean) {
        if (!Number.isInteger(order) || order < 1 || order > branches.length) throw new RangeError('Branch number must be 1 to 6');
        branches[order - 1]!.enabled = visible;
    }
    function setRootDepth(depth: number) {
        if (!Number.isInteger(depth) || depth < 1 || depth > roots.length) throw new RangeError('Root depth must be 1 to 3');
        roots.forEach((node, i) => {
            node.enabled = i < depth;
            if (node.enabled) node.setLocalScale(1, 1, 1);
        });
    }
    const state = () => ({
        branches: branches.map(node => ({ name: node.name, visible: node.enabled })),
        roots: roots.map(node => ({ name: node.name, visible: node.enabled }))
    });
    setRootDepth(1);
    return { state, setBranch, setRootDepth };
}
