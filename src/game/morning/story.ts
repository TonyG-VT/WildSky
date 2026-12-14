export interface MorningEntry { position: [number, number, number]; facing: number }
export type StoryMode = 'walk' | 'explore' | 'mill';

/** The story can use the same island for consecutive walks without starting a lesson. */
export interface StoryIsland {
    walk(entry: MorningEntry): Promise<void>;
    hint(text: string): void;
    mill(entry: MorningEntry): Promise<void>;
    explore(): Promise<void>;
}
