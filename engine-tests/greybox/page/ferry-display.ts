import { Entity } from 'playcanvas';

/** The exterior and optional grey comparison ride the very same deck coordinate frame. */
export class FerryDisplay {
    readonly root = new Entity('ferry ride frame');
    private grey: Entity | null = null;
    private gateOpen = true;
    private cutaway = false;

    constructor(private readonly built: Entity) {
        this.root.addChild(built);
        this.update();
    }

    showComparison(grey: Entity | null): void {
        this.grey?.destroy();
        this.grey = grey;
        if (grey) this.root.addChild(grey);
        this.built.enabled = !grey;
        this.update();
    }

    setPose(pose: { pos: number[]; rot: number[] }): void {
        // This frame is a direct child of the stage root. A stationary berth must not invalidate every mesh each tick.
        const [x, y, z] = pose.pos, [qx, qy, qz, qw] = pose.rot;
        const at = this.root.getLocalPosition(), turn = this.root.getLocalRotation();
        if (at.x !== x || at.y !== y || at.z !== z) this.root.setLocalPosition(x, y, z);
        if (turn.x !== qx || turn.y !== qy || turn.z !== qz || turn.w !== qw) this.root.setLocalRotation(qx, qy, qz, qw);
    }

    setState(gateOpen: boolean, cutaway = false): void {
        if (this.gateOpen === gateOpen && this.cutaway === cutaway) return;
        this.gateOpen = gateOpen;
        this.cutaway = cutaway;
        this.update();
    }

    private update(): void {
        const model = this.grey ?? this.built;
        const gate = model.findByName('ferry.gate') as Entity | null;
        if (!gate) throw new Error('The ferry model requires a boarding gate.');
        gate.enabled = !this.gateOpen;
        for (const node of model.find(n => /^ferry\.(helm|balloon|tether|wheel)/.test(n.name) && !n.name.endsWith('.collision')) as Entity[]) {
            node.enabled = !this.cutaway;
        }
    }
}
