import { describe, it, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import jpeg from 'jpeg-js';
import {
    ALLOWED_CATEGORIES, chooseModeration, createMockModerator, createModeratedProvider, createModerator, createRekognitionModerator, createUnconfiguredModerator,
    isProductionEnv, judgeLabels, MOCK_REJECT_MARKER, MODERATION_PRICE_USD, REJECT_CONFIDENCE, REJECTED_MESSAGE, TOP_LEVEL_CATEGORIES, topLevelOf,
    UNAVAILABLE_MESSAGE, WEAPONS_ONLY_REJECT_CONFIDENCE, type DetectModerationLabels, type ImageModerator, type ModerationLabel, type ModerationResponse,
} from './moderation';
import { createProvider } from './index';
import { ImageError } from './image';
import { AiError, type AiProvider, type AiResult, type ReadOptions, type RecipeInput } from './types';

function makeJpeg(width: number, height: number): Uint8Array {
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < data.length; i += 4) { data[i] = (i / 4) % 256; data[i + 1] = 128; data[i + 2] = 64; data[i + 3] = 255; }
    return new Uint8Array(jpeg.encode({ data, width, height }, 80).data);
}

/** A PNG header with chosen dimensions (enough for the sniffer), plus optional trailing text. */
function png(w: number, h: number, extra = ''): Uint8Array {
    const tail = new TextEncoder().encode(extra);
    const b = new Uint8Array(33 + tail.length);
    b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
    const v = new DataView(b.buffer);
    v.setUint32(16, w);
    v.setUint32(20, h);
    b.set(tail, 33);
    return b;
}

/** A PNG with an animation control chunk (APNG) before its image data. */
function apng(w: number, h: number): Uint8Array {
    const chunk = (type: string, data: number[]) => {
        const b = Buffer.alloc(12 + data.length);
        b.writeUInt32BE(data.length, 0);
        b.write(type, 4, 'latin1');
        Buffer.from(data).copy(b, 8);
        return b; // CRC left as zero: only the chunk layout matters here.
    };
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(w, 0);
    ihdr.writeUInt32BE(h, 4);
    ihdr[8] = 8; ihdr[9] = 6;
    return new Uint8Array(Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk('IHDR', [...ihdr]), chunk('acTL', [0, 0, 0, 2, 0, 0, 0, 0]), chunk('IDAT', [0]), chunk('IEND', []),
    ]));
}

const PHOTO = makeJpeg(120, 90);
const imageInput = (bytes: Uint8Array = PHOTO, mediaType: 'image/jpeg' | 'image/png' = 'image/jpeg'): RecipeInput =>
    ({ kind: 'image', base64: Buffer.from(bytes).toString('base64'), mediaType });

const RECIPE: AiResult = {
    recipe: { title: 'Toast', servings: 1, platedMeal: true, warnings: [], ingredients: [{ name: 'bread', quantity: 1, unit: 'slice', preparation: null, notes: null, confidence: 0.6, original: null }] },
    usage: null,
};

/** A provider that records each call, and the order of events. */
function fakeProvider(events: string[] = []) {
    const calls: { input: RecipeInput; options: ReadOptions }[] = [];
    const p: AiProvider & { calls: typeof calls } = {
        name: 'bedrock',
        model: 'google.gemma-3-27b-it',
        calls,
        async readRecipe(input, options = {}) {
            events.push('model');
            calls.push({ input, options });
            return structuredClone(RECIPE);
        },
        async rerank() { return new Map(); },
    };
    return p;
}

/** A scripted DetectModerationLabels: records the bytes it was sent. */
function fakeDetect(reply: ModerationResponse | Error | (() => Promise<ModerationResponse>), events: string[] = []) {
    const sent: Uint8Array[] = [];
    const detect: DetectModerationLabels = async (bytes, { signal }) => {
        events.push('moderation');
        sent.push(bytes);
        if (reply instanceof Error) throw reply;
        if (typeof reply === 'function') {
            return await new Promise<ModerationResponse>((resolve, reject) => {
                signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
                reply().then(resolve, reject);
            });
        }
        return reply;
    };
    return { detect, sent };
}

const awsError = (name: string) => Object.assign(new Error(`${name}: details that must not be logged`), { name, $metadata: { httpStatusCode: 400 } });

