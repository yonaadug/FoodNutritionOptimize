import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryRateLimiter } from './memory-rate-limit';
import { __resetPublicLimits, isCrossSiteRequest, publicRoute } from './public-route';

const SITE = 'http://localhost:3801';

function req(init: { method?: string; headers?: Record<string, string>; path?: string } = {}) {
    return new Request(`${SITE}${init.path ?? '/api/optimize'}`, { method: init.method ?? 'POST', headers: init.headers });
}

describe('MemoryRateLimiter', () => {
    it('counts per key in fixed windows and says when to retry', () => {
        let now = 60_000 * 100; // the start of a window
        const limiter = new MemoryRateLimiter({ now: () => now });
        const rule = { limit: 3, windowSeconds: 60 };
        assert.deepEqual([1, 2, 3, 4].map(() => limiter.hit('a', rule).allowed), [true, true, true, false]);
        assert.equal(limiter.hit('b', rule).allowed, true, 'another client has its own budget');
        now += 15_000;
        assert.equal(limiter.hit('a', rule).retryAfter, 45);
        now += 45_000;
        assert.equal(limiter.hit('a', rule).allowed, true, 'a new window starts from zero');
    });

    it("doesn't grow without bound under a flood of addresses", () => {
        let now = 0;
        const limiter = new MemoryRateLimiter({ now: () => now });
        const rule = { limit: 1, windowSeconds: 60 };
        for (let i = 0; i < 6_000; i++) limiter.hit(`ip-${i}`, rule);
        now += 60_000;
        for (let i = 0; i < 20_000; i++) limiter.hit(`new-${i}`, rule);
        assert.ok(limiter.size <= 10_000, String(limiter.size));
    });
});

describe('isCrossSiteRequest', () => {
    it('trusts the browser: same-origin passes, another site does not', () => {
        assert.equal(isCrossSiteRequest(req({ headers: { 'sec-fetch-site': 'same-origin' } })), false);
        assert.equal(isCrossSiteRequest(req({ headers: { 'sec-fetch-site': 'cross-site' } })), true);
        assert.equal(isCrossSiteRequest(req({ headers: { 'sec-fetch-site': 'same-site' } })), true, 'a sibling subdomain is not this site');
        // Sec-Fetch-Site wins over a matching Origin: the browser knows where the page is.
        assert.equal(isCrossSiteRequest(req({ headers: { 'sec-fetch-site': 'cross-site', origin: SITE } })), true);
    });

    it('falls back to Origin, accepting this site under its configured or own origin', () => {
        assert.equal(isCrossSiteRequest(req({ headers: { origin: SITE } })), false);
        assert.equal(isCrossSiteRequest(req({ headers: { origin: 'http://127.0.0.1:3801' } })), false, 'this machine under another name');
        assert.equal(isCrossSiteRequest(req({ headers: { origin: 'http://127.0.0.1:9999' } })), true, 'another local server is another site');
        assert.equal(isCrossSiteRequest(req({ headers: { origin: 'https://nutritiondictionary.com' } }), ['https://nutritiondictionary.com']), false);
        assert.equal(isCrossSiteRequest(req({ headers: { origin: 'https://evil.example' } })), true);
        assert.equal(isCrossSiteRequest(req({ headers: { origin: 'null' } })), true, 'sandboxed frames and data: pages send null');
    });

    it('lets a request without browser markers through (curl, the smoke test)', () => {
        assert.equal(isCrossSiteRequest(req()), false);
    });
});

describe('publicRoute', () => {
    beforeEach(() => __resetPublicLimits());
    const ok = async () => Response.json({ ok: true });

    it('refuses a cross-site POST before the handler runs', async () => {
        let ran = false;
        const route = publicRoute({ scope: 't1', rule: { limit: 10, windowSeconds: 60 }, sameSite: true }, async () => {
            ran = true;
            return ok();
        });
        const res = await route(req({ headers: { origin: 'https://evil.example', 'x-forwarded-for': '203.0.113.1' } }));
        assert.equal(res.status, 403);
        assert.equal((await res.json()).code, 'forbidden');
        assert.equal(ran, false);
        assert.equal((await route(req({ headers: { 'sec-fetch-site': 'same-origin', 'x-forwarded-for': '203.0.113.1' } }))).status, 200);
    });

    it('rate-limits per address with a JSON 429 and Retry-After, per route', async () => {
        const rule = { limit: 2, windowSeconds: 60 };
        const a = publicRoute({ scope: 'ta', rule }, ok);
        const b = publicRoute({ scope: 'tb', rule }, ok);
        const from = (ip: string) => req({ headers: { 'x-forwarded-for': ip } });
        const statuses = [];
        for (let i = 0; i < 3; i++) statuses.push((await a(from('203.0.113.7'))).status);
        assert.deepEqual(statuses, [200, 200, 429]);
        const refused = await a(from('203.0.113.7'));
        assert.equal((await refused.json()).code, 'rate_limited');
        assert.ok(Number(refused.headers.get('retry-after')) >= 1);
        assert.equal(refused.headers.get('cache-control'), 'no-store');
        assert.equal((await a(from('203.0.113.8'))).status, 200, 'another address is not affected');
        assert.equal((await b(from('203.0.113.7'))).status, 200, 'another route has its own budget');
    });

    it('counts an IPv6 /64 as one client, so hopping addresses does not reset the limit', async () => {
        const route = publicRoute({ scope: 't6', rule: { limit: 2, windowSeconds: 60 } }, ok);
        const statuses = [];
        for (const ip of ['2001:db8:1:2::1', '2001:db8:1:2::2', '2001:db8:1:2:ffff::9']) {
            statuses.push((await route(req({ headers: { 'x-forwarded-for': ip } }))).status);
        }
        assert.deepEqual(statuses, [200, 200, 429]);
    });
});
