// Neutral cyclorama and broad panels for model comparisons. The same radiance field lights
// the diffuse paint and appears in the roughness-filtered reflections of brass and steel.
import * as pc from 'playcanvas';

export function studioAtlas(device) {
    const width = 256, height = 128;
    const pixels = new Uint8Array(width * height * 4);
    const panels = [
        { x: -0.63, y: 0.64, z: 0.44, spread: 7, strength: 3.3 },
        { x: 0.85, y: 0.23, z: 0.47, spread: 15, strength: 1.7 },
        { x: 0.14, y: 0.61, z: -0.78, spread: 11, strength: 2.4 }
    ];
    for (let row = 0; row < height; row++) {
        const latitude = Math.PI * (0.5 - (row + 0.5) / height);
        const y = Math.sin(latitude), ring = Math.cos(latitude);
        for (let col = 0; col < width; col++) {
            const lon = Math.PI * (2 * (col + 0.5) / width - 1);
            const x = ring * Math.sin(lon), z = ring * Math.cos(lon);
            let value = 0.31 + 0.45 * Math.max(y, 0) + 0.17 * Math.max(-y, 0);
            for (const p of panels) {
                const facing = x * p.x + y * p.y + z * p.z;
                value += p.strength * Math.max(0, facing) ** p.spread;
            }
            // RGBE stores linear scene values, including values above paper white.
            const exponent = Math.floor(Math.log2(value)) + 1;
            const channel = Math.min(255, Math.round(255 * value / 2 ** exponent));
            const i = (row * width + col) * 4;
            pixels.set([channel, channel, channel, exponent + 128], i);
        }
    }
    const panorama = new pc.Texture(device, {
        name: 'gearling-review-studio', width, height, format: pc.PIXELFORMAT_RGBA8,
        projection: pc.TEXTUREPROJECTION_EQUIRECT, type: pc.TEXTURETYPE_RGBE,
        mipmaps: false, levels: [pixels]
    });
    const lighting = pc.EnvLighting.generateLightingSource(panorama);
    const atlas = pc.EnvLighting.generateAtlas(lighting);
    panorama.destroy();
    lighting.destroy();
    return atlas;
}
