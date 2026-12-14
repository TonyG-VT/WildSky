import { BLEND_NORMAL, CULLFACE_NONE, Entity, StandardMaterial, Texture } from 'playcanvas';
import type { Shell } from '../../game/shell.ts';
import type { Sky } from '../../world/sky/sky.ts';
import { smooth, smoother } from '../../core/sky/vec.ts';
import type { Ride } from './story.ts';

// Soft, overlapping puffs in the air beside the ship. Use one texture for the
// passing banks, the ripple ahead of the gust and the clouds under the isles.
function mist(shell: Shell) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    for (let i = 0; i < 56; i++) {
        const u = Math.sin(i * 17.63), v = Math.cos(i * 47.6);
        const x = 256 + 159 * u;
        const y = 134 + 26 * v + 26 * u * u;
        const r = (48 + 31 * (1 - u * u)) * (1 + 0.15 * Math.sin(i * 8));
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        const shade = Math.min(1, Math.max(0, (y - 105) / 76));
        const colour = [255 - shade * 67, 241 - shade * 44, 225 - shade * 8].map(Math.round).join(',');
        g.addColorStop(0, 'rgba(' + colour + ',0.62)');
        g.addColorStop(0.53, 'rgba(' + colour + ',0.38)');
        g.addColorStop(1, 'rgba(' + colour + ',0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    const texture = new Texture(shell.stage.device, { name: 'ferry.mist', width: 512, height: 256, mipmaps: true });
    texture.setSource(canvas);
    return texture;
}

export function cloudBreak(shell: Shell, sky: Sky, ship: Entity) {
    const texture = mist(shell);
    const root = new Entity('Ferry cloud bank');
    shell.stage.app.root.addChild(root);
    const materials: StandardMaterial[] = [];
    function puff(w: number, h: number) {
        const material = new StandardMaterial();
        material.useLighting = false;
        material.emissive.set(1, 1, 1);
        material.emissiveMap = texture;
        material.opacityMap = texture;
        material.opacityMapChannel = 'a';
        material.depthWrite = false;
        material.cull = CULLFACE_NONE;
        material.blendType = BLEND_NORMAL;
        material.update();
        materials.push(material);
        const node = new Entity('Mist');
        root.addChild(node);
        node.addComponent('render', { type: 'plane', material, castShadows: false });
        node.setLocalScale(w, 1, h);
        node.setLocalEulerAngles(90, 90, 0);
        return (x: number, y: number, z: number, opacity: number) => {
            node.enabled = opacity > 0.002;
            node.setLocalPosition(x, y, z);
            material.opacity = opacity;
        };
    }
    const bank = Array.from({ length: 9 }, (_, i) => puff(63 + (i % 3) * 24, 24 + (i % 2) * 15));
    const wave = Array.from({ length: 4 }, () => puff(60, 8));
    const curtain = [puff(260, 150), puff(260, 150)];
    // Re-frame the four built islands for this one view. The shared sky's
    // layout and thread materials stay intact, including on a quit mid-count.
    const far = sky.root.findByName('aw-sky-far-islands') as Entity;
    const wasEnabled = far.enabled;
    sky.setIslandSurface('own');
    const isles = [1, 2, 3, 4].map(i => {
        const node = (far.findByName('far.' + i) as Entity).clone();
        root.addChild(node);
        return { node, mist: puff(84, 29) };
    });
    const fourthCloud = puff(132, 86);
    function update(ride: Ride) {
        const { time, gust, ripple, reveal, fourth, haven } = ride;
        const count = reveal >= 0 && haven < 0;
        const haze = 1 - smooth(gust / 2);
        root.setPosition(ship.getPosition());
        root.setRotation(ship.getRotation());
        far.enabled = !count && wasEnabled;
        bank.forEach((draw, i) => {
            const s = (time / 22 + i * 0.371) % 1;
            // Fade out in front of the figurehead. A flat wisp crossing
            // the deck leaves a hard seam through the rail and the player.
            draw(114 - 102 * s, -7 + Math.sin(i * 5) * 6, (i % 2 ? 1 : -1) * (28 + Math.cos(i) * 12),
                (0.15 + haze * 0.68) * Math.sin(Math.PI * s) * (1 - smooth(haven / 2)));
        });
        wave.forEach((draw, i) => {
            const t = smooth((ripple - i * 0.23) / 4);
            draw(106 - 95 * t, -2 + 6 * Math.sin(t * Math.PI), 0, Math.sin(t * Math.PI) * 0.87);
        });
        const apart = smoother(reveal / 1.7);
        const cover = smooth((fourth - 3.8) / 1.8);
        const clear = smooth(haven / 1.7);
        curtain.forEach((draw, i) => draw(57 + 2 * i, 1, (i ? 1 : -1) * (30 + 130 * apart * (1 - cover) + 135 * clear),
            Math.max(haze * 0.48, smooth((reveal + 0.01) / 0.25) * (1 - clear))));
        const aspect = Math.min(1, window.innerWidth / window.innerHeight * 9 / 16);
        isles.forEach(({ node, mist }, i) => {
            const enter = i === 3 ? smoother((fourth + 0.05) / 1.1) : 1;
            const z = (i - 1.5) * 61 * aspect + (1 - enter) * 24;
            // The last model has no buildings. Its entire silhouette hangs
            // below its origin, so lift the rim well clear of its wisp.
            const y = [29, 21, 32, 48][i] + Math.sin(i + time * 0.36);
            node.enabled = count && enter > 0;
            node.setLocalPosition(183 + (i === 1 ? 8 : 0), y, z);
            const size = aspect * (i === 2 ? 0.85 : 1);
            node.setLocalScale(size, size, size);
            mist(170, y - [25, 26, 39, 46][i] * size, z, count ? 0.40 * enter : 0);
        });
        const part = smoother(fourth / 1.3);
        fourthCloud(131, 20, 82 * aspect + 92 * part, count ? 1 - part : 0);
    }
    return {
        update,
        destroy() {
            far.enabled = wasEnabled;
            sky.setIslandSurface('grey');
            root.destroy();
            for (const m of materials) m.destroy();
            texture.destroy();
        },
    };
}
