import { siteHost } from './site';
import { requireUser, type AccountDeps } from '@/lib/auth/handlers';
import { AccountError, assertSameOrigin, jsonOk, readJson } from '@/lib/auth/http';
import { logError, logEvent, pseudonym } from '@/lib/auth/log';
import { enforce } from '@/lib/auth/rate-limit';
import { EntitlementStore } from '@/lib/user-store/entitlements';
import { subscriptionGrantsPlus, type Interval } from './entitlements';
import type { StripeApi, StripeProvider } from './stripe-client';
import type { StripeSettings } from './stripe-config';

/**
 * POST /api/stripe/checkout { interval: 'month' | 'year' }  200: { url }  (Stripe-hosted Checkout), or
 *                                                            { url, portal: true } (the Customer Portal)
 *                                                            for someone who already has a subscription
 * POST /api/stripe/portal                                    200: { url }  (Customer Portal)
 *
 * Both need a session and a same-site Origin, and answer JSON so the page can show a
 * friendly message instead of a broken redirect. Neither changes the plan: only the
 * webhook does (lib/billing/webhook.ts).
 */

export type BillingDeps = AccountDeps & { stripe: StripeProvider };

const BODY_MAX_BYTES = 1024;
const BILLING_RULE = { limit: 10, windowSeconds: 600 };
const PROVIDER_DOWN = 'We couldn\'t reach our payment provider. Please try again in a minute.';
const STILL_OPEN = new Set(['active', 'trialing', 'past_due', 'unpaid', 'incomplete', 'paused']);

function settingsOrOff(stripe: StripeProvider): StripeSettings {
    const { config } = stripe;
    if (!config.ok) {
        if (config.reason !== 'not_configured') logError('billing', new Error(config.ownerMessage));
        throw new AccountError(503, 'billing_unavailable', config.publicMessage);
    }
    return config.settings;
}

function parseInterval(body: unknown): Interval {
    const interval = (body as { interval?: unknown } | null)?.interval;
    if (interval !== 'month' && interval !== 'year') {
        throw new AccountError(400, 'invalid_request', 'interval must be "month" or "year"', { field: 'interval' });
    }
    return interval;
}

async function stripeCall<T>(context: string, run: () => Promise<T>): Promise<T> {
    try {
        return await run();
    } catch (err) {
        // Stripe's messages can echo request details; log the type only.
        const e = err as { type?: string; code?: string; statusCode?: number };
        logError(context, new Error(`Stripe ${e.type ?? 'error'} ${e.code ?? ''} ${e.statusCode ?? ''}`.trim()));
        throw new AccountError(502, 'billing_unavailable', PROVIDER_DOWN);
    }
}

/** The person's Stripe customer in the current mode, created the first time they upgrade. */
async function customerFor(api: StripeApi, ents: EntitlementStore, user: { id: string; email: string }, mode: StripeSettings['mode']): Promise<string> {
    const record = await ents.ensure(user.id);
    const live = mode === 'live';
    if (record.stripeCustomerId && Boolean(record.stripeLivemode) === live) return record.stripeCustomerId;
    const customer = await stripeCall('billing customer', () => api.customers.create(
        { email: user.email, metadata: { userId: user.id } },
        // Two quick clicks make one customer, not two.
        { idempotencyKey: `nd-customer-${mode}-${user.id}` },
    ));
    await ents.linkCustomer(user.id, customer.id, live);
    return customer.id;
}

/** The lookup keys on the two Plus prices (docs/STRIPE_PLAN.md §4), used when no price id is configured. */
export const PRICE_LOOKUP_KEYS: Record<Interval, string> = { month: 'plus_monthly', year: 'plus_annual' };
const PRICE_CACHE_MS = 10 * 60_000;
const priceCache = new WeakMap<StripeApi, { at: number; ids: Partial<Record<Interval, string>> }>();

/** The configured price id (STRIPE_*PRICE_PLUS_*), else the active Stripe price with the interval's lookup key. */
async function priceFor(api: StripeApi, settings: StripeSettings, interval: Interval): Promise<string | null> {
    const configured = settings.prices[interval];
    if (configured) return configured;
    const cached = priceCache.get(api);
    if (cached && Date.now() - cached.at < PRICE_CACHE_MS && cached.ids[interval]) return cached.ids[interval]!;
    const list = await stripeCall('billing prices', () => api.prices.list({ lookup_keys: Object.values(PRICE_LOOKUP_KEYS), active: true, limit: 10 }));
    const ids: Partial<Record<Interval, string>> = {};
    for (const price of list.data) {
        if (price.active === false) continue;
        for (const [key, lookup] of Object.entries(PRICE_LOOKUP_KEYS) as [Interval, string][]) if (price.lookup_key === lookup) ids[key] = price.id;
    }
    priceCache.set(api, { at: Date.now(), ids });
    return ids[interval] ?? null;
}

