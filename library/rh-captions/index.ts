// Lines, their checker, reading levels, caption planning and speech on the game clock.
// These exports work without an engine or the DOM. Import card.ts or browser-voice.ts directly
// for the page's caption card or offline word speech.
export * from '../rh-reading-lines/index.ts';
export { READING_LEVELS, isReadingLevel, type ReadingLevel } from '../rh-reading-lines/reading-levels.ts';
export { LEVEL_TABLE, createLineLibrary, type LineLibrary } from './library.ts';
export {
    PACE, alignWords, numberWords, pictureFrames, planCaption, positionAt, sameWordKey, captionTokens, voicedLevel,
    type CaptionPlan, type CaptionScreen, type CaptionToken, type PictureElementView, type PictureFrameView, type Values
} from './plan.ts';
export { createReadingSpeaker, type ReadingSpeaker, type ReadingSpeakerOptions, type ReadingState, type SaidLine } from './speaker.ts';
export { namedLine } from './names.ts';
export { CAPTION_PREFIX, CHILD_SPEAKER, captionName, captionNamesFrom, childName } from './who.ts';
export { SILENT_VOICE, type LineVoice, type VoiceSource } from './voice.ts';
export { CARD_COLOURS, CARD_FONT, contrast, luminance } from './palette.ts';
