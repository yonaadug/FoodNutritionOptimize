#!/usr/bin/env node
// Billing end to end on local production servers, with no request ever reaching Stripe
// (docs/STRIPE_PLAN.md §7, "Against stripe-mock"). Needs a build and stripe-mock:
//
//   npm run build
//   docker run --rm -d -p 12111:12111 stripe/stripe-mock
//   node --import ./lib/testing/register.mjs scripts/billing-e2e/run.mjs
//
// It starts three servers from the build, all on one scratch SQLite user store:
//   web      :3840  the site, test mode, Stripe calls to a stateful mock in front of stripe-mock
//   webhook  :3841  the webhook Lambda as the CDK runs it: APP_ROLE=stripe-webhook,
//                   NODE_ENV=production, no AUTH_SECRET or AUTH_BASE_URL
//   live     :3842  a live-mode site whose live key is refused (no STRIPE_ALLOW_LIVE)
// and checks Checkout, the webhook, the paid-AI gate (POST /api/recipes/parse with
// AI_PROVIDER=mock), the portal and account deletion. Exit code 1 if any check fails.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Stripe from 'stripe';
import { AI_BURST_LIMIT, AI_READ_LIMITS } from '../../lib/billing/entitlements.ts';
import { POLICY_VERSIONS } from '../../lib/legal.ts';
import { EntitlementStore } from '../../lib/user-store/entitlements.ts';
import { SqliteTable } from '../../lib/user-store/sqlite-table.ts';
import { startStatefulStripeMock } from './stateful-stripe-mock.mjs';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PORTS = { web: Number(process.env.E2E_WEB_PORT || 3840), webhook: Number(process.env.E2E_WEBHOOK_PORT || 3841), live: Number(process.env.E2E_LIVE_PORT || 3842) };
const SECRET = 'sk_test_e2eLocalOnlyNeverSentToStripe0000';
const WHSEC = 'whsec_e2e_local_only';
const DAY = 86_400;
const now = () => Math.floor(Date.now() / 1000);

const results = [];
function check(area, name, ok, detail = '') {
    results.push({ area, name, ok: Boolean(ok), detail });
    console.log(`${ok ? 'PASS' : 'FAIL'}  [${area}] ${name}${detail ? `  (${detail})` : ''}`);
}

// ---------------------------------------------------------------- servers
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-billing-e2e-'));
const dbPath = path.join(scratch, 'app.db');
const mock = await startStatefulStripeMock(Number(process.env.E2E_MOCK_PORT || 12120));
const mockUrl = `http://localhost:${mock.port}`;
const baseEnv = { PATH: process.env.PATH, HOME: process.env.HOME, NEXT_TELEMETRY_DISABLED: '1', USER_STORE: 'sqlite', APP_DB_PATH: dbPath, AI_PROVIDER: 'mock' };
const testStripe = { STRIPE_MODE: 'test', STRIPE_TEST_SECRET_KEY: SECRET, STRIPE_TEST_WEBHOOK_SECRET: WHSEC, STRIPE_TEST_API_BASE: mockUrl };

