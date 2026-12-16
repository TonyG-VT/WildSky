// All values below are new, for the owner to judge. Sample lengths are
// capture budgets, never permission to pass a missing or unfinished event.
export const settings=Object.freeze({
    targetPixels:2, earshotM:6,
    hoverMm:4.166, sinkNoiseMm:.004, freezeMs:500, sineResidual:.001,
    effectsMs:100, perchToleranceM:1e-6,
    // Permit only the entry transition from src/captions/card.css.
    captionEntryMs:220, captionEntryPx:12,
    namedDraws:2700, speakerDraws:2700, soundDraws:420, turnDraws:1500,
    bodyDraws:253, walkDraws:75, roostDraws:24,
    actionDraws:8, actionWaitDraws:1500,
    memoryMinMs:4000, memoryMaxMs:15000, memoryDraws:1200,
    helpSearchDraws:1800, helpLeadDraws:52, touchDraws:150
});
