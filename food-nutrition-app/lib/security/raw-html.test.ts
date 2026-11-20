import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

/**
 * Nothing a person or the AI wrote may be rendered as HTML: React escapes text, and the
 * only raw HTML on the site is two fixed inline scripts written in the source. The CSP
 * allows inline scripts (lib/security/headers.cjs says why), so this test is what keeps
 * that safe: a new raw-HTML sink fails the build until someone looks at it.
 */

const ROOT = process.cwd();
const DIRS = ['app', 'components', 'hooks', 'lib'];
const SINKS = /dangerouslySetInnerHTML|\.innerHTML\s*=|\.outerHTML\s*=|insertAdjacentHTML|document\.write\(|createContextualFragment/;
/** The reviewed uses, and why each is safe. */
const ALLOWED: Record<string, string> = {
    'app/layout.tsx': 'the theme script, a string constant in the file',
    'components/ui/InlineScript.tsx': 'renders the html prop; every caller must pass a string constant (checked below)',
};

function sourceFiles(dir: string): string[] {
    const out: string[] = [];
    for (const name of readdirSync(dir)) {
        if (name === 'node_modules' || name.startsWith('.')) continue;
        const full = path.join(dir, name);
        if (statSync(full).isDirectory()) out.push(...sourceFiles(full));
        else if (/\.(ts|tsx|js|jsx|mjs)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(full);
    }
    return out;
}

const files = DIRS.flatMap(d => sourceFiles(path.join(ROOT, d))).map(f => path.relative(ROOT, f).split(path.sep).join('/'));

describe('no user or AI text rendered as HTML', () => {
    it('raw-HTML sinks appear only in the reviewed files', () => {
        const found = files.filter(f => SINKS.test(readFileSync(path.join(ROOT, f), 'utf8')));
        assert.deepEqual(found.filter(f => !(f in ALLOWED)), [], 'review the new use, then add it to ALLOWED with the reason');
    });

    it('every InlineScript gets a module-level string constant', () => {
        for (const f of files) {
            const source = readFileSync(path.join(ROOT, f), 'utf8');
            for (const m of source.matchAll(/<InlineScript\s+html=\{([^}]*)\}/g)) {
                const name = m[1].trim();
                assert.match(name, /^[A-Z][A-Z0-9_]*$/, `${f}: InlineScript html must be a constant, got ${name}`);
                assert.match(source, new RegExp(`^const ${name} = (['"\`])`, 'm'), `${f}: ${name} must be a string literal at module level`);
                assert.doesNotMatch(source.match(new RegExp(`^const ${name} = .*$`, 'm'))![0], /\$\{/, `${f}: ${name} must not interpolate`);
            }
        }
    });

    it("the layout's theme script is fixed text", () => {
        const layout = readFileSync(path.join(ROOT, 'app/layout.tsx'), 'utf8');
        assert.match(layout, /dangerouslySetInnerHTML=\{\{ __html: themeScript \}\}/);
        const definition = layout.slice(layout.indexOf('const themeScript'), layout.indexOf('export default'));
        assert.doesNotMatch(definition, /\$\{/, 'no interpolation into the inline script');
    });
});
