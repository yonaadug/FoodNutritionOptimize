import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    AI_BURST_LIMIT, AI_READ_LIMITS, AI_READ_RECOMMENDED, aiReadAllowance, dayKey, entitlementsFor, FEATURES, has, monthKey, nextDayStart, nextMonthStart,
    paidForAi, PAST_DUE_GRACE_DAYS, PHOTO_CHECKS_PER_DAY, STALE_PERIOD_DAYS,
    subscriptionGrantsPlus, TRIAL_DAYS, type EntitlementRecord,
} from './entitlements';
import { currentStripeMode } from './summary';

const DAY = 86_400_000;
const start = '2026-11-14T12:00:00.000Z';
const at = (iso: string) => new Date(iso);
const after = (days: number, from = start) => new Date(Date.parse(from) + days * DAY);
const record = (extra: Partial<EntitlementRecord> = {}): EntitlementRecord => ({ trialStartedAt: start, ...extra });

describe('entitlementsFor: the plan', () => {
    it('a new account is on the 14-day trial, with every Plus feature except AI reads', () => {
        const ent = entitlementsFor(record(), at(start));
        assert.equal(ent.plan, 'trial');
        for (const f of FEATURES) assert.equal(has(ent, f), f !== 'aiReads', f);
        assert.equal(ent.trial?.endsAt, '2026-11-28T12:00:00.000Z');
        assert.equal(ent.trial?.daysLeft, 14);
    });

    it('counts trial days down in whole days, rounding up, and ends exactly 14 days later', () => {
        assert.equal(entitlementsFor(record(), after(0.5)).trial?.daysLeft, 14);
        assert.equal(entitlementsFor(record(), after(1)).trial?.daysLeft, 13);
        assert.equal(entitlementsFor(record(), after(13.9)).trial?.daysLeft, 1);
        assert.equal(entitlementsFor(record(), new Date(Date.parse(start) + TRIAL_DAYS * DAY - 1)).plan, 'trial');
        const ended = entitlementsFor(record(), after(TRIAL_DAYS));
        assert.equal(ended.plan, 'free');
        assert.equal(ended.trial?.daysLeft, 0);
        assert.equal(ended.trial?.active, false);
    });

    it('free has none of the Plus features', () => {
        const ent = entitlementsFor(record(), after(30));
        assert.equal(ent.plan, 'free');
        for (const f of FEATURES) assert.equal(has(ent, f), false, f);
    });

    it('an active or trialing subscription is Plus, during or after the app trial', () => {
        for (const status of ['active', 'trialing']) {
            assert.equal(entitlementsFor(record({ subscriptionId: 'sub_1', subscriptionStatus: status }), after(2)).plan, 'plus', status);
            assert.equal(entitlementsFor(record({ subscriptionId: 'sub_1', subscriptionStatus: status }), after(60)).plan, 'plus', status);
        }
        const plus = entitlementsFor(record({ subscriptionId: 'sub_1', subscriptionStatus: 'active' }), after(60));
        for (const f of FEATURES) assert.equal(has(plus, f), true, f);
        // A Stripe-side trial hasn't been paid for: Plus, but no AI.
        assert.equal(has(entitlementsFor(record({ subscriptionId: 'sub_1', subscriptionStatus: 'trialing' }), after(60)), 'aiReads'), false);
    });

    it('a cancelled subscription falls back to the trial if it is still running, else free', () => {
        const canceled = record({ subscriptionId: 'sub_1', subscriptionStatus: 'canceled' });
        assert.equal(entitlementsFor(canceled, after(3)).plan, 'trial');
        assert.equal(entitlementsFor(canceled, after(20)).plan, 'free');
        for (const status of ['unpaid', 'incomplete', 'incomplete_expired', 'paused']) {
            assert.equal(entitlementsFor(record({ subscriptionId: 'sub_1', subscriptionStatus: status }), after(20)).plan, 'free', status);
        }
    });

    it('past_due keeps Plus for a 3-day grace period while Stripe retries the card', () => {
        const since = '2026-12-20T00:00:00.000Z';
        const pastDue = record({ subscriptionId: 'sub_1', subscriptionStatus: 'past_due', pastDueSince: since });
        assert.equal(entitlementsFor(pastDue, after(PAST_DUE_GRACE_DAYS - 0.01, since)).plan, 'plus');
        assert.equal(entitlementsFor(pastDue, after(PAST_DUE_GRACE_DAYS, since)).plan, 'free');
        assert.equal(entitlementsFor(pastDue, after(1, since)).subscription?.paymentProblem, true);
        // ...but AI reads stop at once.
        assert.equal(has(entitlementsFor(pastDue, after(0.01, since)), 'aiReads'), false);
        // Without a recorded start, there's no grace to give.
        assert.equal(subscriptionGrantsPlus({ subscriptionStatus: 'past_due' }, after(1)), false);
    });

    it('reports the subscription details the account page shows', () => {
        const ent = entitlementsFor(record({
            stripeCustomerId: 'cus_1', subscriptionId: 'sub_1', subscriptionStatus: 'active', interval: 'year',
            currentPeriodEnd: '2027-11-14T12:00:00.000Z', cancelAtPeriodEnd: true,
        }), after(20));
        assert.deepEqual(ent.subscription, {
            status: 'active', interval: 'year', currentPeriodEnd: '2027-11-14T12:00:00.000Z', cancelAtPeriodEnd: true, paymentProblem: false,
        });
        assert.equal(ent.hasBillingAccount, true);
        assert.equal(entitlementsFor(record(), after(1)).subscription, null);
        assert.equal(entitlementsFor(record(), after(1)).hasBillingAccount, false);
    });

    it('a cancel date set in the portal counts as cancelling', () => {
        const ent = entitlementsFor(record({ subscriptionId: 'sub_1', subscriptionStatus: 'active', cancelAt: '2026-12-14T00:00:00.000Z' }), after(1));
        assert.equal(ent.subscription?.cancelAtPeriodEnd, true);
    });
});

