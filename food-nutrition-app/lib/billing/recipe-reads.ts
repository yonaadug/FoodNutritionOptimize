/**
 * POST /api/recipes/parse, minus the Next.js wiring (app/api/recipes/parse/route.ts), so
 * the tests can prove who reaches the AI provider. It lives with billing because the
 * paid-Plus gate decides its shape (docs/DECISIONS.md, 2026-11-20):
 *
 *   Pasted text  The free built-in reader, for everyone. When it's sure, that's the answer
 *                and no account is even looked up. When it's unsure, paid Plus reads the
 *                text with AI (one AI read from the month's and the day's allowance);
 *                everyone else, and Plus at a cap, gets the built-in read back with `aiNote`
 *                saying it may be incomplete and why AI didn't read it.
 *   Photo        AI only, so paid Plus only. Signed out is a 401 and free or trial a 403
 *                plus_required, both answered before the photo is read or prepared. Plus at
 *                a cap is a 403 ai_quota (month) or a 429 ai_quota_daily, ai_burst or
 *                photo_checks_daily (PHOTO_CHECKS_PER_DAY Rekognition calls a day), all
 *                answered before the photo is read, checked or sent to a model.
 *
 * Nothing the client sends decides whether AI runs: only the session cookie and the
 * server-side entitlement record (lib/billing/ai-gate.ts) do. `deps.provider()` is called
 * only after a read has been allowed and reserved.
 */
import { readJsonBody } from '@/lib/api';
import { hasSessionCookie, type AccountDeps } from '@/lib/auth/handlers';
import { logAiCall } from '@/lib/ai/cost';
import { ImageError, prepareImage } from '@/lib/ai/image';
import { AiError, type AiProvider, type RecipeInput } from '@/lib/ai/types';
import type { openDatabase } from '@/lib/db';
import { analyzeRecipeIn } from '@/lib/recipes/analyze';
import { readTextBuiltin, type BuiltinRead } from '@/lib/recipes/builtin';
import { MAX_TEXT_BODY_BYTES, parseTextBody, RequestError } from '@/lib/recipes/request';
import type { ParseResponse } from '@/lib/recipes/types';
import { EntitlementStore } from '@/lib/user-store/entitlements';
import { checkAiAccess, PRICING_URL, reserveAiReadFor, type AiDenial } from './ai-gate';
import { AI_BURST_LIMIT } from './entitlements';
import { aiBurstMessage, aiDailyQuotaMessage, aiQuotaMessage, photoCheckMessage, reservePhotoCheck } from './quota';
import type { AiReadNote } from './types';

type Connection = ReturnType<typeof openDatabase>;

export interface RecipeReadDeps {
    db: () => Connection;
    /** The AI provider from lib/ai, with its safety checks. Only called once a paid read is allowed. */
    provider: () => AiProvider;
    /** The account stack; null when it can't be loaded here. Only called when there is a session cookie. */
    accounts: () => Promise<AccountDeps | null>;
    /** Pasted text tries the built-in reader before AI (AI_BUILTIN_TEXT). Non-Plus always uses it. */
    builtinFirst: boolean;
    /** The per-IP limit on this endpoint. */
    rateLimit: (request: Request) => { allowed: boolean; retryAfterSeconds: number };
    /** The global daily AI spend cap (AI_DAILY_BUDGET_USD). */
    overBudget: () => boolean;
    /** How long a model read may take before it's abandoned. */
    deadlineMs: number;
    maxUploadBytes: number;
    now?: () => Date;
}

export type ParseResponseWithNote = ParseResponse & { aiNote?: AiReadNote };

const RAW_IMAGE_TYPE = /^image\/(jpeg|png|webp|gif|heic|heif)\b/i;
const NO_STORE = { 'Cache-Control': 'no-store' };

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
    Response.json(body, { status, headers: { ...NO_STORE, ...headers } });
const failure = (status: number, code: string, message: string, details?: unknown, headers: Record<string, string> = {}) =>
    json(details === undefined ? { error: message, code } : { error: message, code, details }, status, headers);
const deny = (d: AiDenial) => failure(d.status, d.code, d.message, d.details, d.retryAfterSeconds ? { 'Retry-After': String(d.retryAfterSeconds) } : {});

const tooLarge = (limit: number) => new RequestError(413, 'payload_too_large', `That photo is too large. The limit is ${Math.floor(limit / (1024 * 1024))} MB.`);

