import type { EntitlementRecord } from '@/lib/billing/entitlements';
import type { ItemKey, SingleTable, TableItem } from './table';

/**
 * Plan storage on the single table (docs/ACCOUNTS.md, "Storage"):
 *
 *   USER#<id>          ENT                     the entitlement record (lib/billing/entitlements.ts)
 *   USER#<id>          USAGE#photo#<counter>   AI reads (photos and unsure pasted text): plus#yyyy-mm (the month)
 *                                             and plus#yyyy-mm-dd (the day). Older free#yyyy-mm and trial
 *                                             counters are left to expire; TTL 400 days (days: 40)
 *   USER#<id>          USAGE#photo-check#<day> photo checks (Rekognition calls), yyyy-mm-dd; TTL 40 days
 *   USER#<id>          USAGE#notice#<what>     a marker that the owner was told about heavy use
 *                                             (heavy-month#yyyy-mm, heavy-day#yyyy-mm-dd); TTL 400 / 40 days
 *   STRIPECUS#<cus>    STRIPECUS               pointer from a Stripe customer to the user (webhooks)
 *   STRIPEEVT#<evt>    STRIPEEVT               a processed webhook event (idempotency); TTL 30 days
 *
 * Everything under USER#<id> goes with the account (UserStore.deleteAccountData), and
 * the ENT item lists the customer pointer in `_ptrs`, so that goes too. A pointer item
 * rather than the GSI1 lookup the AWS design sketched: an index is eventually
 * consistent, and a webhook that arrives a moment after Checkout must find its user.
 */

export const ENT_SK = 'ENT';
export const USAGE_PREFIX = 'USAGE#';
const PHOTO_USAGE = `${USAGE_PREFIX}photo#`;
export const USAGE_TTL_SECONDS = 400 * 86_400;
/** Daily counters and markers only need to outlive their day; 40 days keeps a month of them for support. */
export const DAILY_TTL_SECONDS = 40 * 86_400;
const EVENT_TTL_SECONDS = 30 * 86_400;

const entKey = (userId: string): ItemKey => ({ PK: `USER#${userId}`, SK: ENT_SK });
const customerKey = (customerId: string): ItemKey => ({ PK: `STRIPECUS#${customerId}`, SK: 'STRIPECUS' });
const eventKey = (eventId: string): ItemKey => ({ PK: `STRIPEEVT#${eventId}`, SK: 'STRIPEEVT' });
const usageKey = (userId: string, counter: string): ItemKey => ({ PK: `USER#${userId}`, SK: `${PHOTO_USAGE}${counter}` });
/** Any other per-account counter or marker under USAGE# (exported with the account, deleted with it). */
const counterKey = (userId: string, name: string): ItemKey => ({ PK: `USER#${userId}`, SK: `${USAGE_PREFIX}${name}` });

const RECORD_FIELDS = [
    'trialStartedAt', 'stripeCustomerId', 'stripeLivemode', 'subscriptionId', 'subscriptionStatus', 'priceId', 'interval',
    'currentPeriodEnd', 'cancelAtPeriodEnd', 'cancelAt', 'pastDueSince', 'paymentFailedAt', 'updatedAt',
] as const satisfies readonly (keyof EntitlementRecord)[];

/** The record's own fields, without table keys or internal attributes. */
export function toEntitlementRecord(item: TableItem): EntitlementRecord {
    const out: Record<string, unknown> = {};
    for (const field of RECORD_FIELDS) if (item[field] !== undefined) out[field] = item[field];
    return out as unknown as EntitlementRecord;
}

/** Usage items as exported: `{ counter: 'photo#free#2026-11', count }`. */
export function toUsageEntry(item: TableItem): { counter: string; count: number } {
    return { counter: item.SK.slice(USAGE_PREFIX.length), count: typeof item.count === 'number' ? item.count : 0 };
}

export class EntitlementStore {
    readonly table: SingleTable;

    constructor(table: SingleTable) {
        this.table = table;
    }

    async get(userId: string): Promise<EntitlementRecord | null> {
        const item = await this.table.get(entKey(userId));
        return item ? toEntitlementRecord(item) : null;
    }

    /**
     * The record, created on first sight with the trial starting now. For a new account
     * that's its creation; an account from before plans existed gets its trial from its
     * first visit after this shipped. Concurrent first visits agree: only one put wins.
     */
    async ensure(userId: string, now: Date = new Date()): Promise<EntitlementRecord> {
        for (let attempt = 0; attempt < 3; attempt++) {
            const existing = await this.get(userId);
            if (existing) return existing;
            const record: EntitlementRecord = { trialStartedAt: now.toISOString(), updatedAt: now.toISOString() };
            if (await this.table.put({ ...entKey(userId), ...record }, { ifNotExists: true })) return record;
        }
        throw new Error('EntitlementStore.ensure: too much contention');
    }

