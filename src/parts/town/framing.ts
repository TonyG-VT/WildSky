// Pure, engine-free two-shot camera framing solver and screen-space bounds projector for Part 3 (town).
// Ensures every look glance keeps the boy's whole body inside the frame and clear of the caption box,
// frames the speaker's head and shoulders cleanly (from low behind the boy when the speaker is up high),
// and produces deterministic, measurable projected bounds on both WebGPU high and WebGL2 low.
// Zero DOM, zero PlayCanvas imports.
import { TOWN_SPOTS, flatDistance, type Point3 } from './state.ts';

const DEG = Math.PI / 180;

export const BOY_HEIGHT = 1.46;
export const BOY_RADIUS = 0.24;
export const MARA_HEIGHT = 1.74;
export const MARA_HEAD_SHOULDER_BASE = 1.05;
export const MARA_RADIUS = 0.28;
export const ORIN_HEIGHT = 1.74;
export const ORIN_HEAD_SHOULDER_BASE = 1.05;
export const ORIN_RADIUS = 0.28;
export const BEA_HEIGHT = 1.74;
export const BEA_HEAD_SHOULDER_BASE = 1.05;
export const RAFI_HEIGHT = 1.50;
export const RAFI_HEAD_SHOULDER_BASE = 0.92;

/** Conservative normalized top of a two-line caption box (real DOM at 1080p is ~0.825, at 720p ~0.795). */
export const DEFAULT_CAPTION_TOP_NORM = 0.785;

export interface CameraPose {
    readonly eye: Point3;
    readonly look: Point3;
    readonly fov: number;
}

export interface ScreenPoint {
    readonly x: number;
    readonly y: number;
    readonly depth: number;
}

export interface ProjectedBounds {
    readonly minX: number;
    readonly maxX: number;
    readonly minY: number;
    readonly maxY: number;
    readonly heightPx: number;
    readonly widthPx: number;
}

export interface GlanceFramingMeasurement {
    readonly viewport: { readonly width: number; readonly height: number };
    readonly captionTopNorm: number;
    readonly captionTopPx: number;
    readonly camera: CameraPose;
    readonly boy: ProjectedBounds & {
        readonly inFrame: boolean;
        readonly clearOfCaption: boolean;
    };
    readonly speaker: {
        readonly full: ProjectedBounds;
        readonly headShoulders: ProjectedBounds;
        readonly headShouldersInFrame: boolean;
        readonly heightPx: number;
        readonly headShouldersHeightPx: number;
    };
}

export interface SolveTownGlanceInput {
    readonly id: 'mara-scaffold' | 'orin-clock-mill';
    readonly childPos: Point3;
    readonly speakerPos: Point3;
    readonly floorAt: (x: number, z: number) => number;
    readonly aspect: number;
}

function clamp(v: number, lo: number, hi: number): number {
    return Math.max(lo, Math.min(hi, v));
}

function wrapRad(a: number): number {
    let r = a;
    while (r > Math.PI) r -= 2 * Math.PI;
    while (r < -Math.PI) r += 2 * Math.PI;
    return r;
}

/** Projects a 3D world point into normalized screen coordinates (x: 0..1 left-to-right, y: 0..1 top-to-bottom). */
export function projectPoint(pose: CameraPose, pt: Point3, aspect: number): ScreenPoint | null {
    let fx = pose.look[0] - pose.eye[0];
    let fy = pose.look[1] - pose.eye[1];
    let fz = pose.look[2] - pose.eye[2];
    const fl = Math.hypot(fx, fy, fz);
    if (fl < 1e-6) return null;
    fx /= fl;
    fy /= fl;
    fz /= fl;

    // Right = forward x worldUp(0, 1, 0) = (-fz, 0, fx)
    let rx = -fz;
    let rz = fx;
    const rl = Math.hypot(rx, rz);
    if (rl < 1e-6) {
        rx = 1;
        rz = 0;
    } else {
        rx /= rl;
        rz /= rl;
    }
    // Up = right x forward
    const ux = -rz * fy;
    const uy = rz * fx - rx * fz;
    const uz = rx * fy;

    const dx = pt[0] - pose.eye[0];
    const dy = pt[1] - pose.eye[1];
    const dz = pt[2] - pose.eye[2];
    const cz = dx * fx + dy * fy + dz * fz;
    if (cz <= 0.05) return null;

    const tanHalf = Math.tan((pose.fov * DEG) / 2);
    const ndcX = (dx * rx + dz * rz) / (cz * tanHalf * aspect);
    const ndcY = (dx * ux + dy * uy + dz * uz) / (cz * tanHalf);
    return {
        x: 0.5 + 0.5 * ndcX,
        y: 0.5 - 0.5 * ndcY,
        depth: cz,
    };
}

