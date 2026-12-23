import type { Entitlements, Feature, Plan } from './entitlements';
import type { AiReadUsage, PhotoCheckUsage } from './quota';

/** What the browser is told about a plan (as `user.plan` in GET /api/me). No Stripe ids. Safe to import anywhere. */
export interface PlanSummary {
    plan: Plan;
    features: Record<Feature, boolean>;
    trial: { endsAt: string; daysLeft: number; active: boolean };
    subscription: Entitlements['subscription'];
    /** A Stripe customer exists, so "Manage subscription" can open the Customer Portal. */
    hasBillingAccount: boolean;
    /** AI reads this month and today, UTC (photos and unsure pasted recipes). A limit of 0 means none: only paid Plus has them. */
    aiReads: AiReadUsage;
    /** Photo checks today (UTC), for an account with AI reads; null otherwise. */
    photoChecks: PhotoCheckUsage | null;
    /** Plans and recipes shown; null is all of them. */
    historyLimit: number | null;
    /** Stripe is configured here, so upgrade buttons work. */
    billingAvailable: boolean;
}

/**
 * Sent with a pasted recipe (as `aiNote` on the parse response) when the built-in reader
 * was unsure and AI didn't read it: not paid Plus, no AI reads left this month or today, too many at once, or AI at capacity.
 */
export interface AiReadNote {
    code: 'sign_in_required' | 'plus_required' | 'ai_quota' | 'ai_quota_daily' | 'ai_burst' | 'ai_busy' | 'accounts_unavailable';
    message: string;
    /** Where the upgrade link goes: /pricing, or /account to fix a payment. */
    upgradeUrl?: string;
}
