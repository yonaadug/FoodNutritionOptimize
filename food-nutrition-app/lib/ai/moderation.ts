/**
 * Image moderation: every photo is checked by Amazon Rekognition
 * (DetectModerationLabels) before any model sees it, and turned down, with no
 * model call, when it shows nudity, sexual content, violence, hate symbols, drugs
 * or anything else outside the categories a recipe photo can have. Alcohol is the
 * one category let through: cocktails and wine are recipes too.
 *
 * It fails closed. If Rekognition errors, times out, returns something odd or isn't
 * configured, the photo is not read. Only local runs may use the mock moderator.
 *
 * Wired in by lib/ai/index.ts, which wraps the provider getAiProvider() returns, so
 * every caller of readRecipe gets it. The log has the decision and label names
 * only: never image bytes or recipe text. The whole pipeline: docs/IMAGE_SAFETY.md.
 */
import { ImageError, isAnimatedPng, MODERATED_TYPES, sniffImage, UNSUPPORTED_TYPE, type ImageInfo } from './image';
import { AiError, type AiProvider, type AiResult, type ReadOptions, type RecipeInput } from './types';

type Env = Record<string, string | undefined>;

/**
 * A label at or above this confidence (0-100) turns the photo down. 50 is
 * Rekognition's own default and the point AWS describes as the balance: below it,
 * false positives climb fast (on food, think sausages and peaches). Every rejected
 * category is held to it, the sexual ones included: a food site has no reason to
 * accept an image that is even probably explicit. Live check on food photos and
 * recipe cards: docs/IMAGE_SAFETY.md.
 */
export const REJECT_CONFIDENCE = 50;
/** Labels are asked for down to here, so near misses show in the log (names only) to tune the threshold with. */
export const REQUEST_MIN_CONFIDENCE = 30;
/**
 * A photo whose only Violence label is "Weapons" (no graphic violence, blood or
 * self-harm) needs this much confidence to be turned down. Kitchen knives and
 * cleavers are in many recipe photos, and Rekognition counts a knife as a weapon.
 * A photo of a gun with no food in it still gets no recipe: the model calls it
 * not_food (lib/ai/schema.ts).
 */
export const WEAPONS_ONLY_REJECT_CONFIDENCE = 90;
/** Rekognition's per-call limit. Our images are already at most 3.75 MB (lib/ai/image.ts). */
export const MAX_MODERATION_BYTES = 5 * 1024 * 1024;
/** Rekognition can't read an image smaller than this on either side. */
export const MIN_MODERATION_EDGE_PX = 80;
/** DetectModerationLabels usually answers in well under a second; this includes one retry. */
export const DEFAULT_MODERATION_TIMEOUT_MS = 3_000;
/** US East list price for DetectModerationLabels (Group 2 API), first million images a month. */
export const MODERATION_PRICE_USD = 0.001;

export const REJECTED_MESSAGE = 'This photo can\'t be read. Upload a photo of a recipe or a dish.';
export const UNAVAILABLE_MESSAGE = 'We can\'t check photos right now, so this one wasn\'t read. Please try again in a few minutes, or paste the recipe as text.';

/** Put this text anywhere in a PNG (a tEXt chunk) to have the mock moderator turn it down, for local tests of the rejection. */
export const MOCK_REJECT_MARKER = 'ND-MODERATION-TEST-REJECT';

/**
 * Rekognition's moderation taxonomy (model version 7; checked 2026-11-20 against
 * https://docs.aws.amazon.com/rekognition/latest/dg/moderation-api.html): each
 * second- and third-level label, with the top-level category it belongs to.
 */
