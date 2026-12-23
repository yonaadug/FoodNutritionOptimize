import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

/** The Plus features stay behind Plus on the server and in the UI (docs/DECISIONS.md). */
describe('Plus features are gated', () => {
    const read = (file: string) => readFileSync(path.join(process.cwd(), file), 'utf8');

    it('their API routes check the plan before doing any work', () => {
        for (const [file, feature] of [['app/api/plan/week/route.ts', 'weekPlanner'], ['app/api/plan/contaminants/route.ts', 'planContaminants']]) {
            const source = read(file);
            assert.match(source, new RegExp(`export const POST = plusRoute\\('${feature}'`), file);
            assert.doesNotMatch(source, /export (async )?function POST/, `${file} must not export an ungated POST`);
        }
    });

    it('their UI entry points are wrapped', () => {
        assert.match(read('app/plan/week/page.tsx'), /<PlusGate feature="weekPlanner"><WeekPlannerApp \/><\/PlusGate>/);
        const planStep = read('components/plan/PlanStep.tsx');
        assert.match(planStep, /<PlusGate feature="planContaminants"[^>]*>\s*<PlanContaminants /);
        assert.match(planStep, /<PlusGate feature="weekPlanner"[^>]*>\s*<WeekPlanEntry \/>/);
        assert.match(read('components/week/WeekPlannerApp.tsx'), /<PlusGate feature="planContaminants"[^>]*>\s*<PlanContaminants /);
    });

    it('the recipe photo panel is behind the Plus photo gate', () => {
        // The gate's first child is the row of photo buttons (both file inputs).
        assert.match(read('components/recipes/RecipeStart.tsx'), /<PhotoPlusGate>\s*<div className="[^"]*">\s*<label[^>]*>\s*Take a photo\s*<input [^>]*type="file"[\s\S]*?Upload a photo\s*<input [^>]*type="file"[\s\S]*?<\/div>[\s\S]*?<\/PhotoPlusGate>/);
    });
});

/**
 * Every path to the AI provider goes through the paid-Plus gate (docs/DECISIONS.md, 2026-11-20).
 * A new caller of getAiProvider() or readRecipe() outside these files fails here, so it gets a gate first.
 */
describe('AI (Bedrock) is reached only through the paid-Plus gate', () => {
    const root = process.cwd();
    const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
    const files = (dir: string): string[] => readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap(e => {
        const rel = path.join(dir, e.name);
        if (e.isDirectory()) return e.name === 'node_modules' || e.name.startsWith('.') ? [] : files(rel);
        return /\.(ts|tsx|mjs|js)$/.test(e.name) && !/\.test\.ts$/.test(e.name) ? [rel] : [];
    });
    const source = [...files('app'), ...files('components'), ...files('lib'), ...files('hooks')]
        // The AI layer itself, and its offline benchmark (run by hand, never by the site).
        .filter(f => !f.startsWith(`lib${path.sep}ai${path.sep}`));

    it('only the parse route asks for the provider, and only recipe-reads.ts calls it', () => {
        const callers = source.filter(f => /\bgetAiProvider\s*\(/.test(readFileSync(path.join(root, f), 'utf8')));
        assert.deepEqual(callers.sort(), [path.join('app', 'api', 'recipes', 'parse', 'route.ts')]);
        const readers = source.filter(f => /\.readRecipe\s*\(/.test(readFileSync(path.join(root, f), 'utf8')));
        assert.deepEqual(readers.sort(), [path.join('lib', 'billing', 'recipe-reads.ts')]);
        // The AI re-rank runs inside analyzeRecipeIn, only when it's handed the provider's.
        const rerankers = source.filter(f => /provider\.rerank\b/.test(readFileSync(path.join(root, f), 'utf8')));
        assert.deepEqual(rerankers.sort(), [path.join('lib', 'billing', 'recipe-reads.ts')]);
        const sdk = source.filter(f => /@aws-sdk\/client-bedrock|@anthropic-ai\//.test(readFileSync(path.join(root, f), 'utf8')));
        assert.deepEqual(sdk, [], 'Bedrock and Anthropic clients live only in lib/ai');
    });

    it('the parse route hands the provider to readRecipeRequest and never calls it itself', () => {
        const route = read('app/api/recipes/parse/route.ts');
        assert.match(route, /readRecipeRequest\(request, deps\(\)\)/);
        assert.doesNotMatch(route, /readRecipe\(/);
    });

    it('recipe-reads.ts calls the provider only after the gate allowed and reserved a read', () => {
        const src = read('lib/billing/recipe-reads.ts');
        const firstCall = src.indexOf('= deps.provider()');
        assert.ok(firstCall > 0);
        assert.equal(src.indexOf('= deps.provider()', firstCall + 1), -1, 'one call site');
        assert.equal((src.match(/deps\.provider\(\)/g) ?? []).length, 2, 'that call, and the one mention in the header comment');
        for (const step of ['checkAiAccess(request, account, now)', 'reserveAiReadFor(account!, access, now)']) {
            const last = src.lastIndexOf(step);
            assert.ok(last > 0 && last < firstCall, `${step} comes before the provider`);
        }
    });
});
