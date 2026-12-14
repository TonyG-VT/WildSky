// The small map: a round window in the screen's top-right corner, under the menu button, with the island from
// above, the child's arrow in the middle and a gold star on the next place. From the plan the user approved on
// 10 Dec 2026: "People tell the child where to go, Tassel flies ahead, and a small map marks the next place."
//
// How it turns: the way the camera looks is always up on the map, so pushing the stick forward walks up the
// map, and a star ahead on the map is ahead in the world (turn: 'north' keeps north up instead). The child stays
// in the middle; the island turns and slides under them. A place past the window's edge keeps its star just
// inside the gold point, and the star grows to full size as the place comes onto the map. No words: it works
// without reading.
//
// The scene calls frame() once a game tick, after it has moved the child and the camera; setNextPlace() when
// the next place changes; setHidden() around a task's close view. Nothing here reads the page's layout during a
// frame, starts a timer or reads the real time: the turn eases on game time (pose.ms). A frame writes at most
// four transforms, and only those that changed.
//
// World frame (art/3d/greybox/layout.json): metres, +x east, +z south, so north is -z. `facing` and `view` are
// degrees from Math.atan2(dx, dz) of a forward direction (0 = +z, 90 = +x): the yaw the morning scene gives the
// child (src/game/morning/scene.ts) and the yaw of the camera's forward.
import './small-map.css';
import haven from '../../art/ui/small-map/haven-map.json';
import havenUrl from '../../art/ui/small-map/haven-map.webp?url';
import type { NextPlace } from '../core/next-place.ts';
import { arrowHeading, placeSpot, stepMapTurn, viewTarget } from '../core/small-map-math.ts';

export type { NextPlace };

/** An island picture: north up, east right, and where its edges sit in the world. */
export interface MapPicture {
    readonly url: string;
    /** Its size in pixels. */
    readonly width: number;
    readonly height: number;
    /** World x of its left and right edges, world z of its top and bottom edges (metres). */
    readonly west: number;
    readonly east: number;
    readonly north: number;
    readonly south: number;
}

/** The picture tools/small-map/render-island.mjs makes from the game's own island. */
export const havenPicture: MapPicture = {
    url: havenUrl, width: haven.width, height: haven.height,
    west: haven.west, east: haven.east, north: haven.north, south: haven.south
};

export interface SmallMapOptions {
    /** The island picture (default: havenPicture). */
    readonly picture?: MapPicture;
    /** Where the map goes in the page (default: document.body). It is fixed to the screen's corner. */
    readonly parent?: HTMLElement;
    /** 'view' (default): the camera's way is up. 'north': north is up. */
    readonly turn?: 'view' | 'north';
    /** Metres from the child to the window's edge (default 48). */
    readonly reach?: number;
    /** How quickly the map follows the camera's turns: game ms for a smooth follow with no overshoot
     *  (default 100); 0 turns with the camera exactly. */
    readonly turnEaseMs?: number;
}

/** What the scene tells the map each tick. */
export interface SmallMapPose {
    /** The child's spot in world metres. */
    readonly x: number;
    readonly z: number;
    /** The way the child faces: degrees, Math.atan2(dx, dz) of its forward direction. */
    readonly facing: number;
    /** The way the camera looks: degrees, Math.atan2(forward.x, forward.z) of the camera's forward. */
    readonly view: number;
    /** Game milliseconds since the last tick (the clock's tick dt). */
    readonly ms: number;
    /** After a camera cut or a jump to a new spot: the map takes its new turn at once instead of easing. */
    readonly cut?: boolean;
}

/** What the map shows, for checks: element pixels from the map's top-left corner, degrees clockwise. */
export interface SmallMapState {
    readonly shown: boolean;
    readonly size: number;
    readonly reach: number;
    /** CSS pixels a metre. */
    readonly scale: number;
    readonly mode: 'view' | 'north';
    /** How far the picture is turned. */
    readonly turn: number;
    /** How far the child's arrow is turned from pointing up. */
    readonly arrow: number;
    readonly child: readonly [number, number];
    readonly place: null | {
        readonly id: string;
        readonly label: string;
        /** The star's middle. */
        readonly spot: readonly [number, number];
        /** True when the place lies past the window's edge and the star waits on the edge, toward it. */
        readonly pinned: boolean;
        /** The way to the place from the child, on the screen: degrees clockwise from up. */
        readonly bearing: number;
    };
}

