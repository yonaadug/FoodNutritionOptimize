import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { blockedOnWebhookRole, WEBHOOK_PATH, WEBHOOK_ROLE, webhookRoleAnswer } from './webhook-only';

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

describe('webhookRoleAnswer', () => {
    it('on the web function, the app answers everything, the readiness path included', () => {
        for (const path of ['/', '/api/meta', WEBHOOK_PATH]) assert.equal(webhookRoleAnswer(path, 'GET', undefined), 'next', path);
    });
    it('on the webhook function, the Lambda Web Adapter readiness probe gets a 200, so the function becomes ready', () => {
        // Dockerfile.lambda: AWS_LWA_READINESS_CHECK_PATH=/api/meta, and only 200-299 counts as healthy.
        assert.equal(webhookRoleAnswer('/api/meta', 'GET', WEBHOOK_ROLE), 'ready');
        assert.equal(webhookRoleAnswer('/api/meta', 'HEAD', WEBHOOK_ROLE, '/api/meta'), 'ready');
        assert.equal(webhookRoleAnswer('/healthz', 'GET', WEBHOOK_ROLE, '/healthz'), 'ready', 'follows AWS_LWA_READINESS_CHECK_PATH');
        assert.equal(webhookRoleAnswer('/api/meta', 'POST', WEBHOOK_ROLE), 'not_found', 'only GET or HEAD');
        assert.equal(webhookRoleAnswer('/api/meta', 'GET', WEBHOOK_ROLE, '/healthz'), 'not_found', 'only the configured probe');
    });
    it('on the webhook function, the webhook goes to the app and everything else is a 404', () => {
        assert.equal(webhookRoleAnswer(WEBHOOK_PATH, 'POST', WEBHOOK_ROLE), 'next');
        for (const path of ['/', '/api/recipes/parse', '/api/stripe/checkout', '/api/stripe/portal', '/api/me', '/account']) {
            assert.equal(webhookRoleAnswer(path, 'GET', WEBHOOK_ROLE), 'not_found', path);
            assert.equal(webhookRoleAnswer(path, 'POST', WEBHOOK_ROLE), 'not_found', path);
        }
    });
});
