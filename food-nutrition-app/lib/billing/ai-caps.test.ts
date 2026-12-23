import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { backends, harnessOn, signIn, SITE, type Harness } from '@/lib/auth/testing/harness';
import type { NoticeMessage } from '@/lib/auth/owner-notice';
import { createModeratedProvider, type ImageModerator } from '@/lib/ai/moderation';
import { AiError, type AiProvider, type RecipeInput } from '@/lib/ai/types';
import { openDatabase } from '@/lib/db';
import { EntitlementStore } from '@/lib/user-store/entitlements';
import {
    AI_BURST_LIMIT, AI_READ_LIMITS, AI_READ_RECOMMENDED, dayKey, monthKey, PHOTO_CHECKS_PER_DAY, type EntitlementRecord,
} from './entitlements';
import { readRecipeRequest, type RecipeReadDeps } from './recipe-reads';
import { planSummary } from './summary';

/**
 * The hard caps on paid Plus (owner decision 2026-12-23), end to end through
 * POST /api/recipes/parse, on both store backends: a month, a day, a burst per account,
 * photo checks per day, and the owner's heavy-use email. Every cap answers before any AI or
 * photo-check call.
 */

const DB_PATH = path.join(import.meta.dirname, '..', '..', 'nutrition.db');
const hasDb = fs.existsSync(DB_PATH) && fs.statSync(DB_PATH).size > 1_000_000;

const DAY_MS = 86_400_000;
/** 08:00 UTC, so a day of reads a minute apart stays inside the day. */
const START = new Date('2026-12-07T08:00:00.000Z');
const UNSURE = 'Chicken and rice\n2 chicken breasts\n1 cup rice\na big handful of broccoli\nsome soy sauce';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

const PLUS: EntitlementRecord = {
    trialStartedAt: '2026-10-01T00:00:00.000Z', subscriptionId: 'sub_caps', subscriptionStatus: 'active',
    interval: 'year', currentPeriodEnd: '2027-10-01T00:00:00.000Z',
};

/** A model that reads every input, and a photo check that counts its calls (Rekognition stands in). */
function fakes(moderation: 'allow' | 'reject' = 'allow') {
    const reads: RecipeInput[] = [];
    let checks = 0;
    const inner: AiProvider = {
        name: 'bedrock',
        model: 'spy-model',
        async readRecipe(input) {
            reads.push(input);
            return {
                recipe: { title: 'Read by AI', servings: 2, ingredients: [{ name: 'white rice', quantity: 1, unit: 'cup', preparation: null, notes: null, confidence: 0.9 }] },
                usage: { inputTokens: 1, outputTokens: 1 },
                model: 'spy-model',
            };
        },
    };
    const moderator: ImageModerator = {
        name: 'rekognition',
        async check() {
            checks++;
            if (moderation === 'reject') throw new AiError('ai_image_rejected', 'This photo can\'t be read.');
            return { allowed: true, labels: [], flagged: [], version: 'test' };
        },
    };
    return {
        provider: createModeratedProvider(inner, moderator),
        get reads() { return reads.length; },
        get checks() { return checks; },
    };
}

