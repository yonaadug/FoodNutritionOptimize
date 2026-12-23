/**
 * The one source of truth for what a person's plan lets them do. Pure functions of
 * the stored entitlement record and the time, so every rule here is unit-tested and
 * the server, the API and the UI can't disagree.
 *
 *   free   the default. Food pages, contaminant meters, the one-day planner, pasted
 *          recipes read by the built-in reader and export are always free (docs/DECISIONS.md).
 *   trial  14 days of Plus with no card, from the first time we see the account
 *          (a new account: when it's created; an existing one: its first visit after
 *          this shipped). The trial has no AI reads (docs/DECISIONS.md, 2026-11-20).
 *   plus   a Stripe subscription that is active or trialing, or past_due for at most
 *          3 days while Stripe retries the card (docs/aws/AWS_HOSTING_DESIGN.md §3.6).
 *
 * AI reads (recipe photos, and pasted recipes the built-in reader is unsure of) are
 * stricter than the plan: they need a PAID subscription that is in good standing right
 * now (paidForAi below). Every AI call costs money, so anything doubtful fails closed.
 *
 * Stripe webhooks are the only writer of the subscription fields (lib/billing/webhook.ts).
 */

export type Plan = 'free' | 'trial' | 'plus';

/**
 * What Plus unlocks. The one-day planner and everything else stays free. `aiReads` is
 * only ever true on a paid subscription in good standing (paidForAi); the trial unlocks
 * the rest.
 */
export const FEATURES = ['aiReads', 'unlimitedHistory', 'weekPlanner', 'planContaminants'] as const;
export type Feature = (typeof FEATURES)[number];

export const TRIAL_DAYS = 14;
export const PAST_DUE_GRACE_DAYS = 3;

/**
 * AI reads (docs/STRIPE_PLAN.md "Limits" has the reasoning): a recipe photo, or a pasted
 * recipe the built-in reader was unsure of, each use one. Only paid Plus has any, and it has
 * two hard caps, both on UTC calendar periods: `limit` a month and `perDay` a day. Yearly
 * subscribers get the same monthly cap. Pasted text the built-in reader handles is free for
 * everyone and never counted.
 */
export const AI_READ_LIMITS = {
    free: { limit: 0, period: 'month', perDay: 0 },
    trial: { limit: 0, period: 'month', perDay: 0 },
    plus: { limit: 100, period: 'month', perDay: 20 },
} as const satisfies Record<Plan, { limit: number; period: 'month'; perDay: number }>;
/** @deprecated The same numbers as AI_READ_LIMITS, from when only photos were counted. */
export const PHOTO_LIMITS = AI_READ_LIMITS;

/** At most this many AI reads per account in any rolling window of this length (a script, not a person cooking). */
export const AI_BURST_LIMIT = { limit: 3, windowSeconds: 60 } as const;

/**
 * Photo checks (Amazon Rekognition) per account per UTC day. A photo the check refuses gives
 * its AI read back, so this is what stops the same refused photo being sent all day.
 */
export const PHOTO_CHECKS_PER_DAY = 20;

/**
 * The usage we expect from one person cooking. Past it the owner gets one email (a month for
 * the monthly level, a day for the daily one: lib/billing/heavy-use.ts). Nothing is blocked.
 */
export const AI_READ_RECOMMENDED = { month: 50, day: 10 } as const;

/**
 * An `active` subscription whose period ended more than this long ago means we missed
 * Stripe's renewal webhooks. AI reads stop until the webhook catches up (fail closed).
 */
export const STALE_PERIOD_DAYS = 2;

/** Free accounts see this many of their most recent plans and recipes. Older ones are kept. */
export const FREE_HISTORY_LIMIT = 5;
export const LIMITED_HISTORY_KINDS = ['plan', 'recipe'] as const;

export const PRICES = {
    month: { amount: 5.99, label: '$5.99', per: 'month' },
    year: { amount: 39.99, label: '$39.99', per: 'year' },
} as const;
export type Interval = keyof typeof PRICES;

/** Stripe subscription statuses that give Plus outright. */
const GRANTING = new Set(['active', 'trialing']);
const DAY_MS = 86_400_000;

