import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createAuth } from './auth';
import { loadAuthConfig } from './config';
import { createSignupNotifier, NOTICE_TIMEOUT_MS, signupMessage, signupMethod, type NoticeMessage } from './signup-notice';
import { backends, harnessOn, signIn, SITE, type Harness } from './testing/harness';
import { SqliteTable } from '@/lib/user-store/sqlite-table';
import { UserStore } from '@/lib/user-store/user-store';
import type { AccountDeps } from './handlers';

describe('signupMessage', () => {
    it('names the address, how they signed up and when, in UTC', () => {
        const m = signupMessage({ email: 'new.person@example.com', method: 'email link', createdAt: new Date('2026-11-25T14:03:59Z') }, 'nutritiondictionary.com');
        assert.equal(m.subject, 'New NutritionDictionary account');
        assert.ok(m.subject.length <= 100 && /^[\x20-\x7e]+$/.test(m.subject), 'SNS subjects are short ASCII');
        assert.match(m.body, /on nutritiondictionary\.com\./);
        assert.match(m.body, /Email: new\.person@example\.com/);
        assert.match(m.body, /Signed up with: email link/);
        assert.match(m.body, /Time: 2026-11-25 14:03 UTC/);
    });
    it('reads the sign-up method from the endpoint path', () => {
        assert.equal(signupMethod('/magic-link/verify'), 'email link');
        assert.equal(signupMethod('/callback/:id'), 'Google');
        assert.equal(signupMethod(null), 'unknown');
    });
});

describe('createSignupNotifier', () => {
    it('is off unless SIGNUP_TOPIC_ARN is set (dev, laptops, tests)', () => {
        assert.equal(createSignupNotifier({} as NodeJS.ProcessEnv), null);
        assert.equal(createSignupNotifier({ SIGNUP_TOPIC_ARN: '  ' } as unknown as NodeJS.ProcessEnv), null);
    });
    it('publishes one message to the topic, with a time limit', async () => {
        const sent: { arn: string; message: NoticeMessage; signal: AbortSignal }[] = [];
        const notify = createSignupNotifier(
            { SIGNUP_TOPIC_ARN: 'arn:aws:sns:us-east-1:000000000000:Signups', AUTH_BASE_URL: 'https://nutritiondictionary.com' } as unknown as NodeJS.ProcessEnv,
            async (arn, message, signal) => { sent.push({ arn, message, signal }); },
        )!;
        await notify({ email: 'a@example.com', method: 'Google', createdAt: new Date('2026-11-25T00:00:00Z') });
        assert.equal(sent.length, 1);
        assert.equal(sent[0].arn, 'arn:aws:sns:us-east-1:000000000000:Signups');
        assert.match(sent[0].message.body, /on nutritiondictionary\.com\./);
        assert.equal(sent[0].signal.aborted, false);
        assert.ok(NOTICE_TIMEOUT_MS <= 3000, 'short enough not to slow the sign-in redirect');
    });
});

for (const backend of backends) {
    describe(`new-account notices (${backend.name})`, () => {
        let h: Harness;
        let close: () => Promise<void>;
        before(async () => {
            const started = await backend.start();
            close = started.close;
            h = { ...harnessOn(started.table), close };
        });
        after(async () => close());

        it('sends one notice for a new account, and none for later sign-ins', async () => {
            await signIn(h, 'first.timer@example.com');
            assert.equal(h.notices.length, 1);
            assert.equal(h.notices[0].email, 'first.timer@example.com');
            assert.equal(h.notices[0].method, 'email link');
            assert.ok(h.notices[0].createdAt instanceof Date);
            await signIn(h, 'first.timer@example.com');
            assert.equal(h.notices.length, 1, 'signing in again is not a new account');
            await signIn(h, 'second.person@example.com');
            assert.equal(h.notices.length, 2);
        });
    });
}

describe('a failing notice', () => {
    it('never breaks the sign-up, and keeps the address out of the logs', async () => {
        const table = new SqliteTable(':memory:');
        const config = loadAuthConfig({ NODE_ENV: 'test', AUTH_BASE_URL: SITE, AUTH_SECRET: 'test-secret-test-secret-test-secret-1234' } as unknown as NodeJS.ProcessEnv);
        const sent: Harness['sent'] = [];
        const deps = {
            config, table, store: new UserStore(table), sent, notices: [],
            auth: createAuth({ table, config, mailer: async mail => { sent.push(mail); }, onAccountCreated: async () => { throw new Error('SNS down for private.person@example.com'); } }),
        } as unknown as Omit<Harness, 'close'> & AccountDeps;
        const logged: string[] = [];
        const original = console.log;
        console.log = (...args: unknown[]) => { logged.push(args.map(String).join(' ')); };
        try {
            const cookie = await signIn(deps, 'private.person@example.com');
            assert.ok(cookie, 'still signed in');
        } finally {
            console.log = original;
            table.close();
        }
        assert.ok(logged.some(l => l.includes('auth.signup_notice_failed')));
        assert.ok(logged.some(l => l.includes('auth.account_created')));
        assert.ok(!logged.some(l => l.includes('private.person@example.com')), 'no address in the logs');
    });
});
