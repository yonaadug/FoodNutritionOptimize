import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { cn } from './utils';

/**
 * The Vine theme's foundation (docs/design/COMPONENTS.md): the tokens, the decor's list of
 * drawings, the self-hosted fonts and cn().
 */
const ROOT = process.cwd();
const read = (p: string) => readFileSync(path.join(ROOT, p), 'utf8');

/** The custom properties declared directly in the first `selector {` block. */
function declared(css: string, selector: string): Set<string> {
    const start = css.indexOf(`${selector} {`);
    assert.ok(start >= 0, `${selector} block not found`);
    const body = css.slice(start, css.indexOf('\n}', start));
    return new Set([...body.matchAll(/^\s*(--[a-z0-9-]+):/gm)].map(m => m[1]));
}

describe('theme tokens', () => {
    const css = read('app/globals.css');

    it('dark mode is the data-theme attribute that the layout script and ThemeToggle set', () => {
        assert.match(css, /@custom-variant dark \(&:where\(\[data-theme='dark'\], \[data-theme='dark'\] \*\)\);/);
        assert.match(read('app/layout.tsx'), /setAttribute\('data-theme',t\)/);
        assert.match(read('components/ThemeToggle.tsx'), /setAttribute\('data-theme', next\)/);
    });

    it('every colour token has a dark value', () => {
        const light = declared(css, ':root');
        const dark = declared(css, "[data-theme='dark']");
        const lightOnly = [...light].filter(t => !dark.has(t) && !/^--(page-|header-height|ease)/.test(t));
        assert.deepEqual(lightOnly, [], 'add these to [data-theme=dark] in app/globals.css');
    });

    it('a utility always beats a shell class: components sit below utilities', () => {
        assert.match(css, /^@layer theme, base, components, utilities;/m);
    });

    it('has no pre-redesign classes or variables left', () => {
        assert.doesNotMatch(css, /@layer legacy/);
        assert.doesNotMatch(css, /--(bg-card|bg-page|text-secondary|text-muted|border-strong|space-[0-9]|radius-pill):/);
    });
});

describe('fonts are self-hosted', () => {
    it('nothing loads fonts from Google (the CSP allows only this site)', () => {
        const offenders: string[] = [];
        const walk = (dir: string) => {
            for (const name of readdirSync(dir)) {
                const full = path.join(dir, name);
                if (statSync(full).isDirectory()) walk(full);
                else if (/\.(tsx?|css)$/.test(name) && /next\/font\/google|fonts\.(googleapis|gstatic)\.com/.test(readFileSync(full, 'utf8'))) {
                    offenders.push(path.relative(ROOT, full));
                }
            }
        };
        for (const dir of ['app', 'components', 'hooks']) walk(path.join(ROOT, dir));
        assert.deepEqual(offenders, []);
        assert.match(read('app/layout.tsx'), /@fontsource-variable\/fraunces/);
        assert.match(read('app/layout.tsx'), /@fontsource-variable\/nunito-sans/);
    });
});

describe('decor', () => {
    const list = read('components/decor/molecules.ts');
    const drawings = readdirSync(path.join(ROOT, 'public/decor')).filter(f => /^(vitamin-|folate)/.test(f));

    it('lists every molecule drawing in public/decor, and imports each one it lists', () => {
        assert.ok(drawings.length >= 7, `found ${drawings.length} drawings`);
        for (const file of drawings) {
            assert.match(list, new RegExp(`file: '${file}'`), `${file} is not in components/decor/molecules.ts`);
            assert.match(list, new RegExp(`from '@/public/decor/${file}'`), `${file} is not imported`);
        }
        for (const m of list.matchAll(/file: '([^']+)'/g)) assert.ok(existsSync(path.join(ROOT, 'public/decor', m[1])), `${m[1]} missing`);
    });

    it('gives each molecule a caption: a name and a chemical name', () => {
        const entries = [...list.matchAll(/\{ id: '([^']+)', file: '[^']+', src: [^,]+, name: '([^']+)', chemical: '([^']+)', width: (\d+)/g)];
        assert.equal(entries.length, drawings.length);
        for (const [, id, name, chemical, width] of entries) {
            assert.ok(name && chemical && Number(width) > 0, id);
        }
    });

    it('is hidden from assistive technology', () => {
        assert.match(read('components/decor/PageDecor.tsx'), /aria-hidden="true"/);
        assert.match(read('components/decor/TopVine.tsx'), /aria-hidden="true"/);
        assert.match(read('components/decor/decor.module.css'), /pointer-events: none/);
    });
});

describe('cn', () => {
    it('lets a later class override an earlier one, theme names included', () => {
        assert.equal(cn('px-4', 'px-6'), 'px-6');
        assert.equal(cn('shadow-card', 'shadow-none'), 'shadow-none');
        assert.equal(cn('page-reading', 'page-wide'), 'page-wide');
        assert.equal(cn('text-muted-foreground', 'text-primary'), 'text-primary');
        assert.equal(cn('text-sm', 'text-primary'), 'text-sm text-primary');
        assert.equal(cn('font-heading', 'font-semibold'), 'font-heading font-semibold');
    });
});
