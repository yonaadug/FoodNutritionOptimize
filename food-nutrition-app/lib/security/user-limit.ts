import { enforce, type RateRule } from '@/lib/auth/rate-limit';
import { getAccountDeps } from '@/lib/auth/server';

/**
 * Per-account limits for signed-in routes that don't go through lib/auth/handlers.ts
 * (the Plus planner routes). Store-backed, so the count is shared by every server
 * instance; those routes have read the session from the store already, so one more
 * small write costs next to nothing. A refusal throws a 429 AccountError, which
 * plusRoute and accountRoute turn into a JSON response with Retry-After.
 */

export const USER_LIMITS = {
    /** Each call can run seven solves. A person re-planning a week doesn't come close. */
    planWeek: { limit: 30, windowSeconds: 300 },
    planContaminants: { limit: 120, windowSeconds: 300 },
} as const satisfies Record<string, RateRule>;

export async function enforceUserLimit(userId: string, scope: string, rule: RateRule): Promise<void> {
    const deps = await getAccountDeps();
    await enforce(deps.table, `${scope}-user`, userId, rule, deps.config.secret);
}
