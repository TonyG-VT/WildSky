// Every file Copy A's roost draws or plays, and loading them. The models are the browser copies in art/3d/game/
// (tools/game/copy-a-models.mjs: the library's own files, `library use`d into art/3d/lib/ and recorded in
// library.lock.json, with textures over 2048 px scaled to 2048), the grey box (art/3d/greybox/), and the sounds in
// audio/game/. Vite gives each file its own address in the build (`new URL(..., import.meta.url)`), so nothing is
// fetched from any other site.
import { Asset, type AppBase, type ContainerResource } from 'playcanvas';

export const MODEL_URLS = {
    haven: new URL('../../../art/3d/greybox/haven-greybox.glb', import.meta.url).href,
    skywright: new URL('../../../art/3d/game/skywright.glb', import.meta.url).href,
    rafi: new URL('../../../art/3d/game/rafi.glb', import.meta.url).href,
    chalkStick: new URL('../../../art/3d/game/chalk-stick.glb', import.meta.url).href,
    tassel: new URL('../../../art/3d/game/tassel.glb', import.meta.url).href,
    roostFrame: new URL('../../../art/3d/game/roost-frame.glb', import.meta.url).href,
    perch: new URL('../../../art/3d/game/perch.glb', import.meta.url).href,
    chalkBoard: new URL('../../../art/3d/game/chalk-board.glb', import.meta.url).href,
    bakery: new URL('../../../art/3d/game/bakery.glb', import.meta.url).href,
    trellis: new URL('../../../art/3d/game/trellis.glb', import.meta.url).href,
    barrel: new URL('../../../art/3d/game/barrel.glb', import.meta.url).href,
    dock: new URL('../../../art/3d/game/dock.glb', import.meta.url).href,
    cubby: new URL('../../../art/3d/game/cubby.glb', import.meta.url).href,
    yawn: new URL('../../../art/3d/game/yawn.glb', import.meta.url).href,
    champ: new URL('../../../art/3d/game/champ.glb', import.meta.url).href,
    boing: new URL('../../../art/3d/game/boing.glb', import.meta.url).href,
    dandy: new URL('../../../art/3d/game/dandy.glb', import.meta.url).href,
    nugget: new URL('../../../art/3d/game/nugget.glb', import.meta.url).href,
    zoom: new URL('../../../art/3d/game/zoom.glb', import.meta.url).href,
    wag: new URL('../../../art/3d/game/wag.glb', import.meta.url).href,
    hike: new URL('../../../art/3d/game/hike.glb', import.meta.url).href,
    tock: new URL('../../../art/3d/game/tock.glb', import.meta.url).href
} as const;
export type ModelId = keyof typeof MODEL_URLS;

/** The ten Gearlings, by the lesson's ids, as the M1 roost assembly placed them (art/3d/m1/assembly.json). Their
 *  names wait for the user's yes in the cast picture; the files keep their working names. */
export const GEARLING_MODELS: Readonly<Record<string, ModelId>> = {
    'gearling.01': 'cubby',
    'gearling.02': 'yawn',
    'gearling.03': 'champ',
    'gearling.04': 'boing',
    'gearling.05': 'dandy',
    'gearling.06': 'nugget',
    'gearling.07': 'zoom',
    'gearling.08': 'wag',
    'gearling.09': 'hike',
    'gearling.10': 'tock'
};

const chime = (n: number): string => new URL(`../../../audio/game/chimes/chime-${String(n).padStart(2, '0')}.wav`, import.meta.url).href;

/** The roost's sounds (the counting chimes, the bell of ten, the wind, each Gearling's own chirp, and the roost
 *  sounds lane's chalk, landings, footsteps and help offer: audio/game/roost/cues.json says when each plays). */