function portalSession(api: StripeApi, customer: string, deps: BillingDeps, settings: StripeSettings) {
    return stripeCall('billing portal', () => api.billingPortal.sessions.create({
        customer,
        return_url: `${deps.config.baseUrl}/account`,
        ...(settings.portalConfigurationId ? { configuration: settings.portalConfigurationId } : {}),
    }));
}

export async function postCheckout(request: Request, deps: BillingDeps): Promise<Response> {
    assertSameOrigin(request, deps.config);
    const user = await requireUser(request, deps);
    await enforce(deps.table, 'billing-user', user.id, BILLING_RULE, deps.config.secret);
    const interval = parseInterval(await readJson(request, BODY_MAX_BYTES));
    const settings = settingsOrOff(deps.stripe);

    const ents = new EntitlementStore(deps.table);
    const record = await ents.ensure(user.id);
    const sameMode = Boolean(record.stripeLivemode) === (settings.mode === 'live');
    if (sameMode && record.subscriptionId && record.subscriptionStatus && STILL_OPEN.has(record.subscriptionStatus)) {
        // Already subscribed, or a payment to fix: the Customer Portal, never a second subscription.
        if (!record.stripeCustomerId) {
            const message = subscriptionGrantsPlus(record, new Date())
                ? 'You already have Plus. You can change or cancel it under Manage subscription.'
                : 'Your Plus subscription needs attention. Open Manage subscription to update your card.';
            throw new AccountError(409, 'conflict', message);
        }
        const session = await portalSession(await deps.stripe.api(), record.stripeCustomerId, deps, settings);
        logEvent('billing.checkout_to_portal', { user: pseudonym(user.id, deps.config.secret), status: record.subscriptionStatus });
        return jsonOk({ url: session.url, portal: true });
    }

    const api = await deps.stripe.api();
    const price = await priceFor(api, settings, interval);
    if (!price) {
        logError('billing', new Error(`No price for ${interval}: set STRIPE_${settings.mode === 'test' ? 'TEST_' : ''}PRICE_PLUS_${interval === 'month' ? 'MONTHLY' : 'ANNUAL'}, `
            + `or give an active Stripe price the lookup key ${PRICE_LOOKUP_KEYS[interval]}`));
        throw new AccountError(503, 'billing_unavailable', 'That plan isn\'t available right now. Please try the other one, or come back later.');
    }
    const customer = await customerFor(api, ents, user, settings.mode);
    const base = deps.config.baseUrl;
    const session = await stripeCall('billing checkout', () => api.checkout.sessions.create({
        mode: 'subscription',
        customer,
        client_reference_id: user.id,
        line_items: [{ price, quantity: 1 }],
        // site: the webhook acts only on its own site's checkouts (lib/billing/site.ts).
        metadata: { userId: user.id, ...(siteHost(base) ? { site: siteHost(base)! } : {}) },
        subscription_data: { metadata: { userId: user.id, ...(siteHost(base) ? { site: siteHost(base)! } : {}) } },
        allow_promotion_codes: true,
        success_url: `${base}/plus/welcome?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${base}/pricing`,
    }));
    if (!session.url) throw new AccountError(502, 'billing_unavailable', PROVIDER_DOWN);
    logEvent('billing.checkout_started', { user: pseudonym(user.id, deps.config.secret), interval, mode: settings.mode });
    return jsonOk({ url: session.url });
}

export async function postPortal(request: Request, deps: BillingDeps): Promise<Response> {
    assertSameOrigin(request, deps.config);
    const user = await requireUser(request, deps);
    await enforce(deps.table, 'billing-user', user.id, BILLING_RULE, deps.config.secret);
    const settings = settingsOrOff(deps.stripe);
    const record = await new EntitlementStore(deps.table).get(user.id);
    if (!record?.stripeCustomerId || Boolean(record.stripeLivemode) !== (settings.mode === 'live')) {
        throw new AccountError(409, 'conflict', 'There\'s no subscription to manage yet.');
    }
    const session = await portalSession(await deps.stripe.api(), record.stripeCustomerId, deps, settings);
    return jsonOk({ url: session.url });
}