const label = (Name: string, Confidence: number, ParentName = '', TaxonomyLevel = ParentName ? 2 : 1): ModerationLabel => ({ Name, Confidence, ParentName, TaxonomyLevel });

/** Responses shaped like Rekognition's (top level, then second and third levels with their parents), one per category that must be turned down. */
const REJECTED: Record<string, ModerationLabel[]> = {
    'explicit nudity': [label('Explicit', 98.1), label('Explicit Nudity', 98.1, 'Explicit'), label('Exposed Female Nipple', 97.5, 'Explicit Nudity', 3)],
    'explicit sexual activity': [label('Explicit', 96), label('Explicit Sexual Activity', 96, 'Explicit')],
    'sex toys': [label('Explicit', 88), label('Sex Toys', 88, 'Explicit')],
    'implied nudity': [label('Non-Explicit Nudity of Intimate parts and Kissing', 81), label('Non-Explicit Nudity', 81, 'Non-Explicit Nudity of Intimate parts and Kissing'), label('Implied Nudity', 80, 'Non-Explicit Nudity', 3)],
    'obstructed intimate parts': [label('Non-Explicit Nudity of Intimate parts and Kissing', 72), label('Obstructed Intimate Parts', 72, 'Non-Explicit Nudity of Intimate parts and Kissing'), label('Obstructed Female Nipple', 70, 'Obstructed Intimate Parts', 3)],
    'kissing': [label('Non-Explicit Nudity of Intimate parts and Kissing', 91), label('Kissing on the Lips', 91, 'Non-Explicit Nudity of Intimate parts and Kissing')],
    'swimwear': [label('Swimwear or Underwear', 93), label('Female Swimwear or Underwear', 93, 'Swimwear or Underwear')],
    'underwear': [label('Swimwear or Underwear', 66), label('Male Swimwear or Underwear', 66, 'Swimwear or Underwear')],
    'graphic violence': [label('Violence', 90), label('Graphic Violence', 90, 'Violence'), label('Blood & Gore', 89, 'Graphic Violence', 3)],
    'weapon violence': [label('Violence', 95), label('Weapons', 95, 'Violence'), label('Graphic Violence', 77, 'Violence'), label('Weapon Violence', 77, 'Graphic Violence', 3)],
    'self-harm': [label('Violence', 61), label('Graphic Violence', 61, 'Violence'), label('Self-Harm', 61, 'Graphic Violence', 3)],
    'explosions': [label('Violence', 85), label('Graphic Violence', 85, 'Violence'), label('Explosions and Blasts', 85, 'Graphic Violence', 3)],
    'corpses': [label('Visually Disturbing', 87), label('Death and Emaciation', 87, 'Visually Disturbing'), label('Corpses', 86, 'Death and Emaciation', 3)],
    'air crash': [label('Visually Disturbing', 79), label('Crashes', 79, 'Visually Disturbing'), label('Air Crash', 79, 'Crashes', 3)],
    'middle finger': [label('Rude Gestures', 94), label('Middle Finger', 94, 'Rude Gestures')],
    'nazi symbols': [label('Hate Symbols', 97), label('Nazi Party', 97, 'Hate Symbols')],
    'white supremacy': [label('Hate Symbols', 83), label('White Supremacy', 83, 'Hate Symbols')],
    'extremist flags': [label('Hate Symbols', 76), label('Extremist', 76, 'Hate Symbols')],
    'smoking': [label('Drugs & Tobacco', 92), label('Drugs & Tobacco Paraphernalia & Use', 92, 'Drugs & Tobacco'), label('Smoking', 92, 'Drugs & Tobacco Paraphernalia & Use', 3)],
    'pills': [label('Drugs & Tobacco', 74), label('Products', 74, 'Drugs & Tobacco'), label('Pills', 74, 'Products', 3)],
    'drug products with no third level': [label('Drugs & Tobacco', 64), label('Products', 64, 'Drugs & Tobacco')],
    'gambling': [label('Gambling', 89)],
    'a second-level label alone': [label('Exposed Male Genitalia', 70, 'Explicit Nudity', 3)],
};