export const SOUND_URLS = {
    chimes: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(chime),
    bellTen: new URL('../../../audio/game/chimes/bell-ten.wav', import.meta.url).href,
    windMeadow: new URL('../../../audio/game/ambience/wind-meadow.wav', import.meta.url).href,
    windGusts: new URL('../../../audio/game/ambience/wind-gusts.wav', import.meta.url).href,
    windEdge: new URL('../../../audio/game/ambience/wind-edge.wav', import.meta.url).href,
    chirp: {
        cubby: new URL('../../../audio/game/gearlings/cubby-chirp.wav', import.meta.url).href,
        yawn: new URL('../../../audio/game/gearlings/yawn-chirp.wav', import.meta.url).href,
        champ: new URL('../../../audio/game/gearlings/champ-chirp.wav', import.meta.url).href,
        boing: new URL('../../../audio/game/gearlings/boing-chirp.wav', import.meta.url).href,
        dandy: new URL('../../../audio/game/gearlings/dandy-chirp.wav', import.meta.url).href,
        nugget: new URL('../../../audio/game/gearlings/nugget-chirp.wav', import.meta.url).href,
        zoom: new URL('../../../audio/game/gearlings/zoom-chirp.wav', import.meta.url).href,
        wag: new URL('../../../audio/game/gearlings/wag-chirp.wav', import.meta.url).href,
        hike: new URL('../../../audio/game/gearlings/hike-chirp.wav', import.meta.url).href,
        tock: new URL('../../../audio/game/gearlings/tock-chirp.wav', import.meta.url).href
    } as Readonly<Record<string, string>>,
    yawnSnore: new URL('../../../audio/game/gearlings/yawn-snore.wav', import.meta.url).href,
    nuggetBoom: new URL('../../../audio/game/gearlings/nugget-boom.wav', import.meta.url).href,
    land: [1, 2, 3].map((n) => new URL(`../../../audio/game/roost/perch/land-0${n}.wav`, import.meta.url).href),
    chalkMark: [1, 2, 3, 4].map((n) => new URL(`../../../audio/game/roost/chalk/mark-0${n}.wav`, import.meta.url).href),
    chalkCross: new URL('../../../audio/game/roost/chalk/cross-01.wav', import.meta.url).href,
    chalkCanvas: new URL('../../../audio/game/roost/chalk/canvas-01.wav', import.meta.url).href,
    helpOffer: new URL('../../../audio/game/roost/help/offer.wav', import.meta.url).href,
    steps: [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => new URL(`../../../audio/game/roost/gearling/step-0${n}.wav`, import.meta.url).href),
    rocks: [1, 2, 3, 4, 5].map((n) => new URL(`../../../audio/game/roost/gearling/rock-0${n}.wav`, import.meta.url).href),
    springs: [1, 2, 3, 4, 5, 6].map((n) => new URL(`../../../audio/game/roost/gearling/spring-0${n}.wav`, import.meta.url).href),
    shuffle: new URL('../../../audio/game/roost/gearling/shuffle-loop.wav', import.meta.url).href
} as const;

/** Loads one GLB as a PlayCanvas container. */
export function loadContainer(app: AppBase, url: string, name: string): Promise<ContainerResource> {
    return new Promise((resolve, reject) => {
        const asset = new Asset(name, 'container', { url });
        app.assets.add(asset);
        asset.once('load', () => resolve(asset.resource as ContainerResource));
        asset.once('error', (err: unknown) => reject(new Error(`${name} didn't load: ${String(err)}`)));
        app.assets.load(asset);
    });
}

export type Containers = Record<ModelId, ContainerResource>;

/** Loads every model, all at once. */
export async function loadModels(app: AppBase): Promise<Containers> {
    const ids = Object.keys(MODEL_URLS) as ModelId[];
    const loaded = await Promise.all(ids.map((id) => loadContainer(app, MODEL_URLS[id], `aw-${id}`)));
    const out = {} as Containers;
    ids.forEach((id, i) => { out[id] = loaded[i]!; });
    return out;
}

/** The barrel's file as bytes, for its collision (the movement proof's Barrel reads its .collision nodes). */
export async function barrelBytes(): Promise<ArrayBuffer> {
    const res = await fetch(MODEL_URLS.barrel);
    if (!res.ok) throw new Error(`the barrel's file didn't load (${res.status})`);
    return res.arrayBuffer();
}