/** Which Stripe mode this server runs in, when billing is set up. A subscription from the other mode counts for nothing. */
export type StripeModeName = 'test' | 'live';

/** The stored record (USER#<id> / ENT). Every field but the trial start is optional. */
export interface EntitlementRecord {
    trialStartedAt: string;
    stripeCustomerId?: string | null;
    /** Whether the customer was created with a live key. A test customer is never used with a live key, and vice versa. */
    stripeLivemode?: boolean | null;
    subscriptionId?: string | null;
    subscriptionStatus?: string | null;
    priceId?: string | null;
    interval?: Interval | null;
    currentPeriodEnd?: string | null;
    cancelAtPeriodEnd?: boolean | null;
    cancelAt?: string | null;
    /** When the subscription was first seen past_due in its current spell. Starts the grace period. */
    pastDueSince?: string | null;
    /** The last failed invoice payment, cleared by the next paid invoice. */
    paymentFailedAt?: string | null;
    updatedAt?: string;
}

export interface Entitlements {
    plan: Plan;
    features: Record<Feature, boolean>;
    trial: { startedAt: string; endsAt: string; daysLeft: number; active: boolean };
    subscription: {
        status: string;
        interval: Interval | null;
        currentPeriodEnd: string | null;
        cancelAtPeriodEnd: boolean;
        paymentProblem: boolean;
    } | null;
    /** There's a Stripe customer, so the Customer Portal can open. */
    hasBillingAccount: boolean;
}

export function subscriptionGrantsPlus(record: Pick<EntitlementRecord, 'subscriptionStatus' | 'pastDueSince'>, now: Date): boolean {
    const status = record.subscriptionStatus;
    if (!status) return false;
    if (GRANTING.has(status)) return true;
    if (status === 'past_due' && record.pastDueSince) {
        return now.getTime() < Date.parse(record.pastDueSince) + PAST_DUE_GRACE_DAYS * DAY_MS;
    }
    return false;
}

/**
 * A subscription made in the other Stripe mode: a test-mode subscription on a server
 * that now takes live payments (or the reverse) was never paid for here. Only a known
 * mode on both sides can disagree; an unknown one is left to the other checks.
 */
export function wrongStripeMode(record: Pick<EntitlementRecord, 'stripeLivemode'>, stripeMode: StripeModeName | null | undefined): boolean {
    if (!stripeMode || typeof record.stripeLivemode !== 'boolean') return false;
    return record.stripeLivemode !== (stripeMode === 'live');
}

/**
 * May this account use AI (Bedrock) right now? Only a paid subscription in good standing:
 *
 *   - status `active`. Not `trialing` (no payment yet), not `past_due` (even inside the
 *     3-day Plus grace), and not `unpaid`, `canceled`, `incomplete`, `incomplete_expired`
 *     or `paused`. All of those lose AI at once.
 *   - not past its cancel date (or, when cancelling at the period end, past that end), and
 *     not more than STALE_PERIOD_DAYS past the end of the period Stripe last told us about
 *     (a missed webhook fails closed).
 *   - made in the Stripe mode this server runs in.
 *
 * The record is written only by the verified Stripe webhook, so nothing the browser sends
 * can change this answer.
 */
export function paidForAi(
    record: Pick<EntitlementRecord, 'subscriptionId' | 'subscriptionStatus' | 'cancelAt' | 'currentPeriodEnd' | 'stripeLivemode'> & Partial<Pick<EntitlementRecord, 'cancelAtPeriodEnd'>>,
    now: Date,
    stripeMode?: StripeModeName | null,
): boolean {
    if (!record.subscriptionId || record.subscriptionStatus !== 'active') return false;
    if (wrongStripeMode(record, stripeMode)) return false;
    const t = now.getTime();
    if (record.cancelAt) {
        const at = Date.parse(record.cancelAt);
        if (!Number.isFinite(at) || t >= at) return false;
    }
    if (record.currentPeriodEnd) {
        const end = Date.parse(record.currentPeriodEnd);
        if (!Number.isFinite(end) || t > end + STALE_PERIOD_DAYS * DAY_MS) return false;
        // Cancelling at the period end: AI stops when the paid period does, even if the webhook is late.
        if (record.cancelAtPeriodEnd && t >= end) return false;
    }
    return true;
}

