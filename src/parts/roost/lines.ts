import { LEVEL_TABLE } from '../../../library/rh-captions/library.ts';
import { numberWords, planCaption } from '../../../library/rh-captions/plan.ts';
import { childName } from '../../../library/rh-captions/who.ts';
import { isClockCancelled } from '../../../library/rh-game-clock/index.ts';
import screen from '../../../content/voice/screen/index.json';
import story from '../../../content/voice/story/index.json';
import type { SaidLine } from '../../captions/speaker.ts';
import { BAKERY_LINES } from '../bakery-1/lines.ts';
import type { Shell } from '../../game/shell.ts';
import type { IndexedClip, VoiceIndex } from '../../audio/voice-index.ts';
import local from './voices/index.json';

// 9 Dec script with the saved edits and the reviewed cues from the play order.
// Keep the speakers, numbers and exact words together. The first wording is the
// script row. Later entries rotate within that same event. T08 is gesture only.
// The cover stays down during 4.42, so its uncovering alternatives are held.
type Speaker = 'rafi' | 'tassel' | 'boy' | 'plum' | 'orin' | 'bea';
export const script: Readonly<Record<string, readonly [Speaker, string, ...string[]]>> = {
    '4.01': ['rafi', "Hey you! Over here! Come check out my roost."],
    '4.02': ['tassel', "Something's growling."],
    '4.03': ['rafi', "Ha! That's snoring. This one slept right through the whole thing. I'm Rafi by the way!"],
    '4.04': ['rafi', "These ones held on! But the wind came before I could write them on my board."],
    '4.05': ['rafi', "Can you count them with me?"],
    '4.06': ['boy', "{N}."],
    '4.07': ['rafi', "So how many do I write? Ring the bell for that many!"],
    '4.08': ['boy', "{N}?"],
    '4.09': ['boy', "{N}!"],
    '4.10': ['rafi', "{N}! Thanks."],
    '4.11': ['rafi', "Whoa, that's way too many! Let's start again from the first one.",
        "Hey, that's a lot of taps! Start again from the first one?",
        "Hang on, there aren't that many! Try again from the first.",
        "You went round and round! Start again from this one.",
        "Too many taps! Each one only gets one turn. Again from the first?",
        "Wait, they're getting dizzy! Start again, one each.",
        "Oops, that count went on and on. Back to the first one.",
        "They only need one turn each! Start again from the beginning."],
    '4.12': ['rafi', "That's everybody who held on. Will you help me get the rest home? I have to stay here, in case one comes back by itself."],
    '4.13': ['boy', "Where should I look?"],
    '4.14': ['boy', "What do they look like?"],
    '4.15': ['boy', "I'll find them all!"],
    '4.16': ['rafi', "I don't know!? You should listen for them. They're pretty noisy when they're having fun."],
    '4.17': ['rafi', "They're all different! But every one folds up into a block, like these."],
    '4.18': ['rafi', "All of them? Some of them are really good at hiding, so keep your eyes open."],
    '4.19': ['rafi', "You got them off Plum's roof! How did they even get up there?"],
    '4.20': ['rafi', "It was in the barrel? So that's what was banging around!"],
    '4.21': ['rafi', "So that's where they went. Just look at how dirty they got, grass seeds all over them!"],
    '4.22': ['rafi', "Watch. My board says how many."],
    '4.23': ['rafi', "{N}."],
    '4.24': ['rafi', "So that's {n} home now."],
    '4.25': ['rafi', "Your turn! Start from my board.",
        "Now you try. Start where my board says.",
        "The rest are yours. My board first, then count them.",
        "Go on, they're waiting for you. My board, then the next one.",
        "You go now. Start where I stopped.",
        "I'll hold the chalk. You start at my board and count them.",
        "See my board? That's where you start. Go!",
        "You count now. Tap my board, then each of them."],
    '4.26': ['boy', "{N}."],
    '4.27': ['rafi', "Oops! Somebody's already parked there.",
        "Hey, that pad's taken!",
        "Bonk! No room on that one.",
        "They both want the same pad!",
        "Whoa! That one's full already.",
        "Squished! That spot has somebody on it.",
        "Back you come. Somebody got there first.",
        "Oof! That pad only fits one."],
    '4.28': ['rafi', "Look, it went right past an empty pad!",
        "There's a gap! That pad got left out.",
        "It won't sit there. See the empty one it went past?",
        "Hmm. It skipped one.",
        "It's looking back at that empty pad.",
        "Uh oh. There's a hole in the row.",
        "Back it comes. It doesn't like leaving a space.",
        "See that empty one glowing? It went right past it."],
    '4.29': ['rafi', "There's no pad for that one!",
        "Uh oh. It ran out of pads.",
        "Nowhere to land. There aren't any more pads!",
        "It went looking for a pad that isn't there.",
        "No more pads up there. Back it comes.",
        "Whoa. I've run out of pads!",
        "Whoops. There's no pad with that number.",
        "It's got nowhere to sit!"],
    '4.30': ['rafi', "Not again. That windmill! Stay put, you lot."],
    '4.31': ['rafi', "Did you hear that? Something bumped under the cover.",
        "Somebody under there just got bonked!",
        "The cover jumped! There's somebody on that pad already.",
        "Bump! That one under there is taken.",
        "Hey! Who's wriggling under my cover?",
        "That was a bonk. There's no room under there.",
        "Uh oh. It hit somebody I can't even see.",
        "That squeak means somebody's on that pad."],
    '4.32': ['rafi', "Oh no, it's doing it again. Hold on, guys!"],
    '4.33': ['rafi', "Those two just want to watch. Leave them, they're all right there."],
    '4.34': ['rafi', "These two won't stand still! Let's try the bells. Five under the cover, one on pad six. How many will be home when these two park?"],
    '4.35': ['boy', "{N}?"],
    '4.36': ['boy', "{N}!"],
    '4.37': ['rafi', "They're all up! Every one landed.",
        "Yes! Every one in the line went up.",
        "Look at that. Nobody left in the line!",
        "All up! That matches my board.",
        "One ring each. That did it!",
        "They all went up! Not one left over.",
        "Everybody in the line is home!",
        "Up they went, all of them. Just enough rings."],
    '4.38': ['rafi', "Somebody's still down there.",
        "Look, there's still somebody waiting on the ground.",
        "The bells stopped too soon. They're not all up.",
        "Not everybody got a ring. See?",
        "Aw. Somebody's still looking up at an empty pad.",
        "Still somebody down here.",
        "The ringing stopped, and they're not all up.",
        "Not everybody got called."],
    '4.39': ['rafi', "Nobody came for that one.",
        "That chime was for nobody!",
        "Hear that last bell? Nobody hopped.",
        "Huh. An empty ring. Who was that for?",
        "It's calling somebody who isn't here.",
        "Too many rings. Nobody's left to come.",
        "Aw. Nobody came for the last one.",
        "That bell rang, but there's nobody for it."],
    '4.40': ['rafi', "Nobody new came up. Those ones are home already.",
        "No one came? Oh. Those pads are full already.",
        "Nobody moved. And these ones are still waiting.",
        "Huh. Nobody new. Those ones are home already.",
        "Oops, nobody hopped up. Those pads already have somebody.",
        "Nothing happened! The ones in the line still need a ring.",
        "Hmm. The ones in the line didn't get called.",
        "Oh. That number didn't call anybody new."],
    '4.41': ['rafi', "Those are the ones at home. These ones need numbers too.",
        "That's who's home. Now what about the ones in the line?",
        "So that's home. The new ones haven't had a number yet.",
        "So the ones at home are done. These ones still need a number each.",
        "They're done. Now keep counting from there.",
        "Okay, that's everybody up there. Don't forget the ones down here.",
        "Those are in. These ones come after.",
        "That's how many are home. The ones in the line come next."],
    '4.42': ['rafi', "Look, here they are. How many will be home when these are up too?",
        "Try the bells again?",
        "Have another go. How many will be home?",
        "The line's still waiting. Have another go?"],
    '4.43': ['rafi', "That time every one of them landed!",
        "There! No bumps, and everybody's up.",
        "You tried again, and now they've all got a pad.",
        "That did it! Look at them all sitting there.",
        "They all went up that time!",
        "This time nobody had to come back.",
        "You fixed it! They're all sitting down.",
        "Now they've each got their own pad."],
    '4.44': ['rafi', "It's stopped! Come on, you two. Back in line."],
    '4.45': ['rafi', "Now these two. How many will be home when they're up?"],
    '4.46': ['rafi', "Ten! That's the big bell! They're all home!"],
    '4.47': ['rafi', "Cover off. I want to see them all. You climbed right up on Plum's roof for them! I'd never have thought to look in that barrel."],
    '4.48': ['rafi', "You said you'd help me look. And you did, thank you!"],
    '4.49': ['rafi', "You asked how many I lost. It was seven! And they're all back now."],
    '4.50': ['rafi', "You asked where they went. Now we know where they like to hide!"],
    '4.51': ['rafi', "Hold still. I'm drawing you."],
    '4.52': ['rafi', "Look! That's you, climbing. I'm keeping it forever."],
    '4.53': ['boy', "That's me!"],
    '4.54': ['boy', "That doesn't look like me!"],
    '4.55': ['boy', "Is Tassel in it?"],
    '4.56': ['rafi', "It is you! Now my Gearlings won't forget who found them."],
    '4.57': ['rafi', "It does too! Look, that's your hair, I'm a good artist!"],
    '4.58': ['rafi', "That squiggle there. That's Tassel."],
    '4.59': ['tassel', "I'm a little squiggle! Who knew!?"],
    '4.60': ['rafi', "Here, take my whistle. At the bridge, give it a blow. That's how you tell our friend to start the belt."],
    '4.61': ['rafi', "Take some up to Mara. They love to work!"],
    '4.62': ['tassel', "That thread's gone dark. Is it asleep?"],
    '4.63': ['rafi', "No. It's dark because the windmill's broken. Plum's oven won't warm up till that's fixed."],
    '4.64': ['rafi', "Mara's been trying all morning. But now she's got you."],
    '4.T01': ['tassel', "Ooh, look at this!",
        "Over here! See?",
        "What about this?",
        "Psst!",
        "Hey! Over by me.",
        "Ooh. What's this?",
        "Look where I am!",
        "Come and see what I found!"],
    '4.T02': ['tassel', "How many are still out?",
        "See the empty pads?",
        "Who's still missing?"],
    '4.T03': ['tassel', "Where does the counting start?",
        "Do we start at the beginning?",
        "Some are home already, right?",
        "Who gets the next number?",
        "What number comes next?"],
    '4.T04': ['tassel', "What's on Rafi's board?",
        "How many are home already?",
        "Who's up there already?",
        "What does the board say?"],
    '4.T05': ['tassel', "What about under the cover?",
        "Do the hidden ones count?",
        "Wait. Who's under there?",
        "How many under the cover?",
        "And the ones you can see?"],
    '4.T06': ['tassel', "Did somebody get counted again?",
        "Did anybody get an extra turn?"],
    '4.T07': ['tassel', "Did everyone get a turn?",
        "Was anybody skipped?"],
    '4.T08': ['tassel', ""],
    '4.T09': ['tassel', "Start here.",
        "Here! Start right here.",
        "This is where you start."],
    '4.T10': ['tassel', "Now this Gearling.",
        "This Gearling's next!",
        "Just this Gearling, for now."],
    '4.T11': ['tassel', "This way!",
        "Over there, I think.",
        "Ooh, that way.",
        "Follow my tail.",
        "I hear something that way.",
        "Come on. This way.",
        "Look where I'm pointing.",
        "That way! Probably."],
    '4.T12': ['tassel', "You count. I'll point.",
        "We'll go slowly. This, then this.",
        "I'll show you. You do it.",
        "I'll fly, you follow. Ready?",
        "Let's do it together. Ready?",
        "Watch where I go.",
        "Nice and slow."],
    '5.01': ['plum', "My oven's stone cold! See that thread? It's gone dark. And my buns are waiting to go in."],
    '5.02': ['plum', "Look who's following you! Rafi's been hunting everywhere for those."],
    '5.03': ['plum', "So that's what was thumping on my roof! I thought it was pigeons again!"],
    '3.09': ['orin', "Now that is how a bell should sound."],
    '3.12': ['bea', "Look at that roost. Two perfect rows! Wish my scale would sit still like that."],
    '+0': ['rafi', "Hmmm... Try counting them again, you got this!"],
    '+707': ['rafi', "Remember we have five under here."],
    'wait': ['rafi', "Wait here, you lot. We're still looking for the others."],
    'pending': ['rafi', "The bell's not ringing yet.",
        "Hmm. The bell didn't ring.",
        "It's not ringing. Why isn't it ringing?",
        "Where's the bell? It always rings when I get them all.",
        "Nothing yet. The bell's still quiet.",
        "The bell's waiting for something.",
        "No ring. We're not done.",
        "Still no bell. Listen. Nope."],
    'top': ['tassel', "Start along the top."],
    'bottom': ['tassel', "Now the bottom row.",
        "Down here next!",
        "Keep going along the bottom."],
};

