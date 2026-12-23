import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadAuthConfig } from '@/lib/auth/config';
import { EntitlementStore } from '@/lib/user-store/entitlements';
import { event, signatureHeader, TEST_ENV, webhookRequest } from './testing/fake-stripe';

/**
 * The webhook's own Lambda (docs/aws/infra-example/cdk, APP_ROLE=stripe-webhook) has the
 * Stripe keys and the table, and nothing for sign-in: no AUTH_SECRET, no AUTH_BASE_URL,
 * NODE_ENV=production. The real route must still verify and process events there.
 */
describe('POST /api/stripe/webhook on the webhook Lambda (no sign-in settings)', () => {
    const saved = { ...process.env };
    let dir: string;

    before(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-webhook-'));
        for (const name of ['AUTH_SECRET', 'AUTH_BASE_URL', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET']) delete process.env[name];
        Object.assign(process.env, {
            NODE_ENV: 'production',
            NEXT_PUBLIC_SITE_URL: 'https://nutritiondictionary.com',
            APP_ROLE: 'stripe-webhook',
            USER_STORE: 'sqlite',
            APP_DB_PATH: path.join(dir, 'app.db'),
            ...TEST_ENV,
        });
    });
    after(() => {
        for (const name of Object.keys(process.env)) if (!(name in saved)) delete process.env[name];
        Object.assign(process.env, saved);
        fs.rmSync(dir, { recursive: true, force: true });
    });

    it('the sign-in settings would refuse to load here', () => {
        assert.throws(() => loadAuthConfig(process.env), /AUTH_SECRET is required/);
    });

    it('the route verifies the signature and processes events without them', async () => {
        const { POST } = await import('@/app/api/stripe/webhook/route');
        const unsigned = JSON.stringify(event('customer.subscription.updated', { id: 'sub_x', customer: 'cus_x' }));
        const bad = await POST(webhookRequest(unsigned, null));
        assert.equal(bad.status, 400);
        assert.equal((await bad.json()).code, 'invalid_signature');

        // An unknown customer: verified, acknowledged, recorded as processed (so a redelivery is a duplicate).
        const evt = event('customer.subscription.updated', { id: 'sub_x', customer: 'cus_nobody' });
        const payload = JSON.stringify(evt);
        const ok = await POST(webhookRequest(payload, signatureHeader(payload)));
        assert.equal(ok.status, 200, await ok.clone().text());
        assert.deepEqual(await ok.json(), { received: true });
        const again = await POST(webhookRequest(payload, signatureHeader(payload)));
        assert.equal((await again.json()).duplicate, true);

        const { getWebhookDeps } = await import('./webhook-deps');
        const deps = await getWebhookDeps();
        assert.equal(await new EntitlementStore(deps.table).eventProcessed(evt.id), true);
        assert.equal(deps.stripe.config.ok, true);
    });
});
