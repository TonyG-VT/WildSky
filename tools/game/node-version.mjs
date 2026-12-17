// The gate runs on Node 22. Every new zsh (heavy.zsh too) reads ~/.zshenv, which puts ~/.local/bin and its
// Node 24 first, and on Node 24 test/sky/times.test.ts fails by one last digit with nothing saying why.
// So the gate checks its own Node first. Put the fnm default (Node 22) first in PATH right after heavy.zsh:
//   heavy.zsh /usr/bin/env PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH" npm run gate
import { pathToFileURL } from 'node:url';

export const wanted = '22';

export function nodeProblem(version) {
    if (version.split('.')[0] === wanted) return null;
    return `gate: this is Node ${version}; the gate runs on Node ${wanted}. Put the fnm default (Node ${wanted}) `
        + 'first in PATH, right after heavy.zsh.';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const problem = nodeProblem(process.versions.node);
    if (problem) {
        console.error(problem);
        process.exit(1);
    }
    console.log(`node ${process.versions.node}`);
}