describe('paidForAi: who may use AI (Bedrock)', () => {
    const sub = (extra: Partial<EntitlementRecord>) => record({ subscriptionId: 'sub_1', subscriptionStatus: 'active', ...extra });

    it('only an active subscription; every other Stripe status loses AI at once', () => {
        assert.equal(paidForAi(sub({}), after(1)), true);
        for (const status of ['trialing', 'past_due', 'unpaid', 'canceled', 'incomplete', 'incomplete_expired', 'paused', 'something_new']) {
            assert.equal(paidForAi(sub({ subscriptionStatus: status, pastDueSince: after(1).toISOString() }), after(1)), false, status);
        }
        assert.equal(paidForAi(record({ subscriptionStatus: 'active' }), after(1)), false, 'a status without a subscription id is nothing');
        assert.equal(paidForAi(record(), after(1)), false, 'the app trial has no AI');
    });

    it('a past cancel date ends AI even if the cancel webhook never came', () => {
        const cancelAt = after(5).toISOString();
        assert.equal(paidForAi(sub({ cancelAt }), after(4.9)), true);
        assert.equal(paidForAi(sub({ cancelAt }), after(5)), false);
    });

    it('cancelling at the period end keeps AI to the end of the paid period, and not a moment past it', () => {
        const currentPeriodEnd = after(10).toISOString();
        const cancelling = sub({ currentPeriodEnd, cancelAtPeriodEnd: true });
        assert.equal(paidForAi(cancelling, after(9.99)), true);
        assert.equal(paidForAi(cancelling, after(10)), false, 'no 2-day stale grace once cancelling');
        assert.equal(paidForAi(sub({ currentPeriodEnd }), after(10.5)), true, 'renewing: the stale grace still applies');
        assert.equal(paidForAi(sub({ cancelAt: 'garbage' }), after(1)), false, 'an unreadable cancel date fails closed');
        // The rest of Plus keeps its own rule: still Plus while Stripe says active.
        assert.equal(entitlementsFor(cancelling, after(10.5)).plan, 'plus');
        assert.equal(entitlementsFor(cancelling, after(10.5)).features.weekPlanner, true);
    });

    it(`a period that ended more than ${STALE_PERIOD_DAYS} days ago means a missed renewal: AI stops (fail closed)`, () => {
        const currentPeriodEnd = after(30).toISOString();
        assert.equal(paidForAi(sub({ currentPeriodEnd }), after(29)), true);
        assert.equal(paidForAi(sub({ currentPeriodEnd }), after(30 + STALE_PERIOD_DAYS - 0.01)), true, 'renewal webhooks can lag a little');
        assert.equal(paidForAi(sub({ currentPeriodEnd }), after(30 + STALE_PERIOD_DAYS + 0.01)), false);
        assert.equal(paidForAi(sub({ currentPeriodEnd: 'not a date' }), after(1)), false);
    });

    it('a subscription from the other Stripe mode is not paid for here', () => {
        assert.equal(paidForAi(sub({ stripeLivemode: false }), after(1), 'live'), false);
        assert.equal(paidForAi(sub({ stripeLivemode: true }), after(1), 'test'), false);
        assert.equal(paidForAi(sub({ stripeLivemode: true }), after(1), 'live'), true);
        assert.equal(paidForAi(sub({ stripeLivemode: false }), after(1), 'test'), true);
        assert.equal(paidForAi(sub({ stripeLivemode: false }), after(1), null), true, 'billing off: no mode to compare');
        const ent = entitlementsFor(sub({ stripeLivemode: false, stripeCustomerId: 'cus_1' }), after(30), 'live');
        assert.equal(ent.plan, 'free', 'and it is not Plus either');
        assert.equal(ent.subscription, null);
        assert.equal(ent.hasBillingAccount, false);
    });

    it('a live site whose Stripe key is broken or refused still ignores test-mode subscriptions', () => {
        // STRIPE_MODE=live, but billing is off (no key, a refused key, a mismatched key).
        for (const env of [
            { STRIPE_MODE: 'live' },
            { STRIPE_MODE: 'live', STRIPE_SECRET_KEY: 'sk_live_x' },
            { STRIPE_MODE: 'live', STRIPE_SECRET_KEY: 'sk_test_x', NODE_ENV: 'production', STRIPE_ALLOW_LIVE: '1' },
        ]) {
            const mode = currentStripeMode(env);
            assert.equal(mode, 'live', JSON.stringify(env));
            assert.equal(paidForAi(sub({ stripeLivemode: false }), after(1), mode), false);
            assert.equal(entitlementsFor(sub({ stripeLivemode: false }), after(30), mode).plan, 'free');
        }
        assert.equal(currentStripeMode({ STRIPE_MODE: 'live', STRIPE_SECRET_KEY: 'sk_live_x', NODE_ENV: 'production', STRIPE_ALLOW_LIVE: '1' }), 'live');
        assert.equal(currentStripeMode({ STRIPE_TEST_SECRET_KEY: 'sk_test_x' }), 'test');
        assert.equal(currentStripeMode({}), null, 'nothing says: no mode check');
    });
});

