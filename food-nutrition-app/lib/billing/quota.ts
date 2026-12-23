import { DAILY_TTL_SECONDS, type EntitlementStore } from '@/lib/user-store/entitlements';
import { aiReadAllowance, dayKey, nextDayStart, PHOTO_CHECKS_PER_DAY, type Entitlements } from './entitlements';

/**
 * AI reads per account (docs/STRIPE_PLAN.md, "Limits"): cost caps on paid Plus, which is the
 * only plan with any. Two counters, a UTC month (AI_READ_LIMITS.plus.limit) and a UTC day
 * (AI_READ_LIMITS.plus.perDay). A read reserves one unit of each with an atomic increment
 * before the model is called, so concurrent requests can't overshoot. The caller gives both
 * back when the read fails on our side, not when the model turned it down
 * (lib/billing/recipe-reads.ts). Pasted text the built-in reader handles never comes here.
 *
 * Photo checks (Amazon Rekognition) have their own daily counter, PHOTO_CHECKS_PER_DAY,
 * kept even when the check refuses the photo (and the AI read is given back).
 */

export interface AiReadUsage {
    limit: number;
    used: number;
    remaining: number;
    period: 'month';
    resetsAt: string;
    /** The same for today (UTC). */
    today: { limit: number; used: number; remaining: number; resetsAt: string };
}
/** @deprecated The old name, from when only photos were counted. */
export type PhotoUsage = AiReadUsage;

/** Which cap refused a read. */
export type AiCap = 'month' | 'day';

export type Reservation =
    | { ok: true; usage: AiReadUsage; release: () => Promise<void> }
    | { ok: false; cap: AiCap; usage: AiReadUsage };

const clampUsage = (limit: number, used: number) => {
    const clamped = Math.max(0, Math.min(used, limit));
    return { limit, used: clamped, remaining: limit - clamped };
};

function usageOf(a: ReturnType<typeof aiReadAllowance>, month: number, day: number): AiReadUsage {
    return {
        ...clampUsage(a.limit, month),
        period: 'month',
        resetsAt: a.resetsAt,
        today: { ...clampUsage(a.day.limit, day), resetsAt: a.day.resetsAt },
    };
}

export async function aiReadUsage(ents: EntitlementStore, userId: string, entitlements: Pick<Entitlements, 'features'>, now: Date = new Date()): Promise<AiReadUsage> {
    const a = aiReadAllowance(entitlements, now);
    // No allowance, no read: nothing to look up.
    if (a.limit === 0) return usageOf(a, 0, 0);
    const [month, day] = await Promise.all([ents.usage(userId, a.counter), ents.usage(userId, a.day.counter)]);
    return usageOf(a, month, day);
}

export async function reserveAiRead(ents: EntitlementStore, userId: string, entitlements: Pick<Entitlements, 'features'>, now: Date = new Date()): Promise<Reservation> {
    const a = aiReadAllowance(entitlements, now);
    // Without AI on the plan there is nothing to reserve, and the counters are never touched.
    if (a.limit <= 0 || a.day.limit <= 0) return { ok: false, cap: 'month', usage: usageOf(a, 0, 0) };
    const month = await ents.addUsage(userId, a.counter, 1);
    if (month > a.limit) {
        await ents.addUsage(userId, a.counter, -1);
        return { ok: false, cap: 'month', usage: usageOf(a, a.limit, await ents.usage(userId, a.day.counter)) };
    }
    const day = await ents.addUsage(userId, a.day.counter, 1, DAILY_TTL_SECONDS);
    if (day > a.day.limit) {
        await Promise.all([ents.addUsage(userId, a.day.counter, -1, DAILY_TTL_SECONDS), ents.addUsage(userId, a.counter, -1)]);
        return { ok: false, cap: 'day', usage: usageOf(a, month - 1, a.day.limit) };
    }
    let released = false;
    return {
        ok: true,
        usage: usageOf(a, month, day),
        release: async () => {
            if (released) return;
            released = true;
            await Promise.all([ents.addUsage(userId, a.counter, -1), ents.addUsage(userId, a.day.counter, -1, DAILY_TTL_SECONDS)]);
        },
    };
}