export interface SmallMap {
    readonly element: HTMLElement;
    frame(pose: SmallMapPose): void;
    setNextPlace(place: NextPlace | null): void;
    setHidden(hidden: boolean): void;
    read(): SmallMapState;
    destroy(): void;
}

const DEG = Math.PI / 180;

/** The child: a cream arrowhead with a dark rim and a soft dark halo, pointing up, its turning point the child. */
const ARROW_SHAPE = (() => {
    const d = 'M0 -10.2 L7.8 8.6 L0 4.4 L-7.8 8.6 Z';
    return `<path d="${d}" fill="none" stroke="rgba(20,14,8,0.42)" stroke-width="3.6" stroke-linejoin="round"/>`
        + `<path d="${d}" fill="#FFF7E8" stroke="#2A2019" stroke-width="1.5" stroke-linejoin="round"/>`;
})();

/** The next place: a round gold star with a dark rim and a soft dark halo, its middle the place. */
const STAR_SHAPE = (() => {
    const points: string[] = [];
    for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? 10 : 4.7;
        const a = (-90 + i * 36) * DEG;
        points.push(`${(Math.cos(a) * r).toFixed(3)},${(Math.sin(a) * r).toFixed(3)}`);
    }
    const p = points.join(' ');
    return `<polygon points="${p}" fill="none" stroke="rgba(20,14,8,0.4)" stroke-width="3.2" stroke-linejoin="round"/>`
        + `<polygon points="${p}" fill="#F5C451" stroke="#5A3A12" stroke-width="1.4" stroke-linejoin="round"/>`;
})();

/** On the rim, toward a place past the edge: a gold point at the top of a 100-unit box, turned to the place. */
const TOWARD_SHAPE = '<path d="M50 -4.6 L56 2.6 L44 2.6 Z" fill="#F5C451" stroke="#5A3A12" stroke-width="1.1" stroke-linejoin="round"/>';

/** A number for a style: three decimals at most, never an exponent. */
const n = (v: number): string => String(Math.round(v * 1000) / 1000);

function svg(className: string, viewBox: string, shape: string): SVGSVGElement {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('class', className);
    s.setAttribute('viewBox', viewBox);
    s.setAttribute('aria-hidden', 'true');
    s.setAttribute('focusable', 'false');
    s.innerHTML = shape;
    return s;
}