const servers = [];
function start(name, args, env, cwd = appDir) {
    const child = spawn(process.execPath, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    const s = { name, child, out: '' };
    child.stdout.on('data', d => { s.out += d; });
    child.stderr.on('data', d => { s.out += d; });
    servers.push(s);
    return s;
}
async function ready(url, accept = [200]) {
    for (let i = 0; i < 150; i++) {
        try {
            if (accept.includes((await fetch(url)).status)) return;
        } catch { /* not up yet */ }
        await new Promise(r => setTimeout(r, 200));
    }
    throw new Error(`${url} never came up`);
}
const web = start('web', ['scripts/standalone.mjs'], { ...baseEnv, ...testStripe, PORT: String(PORTS.web), AUTH_BASE_URL: `http://localhost:${PORTS.web}` });
await ready(`http://localhost:${PORTS.web}/api/meta`);
// The webhook Lambda's environment (docs/aws/infra-example/cdk), minus SSM and DynamoDB.
const hook = start('webhook', ['server.js'], {
    ...baseEnv, ...testStripe, NODE_ENV: 'production', PORT: String(PORTS.webhook), HOSTNAME: '127.0.0.1',
    APP_ROLE: 'stripe-webhook', NEXT_PUBLIC_SITE_URL: 'https://nutritiondictionary.com', AWS_LWA_READINESS_CHECK_PATH: '/api/meta',
}, path.join(appDir, '.next', 'standalone'));
// Up at all (any answer); whether the readiness probe passes is checked in section 6.
await ready(`http://localhost:${PORTS.webhook}/api/meta`, [200, 404]);
const live = start('live', ['scripts/standalone.mjs'], {
    ...baseEnv, PORT: String(PORTS.live), AUTH_BASE_URL: `http://localhost:${PORTS.live}`,
    STRIPE_MODE: 'live', STRIPE_SECRET_KEY: 'sk_live_e2e_fake_refused_here', STRIPE_WEBHOOK_SECRET: WHSEC,
});
await ready(`http://localhost:${PORTS.live}/api/meta`);

const table = new SqliteTable(dbPath);
const ents = new EntitlementStore(table);

// ---------------------------------------------------------------- helpers
let ip = 0;
const site = port => `http://localhost:${port}`;
async function req(port, pathname, { method = 'GET', cookie, json, body, headers = {}, origin = site(port) } = {}) {
    const h = { 'x-forwarded-for': `10.9.${(++ip >> 8) & 255}.${ip & 255}`, ...headers };
    if (method !== 'GET') h.origin = origin;
    if (cookie) h.cookie = cookie;
    if (json !== undefined) h['content-type'] = 'application/json';
    const res = await fetch(`${site(port)}${pathname}`, { method, headers: h, body: json !== undefined ? JSON.stringify(json) : body, redirect: 'manual' });
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data, headers: res.headers };
}
let users = 0;
async function signIn(label) {
    const email = `e2e-${label}-${++users}@example.com`;
    const before = web.out.length;
    // The boxes on the sign-in page (lib/consent.ts): a pending-consent cookie first.
    const ticked = await req(PORTS.web, '/api/consent', { method: 'POST', json: { acceptTerms: true, ageConfirmed: true, healthDataConsent: true, versions: POLICY_VERSIONS } });
    const pending = ticked.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
    const asked = await req(PORTS.web, '/api/auth/sign-in/magic-link', { method: 'POST', cookie: pending, json: { email, callbackURL: '/account', errorCallbackURL: '/account/sign-in' } });
    if (asked.status !== 200) throw new Error(`sign-in request ${asked.status} ${JSON.stringify(asked.data)}`);
    let link;
    for (let i = 0; i < 50 && !link; i++) {
        link = web.out.slice(before).match(/\[auth\] (http:\/\/\S+)/)?.[1];
        if (!link) await new Promise(r => setTimeout(r, 100));
    }
    const verify = `/api/auth/magic-link/verify?${new URL(link).searchParams}`;
    const res = await fetch(`${site(PORTS.web)}${verify}`, { redirect: 'manual', headers: { 'x-forwarded-for': `10.8.0.${users}`, cookie: pending } });
    const cookie = res.headers.getSetCookie().map(c => c.split(';')[0]).filter(c => !c.endsWith('=')).join('; ');
    await req(PORTS.web, '/api/consent', { method: 'POST', cookie: `${cookie}; ${pending}`, json: { usePending: true } });
    const me = await req(PORTS.web, '/api/me', { cookie });
    return { email, cookie, userId: me.data.user.id };
}
const me = async (u, port = PORTS.web) => (await req(port, '/api/me', { cookie: u.cookie })).data.user.plan;
const calls = async () => (await fetch(`${mockUrl}/__mock/calls`)).json();
const putSub = (id, sub) => fetch(`${mockUrl}/__mock/subscriptions/${id}`, { method: 'PUT', body: JSON.stringify(sub) });
const subscription = (customer, userId, extra = {}) => ({
    customer, status: 'active', cancel_at_period_end: false, cancel_at: null, metadata: { userId },
    items: { object: 'list', data: [{ id: 'si_e2e', current_period_end: now() + 30 * DAY, price: { id: 'price_e2e_monthly', recurring: { interval: 'month' } } }] },
    ...extra,
});
let evtSeq = 0;
const event = (type, object, extra = {}) => ({ id: `evt_e2e_${Date.now()}_${++evtSeq}`, object: 'event', api_version: '2026-10-28.endive', created: now(), livemode: false, type, data: { object }, ...extra });
async function deliver(evt, { port = PORTS.webhook, secret = WHSEC, signature } = {}) {
    const payload = JSON.stringify(evt);
    const header = signature === undefined ? Stripe.webhooks.generateTestHeaderString({ payload, secret }) : signature;
    const headers = { 'content-type': 'application/json' };
    if (header !== null) headers['stripe-signature'] = header;
    const res = await fetch(`${site(port)}/api/stripe/webhook`, { method: 'POST', headers, body: payload });
    return { status: res.status, data: await res.json().catch(() => null) };
}
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const photo = (u, port = PORTS.web) => req(port, '/api/recipes/parse', { method: 'POST', cookie: u?.cookie, body: PNG, headers: { 'content-type': 'image/png', 'sec-fetch-site': 'same-origin' } });
const UNSURE = 'Chicken and rice\n2 chicken breasts\n1 cup rice\na big handful of broccoli\nsome soy sauce';
const unsureText = u => req(PORTS.web, '/api/recipes/parse', { method: 'POST', cookie: u?.cookie, json: { text: UNSURE }, headers: { 'sec-fetch-site': 'same-origin' } });

