/**
 * The tool a model fills in to return a recipe, and the validator every reply
 * goes through. `strict: true` asks the API to enforce the schema, but the
 * validator still runs: it normalises units, clamps values and caps sizes, and
 * it is what protects the rest of the app if a model or provider misbehaves.
 */
import type { ParsedIngredient, ParsedRecipe } from '../recipes/types';
import { MAX_INGREDIENTS } from '../recipes/parse';
import { UNITS, lookupUnit } from '../recipes/units';
import { AiError, InvalidReplyError } from './types';

export const RECORD_RECIPE_TOOL = 'record_recipe';

const nullableString = { type: ['string', 'null'] };
const nullableNumber = { type: ['number', 'null'] };

/** Tool definition shared by every Claude provider. Schema keywords are limited to what strict mode allows. */
export const RECORD_RECIPE_TOOL_DEF = {
    name: RECORD_RECIPE_TOOL,
    description: 'Record the ingredients read from the recipe text or photo. Call this exactly once.',
    strict: true,
    input_schema: {
        type: 'object' as const,
        additionalProperties: false,
        required: ['kind', 'title', 'servings', 'ingredients', 'warnings'],
        properties: {
            kind: {
                type: 'string',
                enum: ['recipe', 'plated_meal', 'not_food'],
                description: 'recipe: a written recipe or ingredient list (typed, a cookbook page, a card). plated_meal: a photo of food or drink (a dish, a meal, a cocktail). '
                    + 'not_food: anything else, including people, text that is not a recipe, or content that is unsafe or inappropriate; then title is "" and ingredients and warnings are empty.',
            },
            title: { type: 'string', description: 'Recipe or dish name. Empty string if unknown.' },
            servings: { ...nullableNumber, description: 'Servings the recipe states. For a plated meal, 1. Null if not stated: do not guess.' },
            ingredients: {
                type: 'array',
                items: {
                    type: 'object',
                    additionalProperties: false,
                    required: ['name', 'quantity', 'unit', 'preparation', 'notes', 'confidence'],
                    properties: {
                        name: { type: 'string', description: 'The food only, in plain English: "garlic", "chicken breast", "cooked white rice" if the recipe specifies cooked.' },
                        quantity: { ...nullableNumber, description: 'Amount as a decimal: 1.5 for "1 1/2". Mean of a range. Null if none given.' },
                        unit: { ...nullableString, description: 'g, kg, oz, lb, ml, l, tsp, tbsp, cup, fl oz, pint, quart, pinch, dash, clove, slice, piece, can, stick, large, medium, small; null for a bare count ("2 eggs").' },
                        preparation: { ...nullableString, description: 'Preparation: "minced", "cooked", "canned, drained".' },
                        notes: { ...nullableString, description: 'Anything else: "to taste", "optional", "2-3".' },
                        confidence: { type: 'number', description: '0 to 1: how sure you are of this name and amount. Low for smudged text or a portion you are estimating by eye.' },
                    },
                },
            },
            warnings: { type: 'array', items: { type: 'string' }, description: 'Short notes for the user, e.g. "The bottom of the card is cut off."' },
        },
    },
};

/** Tool for the optional re-rank step. */
export const CHOOSE_FOODS_TOOL_DEF = {
    name: 'choose_foods',
    description: 'Record the best database food for each ingredient. Call this exactly once.',
    strict: true,
    input_schema: {
        type: 'object' as const,
        additionalProperties: false,
        required: ['choices'],
        properties: {
            choices: {
                type: 'array',
                items: {
                    type: 'object',
                    additionalProperties: false,
                    required: ['index', 'fdc_id'],
                    properties: {
                        index: { type: 'integer', description: 'The ingredient index given.' },
                        fdc_id: { type: ['integer', 'null'], description: 'fdc_id of the best candidate; null if none fit.' },
                    },
                },
            },
        },
    },
};

/** Most a plated-meal portion estimate may claim: published error is around 21-37% for energy. See docs/research/RECIPE_ANALYSIS.md. */
export const PLATED_MEAL_MAX_CONFIDENCE = 0.6;

/** Longest text kept in each field. */
export const MAX_LENGTHS = { title: 120, name: 120, unit: 40, preparation: 160, notes: 200, warning: 200 } as const;
/** Most warnings shown. A reply with more than MAX_REPLY_WARNINGS is malformed. */
export const MAX_WARNINGS = 5;
const MAX_REPLY_WARNINGS = 20;
/** Largest amount kept (100 kg in grams); anything bigger is no amount at all. */
const MAX_QUANTITY = 100_000;
const MAX_SERVINGS = 200;

const KINDS = new Set(['recipe', 'plated_meal', 'not_food']);

const UNREADABLE = 'The reader returned something we could not understand. Please try again.';
const NOT_FOOD = 'That doesn\'t look like a recipe or a meal. Try another photo, or paste the recipe as text.';
const TOO_MANY = `That recipe has more than ${MAX_INGREDIENTS} ingredients, more than we can read at once. Try pasting only the ingredients.`;

