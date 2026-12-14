// Planting the town's grass takes the page half a second, so a worker does it. When the worker can't, the page does.
import type { PlantResult } from '../../world/grass/plant.ts';
import { plantAll, type Ask } from './grass-planting.ts';

export async function plantAside(ask: Ask): Promise<PlantResult[]> {
    const worker = new Worker(new URL('./grass-worker.ts', import.meta.url), { type: 'module' });
    try {
        return await new Promise<PlantResult[]>((done, failed) => {
            worker.onmessage = ({ data }: MessageEvent<PlantResult[]>) => done(data);
            worker.onerror = failed;
            worker.postMessage(ask);
        });
    } catch {
        return plantAll(ask);
    } finally {
        worker.terminate();
    }
}
