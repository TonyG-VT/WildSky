// Planting the town's grass takes the page half a second, so a worker does it. When the worker can't, the page does.
import { plantAll, type Ask } from './grass-planting.ts';

export async function plantAside(ask: Ask): Promise<ReturnType<typeof plantAll>> {
    let worker: Worker;
    try {
        worker = new Worker(new URL('./grass-worker.ts', import.meta.url), { type: 'module' });
    } catch {
        return plantAll(ask);
    }
    try {
        return await new Promise<ReturnType<typeof plantAll>>((done, failed) => {
            worker.onmessage = ({ data }: MessageEvent<ReturnType<typeof plantAll>>) => done(data);
            worker.onerror = failed;
            worker.postMessage(ask);
        });
    } catch {
        return plantAll(ask);
    } finally {
        worker.terminate();
    }
}