// ---- photo checks ----

export interface PhotoCheckUsage {
    limit: number;
    used: number;
    resetsAt: string;
}

export type PhotoCheckReservation =
    | { ok: true; usage: PhotoCheckUsage; release: () => Promise<void> }
    | { ok: false; usage: PhotoCheckUsage };

const photoCheckCounter = (now: Date) => `photo-check#${dayKey(now)}`;

export async function photoCheckUsage(ents: EntitlementStore, userId: string, now: Date = new Date()): Promise<PhotoCheckUsage> {
    const used = await ents.count(userId, photoCheckCounter(now));
    return { limit: PHOTO_CHECKS_PER_DAY, used: Math.min(used, PHOTO_CHECKS_PER_DAY), resetsAt: nextDayStart(now).toISOString() };
}

/**
 * Take one photo check from today's allowance, before the photo goes to Rekognition. Give
 * it back only when the check never ran (the upload couldn't be read); a photo the check
 * refused keeps it.
 */
export async function reservePhotoCheck(ents: EntitlementStore, userId: string, now: Date = new Date()): Promise<PhotoCheckReservation> {
    const name = photoCheckCounter(now);
    const resetsAt = nextDayStart(now).toISOString();
    const used = await ents.addCount(userId, name, 1, DAILY_TTL_SECONDS);
    if (used > PHOTO_CHECKS_PER_DAY) {
        await ents.addCount(userId, name, -1, DAILY_TTL_SECONDS);
        return { ok: false, usage: { limit: PHOTO_CHECKS_PER_DAY, used: PHOTO_CHECKS_PER_DAY, resetsAt } };
    }
    let released = false;
    return {
        ok: true,
        usage: { limit: PHOTO_CHECKS_PER_DAY, used, resetsAt },
        release: async () => {
            if (released) return;
            released = true;
            await ents.addCount(userId, name, -1, DAILY_TTL_SECONDS);
        },
    };
}

// ---- messages ----

const dayMonth = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });
const reads = (n: number) => `${n} AI ${n === 1 ? 'read' : 'reads'}`;

/** "in about 5 hours", "in about 40 minutes", "in a minute". */
export function untilText(iso: string, now: Date): string {
    const minutes = Math.max(1, Math.ceil((Date.parse(iso) - now.getTime()) / 60_000));
    if (minutes <= 1) return 'in a minute';
    if (minutes < 60) return `in about ${minutes} minutes`;
    const hours = Math.round(minutes / 60);
    return `in about ${hours} ${hours === 1 ? 'hour' : 'hours'}`;
}

/** The friendly "you've used them" line, for a Plus account at its monthly cap. */
export function aiQuotaMessage(usage: Pick<AiReadUsage, 'limit' | 'resetsAt'>): string {
    return `You've used your ${reads(usage.limit)} this month. You get ${usage.limit} more on ${dayMonth(usage.resetsAt)}.`;
}

/** At today's cap. Days are UTC, so the reset is given as a time from now. */
export function aiDailyQuotaMessage(usage: Pick<AiReadUsage, 'today'>, now: Date): string {
    return `You've used today's ${reads(usage.today.limit)}. You get more at midnight UTC, ${untilText(usage.today.resetsAt, now)}.`;
}

export function aiBurstMessage(limit: number, retryAfterSeconds: number): string {
    const wait = retryAfterSeconds <= 1 ? 'a second' : retryAfterSeconds < 60 ? `${retryAfterSeconds} seconds` : 'a minute';
    return `That's ${reads(limit)} in a minute, the most we allow. Please wait ${wait} and try again.`;
}

export function photoCheckMessage(usage: PhotoCheckUsage, now: Date): string {
    return `You've sent ${usage.limit} photos today, the most we check in one day. You can send more at midnight UTC, ${untilText(usage.resetsAt, now)}. `
        + 'You can still paste the recipe as text.';
}
