import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { backends } from '@/lib/auth/testing/harness';
import { EntitlementStore } from '@/lib/user-store/entitlements';
import type { SingleTable } from '@/lib/user-store/table';
import { AI_READ_LIMITS, entitlementsFor, PHOTO_CHECKS_PER_DAY, type EntitlementRecord } from './entitlements';
import {
    aiBurstMessage, aiDailyQuotaMessage, aiQuotaMessage, aiReadUsage, photoCheckMessage, photoCheckUsage, reserveAiRead, reservePhotoCheck, untilText,
} from './quota';

const trialStart = '2026-11-14T12:00:00.000Z';
const inTrial = new Date('2026-11-15T12:00:00.000Z');
const afterTrial = new Date('2026-11-30T12:00:00.000Z');
const plusRecord: EntitlementRecord = { trialStartedAt: trialStart, subscriptionId: 'sub_1', subscriptionStatus: 'active' };
const MONTH = AI_READ_LIMITS.plus.limit;
const DAY = AI_READ_LIMITS.plus.perDay;
/** Noon UTC on a November day. */
const nov = (day: number, time = '12:00:00.000') => new Date(`2026-11-${String(day).padStart(2, '0')}T${time}Z`);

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
        const usage = (id: string, now: Date) => aiReadUsage(ents, id, entitlementsFor(plusRecord, now), now);

        it('free and trial have none, and a refusal touches no counter', async () => {
            const id = user();
            const record = { trialStartedAt: trialStart };
            for (const now of [inTrial, afterTrial]) {
                const r = await read(id, record, now);
                assert.equal(r.ok, false);
                assert.equal(r.usage.limit, 0);
                assert.equal(r.usage.remaining, 0);
                assert.equal(r.usage.today.limit, 0);
            }
            assert.equal(await ents.usage(id, 'plus#2026-11'), 0);
            assert.equal(await ents.usage(id, 'plus#2026-11-30'), 0);
            assert.equal(await ents.usage(id, 'free#2026-11'), 0);
            assert.equal(await ents.usage(id, 'trial'), 0);
        });

        it(`paid Plus allows ${DAY} a day: the next is refused with the day as the cap, and tomorrow (UTC) is fine`, async () => {
            const id = user();
            for (let i = 1; i <= DAY; i++) {
                const r = await read(id, plusRecord, nov(20));
                assert.equal(r.ok, true, `read ${i}`);
                assert.equal(r.usage.used, i);
                assert.equal(r.usage.today.used, i);
            }
            const refused = await read(id, plusRecord, nov(20));
            assert.equal(refused.ok, false);
            if (!refused.ok) {
                assert.equal(refused.cap, 'day');
                assert.equal(refused.usage.today.remaining, 0);
                assert.equal(refused.usage.today.resetsAt, '2026-11-21T00:00:00.000Z');
                assert.equal(refused.usage.used, DAY, 'the refused read is not left on the month either');
            }
            assert.equal(await ents.usage(id, 'plus#2026-11'), DAY);
            assert.equal(await ents.usage(id, 'plus#2026-11-20'), DAY);
            // 23:59 UTC is still the 20th; a minute past midnight UTC is the 21st.
            assert.equal((await read(id, plusRecord, nov(20, '23:59:00.000'))).ok, false);
            const tomorrow = await read(id, plusRecord, nov(21, '00:01:00.000'));
            assert.equal(tomorrow.ok, true);
            assert.equal(tomorrow.ok && tomorrow.usage.today.used, 1);
            assert.equal(tomorrow.ok && tomorrow.usage.used, DAY + 1, 'the month keeps counting');
        });

        it(`paid Plus allows ${MONTH} a month (over several days) and starts again on the 1st (UTC)`, async () => {
            const id = user();
            let total = 0;
            for (let day = 1; total < MONTH; day++) {
                for (let i = 0; i < DAY && total < MONTH; i++) {
                    const r = await read(id, plusRecord, nov(day));
                    assert.equal(r.ok, true, `read ${total + 1}`);
                    total++;
                }
            }
            const lastDay = Math.ceil(MONTH / DAY) + 1;
            const refused = await read(id, plusRecord, nov(lastDay));
            assert.equal(refused.ok, false);
            if (!refused.ok) {
                assert.equal(refused.cap, 'month', 'a fresh day, but the month is used up');
                assert.equal(refused.usage.used, MONTH);
                assert.equal(refused.usage.resetsAt, '2026-12-01T00:00:00.000Z');
            }
            assert.equal(await ents.usage(id, `plus#2026-11-${String(lastDay).padStart(2, '0')}`), 0, 'a month refusal leaves the day alone');
            assert.equal((await usage(id, afterTrial)).used, MONTH);
            assert.equal((await read(id, plusRecord, new Date('2026-11-30T23:59:00.000Z'))).ok, false);
            const december = await read(id, plusRecord, new Date('2026-12-01T00:01:00.000Z'));
            assert.equal(december.ok, true);
            assert.equal(december.ok && december.usage.used, 1);
        });

        it('a failed read gives its reservation back on the month and the day, once', async () => {
            const id = user();
            const r = await read(id, plusRecord, afterTrial);
            assert.ok(r.ok);
            await r.release();
            assert.equal((await usage(id, afterTrial)).used, 0);
            assert.equal((await usage(id, afterTrial)).today.used, 0);
            await r.release();
            assert.equal((await usage(id, afterTrial)).used, 0);
            assert.equal((await usage(id, afterTrial)).today.used, 0);
        });

        it('concurrent reads never go over the monthly limit', async () => {
            const id = user();
            await ents.addUsage(id, 'plus#2026-11', MONTH - 3);
            const results = await Promise.all(Array.from({ length: 8 }, () => read(id, plusRecord, afterTrial)));
            assert.equal(results.filter(r => r.ok).length, 3);
            assert.equal((await usage(id, afterTrial)).used, MONTH);
            assert.equal((await usage(id, afterTrial)).today.used, 3);
        });

        it('concurrent reads never go over the daily limit', async () => {
            const id = user();
            await ents.addUsage(id, 'plus#2026-11-30', DAY - 2);
            const results = await Promise.all(Array.from({ length: 8 }, () => read(id, plusRecord, afterTrial)));
            assert.equal(results.filter(r => r.ok).length, 2);
            assert.equal((await usage(id, afterTrial)).today.used, DAY);
            assert.equal((await usage(id, afterTrial)).used, 2, 'only the reads that went through are on the month');
        });

        it('usage for an account without AI is 0 of 0', async () => {
            assert.deepEqual(await aiReadUsage(ents, user(), entitlementsFor({ trialStartedAt: trialStart }, inTrial), inTrial), {
                limit: 0, used: 0, remaining: 0, period: 'month', resetsAt: '2026-12-01T00:00:00.000Z',
                today: { limit: 0, used: 0, remaining: 0, resetsAt: '2026-11-16T00:00:00.000Z' },
            });
        });

        it(`photo checks: ${PHOTO_CHECKS_PER_DAY} a day per account, kept when not given back, reset at midnight UTC`, async () => {
            const id = user();
            for (let i = 1; i <= PHOTO_CHECKS_PER_DAY; i++) {
                const r = await reservePhotoCheck(ents, id, nov(25));
                assert.equal(r.ok, true, `check ${i}`);
            }
            const refused = await reservePhotoCheck(ents, id, nov(25, '23:59:59.000'));
            assert.equal(refused.ok, false);
            assert.equal(refused.usage.resetsAt, '2026-11-26T00:00:00.000Z');
            assert.equal((await photoCheckUsage(ents, id, nov(25))).used, PHOTO_CHECKS_PER_DAY, 'a refusal is not counted');
            assert.equal((await reservePhotoCheck(ents, id, nov(26, '00:00:01.000'))).ok, true);
            // Given back (the photo never reached the check), once.
            const other = user();
            const r = await reservePhotoCheck(ents, other, nov(25));
            assert.ok(r.ok);
            await r.release();
            await r.release();
            assert.equal((await photoCheckUsage(ents, other, nov(25))).used, 0);
        });

        it('concurrent photo checks never go over the daily limit', async () => {
            const id = user();
            await ents.addCount(id, 'photo-check#2026-11-27', PHOTO_CHECKS_PER_DAY - 2, 3600);
            const results = await Promise.all(Array.from({ length: 6 }, () => reservePhotoCheck(ents, id, nov(27))));
            assert.equal(results.filter(r => r.ok).length, 2);
        });
    });
}

