import path from 'node:path';
import sharp from 'sharp';

const COLORS = ['#247ba0', '#70c1b3', '#b2db8a', '#f25f5c', '#9b5de5', '#f15bb5', '#00a6a6', '#e76f51', '#6a994e', '#bc6c25'];

export async function plotWalk(run, file, title) {
    const log = run.log;
    const ids = log[0]?.gearlings.map((g) => g.id) ?? [];
    const paths = [{ id: 'child', color: '#222222', width: 5, points: log.map((f) => f.child.pos) }];
    ids.forEach((id, i) => paths.push({ id, color: COLORS[i % COLORS.length], width: 2.2, points: log.map((f) => f.gearlings.find((g) => g.id === id).pos) }));
    paths.push({ id: 'Tassel', color: '#d99a00', width: 3, points: log.map((f) => f.tassel.pos) });
    const all = paths.flatMap((p) => p.points);
    for (const f of log) if (f.nextPlace) all.push(f.nextPlace.pos);
    let minX = Math.min(...all.map((p) => p[0])), maxX = Math.max(...all.map((p) => p[0]));
    let minZ = Math.min(...all.map((p) => p[2])), maxZ = Math.max(...all.map((p) => p[2]));
    minX -= 1; maxX += 1; minZ -= 1; maxZ += 1;
    const width = 1200, height = 900, left = 60, right = 30, top = 80, bottom = 70;
    const scale = Math.min((width - left - right) / Math.max(0.1, maxX - minX), (height - top - bottom) / Math.max(0.1, maxZ - minZ));
    const drawWidth = (maxX - minX) * scale, drawHeight = (maxZ - minZ) * scale;
    const ox = left + (width - left - right - drawWidth) / 2, oy = top + (height - top - bottom - drawHeight) / 2;
    const map = (p) => [ox + (p[0] - minX) * scale, oy + drawHeight - (p[2] - minZ) * scale];
    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);
    const svg = [ `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`, '<rect width="100%" height="100%" fill="#f7f8f5"/>', `<text x="${left}" y="40" font-family="sans-serif" font-size="26" font-weight="700" fill="#182028">${esc(title)}</text>`, `<text x="${left}" y="64" font-family="sans-serif" font-size="14" fill="#52606b">Top-down; +Z upward; fixed 60 Hz; ${log.length} frames</text>` ];
    for (let x = Math.ceil(minX); x <= maxX; x++) {
        const a = map([x, 0, minZ]), b = map([x, 0, maxZ]);
        svg.push(`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#dfe4e6" stroke-width="1"/>`);
    }
    for (let z = Math.ceil(minZ); z <= maxZ; z++) {
        const a = map([minX, 0, z]), b = map([maxX, 0, z]);
        svg.push(`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#dfe4e6" stroke-width="1"/>`);
    }
    const goal = log.find((f) => f.nextPlace)?.nextPlace;
    if (goal) {
        const p = map(goal.pos);
        svg.push(`<circle cx="${p[0]}" cy="${p[1]}" r="${Math.max(8, goal.radius * scale)}" fill="none" stroke="#d99a00" stroke-width="2" stroke-dasharray="6 5"/>`, `<text x="${p[0] + 10}" y="${p[1] - 10}" font-family="sans-serif" font-size="15" fill="#8a6500">${esc(goal.label)}</text>`);
    }
    for (const path of paths) {
        const points = path.points.map(map).map((p) => p.map((v) => v.toFixed(2)).join(',')).join(' ');
        svg.push(`<polyline points="${points}" fill="none" stroke="${path.color}" stroke-width="${path.width}" stroke-linecap="round" stroke-linejoin="round"/>`);
        const start = map(path.points[0]), end = map(path.points.at(-1));
        svg.push(`<circle cx="${start[0]}" cy="${start[1]}" r="4" fill="${path.color}" opacity="0.55"/>`, `<circle cx="${end[0]}" cy="${end[1]}" r="5" fill="${path.color}"/>`);
    }
    let legendX = left;
    for (const p of paths) {
        svg.push(`<line x1="${legendX}" y1="${height - 36}" x2="${legendX + 22}" y2="${height - 36}" stroke="${p.color}" stroke-width="${Math.max(3, p.width)}"/>`, `<text x="${legendX + 28}" y="${height - 31}" font-family="sans-serif" font-size="13" fill="#26323a">${esc(p.id)}</text>`);
        legendX += Math.max(92, p.id.length * 8 + 48);
    }
    svg.push('</svg>');
    await sharp(Buffer.from(svg.join(''))).png().toFile(file);
    return { file: path.basename(file), paths: paths.length, frames: log.length };
}
