import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { contentSecurityPolicy, securityHeaders } = require(path.join(process.cwd(), 'lib', 'security', 'headers.cjs')) as {
    contentSecurityPolicy: (o?: { dev?: boolean }) => string;
    securityHeaders: (o?: { dev?: boolean }) => { key: string; value: string }[];
};

function directives(csp: string): Map<string, string[]> {
    return new Map(csp.split(';').map(d => d.trim()).filter(Boolean).map(d => {
        const [name, ...values] = d.split(/\s+/);
        return [name, values];
    }));
}

describe('security headers', () => {
    it('cover framing, transport, sniffing, referrers and powerful features', () => {
        const h = Object.fromEntries(securityHeaders().map(({ key, value }) => [key.toLowerCase(), value]));
        assert.equal(h['x-frame-options'], 'DENY');
        assert.match(h['strict-transport-security'], /^max-age=\d{8,}; includeSubDomains$/);
        assert.equal(h['x-content-type-options'], 'nosniff');
        assert.equal(h['referrer-policy'], 'strict-origin-when-cross-origin');
        assert.match(h['permissions-policy'], /(^|, )microphone=\(\)/);
        assert.match(h['permissions-policy'], /(^|, )geolocation=\(\)/);
        // The site's own pages may use the camera (recipe photos); nothing else can.
        assert.match(h['permissions-policy'], /(^|, )camera=\(self\)/);
        assert.equal(h['cross-origin-opener-policy'], 'same-origin');
        assert.ok(h['content-security-policy']);
    });

    it('the production CSP allows only this site, and nothing may frame it', () => {
        const d = directives(contentSecurityPolicy());
        assert.deepEqual(d.get('default-src'), ["'self'"]);
        assert.deepEqual(d.get('frame-ancestors'), ["'none'"]);
        assert.deepEqual(d.get('object-src'), ["'none'"]);
        assert.deepEqual(d.get('base-uri'), ["'self'"]);
        assert.deepEqual(d.get('form-action'), ["'self'"]);
        assert.deepEqual(d.get('connect-src'), ["'self'"]);
        assert.deepEqual(d.get('frame-src'), ["'none'"]);
        for (const [name, values] of d) {
            assert.ok(!values.includes("'unsafe-eval'"), `${name} must not allow eval in production`);
            assert.ok(!values.some(v => v === '*' || /^https?:$/.test(v) || /^https?:\/\//.test(v)), `${name} allows another origin: ${values.join(' ')}`);
        }
    });

    it('development adds only what next dev needs', () => {
        const dev = directives(contentSecurityPolicy({ dev: true }));
        assert.ok(dev.get('script-src')!.includes("'unsafe-eval'"));
        assert.ok(dev.get('connect-src')!.includes('ws:'));
        assert.deepEqual(dev.get('frame-ancestors'), ["'none'"]);
    });

    it('next.config.js sends them on every path', async () => {
        const config = require(path.join(process.cwd(), 'next.config.js')) as (phase: string) => { headers: () => Promise<{ source: string; headers: { key: string }[] }[]>; poweredByHeader?: boolean };
        const prod = config('phase-production-build');
        assert.equal(prod.poweredByHeader, false);
        const rules = await prod.headers();
        const all = rules.find(r => r.source === '/:path*');
        assert.ok(all, 'a rule for every path');
        assert.deepEqual(all!.headers.map(h => h.key).sort(), securityHeaders().map(h => h.key).sort());
        const devRules = await config('phase-development-server').headers();
        const devCsp = devRules[0].headers.find(h => h.key === 'Content-Security-Policy') as { value: string } | undefined;
        assert.match(String(devCsp?.value), /'unsafe-eval'/);
    });
});
