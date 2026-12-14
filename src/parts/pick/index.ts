import type { Shell } from '../../game/shell.ts';
import type { Part } from '../part.ts';

// 0.01–06 belong to the title, before a run exists. The other four looks and
// their greetings are held back, so there is no second choice on the deck.
let shell: Shell;
export const part: Part = {
    id: 'pick',
    ownsNextPlace: true,
    setUp(host) {
        shell = host;
    },
    async start(run) {
        // Keep the title behind this checkpoint. If storage fails, the player
        // can still use Keep playing. A reload of this part is idempotent.
        if (shell.save.current().look !== 'look-1') {
            await shell.save.write(save => ({ ...save, look: 'look-1' }));
        }
        // finished() is queued behind start(). Waiting on it here would deadlock.
        void run.finished();
    },
    async stop() {}
};