for (const backend of backends) {
    describe(`AI caps on paid Plus: ${backend.name}`, { skip: !hasDb && 'nutrition.db not available' }, () => {
        let h: Harness;
        let close: () => Promise<void>;
        let conn: ReturnType<typeof openDatabase>;
        let n = 0;

        before(async () => {
            const started = await backend.start();
            close = started.close;
            h = { ...harnessOn(started.table), close };
            conn = openDatabase(DB_PATH);
        });
        after(async () => close());

        const depsWith = (f: ReturnType<typeof fakes>, now: () => Date, extra: Partial<RecipeReadDeps> = {}): RecipeReadDeps => ({
            db: () => conn,
            provider: () => f.provider,
            accounts: async () => h,
            builtinFirst: true,
            rateLimit: () => ({ allowed: true, retryAfterSeconds: 0 }),
            overBudget: () => false,
            deadlineMs: 5_000,
            maxUploadBytes: 8 * 1024 * 1024,
            now,
            ...extra,
        });

        /** A clock that moves a minute on at each request, from `from`. */
        const minutes = (from: Date) => {
            let t = from.getTime() - 61_000;
            return () => new Date((t += 61_000));
        };
        const fixed = (at: Date) => () => at;

        async function account(record: EntitlementRecord = PLUS) {
            const email = `caps${++n}.${backend.name.length}@example.com`;
            const cookie = await signIn(h, email);
            const userId = (await h.auth.api.getSession({ headers: new Headers({ cookie }) }))!.user.id;
            const ents = new EntitlementStore(h.table);
            await ents.ensure(userId, START);
            await ents.update(userId, () => record);
            return { cookie, userId, email, ents };
        }

        const photo = (cookie: string, body: BodyInit = PNG) => new Request(`${SITE}/api/recipes/parse`, {
            method: 'POST', headers: { 'content-type': 'image/png', origin: SITE, cookie }, body,
        });
        const text = (cookie: string) => new Request(`${SITE}/api/recipes/parse`, {
            method: 'POST', headers: { 'content-type': 'application/json', origin: SITE, cookie }, body: JSON.stringify({ text: UNSURE }),
        });
        const month = (ents: EntitlementStore, userId: string, at: Date) => ents.usage(userId, `plus#${monthKey(at)}`);
        const today = (ents: EntitlementStore, userId: string, at: Date) => ents.usage(userId, `plus#${dayKey(at)}`);
        const noticesFor = (email: string) => h.ownerNotices.filter(m => m.body.includes(`Email: ${email}\n`));

        it(`${AI_READ_LIMITS.plus.perDay} AI reads a UTC day: the next photo is a 429 ai_quota_daily with the reset time, text falls back, tomorrow works`, async () => {
            const f = fakes();
            const { cookie, userId, ents } = await account();
            const clock = minutes(START);
            for (let i = 0; i < AI_READ_LIMITS.plus.perDay; i++) {
                const res = await readRecipeRequest(i % 2 ? text(cookie) : photo(cookie), depsWith(f, clock));
                assert.equal(res.status, 200, `read ${i + 1}`);
            }
            assert.equal(f.reads, AI_READ_LIMITS.plus.perDay);
            const refused = await readRecipeRequest(photo(cookie), depsWith(f, clock));
            assert.equal(refused.status, 429);
            const body = await refused.json();
            assert.equal(body.code, 'ai_quota_daily');
            assert.match(body.error, new RegExp(`^You've used today's ${AI_READ_LIMITS.plus.perDay} AI reads\\. You get more at midnight UTC, in about \\d+ hours?\\.$`));
            assert.equal(body.details.resetsAt, '2026-12-08T00:00:00.000Z');
            assert.equal(body.details.usage.today.remaining, 0);
            assert.ok(Number(refused.headers.get('retry-after')) > 0);
            const fallback = await (await readRecipeRequest(text(cookie), depsWith(f, clock))).json();
            assert.equal(fallback.provider, 'builtin');
            assert.equal(fallback.aiNote.code, 'ai_quota_daily');
            assert.match(fallback.aiNote.message, /may be missing or misread.*today's 20 AI reads/);
            assert.equal(f.reads, AI_READ_LIMITS.plus.perDay, 'no AI past the cap');
            assert.equal(f.checks, AI_READ_LIMITS.plus.perDay / 2, 'and no photo check either');
            assert.equal(await today(ents, userId, START), AI_READ_LIMITS.plus.perDay);
            const tomorrow = new Date(START.getTime() + DAY_MS);
            assert.equal((await readRecipeRequest(photo(cookie), depsWith(f, fixed(new Date('2026-12-08T00:00:30.000Z'))))).status, 200);
            assert.equal(await month(ents, userId, tomorrow), AI_READ_LIMITS.plus.perDay + 1);
        });

        it(`${AI_READ_LIMITS.plus.limit} AI reads a UTC month, for a yearly subscription too: then a 403 ai_quota until the 1st`, async () => {
            const f = fakes();
            const { cookie, userId, ents } = await account();
            await ents.addUsage(userId, `plus#${monthKey(START)}`, AI_READ_LIMITS.plus.limit - 1);
            const at = new Date('2026-12-31T23:58:00.000Z');
            assert.equal((await readRecipeRequest(photo(cookie), depsWith(f, fixed(at)))).status, 200);
            const refused = await readRecipeRequest(photo(cookie), depsWith(f, fixed(new Date('2026-12-31T23:59:30.000Z'))));
            assert.equal(refused.status, 403);
            const body = await refused.json();
            assert.equal(body.code, 'ai_quota');
            assert.equal(body.details.resetsAt, '2027-01-01T00:00:00.000Z');
            assert.equal(f.reads, 1);
            assert.equal(f.checks, 1);
            assert.equal((await readRecipeRequest(photo(cookie), depsWith(f, fixed(new Date('2027-01-01T00:00:30.000Z'))))).status, 200, 'a new UTC month');
        });

        it(`${AI_BURST_LIMIT.limit} AI reads in any minute per account: the next is a 429 ai_burst with Retry-After, and counts nothing`, async () => {
            const f = fakes();
            const { cookie, userId, ents } = await account();
            const at = new Date('2026-12-07T09:30:05.000Z');
            for (let i = 0; i < AI_BURST_LIMIT.limit; i++) {
                assert.equal((await readRecipeRequest(photo(cookie), depsWith(f, fixed(at)))).status, 200, `read ${i + 1}`);
            }
            const refused = await readRecipeRequest(photo(cookie), depsWith(f, fixed(new Date('2026-12-07T09:30:20.000Z'))));
            assert.equal(refused.status, 429);
            const body = await refused.json();
            assert.equal(body.code, 'ai_burst');
            // A place frees up a minute after the first of the three.
            assert.equal(refused.headers.get('retry-after'), '45');
            assert.match(body.error, /3 AI reads in a minute.*wait 45 seconds/);
            const fallback = await (await readRecipeRequest(text(cookie), depsWith(f, fixed(new Date('2026-12-07T09:30:30.000Z'))))).json();
            assert.equal(fallback.provider, 'builtin');
            assert.equal(fallback.aiNote.code, 'ai_burst');
            assert.equal(f.reads, AI_BURST_LIMIT.limit);
            assert.equal(f.checks, AI_BURST_LIMIT.limit);
            assert.equal(await today(ents, userId, at), AI_BURST_LIMIT.limit, 'refused reads are given back');
            assert.equal((await readRecipeRequest(photo(cookie), depsWith(f, fixed(new Date('2026-12-07T09:31:00.000Z'))))).status, 429, 'a new clock minute is not enough');
            assert.equal((await readRecipeRequest(photo(cookie), depsWith(f, fixed(new Date('2026-12-07T09:31:05.001Z'))))).status, 200, 'a minute after the first');
        });

        it('the window rolls: three just before a minute boundary and three just after are not allowed', async () => {
            const f = fakes();
            const { cookie } = await account();
            for (const t of ['09:40:50', '09:40:55', '09:40:58']) {
                assert.equal((await readRecipeRequest(photo(cookie), depsWith(f, fixed(new Date(`2026-12-07T${t}.000Z`))))).status, 200, t);
            }
            for (const t of ['09:41:01', '09:41:10', '09:41:40']) {
                assert.equal((await readRecipeRequest(photo(cookie), depsWith(f, fixed(new Date(`2026-12-07T${t}.000Z`))))).status, 429, t);
            }
            assert.equal((await readRecipeRequest(photo(cookie), depsWith(f, fixed(new Date('2026-12-07T09:41:50.500Z'))))).status, 200, 'a minute after the first');
            assert.equal((await readRecipeRequest(photo(cookie), depsWith(f, fixed(new Date('2026-12-07T09:41:51.000Z'))))).status, 429, 'still three in the last minute');
        });

        it('concurrent reads never get past the burst cap', async () => {
            const f = fakes();
            const { cookie } = await account();
            const at = new Date('2026-12-07T11:00:00.000Z');
            const results = await Promise.all(Array.from({ length: 6 }, () => readRecipeRequest(photo(cookie), depsWith(f, fixed(at)))));
            assert.equal(results.filter(r => r.status === 200).length, AI_BURST_LIMIT.limit);
            assert.ok(results.filter(r => r.status !== 200).every(r => r.status === 429));
        });

        it('the burst cap is per account, not per address: another account is unaffected', async () => {
            const f = fakes();
            const a = await account();
            const b = await account();
            const at = new Date('2026-12-07T10:15:01.000Z');
            for (let i = 0; i < AI_BURST_LIMIT.limit; i++) await readRecipeRequest(photo(a.cookie), depsWith(f, fixed(at)));
            assert.equal((await readRecipeRequest(photo(a.cookie), depsWith(f, fixed(at)))).status, 429);
            assert.equal((await readRecipeRequest(photo(b.cookie), depsWith(f, fixed(at)))).status, 200);
        });

        it(`${PHOTO_CHECKS_PER_DAY} photo checks a UTC day, refused photos included (which still give their AI read back)`, async () => {
            const f = fakes('reject');
            const { cookie, userId, ents } = await account();
            const clock = minutes(new Date('2026-12-09T08:00:00.000Z'));
            for (let i = 0; i < PHOTO_CHECKS_PER_DAY; i++) {
                const res = await readRecipeRequest(photo(cookie), depsWith(f, clock)).catch((e: unknown) => e);
                assert.ok(res instanceof AiError && res.code === 'ai_image_rejected', `photo ${i + 1} refused by the check`);
            }
            assert.equal(f.checks, PHOTO_CHECKS_PER_DAY);
            assert.equal(f.reads, 0, 'no refused photo reached the model');
            assert.equal(await today(ents, userId, new Date('2026-12-09T12:00:00.000Z')), 0, 'refused photos gave their AI reads back');
            const capped = await readRecipeRequest(photo(cookie), depsWith(f, clock));
            assert.equal(capped.status, 429);
            const body = await capped.json();
            assert.equal(body.code, 'photo_checks_daily');
            assert.equal(body.details.resetsAt, '2026-12-10T00:00:00.000Z');
            assert.match(body.error, /^You've sent 20 photos today/);
            assert.equal(f.checks, PHOTO_CHECKS_PER_DAY, 'no 21st photo check');
            // The plan summary (GET /api/me) says so, so the photo panel can show it instead of the buttons.
            const summary = await planSummary(h.table, userId, true, new Date('2026-12-09T12:00:00.000Z'));
            assert.deepEqual(summary.photoChecks, { limit: PHOTO_CHECKS_PER_DAY, used: PHOTO_CHECKS_PER_DAY, resetsAt: '2026-12-10T00:00:00.000Z' });
            assert.equal(await today(ents, userId, new Date('2026-12-09T12:00:00.000Z')), 0, 'the capped photo used no AI read');
            // Pasted text has no photo check, so it still gets AI.
            const read = await (await readRecipeRequest(text(cookie), depsWith(f, clock))).json();
            assert.equal(read.provider, 'bedrock');
            // A new UTC day.
            const next = await readRecipeRequest(photo(cookie), depsWith(f, fixed(new Date('2026-12-10T00:00:10.000Z')))).catch((e: unknown) => e);
            assert.ok(next instanceof AiError && next.code === 'ai_image_rejected');
            assert.equal(f.checks, PHOTO_CHECKS_PER_DAY + 1);
        });

        it('a photo that never reached the check gives its photo check back', async () => {
            const f = fakes();
            const { cookie, userId, ents } = await account();
            const at = new Date('2026-12-11T08:00:00.000Z');
            await assert.rejects(readRecipeRequest(photo(cookie, Buffer.from('not an image')), depsWith(f, fixed(at))));
            assert.equal(await ents.count(userId, `photo-check#${dayKey(at)}`), 0);
            assert.equal(f.checks, 0);
        });

        it(`the owner is emailed once a month past ${AI_READ_RECOMMENDED.month} reads, and once a day past ${AI_READ_RECOMMENDED.day}`, async () => {
            const f = fakes();
            const { cookie, userId, email, ents } = await account();
            const day1 = new Date('2026-12-14T08:00:00.000Z');
            await ents.addUsage(userId, `plus#${monthKey(day1)}`, AI_READ_RECOMMENDED.month - 1);
            const clock = minutes(day1);
            // Read 50 of the month: at the level, not past it.
            assert.equal((await readRecipeRequest(text(cookie), depsWith(f, clock))).status, 200);
            assert.equal(noticesFor(email).length, 0);
            // Read 51: past the monthly level.
            assert.equal((await readRecipeRequest(photo(cookie), depsWith(f, clock))).status, 200);
            const [first] = noticesFor(email);
            assert.ok(first, 'one notice');
            assert.equal(first.subject, 'Heavy AI use on NutritionDictionary');
            assert.match(first.body, /has used more than 50 AI recipe reads this month \(UTC\)\./);
            assert.match(first.body, /Plan: Plus, yearly/);
            assert.match(first.body, new RegExp(`This month \\(UTC\\): 51 of ${AI_READ_LIMITS.plus.limit} AI reads`));
            assert.match(first.body, new RegExp(`Today \\(UTC\\): 2 of ${AI_READ_LIMITS.plus.perDay} AI reads`));
            assert.match(first.body, /Time: 2026-12-14 08:01 UTC/);
            // More reads today: no second monthly email; the 11th today crosses the daily level once.
            for (let i = 3; i <= AI_READ_RECOMMENDED.day + 3; i++) {
                assert.equal((await readRecipeRequest(text(cookie), depsWith(f, clock))).status, 200);
            }
            const after = noticesFor(email);
            assert.equal(after.length, 2, 'one more, for the day');
            assert.match(after[1].body, /has used more than 10 AI recipe reads today \(UTC\)\./);
            assert.match(after[1].body, /Today \(UTC\): 11 of 20/);
            // The next UTC day: past 10 again sends one more; the month never sends again.
            const day2 = minutes(new Date('2026-12-15T08:00:00.000Z'));
            for (let i = 1; i <= AI_READ_RECOMMENDED.day + 2; i++) await readRecipeRequest(text(cookie), depsWith(f, day2));
            assert.equal(noticesFor(email).length, 3);
            assert.ok(noticesFor(email).every(m => !m.body.includes('undefined')));
        });

        it('a read that is given back (a photo the check refused) sends no email; the next kept read does', async () => {
            const refusing = fakes('reject');
            const ok = fakes();
            const { cookie, userId, email, ents } = await account();
            const clock = minutes(new Date('2026-12-18T08:00:00.000Z'));
            await ents.addUsage(userId, `plus#${monthKey(new Date('2026-12-18T08:00:00.000Z'))}`, AI_READ_RECOMMENDED.month);
            for (let i = 0; i < 3; i++) {
                const res = await readRecipeRequest(photo(cookie), depsWith(refusing, clock)).catch((e: unknown) => e);
                assert.ok(res instanceof AiError && res.code === 'ai_image_rejected');
            }
            assert.equal(noticesFor(email).length, 0, 'refused photos gave their reads back, so nothing passed the level');
            assert.equal((await readRecipeRequest(photo(cookie), depsWith(ok, clock))).status, 200);
            assert.equal(noticesFor(email).length, 1);
            assert.match(noticesFor(email)[0].body, /This month \(UTC\): 51 of /);
        });

        it('a read the model turned down still counts, so it is final and can send the email', async () => {
            const { cookie, userId, email, ents } = await account();
            const at = new Date('2026-12-19T08:00:00.000Z');
            await ents.addUsage(userId, `plus#${monthKey(at)}`, AI_READ_RECOMMENDED.month);
            const f = fakes();
            const notFood: AiProvider = { name: 'bedrock', model: 'm', async readRecipe() { throw new AiError('ai_not_food', 'not food'); } };
            await assert.rejects(readRecipeRequest(text(cookie), depsWith(f, fixed(at), { provider: () => notFood })), { code: 'ai_not_food' });
            assert.equal(noticesFor(email).length, 1);
        });

        it('reads that cross the level together send one email', async () => {
            const f = fakes();
            const { cookie, userId, email, ents } = await account();
            const at = new Date('2026-12-16T08:00:00.000Z');
            await ents.addUsage(userId, `plus#${monthKey(at)}`, AI_READ_RECOMMENDED.month);
            const results = await Promise.all(Array.from({ length: AI_BURST_LIMIT.limit }, () => readRecipeRequest(text(cookie), depsWith(f, fixed(at)))));
            assert.ok(results.every(r => r.status === 200));
            assert.equal(noticesFor(email).length, 1);
        });

        it('a notice that fails or hangs never blocks or fails the read, and the address stays out of the logs', async () => {
            const f = fakes();
            const { cookie, userId, email, ents } = await account();
            const at = new Date('2026-12-17T08:00:00.000Z');
            await ents.addUsage(userId, `plus#${monthKey(at)}`, AI_READ_RECOMMENDED.month + 5);
            const logged: string[] = [];
            const original = { warn: console.warn, error: console.error, info: console.info, log: console.log };
            const capture = (...args: unknown[]) => { logged.push(args.map(String).join(' ')); };
            Object.assign(console, { warn: capture, error: capture, info: capture, log: capture });
            try {
                const failing = { ...h, notifyOwner: async (m: NoticeMessage) => { throw new Error(`SNS down for ${m.body}`); } };
                const res = await readRecipeRequest(photo(cookie), depsWith(f, fixed(at), { accounts: async () => failing }));
                assert.equal(res.status, 200);
                // A hang is cut off at the 2 s limit.
                const other = await account();
                await other.ents.addUsage(other.userId, `plus#${monthKey(at)}`, AI_READ_RECOMMENDED.month + 5);
                const hanging = { ...h, notifyOwner: () => new Promise<void>(() => {}) };
                const started = Date.now();
                const slow = await readRecipeRequest(photo(other.cookie), depsWith(f, fixed(at), { accounts: async () => hanging }));
                assert.equal(slow.status, 200);
                assert.ok(Date.now() - started < 3_000, `took ${Date.now() - started} ms`);
            } finally {
                Object.assign(console, original);
            }
            assert.ok(logged.some(l => l.includes('heavy-use notice failed')));
            assert.ok(!logged.some(l => l.includes(email) || l.includes('@example.com')), 'no address in the logs');
        });

        it('no notice and no AI for accounts without paid Plus, however much they paste', async () => {
            const f = fakes();
            const before = h.ownerNotices.length;
            for (const record of [{ trialStartedAt: '2026-10-01T00:00:00.000Z' }, { trialStartedAt: '2026-12-06T00:00:00.000Z' }] as EntitlementRecord[]) {
                const { cookie, userId, ents } = await account(record);
                await ents.addUsage(userId, `plus#${monthKey(START)}`, AI_READ_RECOMMENDED.month + 10);
                const clock = minutes(START);
                for (let i = 0; i < 3; i++) {
                    const json = await (await readRecipeRequest(text(cookie), depsWith(f, clock))).json();
                    assert.equal(json.provider, 'builtin');
                }
                assert.equal((await readRecipeRequest(photo(cookie), depsWith(f, clock))).status, 403);
            }
            assert.equal(f.reads, 0);
            assert.equal(f.checks, 0);
            assert.equal(h.ownerNotices.length, before);
        });

        it('signing up still sends exactly the new-account notice, and no heavy-use one', async () => {
            const before = { signups: h.notices.length, owner: h.ownerNotices.length };
            await signIn(h, `brand.new.${backend.name.length}@example.com`);
            assert.equal(h.notices.length, before.signups + 1);
            assert.equal(h.ownerNotices.length, before.owner);
        });
    });
}
