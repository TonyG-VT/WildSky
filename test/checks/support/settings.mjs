// Change these five limits only with new craft evidence recorded by the Director.
export const settings=Object.freeze({
    // for the Director, with its source — src/game/morning/foot-placement.ts:15–36.
    supportAboveM:.45, supportBelowM:.60, supportLayers:6, supportUp:.5, supportStepM:.005,
    // for the Director, with its source — CAM-4, camera/READY.md:103,196.
    // The smallest studied sail area was 79 samples on a 320 x 180 grid.
    targetPixels1080:79 * (1920/320) * (1080/180),
    // for the Director, with its source — follow-sound/READY.md:49,57.
    // Near end of the measured 23.978 m to 7.149 m approach. Distant
    // calls are still possible, but must have a reason and an answer.
    earshotM:7.149,
    // for the Director, with its source — movement/numbers/boots.json,
    // studied-early tick 85 maximum loaded gap 4.165578746 mm, rounded
    // up to 0.001 mm. Studied-deck +3.956 mm passes. 6 mm hover fails.
    hoverMm:4.166,
    // for the Director, with its source — studies/animation/card.md:36,94,
    // ANI-5 (standards.md:361–366), tassel/READY.md:32–43,51.
    // Extend the lab's 30-tick shared stillness test to joint poses.
    freezeMs:500,
    // for the Director, with its source — Director's 16 Dec 19:32 call,
    // STG-2, src/captions/card.css:9–18. One entrance, then still.
    captionEntryMs:250,

    // New, for the owner to judge. The short windows are capture budgets,
    // never permission to pass a missing or unfinished event.
    sinkNoiseMm:.004, sineResidual:.001, effectsMs:100, perchToleranceM:1e-6,
    namedDraws:2700, speakerDraws:2700, soundDraws:420, turnDraws:1500,
    bodyDraws:253, walkDraws:75, roostDraws:24,
    actionDraws:8, actionWaitDraws:1500,
    memoryMinMs:4000, memoryMaxMs:15000, memoryDraws:1200,
    helpSearchDraws:1800, helpLeadDraws:52, touchDraws:150
});
