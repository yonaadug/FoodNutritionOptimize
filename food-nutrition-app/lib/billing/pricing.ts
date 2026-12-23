import { HISTORY_LIMITS } from '@/lib/user-store/history';
import { AI_BURST_LIMIT, AI_READ_LIMITS, FREE_HISTORY_LIMIT, PHOTO_CHECKS_PER_DAY, PRICES, TRIAL_DAYS, type Interval } from './entitlements';

/**
 * What /pricing says, worked out from the billing constants so no number is written twice
 * (lib/billing/pricing.test.ts checks it). Pure data: safe for client components.
 */

const money = (n: number) => `$${n.toFixed(2)}`;

/** The yearly price against twelve monthly payments, in whole cents and a percentage rounded down (never overstated). */
export function yearlySaving(prices: typeof PRICES = PRICES) {
    const twelveMonths = Math.round(prices.month.amount * 12 * 100);
    const year = Math.round(prices.year.amount * 100);
    const savedCents = twelveMonths - year;
    return {
        twelveMonths: money(twelveMonths / 100),
        saved: money(savedCents / 100),
        percent: Math.floor((savedCents / twelveMonths) * 100),
        /** The yearly price spread over twelve months, rounded up to the cent (never understated). */
        perMonth: money(Math.ceil(year / 12) / 100),
    };
}

export interface PriceLine {
    price: string;
    per: string;
    /** The line under the price. */
    detail: string;
}

export function priceLine(interval: Interval): PriceLine {
    if (interval === 'month') return { price: PRICES.month.label, per: 'month', detail: 'Billed every month. Cancel any time.' };
    const s = yearlySaving();
    return {
        price: PRICES.year.label,
        per: 'year',
        detail: `That's ${s.perMonth} a month, billed once a year. You save ${s.saved} (${s.percent}%) compared with ${s.twelveMonths} for twelve months.`,
    };
}

/** The yearly choice's label on the monthly/yearly switch. */
export const YEARLY_LABEL = `Yearly · save ${yearlySaving().percent}%`;

/** "Up to 100 a month and 20 a day". */
export const AI_ALLOWANCE = `Up to ${AI_READ_LIMITS.plus.limit} a month and ${AI_READ_LIMITS.plus.perDay} a day`;

export type Cell = true | false | string;

export interface ComparisonRow {
    feature: string;
    /** A short note under the feature's name. */
    note?: string;
    free: Cell;
    trial: Cell;
    plus: Cell;
}

const allOfThem = `All of them (up to ${HISTORY_LIMITS.itemsPerKind} of each)`;

/** The "what's included" table: Free, the trial and Plus. */
export const COMPARISON: readonly ComparisonRow[] = [
    { feature: 'Food pages and contaminant meters', free: true, trial: true, plus: true },
    { feature: 'The one-day meal planner', free: true, trial: true, plus: true },
    { feature: 'Pasted recipes', note: 'Read by our built-in reader', free: true, trial: true, plus: true },
    { feature: 'Saved plans and recipes', note: 'On every device', free: `Your newest ${FREE_HISTORY_LIMIT} of each`, trial: allOfThem, plus: allOfThem },
    { feature: 'Week planner and grocery list', free: false, trial: true, plus: true },
    { feature: 'Contaminant check across a whole plan', free: false, trial: true, plus: true },
    { feature: 'AI recipe reading', note: 'Recipe photos, and pasted recipes our reader isn\'t sure of', free: false, trial: false, plus: AI_ALLOWANCE },
    { feature: 'Export all your data', free: true, trial: true, plus: true },
];

export const COLUMNS = [
    { key: 'free', label: 'Free' },
    { key: 'trial', label: `${TRIAL_DAYS}-day trial` },
    { key: 'plus', label: 'Plus' },
] as const;

export interface Faq {
    q: string;
    a: string;
}

/** The short FAQ. Plain words, numbers from the constants. */
export const FAQ: readonly Faq[] = [
    {
        q: 'What counts as an AI read?',
        a: 'Reading a recipe photo, or reading a pasted recipe that our free built-in reader isn\'t sure of. A pasted recipe the built-in reader handles is free and never counts. '
            + 'If our AI is busy or something goes wrong on our side, the read is given back.',
    },
    {
        q: 'Do photos that get turned away use a read?',
        a: 'No. Every photo is checked before the AI sees it, and a photo the check turns away gives its read back. '
            + `We check up to ${PHOTO_CHECKS_PER_DAY} photos a day for each account, turned-away ones included. `
            + 'A photo the AI did read but found no recipe in still counts, because that read was made.',
    },
    {
        q: 'What happens when I reach a limit?',
        a: `Plus includes up to ${AI_READ_LIMITS.plus.limit} AI reads a month and ${AI_READ_LIMITS.plus.perDay} a day, and at most ${AI_BURST_LIMIT.limit} in a minute. `
            + 'At a limit, photos wait until it resets, and pasted recipes are still read by the built-in reader, with a note to check the ingredients. '
            + 'Nothing else in Plus stops, and you\'re never charged extra.',
    },
    {
        q: 'When do the limits reset?',
        a: 'The monthly count starts again at midnight UTC on the 1st of each month, and the daily count at midnight UTC every day. '
            + 'Your account page shows how many you have left and when they come back.',
    },
    {
        q: 'Does the yearly plan get more AI reads?',
        a: `No. Yearly is the same Plus for less: it has the same ${AI_READ_LIMITS.plus.limit} AI reads a month and ${AI_READ_LIMITS.plus.perDay} a day, counted each calendar month.`,
    },
    {
        q: 'How does the free trial work?',
        a: `Every new account gets ${TRIAL_DAYS} days of Plus with no card: the week planner, the whole-plan contaminant check and all your saved plans. `
            + 'AI recipe reading isn\'t in the trial, because every AI read costs us money. When the trial ends you move to the free plan, and nothing is charged unless you subscribe.',
    },
    {
        q: 'Can I cancel any time?',
        a: 'Yes. Open your account and choose Manage subscription. You keep Plus until the end of the period you paid for, and nothing you saved is deleted: '
            + `the free plan shows your newest ${FREE_HISTORY_LIMIT} plans and recipes, and the rest come back if you subscribe again. Payments and receipts are handled by Stripe.`,
    },
];
