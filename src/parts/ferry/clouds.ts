import { BLEND_NORMAL, CULLFACE_NONE, Entity, StandardMaterial, Texture, Vec3 } from 'playcanvas';
import type { Shell } from '../../game/shell.ts';
import type { Sky } from '../../world/sky/sky.ts';
import { smooth, smoother } from '../../core/sky/vec.ts';
import type { Ride } from './story.ts';

// Soft, overlapping puffs in the air beside the ship. Use one texture for the
// passing banks, the ripple ahead of the gust and the clouds under the isles.
function mist(shell: Shell, sky: Sky) {
    const { cloudDeep, cloudShade, cloudLit, cloudRim, horizonSun } = sky.looks().dawn;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    // Seen from the deck, the top left of this texture is up and to
    // starboard. Bias the shaded core away from the low morning sun.
    for (let i = 0; i < 28; i++) {
        const u = Math.sin(i * 17.63), v = Math.cos(i * 47.6);
        const x = 256 + 164 * u;
        const y = 130 + 23 * v + 17 * u * u;
        const r = (49 + 32 * (1 - u * u)) * (1 + 0.17 * Math.sin(i * 8));
        const g = ctx.createRadialGradient(x + r * 0.22, y + r * 0.44, 0, x, y, r);
        g.addColorStop(0, cloudDeep);
        g.addColorStop(0.42, cloudDeep + 'ed');
        g.addColorStop(0.64, cloudShade + 'cb');
        g.addColorStop(0.78, horizonSun + '83');
        g.addColorStop(0.88, cloudLit + '52');
        g.addColorStop(1, cloudRim + '00');
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    const texture = new Texture(shell.stage.device, { name: 'ferry.mist', width: 512, height: 256, mipmaps: true });
    texture.setSource(canvas);
    return texture;
}

export function cloudBreak(shell: Shell, sky: Sky, ship: Entity) {
    const texture = mist(shell, sky);
    const root = new Entity('Ferry cloud bank');
    shell.stage.app.root.addChild(root);
    const materials: StandardMaterial[] = [];
    function puff(w: number, h: number) {
        const material = new StandardMaterial();
        material.useLighting = false;
        material.useSkybox = false;
        material.diffuse.set(0, 0, 0);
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
        return (x: number, y: number, z: number, opacity: number, light = 1) => {
            node.enabled = opacity > 0.002;
            node.setLocalPosition(x, y, z);
            material.opacity = opacity;
            material.emissiveIntensity = light;
        };
    }
    const bank = Array.from({ length: 10 }, (_, i) => puff(50 + (i % 3) * 12, 18 + (i % 4) * 2));
    const wave = Array.from({ length: 4 }, () => puff(60, 8));
    const curtain = [puff(260, 150), puff(260, 150)];
    // Re-frame the four built islands for this one view. The shared sky's
    // layout and thread materials stay intact, including on a quit mid-count.
    const far = sky.root.findByName('aw-sky-far-islands') as Entity;
    // The sky is still hidden during setup. Read the inherited enabled
    // state on the first tick after sky.show(), before hiding the islands.
    let wasEnabled: boolean | undefined;
    sky.setIslandSurface('own');
    const isles = [1, 2, 3, 4].map(i => {
        const node = (far.findByName('far.' + i) as Entity).clone();
        root.addChild(node);
        return { node, mist: puff(84, 29) };
    });
    const fourthCloud = puff(132, 86);
    const sun = new Vec3();
    function update(ride: Ride) {
        const { time, gust, ripple, reveal, fourth, haven } = ride;
        const count = reveal >= 0 && haven < 0;
        const haze = 1 - smooth(gust / 2);
        root.setPosition(ship.getPosition());
        root.setRotation(ship.getRotation());
        wasEnabled ??= far.enabled;
        far.enabled = haven >= 0 && wasEnabled;
        ship.getRotation().clone().invert().transformVector(sun.set(...sky.air().toSun), sun);
        bank.forEach((draw, i) => {
            // Stagger two low banks. Their shoulders frame the sun with
            // space between them, and move outward as the ferry catches up.
            const s = (time / 22 + i * 0.1 + 0.065) % 1;
            const x = 114 - 102 * s;
            const y = -1.1 + 1.35 * Math.sin(i * 5) - 4 * smooth((s - 0.6) / 0.4);
            const z = (i % 2 ? -1 : 1) * (23 + 9 * Math.cos(i) + 12 * s * s);
            const facing = (sun.x * x + sun.z * z) / Math.hypot(x, z);
            // Fade out in front of the figurehead. A flat wisp crossing
            // the deck leaves a hard seam through the rail and the player.
            draw(x, y, z, (0.12 + haze * 0.84) * Math.sin(Math.PI * s) * (1 - smooth(haven / 2)),
                0.82 + 0.26 * smooth(facing));
        });
        wave.forEach((draw, i) => {
            const t = smooth((ripple - i * 0.23) / 4);
            draw(106 - 95 * t, -2 + 6 * Math.sin(t * Math.PI), 0, Math.sin(t * Math.PI) * 0.87);
        });
        const apart = smoother(reveal / 1.7);
        const cover = smooth((fourth - 3.8) / 1.8);
        const clear = smooth(haven / 1.7);
        curtain.forEach((draw, i) => draw(57 + 2 * i, 1, (i ? 1 : -1) * (30 + 130 * apart * (1 - cover) + 135 * clear),
            smooth((reveal + 0.01) / 0.25) * (1 - clear)));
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
            if (wasEnabled !== undefined) far.enabled = wasEnabled;
            sky.setIslandSurface('grey');
            root.destroy();
            for (const m of materials) m.destroy();
            texture.destroy();
        },
    };
}
