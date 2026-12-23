import { hasSessionCookie, type AccountDeps } from '@/lib/auth/handlers';
import { slidingHit } from '@/lib/auth/rate-limit';
import { EntitlementStore } from '@/lib/user-store/entitlements';
import { AI_BURST_LIMIT, AI_READ_LIMITS, PRICES, type Entitlements, type Plan } from './entitlements';
import { noticeHeavyUse } from './heavy-use';
import { aiBurstMessage, aiDailyQuotaMessage, aiQuotaMessage, reserveAiRead, type AiReadUsage } from './quota';
import { loadEntitlements } from './summary';

/**
 * The account check in front of every AI (Bedrock) call: POST /api/recipes/parse with a
 * photo, or with pasted text the built-in reader was unsure of. AI costs money on every
 * call, so it's for paid Plus only (docs/DECISIONS.md, 2026-11-20), with hard caps
 * (2026-12-23):
 *
 *   signed out                 401 sign_in_required
 *   free, trial                403 plus_required
 *   Plus, payment not settled  403 plus_required (past_due, unpaid, canceled, a stale period)
 *   Plus at the monthly cap    403 ai_quota        (AI_READ_LIMITS.plus.limit a UTC month)
 *   Plus at the daily cap      429 ai_quota_daily  (AI_READ_LIMITS.plus.perDay a UTC day)
 *   Plus, too many at once     429 ai_burst        (AI_BURST_LIMIT in any minute, per account, with Retry-After)
 *
 * The answer comes only from the session cookie (checked by Better Auth) and the
 * entitlement record on the server, which only the verified Stripe webhook writes.
 * Nothing in the request body or query is read here, so a client can't ask its way in.
 */

/** Where every "see what Plus adds" goes. /plus redirects here (next.config.js). */
export const PRICING_URL = '/pricing';

export type AiDenialCode = 'sign_in_required' | 'plus_required' | 'ai_quota' | 'ai_quota_daily' | 'ai_burst' | 'photo_checks_daily' | 'accounts_unavailable';

export interface AiDenial {
    ok: false;
    status: 401 | 403 | 429 | 503;
    code: AiDenialCode;
    message: string;
    /** Sent to the browser as `details`, so the page can link to /pricing. */
    details?: { upgradeUrl?: string; plan?: Plan; usage?: AiReadUsage; resetsAt?: string };
    /** For a 429: seconds until trying again makes sense (the Retry-After header). */
    retryAfterSeconds?: number;
}

export type AiAccess = { ok: true; userId: string; email: string; entitlements: Entitlements } | AiDenial;
export type AiRead =
    | {
        ok: true;
        userId: string;
        usage: AiReadUsage;
        release: () => Promise<void>;
        /**
         * Call once the read is final (kept, not given back): emails the owner if this read took the
         * account past a recommended level. Never rejects, 2 s at most.
         */
        notice: () => Promise<boolean>;
    }
    | AiDenial;

const PRICE = `${PRICES.month.label} a month`;

export const SIGN_IN_FOR_AI = 'Reading recipes from photos uses AI, which is part of Plus. Sign in, then choose Plus. '
    + 'Pasted recipes are free and don\'t need an account.';

export const PLUS_FOR_AI = `Reading recipes from photos uses AI, which is part of Plus (${PRICE}, up to ${AI_READ_LIMITS.plus.limit} AI reads a month). `
    + `See what Plus adds at ${PRICING_URL}. You can still paste the recipe as text, free.`;

export const TRIAL_NO_AI = `Your trial includes the week planner and the rest of Plus, but not AI reads. Reading recipes from photos needs a paid Plus subscription (${PRICE}). `
    + `See ${PRICING_URL}. You can still paste the recipe as text, free.`;

export const PAYMENT_FOR_AI = 'AI reads are paused until your Plus subscription is active and paid again. Manage subscription on your account page shows what\'s needed. '
    + 'You can still paste the recipe as text, free.';