function boxCorners(feet: Point3, yLo: number, yHi: number, radius: number): Point3[] {
    const [x, y, z] = feet;
    const lo = y + yLo;
    const hi = y + yHi;
    return [
        [x, lo, z],
        [x, hi, z],
        [x - radius, lo, z],
        [x + radius, lo, z],
        [x, lo, z - radius],
        [x, lo, z + radius],
        [x - radius, hi, z],
        [x + radius, hi, z],
        [x, hi, z - radius],
        [x, hi, z + radius],
    ];
}

export function projectVerticalSpan(
    pose: CameraPose,
    feet: Point3,
    yLo: number,
    yHi: number,
    radius: number,
    width: number,
    height: number,
): ProjectedBounds | null {
    const aspect = width / Math.max(1, height);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const pt of boxCorners(feet, yLo, yHi, radius)) {
        const s = projectPoint(pose, pt, aspect);
        if (!s) return null;
        if (s.x < minX) minX = s.x;
        if (s.x > maxX) maxX = s.x;
        if (s.y < minY) minY = s.y;
        if (s.y > maxY) maxY = s.y;
    }
    return {
        minX,
        maxX,
        minY,
        maxY,
        heightPx: (maxY - minY) * height,
        widthPx: (maxX - minX) * width,
    };
}

/** Measures exact projected bounds of the boy and active speaker for a rendered camera pose. */
export function measureGlanceFraming(params: {
    readonly pose: CameraPose;
    readonly boyPos: Point3;
    readonly speakerPos: Point3;
    readonly speakerHeight: number;
    readonly speakerHeadShoulderBase: number;
    readonly speakerRadius?: number;
    readonly viewportWidth: number;
    readonly viewportHeight: number;
    readonly captionTopNorm?: number;
}): GlanceFramingMeasurement | null {
    const {
        pose,
        boyPos,
        speakerPos,
        speakerHeight,
        speakerHeadShoulderBase,
        speakerRadius = 0.28,
        viewportWidth,
        viewportHeight,
    } = params;
    const captionTopNorm = params.captionTopNorm ?? DEFAULT_CAPTION_TOP_NORM;
    const boy = projectVerticalSpan(pose, boyPos, 0, BOY_HEIGHT, BOY_RADIUS, viewportWidth, viewportHeight);
    const full = projectVerticalSpan(pose, speakerPos, 0, speakerHeight, speakerRadius, viewportWidth, viewportHeight);
    const headShoulders = projectVerticalSpan(
        pose,
        speakerPos,
        speakerHeadShoulderBase,
        speakerHeight,
        speakerRadius,
        viewportWidth,
        viewportHeight,
    );
    if (!boy || !full || !headShoulders) return null;
    const boyInFrame = boy.minX >= 0.01 && boy.maxX <= 0.99 && boy.minY >= 0.01 && boy.maxY <= 0.99;
    const boyClearOfCaption = boy.maxY <= captionTopNorm - 0.005;
    const hsInFrame =
        headShoulders.minX >= 0.01 &&
        headShoulders.maxX <= 0.99 &&
        headShoulders.minY >= 0.01 &&
        headShoulders.maxY <= captionTopNorm - 0.005;
    return {
        viewport: { width: viewportWidth, height: viewportHeight },
        captionTopNorm,
        captionTopPx: captionTopNorm * viewportHeight,
        camera: pose,
        boy: {
            ...boy,
            inFrame: boyInFrame,
            clearOfCaption: boyClearOfCaption,
        },
        speaker: {
            full,
            headShoulders,
            headShouldersInFrame: hsInFrame,
            heightPx: full.heightPx,
            headShouldersHeightPx: headShoulders.heightPx,
        },
    };
}

function lookFromAngles(eye: Point3, yawRad: number, pitchRad: number, dist = 20): Point3 {
    const cp = Math.cos(pitchRad);
    return [
        eye[0] + Math.sin(yawRad) * cp * dist,
        eye[1] + Math.sin(pitchRad) * dist,
        eye[2] + Math.cos(yawRad) * cp * dist,
    ];
}

