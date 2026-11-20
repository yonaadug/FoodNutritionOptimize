import type { EntitlementStore } from '@/lib/user-store/entitlements';
import { aiReadAllowance, type Entitlements } from './entitlements';

/**
 * AI reads per account (docs/STRIPE_PLAN.md, "Limits"): a cost cap on paid Plus, which is
 * the only plan with any. A read reserves one unit with an atomic increment before the
 * model is called, so concurrent requests can't overshoot. The caller gives it back when the
 * read fails on our side, not when the model turned it down (lib/billing/recipe-reads.ts). Pasted text the built-in reader handles never comes here.
 */

export interface AiReadUsage {
    limit: number;
    used: number;
    remaining: number;
    period: 'month';
    resetsAt: string;
}
/** @deprecated The old name, from when only photos were counted. */
export type PhotoUsage = AiReadUsage;

export type Reservation =
    | { ok: true; usage: AiReadUsage; release: () => Promise<void> }
    | { ok: false; usage: AiReadUsage };

function usageOf(limit: number, used: number, resetsAt: string): AiReadUsage {
    const clamped = Math.max(0, Math.min(used, limit));
    return { limit, used: clamped, remaining: limit - clamped, period: 'month', resetsAt };
}

export async function aiReadUsage(ents: EntitlementStore, userId: string, entitlements: Pick<Entitlements, 'features'>, now: Date = new Date()): Promise<AiReadUsage> {
    const a = aiReadAllowance(entitlements, now);
    // No allowance, no read: nothing to look up.
    if (a.limit === 0) return usageOf(0, 0, a.resetsAt);
    return usageOf(a.limit, await ents.usage(userId, a.counter), a.resetsAt);
}

export async function reserveAiRead(ents: EntitlementStore, userId: string, entitlements: Pick<Entitlements, 'features'>, now: Date = new Date()): Promise<Reservation> {
    const a = aiReadAllowance(entitlements, now);
    // Without AI on the plan there is nothing to reserve, and the counter is never touched.
    if (a.limit <= 0) return { ok: false, usage: usageOf(0, 0, a.resetsAt) };
    const count = await ents.addUsage(userId, a.counter, 1);
    if (count > a.limit) {
        await ents.addUsage(userId, a.counter, -1);
        return { ok: false, usage: usageOf(a.limit, a.limit, a.resetsAt) };
    }
    let released = false;
    return {
        ok: true,
        usage: usageOf(a.limit, count, a.resetsAt),
        release: async () => {
            if (released) return;
            released = true;
            await ents.addUsage(userId, a.counter, -1);
        },
    };
}

const dayMonth = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });

/** The friendly "you've used them" line, for a Plus account at its monthly cap. */
export function aiQuotaMessage(usage: Pick<AiReadUsage, 'limit' | 'resetsAt'>): string {
    const reads = `${usage.limit} AI ${usage.limit === 1 ? 'read' : 'reads'}`;
    return `You've used your ${reads} this month. You get ${usage.limit} more on ${dayMonth(usage.resetsAt)}.`;
}