// Match the actor AND the full caption including punctuation. "Three?", "Three!"
// and a counted "Three." are three different takes. A replacement story recording
// wins over the temporary local copy, without a manual renumbering of the script.
const localVoices = local as unknown as VoiceIndex;
const storyVoices = story as unknown as VoiceIndex;
const clips = new Map<string, { key: string; clip: IndexedClip; values: Readonly<Record<string, number>> }>();
const spoken = (who: string, words: string) => who.toLowerCase().replace(/^(you|child)$/, 'boy')
    + '/' + words.replaceAll('’', "'").replaceAll('…', '...').trim();
for (const index of [localVoices, storyVoices]) {
    for (const [key, entry] of Object.entries(index.lines)) {
        const early = entry.levels.early;
        if (!early || typeof early === 'string') continue;
        for (const { f, v } of early.clips) {
            const clip = index.clips[f];
            if (!clip) continue;
            const text = clip.w.map(w => w[0]).join(' ');
            clips.set(spoken(entry.speaker, text), { key, clip, values: v ?? {} });
        }
    }
}

const defaults: Record<string, number> = { '4.10': 3, '4.23': 4, '4.24': 5 };

export function line(id: string, n = defaults[id], variant = 0) {
    const row = script[id];
    if (!row) throw new Error('Unknown roost line ' + id);
    const [speaker, ...forms] = row;
    const take = variant % forms.length;
    const words = forms[take].replace(/\{([Nn])\}/g, (_, slot) => {
        if (!Number.isInteger(n) || n < 1 || n > 10) throw new Error('Missing or invalid number for ' + id);
        const word = numberWords(n);
        return slot === 'N' ? word[0].toUpperCase() + word.slice(1) : word;
    });
    const voice = clips.get(spoken(speaker, words));
    const key = voice?.key ?? ['roost', id.replace('+', 'extra'), take, n].filter(v => v != null).join('.');
    const caption = { id: key, speaker, intent: 'story', everyLevel: { text: words } };
    const seconds = voice?.clip.d ?? (words ? planCaption(caption, 'early', LEVEL_TABLE, {}).duration : 0);
    return { id, words, speaker, seconds, caption, values: voice?.values, recorded: !!voice };
}

