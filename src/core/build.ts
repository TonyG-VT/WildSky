// Which copy of the game this is: written into the page at build time (vite.config.ts), so every film,
// report and the grown-up page can name it (the direction, section 8: "It also shows which copy of the
// demo this is"). Engine-free and page-free.

declare const __AW_BUILD__: { readonly copy: string; readonly commit: string; readonly version: string };

export interface BuildInfo {
    /** The copy's name ("Copy A"), or "working copy" for a build that wasn't frozen as one. */
    readonly copy: string;
    /** The source commit it was built from (8 characters). */
    readonly commit: string;
    /** package.json's version. */
    readonly version: string;
}

export const BUILD: BuildInfo = Object.freeze({ copy: __AW_BUILD__.copy, commit: __AW_BUILD__.commit, version: __AW_BUILD__.version });

/** The copy as one line, for the grown-up page and reports: "Copy A (3f2a91c0)". */
export function buildLabel(build: BuildInfo = BUILD): string {
    return `${build.copy} (${build.commit})`;
}