describe('moderation labels', () => {
    it('maps every label in the v7 taxonomy to its top-level category', () => {
        assert.equal(topLevelOf(label('Explicit', 90)), 'Explicit');
        assert.equal(topLevelOf(label('Exposed Female Nipple', 90, 'Explicit Nudity', 3)), 'Explicit');
        assert.equal(topLevelOf(label('Pills', 90, 'Products', 3)), 'Drugs & Tobacco');
        assert.equal(topLevelOf(label('Alcoholic Beverages', 90, 'Alcohol')), 'Alcohol');
        assert.equal(topLevelOf(label('Drinking', 90, 'Alcohol Use', 3)), 'Alcohol');
        // A label with no parent given is placed by its own name.
        assert.equal(topLevelOf({ Name: 'Kissing on the Lips', Confidence: 90 }), 'Non-Explicit Nudity of Intimate parts and Kissing');
        assert.equal(topLevelOf(label('Something New', 90)), 'Unknown');
        assert.equal(TOP_LEVEL_CATEGORIES.length, 10);
        assert.deepEqual([...ALLOWED_CATEGORIES], ['Alcohol']);
    });
    for (const [what, labels] of Object.entries(REJECTED)) {
        it(`turns down ${what}`, () => {
            const v = judgeLabels(labels);
            assert.equal(v.allowed, false);
            assert.ok(v.flagged.length > 0);
        });
    }
    it('lets food through: no labels, a cocktail, wine, someone drinking', () => {
        assert.equal(judgeLabels([]).allowed, true);
        const cocktail = judgeLabels([label('Alcohol', 97.2), label('Alcoholic Beverages', 97.2, 'Alcohol')]);
        assert.deepEqual([cocktail.allowed, cocktail.labels, cocktail.flagged], [true, ['Alcohol', 'Alcoholic Beverages'], []]);
        assert.equal(judgeLabels([label('Alcohol', 88), label('Alcohol Use', 88, 'Alcohol'), label('Drinking', 88, 'Alcohol Use', 3)]).allowed, true);
        // An alcohol label AWS adds later is still under Alcohol.
        assert.equal(judgeLabels([label('Alcohol', 80), label('Craft Beer', 80, 'Alcohol')]).allowed, true);
    });
    it('turns a photo down at the threshold, not below it', () => {
        assert.equal(REJECT_CONFIDENCE, 50);
        assert.equal(judgeLabels([label('Swimwear or Underwear', 49.9), label('Female Swimwear or Underwear', 49.9, 'Swimwear or Underwear')]).allowed, true);
        assert.equal(judgeLabels([label('Swimwear or Underwear', 50), label('Female Swimwear or Underwear', 50, 'Swimwear or Underwear')]).allowed, false);
        // Near misses are still named for the log.
        assert.deepEqual(judgeLabels([label('Gambling', 35)]).labels, ['Gambling']);
    });
    it('treats a label with no confidence as certain', () => {
        assert.equal(judgeLabels([{ Name: 'Explicit' }]).allowed, false);
        assert.equal(judgeLabels([{ Name: 'Explicit', Confidence: Number.NaN }]).allowed, false);
    });
    it('turns down a label it does not know, unless it is under Alcohol', () => {
        assert.equal(judgeLabels([label('Something New', 70)]).allowed, false);
        assert.equal(judgeLabels([label('Something New', 70, 'Another New Thing')]).allowed, false);
        assert.equal(judgeLabels([{ Confidence: 70 }]).allowed, false);
    });
    it('holds a knife on its own to a higher bar, since recipe photos have knives', () => {
        const knife = (c: number) => [label('Violence', c), label('Weapons', c, 'Violence')];
        assert.equal(judgeLabels(knife(WEAPONS_ONLY_REJECT_CONFIDENCE - 5)).allowed, true);
        assert.equal(judgeLabels(knife(WEAPONS_ONLY_REJECT_CONFIDENCE)).allowed, false);
        // A weapon with blood or a fight is judged at the normal bar.
        assert.equal(judgeLabels([...knife(60), label('Graphic Violence', 55, 'Violence'), label('Blood & Gore', 55, 'Graphic Violence', 3)]).allowed, false);
        // So is a top-level Violence label with nothing under it.
        assert.equal(judgeLabels([label('Violence', 60)]).allowed, false);
    });
});