describe('AI read allowance', () => {
    it('free and trial: none', () => {
        assert.equal(aiReadAllowance(entitlementsFor(record(), after(30)), after(30)).limit, 0);
        assert.equal(aiReadAllowance(entitlementsFor(record(), after(1)), after(1)).limit, 0);
    });

    it('paid Plus: 100 a month and 20 a day, counted per UTC calendar month and day', () => {
        assert.equal(AI_READ_LIMITS.plus.limit, 100, 'owner decision 2026-12-23');
        assert.equal(AI_READ_LIMITS.plus.perDay, 20);
        assert.equal(AI_BURST_LIMIT.limit, 3);
        assert.equal(AI_BURST_LIMIT.windowSeconds, 60);
        assert.equal(PHOTO_CHECKS_PER_DAY, 20);
        assert.deepEqual(AI_READ_RECOMMENDED, { month: 50, day: 10 });
        const ent = entitlementsFor(record({ subscriptionId: 'sub_1', subscriptionStatus: 'active' }), after(30));
        const a = aiReadAllowance(ent, after(30));
        assert.equal(a.limit, 100);
        assert.equal(a.period, 'month');
        assert.equal(a.counter, 'plus#2026-12');
        assert.equal(a.resetsAt, '2027-01-01T00:00:00.000Z');
        assert.equal(a.day.limit, 20);
        assert.equal(a.day.counter, `plus#${after(30).toISOString().slice(0, 10)}`);
        assert.equal(a.day.resetsAt, nextDayStart(after(30)).toISOString());
    });

    it('a yearly subscription has the same monthly cap', () => {
        const monthly = entitlementsFor(record({ subscriptionId: 'sub_m', subscriptionStatus: 'active', interval: 'month' }), after(30));
        const yearly = entitlementsFor(record({ subscriptionId: 'sub_y', subscriptionStatus: 'active', interval: 'year' }), after(30));
        assert.deepEqual(aiReadAllowance(yearly, after(30)), aiReadAllowance(monthly, after(30)));
    });

    it('Plus that is past_due: none, though the plan is still Plus', () => {
        const ent = entitlementsFor(record({ subscriptionId: 'sub_1', subscriptionStatus: 'past_due', pastDueSince: after(29).toISOString() }), after(30));
        assert.equal(ent.plan, 'plus');
        assert.equal(aiReadAllowance(ent, after(30)).limit, 0);
    });

    it('months roll over at midnight UTC, whatever the server timezone', () => {
        assert.equal(monthKey(at('2026-11-30T23:59:59.999Z')), '2026-11');
        assert.equal(monthKey(at('2026-12-01T00:00:00.000Z')), '2026-12');
        assert.equal(monthKey(at('2026-12-31T23:30:00.000-05:00')), '2027-01');
        assert.equal(nextMonthStart(at('2026-12-15T00:00:00.000Z')).toISOString(), '2027-01-01T00:00:00.000Z');
        assert.equal(nextMonthStart(at('2027-02-28T10:00:00.000Z')).toISOString(), '2027-03-01T00:00:00.000Z');
    });

    it('days roll over at midnight UTC too', () => {
        assert.equal(dayKey(at('2026-12-23T23:59:59.999Z')), '2026-12-23');
        assert.equal(dayKey(at('2026-12-24T00:00:00.000Z')), '2026-12-24');
        assert.equal(dayKey(at('2026-12-23T20:00:00.000-05:00')), '2026-12-24');
        assert.equal(nextDayStart(at('2026-12-23T08:00:00.000Z')).toISOString(), '2026-12-24T00:00:00.000Z');
        assert.equal(nextDayStart(at('2026-12-31T23:00:00.000Z')).toISOString(), '2027-01-01T00:00:00.000Z');
    });
});