/** Who is asking and whether their plan includes AI. Reserves nothing. `deps` is null when accounts can't be loaded on this server. */
export async function checkAiAccess(request: Request, deps: AccountDeps | null, now: Date = new Date()): Promise<AiAccess> {
    // No cookie answers without touching the account stack.
    if (!hasSessionCookie(request)) return { ok: false, status: 401, code: 'sign_in_required', message: SIGN_IN_FOR_AI, details: { upgradeUrl: PRICING_URL } };
    if (!deps) {
        return { ok: false, status: 503, code: 'accounts_unavailable', message: 'AI reads aren\'t available right now. You can still paste the recipe as text.' };
    }
    const session = await deps.auth.api.getSession({ headers: request.headers });
    if (!session?.user) return { ok: false, status: 401, code: 'sign_in_required', message: SIGN_IN_FOR_AI, details: { upgradeUrl: PRICING_URL } };
    const userId = session.user.id;
    const { entitlements } = await loadEntitlements(deps.table, userId, now);
    if (!entitlements.features.aiReads) {
        const { plan } = entitlements;
        const message = plan === 'plus' ? PAYMENT_FOR_AI : plan === 'trial' ? TRIAL_NO_AI : PLUS_FOR_AI;
        return { ok: false, status: 403, code: 'plus_required', message, details: { upgradeUrl: plan === 'plus' ? '/account' : PRICING_URL, plan } };
    }
    return { ok: true, userId, email: session.user.email, entitlements };
}

/**
 * Take one AI read from this month's and today's allowance, and one from the account's
 * burst allowance. Call only after checkAiAccess said yes, and just before the model (or the
 * photo check): nothing that costs money may run when this says no.
 */
export async function reserveAiReadFor(deps: AccountDeps, access: { userId: string; email?: string; entitlements: Entitlements }, now: Date = new Date()): Promise<AiRead> {
    const ents = new EntitlementStore(deps.table);
    const reservation = await reserveAiRead(ents, access.userId, access.entitlements, now);
    if (!reservation.ok) {
        const { usage } = reservation;
        if (reservation.cap === 'day') {
            const retryAfterSeconds = Math.max(1, Math.ceil((Date.parse(usage.today.resetsAt) - now.getTime()) / 1000));
            return {
                ok: false, status: 429, code: 'ai_quota_daily', message: aiDailyQuotaMessage(usage, now),
                details: { usage, resetsAt: usage.today.resetsAt }, retryAfterSeconds,
            };
        }
        return { ok: false, status: 403, code: 'ai_quota', message: aiQuotaMessage(usage), details: { usage, resetsAt: usage.resetsAt } };
    }
    // Per account, in the shared store (RL#ai-burst#<hash>), so it holds across Lambda instances.
    // A rolling window: at most AI_BURST_LIMIT.limit in any minute, not just in each clock minute.
    const burst = await slidingHit(deps.table, 'ai-burst', access.userId, AI_BURST_LIMIT, deps.config.secret, now.getTime());
    if (!burst.allowed) {
        await reservation.release();
        const resetsAt = new Date(now.getTime() + burst.retryAfter * 1000).toISOString();
        return {
            ok: false, status: 429, code: 'ai_burst', message: aiBurstMessage(AI_BURST_LIMIT.limit, burst.retryAfter),
            details: { resetsAt }, retryAfterSeconds: burst.retryAfter,
        };
    }
    const { email } = access;
    const notice = () => (email
        ? noticeHeavyUse(ents, deps.notifyOwner, {
            userId: access.userId,
            email,
            interval: access.entitlements.subscription?.interval ?? null,
        }, reservation.usage, now)
        : Promise.resolve(false));
    return { ok: true, userId: access.userId, usage: reservation.usage, release: reservation.release, notice };
}

/** Both steps at once. */
export async function openAiRead(request: Request, deps: AccountDeps | null, now: Date = new Date()): Promise<AiRead> {
    const access = await checkAiAccess(request, deps, now);
    if (!access.ok) return access;
    return reserveAiReadFor(deps!, access, now);
}