export function createSmallMap(options: SmallMapOptions = {}): SmallMap {
    const picture = options.picture ?? havenPicture;
    const mode = options.turn ?? 'view';
    const reach = options.reach !== undefined && options.reach > 0 ? options.reach : 48;
    const easeMs = Math.max(0, options.turnEaseMs ?? 100);

    const root = document.createElement('div');
    root.className = 'aw-small-map';
    root.dataset.shown = 'true';
    root.setAttribute('role', 'img');
    root.setAttribute('aria-label', 'Map');
    const win = document.createElement('div');
    win.className = 'aw-small-map-window';
    const img = document.createElement('img');
    img.className = 'aw-small-map-picture';
    img.alt = '';
    img.decoding = 'async';
    img.draggable = false;
    img.src = picture.url;
    win.append(img);
    const rim = document.createElement('div');
    rim.className = 'aw-small-map-rim';
    const toward = svg('aw-small-map-toward', '0 0 100 100', TOWARD_SHAPE);
    const star = svg('aw-small-map-place', '-12 -12 24 24', STAR_SHAPE);
    const arrow = svg('aw-small-map-child', '-12 -12 24 24', ARROW_SHAPE);
    toward.setAttribute('hidden', '');
    star.setAttribute('hidden', '');
    root.append(win, rim, toward, star, arrow);
    (options.parent ?? document.body).append(root);

    let size = 0;
    let scale = 0;
    let shown = true;
    let started = false;
    let turn = 0;
    let arrowTurn = 0;
    let heldView = 0;
    const child = { x: 0, z: 0, facing: 0 };
    let place: NextPlace | null = null;
    const spot: [number, number] = [0, 0];
    let pinned = false;
    let bearing = 0;
    let starScale = 1;
    // what is on the page now, so a frame writes only what changed
    const on = { img: '', arrow: '', star: '', toward: '', starShown: false, towardShown: false };

    const sizeTo = (w: number): void => {
        if (!(w > 0) || Math.abs(w - size) < 0.01) return;
        size = w;
        scale = size / 2 / reach;
        img.style.width = `${n((picture.east - picture.west) * scale)}px`;
        img.style.height = `${n((picture.south - picture.north) * scale)}px`;
        locate();
        draw();
    };

    /** Where the star goes, from the child, the turn and the place (element pixels). No page work. */
    const locate = (): void => {
        if (!place || size <= 0) return;
        const found = placeSpot(size, scale, turn, child.x, child.z, place.pos[0], place.pos[2]);
        if (!found) return;
        spot[0] = found.x;
        spot[1] = found.y;
        pinned = found.pinned;
        bearing = found.bearing;
        starScale = found.scale;
    };
    const speak = (): void => {
        const label = place ? `Map: go to ${place.label}` : 'Map';
        if (root.getAttribute('aria-label') !== label) root.setAttribute('aria-label', label);
    };

    function draw(): void {
        if (!shown || size <= 0 || !started) return;
        const c = size / 2;
        const cos = Math.cos(turn * DEG), sin = Math.sin(turn * DEG);
        const u = (child.x - picture.west) * scale, v = (child.z - picture.north) * scale;
        const pic = `translate(${n(c - (u * cos - v * sin))}px, ${n(c - (u * sin + v * cos))}px) rotate(${n(turn)}deg)`;
        if (pic !== on.img) img.style.transform = on.img = pic;
        const a = `rotate(${n(arrowTurn)}deg)`;
        if (a !== on.arrow) arrow.style.transform = on.arrow = a;
        const starShown = place !== null;
        if (starShown !== on.starShown) {
            star.toggleAttribute('hidden', !starShown);
            on.starShown = starShown;
        }
        if (starShown) {
            const s = `translate(${n(spot[0])}px, ${n(spot[1])}px) translate(-50%, -50%) scale(${n(starScale)})`;
            if (s !== on.star) star.style.transform = on.star = s;
        }
        const towardShown = starShown && pinned;
        if (towardShown !== on.towardShown) {
            toward.toggleAttribute('hidden', !towardShown);
            on.towardShown = towardShown;
        }
        if (towardShown) {
            const t = `rotate(${n(bearing)}deg)`;
            if (t !== on.toward) toward.style.transform = on.toward = t;
        }
    }

    sizeTo(root.getBoundingClientRect().width);
    const watcher = typeof ResizeObserver === 'function'
        ? new ResizeObserver((entries) => { for (const e of entries) sizeTo(e.contentRect.width); })
        : null;
    watcher?.observe(root);

    return {
        element: root,
        frame(pose) {
            const ms = Number.isFinite(pose.ms) ? Math.max(0, pose.ms) : 0;
            // a sample that is not a number keeps the last finite one, so it cannot poison the turn
            if (Number.isFinite(pose.view)) heldView = pose.view;
            if (Number.isFinite(pose.x)) child.x = pose.x;
            if (Number.isFinite(pose.z)) child.z = pose.z;
            if (Number.isFinite(pose.facing)) child.facing = pose.facing;
            const target = viewTarget(mode, heldView);
            turn = stepMapTurn(turn, target, ms, easeMs, pose.cut === true, started);
            started = true;
            // an arrow pointing up, turned clockwise, shows the facing on the turned picture
            arrowTurn = arrowHeading(child.facing, turn);
            locate();
            // the sums keep going while the map is hidden, so it comes back already turned; the page does not
            if (shown) draw();
        },
        setNextPlace(next) {
            // the same place again changes nothing, so a scene may call this every tick
            if (!next ? place === null : place !== null && next.id === place.id && next.label === place.label &&
                next.radius === place.radius && next.pos[0] === place.pos[0] && next.pos[1] === place.pos[1] &&
                next.pos[2] === place.pos[2]) return;
            place = next ? { id: next.id, label: next.label, pos: [next.pos[0], next.pos[1], next.pos[2]], radius: next.radius } : null;
            if (place) root.dataset.place = place.id;
            else delete root.dataset.place;
            speak();
            locate();
            if (shown) draw();
        },
        setHidden(hidden) {
            if (shown === !hidden) return;
            shown = !hidden;
            root.dataset.shown = shown ? 'true' : 'false';
            if (shown) {
                locate();
                draw();
            }
        },
        read() {
            return {
                shown, size, reach, scale, mode, turn, arrow: arrowTurn,
                child: [child.x, child.z] as const,
                place: place ? { id: place.id, label: place.label, spot: [spot[0], spot[1]] as const, pinned, bearing } : null
            };
        },
        destroy() {
            watcher?.disconnect();
            root.remove();
        }
    };
}