export function trialEndsAt(record: Pick<EntitlementRecord, 'trialStartedAt'>): Date {
    return new Date(Date.parse(record.trialStartedAt) + TRIAL_DAYS * DAY_MS);
}

/**
 * `stripeMode` is the mode this server's billing runs in (lib/billing/summary.ts passes it);
 * when given, a subscription from the other mode is ignored.
 */
export function entitlementsFor(record: EntitlementRecord, now: Date = new Date(), stripeMode?: StripeModeName | null): Entitlements {
    const ends = trialEndsAt(record);
    const msLeft = ends.getTime() - now.getTime();
    const trialActive = msLeft > 0;
    const otherMode = wrongStripeMode(record, stripeMode);
    const plus = !otherMode && subscriptionGrantsPlus(record, now);
    const plan: Plan = plus ? 'plus' : trialActive ? 'trial' : 'free';
    const unlocked = plan !== 'free';
    const features = Object.fromEntries(FEATURES.map(f => [f, unlocked])) as Record<Feature, boolean>;
    features.aiReads = plan === 'plus' && paidForAi(record, now, stripeMode);
    const status = record.subscriptionStatus ?? null;
    return {
        plan,
        features,
        trial: {
            startedAt: record.trialStartedAt,
            endsAt: ends.toISOString(),
            daysLeft: trialActive ? Math.ceil(msLeft / DAY_MS) : 0,
            active: trialActive,
        },
        subscription: record.subscriptionId && status && !otherMode
            ? {
                status,
                interval: record.interval ?? null,
                currentPeriodEnd: record.currentPeriodEnd ?? null,
                cancelAtPeriodEnd: Boolean(record.cancelAtPeriodEnd || record.cancelAt),
                paymentProblem: status === 'past_due' || status === 'unpaid' || Boolean(record.paymentFailedAt),
            }
            : null,
        hasBillingAccount: Boolean(record.stripeCustomerId) && !otherMode,
    };
}

export function has(entitlements: Pick<Entitlements, 'features'> | null | undefined, feature: Feature): boolean {
    return Boolean(entitlements?.features[feature]);
}

// ---- AI read quota periods ----

/** Months and days are UTC for everyone, so a counter means the same thing on every server. */
export function monthKey(now: Date): string {
    return now.toISOString().slice(0, 7);
}

export function dayKey(now: Date): string {
    return now.toISOString().slice(0, 10);
}

export function nextMonthStart(now: Date): Date {
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
}

export function nextDayStart(now: Date): Date {
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
}

export interface AiReadAllowance {
    /** 0 unless the account may use AI right now. */
    limit: number;
    period: 'month';
    /** The usage counter AI reads draw from (USAGE#photo#plus#yyyy-mm: the name predates text reads). */
    counter: string;
    /** When the count starts again: 00:00 UTC on the 1st. */
    resetsAt: string;
    /** The daily cap, its counter (USAGE#photo#plus#yyyy-mm-dd) and when it starts again (00:00 UTC). */
    day: { limit: number; counter: string; resetsAt: string };
}

export function aiReadAllowance(entitlements: Pick<Entitlements, 'features'>, now: Date = new Date()): AiReadAllowance {
    const allowed = has(entitlements, 'aiReads');
    return {
        limit: allowed ? AI_READ_LIMITS.plus.limit : 0,
        period: 'month',
        counter: `plus#${monthKey(now)}`,
        resetsAt: nextMonthStart(now).toISOString(),
        day: {
            limit: allowed ? AI_READ_LIMITS.plus.perDay : 0,
            counter: `plus#${dayKey(now)}`,
            resetsAt: nextDayStart(now).toISOString(),
        },
    };
}

/** How many plans and recipes this plan shows; null is all of them. */
export function historyLimit(entitlements: Pick<Entitlements, 'features'> | null): number | null {
    return has(entitlements, 'unlimitedHistory') ? null : FREE_HISTORY_LIMIT;
}