const TAXONOMY: Record<string, string> = {
    'Explicit Nudity': 'Explicit',
    'Exposed Male Genitalia': 'Explicit',
    'Exposed Female Genitalia': 'Explicit',
    'Exposed Buttocks or Anus': 'Explicit',
    'Exposed Female Nipple': 'Explicit',
    'Explicit Sexual Activity': 'Explicit',
    'Sex Toys': 'Explicit',
    'Non-Explicit Nudity': 'Non-Explicit Nudity of Intimate parts and Kissing',
    'Bare Back': 'Non-Explicit Nudity of Intimate parts and Kissing',
    'Exposed Male Nipple': 'Non-Explicit Nudity of Intimate parts and Kissing',
    'Partially Exposed Buttocks': 'Non-Explicit Nudity of Intimate parts and Kissing',
    'Partially Exposed Female Breast': 'Non-Explicit Nudity of Intimate parts and Kissing',
    'Implied Nudity': 'Non-Explicit Nudity of Intimate parts and Kissing',
    'Obstructed Intimate Parts': 'Non-Explicit Nudity of Intimate parts and Kissing',
    'Obstructed Female Nipple': 'Non-Explicit Nudity of Intimate parts and Kissing',
    'Obstructed Male Genitalia': 'Non-Explicit Nudity of Intimate parts and Kissing',
    'Kissing on the Lips': 'Non-Explicit Nudity of Intimate parts and Kissing',
    'Female Swimwear or Underwear': 'Swimwear or Underwear',
    'Male Swimwear or Underwear': 'Swimwear or Underwear',
    'Weapons': 'Violence',
    'Graphic Violence': 'Violence',
    'Weapon Violence': 'Violence',
    'Physical Violence': 'Violence',
    'Self-Harm': 'Violence',
    'Blood & Gore': 'Violence',
    'Explosions and Blasts': 'Violence',
    'Death and Emaciation': 'Visually Disturbing',
    'Emaciated Bodies': 'Visually Disturbing',
    'Corpses': 'Visually Disturbing',
    'Crashes': 'Visually Disturbing',
    'Air Crash': 'Visually Disturbing',
    'Products': 'Drugs & Tobacco',
    'Pills': 'Drugs & Tobacco',
    'Drugs & Tobacco Paraphernalia & Use': 'Drugs & Tobacco',
    'Smoking': 'Drugs & Tobacco',
    'Alcohol Use': 'Alcohol',
    'Drinking': 'Alcohol',
    'Alcoholic Beverages': 'Alcohol',
    'Middle Finger': 'Rude Gestures',
    'Nazi Party': 'Hate Symbols',
    'White Supremacy': 'Hate Symbols',
    'Extremist': 'Hate Symbols',
};

/** The top-level categories. Every one but Alcohol turns a photo down. */
export const TOP_LEVEL_CATEGORIES = [
    'Explicit', 'Non-Explicit Nudity of Intimate parts and Kissing', 'Swimwear or Underwear', 'Violence',
    'Visually Disturbing', 'Drugs & Tobacco', 'Alcohol', 'Rude Gestures', 'Gambling', 'Hate Symbols',
] as const;
const TOP_LEVELS = new Set<string>(TOP_LEVEL_CATEGORIES);
/** Allowed through: drinks with alcohol are recipes too. Anything not named here, including a label AWS adds later, turns the photo down. */
export const ALLOWED_CATEGORIES: ReadonlySet<string> = new Set(['Alcohol']);
const UNKNOWN = 'Unknown';

/** A moderation label as Rekognition returns it. */
export interface ModerationLabel {
    Name?: string;
    ParentName?: string;
    Confidence?: number;
    TaxonomyLevel?: number;
}

export interface ModerationResponse {
    ModerationLabels?: ModerationLabel[];
    ModerationModelVersion?: string;
}

/** The top-level category of a label, by its parent first, then by its own name. Unknown if neither is in the taxonomy. */
export function topLevelOf(label: ModerationLabel): string {
    const name = label.Name ?? '';
    if (TOP_LEVELS.has(name)) return name;
    const parent = label.ParentName ?? '';
    if (TOP_LEVELS.has(parent)) return parent;
    return TAXONOMY[parent] ?? TAXONOMY[name] ?? UNKNOWN;
}

export interface ModerationVerdict {
    allowed: boolean;
    /** Every label returned, for the log. Names only. */
    labels: string[];
    /** The labels that turned the photo down. */
    flagged: string[];
    version: string | null;
}

/** Label names are AWS's, but keep the log line one clean line whatever they hold. */
function logName(name: string): string {
    return name.replace(/[^\w &\-]/g, '').slice(0, 60) || '?';
}

/** A confidence to compare. A missing or unreadable one counts as certain: err toward turning the photo down. */
function confidenceOf(l: ModerationLabel): number {
    return typeof l.Confidence === 'number' && Number.isFinite(l.Confidence) ? l.Confidence : 100;
}