const files = import.meta.glob<string>([
    './voices/clips/**/*.ogg', '../../../content/voice/screen/clips/**/*.ogg', '../../../content/voice/story/clips/**/*.ogg'
], { query: '?url', import: 'default', eager: true });

// This join has only screen voices. Preserve them, including their file lookup.
// An expanded shared bank owns its own registration. Never replace it with a
// partial index from this lane.
const registered = new WeakMap<Shell, Set<string>>();
export function registerDialogue(shell: Shell) {
    if (registered.has(shell)) return;
    registered.set(shell, new Set());
    const active = shell.sound.report().voiceIndex.lines;
    if (active !== Object.keys(screen.lines).length) return;
    shell.sound.useVoices({
        index: {
            schema: local.schema,
            lines: { ...local.lines, ...screen.lines, ...story.lines },
            clips: { ...local.clips, ...screen.clips, ...story.clips },
            numbers: { ...local.numbers, ...screen.numbers, ...story.numbers }
        },
        fileUrl: file => files['../../../content/voice/story/' + file]
            ?? files['../../../content/voice/screen/' + file] ?? files['./voices/' + file]
    });
}

type Anchor = (speaker: Speaker) => { x: number; y: number } | null;

/** A visit uses the game's one speaker, clock and caption card. The positioning
 * follows the actual speaking character, including during camera movement. */
