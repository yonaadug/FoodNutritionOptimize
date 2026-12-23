import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { FIXTURE_RECIPES } from '@/lib/recipes/fixtures';
import { HOLDOUT_RECIPES } from '@/lib/recipes/fixtures-holdout';
import { MAX_INGREDIENTS, parseIngredientLine } from '@/lib/recipes/parse';
import { CONVERSE_MAX_TOKENS, converseRequest } from './converse';
import { MAX_LENGTHS, MAX_WARNINGS, validateRecipeOutput } from './schema';

/**
 * Is the Converse output cap (CONVERSE_MAX_TOKENS) big enough for the largest recipe the
 * schema allows (MAX_INGREDIENTS)? A reply cut off at the cap is a failed read
 * ("too long to read in one go"), so it must fit, with room to spare.
 *
 * There's no tokenizer for Gemma or Nova here, so the rate comes from the live benchmark
 * (docs/research/data/cheaper-models/calls.jsonl, 2026-11-15): for each fixture read by the
 * production models, the characters in the record_recipe reply it should have written over
 * the output tokens Bedrock billed. The fewest characters per token seen (the worst case) is
 * then applied to a reply with MAX_INGREDIENTS of the longest fixture lines and the most
 * warnings.
 *
 * Measured on 2026-12-23: the worst rate is 2.12 characters a token (Gemma 3 27B), so 60 of
 * the longest lines with five warnings come to about 3,400 tokens. 2048 would cut such a
 * recipe off after roughly 35 ingredients, so the cap is 3,840 instead of 4,096: the smallest
 * multiple of 256 at least 10% above the estimate.
 */

const PRODUCTION_MODELS = ['google.gemma-3-27b-it', 'amazon.nova-lite-v1:0'];
const CALLS = path.join(import.meta.dirname, '..', '..', '..', 'docs', 'research', 'data', 'cheaper-models', 'calls.jsonl');
/** The fixtures with labelled lines (the pasted set is whole texts, read by the built-in reader's tests). */
const RECIPES = [...FIXTURE_RECIPES, ...HOLDOUT_RECIPES];

/** The tool input a model writes for these lines, as the built-in parser reads them. */
function reply(lines: string[], title: string, warnings: string[] = []) {
    return {
        kind: 'recipe', title, servings: 8,
        ingredients: lines.map(line => {
            const p = parseIngredientLine(line);
            return { name: p?.name ?? line, quantity: p?.quantity ?? null, unit: p?.unit ?? null, preparation: p?.preparation ?? null, notes: p?.notes ?? null, confidence: 0.95 };
        }),
        warnings,
    };
}
const chars = (value: unknown) => JSON.stringify(value).length;

describe('Converse output budget', () => {
    const calls = fs.readFileSync(CALLS, 'utf8').trim().split('\n').map(l => JSON.parse(l) as { model: string; item: string; outputTokens: number; error: string | null });
    const byTitle = new Map(RECIPES.map(r => [r.title, r]));
    const rates = calls
        .filter(c => PRODUCTION_MODELS.includes(c.model) && !c.error && c.outputTokens > 0)
        .flatMap(c => {
            const lines = c.item.startsWith('(prompt') ? ['1 egg'] : byTitle.get(c.item)?.lines.map(l => l.line);
            return lines ? [chars(reply(lines, c.item.startsWith('(prompt') ? '' : c.item)) / c.outputTokens] : [];
        });

    it('is calibrated on enough real reads', () => {
        assert.ok(rates.length >= 30, `${rates.length} reads`);
        assert.ok(rates.every(r => r > 1 && r < 6), 'a plausible characters-per-token rate');
    });

    const worstRate = Math.min(...rates);
    const longest = [...new Set(RECIPES.flatMap(r => r.lines.map(l => l.line)))]
        .sort((a, b) => chars(reply([b], '').ingredients[0]) - chars(reply([a], '').ingredients[0]) || a.localeCompare(b));
    const lines = Array.from({ length: MAX_INGREDIENTS }, (_, i) => longest[i % longest.length]);
    const warnings = Array.from({ length: MAX_WARNINGS }, (_, i) => `Warning ${i + 1}: the bottom of the card is cut off, so the last few ingredients may be missing or partly hidden.`);
    const biggest = reply(lines, 'Holiday feast for twelve with all the trimmings', warnings);
    const estimate = Math.ceil(chars(biggest) / worstRate);

    it(`the largest recipe the schema allows (${MAX_INGREDIENTS} ingredients) fits under the cap with 10% to spare`, () => {
        assert.equal(validateRecipeOutput(biggest).ingredients.length, MAX_INGREDIENTS, 'a reply the validator accepts');
        assert.ok(warnings.every(w => w.length <= MAX_LENGTHS.warning));
        assert.ok(estimate * 1.1 <= CONVERSE_MAX_TOKENS, `~${estimate} tokens (at ${worstRate.toFixed(2)} chars/token) vs a cap of ${CONVERSE_MAX_TOKENS}`);
        assert.equal(converseRequest('m', { kind: 'text', text: 'x' }).inferenceConfig.maxTokens, CONVERSE_MAX_TOKENS);
    });

    it('2048 would not be enough, which is why the cap is higher', () => {
        assert.ok(estimate > 2048, `~${estimate} tokens`);
    });

    it('the cap is the smallest safe one: 256 tokens less would not leave 10% to spare', () => {
        assert.ok(CONVERSE_MAX_TOKENS - 256 < estimate * 1.1, `~${estimate} tokens; ${CONVERSE_MAX_TOKENS - 256} would do`);
    });
});
