import { rateLimitIp } from '@/lib/auth/http';
import { MemoryRateLimiter, type MemoryRule } from './memory-rate-limit';

/**
 * Guards for the public API routes: a per-IP rate limit (lib/security/memory-rate-limit.ts
 * says why it lives in memory) and, for POSTs, a same-site check. They wrap a route
 * handler, so a refused request never reaches the database or the solver:
 *
 *   export const POST = publicRoute({ scope: 'optimize', rule: PUBLIC_LIMITS.optimize, sameSite: true }, handler);
 *
 * The same-site check refuses what a browser says came from another site. A request with
 * no browser markers at all (curl, the smoke test) passes: it can't carry a visitor's
 * cookies, and the rate limit still applies to it.
 */

/** Requests per IP per window, per server instance. Generous: a person never gets near them. */
export const PUBLIC_LIMITS = {
    /** The day planner's solver, a few hundred ms of CPU each. */
    optimize: { limit: 60, windowSeconds: 60 },
    /** The week planner: up to seven solves per call. Signed in and Plus, with a per-account limit too. */
    planWeek: { limit: 20, windowSeconds: 60 },
    planContaminants: { limit: 60, windowSeconds: 60 },
    /** Rule-based recipe helpers (no AI). */
    recipeMatch: { limit: 120, windowSeconds: 60 },
    recipeNutrition: { limit: 120, windowSeconds: 60 },
    recipeFood: { limit: 240, windowSeconds: 60 },
    /** Search-as-you-type is debounced to about four requests a second at most. */
    search: { limit: 240, windowSeconds: 60 },
    food: { limit: 240, windowSeconds: 60 },
    topFoods: { limit: 120, windowSeconds: 60 },
    contaminants: { limit: 240, windowSeconds: 60 },
    meta: { limit: 60, windowSeconds: 60 },
} as const satisfies Record<string, MemoryRule>;

const globals = globalThis as unknown as { __mdPublicLimiter?: MemoryRateLimiter };
function limiter(): MemoryRateLimiter {
    globals.__mdPublicLimiter ??= new MemoryRateLimiter();
    return globals.__mdPublicLimiter;
}

/** For tests: start every limit from zero. */
export function __resetPublicLimits(next?: MemoryRateLimiter) {
    globals.__mdPublicLimiter = next ?? new MemoryRateLimiter();
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** The site's own origins, from the same settings the account code uses. */
function siteOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
    const out: string[] = [];
    for (const raw of [env.AUTH_BASE_URL, env.NEXT_PUBLIC_SITE_URL]) {
        if (!raw) continue;
        try {
            out.push(new URL(raw).origin);
        } catch {
            /* a broken setting is reported by lib/auth/config.ts; here it just isn't trusted */
        }
    }
    return out;
}

/**
 * Whether a browser marked this request as coming from another site. Sec-Fetch-Site is
 * the browser's own statement; Origin is the fallback for browsers that don't send it.
 * The request's own origin counts as this site, so a laptop on any port works.
 */
export function isCrossSiteRequest(request: Request, origins: string[] = siteOrigins()): boolean {
    const fetchSite = request.headers.get('sec-fetch-site');
    if (fetchSite) return fetchSite !== 'same-origin' && fetchSite !== 'none';
    const origin = request.headers.get('origin');
    if (!origin) return false;
    if (origin === 'null') return true;
    let own: string;
    try {
        own = new URL(request.url).origin;
    } catch {
        return true;
    }
    if (origin === own || origins.includes(origin)) return false;
    // A local server reached as localhost or 127.0.0.1 is still this machine.
    try {
        const a = new URL(origin);
        const b = new URL(own);
        return !(LOCAL_HOSTS.has(a.hostname) && LOCAL_HOSTS.has(b.hostname) && a.port === b.port);
    } catch {
        return true;
    }
}

function ipHeaders(env: NodeJS.ProcessEnv = process.env): string[] {
    return (env.AUTH_IP_HEADERS || 'x-forwarded-for').split(',').map(h => h.trim().toLowerCase()).filter(Boolean);
}

const NO_STORE = { 'Cache-Control': 'no-store' };

export function forbiddenCrossSite(): Response {
    return Response.json({ error: 'Cross-site request refused', code: 'forbidden' }, { status: 403, headers: NO_STORE });
}

export function rateLimited(retryAfter: number): Response {
    return Response.json(
        { error: 'Too many requests. Please slow down and try again shortly.', code: 'rate_limited' },
        { status: 429, headers: { ...NO_STORE, 'Retry-After': String(Math.max(1, retryAfter)) } },
    );
}

export interface PublicRouteOptions {
    /** Names the counter, so each route has its own budget. */
    scope: string;
    rule: MemoryRule;
    /** Refuse requests a browser marks as cross-site. For POSTs. */
    sameSite?: boolean;
}

/**
 * Check a request against the options. Null means go ahead; otherwise the response to send.
 * Exposed separately so a route can run it before other work.
 */
export function checkPublicRequest(request: Request, options: PublicRouteOptions): Response | null {
    if (options.sameSite && isCrossSiteRequest(request)) return forbiddenCrossSite();
    const ip = rateLimitIp(request, { ipHeaders: ipHeaders() });
    // An unknown address (a local tool with no proxy in front) isn't limited, as in lib/auth.
    if (!ip) return null;
    const { allowed, retryAfter } = limiter().hit(`${options.scope}|${ip}`, options.rule);
    return allowed ? null : rateLimited(retryAfter);
}

/** Wrap a route handler with the checks above. */
export function publicRoute<R extends Request, A extends unknown[]>(
    options: PublicRouteOptions,
    handler: (request: R, ...rest: A) => Promise<Response>,
): (request: R, ...rest: A) => Promise<Response> {
    return async (request, ...rest) => checkPublicRequest(request, options) ?? handler(request, ...rest);
}