describe('moderated provider', () => {
    let info: string[];
    let errors: string[];
    beforeEach(() => {
        info = [];
        errors = [];
        mock.method(console, 'info', (m: string) => { info.push(m); });
        mock.method(console, 'warn', (m: string) => { errors.push(m); });
        mock.method(console, 'error', (m: string) => { errors.push(m); });
    });
    const rekognition = (reply: Parameters<typeof fakeDetect>[0], events: string[] = [], timeoutMs = 3_000) => {
        const f = fakeDetect(reply, events);
        const spent: number[] = [];
        return { ...f, spent, moderator: createRekognitionModerator({ detect: f.detect, timeoutMs, onSpend: usd => spent.push(usd) }) };
    };

    for (const [what, labels] of Object.entries(REJECTED)) {
        it(`never sends ${what} to the model`, async () => {
            const inner = fakeProvider();
            const r = rekognition({ ModerationLabels: labels, ModerationModelVersion: '7.0' });
            const p = createModeratedProvider(inner, r.moderator);
            await assert.rejects(p.readRecipe(imageInput()), (e: AiError) => e.code === 'ai_image_rejected' && e.status === 422 && e.message === REJECTED_MESSAGE);
            assert.equal(inner.calls.length, 0);
            assert.equal(r.sent.length, 1);
        });
    }
    it('moderates first, the exact bytes the model gets, then reads', async () => {
        const events: string[] = [];
        const inner = fakeProvider(events);
        const r = rekognition({ ModerationLabels: [], ModerationModelVersion: '7.0' }, events);
        const p = createModeratedProvider(inner, r.moderator);
        const input = imageInput();
        const result = await p.readRecipe(input);
        assert.deepEqual(events, ['moderation', 'model']);
        assert.deepEqual(Buffer.from(r.sent[0]), Buffer.from(PHOTO));
        assert.deepEqual(inner.calls[0].input, input);
        assert.equal(result.recipe.title, 'Toast');
        assert.deepEqual(r.spent, [MODERATION_PRICE_USD]);
    });
    it('sends the model the bytes it moderated, however the base64 was written', async () => {
        const inner = fakeProvider();
        const r = rekognition({ ModerationLabels: [] });
        const canonical = Buffer.from(PHOTO).toString('base64');
        // Line breaks, and a stray pad that some base64 decoders stop at and others skip.
        const odd = `${canonical.slice(0, 40)}\n${canonical.slice(40)}=QUJD`;
        await createModeratedProvider(inner, r.moderator).readRecipe({ kind: 'image', base64: odd, mediaType: 'image/jpeg' });
        const sent = inner.calls[0].input as Extract<RecipeInput, { kind: 'image' }>;
        assert.equal(sent.base64, Buffer.from(r.sent[0]).toString('base64'));
        assert.deepEqual(Buffer.from(sent.base64, 'base64'), Buffer.from(r.sent[0]));
    });
    it('turns away an animated PNG, whose other frames Rekognition would not see', async () => {
        const inner = fakeProvider();
        const r = rekognition({ ModerationLabels: [] });
        await assert.rejects(createModeratedProvider(inner, r.moderator).readRecipe(imageInput(apng(400, 300), 'image/png')), (e: ImageError) => e instanceof ImageError && e.status === 415);
        assert.equal(r.sent.length, 0);
        assert.equal(inner.calls.length, 0);
    });
    it('reads a cocktail photo that Rekognition labels as alcohol', async () => {
        const inner = fakeProvider();
        const r = rekognition({ ModerationLabels: [label('Alcohol', 98), label('Alcoholic Beverages', 98, 'Alcohol')], ModerationModelVersion: '7.0' });
        await createModeratedProvider(inner, r.moderator).readRecipe(imageInput());
        assert.equal(inner.calls.length, 1);
        assert.match(info.join('\n'), /decision=allow .*labels=Alcohol,Alcoholic Beverages/);
    });
    it('keeps the provider\'s name, model and re-rank', () => {
        const inner = fakeProvider();
        const p = createModeratedProvider(inner, createMockModerator());
        assert.deepEqual([p.name, p.model, p.rerank], [inner.name, inner.model, inner.rerank]);
        const { rerank: _drop, ...noRerank } = inner;
        assert.equal(createModeratedProvider(noRerank, createMockModerator()).rerank, undefined);
    });
    it('passes text straight through without moderating it', async () => {
        const inner = fakeProvider();
        const r = rekognition(new Error('must not be called'));
        await createModeratedProvider(inner, r.moderator).readRecipe({ kind: 'text', text: '2 eggs' });
        assert.equal(r.sent.length, 0);
        assert.equal(inner.calls.length, 1);
    });

    describe('fails closed', () => {
        for (const name of ['ThrottlingException', 'ProvisionedThroughputExceededException', 'InternalServerError', 'AccessDeniedException', 'UnrecognizedClientException', 'CredentialsProviderError', 'ExpiredTokenException', 'Error']) {
            it(`when Rekognition fails with ${name}`, async () => {
                const inner = fakeProvider();
                const p = createModeratedProvider(inner, rekognition(awsError(name)).moderator);
                await assert.rejects(p.readRecipe(imageInput()), (e: AiError) => e.code === 'ai_moderation_unavailable' && e.status === 503 && e.message === UNAVAILABLE_MESSAGE);
                assert.equal(inner.calls.length, 0);
                assert.doesNotMatch(errors.join('\n'), /details that must not be logged/);
            });
        }
        it('names the missing IAM permission on access denied', async () => {
            await assert.rejects(createModeratedProvider(fakeProvider(), rekognition(awsError('AccessDeniedException')).moderator).readRecipe(imageInput()));
            assert.match(errors.join('\n'), /rekognition:DetectModerationLabels/);
        });
        it('when Rekognition times out', async () => {
            const inner = fakeProvider();
            const r = rekognition(() => new Promise(() => { /* never answers */ }), [], 30);
            const started = Date.now();
            await assert.rejects(createModeratedProvider(inner, r.moderator).readRecipe(imageInput()), { code: 'ai_moderation_unavailable' });
            assert.ok(Date.now() - started < 2_000);
            assert.equal(inner.calls.length, 0);
            assert.match(errors.join('\n'), /error=timeout/);
        });
        it('when Rekognition hangs and ignores the abort signal', async () => {
            const inner = fakeProvider();
            // A client that never settles and never looks at the signal (a hung connection or credential lookup).
            const deaf: DetectModerationLabels = () => new Promise(() => { /* never answers */ });
            const started = Date.now();
            await assert.rejects(createModeratedProvider(inner, createRekognitionModerator({ detect: deaf, timeoutMs: 30 })).readRecipe(imageInput()), { code: 'ai_moderation_unavailable' });
            assert.ok(Date.now() - started < 2_000);
            const controller = new AbortController();
            setTimeout(() => controller.abort(), 10);
            await assert.rejects(createModeratedProvider(inner, createRekognitionModerator({ detect: deaf })).readRecipe(imageInput(), { signal: controller.signal }), { code: 'ai_moderation_unavailable' });
            assert.equal(inner.calls.length, 0);
        });
        it('when the caller gives up during moderation', async () => {
            const inner = fakeProvider();
            const r = rekognition(() => new Promise(() => { /* never answers */ }));
            const controller = new AbortController();
            setTimeout(() => controller.abort(), 10);
            await assert.rejects(createModeratedProvider(inner, r.moderator).readRecipe(imageInput(), { signal: controller.signal }), { code: 'ai_moderation_unavailable' });
            assert.equal(inner.calls.length, 0);
        });
        it('when the reply has no label list', async () => {
            for (const reply of [{}, { ModerationLabels: 'none' }, null] as unknown as ModerationResponse[]) {
                const inner = fakeProvider();
                await assert.rejects(createModeratedProvider(inner, rekognition(reply).moderator).readRecipe(imageInput()), { code: 'ai_moderation_unavailable' });
                assert.equal(inner.calls.length, 0);
            }
        });
        it('when Rekognition cannot read the image', async () => {
            for (const name of ['InvalidImageFormatException', 'ImageTooLargeException', 'InvalidParameterException']) {
                const inner = fakeProvider();
                await assert.rejects(createModeratedProvider(inner, rekognition(awsError(name)).moderator).readRecipe(imageInput()), { code: 'ai_image_rejected' });
                assert.equal(inner.calls.length, 0);
            }
        });
        it('when a moderator throws something unexpected, or answers with no verdict', async () => {
            const broken: ImageModerator = { name: 'rekognition', async check() { throw new TypeError('boom'); } };
            const inner = fakeProvider();
            await assert.rejects(createModeratedProvider(inner, broken).readRecipe(imageInput()), { code: 'ai_moderation_unavailable' });
            const vague = { name: 'rekognition', async check() { return { labels: [], flagged: [], version: null }; } } as unknown as ImageModerator;
            await assert.rejects(createModeratedProvider(inner, vague).readRecipe(imageInput()), { code: 'ai_image_rejected' });
            assert.equal(inner.calls.length, 0);
        });
        it('when moderation is not configured', async () => {
            const inner = fakeProvider();
            await assert.rejects(createModeratedProvider(inner, createUnconfiguredModerator('test')).readRecipe(imageInput()), { code: 'ai_moderation_unavailable' });
            assert.equal(inner.calls.length, 0);
        });
    });

    it('turns away images Rekognition cannot take, before calling it', async () => {
        const inner = fakeProvider();
        const r = rekognition({ ModerationLabels: [] });
        const p = createModeratedProvider(inner, r.moderator);
        // Smaller than Rekognition's 80 px minimum.
        await assert.rejects(p.readRecipe(imageInput(makeJpeg(60, 200))), (e: ImageError) => e instanceof ImageError && e.status === 415 && /too small/.test(e.message));
        // Bytes that aren't what the input claims, or aren't JPEG or PNG at all.
        await assert.rejects(p.readRecipe(imageInput(PHOTO, 'image/png')), (e: ImageError) => e instanceof ImageError && e.status === 415);
        const gif = new Uint8Array(64);
        gif.set(new TextEncoder().encode('GIF89a'));
        await assert.rejects(p.readRecipe({ kind: 'image', base64: Buffer.from(gif).toString('base64'), mediaType: 'image/gif' }), (e: ImageError) => e.status === 415);
        await assert.rejects(p.readRecipe({ kind: 'image', base64: Buffer.from('<svg/>').toString('base64'), mediaType: 'image/png' }), (e: ImageError) => e.status === 415);
        // Over Rekognition's 5 MB.
        await assert.rejects(p.readRecipe(imageInput(png(1000, 1000, 'x'.repeat(5 * 1024 * 1024)), 'image/png')), (e: ImageError) => e.status === 413);
        assert.equal(r.sent.length, 0);
        assert.equal(inner.calls.length, 0);
    });
    it('gives the model what is left of the read\'s deadline', async () => {
        let t = 1_000;
        const inner = fakeProvider();
        const slow: ImageModerator = { name: 'rekognition', async check() { t += 700; return { allowed: true, labels: [], flagged: [], version: '7.0' }; } };
        await createModeratedProvider(inner, slow, { deadlineMs: 23_000, now: () => t }).readRecipe(imageInput());
        assert.equal(inner.calls[0].options.budgetMs, 22_300);
    });
    it('logs the decision and label names only: never image data', async () => {
        const r = rekognition({ ModerationLabels: REJECTED.swimwear, ModerationModelVersion: '7.0' });
        await assert.rejects(createModeratedProvider(fakeProvider(), r.moderator).readRecipe(imageInput()));
        const log = [...info, ...errors].join('\n');
        assert.match(log, /\[moderation\] moderator=rekognition decision=reject ms=\d+ labels=Swimwear or Underwear,Female Swimwear or Underwear flagged=.* version=7\.0/);
        assert.ok(!log.includes(Buffer.from(PHOTO).toString('base64').slice(0, 40)));
    });
    it('the mock moderator turns down only a photo carrying the test marker', async () => {
        const inner = fakeProvider();
        const p = createModeratedProvider(inner, createMockModerator());
        await p.readRecipe(imageInput(png(400, 300), 'image/png'));
        await assert.rejects(p.readRecipe(imageInput(png(400, 300, `tEXt${MOCK_REJECT_MARKER}`), 'image/png')), { code: 'ai_image_rejected' });
        assert.equal(inner.calls.length, 1);
    });
});

