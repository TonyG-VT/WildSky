// Plants the town's grass for grass-aside.ts, away from the page's own work.
import { plantAll, type Ask } from './grass-planting.ts';

addEventListener('message', ({ data: ask }: MessageEvent<Ask>) => {
    const planted = plantAll(ask);
    const blades = planted.flatMap(({ tiles }) => tiles.flatMap(({ groups }) => groups.map(({ data }) => data.buffer as ArrayBuffer)));
    postMessage(planted, { transfer: blades });
});