/**
 * Close scaffold two-shot (3.06 & 3.13): frames from low behind the boy looking up past him at Mara
 * on the upper scaffold deck, keeping the boy's whole body clear of both the foreground hill grass
 * and the caption box, and keeping Mara large and unobstructed above the top railing.
 */
function solveScaffoldClose(boy: Point3, mara: Point3, floorAt: (x: number, z: number) => number, aspect: number): CameraPose {
    const W = 1920;
    const H = Math.round(W / Math.max(0.5, aspect));
    let best: { score: number; pose: CameraPose } | null = null;

    // Search southwest-to-west-northwest open hillside behind the boy, checking grass-crest clearance
    // along the full sightline to the boy's boots so tall hill grass never obscures his legs.
    for (let angDeg = 185; angDeg <= 290; angDeg += 5) {
        const rad = angDeg * DEG;
        for (let dist = 3.8; dist <= 10.0; dist += 0.4) {
            const ex = boy[0] + Math.sin(rad) * dist;
            const ez = boy[2] + Math.cos(rad) * dist;
            // Stay clear of scaffold footprint, northwest tree trunk (-102.3, -53.9), and south bush (-92.5, -44.3).
            if (ex > -94.3 && ex < -89.4 && ez > -51.0 && ez < -45.0) continue;
            if (Math.hypot(ex - -102.3, ez - -53.9) < 2.6) continue;
            if (Math.hypot(ex - -92.5, ez - -44.3) < 2.0) continue;
            const gy = floorAt(ex, ez);
            for (const eyeLift of [1.05, 1.35, 1.65, 1.95]) {
                const ey = gy + eyeLift;
                if (ey > boy[1] + 0.6) continue;
                const eye: Point3 = [ex, ey, ez];

                // Ensure the ray from the camera lens to the boy's boots clears the convex hill crest + tall grass.
                let grassClear = true;
                for (const t of [0.2, 0.4, 0.6, 0.8]) {
                    const rx = ex + (boy[0] - ex) * t;
                    const rz = ez + (boy[2] - ez) * t;
                    const ry = ey + (boy[1] + 0.12 - ey) * t;
                    if (ry < floorAt(rx, rz) + 0.34 * (1 - t * 0.4)) {
                        grassClear = false;
                        break;
                    }
                }
                if (!grassClear) continue;

                const dBoy = Math.hypot(boy[0] - ex, boy[2] - ez);
                const dMara = Math.hypot(mara[0] - ex, mara[2] - ez);
                if (dBoy < 2.6) continue;
                const yawBoy = Math.atan2(boy[0] - ex, boy[2] - ez);
                const yawMara = Math.atan2(mara[0] - ex, mara[2] - ez);
                const dyaw = wrapRad(yawMara - yawBoy);
                const yaw = yawBoy + dyaw * 0.55;
                const pitchLow = Math.atan2(boy[1] - ey, dBoy);
                const pitchHigh = Math.atan2(mara[1] + MARA_HEIGHT - ey, dMara);

                for (const fov of [46, 50, 55]) {
                    for (const fPitch of [0.34, 0.40, 0.46, 0.52, 0.58, 0.64]) {
                        const pitch = pitchLow + (pitchHigh - pitchLow) * fPitch;
                        const pose: CameraPose = { eye, look: lookFromAngles(eye, yaw, pitch), fov };
                        const bBox = projectVerticalSpan(pose, boy, 0, BOY_HEIGHT, BOY_RADIUS, W, H);
                        const mBox = projectVerticalSpan(pose, mara, 0, MARA_HEIGHT, MARA_RADIUS, W, H);
                        const mHS = projectVerticalSpan(
                            pose,
                            mara,
                            MARA_HEAD_SHOULDER_BASE,
                            MARA_HEIGHT,
                            MARA_RADIUS,
                            W,
                            H,
                        );
                        if (!bBox || !mBox || !mHS) continue;
                        if (bBox.minX < 0.12 || bBox.maxX > 0.84 || bBox.minY < 0.15 || bBox.maxY > 0.745) continue;
                        if (mHS.minX < 0.12 || mHS.maxX > 0.80 || mHS.minY < 0.06 || mHS.maxY > 0.55) continue;
                        const vertClear = bBox.minY >= mBox.maxY + 0.03;
                        const horizClear = bBox.maxX < mBox.minX - 0.03 || mBox.maxX < bBox.minX - 0.03;
                        if (!vertClear && !horizClear) continue;

                        const angBonus = angDeg >= 205 && angDeg <= 270 ? 20 : 0;
                        const boyPenalty = bBox.heightPx > 440 ? (bBox.heightPx - 440) * 0.35 : 0;
                        const score = mBox.heightPx * 1.4 + mHS.heightPx * 0.8 + angBonus - boyPenalty - (55 - fov) * 0.7;
                        if (!best || score > best.score) {
                            best = { score, pose };
                        }
                    }
                }
            }
        }
    }

    if (best) return best.pose;
    const dx = boy[0] - mara[0];
    const dz = boy[2] - mara[2];
    const dl = Math.hypot(dx, dz) || 1;
    const fbX = boy[0] + (dx / dl) * 5.8;
    const fbZ = boy[2] + (dz / dl) * 5.8;
    const fbY = Math.max(floorAt(fbX, fbZ) + 1.25, boy[1] - 0.4);
    const fbEye: Point3 = [fbX, fbY, fbZ];
    return {
        eye: fbEye,
        look: [(boy[0] + mara[0]) * 0.5, (boy[1] + mara[1] + 1.1) * 0.5, (boy[2] + mara[2]) * 0.5],
        fov: 54,
    };
}

