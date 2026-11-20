import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { blockedOnWebhookRole, WEBHOOK_PATH, WEBHOOK_ROLE } from './webhook-only';

describe('blockedOnWebhookRole', () => {
    it('lets everything through on the web function', () => {
        for (const path of ['/', '/api/recipes/parse', '/api/stripe/webhook', '/account']) {
            assert.equal(blockedOnWebhookRole(path, undefined), false, path);
            assert.equal(blockedOnWebhookRole(path, 'web'), false, path);
        }
    });
    it('on the webhook function, serves only the webhook', () => {
        assert.equal(blockedOnWebhookRole(WEBHOOK_PATH, WEBHOOK_ROLE), false);
        assert.equal(blockedOnWebhookRole(`${WEBHOOK_PATH}/`, WEBHOOK_ROLE), false);
        for (const path of ['/', '/api/recipes/parse', '/api/search', '/api/auth/sign-in/magic-link', '/account', '/api/stripe/webhookx', '/api/stripe/checkout']) {
            assert.equal(blockedOnWebhookRole(path, WEBHOOK_ROLE), true, path);
        }
    });
});
