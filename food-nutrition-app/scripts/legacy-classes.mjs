#!/usr/bin/env node
// Which pre-redesign classes (the `@layer legacy` block in app/globals.css) are still used,
// and where. Page work moves files off them; once a class is used nowhere, the foundation
// deletes it from globals.css. docs/design/COMPONENTS.md explains.
//
//   node scripts/legacy-classes.mjs            # file -> legacy classes it still uses
//   node scripts/legacy-classes.mjs --classes  # class -> files that use it
//   node scripts/legacy-classes.mjs --unused   # classes nothing uses (safe to delete)
//
// It matches words inside string literals, so a word that is also used for something else
// ('row', 'main', 'select') can show up where no class is: check before deleting by hand.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const css = readFileSync(path.join(root, 'app/globals.css'), 'utf8');
const legacy = css.slice(css.indexOf('@layer legacy {'));
const classes = [...new Set([...legacy.matchAll(/\.([a-zA-Z][\w-]*)/g)].map(m => m[1]))].sort();

const files = [];
const walk = dir => {
    for (const name of readdirSync(dir)) {
        const full = path.join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.(tsx?|jsx?)$/.test(name) && !/\.test\./.test(name)) files.push(full);
    }
};
for (const dir of ['app', 'components', 'hooks']) walk(path.join(root, dir));

const words = new Map();
for (const file of files) {
    const source = readFileSync(file, 'utf8');
    const set = new Set();
    for (const m of source.matchAll(/(['"`])((?:(?!\1)[^\\\n]|\\.)*)\1/g)) for (const w of m[2].split(/[\s{}$]+/)) set.add(w);
    words.set(path.relative(root, file), set);
}

const usedBy = new Map(classes.map(c => [c, [...words].filter(([, set]) => set.has(c)).map(([f]) => f)]));
const mode = process.argv[2];
if (mode === '--unused') {
    console.log(classes.filter(c => usedBy.get(c).length === 0).join('\n'));
} else if (mode === '--classes') {
    for (const [c, fs] of usedBy) console.log(`${c}: ${fs.join(' ') || '(unused)'}`);
} else {
    const byFile = new Map();
    for (const [c, fs] of usedBy) for (const f of fs) byFile.set(f, [...(byFile.get(f) ?? []), c]);
    for (const f of [...byFile.keys()].sort()) console.log(`${f}: ${byFile.get(f).join(' ')}`);
}
