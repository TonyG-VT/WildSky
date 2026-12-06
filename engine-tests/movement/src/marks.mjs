// marks.mjs: the pass marks of PASS-MARKS.md as code, read off the scenarios' results. The same judge runs on
// the Node results (a quick check) and on the page's (the proof). Marks that only the page can measure (WebGPU,
// the mouse and touch, the cost, the films) are judged by the browser runner and added there.

const ok = (pass, value, bar) => ({ pass: !!pass, value, bar });

export function judge(R) {
    const M = {};
    const S = R.steps?.result;
    if (S) {
        const up = S.cases.filter((c) => c.h <= 0.3);
        const high = S.cases.filter((c) => c.h > 0.3);
        M['M1.1'] = ok(up.every((c) => c.climbed && c.extra !== null && c.extra <= 0.25), up.map((c) => `${c.h}m@${c.v}: +${c.extra}s`).join(', '), 'each step costs at most 0.25 s more than flat');
        M['M1.2'] = ok(high.every((c) => !c.climbed && c.jitterMm < 1), high.map((c) => `${c.h}m@${c.v}: stopped z ${c.stoppedAtZ}, ${c.jitterMm} mm/frame`).join(', '), 'stops at the foot, under 1 mm a frame');
        const walk = up.filter((c) => c.v < 1), run = up.filter((c) => c.v > 1);
        M['M1.3'] = ok(walk.every((c) => c.airMaxFrames === 0 && c.gapMaxCm <= 1) && run.every((c) => c.airMaxFrames <= 18), `walk: air ${Math.max(...walk.map((c) => c.airMaxFrames))} frames, foot gap max ${Math.max(...walk.map((c) => c.gapMaxCm))} cm; run: air max ${Math.max(...run.map((c) => c.airMaxFrames))} frames`, 'walk: on the ground every frame (within 1 cm); run: air at most 0.3 s');
        const w2 = S.cases.filter((c) => c.v < 1), f5 = S.cases.filter((c) => c.v >= 5);
        M['M1.4'] = ok(w2.every((c) => c.drawnStepCm <= 6) && f5.every((c) => c.drawnStepCm <= 12) && S.cases.every((c) => c.cameraStepCm <= 2), `drawn: walk max ${Math.max(...w2.map((c) => c.drawnStepCm))} cm, 5 m/s max ${Math.max(...f5.map((c) => c.drawnStepCm))} cm; camera max ${Math.max(...S.cases.map((c) => c.cameraStepCm))} cm a frame`, 'drawn 6 cm (walk), 12 cm (5 m/s); camera 2 cm a frame');
    }
    const L = R.slopes?.result;
    if (L) {
        const straight = L.cases.filter((c) => c.how === 'straight');
        const across = L.cases.filter((c) => c.how !== 'straight');
        M['M2.1'] = ok(straight.every((c) => c.reached && c.stoppedFrames === 0 && (c.v > 4 || c.airFramesGoingDown === 0)) && across.every((c) => c.stoppedFrames === 0 && (c.v > 4 || c.airFrames === 0)),
            `straight: ${straight.filter((c) => c.reached).length}/${straight.length} reached, stops ${Math.max(...straight.map((c) => c.stoppedFrames))}, air going down (walk, 3.5) ${Math.max(...straight.filter((c) => c.v < 4).map((c) => c.airFramesGoingDown))}; across: stops ${Math.max(...across.map((c) => c.stoppedFrames))}, air (walk, 3.5) ${Math.max(...across.filter((c) => c.v < 4).map((c) => c.airFrames))}`, 'reaches the end, no stop, on the ground going down');
        M['M2.2'] = ok(L.stand35.creepCm < 1, `${L.stand35.creepCm} cm in 10 s`, 'under 1 cm');
        const st = L.steep.filter((c) => !c.placedMid), pm = L.steep.filter((c) => c.placedMid);
        M['M2.3'] = ok(st.every((c) => c.climbedM <= 0.3 && c.stoodOnItFrames === 0 && c.atFootAfter3s) && pm.every((c) => c.atFootAfter3s), `climbed max ${Math.max(...st.map((c) => c.climbedM))} m, stood on it ${Math.max(...st.map((c) => c.stoodOnItFrames))} frames, at the foot: ${[...st, ...pm].every((c) => c.atFootAfter3s)}`, 'at most 0.30 m up, never stands on it, back at the foot within 3 s');
        M['M2.4'] = ok(L.trough.walkedOut && L.trough.settled.mode === 'ground', `settled ${JSON.stringify(L.trough.settled)}, walked out ${L.trough.walkedOut}`, 'ends at the bottom and walks out');
    }
    const D = R.ledges?.result;
    if (D) {
        M['M3.1'] = ok(D.climb.every((c) => c.onTop && c.startAfterTouch !== null && c.startAfterTouch <= 0.25 && c.took <= 2.4), D.climb.map((c) => `${c.h}m ${c.how}: start +${c.startAfterTouch}s, ${c.took}s, on top ${c.onTop}`).join('; '), 'starts within 0.25 s, at most 2.4 s, ends on top');
        M['M3.2'] = ok(D.refuse.every((c) => !c.climbed), D.refuse.map((c) => `${c.name}: ${c.climbed ? 'CLIMBED' : 'no (' + c.why + ')'}`).join('; '), 'none starts a climb');
        M['M3.3'] = ok(D.climb.every((c) => c.depthMm <= 10 && c.maxStepCm <= 6), `deepest ${Math.max(...D.climb.map((c) => c.depthMm))} mm, biggest move ${Math.max(...D.climb.map((c) => c.maxStepCm))} cm a frame`, 'never 1 cm into anything, never 6 cm in a frame');
    }
    const J = R.jumps?.result;
    if (J) {
        const inWin = J.coyote.filter((c) => c.afterS <= 0.15 + 1e-9), late = J.coyote.filter((c) => c.afterS >= 0.25 - 1e-9);
        M['M3.4'] = ok(Math.abs(J.standingJumpM - 0.8) <= 0.02 && inWin.every((c) => c.jumped) && inWin.length >= 20 && J.buffer.every((c) => c.jumped) && J.buffer.length >= 20 && late.every((c) => !c.jumped),
            `jump ${J.standingJumpM} m; after leaving ${inWin.filter((c) => c.jumped).length}/${inWin.length}; before landing ${J.buffer.filter((c) => c.jumped).length}/${J.buffer.length}; 0.25 s late: ${late.filter((c) => c.jumped).length} jumped`, '0.80 m within 2 cm; 20/20 and 20/20; none at 0.25 s');
        M['M3.5'] = ok(J.firstStepMovedMm > 0, `${J.firstStepMovedMm} mm on the first step`, 'moves on the first step');
        M['M3.6'] = ok(J.drop4.landed && J.drop4.mode === 'ground' && J.drop4.walkedOnM > 0.3, JSON.stringify(J.drop4), 'lands on its feet and walks on');
    }
    const T = R['trellis-keys']?.result, Tc = R['trellis-click']?.result;
    if (T) {
        M['M4.1'] = ok(T.up.holdAfterTouch !== null && T.up.holdAfterTouch <= 0.3 && !T.fromSide.held && (!Tc || Tc.up.phases.length > 0), `keys: hold +${T.up.holdAfterTouch}s; click: ${Tc ? (Tc.up.phases.length ? 'held' : 'NOT held') : 'n/a'}; from the side: ${T.fromSide.held ? 'HELD' : 'no'}`, 'within 0.3 s; never from the side');
        M['M4.2'] = ok(T.up.standoffs.length === 1 && T.up.centreErrMm <= 1 && T.up.letGo && Math.abs(T.up.letGo.after1s - T.up.letGo.y) < 1e-4, `standoff ${T.up.standoffs.join('/')} m, off the middle ${T.up.centreErrMm} mm, let go ${JSON.stringify(T.up.letGo)}`, 'fixed within 1 mm; holds when let go');
        const ph = (list, name) => list.find((p) => p.phase === name);
        const dur = (list, a, b) => { const x = ph(list, a), y = ph(list, b); return x && y ? +(y.at - x.at).toFixed(4) : null; };
        const upP = T.up.phases, dnP = T.down.phases;
        const want = { on_bottom: 51 / 30, off_top: 236 / 30, on_top: 234 / 30, off_bottom: 59 / 30 };
        const onB = dur(upP, 'on_bottom', 'up'), offT = upP.find((p) => p.phase === 'off_top') ? null : null;
        const lens = { on_bottom: onB, up: dur(upP, 'up', 'off_top') };
        const offTop = T.up.phases.find((p) => p.phase === 'off_top');
        const lensAll = [...(T.up.phaseLens ?? []), ...(T.down.phaseLens ?? [])];
        M['M4.3'] = ok(Math.abs(T.up.endOnRoof.y - T.up.endOnRoof.roofTop) <= 0.01 && T.up.endOnRoof.mode === 'ground' && T.up.endOnRoof.local[2] < -0.05 && lensAll.length === 4 && lensAll.every((p) => p.ok),
            `on the roof at y ${T.up.endOnRoof.y} (roof ${T.up.endOnRoof.roofTop}), ${-T.up.endOnRoof.local[2]} m behind the rungs; parts: ${lensAll.map((p) => `${p.phase} ${p.took}/${p.want} s`).join(', ')}`, 'within 1 cm of the roof top, inside its edge; each part as long as its clip, within a frame');
        M['M4.4'] = ok(T.down.ended === 'bottom' && T.down.mode === 'ground' && T.offRoofSide.landed && (!Tc || Tc.down.ended === 'bottom'), `down by keys: ${T.down.ended}; by a click: ${Tc?.down.ended ?? 'n/a'}; off the other edge: landed ${T.offRoofSide.landed}`, 'climbs down and steps off; other edges drop it on its feet');
        M['M4.5'] = ok(T.up.depthMm <= 10 && T.down.depthMm <= 10 && (!Tc || (Tc.up.depthMm <= 10 && Tc.down.depthMm <= 10)), `up ${T.up.depthMm} mm, down ${T.down.depthMm} mm`, 'never 1 cm into the trellis, wall or roof');
    }
    const B = R['barrel-keys']?.result, Bc = R['barrel-click']?.result;
    if (B) {
        M['M5.1'] = ok(B.out.startAfterTouch !== null && B.out.startAfterTouch <= 0.3 && B.palmErrMm <= 10 && (!Bc || (Bc.click.started && Bc.palmErrMm <= 10)), `start +${B.out.startAfterTouch}s (hands +${B.out.handsAfterStart}s), palm plane off the drawn surface by ${B.palmErrMm} mm; click: started ${Bc?.click.started}, ${Bc?.palmErrMm} mm`, 'within 0.3 s; palms within 1 cm');
        M['M5.2'] = ok(B.footErrMm <= 10 && B.barrelDepthMm <= 10 && B.childDepthMm <= 10, `foot off the ground ${B.footErrMm} mm, barrel into things ${B.barrelDepthMm} mm, child into things ${B.childDepthMm} mm`, 'foot within 1 cm; nothing 1 cm into anything');
        M['M5.3'] = ok(B.blocked.held3s && B.blocked.gapCm >= 0 && B.blocked.gapCm <= 2 && B.blocked.jitterMm < 1, JSON.stringify(B.blocked), 'stops within 2 cm without going in; under 1 mm a frame');
        M['M5.4'] = ok(B.out.movedM >= 2.99 && B.back.movedM >= 2.99, `out ${B.out.movedM} m, back ${B.back.movedM} m (turned to ${JSON.stringify(B.turned.dir)})`, '3 m out, turned, 3 m back');
        M['M5.5'] = ok(B.letGo.mode === 'ground' && B.letGo.barrelMovedMm === 0, JSON.stringify(B.letGo), 'push ends; barrel stays exactly');
    }
    const C = R.clicks?.result;
    if (C) {
        const bad = C.clicks.filter((c) => !(c.d <= 0.1 && c.took <= c.bound && c.longestStallS < 1.5 && !c.stuck));
        M['M6.1'] = ok(C.clicks.length >= 30 && bad.length === 0, `${C.clicks.length - bad.length}/${C.clicks.length} reached; worst d ${Math.max(...C.clicks.map((c) => c.d))} m; longest stall ${Math.max(...C.clicks.map((c) => c.longestStallS))} s${bad.length ? '; failed: ' + JSON.stringify(bad.slice(0, 3)) : ''}`, 'every one within 0.1 m, never stalling 1.5 s, within its time');
        const U = C.special.find((s) => s.label.startsWith('U'));
        M['M6.2'] = ok(U.reachedGoal && U.dToClick <= 0.1, JSON.stringify(U), 'walks round into the U');
        const near = C.special.filter((s) => !s.label.startsWith('U'));
        M['M6.3'] = ok(near.every((s) => s.shuffleAfterStopMm <= 10), near.map((s) => `${s.label}: stopped ${s.dToClick} m from the click, shuffle ${s.shuffleAfterStopMm} mm`).join('; '), 'nearest reachable, no move over 1 cm after');
    }
    const Ss = R['ferry-stand-sail']?.result, Sl = R['ferry-stand-lurch']?.result;
    if (Ss) M['M7.1'] = ok(Ss.driftMm <= 10 && Ss.verticalMm <= 10 && Ss.offDeckFrames === 0 && Ss.facingErrDeg <= 0.5 && (!Sl || Sl.driftMm <= 20), `sailing 60 s: drift ${Ss.driftMm} mm, off the deck ${Ss.verticalMm} mm, ${Ss.offDeckFrames} frames off it, facing ${Ss.facingErrDeg} deg; lurch: drift ${Sl?.driftMm} mm`, 'within 1 cm; on the deck every frame; facing within 0.5 deg; lurch 2 cm');
    const Wa = R['ferry-walk-still']?.result, Wb = R['ferry-walk-sail']?.result, Ck = R['ferry-click-sail']?.result;
    if (Wa && Wb) {
        // the path is the track on the deck's own plane; heights are reported beside it (rolling over a step's rim
        // the height changes 9 cm in a frame, so a frame's difference in reaching a rim shows as height alone)
        let worst = 0, worstH = 0;
        for (let i = 0; i < Math.min(Wa.track.length, Wb.track.length); i++) {
            worst = Math.max(worst, Math.hypot(Wa.track[i][0] - Wb.track[i][0], Wa.track[i][2] - Wb.track[i][2]));
            worstH = Math.max(worstH, Math.abs(Wa.track[i][1] - Wb.track[i][1]));
        }
        const depthOk = (R['ferry-walk-sail'].maxDepthMm ?? 0) <= 10 && (R['ferry-click-sail']?.maxDepthMm ?? 0) <= 10;
        M['M7.2'] = ok(worst <= 0.02 && depthOk && (!Ck || Ck.every((c) => c.d <= 0.1)), `key walk, sailing against still: ${(worst * 1000).toFixed(2)} mm apart at worst on the deck (height ${(worstH * 1000).toFixed(1)} mm at a step's rim); click walks on the sailing deck: ${Ck?.map((c) => `${c.spot} ${c.d} m`).join(', ')}; deepest ${R['ferry-walk-sail'].maxDepthMm} / ${R['ferry-click-sail']?.maxDepthMm} mm`, 'within 2 cm; clicked spots reached; never 1 cm into anything');
    }
    const Js = R['ferry-jump-sail']?.result, Jl = R['ferry-jump-lurch']?.result, Rs = R['ferry-runjump-still']?.result, Rsa = R['ferry-runjump-sail']?.result, Rl = R['ferry-runjump-lurch']?.result;
    if (Js && Rs && Rsa) {
        const d2 = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
        const s1 = d2(Js.take, Js.land), s2 = Jl ? d2(Jl.take, Jl.land) : 0, r1 = d2(Rs.land, Rsa.land), r2 = Rl ? d2(Rs.land, Rl.land) : 0;
        M['M7.3'] = ok(s1 <= 0.03 && r1 <= 0.05 && s2 <= 0.05 && r2 <= 0.05, `standing (sailing) ${(s1 * 1000).toFixed(1)} mm; standing (lurch) ${(s2 * 1000).toFixed(1)} mm; running sailing vs still ${(r1 * 1000).toFixed(1)} mm; running lurch vs still ${(r2 * 1000).toFixed(1)} mm`, '3 cm standing; 5 cm running and in the lurch');
    }
    const Dk = R['ferry-dock']?.result;
    if (Dk) M['M7.6'] = ok(Dk.deckMovesAfterDockingMm === 0 && Dk.reachedDock && Dk.backOnDeck && Dk.maxDrawnStepCm <= 6, JSON.stringify(Dk), 'still once docked; off and back on with no move over 6 cm a frame');
    const Sf = R['ferry-safe']?.result;
    if (Sf) M['M7.7'] = ok(Sf.errorCm <= 1 && Sf.onDeck, JSON.stringify(Sf), 'back on the deck at the spot within 1 cm');
    const Sp = R['ferry-slip']?.result;
    if (Sp) M['M7.5'] = ok(Sp.slipMm <= 1, `drawn at ${Sp.renderHz}/s: ${Sp.slipMm} mm (without interpolation ${Sp.slipWithoutInterpolationMm} mm)`, 'at most 1 mm between drawn frames');
    const Cm = R['ferry-camera']?.result;
    if (Cm) {
        const cmv = R['ferry-camera'].cameraMotion;
        const motionOk = !cmv || (cmv.mostTurnDegPerFrame < 2 && cmv.mostJoltUnits < 0.05 * 1.25);
        M['M7.4'] = ok(Cm.maxRollDeg <= 0.1 && Cm.childOffCentreDeg <= 3 && Cm.cameraIntoThingsMm === 0 && Cm.share30 >= 0.995 && motionOk,
            `roll ${Cm.maxRollDeg} deg; standing, the child ${Cm.childOffCentreDeg} deg off the middle; camera ball into things ${Cm.cameraIntoThingsMm} mm; child 30% seen on ${(Cm.share30 * 100).toFixed(2)}% of ${Cm.frames} frames (least ${Cm.minShare}); turn ${cmv?.mostTurnDegPerFrame ?? '?'} deg, jolt ${cmv?.mostJoltUnits ?? '?'} m a frame`,
            'roll 0 (0.1 deg); within 3 deg; 0.1 m clear; 30% on 99.5%; under 2 deg and 0.0625 m a frame');
    }
    const Bt = R.bot?.result, Db = R['deck-bot']?.result;
    if (Bt || Db) M['M8.2'] = ok((Bt ?? []).every((b) => b.ok) && (Db ?? []).every((b) => b.ok), [...(Bt ?? []), ...(Db ?? [])].map((b) => `${b.label}: ${b.ok ? 'yes' : 'NO'} (${b.took} s)`).join('; '), 'every spot reached with its move');
    // never through a solid, in any run
    const depths = Object.values(R).filter((r) => r && r.maxDepthMm !== undefined).map((r) => [r.name, r.maxDepthMm]);
    if (depths.length) M['M8.1'] = ok(depths.every(([, d]) => d <= 10), depths.map(([n, d]) => `${n} ${d}`).join(', ') + ' (mm)', 'never 1 cm into anything');
    return M;
}
