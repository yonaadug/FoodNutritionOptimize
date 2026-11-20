/**
 * A fixed-window rate limiter kept in this process's memory, for the anonymous routes
 * (search, the day planner, the recipe calculator). Those routes deliberately never touch
 * the user store: a DynamoDB write per anonymous request would cost money on every page
 * view and would let an account-store outage break the public site.
 *
 * So the limit is per server instance, not global. That is still useful: Lambda sends a
 * client's sequential requests to the same warm instance, reserved concurrency caps how
 * many instances exist, and the CloudFront web ACL's per-IP rule sits in front of it all.
 * Account routes keep the store-backed limiter in lib/auth/rate-limit.ts, which is global.
 */

export interface MemoryRule {
    limit: number;
    windowSeconds: number;
}

interface Counter {
    window: number;
    count: number;
}

/** Past this many tracked clients, stale counters are dropped; past twice this, all of them. */
const SOFT_CAP = 5_000;

export class MemoryRateLimiter {
    private counters = new Map<string, Counter>();
    private now: () => number;
    private lastPrune = -1;

    constructor(options: { now?: () => number } = {}) {
        this.now = options.now ?? (() => Date.now());
    }

    /** Count one request for `key` and say whether it is within `rule`. */
    hit(key: string, rule: MemoryRule): { allowed: boolean; retryAfter: number } {
        const seconds = Math.floor(this.now() / 1000);
        const window = Math.floor(seconds / rule.windowSeconds);
        const id = `${rule.windowSeconds}|${key}`;
        let counter = this.counters.get(id);
        if (!counter || counter.window !== window) {
            if (!counter) this.prune(seconds);
            counter = { window, count: 0 };
            this.counters.set(id, counter);
        }
        counter.count++;
        return { allowed: counter.count <= rule.limit, retryAfter: (window + 1) * rule.windowSeconds - seconds };
    }

    /** How many clients are being tracked (for tests). */
    get size(): number {
        return this.counters.size;
    }

    /** Drop counters from past windows, at most once a second, so a flood can't make every request scan. */
    private prune(seconds: number) {
        if (this.counters.size < SOFT_CAP) return;
        // A flood of distinct addresses inside one window: forget everyone rather than grow without bound.
        if (this.counters.size >= SOFT_CAP * 2) {
            this.counters.clear();
            return;
        }
        if (seconds === this.lastPrune) return;
        this.lastPrune = seconds;
        for (const [id, c] of this.counters) {
            const windowSeconds = Number(id.slice(0, id.indexOf('|')));
            if (c.window !== Math.floor(seconds / windowSeconds)) this.counters.delete(id);
        }
    }
}
