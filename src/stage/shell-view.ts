// A preview only. The morning that opens takes this same town, so the roost stays in view
// while the characters load. No lesson, input, movement or checkpoint runs in the chooser.
import { Entity } from 'playcanvas';
import type { Haven } from '../game/morning/haven.ts';
import type { Shell } from '../game/shell.ts';
import type { Sky } from '../world/sky/sky.ts';
import { firstLook, holdPicture } from './first-look.ts';
import { pipelinesAside } from './pipelines.ts';

export function makeShellView(shell: Shell, sky: Sky) {
    const { app, camera } = shell.stage;
    const root = new Entity('aw-shell-view');
    root.enabled = false;
    app.root.addChild(root);
    let preview: Haven | undefined;

    /** The town, not in the scene yet, and what lets go of the picture that was there before it. */
    async function town() {
        if (preview) return { haven: preview, letGo: async () => {} };
        const { loadHaven, joinedUnder } = await import('../game/morning/haven.ts');
        const haven = await loadHaven(shell, sky);
        const letGo = await holdPicture(shell.stage);
        // Should the look fail, the town still opens; its first frame then builds everything at once.
        await pipelinesAside(shell.stage, async () => {
            // The daylight first: every surface's shader is made for it.
            sky.setTime('midday');
            sky.show();
            sky.addWorldMaterials(haven.root);
            await firstLook(shell.stage, [haven.root, haven.grass], joinedUnder(haven.root));
        }, { smooth: true }).catch((e) => shell.onError('First look: ' + String(e)));
        return { haven, letGo };
    }
    return {
        async enter() {
            const { haven, letGo } = await town();
            try {
                preview = haven;
                if (!preview.root.parent) root.addChild(preview.root);
                preview.grass.enabled = true;
                // Keep the shell's existing framing, looking across the roost toward the town.
                camera.setLocalPosition(0, 2.2, 6);
                camera.lookAt(0, 0.6, 0);
                root.enabled = true;
                sky.setTime('midday');
                sky.show();
            } finally {
                await letGo();
            }
        },
        leave(to: string) {
            if (to === 'mill-morning' || to === 'bea-weights') return;
            root.enabled = false;
            preview?.root.destroy();
            preview = undefined;
            sky.hide();
        },
        async takeTown() {
            const { haven, letGo } = await town();
            try {
                haven.root.reparent(app.root);
                haven.grass.enabled = true;
                preview = undefined;
                root.enabled = false;
                return haven;
            } finally {
                void letGo();
            }
        },
    };
}