/**
 * Checks whether a 3D line segment dips into the raised way-in bank (x in [6.6, 19.3], z in [8.8, 17.2]).
 */
function crossesWayBank(a: Point3, b: Point3): boolean {
    for (let i = 1; i <= 10; i++) {
        const t = i / 10;
        const x = a[0] + (b[0] - a[0]) * t;
        const y = a[1] + (b[1] - a[1]) * t;
        const z = a[2] + (b[2] - a[2]) * t;
        if (x >= 6.6 && x <= 19.3 && z >= 8.8 && z <= 17.2) {
            const bankY = x <= 10.3 ? Math.max(0, (x - 6.77) * Math.tan(27 * DEG)) : 1.8;
            if (y < bankY + 0.12) return true;
        }
    }
    return false;
}

/**
 * Ensures the sightline to Mara's upper scaffold clears Plum's bakery roof (x in [-30, -20.5], z in [-1.6, 7.0],
 * ridge up to ~8.4 m) so Mara's scaffold silhouette stays cleanly visible beside the windmill tower.
 */
function clearsBakeryRoof(eye: Point3, target: Point3): boolean {
    for (let x = -29.8; x <= -20.5; x += 2.3) {
        const t = (x - eye[0]) / (target[0] - eye[0]);
        if (t <= 0 || t >= 1) continue;
        const z = eye[2] + t * (target[2] - eye[2]);
        const y = eye[1] + t * (target[1] - eye[1]);
        if (z >= -1.6 && z <= 7.0 && y < 8.4) return false;
    }
    return true;
}

/**
 * Opening hill view (3.03): boy is on the bank-to-roost lane (~110–116 m from the windmill), so frame
 * behind the boy along a bakery-roof-clear sightline to show the boy's whole body clear above the caption
 * box alongside the wobbling windmill and Mara's unobstructed scaffold on the hill.
 */