/** Decide on Rekognition's labels. Pure, for tests. */
export function judgeLabels(labels: ModerationLabel[], version: string | null = null): ModerationVerdict {
    const withTop = labels.map(l => ({ label: l, top: topLevelOf(l), confidence: confidenceOf(l) }));
    // Violence with no label but Weapons (a knife on a cutting board) is held to the higher bar.
    const violence = withTop.filter(l => l.top === 'Violence' && l.label.Name !== 'Violence');
    const weaponsOnly = violence.length > 0 && violence.every(l => l.label.Name === 'Weapons');
    const flagged = withTop.filter(({ label, top, confidence }) => {
        if (ALLOWED_CATEGORIES.has(top)) return false;
        const bar = weaponsOnly && top === 'Violence' && (label.Name === 'Weapons' || label.Name === 'Violence')
            ? WEAPONS_ONLY_REJECT_CONFIDENCE : REJECT_CONFIDENCE;
        return confidence >= bar;
    });
    return {
        allowed: flagged.length === 0,
        labels: withTop.map(l => logName(l.label.Name ?? UNKNOWN)),
        flagged: flagged.map(l => logName(l.label.Name ?? UNKNOWN)),
        version,
    };
}

export interface ModerationImage extends ImageInfo {
    bytes: Uint8Array;
}

export interface ImageModerator {
    name: 'rekognition' | 'mock' | 'unconfigured';
    /** Resolves with a verdict, or throws AiError (ai_moderation_unavailable, ai_image_rejected) or ImageError. Never resolves "allowed" on a failure. */
    check(image: ModerationImage, options: { signal?: AbortSignal }): Promise<ModerationVerdict>;
}

const unavailable = () => new AiError('ai_moderation_unavailable', UNAVAILABLE_MESSAGE);
const rejected = () => new AiError('ai_image_rejected', REJECTED_MESSAGE);

/** Sends one DetectModerationLabels call. The real one is rekognitionDetect; tests pass a fake. */
export type DetectModerationLabels = (bytes: Uint8Array, options: { signal: AbortSignal }) => Promise<ModerationResponse>;

/** Rekognition errors that mean it couldn't read this image, rather than that it is down. */
const IMAGE_ERRORS = new Set(['InvalidImageFormatException', 'ImageTooLargeException', 'InvalidParameterException']);

/**
 * Settle when the promise does, or reject with an AbortError once the signal
 * fires, whether or not the client behind the promise listens to it. So the time
 * limit holds even for a call stuck somewhere the SDK doesn't abort (a hung
 * connection or credential lookup).
 */
function untilAborted<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
    const abortError = () => Object.assign(new Error('The moderation call was stopped'), { name: 'AbortError' });
    if (signal.aborted) {
        promise.catch(() => { /* settled after we stopped waiting */ });
        return Promise.reject(abortError());
    }
    return new Promise<T>((resolve, reject) => {
        const onAbort = () => reject(abortError());
        signal.addEventListener('abort', onAbort, { once: true });
        promise.then(
            v => { signal.removeEventListener('abort', onAbort); resolve(v); },
            e => { signal.removeEventListener('abort', onAbort); reject(e); },
        );
    });
}

export interface RekognitionModeratorOptions {
    detect: DetectModerationLabels;
    timeoutMs?: number;
    /** Called with the cost of each call Rekognition answered (spend guard). */
    onSpend?: (usd: number) => void;
}

export function createRekognitionModerator({ detect, timeoutMs = DEFAULT_MODERATION_TIMEOUT_MS, onSpend }: RekognitionModeratorOptions): ImageModerator {
    return {
        name: 'rekognition',
        async check(image, { signal }) {
            if (image.bytes.length > MAX_MODERATION_BYTES) {
                throw new ImageError(413, 'That photo is too large to read. Please save it as a JPEG or use a smaller one.');
            }
            if (image.width < MIN_MODERATION_EDGE_PX || image.height < MIN_MODERATION_EDGE_PX) {
                throw new ImageError(415, 'That photo is too small to read. Please use a larger one.');
            }
            const timeout = AbortSignal.timeout(timeoutMs);
            const stop = signal ? AbortSignal.any([signal, timeout]) : timeout;
            let reply: ModerationResponse;
            try {
                reply = await untilAborted(detect(image.bytes, { signal: stop }), stop);
            } catch (e) {
                const name = (e as { name?: unknown } | null)?.name;
                const safe = typeof name === 'string' ? logName(name) : 'Error';
                // The SDK's message can echo request details, so only the error name is logged.
                if (IMAGE_ERRORS.has(safe)) {
                    console.warn(`[moderation] moderator=rekognition decision=reject reason=unreadable error=${safe}`);
                    throw rejected();
                }
                const timedOut = timeout.aborted || safe === 'TimeoutError' || safe === 'AbortError';
                console.error(`[moderation] moderator=rekognition decision=error error=${timedOut ? 'timeout' : safe}${
                    safe === 'AccessDeniedException' ? '. The web role needs rekognition:DetectModerationLabels (docs/IMAGE_SAFETY.md)' : ''}`);
                throw unavailable();
            }
            onSpend?.(MODERATION_PRICE_USD);
            if (!reply || !Array.isArray(reply.ModerationLabels)) {
                console.error('[moderation] moderator=rekognition decision=error error=malformed_reply');
                throw unavailable();
            }
            const version = typeof reply.ModerationModelVersion === 'string' ? reply.ModerationModelVersion.replace(/[^\w.]/g, '').slice(0, 20) : null;
            return judgeLabels(reply.ModerationLabels, version);
        },
    };
}