describe('quota messages', () => {
    it('the monthly one says what was used and when it comes back', () => {
        assert.equal(
            aiQuotaMessage({ limit: 100, resetsAt: '2027-01-01T00:00:00.000Z' }),
            'You\'ve used your 100 AI reads this month. You get 100 more on January 1.',
        );
    });
    it('the daily one gives midnight UTC and how long that is from now', () => {
        const usage = { today: { limit: 20, used: 20, remaining: 0, resetsAt: '2026-12-24T00:00:00.000Z' } };
        assert.equal(aiDailyQuotaMessage(usage, new Date('2026-12-23T19:00:00.000Z')), 'You\'ve used today\'s 20 AI reads. You get more at midnight UTC, in about 5 hours.');
        assert.equal(untilText('2026-12-24T00:00:00.000Z', new Date('2026-12-23T23:20:00.000Z')), 'in about 40 minutes');
        assert.equal(untilText('2026-12-24T00:00:00.000Z', new Date('2026-12-23T23:59:30.000Z')), 'in a minute');
    });
    it('the burst and photo-check ones', () => {
        assert.equal(aiBurstMessage(3, 42), 'That\'s 3 AI reads in a minute, the most we allow. Please wait 42 seconds and try again.');
        assert.match(photoCheckMessage({ limit: 20, used: 20, resetsAt: '2026-12-24T00:00:00.000Z' }, new Date('2026-12-23T22:00:00.000Z')),
            /^You've sent 20 photos today, the most we check in one day\. You can send more at midnight UTC, in about 2 hours\. You can still paste/);
    });
});
