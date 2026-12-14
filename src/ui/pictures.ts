// The pictures on the buttons a child uses (the direction, section 6: "Every button a child uses shows a
// picture and says itself on the first tap"). Plain line drawings on a 48 by 48 grid in the button's own
// colour; their final look comes with the style lock.

const LINE = 'fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"';

export const PICTURES = {
    settings: `<path ${LINE} d="M7 14h7m10 0h17M7 34h17m10 0h7"/><circle ${LINE} cx="19" cy="14" r="5"/><circle ${LINE} cx="29" cy="34" r="5"/>`,
    /** Three short bars: the menu. */
    menu: `<path ${LINE} d="M11 15h26M11 24h26M11 33h26"/>`,
    /** A play triangle: keep playing. */
    resume: '<path d="M17 11l20 13-20 13z" fill="currentColor"/>',
    /** A speaker with its waves; a slash over it when the sound is off. */
    sound: '<path d="M9 19h7l9-7v24l-9-7H9z" fill="currentColor"/>'
        + `<path class="aw-on-only" ${LINE} d="M30 18c2.6 3.4 2.6 8.6 0 12M34.5 14c4.8 5.8 4.8 14.2 0 20"/>`
        + `<path class="aw-off-only" ${LINE} d="M7 8l34 32"/>`,
    /** Two notes joined by a beam: music. */
    music: `<path ${LINE} d="M17 35V13l22-5v22"/><path d="M17 13l22-5v6l-22 5z" fill="currentColor"/>`
        + '<ellipse cx="12.5" cy="35.5" rx="5.6" ry="4.4" transform="rotate(-18 12.5 35.5)" fill="currentColor"/>'
        + '<ellipse cx="34.5" cy="30.5" rx="5.6" ry="4.4" transform="rotate(-18 34.5 30.5)" fill="currentColor"/>',
    /** A face in profile with sound coming from its mouth: voices. */
    voices: `<path ${LINE} d="M24 39c-7 0-12-6-12-14 0-8 5-15 13-15 6 0 10 4 10 9l3 6-3 1v4c0 3-2 5-5 5h-3"/>`
        + `<path ${LINE} d="M41 21c1.5 2 1.5 5 0 7"/>`,
    /** A bell with a ring round it: sounds. */
    sounds: `<path ${LINE} d="M14 32V22a10 10 0 0 1 20 0v10l3 4H11z"/><path ${LINE} d="M21 39a3 3 0 0 0 6 0"/>`,
    /** A speech bubble with lines of words; a slash over it when the captions are off. */
    captions: `<path ${LINE} d="M8 11h32a3 3 0 0 1 3 3v17a3 3 0 0 1-3 3H22l-8 7v-7H8a3 3 0 0 1-3-3V14a3 3 0 0 1 3-3z"/>`
        + `<path class="aw-on-only" ${LINE} d="M13 19h22M13 26h14"/>`
        + `<path class="aw-off-only" ${LINE} d="M7 6l34 34"/>`,
    /** A speaker beside three lines of words: reading aloud. */
    readAloud: '<path d="M6 19h6l8-6v22l-8-6H6z" fill="currentColor"/>' + `<path ${LINE} d="M26 15h15M26 24h15M26 33h10"/>`,
    /** A big and a small letter A: bigger captions. */
    bigger: `<path ${LINE} d="M6 38l10-26 10 26M9.5 29h13"/><path ${LINE} d="M29 38l6.5-16 6.5 16M31.2 32.5h8.6"/>`,
    /** Four corners pointing out: full screen. */
    fullScreen: `<path ${LINE} d="M8 18V8h10M30 8h10v10M40 30v10H30M18 40H8V30"/>`,
    /** A flag on firm ground: back to safe ground. */
    safeSpot: `<path ${LINE} d="M16 40V8"/><path d="M16 9h20l-5 7 5 7H16z" fill="currentColor"/><path ${LINE} d="M8 40h32"/>`,
    /** An open door with an arrow out: quit. */
    quit: `<path ${LINE} d="M27 8H12v32h15M21 24h20M34 17l7 7-7 7"/>`,
    /** A padlock: for grown-ups. */
    lock: `<rect x="11" y="21" width="26" height="19" rx="3" fill="currentColor"/><path ${LINE} d="M16 21v-6a8 8 0 0 1 16 0v6"/>`,
    /** An X: close. */
    close: `<path ${LINE} d="M13 13l22 22M35 13L13 35"/>`
} as const;

export type PictureId = keyof typeof PICTURES;