export function createDialogue(shell: Shell, anchor: Anchor, onPlum: (id: string, cue: SaidLine) => void) {
    registerDialogue(shell);
    const known = registered.get(shell)!;
    const card = shell.captions.card.element;
    const controller = new AbortController();
    const css = document.createElement('style');
    css.textContent = `
        .aw-caption[data-roost] {
            max-width: min(70vw, 740px);
            left: var(--roost-x, 50vw);
            bottom: var(--roost-y, 75vh);
        }
        .aw-caption[data-roost] .aw-caption-text { font-size: calc(clamp(19px, 1.6vw, 32px) * var(--aw-caption-scale)) }
        .aw-caption[data-roost] .aw-caption-text:not(:has(.aw-caption-who))::before { content: var(--roost-name); font-weight: 800 }
    `;
    document.head.appendChild(css);
    let current: Speaker | null = null;
    function position() {
        if (!current || card.dataset.shown !== 'true') return;
        const here = anchor(current);
        const half = card.offsetWidth / 2 + 12;
        const x = Math.max(half, Math.min(innerWidth - half, here?.x ?? innerWidth / 2));
        const y = Math.max(card.offsetHeight + 12, Math.min(innerHeight - 16, (here?.y ?? innerHeight * .21) - 12));
        card.style.setProperty('--roost-x', Math.round(x) + 'px');
        card.style.setProperty('--roost-y', Math.round(innerHeight - y) + 'px');
    }
    const offTick = shell.clock.on('tick', position);
    function placeAtSpeaker(speaker: Speaker, id: string) {
        current = speaker;
        card.dataset.roost = id;
        const name = speaker === 'boy' ? childName(shell.save.current().name)
            : speaker[0].toUpperCase() + speaker.slice(1);
        card.style.setProperty('--roost-name', JSON.stringify(name ? name + ': ' : ''));
    }
    const offLine = shell.captions.onLine(cue => {
        const greeting = BAKERY_LINES.find(row => row.speaker === 'plum' && row.id === cue.line);
        if (greeting) {
            placeAtSpeaker('plum', greeting.scriptId);
            onPlum(greeting.scriptId, cue);
        }
        position();
    });
    return {
        async say(id: string, n?: number, variant?: number) {
            const { caption, speaker, words, values } = line(id, n, variant);
            if (!words || controller.signal.aborted) return;
            if (!known.has(caption.id)) {
                const issues = shell.captions.add({ lines: [caption] }, 'roost');
                for (const issue of issues) shell.onError(issue);
                known.add(caption.id);
            }
            placeAtSpeaker(speaker, id);
            try {
                await shell.captions.say(caption.id, values, controller.signal);
            } catch (error) {
                if (!controller.signal.aborted && !isClockCancelled(error)) throw error;
            }
        },
        stop() {
            if (controller.signal.aborted) return;
            controller.abort();
            offTick();
            offLine();
            shell.captions.speaker.clear();
            delete card.dataset.roost;
            for (const key of ['--roost-x', '--roost-y', '--roost-name']) card.style.removeProperty(key);
            css.remove();
        }
    };
}
