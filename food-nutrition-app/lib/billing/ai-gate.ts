import { hasSessionCookie, type AccountDeps } from '@/lib/auth/handlers';
import { EntitlementStore } from '@/lib/user-store/entitlements';
import { AI_READ_LIMITS, PRICES, type Entitlements, type Plan } from './entitlements';
import { aiQuotaMessage, reserveAiRead, type AiReadUsage } from './quota';
import { loadEntitlements } from './summary';

/**
 * The account check in front of every AI (Bedrock) call: POST /api/recipes/parse with a
 * photo, or with pasted text the built-in reader was unsure of. AI costs money on every
 * call, so it's for paid Plus only (docs/DECISIONS.md, 2026-11-20):
 *
 *   signed out                 401 sign_in_required
 *   free, trial                403 plus_required
 *   Plus, payment not settled  403 plus_required (past_due, unpaid, canceled, a stale period)
 *   Plus at the monthly cap    403 ai_quota
 *
 * The answer comes only from the session cookie (checked by Better Auth) and the
 * entitlement record on the server, which only the verified Stripe webhook writes.
 * Nothing in the request body or query is read here, so a client can't ask its way in.
 */

export const PLUS_URL = '/plus';

export type AiDenialCode = 'sign_in_required' | 'plus_required' | 'ai_quota' | 'accounts_unavailable';

export interface AiDenial {
    ok: false;
    status: 401 | 403 | 503;
    code: AiDenialCode;
    message: string;
    /** Sent to the browser as `details`, so the page can link to /plus. */
    details?: { upgradeUrl?: string; plan?: Plan; usage?: AiReadUsage };
}

export type AiAccess = { ok: true; userId: string; entitlements: Entitlements } | AiDenial;
export type AiRead = { ok: true; userId: string; usage: AiReadUsage; release: () => Promise<void> } | AiDenial;

const PRICE = `${PRICES.month.label} a month`;

export const SIGN_IN_FOR_AI = 'Reading recipes from photos uses AI, which is part of Plus. Sign in, then choose Plus. '
    + 'Pasted recipes are free and don\'t need an account.';

export const PLUS_FOR_AI = `Reading recipes from photos uses AI, which is part of Plus (${PRICE}, ${AI_READ_LIMITS.plus.limit} AI reads a month). `
    + `See what Plus adds at ${PLUS_URL}. You can still paste the recipe as text, free.`;

export const TRIAL_NO_AI = `Your trial includes the week planner and the rest of Plus, but not AI reads. Reading recipes from photos needs a paid Plus subscription (${PRICE}). `
    + `See ${PLUS_URL}. You can still paste the recipe as text, free.`;

export const PAYMENT_FOR_AI = 'AI reads are paused until your Plus subscription is active and paid again. Manage subscription on your account page shows what\'s needed. '
    + 'You can still paste the recipe as text, free.';

/** Who is asking and whether their plan includes AI. Reserves nothing. `deps` is null when accounts can't be loaded on this server. */
export async function checkAiAccess(request: Request, deps: AccountDeps | null, now: Date = new Date()): Promise<AiAccess> {
    // No cookie answers without touching the account stack.
    if (!hasSessionCookie(request)) return { ok: false, status: 401, code: 'sign_in_required', message: SIGN_IN_FOR_AI, details: { upgradeUrl: PLUS_URL } };
    if (!deps) {
        return { ok: false, status: 503, code: 'accounts_unavailable', message: 'AI reads aren\'t available right now. You can still paste the recipe as text.' };
    }
    const session = await deps.auth.api.getSession({ headers: request.headers });
    if (!session?.user) return { ok: false, status: 401, code: 'sign_in_required', message: SIGN_IN_FOR_AI, details: { upgradeUrl: PLUS_URL } };
    const userId = session.user.id;
    const { entitlements } = await loadEntitlements(deps.table, userId, now);
    if (!entitlements.features.aiReads) {
        const { plan } = entitlements;
        const message = plan === 'plus' ? PAYMENT_FOR_AI : plan === 'trial' ? TRIAL_NO_AI : PLUS_FOR_AI;
        return { ok: false, status: 403, code: 'plus_required', message, details: { upgradeUrl: plan === 'plus' ? '/account' : PLUS_URL, plan } };
    }
    return { ok: true, userId, entitlements };
}

/** Take one AI read from this month's allowance. Call only after checkAiAccess said yes, and just before the model. */
export async function reserveAiReadFor(deps: AccountDeps, access: { userId: string; entitlements: Entitlements }, now: Date = new Date()): Promise<AiRead> {
    const reservation = await reserveAiRead(new EntitlementStore(deps.table), access.userId, access.entitlements, now);
    if (!reservation.ok) {
        return { ok: false, status: 403, code: 'ai_quota', message: aiQuotaMessage(reservation.usage), details: { usage: reservation.usage } };
    }
    return { ok: true, userId: access.userId, usage: reservation.usage, release: reservation.release };
}

/** Both steps at once. */
export async function openAiRead(request: Request, deps: AccountDeps | null, now: Date = new Date()): Promise<AiRead> {
    const access = await checkAiAccess(request, deps, now);
    if (!access.ok) return access;
    return reserveAiReadFor(deps!, access, now);
}
