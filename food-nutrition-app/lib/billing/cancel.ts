import { AccountError } from '@/lib/auth/http';
import { logError, logEvent } from '@/lib/auth/log';
import { EntitlementStore } from '@/lib/user-store/entitlements';
import type { SingleTable } from '@/lib/user-store/table';
import { stripeId, type StripeApi, type StripeProvider } from './stripe-client';

/**
 * Account deletion cancels the subscription first (docs/STRIPE_PLAN.md §8). If that
 * can't be done, deletion stops: deleting the account would leave a subscription
 * charging someone we no longer know about. Called by DELETE /api/account before
 * anything is removed.
 *
 * Every open subscription of the person's Stripe customer is cancelled, not only the one
 * on record: Checkout finished in two tabs makes two, and the record tracks one. When the
 * record's own subscription has already ended, that sweep is best effort: Stripe being
 * down then doesn't block deletion.
 */

export const CANCEL_FAILED_MESSAGE = 'We couldn\'t cancel your Plus subscription, so your account hasn\'t been deleted. '
    + 'Please try again in a few minutes, or cancel it first under Manage subscription.';

const ENDED = new Set(['canceled', 'incomplete_expired']);
const missing = (err: unknown) => (err as { code?: string })?.code === 'resource_missing';

/** The open subscriptions to cancel: the customer's, from Stripe, plus the recorded one. */
async function openSubscriptions(api: StripeApi, customerId: string | null | undefined, recorded: string | null): Promise<string[]> {
    const ids = new Set<string>(recorded ? [recorded] : []);
    if (customerId) {
        try {
            const list = await api.subscriptions.list({ customer: customerId, status: 'all', limit: 100 });
            for (const sub of list.data) if (!ENDED.has(sub.status) && stripeId(sub.customer) === customerId) ids.add(sub.id);
        } catch (err) {
            if (!missing(err)) throw err;
        }
    }
    return [...ids];
}

async function cancelAll(api: StripeApi, ids: string[]): Promise<void> {
    for (const id of ids) {
        try {
            await api.subscriptions.cancel(id, { prorate: false, invoice_now: false });
        } catch (err) {
            // Already gone on Stripe's side is what we wanted anyway.
            if (!missing(err)) throw err;
        }
    }
}

export async function cancelSubscriptionForDeletion(table: SingleTable, stripe: StripeProvider | undefined, userId: string): Promise<'none' | 'cancelled'> {
    const ents = new EntitlementStore(table);
    const record = await ents.get(userId);
    if (!record) return 'none';
    const recordedOpen = Boolean(record.subscriptionId && record.subscriptionStatus && !ENDED.has(record.subscriptionStatus));
    const config = stripe?.config;
    const sameMode = config?.ok && Boolean(record.stripeLivemode) === (config.settings.mode === 'live');

    if (!recordedOpen) {
        // Nothing on record is charging. A customer from an earlier subscription may still have a
        // stray one: sweep it if Stripe answers, but never let that block deletion.
        if (!record.subscriptionId || !record.stripeCustomerId || !stripe || !sameMode) return 'none';
        try {
            const ids = await openSubscriptions(await stripe.api(), record.stripeCustomerId, null);
            if (!ids.length) return 'none';
            await cancelAll(await stripe.api(), ids);
            logEvent('billing.cancelled_for_deletion', { count: ids.length });
            return 'cancelled';
        } catch (err) {
            logError('account-delete stripe sweep', err);
            return 'none';
        }
    }

    if (!stripe || !config?.ok) {
        logError('account-delete', new Error(`Can't cancel a subscription: ${config && !config.ok ? config.ownerMessage : 'Stripe is not set up'}`));
        throw new AccountError(503, 'subscription_cancel_failed', CANCEL_FAILED_MESSAGE);
    }
    if (!sameMode) {
        logError('account-delete', new Error(`The subscription is in Stripe ${record.stripeLivemode ? 'live' : 'test'} mode, but STRIPE_MODE=${config.settings.mode}`));
        throw new AccountError(503, 'subscription_cancel_failed', CANCEL_FAILED_MESSAGE);
    }
    let ids: string[];
    try {
        const api = await stripe.api();
        ids = await openSubscriptions(api, record.stripeCustomerId, record.subscriptionId!);
        await cancelAll(api, ids);
    } catch (err) {
        logError('account-delete stripe', err);
        throw new AccountError(502, 'subscription_cancel_failed', CANCEL_FAILED_MESSAGE);
    }
    await ents.update(userId, r => ({ ...r, subscriptionStatus: 'canceled', cancelAtPeriodEnd: false }));
    logEvent('billing.cancelled_for_deletion', { count: ids.length });
    return 'cancelled';
}