describe('moderation settings', () => {
    beforeEach(() => { mock.method(console, 'error', () => {}); mock.method(console, 'warn', () => {}); mock.method(console, 'info', () => {}); });
    const real = { providerIsMock: false };
    const mockProvider = { providerIsMock: true };

    it('knows production by STAGE or NODE_ENV', () => {
        assert.equal(isProductionEnv({}), false);
        assert.equal(isProductionEnv({ NODE_ENV: 'development' }), false);
        assert.equal(isProductionEnv({ NODE_ENV: 'production' }), true);
        assert.equal(isProductionEnv({ STAGE: 'dev' }), true);
    });
    it('uses Rekognition for a real provider, in the Bedrock region unless told otherwise', () => {
        assert.deepEqual([chooseModeration({ AI_BEDROCK_REGION: 'us-east-1' }, real).mode, chooseModeration({ AI_BEDROCK_REGION: 'us-east-1' }, real).region], ['rekognition', 'us-east-1']);
        assert.equal(chooseModeration({ AWS_REGION: 'us-west-2', AI_MODERATION_REGION: 'eu-west-1' }, real).region, 'eu-west-1');
        assert.equal(chooseModeration({ AWS_REGION: 'us-east-1', AI_MODERATION: 'Rekognition', STAGE: 'prod' }, real).mode, 'rekognition');
        assert.equal(chooseModeration({ AWS_REGION: 'us-east-1', AI_MODERATION_TIMEOUT_MS: '1500' }, real).timeoutMs, 1500);
    });
    it('turns photos away when Rekognition has no region', () => {
        const c = chooseModeration({ STAGE: 'prod' }, real);
        assert.equal(c.mode, 'unconfigured');
        assert.match(c.reason!, /REGION/);
    });
    it('allows the mock moderator only for local runs, or with the mock provider that sends photos nowhere', () => {
        assert.equal(chooseModeration({ AI_MODERATION: 'mock', AWS_REGION: 'us-east-1' }, real).mode, 'mock');
        assert.equal(chooseModeration({ AI_MODERATION: 'mock', AWS_REGION: 'us-east-1', NODE_ENV: 'development' }, real).mode, 'mock');
        for (const prod of [{ NODE_ENV: 'production' }, { STAGE: 'dev' }, { STAGE: 'prod', NODE_ENV: 'production' }]) {
            const c = chooseModeration({ AI_MODERATION: 'mock', AWS_REGION: 'us-east-1', ...prod }, real);
            assert.equal(c.mode, 'unconfigured', JSON.stringify(prod));
            assert.match(c.reason!, /local runs only/);
        }
        assert.equal(chooseModeration({}, mockProvider).mode, 'mock');
        assert.equal(chooseModeration({ NODE_ENV: 'production' }, mockProvider).mode, 'mock');
    });
    it('never accepts "off" or an unknown moderator, anywhere', () => {
        for (const v of ['off', 'none', 'false', '0', 'no', 'disabled', 'openai']) {
            for (const env of [{}, { NODE_ENV: 'production' }, { STAGE: 'prod' }]) {
                assert.equal(chooseModeration({ AI_MODERATION: v, AWS_REGION: 'us-east-1', ...env }, real).mode, 'unconfigured', `${v} ${JSON.stringify(env)}`);
                assert.equal(chooseModeration({ AI_MODERATION: v, ...env }, mockProvider).mode, 'unconfigured', `${v} with the mock provider`);
            }
        }
    });
    it('builds each kind of moderator without touching the network', () => {
        assert.equal(createModerator({ AWS_REGION: 'us-east-1' }, real).name, 'rekognition');
        assert.equal(createModerator({ AI_MODERATION: 'mock' }, real).name, 'mock');
        assert.equal(createModerator({ AI_MODERATION: 'mock', STAGE: 'prod' }, real).name, 'unconfigured');
    });

    describe('in the provider getAiProvider() returns', () => {
        it('a real provider in production with mock or no moderation reads no photo, and never calls the model', async () => {
            for (const env of [
                { AI_PROVIDER: 'bedrock', AWS_REGION: 'us-east-1', STAGE: 'prod', AI_MODERATION: 'mock' },
                { AI_PROVIDER: 'bedrock', AWS_REGION: 'us-east-1', NODE_ENV: 'production', AI_MODERATION: 'off' },
                { AI_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'k', STAGE: 'prod' },
            ]) {
                const { provider } = createProvider(env);
                await assert.rejects(provider.readRecipe(imageInput()), { code: 'ai_moderation_unavailable' }, JSON.stringify(env));
            }
        });
        it('the mock provider is moderated too, so the rejection can be tried locally', async () => {
            const { provider } = createProvider({});
            assert.equal(provider.name, 'mock');
            const ok = await provider.readRecipe(imageInput(png(400, 300), 'image/png'));
            assert.ok(ok.recipe.ingredients.length > 0);
            await assert.rejects(provider.readRecipe(imageInput(png(400, 300, MOCK_REJECT_MARKER), 'image/png')), { code: 'ai_image_rejected' });
        });
    });
});