async function readImage(request: Request, limit: number): Promise<RecipeInput> {
    if (RAW_IMAGE_TYPE.test(request.headers.get('content-type') ?? '')) {
        // The browser sends the photo's bytes as the body, so CloudFront can hash them.
        const declaredRaw = Number(request.headers.get('content-length'));
        if (Number.isFinite(declaredRaw) && declaredRaw > limit) throw tooLarge(limit);
        const bytes = new Uint8Array(await request.arrayBuffer());
        if (bytes.length === 0) throw new RequestError(400, 'invalid_request', 'The photo was empty.');
        if (bytes.length > limit) throw tooLarge(limit);
        const prepared = await prepareImage(bytes, limit);
        return { kind: 'image', base64: prepared.base64, mediaType: prepared.mediaType };
    }
    // Reject on the declared size before buffering the body. 64 KB allows for the multipart envelope.
    const declared = Number(request.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > limit + 64 * 1024) throw tooLarge(limit);
    let form: FormData;
    try {
        form = await request.formData();
    } catch {
        throw new RequestError(400, 'invalid_request', 'Could not read the upload. Send a multipart form with an "image" file.');
    }
    const file = form.get('image');
    if (!(file instanceof File) || file.size === 0) {
        throw new RequestError(400, 'invalid_request', 'Send a multipart form with an "image" file.');
    }
    const prepared = await prepareImage(new Uint8Array(await file.arrayBuffer()), limit);
    return { kind: 'image', base64: prepared.base64, mediaType: prepared.mediaType };
}

const UNSURE = 'Our free built-in reader wasn\'t sure about this recipe, so some ingredients may be missing or misread. Check them below.';

/** Why an unsure pasted recipe was not read with AI, in words for the page. */
export function aiNoteFor(reason: AiDenial | { code: 'ai_busy' }, now: Date = new Date()): AiReadNote {
    switch (reason.code) {
        case 'sign_in_required':
            return { code: reason.code, upgradeUrl: PRICING_URL, message: `${UNSURE} Plus can read tricky recipes like this with AI: sign in, then choose Plus.` };
        case 'plus_required':
            return reason.details?.plan === 'plus'
                ? { code: reason.code, upgradeUrl: '/account', message: `${UNSURE} AI reads start again once your Plus subscription is active and paid again.` }
                : { code: reason.code, upgradeUrl: PRICING_URL, message: `${UNSURE} Plus can read tricky recipes like this with AI.` };
        case 'ai_quota':
            return { code: reason.code, message: `${UNSURE} ${reason.details?.usage ? aiQuotaMessage(reason.details.usage) : 'You\'ve used this month\'s AI reads.'}` };
        case 'ai_quota_daily':
            return { code: reason.code, message: `${UNSURE} ${reason.details?.usage ? aiDailyQuotaMessage(reason.details.usage, now) : 'You\'ve used today\'s AI reads.'}` };
        case 'ai_burst':
            return { code: reason.code, message: `${UNSURE} ${aiBurstMessage(AI_BURST_LIMIT.limit, reason.retryAfterSeconds ?? AI_BURST_LIMIT.windowSeconds)}` };
        case 'ai_busy':
            return { code: reason.code, message: `${UNSURE} Our AI reader is at capacity for today.` };
        default:
            return { code: 'accounts_unavailable', message: `${UNSURE} AI reads aren't available right now.` };
    }
}

async function builtinResponse(conn: Connection, builtin: BuiltinRead, note: AiReadNote | null, started: number): Promise<Response> {
    if (builtin.read.recipe.ingredients.length === 0) {
        throw new RequestError(422, 'no_ingredients', note?.upgradeUrl === PRICING_URL
            ? 'We couldn\'t find any ingredients in that text. Put each ingredient on its own line, like "2 cups flour". Plus can read messier recipes with AI.'
            : 'We couldn\'t find any ingredients in that text. Put each ingredient on its own line, like "2 cups flour".');
    }
    logAiCall({ provider: 'builtin', model: null, kind: 'text', ms: Date.now() - started, ok: true, usage: null });
    const result: ParseResponseWithNote = await analyzeRecipeIn(conn, builtin.read.recipe, 'text', { provider: 'builtin', model: null }, builtin.matches);
    if (note) result.aiNote = note;
    return json(result);
}

/**
 * The model answered, but not with a recipe we can use: a 422 (not food, refused) or a bad reply.
 * A photo the moderation check refused (ai_image_rejected) never reached the model, and the check
 * can be wrong about food, so that read is given back like any other failure.
 */
const modelSaidNo = (error: unknown) => error instanceof AiError && error.code !== 'ai_image_rejected' && (error.status === 422 || error.code === 'ai_bad_output');

