/**
 * Lines as data, the rules data the checker reads, and its reports.
 * Mirrors *.schema.json (test/schema.test.ts keeps them in step).
 *
 * Numbers are never typed in a line: a slot such as "{start}" names a MathCore item
 * field, and "{firstHop..sum}" counts from one field to another ("7, 8, 9"). The game
 * fills slots from the real item at play time.
 */

// ---- Lines (lines.schema.json) ----

/** A level id from the level table: "picture", "firstWords", "early", "reader", and later "fluent", "advanced". */
export type LevelId = string;

/** One caption (screen), or one per screen in order. */
export type Captions = string | readonly string[];

/** A line at one text level. */
export interface TextLevel {
  readonly text: Captions;
  /** Words in this level's text that carry an icon (allowed at every level). */
  readonly icons?: readonly string[];
  /** Words above this level's lists that the writer declares: allowed, and reported as notes. */
  readonly declared?: readonly string[];
  readonly note?: string;
}

/** A slot naming one item field, such as "{start}". */
export type Slot = string;

export type PictureElement =
  | { readonly numeral: Slot; readonly on?: string }
  | { readonly group: string; readonly count: Slot; readonly label?: Slot; readonly state?: string; readonly on?: string }
  | { readonly icon: string; readonly state?: string; readonly on?: string }
  | { readonly symbol: string; readonly on?: string }
  /** Numerals that count themselves, from `from` (default 1) up to `to`. */
  | { readonly countRun: { readonly from?: Slot; readonly to: Slot }; readonly icon?: string; readonly on?: string };

export interface PictureFrame {
  readonly show: readonly PictureElement[];
  /** The voiced level's caption (1-based) this frame shows with. */
  readonly with?: number;
  /** For artists and reviewers; never shown to the child. */
  readonly note?: string;
}

/** What a picture level shows, frame by frame, while the voiced level's recording plays. */
export interface PictureLevel {
  readonly strip: readonly PictureFrame[];
  readonly note?: string;
}

export type LevelEntry = TextLevel | PictureLevel;

/** The MathCore item a line takes its numbers from. */
export interface ItemRef {
  /** MathCore template, such as "TEN". */
  readonly template: string;
  /** MathCore mode, such as "complete-ten". */
  readonly mode: string;
  /** The item fields (item.numbers keys) this line uses, by name. Every number in the line is one of these. */
  readonly fields: readonly string[];
  /** The MathCore spec parameters the line is used with, such as {"start": [5, 9]}. Settles which fields every item has. */
  readonly spec?: Readonly<Record<string, unknown>>;
  /** Example values, for the lens, rendering and review only. */
  readonly example?: Readonly<Record<string, number>>;
}

/** What never changes between levels, as the line records it. */
export interface Invariants {
  /** The item fields every text level shows. Left out: every text level must show the same ones. */
  readonly numbers?: readonly string[];
  /** The field the child finds. */
  readonly unknown?: string;
  readonly op?: "+" | "-" | "−";
  /** Such as "add-to" or "put-together". */
  readonly situation?: string;
  readonly answerForm?: "number" | "sentence" | "groups";
  /** The short question, word for word at every text level; or one wording per level where a concept keeps levelled questions. */
  readonly question?: string | Readonly<Record<LevelId, string>>;
  readonly names?: readonly string[];
  /** The counted noun (or nouns). */
  readonly noun?: string | readonly string[];
  /** Math words already taught that this line uses at every level. */
  readonly mathWords?: readonly string[];
  /** Story events, for reviewers and the cold solve; not checked here. */
  readonly events?: readonly string[];
}

export interface VoiceClip {
  readonly clip?: string;
  readonly alignment?: string | Readonly<Record<string, unknown>>;
  readonly voiceId?: string;
  readonly model?: string;
  readonly hash?: string;
}