function solveMaraHill(boy: Point3, mara: Point3, floorAt: (x: number, z: number) => number, aspect: number): CameraPose {
    const W = 1920;
    const H = Math.round(W / Math.max(0.5, aspect));
    const millTop: Point3 = [TOWN_SPOTS.millCenter[0], TOWN_SPOTS.millCenter[1] + 15.2, TOWN_SPOTS.millCenter[2]];
    const maraClearPt: Point3 = [mara[0], mara[1] + 0.3, mara[2]];
    let best: { score: number; pose: CameraPose } | null = null;

    for (let ex = boy[0] + 0.8; ex <= 12.2; ex += 0.5) {
        for (let ez = boy[2] + 0.6; ez <= 16.8; ez += 0.5) {
            const onBank = ex >= 6.6 && ex <= 19.3 && ez >= 8.8 && ez <= 17.2;
            const baseY = onBank ? (ex <= 10.3 ? Math.max(0, (ex - 6.77) * Math.tan(27 * DEG)) : 1.8) : floorAt(ex, ez);
            for (const lift of [0.85, 1.15, 1.45, 1.75]) {
                const ey = baseY + lift;
                const eye: Point3 = [ex, ey, ez];
                if (crossesWayBank(eye, [boy[0], boy[1] + 0.08, boy[2]])) continue;
                if (!clearsBakeryRoof(eye, maraClearPt)) continue;
                const dBoy = Math.hypot(boy[0] - ex, boy[2] - ez);
                const dMara = Math.hypot(mara[0] - ex, mara[2] - ez);
                if (dBoy < 3.4 || dBoy > 11.5) continue;

                const yawBoy = Math.atan2(boy[0] - ex, boy[2] - ez);
                const yawMara = Math.atan2(mara[0] - ex, mara[2] - ez);
                const dyaw = wrapRad(yawMara - yawBoy);
                const pitchLow = Math.atan2(boy[1] - ey, dBoy);
                const pitchHigh = Math.atan2(mara[1] + MARA_HEIGHT - ey, dMara);

                for (const fov of [26, 30, 34, 38, 42, 46, 50]) {
                    for (const fYaw of [0.35, 0.45, 0.55]) {
                        const yaw = yawBoy + dyaw * fYaw;
                        for (const fPitch of [0.22, 0.30, 0.38, 0.46, 0.54]) {
                            const pitch = pitchLow + (pitchHigh - pitchLow) * fPitch;
                            const pose: CameraPose = { eye, look: lookFromAngles(eye, yaw, pitch, 30), fov };
                            const bBox = projectVerticalSpan(pose, boy, 0, BOY_HEIGHT, BOY_RADIUS, W, H);
                            const mBox = projectVerticalSpan(pose, mara, 0, MARA_HEIGHT, MARA_RADIUS, W, H);
                            const mHS = projectVerticalSpan(
                                pose,
                                mara,
                                MARA_HEAD_SHOULDER_BASE,
                                MARA_HEIGHT,
                                MARA_RADIUS,
                                W,
                                H,
                            );
                            const millTopPt = projectPoint(pose, millTop, aspect);
                            if (!bBox || !mBox || !mHS || !millTopPt) continue;
                            if (bBox.minX < 0.14 || bBox.maxX > 0.84 || bBox.minY < 0.15 || bBox.maxY > 0.745) continue;
                            if (mHS.minX < 0.12 || mHS.maxX > 0.78 || mHS.minY < 0.08 || mHS.maxY > 0.52) continue;
                            if (millTopPt.y < 0.02 || millTopPt.x < 0.06 || millTopPt.x > 0.82) continue;
                            const horizGap = Math.max(bBox.minX - mBox.maxX, mBox.minX - bBox.maxX);
                            if (horizGap < 0.08) continue;

                            const boySizeScore = Math.min(bBox.heightPx, 420) * 0.2 - Math.max(0, bBox.heightPx - 480) * 0.15;
                            const score = mBox.heightPx * 5.0 + boySizeScore + horizGap * 40;
                            if (!best || score > best.score) {
                                best = { score, pose };
                            }
                        }
                    }
                }
            }
        }
    }

    if (best) return best.pose;
    const dx = boy[0] - mara[0];
    const dz = boy[2] - mara[2];
    const dl = Math.hypot(dx, dz) || 1;
    const fbEye: Point3 = [boy[0] + (dx / dl) * 5.2, Math.max(floorAt(boy[0], boy[2]) + 1.5, boy[1] + 1.5), boy[2] + (dz / dl) * 5.2];
    return {
        eye: fbEye,
        look: [mara[0], mara[1] + 1.0, mara[2]],
        fov: 46,
    };
}

/**
 * Orin at clock tower two-shot (3.07): frames the boy's whole body (clear above caption box),
 * Orin beside his clock tower, AND the wobbling windmill on the hill in the upper sky.
 */
