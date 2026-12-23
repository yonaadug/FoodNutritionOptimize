#!/usr/bin/env node
// Which pre-redesign classes (the `@layer legacy` block in app/globals.css) are still used,
// and where. Page work moves files off them; once a class is used nowhere, the foundation
// deletes it from globals.css. docs/design/COMPONENTS.md explains.
//
//   node scripts/legacy-classes.mjs            # file -> legacy classes it still uses
//   node scripts/legacy-classes.mjs --classes  # class -> files that use it
//   node scripts/legacy-classes.mjs --unused   # classes nothing uses (safe to delete)
//
// Only class lists count: className="..." / class="...", the strings inside a
// className={...} expression, and the strings passed to cn(), clsx() or cva(). So
// variant="secondary", scope="row" or a word in a sentence isn't a use.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const css = readFileSync(path.join(root, 'app/globals.css'), 'utf8');
const at = css.indexOf('@layer legacy {');
if (at < 0) {
    // All gone (2026-12): every page is on Tailwind. Kept for the next time old classes need tracking.
    console.log('app/globals.css has no @layer legacy block: no pre-redesign classes are left.');
    process.exit(0);
}
const legacy = css.slice(at);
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

/** The text from `open` (an index just past an opening bracket) to its matching closer. */
function balanced(source, open, pair) {
    let depth = 1;
    for (let i = open; i < source.length; i++) {
        const c = source[i];
        if (c === '"' || c === "'" || c === '`') { // skip a string
            for (i++; i < source.length && source[i] !== c; i++) if (source[i] === '\\') i++;
        } else if (c === pair[0]) depth++;
        else if (c === pair[1] && --depth === 0) return source.slice(open, i);
    }
    return source.slice(open);
}

/** Words of every string literal (template literals without their ${...} parts) in an expression. */
function stringWords(expr) {
    const out = [];
    for (const m of expr.matchAll(/(['"`])((?:(?!\1)[^\\]|\\.)*)\1/g)) {
        // A value in an object or a comparison ({ variant: 'secondary' }, x === 'row') isn't a class list.
        if (/(?:(?:^|[{,(\s])[A-Za-z_$][\w$]*\s*:|[=!]=?=?|\bcase)\s*$/.test(expr.slice(0, m.index))) continue;
        const text = m[1] === '`' ? m[2].replace(/\$\{[^}]*\}/g, ' ') : m[2];
        out.push(...text.split(/\s+/));
    }
    return out;
}

function classWords(source) {
    const words = new Set();
    const add = list => { for (const w of list) if (w) words.add(w); };
    for (const m of source.matchAll(/\bclass(?:Name)?=(["'])([^"']*)\1/g)) add(m[2].split(/\s+/));
    for (const m of source.matchAll(/\bclass(?:Name)?=\{/g)) add(stringWords(balanced(source, m.index + m[0].length, '{}')));
    for (const m of source.matchAll(/\b(?:cn|clsx|cva)\(/g)) add(stringWords(balanced(source, m.index + m[0].length, '()')));
    return words;
}

const words = new Map(files.map(f => [path.relative(root, f), classWords(readFileSync(f, 'utf8'))]));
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