export interface Line {
  readonly id: string;
  /** Marks made-up sample lines (test fixtures), never game content. */
  readonly sample?: boolean;
  readonly speaker: string;
  /** What the line does, such as "story", "ask", "worked", "together", "help", "right" or "read-first". */
  readonly intent: string;
  /** Lines in one scene share a readability score. */
  readonly scene?: string;
  readonly item?: ItemRef;
  readonly invariants?: Invariants;
  /** The line written at each level. */
  readonly levels?: Readonly<Record<LevelId, LevelEntry>>;
  /** One text for every text level that has no entry of its own (a line short enough for all of them). */
  readonly everyLevel?: TextLevel;
  /** Words that carry an icon at every level of this line. */
  readonly icons?: readonly string[];
  /** Number words that are not numbers here, such as "one" in "this one". */
  readonly notNumbers?: readonly string[];
  /**
   * Marks the script keeps as written although a rule flags them: "..." (an ellipsis the writer meant) or a
   * typed number such as "10". Each is reported as a note (as-written), never an error. The line's note says why.
   */
  readonly asWritten?: readonly string[];
  /** The script's minute for the line, such as "2:35". */
  readonly minute?: string;
  readonly voice?: Readonly<Record<LevelId, VoiceClip>>;
  /** Results of later checks (cold solve, listen-back), kept with the line. */
  readonly checks?: Readonly<Record<string, unknown>>;
  readonly note?: string;
}

export interface LinesFile {
  readonly sample?: boolean;
  readonly note?: string;
  readonly lines: readonly Line[];
}

// ---- The level table (levels.json, levels.schema.json) ----

export type Severity = "error" | "warning" | "info";

export interface Readability {
  readonly formula: "spache" | "flesch-kincaid";
  readonly min: number;
  readonly max: number;
  readonly per: "scene";
}

export interface LevelRule {
  readonly id: LevelId;
  readonly name: string;
  /** The grown-up's answer to "Does your child read yet?". */
  readonly answer?: string;
  /** Other names the concepts use for this level. */
  readonly aliases?: readonly string[];
  /** "picture": nothing to read; "text": captions to read. */
  readonly kind: "picture" | "text";
  readonly active: boolean;
  readonly onScreen?: string;
  /** The learning design's Words column, for people; words.json implements it. */
  readonly words?: string;
  /** For a picture level: the text level whose recording it plays. */
  readonly voiceFrom?: LevelId;
  readonly maxSentencesPerCaption?: number;
  readonly maxWordsPerSentence?: number;
  readonly readability?: Readability;
  readonly note?: string;
}

export type EveryLevelKind = "names" | "icons" | "mathWords" | "declared";

export interface LevelTable {
  readonly source?: string;
  readonly cumulative: boolean;
  readonly levels: readonly LevelRule[];
  /** Kinds of words allowed at every level. */
  readonly everyLevel: readonly EveryLevelKind[];
  /** Math symbols, never words. */
  readonly symbols: readonly string[];
  readonly story: {
    readonly intents: readonly string[];
    readonly symbols: readonly string[];
    readonly symbolWords: readonly string[];
    readonly answer: boolean;
  };
  readonly readFirst: { readonly intents: readonly string[]; readonly minWords: number; readonly maxWords: number };
  readonly numberWords: readonly string[];
  readonly sentences: { readonly danglingEnds: readonly string[] };
  readonly severity: Readonly<Record<string, Severity>>;
}

// ---- Word data (words.json, words.schema.json) ----

export type Ending = "s" | "es" | "ed" | "ing" | "er" | "est" | "ly";

export interface LevelWordsSpec {
  readonly standsFor?: string;
  readonly lists: readonly string[];
  readonly patterns?: readonly string[];
  /** Word endings this level adds, such as "s" (sits) or "ing" (hiding). */
  readonly endings?: readonly Ending[];
}

export interface WordList {
  readonly note?: string;
  readonly words: readonly string[];
}

export interface WordPattern {
  readonly note?: string;
  /** A regular expression a lowercase word must match. */
  readonly regex: string;
  /** Words that match but do not follow the pattern. */
  readonly exceptions?: readonly string[];
}

export interface WordData {
  readonly starter?: boolean;
  readonly verified?: boolean;
  readonly note?: string;
  readonly levels: Readonly<Record<LevelId, LevelWordsSpec>>;
  readonly lists: Readonly<Record<string, WordList>>;
  readonly patterns?: Readonly<Record<string, WordPattern>>;
}

// ---- MathCore item fields (items.json, items.schema.json) ----

/** A spec parameter's condition: a [min, max] range for a number parameter, or the values allowed for a choice. */
export type Condition = readonly [number, number] | readonly string[];

