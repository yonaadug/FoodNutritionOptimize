import { builtinTextFirst, getAiProvider, readTimeouts } from '@/lib/ai';
import { DEFAULT_MAX_UPLOAD_BYTES } from '@/lib/ai/image';
import { clientIp, getRateLimiter, overDailyBudget } from '@/lib/ai/rate-limit';
import { getAccountDeps } from '@/lib/auth/server';
import { readRecipeRequest, type RecipeReadDeps } from '@/lib/billing/recipe-reads';
import { recipesDb } from '@/lib/recipes/request';
import { checkPublicRequest } from '@/lib/security/public-route';
import { handleRecipeError } from '@/lib/recipes/respond';

export const runtime = 'nodejs';

/**
 * A backstop for the model read. The router already holds each read to
 * AI_READ_DEADLINE_MS (23 s by default, lib/ai/index.ts readTimeouts), which keeps
 * the request under the web Lambda's 28 s and CloudFront's 30 s origin timeout.
 */
const BACKSTOP_MS = 1_000;

function maxUploadBytes(): number {
    const n = Number(process.env.AI_MAX_IMAGE_BYTES);
    return Number.isFinite(n) && n > 0 ? n : DEFAULT_MAX_UPLOAD_BYTES;
}

const deps = (): RecipeReadDeps => ({
    db: recipesDb,
    // Only reached once a paid Plus read has been allowed (lib/billing/recipe-reads.ts).
    provider: () => getAiProvider().provider,
    accounts: () => getAccountDeps().catch(() => null),
    builtinFirst: builtinTextFirst(),
    rateLimit: request => getRateLimiter().check(clientIp(request.headers)),
    overBudget: () => overDailyBudget(),
    deadlineMs: readTimeouts().deadlineMs + BACKSTOP_MS,
    maxUploadBytes: maxUploadBytes(),
});

/**
 * POST /api/recipes/parse
 * Body: JSON { text }; or a photo, as its bytes with an image/* Content-Type (what the site
 * sends, so CloudFront can hash it) or as multipart/form-data with an `image` file.
 * 200: ParseResponse (lib/recipes/types.ts): ingredients with USDA matches and gram conversions.
 *
 * Pasted text is read by the free built-in reader first. When that read is unsure, paid
 * Plus reads it with AI (one AI read); anyone else gets the built-in read with `aiNote`
 * (lib/billing/types.ts AiReadNote). Photos are read by AI, so they need paid Plus, and
 * use one AI read from the monthly allowance, given back if the model is busy, slow or down. All of it is
 * in lib/billing/recipe-reads.ts and lib/billing/ai-gate.ts.
 *
 * Errors: { error, code, details? }. 400; 401 sign_in_required; 403 plus_required (free,
 * trial, or a Plus payment that hasn't gone through; details.upgradeUrl) or ai_quota
 * (details.usage); 413, 415, 422 (not a recipe, or refused), 429 (rate limited, with
 * Retry-After), 502/503/504 (provider, or AI at capacity).
 */
export async function POST(request: Request) {
    // Like the other recipe routes: refuse what the browser marks as cross-site, and limit each
    // address (free built-in reads included) before any other work.
    const refused = checkPublicRequest(request, { scope: 'recipe-parse', rule: { limit: 30, windowSeconds: 60 }, sameSite: true });
    if (refused) return refused;
    try {
        return await readRecipeRequest(request, deps());
    } catch (error) {
        return handleRecipeError(error, 'recipes/parse');
    }
}