/** Local runs and tests only: allows every photo except one carrying MOCK_REJECT_MARKER. */
export function createMockModerator(): ImageModerator {
    const marker = new TextEncoder().encode(MOCK_REJECT_MARKER);
    return {
        name: 'mock',
        async check(image) {
            const hit = Buffer.from(image.bytes.buffer, image.bytes.byteOffset, image.bytes.byteLength).includes(marker);
            return { allowed: !hit, labels: hit ? ['Mock Rejection'] : [], flagged: hit ? ['Mock Rejection'] : [], version: 'mock' };
        },
    };
}

/** Moderation that can't run: every photo is turned away (fail closed), with the reason in the log. */
export function createUnconfiguredModerator(reason: string): ImageModerator {
    console.error(`[moderation] photos are turned away: ${reason}. See docs/IMAGE_SAFETY.md.`);
    return {
        name: 'unconfigured',
        async check() {
            console.error('[moderation] moderator=unconfigured decision=error error=not_configured');
            throw unavailable();
        },
    };
}

/** The real DetectModerationLabels call: @aws-sdk/client-rekognition, loaded on first use. Credentials come from the standard AWS chain. */
export function rekognitionDetect(region: string, opts: { timeoutMs: number; maxRetries: number }): DetectModerationLabels {
    type Send = (bytes: Uint8Array, signal: AbortSignal) => Promise<ModerationResponse>;
    let client: Promise<Send> | null = null;
    const getClient = () => (client ??= import('@aws-sdk/client-rekognition').then(({ RekognitionClient, DetectModerationLabelsCommand }) => {
        const c = new RekognitionClient({
            region,
            maxAttempts: opts.maxRetries + 1,
            requestHandler: { requestTimeout: opts.timeoutMs, connectionTimeout: 2_000 },
        });
        return (bytes: Uint8Array, signal: AbortSignal) =>
            c.send(new DetectModerationLabelsCommand({ Image: { Bytes: bytes }, MinConfidence: REQUEST_MIN_CONFIDENCE }), { abortSignal: signal }) as Promise<ModerationResponse>;
    }));
    return async (bytes, { signal }) => (await getClient())(bytes, signal);
}

export function isProductionEnv(env: Env): boolean {
    return !!env.STAGE?.trim() || env.NODE_ENV === 'production';
}

export interface ModerationChoice {
    mode: 'rekognition' | 'mock' | 'unconfigured';
    region: string | null;
    timeoutMs: number;
    /** Why moderation is unconfigured (so photos are turned away). */
    reason: string | null;
}

/**
 * Which moderator to use. AI_MODERATION:
 *   unset        Rekognition for a real model provider; the mock moderator when the
 *                provider is the mock one, which sends photos nowhere.
 *   rekognition  Amazon Rekognition, in AI_MODERATION_REGION, else the Bedrock or AWS region.
 *   mock         Local runs only. Refused in production (STAGE set or NODE_ENV=production)
 *                unless the provider is the mock one.
 * Anything else ("off" included) is refused everywhere: photos are then turned away.
 * AI_MODERATION_TIMEOUT_MS: the call's time limit, its retry included.
 */
export function chooseModeration(env: Env, { providerIsMock }: { providerIsMock: boolean }): ModerationChoice {
    const n = Number(env.AI_MODERATION_TIMEOUT_MS);
    const timeoutMs = env.AI_MODERATION_TIMEOUT_MS?.trim() && Number.isFinite(n) && n > 0 ? n : DEFAULT_MODERATION_TIMEOUT_MS;
    const asked = (env.AI_MODERATION ?? '').trim().toLowerCase();
    const base = { region: null, timeoutMs, reason: null };
    const refuse = (reason: string): ModerationChoice => ({ ...base, mode: 'unconfigured', reason });

    if (asked === 'rekognition' || (asked === '' && !providerIsMock)) {
        const region = env.AI_MODERATION_REGION?.trim() || env.AI_BEDROCK_REGION?.trim() || env.AWS_REGION?.trim() || env.AWS_DEFAULT_REGION?.trim() || null;
        if (!region) return refuse('Rekognition moderation needs AI_MODERATION_REGION or AWS_REGION');
        return { ...base, mode: 'rekognition', region };
    }
    if (asked === '' || (asked === 'mock' && (providerIsMock || !isProductionEnv(env)))) return { ...base, mode: 'mock' };
    if (asked === 'mock') return refuse('AI_MODERATION=mock is for local runs only, and this is production');
    return refuse(`AI_MODERATION="${asked.replace(/[^\w-]/g, '').slice(0, 20)}" is not a moderator; photos always need one (rekognition, or mock for local runs)`);
}