/** Errors other than the gate's are thrown (RequestError, AiError, ImageError, ApiError) for the route to answer. */
export async function readRecipeRequest(request: Request, deps: RecipeReadDeps): Promise<Response> {
    const now = deps.now?.() ?? new Date();
    const type = request.headers.get('content-type') ?? '';
    const isImage = /^multipart\/form-data\b/i.test(type) || RAW_IMAGE_TYPE.test(type);
    if (!isImage && !/^application\/(.+\+)?json\b/i.test(type)) {
        return failure(415, 'unsupported_media_type', 'Send JSON { text }, or a photo as the body or in a multipart form');
    }
    // The per-IP AI limit counts AI reads only (below). Free built-in reads are limited per IP by
    // the route's public-request check, so a shared address isn't blocked by other people's pastes.
    const accounts = async () => (hasSessionCookie(request) ? deps.accounts() : null);

    let release: (() => Promise<void>) | null = null;
    let releaseCheck: (() => Promise<void>) | null = null;
    let notice: (() => Promise<boolean>) | null = null;
    let done = false;
    let checked = false;
    try {
        let input: RecipeInput;
        if (isImage) {
            // Photos are AI only. Check the plan before reading a byte of the body.
            const account = await accounts();
            const access = await checkAiAccess(request, account, now);
            if (!access.ok) return deny(access);
            const limit = deps.rateLimit(request);
            if (!limit.allowed) {
                return failure(429, 'rate_limited', 'That\'s a lot of recipes in a short time. Please try again soon.', undefined, {
                    'Retry-After': String(limit.retryAfterSeconds),
                });
            }
            if (deps.overBudget()) {
                return failure(503, 'ai_busy', 'The recipe reader is at capacity for today. You can still add ingredients by hand.');
            }
            const read = await reserveAiReadFor(account!, access, now);
            if (!read.ok) return deny(read);
            release = read.release;
            notice = read.notice;
            // Every photo goes to the photo check (Rekognition) before any model: that's a call
            // too, so it has its own daily cap, which a refused photo still counts against.
            const check = await reservePhotoCheck(new EntitlementStore(account!.table), access.userId, now);
            if (!check.ok) {
                return failure(429, 'photo_checks_daily', photoCheckMessage(check.usage, now), { resetsAt: check.usage.resetsAt }, {
                    'Retry-After': String(Math.max(1, Math.ceil((Date.parse(check.usage.resetsAt) - now.getTime()) / 1000))),
                });
            }
            releaseCheck = check.release;
            input = await readImage(request, deps.maxUploadBytes);
        } else {
            const text = parseTextBody(await readJsonBody(request, MAX_TEXT_BODY_BYTES));
            const started = Date.now();
            let builtin: BuiltinRead | null = null;
            if (deps.builtinFirst) {
                builtin = readTextBuiltin(deps.db(), text);
                if (builtin.verdict.confident) return await builtinResponse(deps.db(), builtin, null, started);
            }
            const account = await accounts();
            const access = await checkAiAccess(request, account, now);
            // Not paid Plus, or no reads left: the built-in read, with a note on why it wasn't AI.
            const fallBack = async (reason: AiDenial | { code: 'ai_busy' }) => {
                const own = builtin ?? readTextBuiltin(deps.db(), text);
                return builtinResponse(deps.db(), own, own.verdict.confident ? null : aiNoteFor(reason, now), started);
            };
            if (!access.ok) return await fallBack(access);
            if (!deps.rateLimit(request).allowed) return await fallBack({ code: 'ai_busy' });
            if (deps.overBudget()) return await fallBack({ code: 'ai_busy' });
            const read = await reserveAiReadFor(account!, access, now);
            if (!read.ok) return await fallBack(read);
            release = read.release;
            notice = read.notice;
            if (builtin) {
                // Reasons are rule names only, never recipe text.
                console.info(`[recipes] built-in reader unsure (${builtin.verdict.reasons.join(',')}); reading with AI`);
            }
            input = { kind: 'text', text };
        }

        const provider = deps.provider();
        // From here a photo reaches the photo check, unless it can't be decoded (an ImageError, below).
        checked = input.kind === 'image';
        const read = await provider.readRecipe(input, { signal: AbortSignal.timeout(deps.deadlineMs) });
        if (read.recipe.ingredients.length === 0) {
            throw new AiError('ai_not_food', 'We couldn\'t find any ingredients. Try another photo, or paste the recipe as text.');
        }
        const result = await analyzeRecipeIn(deps.db(), read.recipe, input.kind === 'image' ? 'image' : 'text', {
            provider: provider.name,
            // The model that actually read it: the main model, the escalation model or the fallback.
            model: read.model ?? provider.model,
            rerank: provider.rerank ?? null,
        });
        done = true;
        return json(result);
    } catch (error) {
        // The model (or the image check in lib/ai) looked and turned it down: not food, refused,
        // or a reply that wasn't a recipe. That call was paid for, so the read counts; otherwise
        // the same refused photo could be sent again and again for free.
        if (release && modelSaidNo(error)) done = true;
        // A photo the check never saw (a bad upload, or one the image code couldn't decode) gives its check back.
        if (error instanceof ImageError) checked = false;
        throw error;
    } finally {
        // Anything else that stopped the read (a bad upload, the model busy, slow or down) gives it back.
        if (release && !done) await release().catch(() => { /* best effort */ });
        if (releaseCheck && !checked) await releaseCheck().catch(() => { /* best effort */ });
        // The owner's heavy-use email goes only for a read that is final: one that was kept, not one
        // given back (a photo the check refused, the model down). It's awaited before the response,
        // because Lambda freezes the process once the response is sent and un-awaited work may never
        // run; noticeHeavyUse never throws and gives up after 2 s.
        if (notice && done) await notice();
    }
}