    /** Compare-and-set. `mutate` may run more than once, so it must be pure. Null when there is no record. */
    async update(userId: string, mutate: (record: EntitlementRecord) => EntitlementRecord): Promise<EntitlementRecord | null> {
        for (let attempt = 0; attempt < 6; attempt++) {
            const item = await this.table.get(entKey(userId));
            if (!item) return null;
            const next = { ...mutate(toEntitlementRecord(item)), updatedAt: new Date().toISOString() };
            const written: TableItem = { ...entKey(userId), ...next };
            if (Array.isArray(item._ptrs)) written._ptrs = item._ptrs;
            if (await this.table.put(written, { ifVersion: item._v ?? 0 })) return next;
        }
        throw new Error('EntitlementStore.update: too much contention');
    }

    /** Point the customer at the user, then record it on the user. The pointer goes when the account does. */
    async linkCustomer(userId: string, customerId: string, livemode: boolean): Promise<EntitlementRecord | null> {
        await this.table.put({ ...customerKey(customerId), userId });
        for (let attempt = 0; attempt < 6; attempt++) {
            const item = await this.table.get(entKey(userId));
            if (!item) return null;
            const target = customerKey(customerId);
            const old = Array.isArray(item._ptrs) ? (item._ptrs as ItemKey[]) : [];
            // A customer from the other Stripe mode is replaced, and its pointer removed.
            const stale = old.filter(p => p.PK.startsWith('STRIPECUS#') && p.PK !== target.PK);
            const pointers = [...old.filter(p => !stale.includes(p) && p.PK !== target.PK), target];
            const record = { ...toEntitlementRecord(item), stripeCustomerId: customerId, stripeLivemode: livemode, updatedAt: new Date().toISOString() };
            if (await this.table.put({ ...entKey(userId), ...record, _ptrs: pointers }, { ifVersion: item._v ?? 0 })) {
                if (stale.length) await this.table.deleteMany(stale);
                return record;
            }
        }
        throw new Error('EntitlementStore.linkCustomer: too much contention');
    }

    async userIdForCustomer(customerId: string): Promise<string | null> {
        const item = await this.table.get(customerKey(customerId));
        return typeof item?.userId === 'string' ? item.userId : null;
    }

    // ---- AI read usage (photos and unsure pasted text) ----

    async usage(userId: string, counter: string): Promise<number> {
        const item = await this.table.get(usageKey(userId, counter));
        return typeof item?.count === 'number' ? item.count : 0;
    }

    /** Atomic add; returns the new count. */
    addUsage(userId: string, counter: string, by: number, ttlSeconds: number = USAGE_TTL_SECONDS): Promise<number> {
        return this.table.increment(usageKey(userId, counter), by, ttlSeconds);
    }

    // ---- other per-account counters and markers (USAGE#<name>) ----

    async count(userId: string, name: string): Promise<number> {
        const item = await this.table.get(counterKey(userId, name));
        return typeof item?.count === 'number' ? item.count : 0;
    }

    /** Atomic add; returns the new count. */
    addCount(userId: string, name: string, by: number, ttlSeconds: number): Promise<number> {
        return this.table.increment(counterKey(userId, name), by, ttlSeconds);
    }

    /**
     * Write a marker once. True for the one caller that wrote it; false when it was already
     * there, so concurrent requests agree on who does the thing it marks.
     */
    async claimMarker(userId: string, name: string, ttlSeconds: number, now: Date = new Date()): Promise<boolean> {
        const key = counterKey(userId, name);
        if (await this.table.get(key)) return false;
        return this.table.put({ ...key, count: 1, at: now.toISOString(), expiresAt: Math.floor(Date.now() / 1000) + ttlSeconds }, { ifNotExists: true });
    }

    // ---- webhook idempotency ----

    async eventProcessed(eventId: string): Promise<boolean> {
        return Boolean(await this.table.get(eventKey(eventId)));
    }

    async markEventProcessed(eventId: string, type: string): Promise<void> {
        await this.table.put({
            ...eventKey(eventId),
            type,
            processedAt: new Date().toISOString(),
            expiresAt: Math.floor(Date.now() / 1000) + EVENT_TTL_SECONDS,
        });
    }
}
