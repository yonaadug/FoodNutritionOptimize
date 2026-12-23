import { NOTICE_TIMEOUT_MS, noticeSiteHost, utcTime, type NoticeMessage, type OwnerNotifier } from '@/lib/auth/owner-notice';
import { DAILY_TTL_SECONDS, USAGE_TTL_SECONDS, type EntitlementStore } from '@/lib/user-store/entitlements';
import { AI_READ_LIMITS, AI_READ_RECOMMENDED, dayKey, monthKey, type Interval } from './entitlements';
import type { AiReadUsage } from './quota';

/**
 * The owner hears when a Plus account uses AI heavily (owner decision 2026-12-23): past
 * AI_READ_RECOMMENDED, more than 50 AI reads in a UTC month or more than 10 in a UTC day.
 * One email per account per month for the monthly level and one per day for the daily one,
 * through the owner-notice topic (lib/auth/owner-notice.ts). Nothing is blocked: the caps in
 * lib/billing/quota.ts do that.
 *
 * Who sends is decided by a marker item (USAGE#notice#heavy-month#yyyy-mm,
 * USAGE#notice#heavy-day#yyyy-mm-dd) written with "if not exists", so two reads that cross
 * the level together send one email. The marker is written before sending; a send that fails
 * isn't retried (the next level, or the next period, still notices).
 *
 * The email has the account's address, so it never goes to the logs; a failure logs only the
 * error's name. It waits at most NOTICE_TIMEOUT_MS and never throws.
 */

export type HeavyLevel = 'month' | 'day';

export interface HeavyUseAccount {
    userId: string;
    email: string;
    interval: Interval | null;
}

/** Which recommended levels this count has just gone past. */
export function levelsPassed(usage: Pick<AiReadUsage, 'used'> & { today: Pick<AiReadUsage['today'], 'used'> }): HeavyLevel[] {
    const out: HeavyLevel[] = [];
    if (usage.used > AI_READ_RECOMMENDED.month) out.push('month');
    if (usage.today.used > AI_READ_RECOMMENDED.day) out.push('day');
    return out;
}

const markerFor = (level: HeavyLevel, now: Date) => (level === 'month' ? `notice#heavy-month#${monthKey(now)}` : `notice#heavy-day#${dayKey(now)}`);

export function heavyUseMessage(
    account: Pick<HeavyUseAccount, 'email' | 'interval'>,
    usage: Pick<AiReadUsage, 'used' | 'limit'> & { today: Pick<AiReadUsage['today'], 'used' | 'limit'> },
    levels: HeavyLevel[],
    now: Date,
    siteHost: string,
): NoticeMessage {
    const passed = levels.map(l => (l === 'month'
        ? `more than ${AI_READ_RECOMMENDED.month} AI recipe reads this month`
        : `more than ${AI_READ_RECOMMENDED.day} AI recipe reads today`));
    const plan = account.interval === 'year' ? 'Plus, yearly' : account.interval === 'month' ? 'Plus, monthly' : 'Plus';
    return {
        subject: 'Heavy AI use on NutritionDictionary',
        body: [
            `A Plus account on ${siteHost} has used ${passed.join(' and ')} (UTC).`,
            '',
            `Email: ${account.email}`,
            `Plan: ${plan}`,
            `This month (UTC): ${usage.used} of ${usage.limit} AI reads`,
            `Today (UTC): ${usage.today.used} of ${usage.today.limit} AI reads`,
            `Time: ${utcTime(now)}`,
            '',
            `Nothing was blocked: the caps stop an account at ${AI_READ_LIMITS.plus.limit} a month and ${AI_READ_LIMITS.plus.perDay} a day. `
                + 'You get this at most once a month per account for the monthly level, and once a day for the daily one.',
        ].join('\n'),
    };
}

/**
 * After a read was reserved: claim the markers for any level it went past and, if this call
 * claimed one, email the owner once. Resolves when done or after NOTICE_TIMEOUT_MS; never rejects.
 */
export async function noticeHeavyUse(
    ents: EntitlementStore,
    notify: OwnerNotifier | null | undefined,
    account: HeavyUseAccount,
    usage: AiReadUsage,
    now: Date = new Date(),
    env: NodeJS.ProcessEnv = process.env,
): Promise<boolean> {
    if (!notify) return false;
    const levels = levelsPassed(usage);
    if (levels.length === 0) return false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const work = (async () => {
        const claimed: HeavyLevel[] = [];
        for (const level of levels) {
            const ttl = level === 'month' ? USAGE_TTL_SECONDS : DAILY_TTL_SECONDS;
            if (await ents.claimMarker(account.userId, markerFor(level, now), ttl, now)) claimed.push(level);
        }
        if (claimed.length === 0) return false;
        await notify(heavyUseMessage(account, usage, claimed, now, noticeSiteHost(env)));
        return true;
    })();
    const limit = new Promise<false>(resolve => { timer = setTimeout(() => resolve(false), NOTICE_TIMEOUT_MS); });
    try {
        return await Promise.race([work, limit]);
    } catch (error) {
        console.warn(`[billing] heavy-use notice failed (${(error as Error)?.name ?? 'Error'})`);
        return false;
    } finally {
        clearTimeout(timer);
        // A late failure after the time limit is dropped too.
        work.catch(() => { /* already reported or past the limit */ });
    }
}