export interface ModePart {
  readonly when?: Readonly<Record<string, Condition>>;
  readonly fields: readonly string[];
  /** The fields that hold the answer (or its unknown) when this part applies. */
  readonly answer?: readonly string[];
  readonly answerForm?: "number" | "sentence" | "groups";
  readonly op?: "+" | "−";
  readonly situation?: string;
}

export interface ModeParam {
  /** MathCore's default when the spec leaves the parameter out: a number, a [min, max], a value or values. */
  readonly default?: number | readonly [number, number] | string | readonly string[];
  /** A choice parameter's values. */
  readonly values?: readonly string[];
  /** The spec key that gives several values at once ("kinds" for "kind"). */
  readonly plural?: string;
}

export interface ModeFields {
  readonly skills?: readonly string[];
  readonly params?: Readonly<Record<string, ModeParam>>;
  readonly parts: readonly ModePart[];
}

export interface ItemTable {
  readonly source?: string;
  /** Numbers a line may name that are not item numbers, with what fills them. None by default. */
  readonly extraFields?: Readonly<Record<string, string>>;
  /** By "TEMPLATE/mode". */
  readonly modes: Readonly<Record<string, ModeFields>>;
}

// ---- Per game (game.schema.json). Every part is optional. ----

export interface GameConfig {
  readonly sample?: boolean;
  readonly note?: string;
  /** The levels this game plays, by id (for example without "firstWords" if three levels are chosen). */
  readonly levels?: readonly LevelId[];
  /** Who may speak a line. */
  readonly speakers?: readonly string[];
  /** Line intents in use. */
  readonly intents?: readonly string[];
  /** Character and place names, allowed at every level. Case matters. */
  readonly names?: readonly string[];
  /** Words that carry an icon wherever they appear. */
  readonly icons?: readonly string[];
  /** Math words and phrases already taught, allowed at every level. */
  readonly mathWords?: readonly string[];
  /** Symbols the game has taught, which text and picture strips may show (stories never show +, −, = or a box). */
  readonly taughtSymbols?: readonly string[];
  /** Picture ids the Picture level can draw. */
  readonly pictures?: readonly string[];
  /** Words to add to word lists, by list name (for example "taught-phonics"). */
  readonly words?: Readonly<Record<string, readonly string[]>>;
  /** The Spache familiar-word list. Without it, readability is reported as not run. */
  readonly spacheWords?: readonly string[];
}

// ---- Reports ----

export interface Finding {
  readonly rule: string;
  readonly severity: Severity;
  readonly message: string;
  readonly line?: string;
  readonly level?: LevelId;
  /** 1-based caption (screen). */
  readonly caption?: number;
  /** 1-based sentence within the caption. */
  readonly sentence?: number;
  /** 1-based picture-strip frame. */
  readonly frame?: number;
  readonly word?: string;
  readonly scene?: string;
  readonly file?: string;
  /** Where in the file, for schema findings, such as "lines[2].levels.early.text". */
  readonly path?: string;
}

export interface LineReport {
  readonly id: string;
  readonly file?: string;
  readonly sample: boolean;
  /** Findings about the whole line. */
  readonly general: readonly Finding[];
  /** Findings about one level, by level id. */
  readonly levels: Readonly<Record<LevelId, readonly Finding[]>>;
  readonly errors: number;
  readonly warnings: number;
  readonly infos: number;
}

export interface LevelSummary {
  readonly level: LevelId;
  readonly name: string;
  readonly played: boolean;
  /** Lines with something to show at this level. */
  readonly lines: number;
  readonly errors: number;
  readonly warnings: number;
  readonly infos: number;
}

export interface SceneReadability {
  readonly scene: string;
  readonly level: LevelId;
  readonly formula: Readability["formula"];
  readonly grade: number;
  readonly words: number;
  readonly sentences: number;
  /** Spache: distinct unfamiliar words. Flesch-Kincaid: syllables. */
  readonly count: number;
  readonly min: number;
  readonly max: number;
}

export interface Report {
  readonly lines: readonly LineReport[];
  readonly levels: readonly LevelSummary[];
  readonly scenes: readonly SceneReadability[];
  /** Findings not about one line (readability per scene, files that are not lines files). */
  readonly other: readonly Finding[];
  /** Every finding, flat. */
  readonly findings: readonly Finding[];
  readonly errors: number;
  readonly warnings: number;
  readonly infos: number;
  readonly ok: boolean;
}
