// Each working choice below is for the Director, with its source.
// Lab paths are relative to 01/lab/scenes. Change with new evidence only.
const noiseMm=.004; // 1fac61a2 settings.mjs:24, covers the −.00304 mm example in motion.test.mjs:49.
export const settings=Object.freeze({
    // Game Director, 16 Dec 23:15, docs/performance.md:19.
    // "spaced planks don't meet, so their designed gap isn't a seam."
    // "Check 5 reads the spacing the deck declares in its own data and allows that gap between the long edges of neighbouring planks, ±1 mm."
    seamToleranceMm:1,
    // Game Director, 16 Dec 23:15. 01/standards.md:138,161,251,274.
    // "sound within one displayed frame (16.67 ms)"
    soundFrameMs:16.67,
    // Game Director, 16 Dec 21:32, 01/lab/tools/heavy.zsh:80–89.
    // "Every speed run also measures an empty page at the same time. If the empty page misses the line too, the run is 'not settled under load': no fault, no pass. It is never called a fail."
    underLoad:'not settled under load',
    // Game Director, 16 Dec 23:18, LEAD-NOTES.md:3–15.
    // "a quiet lead-in isn't out of sync. Time a voice line from where its words become audible, not from the line's first draw."
    voiceTimingStart:'audibleWords',
    // follow-sound/READY.md:59, first millisecond above −60 dBFS.
    audibleRms:10**(-60/20),
    // follow-sound/READY.md:57. The measured call distance lies between
    // the game's near and silent distances (src/audio/ambience.ts:24–27).
    clockFarM:19.828,
    // STG-4, standards.md:470,563 and greeting/numbers/owner2-comparison.json
    // lines 60,270,480,690,900. Range of automatic Slow answers, excluding choice.
    slowGapMinMs:1290, slowGapMaxMs:1580,
    // src/game/morning/foot-placement.ts:15–36, rim ray.
    supportAboveM:.45, supportBelowM:.60, supportLayers:6, supportUp:.5, supportStepM:.005,
    // CAM-4, use the smaller of BOTH good staging trials on a 320×180 grid:
    // greeting/READY.md:515, rigging.ts:74 (cloud), camera/READY.md:103,196
    // (sails). Requiring the cloud's full area would reject the good sails.
    targetPixels1080:Math.min(734,79) * (1920/320) * (1080/180),
    // follow-sound/READY.md:49,57, near end of the 23.978 to 7.149 m approach.
    earshotM:7.149,
    // movement/boots.mjs:18–23, numbers/boots.json studied-early tick 85.
    // Allow the same reading noise either side of contact. The old resting
    // boot at 4.166512 mm fits. The now-buffer 18.78642 mm hover still fails.
    hoverMm:4.165578746384072+noiseMm, sinkNoiseMm:noiseMm,
    // studies/animation/card.md:36,94, ANI-5 standards.md:361–366,
    // tassel/READY.md:32–43,51. Compare against the starting pose of a hold.
    freezeMs:500, stillDegrees:1, stillMm:1,
    // tassel/READY.md:51, onset precision in millimetres or degrees.
    posePrecision:.001,
    // gearling/measure.py:216,219 and gearling/READY.md:54.
    poweredRps:.01,
    // Director 16 Dec 19:32. STG-2 and src/captions/card.css:9–18.
    // "one entrance of up to about 250 ms, then still. A card that moves every frame fails."
    captionEntryMs:250,

    // Retained measurement choices for the Director, with its source:
    // 1fac61a2 test/checks/support/settings.mjs:24–29. Capture budgets
    // bound the route only. Unfinished events still require a reading.
    sineResidual:.001, effectsMs:100, perchToleranceM:1e-6,
    namedDraws:2700, speakerDraws:2700, soundDraws:420, turnDraws:1500,
    bodyDraws:253, walkDraws:75, roostDraws:24,
    actionDraws:8, actionWaitDraws:1500,
    memoryMinMs:4000, memoryMaxMs:15000, memoryDraws:1200,
    helpSearchDraws:1800, helpLeadDraws:52, touchDraws:150
});
