import { logError } from '@/lib/auth/log';
import { postWebhook } from '@/lib/billing/webhook';
import { getWebhookDeps } from '@/lib/billing/webhook-deps';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/stripe/webhook, called by Stripe (or `stripe listen` locally). Verifies the
 * Stripe-Signature header on the raw body; see lib/billing/webhook.ts. It needs only the
 * table and the Stripe keys, never the sign-in settings (lib/billing/webhook-deps.ts), so
 * it works on the webhook's own Lambda, which has no AUTH_SECRET.
 * 200 processed, duplicate or ignored; 400 bad signature; 500 failed (Stripe retries);
 * 503 billing not set up.
 */
export async function POST(request: Request): Promise<Response> {
    try {
        return await postWebhook(request, await getWebhookDeps());
    } catch (err) {
        logError('stripe-webhook', err);
        return Response.json({ error: 'Internal server error', code: 'internal_error' }, { status: 500, headers: { 'Cache-Control': 'no-store' } });
    }
}
