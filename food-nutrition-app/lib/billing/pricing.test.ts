import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { HISTORY_LIMITS } from '@/lib/user-store/history';
import { NAV_ITEMS } from '@/lib/nav';
import { PLUS } from '@/lib/legal';
import { AI_BURST_LIMIT, AI_READ_LIMITS, FREE_HISTORY_LIMIT, PHOTO_CHECKS_PER_DAY, PRICES, TRIAL_DAYS } from './entitlements';
import { AI_ALLOWANCE, COLUMNS, COMPARISON, FAQ, priceLine, YEARLY_LABEL, yearlySaving } from './pricing';

/** /pricing's numbers come from the billing constants, and /plus now lives there. */

const appDir = path.resolve(import.meta.dirname, '..', '..');
const read = (p: string) => readFileSync(path.join(appDir, p), 'utf8');
const require = createRequire(import.meta.url);

describe('pricing: numbers from the constants', () => {
    it('the yearly saving is computed from PRICES, honestly rounded', () => {
        const s = yearlySaving();
        const twelve = PRICES.month.amount * 12;
        assert.equal(s.twelveMonths, `$${twelve.toFixed(2)}`);
        assert.equal(s.saved, `$${(twelve - PRICES.year.amount).toFixed(2)}`);
        assert.equal(s.percent, Math.floor(((twelve - PRICES.year.amount) / twelve) * 100), 'rounded down, never overstated');
        assert.ok(Number(s.perMonth.slice(1)) * 12 >= PRICES.year.amount, 'the per-month figure is never understated');
        // Today's prices, as the owner set them.
        assert.deepEqual(s, { twelveMonths: '$71.88', saved: '$31.89', percent: 44, perMonth: '$3.34' });
        assert.equal(YEARLY_LABEL, 'Yearly · save 44%');
    });

    it('works for other prices too', () => {
        const s = yearlySaving({ month: { amount: 10, label: '$10.00', per: 'month' }, year: { amount: 100, label: '$100.00', per: 'year' } } as unknown as typeof PRICES);
        assert.deepEqual(s, { twelveMonths: '$120.00', saved: '$20.00', percent: 16, perMonth: '$8.34' });
    });

    it('the price lines name the price and the saving', () => {
        assert.equal(priceLine('month').price, PRICES.month.label);
        assert.equal(priceLine('year').price, PRICES.year.label);
        assert.match(priceLine('year').detail, /\$3\.34 a month, billed once a year\. You save \$31\.89 \(44%\)/);
        assert.equal(PRICES.month.label, PLUS.monthlyPrice, 'the legal pages agree');
        assert.equal(PRICES.year.label, PLUS.annualPrice);
        assert.equal(TRIAL_DAYS, PLUS.trialDays);
    });

    it('the comparison table: free, trial and Plus as the owner decided', () => {
        assert.deepEqual(COLUMNS.map(c => c.label), ['Free', `${TRIAL_DAYS}-day trial`, 'Plus']);
        const row = (feature: string) => COMPARISON.find(r => r.feature === feature)!;
        for (const f of ['Food pages and contaminant meters', 'The one-day meal planner', 'Pasted recipes', 'Export all your data']) {
            assert.deepEqual([row(f).free, row(f).trial, row(f).plus], [true, true, true], f);
        }
        for (const f of ['Week planner and grocery list', 'Contaminant check across a whole plan']) {
            assert.deepEqual([row(f).free, row(f).trial, row(f).plus], [false, true, true], f);
        }
        const saved = row('Saved plans and recipes');
        assert.equal(saved.free, `Your newest ${FREE_HISTORY_LIMIT} of each`);
        assert.equal(saved.trial, `All of them (up to ${HISTORY_LIMITS.itemsPerKind} of each)`);
        assert.equal(saved.plus, saved.trial);
        const ai = row('AI recipe reading');
        assert.deepEqual([ai.free, ai.trial], [false, false], 'the trial has no AI reads');
        assert.equal(ai.plus, AI_ALLOWANCE);
        assert.equal(AI_ALLOWANCE, `Up to ${AI_READ_LIMITS.plus.limit} a month and ${AI_READ_LIMITS.plus.perDay} a day`);
        assert.equal(AI_ALLOWANCE, 'Up to 100 a month and 20 a day');
    });

    it('the FAQ uses the constants and covers what the owner asked for', () => {
        const text = FAQ.map(f => `${f.q} ${f.a}`).join('\n');
        for (const q of ['What counts as an AI read?', 'Do photos that get turned away use a read?', 'What happens when I reach a limit?', 'When do the limits reset?', 'Can I cancel any time?', 'Does the yearly plan get more AI reads?']) {
            assert.ok(FAQ.some(f => f.q === q), q);
        }
        assert.match(text, new RegExp(`up to ${AI_READ_LIMITS.plus.limit} AI reads a month and ${AI_READ_LIMITS.plus.perDay} a day, and at most ${AI_BURST_LIMIT.limit} in a minute`));
        assert.match(text, new RegExp(`up to ${PHOTO_CHECKS_PER_DAY} photos a day`));
        assert.match(text, /midnight UTC on the 1st/);
        assert.match(text, /gives its read back/);
    });

    it('no page writes a price, a trial length or an AI limit by hand', () => {
        for (const file of ['app/pricing/page.tsx', 'components/billing/PricingPlans.tsx', 'components/billing/PlanSection.tsx', 'components/billing/PhotoPlusGate.tsx']) {
            const src = read(file);
            for (const literal of ['5.99', '39.99', '14-day', '14 days', ' 100 ', ' 50 AI', '20 a day', '100 a month']) {
                assert.ok(!src.includes(literal), `${file} hard-codes "${literal}"`);
            }
        }
    });
});

describe('pricing: /pricing and the old /plus', () => {
    it('/plus is a permanent redirect to /pricing; /plus/welcome is left alone', async () => {
        const config = require(path.join(appDir, 'next.config.js'));
        const redirects = await config('phase-production-build').redirects();
        const plus = redirects.filter((r: { source: string }) => r.source.startsWith('/plus'));
        assert.deepEqual(plus, [{ source: '/plus', destination: '/pricing', permanent: true }]);
        assert.ok(!existsSync(path.join(appDir, 'app/plus/page.tsx')), 'the old page is gone; its content is on /pricing');
        assert.ok(existsSync(path.join(appDir, 'app/plus/welcome/page.tsx')), 'Checkout still returns to /plus/welcome');
    });

    it('the header has Pricing last: Foods, Plan, Recipes, Pricing', () => {
        assert.deepEqual(NAV_ITEMS.map(i => i.label), ['Foods', 'Plan', 'Recipes', 'Pricing']);
        assert.equal(NAV_ITEMS[3].href, '/pricing');
    });

    it('nothing links to /plus any more, except Checkout\'s return to /plus/welcome', () => {
        const files = ['components/billing/PlanSection.tsx', 'components/billing/PhotoPlusGate.tsx', 'components/billing/PlusGate.tsx', 'components/recipes/RecipeStart.tsx',
            'components/recipes/RecipeAnalyzer.tsx', 'components/account/HistoryView.tsx', 'components/account/SignedInMenu.tsx', 'lib/billing/ai-gate.ts', 'lib/billing/checkout.ts'];
        for (const file of files) {
            const src = read(file);
            assert.ok(!/['"`(]\/plus(?!\/welcome)\b/.test(src), `${file} still links to /plus`);
        }
        assert.match(read('app/sitemap.ts'), /absoluteUrl\('\/pricing'\)/);
    });
});
