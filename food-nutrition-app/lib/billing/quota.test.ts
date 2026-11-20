import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { backends } from '@/lib/auth/testing/harness';
import { EntitlementStore } from '@/lib/user-store/entitlements';
import type { SingleTable } from '@/lib/user-store/table';
import { entitlementsFor, type EntitlementRecord } from './entitlements';
import { aiQuotaMessage, aiReadUsage, reserveAiRead } from './quota';

const trialStart = '2026-11-14T12:00:00.000Z';
const inTrial = new Date('2026-11-15T12:00:00.000Z');
const afterTrial = new Date('2026-11-30T12:00:00.000Z');
const plusRecord: EntitlementRecord = { trialStartedAt: trialStart, subscriptionId: 'sub_1', subscriptionStatus: 'active' };

for (const backend of backends) {
    describe(`AI read quota: ${backend.name}`, () => {
        let table: SingleTable;
        let close: () => Promise<void>;
        let ents: EntitlementStore;
        let n = 0;
        const user = () => `q${++n}`;

        before(async () => {
            ({ table, close } = await backend.start());
            ents = new EntitlementStore(table);
        });
        after(() => close());

        const read = (id: string, record: EntitlementRecord, now: Date) => reserveAiRead(ents, id, entitlementsFor(record, now), now);

        it('free and trial have none, and a refusal touches no counter', async () => {
            const id = user();
            const record = { trialStartedAt: trialStart };
            for (const now of [inTrial, afterTrial]) {
                const r = await read(id, record, now);
                assert.equal(r.ok, false);
                assert.equal(r.usage.limit, 0);
                assert.equal(r.usage.remaining, 0);
            }
            assert.equal(await ents.usage(id, 'plus#2026-11'), 0);
            assert.equal(await ents.usage(id, 'free#2026-11'), 0);
            assert.equal(await ents.usage(id, 'trial'), 0);
        });

        it('paid Plus allows 50 a month and starts again on the 1st (UTC)', async () => {
            const id = user();
            for (let i = 1; i <= 50; i++) {
                const r = await read(id, plusRecord, afterTrial);
                assert.equal(r.ok, true, `read ${i}`);
                assert.equal(r.usage.used, i);
            }
            const refused = await read(id, plusRecord, afterTrial);
            assert.equal(refused.ok, false);
            assert.equal(refused.usage.used, 50);
            assert.equal(refused.usage.resetsAt, '2026-12-01T00:00:00.000Z');
            assert.equal((await aiReadUsage(ents, id, entitlementsFor(plusRecord, afterTrial), afterTrial)).used, 50);
            // 23:59 UTC on the 30th is still November; a minute past midnight UTC is December.
            assert.equal((await read(id, plusRecord, new Date('2026-11-30T23:59:00.000Z'))).ok, false);
            assert.equal((await read(id, plusRecord, new Date('2026-12-01T00:01:00.000Z'))).ok, true);
        });

        it('a failed read gives its reservation back, once', async () => {
            const id = user();
            const r = await read(id, plusRecord, afterTrial);
            assert.ok(r.ok);
            await r.release();
            assert.equal((await aiReadUsage(ents, id, entitlementsFor(plusRecord, afterTrial), afterTrial)).used, 0);
            await r.release();
            assert.equal((await aiReadUsage(ents, id, entitlementsFor(plusRecord, afterTrial), afterTrial)).used, 0);
        });

        it('concurrent reads never go over the limit', async () => {
            const id = user();
            await ents.addUsage(id, 'plus#2026-11', 47);
            const results = await Promise.all(Array.from({ length: 8 }, () => read(id, plusRecord, afterTrial)));
            assert.equal(results.filter(r => r.ok).length, 3);
            assert.equal((await aiReadUsage(ents, id, entitlementsFor(plusRecord, afterTrial), afterTrial)).used, 50);
        });

        it('usage for an account without AI is 0 of 0', async () => {
            assert.deepEqual(await aiReadUsage(ents, user(), entitlementsFor({ trialStartedAt: trialStart }, inTrial), inTrial),
                { limit: 0, used: 0, remaining: 0, period: 'month', resetsAt: '2026-12-01T00:00:00.000Z' });
        });
    });
}

describe('quota message', () => {
    it('says what was used and when it comes back', () => {
        assert.equal(
            aiQuotaMessage({ limit: 50, resetsAt: '2027-01-01T00:00:00.000Z' }),
            'You\'ve used your 50 AI reads this month. You get 50 more on January 1.',
        );
    });
});
