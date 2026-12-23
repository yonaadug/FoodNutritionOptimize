import { EntitlementStore } from '@/lib/user-store/entitlements';
import type { SingleTable } from '@/lib/user-store/table';
import { entitlementsFor, historyLimit, type EntitlementRecord, type Entitlements, type StripeModeName } from './entitlements';
import { aiReadUsage, photoCheckUsage } from './quota';
import { loadStripeConfig } from './stripe-config';
import type { PlanSummary } from './types';

/**
 * The Stripe mode this server bills in. While billing is off (a missing or refused key), an
 * explicit STRIPE_MODE still says which mode the site is meant for, so a live site with a
 * broken key still ignores test-mode subscriptions. Null only when nothing says (then no
 * mode check applies).
 */
export function currentStripeMode(env: Record<string, string | undefined> = process.env): StripeModeName | null {
    const config = loadStripeConfig(env);
    if (config.ok) return config.settings.mode;
    const declared = env.STRIPE_MODE?.trim().toLowerCase();
    return declared === 'live' || declared === 'test' ? declared : null;
}

/** The record (created on first sight, which starts the trial) and what it allows now. */
export async function loadEntitlements(
    table: SingleTable,
    userId: string,
    now: Date = new Date(),
    stripeMode: StripeModeName | null = currentStripeMode(),
): Promise<{ record: EntitlementRecord; entitlements: Entitlements }> {
    const record = await new EntitlementStore(table).ensure(userId, now);
    return { record, entitlements: entitlementsFor(record, now, stripeMode) };
}

export async function planSummary(table: SingleTable, userId: string, billingAvailable: boolean, now: Date = new Date()): Promise<PlanSummary> {
    const { entitlements } = await loadEntitlements(table, userId, now);
    const { plan, features, trial, subscription, hasBillingAccount } = entitlements;
    return {
        plan,
        features,
        trial: { endsAt: trial.endsAt, daysLeft: trial.daysLeft, active: trial.active },
        subscription,
        hasBillingAccount,
        aiReads: await aiReadUsage(new EntitlementStore(table), userId, entitlements, now),
        photoChecks: features.aiReads ? await photoCheckUsage(new EntitlementStore(table), userId, now) : null,
        historyLimit: historyLimit(entitlements),
        billingAvailable,
    };
}