function solveOrinClockMill(boy: Point3, orin: Point3, floorAt: (x: number, z: number) => number, aspect: number): CameraPose {
    const W = 1920;
    const H = Math.round(W / Math.max(0.5, aspect));
    const millHub: Point3 = [TOWN_SPOTS.millCenter[0], TOWN_SPOTS.millCenter[1] + 8.0, TOWN_SPOTS.millCenter[2]];
    const clockFace: Point3 = [-83.0, 5.5, 8.75];
    let best: { score: number; pose: CameraPose } | null = null;

    for (let angDeg = -30; angDeg <= 105; angDeg += 6) {
        const rad = angDeg * DEG;
        for (let dist = 3.2; dist <= 6.0; dist += 0.35) {
            const ex = boy[0] + Math.sin(rad) * dist;
            const ez = boy[2] + Math.cos(rad) * dist;
            // Stay in the open cobblestone square, clear of clock tower walls and market stalls.
            if (ex < -79.2 || ex > -52.5 || ez < 3.5 || ez > 23.5) continue;
            if (Math.hypot(ex - orin[0], ez - orin[2]) < 3.0) continue;
            const gy = floorAt(ex, ez);
            for (const eyeLift of [0.78, 1.02]) {
                const ey = Math.max(gy + 0.72, boy[1] + eyeLift);
                const eye: Point3 = [ex, ey, ez];
                const yawOrin = Math.atan2(orin[0] - ex, orin[2] - ez);
                const yawMill = Math.atan2(millHub[0] - ex, millHub[2] - ez);
                const dyaw = wrapRad(yawMill - yawOrin);

                for (const fYaw of [0.22, 0.34, 0.46, 0.58]) {
                    const yaw = yawOrin + dyaw * fYaw;
                    for (let pitchDeg = 1.5; pitchDeg <= 11.5; pitchDeg += 2.0) {
                        const pose: CameraPose = { eye, look: lookFromAngles(eye, yaw, pitchDeg * DEG, 20), fov: 55 };
                        const bBox = projectVerticalSpan(pose, boy, 0, BOY_HEIGHT, BOY_RADIUS, W, H);
                        const oBox = projectVerticalSpan(pose, orin, 0, ORIN_HEIGHT, ORIN_RADIUS, W, H);
                        const oHS = projectVerticalSpan(
                            pose,
                            orin,
                            ORIN_HEAD_SHOULDER_BASE,
                            ORIN_HEIGHT,
                            ORIN_RADIUS,
                            W,
                            H,
                        );
                        const mPt = projectPoint(pose, millHub, aspect);
                        const cPt = projectPoint(pose, clockFace, aspect);
                        if (!bBox || !oBox || !oHS || !mPt || !cPt) continue;
                        if (bBox.minX < 0.12 || bBox.maxX > 0.84 || bBox.minY < 0.14 || bBox.maxY > 0.745) continue;
                        if (oBox.minX < 0.08 || oBox.maxX > 0.82 || oBox.minY < 0.10 || oBox.maxY > 0.745) continue;
                        // Keep windmill clearly framed in upper sky, clear of top-right small map.
                        if (mPt.x < 0.16 || mPt.x > 0.78 || mPt.y < 0.08 || mPt.y > 0.46) continue;
                        if (cPt.x < 0.02 || cPt.x > 0.68 || cPt.y < 0.05 || cPt.y > 0.78) continue;
                        const horizGap = Math.max(bBox.minX - oBox.maxX, oBox.minX - bBox.maxX);
                        if (horizGap < 0.05) continue;

                        const boyPenalty = bBox.heightPx > 450 ? (bBox.heightPx - 450) * 0.3 : 0;
                        const score =
                            oBox.heightPx * 1.15 +
                            bBox.heightPx * 0.45 +
                            horizGap * 130 -
                            Math.abs(mPt.x - 0.58) * 60 -
                            boyPenalty;
                        if (!best || score > best.score) {
                            best = { score, pose };
                        }
                    }
                }
            }
        }
    }

    if (best) return best.pose;
    const fbEye: Point3 = [boy[0] + 1.2, Math.max(floorAt(boy[0] + 1.2, boy[2] + 4.4) + 0.85, boy[1] + 0.85), boy[2] + 4.4];
    return {
        eye: fbEye,
        look: [(orin[0] + boy[0]) * 0.5, boy[1] + 2.2, (orin[2] + boy[2]) * 0.5 - 4],
        fov: 55,
    };
}

/** Solves a framed two-shot camera pose for any Part 3 look glance. */
export function solveTownGlance(input: SolveTownGlanceInput): CameraPose {
    const aspect = clamp(input.aspect || 16 / 9, 1.0, 2.6);
    if (input.id === 'orin-clock-mill') {
        return solveOrinClockMill(input.childPos, input.speakerPos, input.floorAt, aspect);
    }
    const dist = flatDistance(input.childPos, input.speakerPos);
    if (dist < 35) {
        return solveScaffoldClose(input.childPos, input.speakerPos, input.floorAt, aspect);
    }
    return solveMaraHill(input.childPos, input.speakerPos, input.floorAt, aspect);
}