try {
    // ------------------------------------------------------------ 1. Checkout
    await fetch(`${mockUrl}/__mock/prices`, { method: 'PUT', body: JSON.stringify([
        { id: 'price_e2e_monthly', object: 'price', lookup_key: 'plus_monthly', active: true },
        { id: 'price_e2e_annual', object: 'price', lookup_key: 'plus_annual', active: true },
    ]) });
    const out = await req(PORTS.web, '/api/stripe/checkout', { method: 'POST', json: { interval: 'month' } });
    check('1 checkout', 'signed out is a 401', out.status === 401, `${out.status} ${out.data.code}`);
    const trial = await signIn('trial');
    const free = await signIn('free');
    await ents.update(free.userId, r => ({ ...r, trialStartedAt: new Date(Date.now() - 30 * DAY * 1000).toISOString() }));
    check('1 checkout', 'fixtures: a trial account and a free account', (await me(trial)).plan === 'trial' && (await me(free)).plan === 'free');
    const evil = await req(PORTS.web, '/api/stripe/checkout', { method: 'POST', cookie: trial.cookie, json: { interval: 'month' }, origin: 'https://evil.example' });
    check('1 checkout', 'a cross-site request is refused', evil.status === 403, String(evil.status));
    for (const u of [trial, free]) {
        for (const [interval, price] of [['month', 'price_e2e_monthly'], ['year', 'price_e2e_annual']]) {
            const res = await req(PORTS.web, '/api/stripe/checkout', { method: 'POST', cookie: u.cookie, json: { interval } });
            const session = (await calls()).filter(c => c.path === '/v1/checkout/sessions').at(-1);
            const p = session?.params ?? {};
            const ok = res.status === 200 && /^https:\/\/checkout\.stripe\.com\//.test(res.data.url) && p.line_items?.['0']?.price === price
                && p.client_reference_id === u.userId && p.metadata?.userId === u.userId && p.subscription_data?.metadata?.userId === u.userId
                && p.success_url === `${site(PORTS.web)}/plus/welcome?session_id={CHECKOUT_SESSION_ID}` && p.cancel_url === `${site(PORTS.web)}/pricing` && p.mode === 'subscription';
            check('1 checkout', `${u === trial ? 'trial' : 'free'} account starts Checkout, ${interval}ly (stripe-mock accepted the params)`, ok, `${res.status} price=${p.line_items?.['0']?.price} ref=${p.client_reference_id === u.userId}`);
        }
    }
    const rejected = (await calls()).filter(c => c.rejectedBy);
    check('1 checkout', 'stripe-mock rejected none of the app\'s requests', rejected.length === 0, rejected.map(c => `${c.method} ${c.path}: ${c.error}`).join('; '));
    check('1 checkout', 'one Stripe customer per account, with metadata.userId', (await calls()).filter(c => c.path === '/v1/customers').length === 2);
    check('1 checkout', 'price ids come from lookup keys (no STRIPE_TEST_PRICE_* set), listed once', (await calls()).filter(c => c.path === '/v1/prices').length === 1);
    const customerOf = async u => (await ents.get(u.userId)).stripeCustomerId;

    // ------------------------------------------------------------ 2. webhook (to the Lambda-shaped server)
    const subId = `sub_e2e_trial_${Date.now()}`;
    const cus = await customerOf(trial);
    await putSub(subId, subscription(cus, trial.userId));
    const completed = event('checkout.session.completed', { id: 'cs_test_e2e', object: 'checkout.session', mode: 'subscription', client_reference_id: trial.userId, customer: cus, subscription: subId, metadata: { userId: trial.userId } });
    const noSig = await deliver(completed, { signature: null });
    const badSig = await deliver(completed, { secret: 'whsec_wrong' });
    const tampered = await fetch(`${site(PORTS.webhook)}/api/stripe/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', 'stripe-signature': Stripe.webhooks.generateTestHeaderString({ payload: '{}', secret: WHSEC }) }, body: JSON.stringify(completed) });
    check('2 webhook', 'missing signature: 400, nothing processed', noSig.status === 400 && (await me(trial)).plan === 'trial', `${noSig.status}`);
    check('2 webhook', 'wrong secret: 400; tampered body: 400', badSig.status === 400 && tampered.status === 400, `${badSig.status}/${tampered.status}`);
    check('2 webhook', 'after bad signatures the subscription was never read from Stripe', !(await calls()).some(c => c.path === `/v1/subscriptions/${subId}`));
    const first = await deliver(completed);
    const planAfter = await me(trial);
    check('2 webhook', `checkout.session.completed (on the APP_ROLE=stripe-webhook server, no AUTH_SECRET): Plus with ${AI_READ_LIMITS.plus.limit} AI reads`, first.status === 200 && planAfter.plan === 'plus' && planAfter.features.aiReads && planAfter.aiReads.limit === AI_READ_LIMITS.plus.limit, `${first.status} ${JSON.stringify(first.data)} plan=${planAfter.plan}`);
    const recordBefore = await ents.get(trial.userId);
    const dup = await deliver(completed);
    const recordAfter = await ents.get(trial.userId);
    check('2 webhook', 'the same event twice: one change (duplicate, record untouched)', dup.status === 200 && dup.data.duplicate === true && recordAfter.updatedAt === recordBefore.updatedAt);
    // Out of order: a stale "updated: active" after the deletion can't bring Plus back.
    await putSub(subId, subscription(cus, trial.userId, { status: 'canceled' }));
    const staleActive = event('customer.subscription.updated', subscription(cus, trial.userId, { id: subId }));
    await deliver(event('customer.subscription.deleted', subscription(cus, trial.userId, { id: subId, status: 'canceled' })));
    await deliver(staleActive);
    check('2 webhook', 'out of order: stale "updated: active" after "deleted" leaves the account cancelled', (await me(trial)).plan !== 'plus');
    await putSub(subId, subscription(cus, trial.userId));
    await deliver(event('customer.subscription.updated', { id: subId, customer: cus }));
    check('2 webhook', 'customer.subscription.updated (re-read): active again', (await me(trial)).features.aiReads === true);
    await putSub(subId, subscription(cus, trial.userId, { status: 'past_due' }));
    const failed = await deliver(event('invoice.payment_failed', { id: 'in_e2e', object: 'invoice', customer: cus, parent: { subscription_details: { subscription: subId } } }));
    const failing = await me(trial);
    check('2 webhook', 'invoice.payment_failed: past_due, card flagged, Plus in grace, AI off', failed.status === 200 && failing.plan === 'plus' && failing.subscription.paymentProblem && !failing.features.aiReads);
    await putSub(subId, subscription(cus, trial.userId));
    const paid = await deliver(event('invoice.paid', { id: 'in_e2e', object: 'invoice', customer: cus, subscription: subId }));
    const healed = await me(trial);
    check('2 webhook', 'invoice.paid (pre-2025 invoice shape): flag cleared, AI back', paid.status === 200 && !healed.subscription.paymentProblem && healed.features.aiReads);
    await deliver(event('invoice.payment_failed', { id: 'in_e2e_old', object: 'invoice', customer: cus, subscription: subId }, { created: now() - 3600 }));
    check('2 webhook', 'a late invoice.payment_failed after recovery doesn\'t flag the card', !(await me(trial)).subscription.paymentProblem);
    const created = await deliver(event('customer.subscription.created', { id: subId, customer: cus }));
    check('2 webhook', 'customer.subscription.created: 200', created.status === 200);
    const stranger = await deliver(event('customer.subscription.updated', { id: 'sub_stranger', customer: 'cus_stranger' }));
    check('2 webhook', 'unknown customer: 200, ignored, nothing read', stranger.status === 200 && !(await calls()).some(c => c.path === '/v1/subscriptions/sub_stranger'));
    const other = await deliver(event('customer.created', { id: 'cus_x' }));
    check('2 webhook', 'an unhandled event type: 200 ignored', other.status === 200 && other.data.ignored === true);
    const liveEvt = await deliver(event('customer.subscription.deleted', { id: subId, customer: cus }, { livemode: true }));
    check('2 webhook', 'a live-mode event on the test site: acknowledged, ignored', liveEvt.status === 200 && liveEvt.data.ignored === true && (await me(trial)).features.aiReads);
    const onWeb = await deliver(event('customer.subscription.updated', { id: subId, customer: cus }), { port: PORTS.web });
    const onWebBad = await deliver(event('customer.subscription.updated', { id: subId, customer: cus }), { port: PORTS.web, signature: null });
    check('2 webhook', 'the web server\'s own webhook route works too (and needs a signature)', onWeb.status === 200 && onWebBad.status === 400);

    // ------------------------------------------------------------ 3. the paid-AI gate through POST /api/recipes/parse
    // The subscriber's 14-day app trial is long over, so without a good subscription the plan is free.
    await ents.update(trial.userId, r => ({ ...r, trialStartedAt: new Date(Date.now() - 60 * DAY * 1000).toISOString() }));
    // One account may make AI_BURST_LIMIT AI reads per fixed window (lib/billing/ai-gate.ts). Before a read
    // that should go through, wait for the next window when this one is used up.
    const burst = { window: -1, used: 0 };
    const aiSlot = async () => {
        const window = Math.floor(Date.now() / 1000 / AI_BURST_LIMIT.windowSeconds);
        if (window !== burst.window) Object.assign(burst, { window, used: 0 });
        if (burst.used >= AI_BURST_LIMIT.limit) {
            await new Promise(r => setTimeout(r, ((window + 1) * AI_BURST_LIMIT.windowSeconds * 1000) - Date.now() + 250));
            Object.assign(burst, { window: window + 1, used: 0 });
        }
        burst.used++;
    };
    await aiSlot();
    const a = await photo(trial);
    const used = (await me(trial)).aiReads;
    check('3 AI gate', `active: a photo is read by AI (mock provider), one AI read of ${AI_READ_LIMITS.plus.limit} used (1 of ${AI_READ_LIMITS.plus.perDay} today)`,
        a.status === 200 && a.data.ingredients?.length > 0 && used.used === 1 && used.limit === AI_READ_LIMITS.plus.limit && used.today?.used === 1 && used.today?.limit === AI_READ_LIMITS.plus.perDay, `${a.status} used=${used.used}/${used.limit}`);
    await aiSlot();
    const t = await unsureText(trial);
    check('3 AI gate', 'active: unsure pasted text is read by AI (no aiNote), a second read used', t.status === 200 && !t.data.aiNote && (await me(trial)).aiReads.used === 2, `${t.status} note=${t.data.aiNote?.code}`);
    const signedOut = await photo(null);
    check('3 AI gate', 'signed out: 401 sign_in_required', signedOut.status === 401 && signedOut.data.code === 'sign_in_required');
    const trial2 = await signIn('trial2');
    for (const [label, u] of [['free', free], ['app trial', trial2]]) {
        const r = await photo(u);
        const txt = await unsureText(u);
        check('3 AI gate', `${label}: photo 403 plus_required; unsure text gets the free read with aiNote plus_required`, r.status === 403 && r.data.code === 'plus_required' && txt.status === 200 && txt.data.aiNote?.code === 'plus_required', `${r.status} ${r.data.code} / ${txt.data.aiNote?.code}`);
    }
    const statuses = { past_due: 'plus', unpaid: 'free', canceled: 'free', incomplete: 'free', incomplete_expired: 'free', paused: 'free', trialing: 'plus' };
    for (const [status, plan] of Object.entries(statuses)) {
        await putSub(subId, subscription(cus, trial.userId, { status }));
        const sent = await deliver(event('customer.subscription.updated', { id: subId, customer: cus }));
        const r = await photo(trial);
        const p = await me(trial);
        check('3 AI gate', `${status}: AI refused at once (403 plus_required); plan ${plan}, week planner ${plan === 'plus' ? 'on' : 'off'}`,
            sent.status === 200 && r.status === 403 && r.data.code === 'plus_required' && p.plan === plan && p.features.weekPlanner === (plan === 'plus'),
            `${r.status} ${r.data.code} plan=${p.plan} week=${p.features.weekPlanner} upgrade=${r.data.details?.upgradeUrl}`);
        await putSub(subId, subscription(cus, trial.userId));
        await deliver(event('customer.subscription.updated', { id: subId, customer: cus }));
        await aiSlot();
        const back = await photo(trial);
        check('3 AI gate', `resubscribed / paid after ${status}: AI allowed again`, back.status === 200, String(back.status));
    }
    await putSub(subId, subscription(cus, trial.userId, { cancel_at: now() - 60, cancel_at_period_end: false }));
    await deliver(event('customer.subscription.updated', { id: subId, customer: cus }));
    const passed = await photo(trial);
    check('3 AI gate', 'cancel date passed (no deleted event yet): AI refused', passed.status === 403 && passed.data.code === 'plus_required', String(passed.status));
    const endAt = now() + 5 * DAY;
    await putSub(subId, subscription(cus, trial.userId, { cancel_at_period_end: true, cancel_at: endAt, items: { object: 'list', data: [{ id: 'si', current_period_end: endAt, price: { id: 'price_e2e_monthly', recurring: { interval: 'month' } } }] } }));
    await deliver(event('customer.subscription.updated', { id: subId, customer: cus }));
    await aiSlot();
    const cpe = await photo(trial);
    const cpePlan = await me(trial);
    check('3 AI gate', 'cancel_at_period_end before the period end: AI still allowed; account page says cancelling', cpe.status === 200 && cpePlan.subscription.cancelAtPeriodEnd, String(cpe.status));
    const usedNow = (await me(trial)).aiReads.used;
    check('3 AI gate', 'refusals never used an AI read', usedNow === 2 + Object.keys(statuses).length + 1, `used=${usedNow}`);

    // ------------------------------------------------------------ 1/4. subscriber -> portal; portal; resubscribe
    await putSub(subId, subscription(cus, trial.userId));
    await deliver(event('customer.subscription.updated', { id: subId, customer: cus }));
    const sessionsBefore = (await calls()).filter(c => c.path === '/v1/checkout/sessions').length;
    const again = await req(PORTS.web, '/api/stripe/checkout', { method: 'POST', cookie: trial.cookie, json: { interval: 'year' } });
    const portalCall = (await calls()).filter(c => c.path === '/v1/billing_portal/sessions').at(-1);
    check('1 checkout', 'an existing Plus subscriber is sent to the Customer Portal instead', again.status === 200 && again.data.portal === true && /^https:\/\/billing\.stripe\.com\//.test(again.data.url)
        && (await calls()).filter(c => c.path === '/v1/checkout/sessions').length === sessionsBefore && portalCall?.params.customer === cus, `${again.status} ${again.data.url}`);
    const portal = await req(PORTS.web, '/api/stripe/portal', { method: 'POST', cookie: trial.cookie, json: {} });
    const pc = (await calls()).filter(c => c.path === '/v1/billing_portal/sessions').at(-1);
    check('4 portal', 'Manage subscription: a portal session for our customer, returning to /account', portal.status === 200 && /^https:\/\/billing\.stripe\.com\//.test(portal.data.url) && pc.params.customer === cus && pc.params.return_url === `${site(PORTS.web)}/account`);
    const noCustomer = await req(PORTS.web, '/api/stripe/portal', { method: 'POST', cookie: trial2.cookie, json: {} });
    check('4 portal', 'no customer yet: 409', noCustomer.status === 409);
    await fetch(`${mockUrl}/__mock/fail`, { method: 'POST', body: JSON.stringify({ method: 'POST', path: '/v1/billing_portal/sessions', status: 500, times: 3 }) });
    const portalDown = await req(PORTS.web, '/api/stripe/portal', { method: 'POST', cookie: trial.cookie, json: {} });
    check('4 portal', 'Stripe failing: a friendly 502', portalDown.status === 502 && portalDown.data.code === 'billing_unavailable', `${portalDown.status} ${portalDown.data.error}`);

    // Resubscribe after a full cancellation.
    await putSub(subId, subscription(cus, trial.userId, { status: 'canceled' }));
    await deliver(event('customer.subscription.deleted', { id: subId, customer: cus }));
    const dead = await photo(trial);
    const re = await req(PORTS.web, '/api/stripe/checkout', { method: 'POST', cookie: trial.cookie, json: { interval: 'year' } });
    const sub2 = `sub_e2e_again_${Date.now()}`;
    await putSub(sub2, subscription(cus, trial.userId, { items: { object: 'list', data: [{ id: 'si2', current_period_end: now() + 365 * DAY, price: { id: 'price_e2e_annual', recurring: { interval: 'year' } } }] } }));
    await deliver(event('checkout.session.completed', { id: 'cs_again', object: 'checkout.session', mode: 'subscription', client_reference_id: trial.userId, customer: cus, subscription: sub2 }));
    await aiSlot();
    const restored = await photo(trial);
    const rp = await me(trial);
    check('3 AI gate', 'cancelled -> new Checkout (not the portal) -> paid: AI restored, yearly', dead.status === 403 && re.status === 200 && !re.data.portal && restored.status === 200 && rp.subscription.interval === 'year', `${dead.status} ${re.status} ${restored.status}`);

    // ------------------------------------------------------------ 5. test vs live
    const onLive = await me(trial, PORTS.live);
    const livePhoto = await photo(trial, PORTS.live);
    const liveCheckout = await req(PORTS.live, '/api/stripe/checkout', { method: 'POST', cookie: trial.cookie, json: { interval: 'month' } });
    const liveHook = await deliver(event('customer.subscription.updated', { id: sub2, customer: cus }), { port: PORTS.live });
    check('5 test vs live', 'a live key without STRIPE_ALLOW_LIVE=1 is refused: Checkout and webhook 503 billing_unavailable', liveCheckout.status === 503 && liveCheckout.data.code === 'billing_unavailable' && liveHook.status === 503, `${liveCheckout.status} ${liveHook.status}`);
    check('5 test vs live', 'the owner is told why in the server log', /Stripe live keys are refused here/.test(live.out));
    check('5 test vs live', 'the same test-mode subscription grants nothing on the live-mode site (not Plus, no AI)', onLive.plan !== 'plus' && !onLive.features.aiReads && livePhoto.status === 403, `plan=${onLive.plan} photo=${livePhoto.status}`);

    // ------------------------------------------------------------ 6. webhook Lambda role
    const probe = await fetch(`${site(PORTS.webhook)}/api/meta`);
    check('6 webhook role', 'Lambda Web Adapter readiness probe (GET /api/meta) is a 200, so the function becomes ready', probe.status === 200 && (await probe.text()) === 'ok', String(probe.status));
    for (const [method, p] of [['GET', '/'], ['GET', '/account'], ['GET', '/api/me'], ['POST', '/api/stripe/checkout'], ['POST', '/api/stripe/portal'], ['POST', '/api/recipes/parse'], ['POST', '/api/auth/sign-in/magic-link'], ['GET', '/api/search?q=apple']]) {
        const r = await fetch(`${site(PORTS.webhook)}${p}`, { method, headers: { 'content-type': 'application/json', origin: site(PORTS.webhook) }, body: method === 'POST' ? '{}' : undefined });
        check('6 webhook role', `${method} ${p} is a 404`, r.status === 404, String(r.status));
    }
    check('6 webhook role', 'it processed signed events (all of section 2 went to it) without AUTH_SECRET', !/AUTH_SECRET is required/.test(hook.out), hook.out.match(/"event":"billing\.webhook"/g)?.length + ' events logged');

    // ------------------------------------------------------------ 4. account deletion
    await fetch(`${mockUrl}/__mock/fail`, { method: 'POST', body: JSON.stringify({ method: 'DELETE', path: '/v1/subscriptions/', status: 500, times: 10 }) });
    const refused = await req(PORTS.web, '/api/account', { method: 'DELETE', cookie: trial.cookie, json: { confirmEmail: trial.email } });
    const stillThere = await req(PORTS.web, '/api/me', { cookie: trial.cookie });
    check('4 deletion', 'Stripe down: deletion refused (502 subscription_cancel_failed), account and subscription untouched', refused.status === 502 && refused.data.code === 'subscription_cancel_failed' && stillThere.data.user?.id === trial.userId && (await ents.get(trial.userId)).subscriptionStatus === 'active', `${refused.status} ${refused.data.code}`);
    mock.state.failures.length = 0;
    // A stray second subscription (Checkout finished in two tabs) is cancelled too.
    const stray = `sub_e2e_stray_${Date.now()}`;
    await putSub(stray, subscription(cus, trial.userId));
    const removed = await req(PORTS.web, '/api/account', { method: 'DELETE', cookie: trial.cookie, json: { confirmEmail: trial.email } });
    const s2 = await (await fetch(`${mockUrl}/__mock/subscriptions/${sub2}`)).json();
    const s3 = await (await fetch(`${mockUrl}/__mock/subscriptions/${stray}`)).json();
    const cancelCall = (await calls()).filter(c => c.method === 'DELETE' && c.path === `/v1/subscriptions/${sub2}`).at(-1);
    check('4 deletion', 'deletion cancels the subscription (prorate=false, invoice_now=false, accepted by stripe-mock) and the stray one, then deletes', removed.status === 200 && s2.status === 'canceled' && s3.status === 'canceled' && (cancelCall?.params.prorate ?? cancelCall?.query.prorate) === 'false' && (cancelCall?.params.invoice_now ?? cancelCall?.query.invoice_now) === 'false' && !cancelCall.rejectedBy && (await ents.get(trial.userId)) === null, `${removed.status} ${s2.status} ${s3.status} params=${JSON.stringify(cancelCall?.params)} query=${JSON.stringify(cancelCall?.query)} ent=${JSON.stringify(await ents.get(trial.userId))}`);
    const late = await deliver(event('customer.subscription.deleted', { id: sub2, customer: cus }));
    check('4 deletion', 'the deleted event that follows is acknowledged and ignored', late.status === 200 && (await ents.get(trial.userId)) === null);
    const finalRejected = (await calls()).filter(c => c.rejectedBy);
    check('all', 'stripe-mock accepted every request the app sent', finalRejected.length === 0, finalRejected.map(c => `${c.method} ${c.path}: ${c.error}`).join('; '));
    check('all', 'every Stripe request went to the local mock with the test key', (await calls()).every(c => c.auth.startsWith('Bearer sk_tes')), `${(await calls()).length} calls`);
} catch (err) {
    check('run', 'the run finished', false, err.stack);
} finally {
    for (const s of servers) s.child.kill('SIGTERM');
    mock.server.close();
    table.close?.();
    if (process.env.E2E_LOGS) for (const s of servers) fs.writeFileSync(path.join(process.env.E2E_LOGS, `${s.name}.log`), s.out);
    fs.rmSync(scratch, { recursive: true, force: true });
}

const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