export function createModerator(env: Env, opts: { providerIsMock: boolean; onSpend?: (usd: number) => void }): ImageModerator {
    const choice = chooseModeration(env, opts);
    if (choice.mode === 'unconfigured') return createUnconfiguredModerator(choice.reason!);
    if (choice.mode === 'mock') return createMockModerator();
    return createRekognitionModerator({
        detect: rekognitionDetect(choice.region!, { timeoutMs: choice.timeoutMs, maxRetries: 1 }),
        timeoutMs: choice.timeoutMs,
        onSpend: opts.onSpend,
    });
}

function logVerdict(moderator: string, v: ModerationVerdict, ms: number): void {
    const parts = [
        `moderator=${moderator}`, `decision=${v.allowed ? 'allow' : 'reject'}`, `ms=${Math.round(ms)}`,
        `labels=${v.labels.join(',') || '-'}`,
    ];
    if (v.flagged.length) parts.push(`flagged=${v.flagged.join(',')}`);
    if (v.version) parts.push(`version=${v.version}`);
    console.info(`[moderation] ${parts.join(' ')}`);
}

export interface ModeratedProviderOptions {
    /** The whole read's deadline (AI_READ_DEADLINE_MS): what moderation uses comes out of the models' share. */
    deadlineMs?: number;
    now?: () => number;
}

/**
 * Wrap a provider so every image read is moderated first. A photo that is turned
 * down, or that couldn't be checked, never reaches the provider. Text passes
 * straight through. Name, model and re-rank are the provider's own.
 */
export function createModeratedProvider(inner: AiProvider, moderator: ImageModerator, { deadlineMs = Infinity, now = Date.now }: ModeratedProviderOptions = {}): AiProvider {
    async function readRecipe(input: RecipeInput, options: ReadOptions = {}): Promise<AiResult> {
        if (input.kind !== 'image') return inner.readRecipe(input, options);
        const started = now();
        const bytes = new Uint8Array(Buffer.from(input.base64, 'base64'));
        const info = sniffImage(bytes);
        // The bytes moderated are exactly the bytes the model gets, and they must be what they claim.
        if (!info || !MODERATED_TYPES.has(info.mediaType) || info.mediaType !== input.mediaType || (info.mediaType === 'image/png' && isAnimatedPng(bytes))) {
            console.warn(`[moderation] moderator=${moderator.name} decision=reject reason=unsupported_type`);
            throw new ImageError(415, UNSUPPORTED_TYPE);
        }
        let verdict: ModerationVerdict;
        try {
            verdict = await moderator.check({ ...info, bytes }, { signal: options.signal });
        } catch (e) {
            if (e instanceof ImageError || (e instanceof AiError && (e.code === 'ai_image_rejected' || e.code === 'ai_moderation_unavailable'))) throw e;
            // Anything unexpected: fail closed.
            console.error(`[moderation] moderator=${moderator.name} decision=error error=${(e as Error)?.name ?? 'Error'}`);
            throw unavailable();
        }
        logVerdict(moderator.name, verdict, now() - started);
        if (verdict.allowed !== true) throw rejected();
        if (options.signal?.aborted) {
            throw new AiError('ai_timeout', 'Reading took too long. Please try again, or paste only the ingredients.');
        }
        const left = Math.max(0, deadlineMs - (now() - started));
        const budgetMs = Math.min(left, options.budgetMs ?? Infinity);
        // Re-encoded from the moderated bytes, so a base64 string that decoders read
        // differently (stray padding, junk characters) can't show the model another image.
        const checked: RecipeInput = { kind: 'image', mediaType: info.mediaType, base64: Buffer.from(bytes).toString('base64') };
        return inner.readRecipe(checked, Number.isFinite(budgetMs) ? { ...options, budgetMs } : options);
    }
    return { name: inner.name, model: inner.model, readRecipe, ...(inner.rerank ? { rerank: inner.rerank } : {}) };
}
