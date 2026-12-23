import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { heavyUseMessage, levelsPassed } from '@/lib/billing/heavy-use';
import { createOwnerNotifier, NOTICE_TIMEOUT_MS, utcTime, type NoticeMessage } from './owner-notice';
import { createSignupNotifier, signupMessage } from './signup-notice';

const ENV = { SIGNUP_TOPIC_ARN: 'arn:aws:sns:us-east-1:000000000000:Signups', AUTH_BASE_URL: 'https://nutritiondictionary.com' } as unknown as NodeJS.ProcessEnv;

describe('owner notices', () => {
    it('are off unless the topic is set, like the new-account ones always were', () => {
        assert.equal(createOwnerNotifier({} as NodeJS.ProcessEnv), null);
        assert.equal(createOwnerNotifier({ SIGNUP_TOPIC_ARN: ' ' } as unknown as NodeJS.ProcessEnv), null);
    });

    it('publish to the one topic with the 2 s limit, and keep SNS subjects short ASCII', async () => {
        const sent: { arn: string; message: NoticeMessage; signal: AbortSignal }[] = [];
        const notify = createOwnerNotifier(ENV, async (arn, message, signal) => { sent.push({ arn, message, signal }); })!;
        await notify({ subject: `Heavy AI use — ${'x'.repeat(200)}`, body: 'b' });
        assert.equal(sent[0].arn, 'arn:aws:sns:us-east-1:000000000000:Signups');
        assert.ok(sent[0].message.subject.length <= 100 && /^[\x20-\x7e]+$/.test(sent[0].message.subject));
        assert.equal(NOTICE_TIMEOUT_MS, 2_000);
    });

    it('the new-account notice is unchanged: same subject and body, through the same topic', async () => {
        const sent: NoticeMessage[] = [];
        const notify = createSignupNotifier(ENV, async (_arn, message) => { sent.push(message); })!;
        const account = { email: 'a@example.com', method: 'Google', createdAt: new Date('2026-11-25T00:00:00Z') };
        await notify(account);
        assert.deepEqual(sent, [signupMessage(account, 'nutritiondictionary.com')]);
        assert.equal(sent[0].subject, 'New NutritionDictionary account');
    });

    it('the heavy-use notice names the address, plan, both counts and the time (UTC)', () => {
        const usage = { used: 51, limit: 100, today: { used: 3, limit: 20 } };
        const m = heavyUseMessage({ email: 'busy.cook@example.com', interval: 'month' }, usage, ['month'], new Date('2026-12-23T14:03:59Z'), 'nutritiondictionary.com');
        assert.equal(m.subject, 'Heavy AI use on NutritionDictionary');
        assert.match(m.body, /^A Plus account on nutritiondictionary\.com has used more than 50 AI recipe reads this month \(UTC\)\./);
        assert.match(m.body, /Email: busy\.cook@example\.com/);
        assert.match(m.body, /Plan: Plus, monthly/);
        assert.match(m.body, /This month \(UTC\): 51 of 100 AI reads/);
        assert.match(m.body, /Today \(UTC\): 3 of 20 AI reads/);
        assert.match(m.body, /Time: 2026-12-23 14:03 UTC/);
        assert.equal(utcTime(new Date('2026-12-23T14:03:59Z')), '2026-12-23 14:03 UTC');
    });

    it('the levels are "more than": 50 and 10 are fine, 51 and 11 are past', () => {
        assert.deepEqual(levelsPassed({ used: 50, today: { used: 10 } }), []);
        assert.deepEqual(levelsPassed({ used: 51, today: { used: 10 } }), ['month']);
        assert.deepEqual(levelsPassed({ used: 30, today: { used: 11 } }), ['day']);
        assert.deepEqual(levelsPassed({ used: 60, today: { used: 12 } }), ['month', 'day']);
    });
});
