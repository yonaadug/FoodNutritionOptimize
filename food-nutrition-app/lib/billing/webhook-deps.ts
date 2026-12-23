import { logError } from '@/lib/auth/log';
import { getTable } from '@/lib/user-store';
import { UserStore } from '@/lib/user-store/user-store';
import { createStripeProvider } from './stripe-client';
import { siteHost } from './site';
import type { WebhookDeps } from './webhook';

/**
 * What POST /api/stripe/webhook needs: the table, the user store and Stripe. Deliberately
 * not the account stack (lib/auth/server.ts getAccountDeps): that loads the sign-in config,
 * which requires AUTH_SECRET and a base URL in production. The webhook's own Lambda
 * (APP_ROLE=stripe-webhook, docs/aws/infra-example/cdk) is given neither, only the Stripe
 * keys and the table, so going through the account stack made every event a 500.
 * Created once per process. Server only.
 */

const globals = globalThis as unknown as { __mdWebhookDeps?: Promise<WebhookDeps> };

async function createWebhookDeps(env: Record<string, string | undefined>): Promise<WebhookDeps> {
    const table = await getTable();
    const stripe = createStripeProvider(env);
    if (!stripe.config.ok && stripe.config.reason !== 'not_configured') logError('billing-config', new Error(stripe.config.ownerMessage));
    return { table, store: new UserStore(table), stripe, site: siteHost(env.NEXT_PUBLIC_SITE_URL || env.AUTH_BASE_URL) };
}

export function getWebhookDeps(env: Record<string, string | undefined> = process.env): Promise<WebhookDeps> {
    if (!globals.__mdWebhookDeps) {
        globals.__mdWebhookDeps = createWebhookDeps(env).catch(e => {
            globals.__mdWebhookDeps = undefined;
            throw e;
        });
    }
    return globals.__mdWebhookDeps;
}
