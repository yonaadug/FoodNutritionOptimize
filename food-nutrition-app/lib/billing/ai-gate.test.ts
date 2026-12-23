import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { harnessOn, signIn, siteRequest, type Harness } from '@/lib/auth/testing/harness';
import { SqliteTable } from '@/lib/user-store/sqlite-table';
import { EntitlementStore } from '@/lib/user-store/entitlements';
import { openAiRead, PAYMENT_FOR_AI, PLUS_FOR_AI, SIGN_IN_FOR_AI, TRIAL_NO_AI } from './ai-gate';

describe('AI gate', () => {
    let h: Harness;
    let n = 0;
    before(() => {
        const table = new SqliteTable(':memory:');
        h = { ...harnessOn(table), close: async () => table.close() };
    });
    after(() => h.close());

    const request = (cookie?: string) => siteRequest('/api/recipes/parse', { method: 'POST', cookie });
    async function account(days: number, extra: Record<string, unknown> = {}) {
        const cookie = await signIn(h, `gate${++n}@example.com`);
        const userId = (await h.auth.api.getSession({ headers: new Headers({ cookie }) }))!.user.id;
        const ents = new EntitlementStore(h.table);
        await ents.ensure(userId, new Date(Date.now() - days * 86_400_000));
        if (Object.keys(extra).length) await ents.update(userId, r => ({ ...r, ...extra }));
        return cookie;
    }

    it('signed out (or a stale cookie) is a 401 that says Plus and sign in', async () => {
        for (const cookie of [undefined, 'md.session_token=stale']) {
            const res = await openAiRead(request(cookie), h);
            assert.equal(res.ok, false);
            if (!res.ok) {
                assert.equal(res.status, 401);
                assert.equal(res.code, 'sign_in_required');
                assert.equal(res.message, SIGN_IN_FOR_AI);
                assert.match(res.message, /Plus/);
            }
        }
    });

    it('a trial account is a 403 plus_required that says the trial has no AI reads', async () => {
        const res = await openAiRead(request(await account(0)), h);
        assert.equal(res.ok, false);
        if (!res.ok) {
            assert.equal(res.status, 403);
            assert.equal(res.code, 'plus_required');
            assert.equal(res.message, TRIAL_NO_AI);
            assert.equal(res.details?.upgradeUrl, '/pricing');
            assert.equal(res.details?.plan, 'trial');
        }
    });

    it('a free account is a 403 plus_required that names Plus and links to /pricing', async () => {
        const res = await openAiRead(request(await account(30)), h);
        assert.equal(res.ok, false);
        if (!res.ok) {
            assert.equal(res.code, 'plus_required');
            assert.equal(res.message, PLUS_FOR_AI);
            assert.match(res.message, /Plus .*\/pricing/);
        }
    });

    it('Plus whose payment is past due is a 403 that points at Manage subscription', async () => {
        const res = await openAiRead(request(await account(30, { subscriptionId: 'sub_1', subscriptionStatus: 'past_due', pastDueSince: new Date().toISOString() })), h);
        assert.equal(res.ok, false);
        if (!res.ok) {
            assert.equal(res.message, PAYMENT_FOR_AI);
            assert.equal(res.details?.upgradeUrl, '/account');
        }
    });

    it('paid Plus gets a reservation, which can be given back', async () => {
        const cookie = await account(30, { subscriptionId: 'sub_1', subscriptionStatus: 'active' });
        const first = await openAiRead(request(cookie), h);
        assert.ok(first.ok);
        assert.equal(first.usage.used, 1);
        await first.release();
        const second = await openAiRead(request(cookie), h);
        assert.ok(second.ok);
        assert.equal(second.usage.used, 1);
    });

    it('with accounts unavailable, says so instead of failing', async () => {
        const res = await openAiRead(request('md.session_token=x'), null);
        assert.equal(res.ok, false);
        if (!res.ok) assert.equal(res.status, 503);
    });
});
