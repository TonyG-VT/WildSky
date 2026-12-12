// A preview only. The morning that opens takes this same town, so the roost stays in view
// while the characters load. No lesson, input, movement or checkpoint runs in the chooser.
import { Entity } from 'playcanvas';
import type { Haven } from '../game/morning/haven.ts';
import type { Shell } from '../game/shell.ts';
import type { Sky } from '../world/sky/sky.ts';

export function makeShellView(shell: Shell, sky: Sky) {
    const { app, camera } = shell.stage;
    const root = new Entity('aw-shell-view');
    root.enabled = false;
    app.root.addChild(root);
    let preview: Haven | undefined;

    async function town() {
        return preview ?? (await import('../game/morning/haven.ts')).loadHaven(shell, sky);
    }
    return {
        async enter() {
            preview = await town();
            if (!preview.root.parent) root.addChild(preview.root);
            // Keep the shell's existing framing, looking across the roost toward the town.
            camera.setLocalPosition(0, 2.2, 6);
            camera.lookAt(0, 0.6, 0);
            root.enabled = true;
            sky.setTime('midday');
            sky.show();
        },
        leave(to: string) {
            if (to === 'mill-morning' || to === 'bea-weights') return;
            root.enabled = false;
            preview?.root.destroy();
            preview = undefined;
            sky.hide();
        },
        async takeTown() {
            const haven = await town();
            haven.root.reparent(app.root);
            preview = undefined;
            root.enabled = false;
            return haven;
        },
    };
}