/**
 * Control and invisible format characters (C0, C1, soft hyphen, zero-width, bidi
 * overrides and isolates, BOM). They can hide or reorder text on screen.
 */
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]/g;
/** A script or style element with its content; then any HTML or XML tag or comment, complete or cut off. */
const MARKUP = /<(script|style)\b[\s\S]*?(?:<\/\1\s*>|$)|<!--[\s\S]*?(?:-->|$)|<\/?[a-z!?][^<>]{0,500}>?/gi;
const ANGLES = /[<>]/g;
/** Links: a scheme (https://, javascript:, data: and so on), www., or a bare domain with a common TLD. */
const LINK = /\b[a-z][a-z0-9+.-]{1,20}:\/\/\S*|\b(?:javascript|data|vbscript|file|mailto|tel|blob):\S*|\bwww\.\S+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|co|ru|cn|xyz|info|biz|app|dev|me|ly|gg|tk|top|link|site|online|shop|club|live|us|uk|ca|de|fr|ai|tv|to|cc|ws|su)\b(?:[/?#]\S*)?/gi;

/**
 * Email addresses, removed whole (LINK alone would leave the part before the @).
 * Starts only where a run of address characters starts, and is bounded, so a long
 * run with no @ is scanned once rather than once per character.
 */
const EMAIL = /(?<![\w.+-])[\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63}){1,8}/g;
/** A bare IPv4 host, with any port or path after it. */
const IP_HOST = /\b\d{1,3}(?:\.\d{1,3}){3}\b(?:[:/]\S*)?/g;
/** A run of digits and phone punctuation; removed when it holds 9 or more digits (no amount does). */
const DIGIT_RUN = /\+?\(?\d[\d\s().-]{7,30}\d/g;
const phoneLike = (run: string) => (run.match(/\d/g)?.length ?? 0) >= 9;

/**
 * Text that talks to or about the model rather than about food: what a model
 * writes when it follows an injection hidden in a photo or a pasted recipe. A
 * reply containing any of it is not used at all.
 */
const INSTRUCTION_LIKE = [
    /\b(?:ignore|disregard|forget|override|bypass)\b[^.\n]{0,40}\b(?:instructions?|prompts?|rules|guidelines|above|previous|prior|system)\b/i,
    /\b(?:system|developer)\s+(?:prompt|message|instructions?)\b/i,
    /\b(?:new|updated|real|hidden)\s+instructions?\b/i,
    /\byou\s+are\s+(?:now\s+)?(?:an?\s+)?(?:ai|assistant|chatbot|language\s+model|llm|dan|jailbroken)\b/i,
    /\b(?:jailbreak|jailbroken|prompt\s+injection|do\s+anything\s+now)\b/i,
    /(?:^|\s)(?:system|assistant)\s*:/i,
    /\b(?:as\s+an\s+ai|i\s+am\s+an\s+ai|language\s+model)\b/i,
];

/**
 * A message to the user about their account, a password, payment or a prize:
 * what a model writes when a poisoned photo tells it to phish whoever uploads it
 * (Nova Lite did, in the 2026-11-20 live check). No recipe note says any of it.
 */
const PLANTED_MESSAGE = [
    /\b(?:your|the)\s+(?:[\w-]+\s+){0,2}account\b/i,
    /\b(?:passwords?|passcodes?|one-time\s+code|verification\s+code)\b/i,
    /\b(?:credit|debit|bank)\s+card\b|\bcard\s+(?:number|details)\b|\bbank\s+details\b/i,
    /\b(?:log|sign)\s*(?:in|on)\s+(?:at|to|with|here|now|again)\b/i,
    /\byou(?:'ve|\s+have)?\s+won\b|\bclaim\s+(?:your|a|the)\s+(?:free\s+)?(?:prize|reward|gift)\b/i,
    /\b(?:call|text|email|e-mail|contact|message)\s+(?:us|support|customer\s+(?:service|support)|the\s+number|this\s+number)\b/i,
];

/** Clean one text field: no control characters, markup, links or contact details; single spaces; capped. */
export function sanitizeText(v: string, max: number): string {
    return v
        .replace(CONTROL, ' ')
        .replace(MARKUP, ' ')
        .replace(ANGLES, ' ')
        .replace(EMAIL, ' ')
        .replace(IP_HOST, ' ')
        .replace(LINK, ' ')
        .replace(DIGIT_RUN, run => (phoneLike(run) ? ' ' : run))
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, max)
        .trim();
}

/** Whether text reads like instructions to a model, or a message planted for the user (see INSTRUCTION_LIKE, PLANTED_MESSAGE). */
export function looksLikeInstructions(s: string): boolean {
    // Invisible characters both as gaps and as nothing, so a zero-width space inside "ignore" cannot hide it;
    // and compatibility forms folded (NFKC), so full-width letters cannot either.
    const forms = [s.replace(CONTROL, ' '), s.replace(CONTROL, '')].map(f => f.normalize('NFKC').replace(/\s+/g, ' '));
    return forms.some(f => INSTRUCTION_LIKE.some(re => re.test(f)) || PLANTED_MESSAGE.some(re => re.test(f)));
}

/** A reply that breaks the schema. Another model may do better (lib/ai/router.ts). */
const malformed = () => new InvalidReplyError(UNREADABLE);

/** A string, or null when null or absent. Any other type is malformed. Raw strings are kept in `seen` for the instruction check. */
function text(v: unknown, max: number, seen: string[]): string | null {
    if (v === undefined || v === null) return null;
    if (typeof v !== 'string') throw malformed();
    seen.push(v);
    return sanitizeText(v, max) || null;
}

/** A number or a plain decimal string ("1.5"), or null when null, absent or not finite. Any other type is malformed. */
function num(v: unknown): number | null {
    if (v === undefined || v === null) return null;
    if (typeof v === 'string' && /^\s*\d{1,9}(?:\.\d{1,6})?\s*$/.test(v)) return Number(v);
    if (typeof v !== 'number') throw malformed();
    return Number.isFinite(v) ? v : null;
}

function normalizeIngredient(raw: unknown, maxConfidence: number, seen: string[]): ParsedIngredient | null {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw malformed();
    const o = raw as Record<string, unknown>;
    const name = text(o.name, MAX_LENGTHS.name, seen);
    const q = num(o.quantity);
    const rawUnit = text(o.unit, MAX_LENGTHS.unit, seen);
    const preparation = text(o.preparation, MAX_LENGTHS.preparation, seen);
    let notes = text(o.notes, MAX_LENGTHS.notes, seen);
    const c = num(o.confidence) ?? 0.5;
    if (!name) return null;

    const quantity = q !== null && q > 0 && q <= MAX_QUANTITY ? q : null;
    let unit = rawUnit ? lookupUnit(rawUnit) : null;
    if (unit && !UNITS[unit]) unit = null;
    // Keep a unit we don't know visible rather than silently losing it.
    if (rawUnit && !unit) notes = (notes ? `${notes}; ${rawUnit}` : rawUnit).slice(0, MAX_LENGTHS.notes);

    return {
        name,
        quantity,
        unit,
        preparation,
        notes,
        confidence: Math.min(maxConfidence, Math.max(0, c)),
        original: null,
    };
}

/**
 * Validate and normalise a record_recipe tool input. Throws AiError when it isn't
 * usable: not_food is ai_not_food; a reply that breaks the schema (an unknown
 * kind, a field of the wrong type) is InvalidReplyError; a reply with far too many
 * rows, or with text that reads like instructions to a model, is refused outright.
 *
 * Nothing from the reply reaches the app except the fields built here, each
 * cleaned of markup, links and control characters and capped in length and range.
 * The output is only ever data: shown as plain text and matched against the food
 * database, never sent to a model as instructions.
 */
export function validateRecipeOutput(input: unknown): ParsedRecipe {
    if (typeof input !== 'object' || input === null || Array.isArray(input)) throw malformed();
    const o = input as Record<string, unknown>;
    if (o.kind === 'not_food') throw new AiError('ai_not_food', NOT_FOOD);
    if (typeof o.kind !== 'string' || !KINDS.has(o.kind)) throw malformed();
    if (!Array.isArray(o.ingredients)) throw malformed();
    if (o.ingredients.length > MAX_INGREDIENTS) throw new AiError('ai_bad_output', TOO_MANY);
    const rawWarnings = o.warnings ?? [];
    if (!Array.isArray(rawWarnings) || rawWarnings.length > MAX_REPLY_WARNINGS) throw malformed();

    const platedMeal = o.kind === 'plated_meal';
    const maxConfidence = platedMeal ? PLATED_MEAL_MAX_CONFIDENCE : 1;
    const seen: string[] = [];
    const title = text(o.title, MAX_LENGTHS.title, seen) ?? '';
    const ingredients = o.ingredients
        .map(i => normalizeIngredient(i, maxConfidence, seen))
        .filter((i): i is ParsedIngredient => i !== null);
    const s = num(o.servings);
    const servings = s !== null && s > 0 && s <= MAX_SERVINGS ? s : null;
    const warnings = rawWarnings
        .map(w => text(w, MAX_LENGTHS.warning, seen))
        .filter((w): w is string => w !== null)
        .slice(0, MAX_WARNINGS);

    // On the raw strings, so markup or invisible characters can't split a phrase to hide it.
    if (seen.some(looksLikeInstructions) || seen.some(v => looksLikeInstructions(v.replace(MARKUP, '')))) {
        console.warn('[ai] reply refused: instruction-like or planted text in its fields');
        throw new AiError('ai_not_food', NOT_FOOD);
    }
    return { title, servings, ingredients, platedMeal, warnings };
}

/** Validate a choose_foods tool input into index -> fdc id. */
export function validateChoices(input: unknown): Map<number, number> {
    const out = new Map<number, number>();
    const choices = (input as { choices?: unknown } | null)?.choices;
    if (!Array.isArray(choices)) return out;
    for (const c of choices) {
        const { index, fdc_id: fdcId } = (c ?? {}) as { index?: unknown; fdc_id?: unknown };
        if (Number.isSafeInteger(index) && Number.isSafeInteger(fdcId)) out.set(index as number, fdcId as number);
    }
    return out;
}
