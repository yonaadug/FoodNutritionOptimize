// A stateful Stripe stand-in for testing billing end to end on a local server, with no
// request ever reaching Stripe (docs/STRIPE_PLAN.md §7, "Against stripe-mock").
//
// Every /v1 request is first forwarded to Stripe's official mock, stripe/stripe-mock
// (docker run --rm -p 12111:12111 stripe/stripe-mock), which checks it against Stripe's
// OpenAPI spec: an unknown or malformed parameter comes back as Stripe's own 400. stripe-mock
// is stateless (every subscription it returns is the same fixture), so for the few objects
// the app reads back this server keeps state that the test sets through /__mock/*:
//
//   PUT  /__mock/subscriptions/<id>   JSON subscription  what GET /v1/subscriptions/<id> returns
//   PUT  /__mock/prices               JSON [{ id, lookup_key, active }]
//   POST /__mock/fail                 JSON { method, path, status, times }  make Stripe calls fail
//   GET  /__mock/calls                every /v1 call the app made, form-decoded
//
// Point the app at it with STRIPE_TEST_API_BASE=http://localhost:<port> (test keys only;
// lib/billing/stripe-config.ts refuses it anywhere else).
import http from 'node:http';

const STRIPE_MOCK = process.env.STRIPE_MOCK_URL || 'http://localhost:12111';

/** a[b][c]=1&a[d][0]=x as nested objects; good enough for what the app sends. */
export function decodeForm(body) {
    const out = {};
    for (const [rawKey, value] of new URLSearchParams(body)) {
        const parts = rawKey.split(/[[\]]+/).filter(Boolean);
        let node = out;
        parts.forEach((part, i) => {
            if (i === parts.length - 1) node[part] = value;
            else node = node[part] ??= {};
        });
    }
    return out;
}

const readBody = req => new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
});

const send = (res, status, body) => {
    res.writeHead(status, { 'content-type': 'application/json', 'request-id': `req_mock_${Date.now()}` });
    res.end(JSON.stringify(body));
};
const stripeError = (res, status, code, message) => send(res, status, { error: { type: 'invalid_request_error', code, message } });

export function startStatefulStripeMock(port = 0) {
    const state = { subscriptions: new Map(), prices: [], customers: new Map(), calls: [], failures: [], seq: 0 };
    const id = prefix => `${prefix}_e2e${Date.now().toString(36)}${(++state.seq).toString(36)}`;

    const server = http.createServer(async (req, res) => {
        const url = new URL(req.url, 'http://mock');
        const body = await readBody(req);
        try {
            if (url.pathname.startsWith('/__mock/')) return control(req, res, url, body);
            if (!url.pathname.startsWith('/v1/')) return stripeError(res, 404, 'resource_missing', 'Unrecognized request URL');
            const call = { method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), params: decodeForm(body), auth: (req.headers.authorization ?? '').slice(0, 15) };
            state.calls.push(call);

            const failure = state.failures.find(f => f.times > 0 && f.method === req.method && url.pathname.startsWith(f.path));
            if (failure) {
                failure.times--;
                return stripeError(res, failure.status, failure.code ?? 'api_error', 'Injected failure (stateful mock)');
            }

            // Stripe's spec check, by the official mock.
            const checked = await fetch(`${STRIPE_MOCK}${url.pathname}${url.search}`, {
                method: req.method,
                headers: { authorization: req.headers.authorization ?? '', 'content-type': req.headers['content-type'] ?? 'application/x-www-form-urlencoded' },
                body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
            });
            const fixture = await checked.json();
            if (!checked.ok) {
                call.rejectedBy = 'stripe-mock';
                call.error = fixture.error?.message;
                return send(res, checked.status, fixture);
            }
            return answer(req, res, url, call, fixture);
        } catch (err) {
            return stripeError(res, 500, 'api_error', String(err?.message ?? err));
        }
    });

    function answer(req, res, url, call, fixture) {
        const p = call.params;
        const sub = url.pathname.match(/^\/v1\/subscriptions\/([^/]+)$/);
        if (req.method === 'POST' && url.pathname === '/v1/customers') {
            const key = req.headers['idempotency-key'] ?? id('idem');
            if (!state.customers.has(key)) state.customers.set(key, { ...fixture, id: id('cus'), email: p.email, metadata: p.metadata ?? {}, livemode: false });
            return send(res, 200, state.customers.get(key));
        }
        if (req.method === 'POST' && url.pathname === '/v1/checkout/sessions') {
            const sid = id('cs_test');
            return send(res, 200, { ...fixture, id: sid, url: `https://checkout.stripe.com/c/pay/${sid}`, customer: p.customer, client_reference_id: p.client_reference_id, metadata: p.metadata ?? {}, livemode: false });
        }
        if (req.method === 'POST' && url.pathname === '/v1/billing_portal/sessions') {
            const sid = id('bps');
            return send(res, 200, { ...fixture, id: sid, url: `https://billing.stripe.com/p/session/${sid}`, customer: p.customer, return_url: p.return_url });
        }
        if (req.method === 'GET' && url.pathname === '/v1/prices') {
            const keys = url.searchParams.getAll('lookup_keys[]').concat(url.searchParams.getAll('lookup_keys[0]'), url.searchParams.getAll('lookup_keys[1]'));
            return send(res, 200, { object: 'list', url: '/v1/prices', has_more: false, data: state.prices.filter(x => keys.includes(x.lookup_key) && x.active) });
        }
        if (req.method === 'GET' && url.pathname === '/v1/subscriptions') {
            const customer = url.searchParams.get('customer');
            return send(res, 200, { object: 'list', url: '/v1/subscriptions', has_more: false, data: [...state.subscriptions.values()].filter(s => s.customer === customer) });
        }
        if (sub && req.method === 'GET') {
            const found = state.subscriptions.get(sub[1]);
            return found ? send(res, 200, found) : stripeError(res, 404, 'resource_missing', `No such subscription: '${sub[1]}'`);
        }
        if (sub && req.method === 'DELETE') {
            const found = state.subscriptions.get(sub[1]);
            if (!found) return stripeError(res, 404, 'resource_missing', `No such subscription: '${sub[1]}'`);
            found.status = 'canceled';
            found.canceled_at = Math.floor(Date.now() / 1000);
            return send(res, 200, found);
        }
        return send(res, 200, fixture);
    }

    function control(req, res, url, body) {
        const sub = url.pathname.match(/^\/__mock\/subscriptions\/([^/]+)$/);
        if (sub && req.method === 'PUT') {
            state.subscriptions.set(sub[1], { object: 'subscription', livemode: false, ...JSON.parse(body), id: sub[1] });
            return send(res, 200, state.subscriptions.get(sub[1]));
        }
        if (sub && req.method === 'GET') return send(res, 200, state.subscriptions.get(sub[1]) ?? null);
        if (url.pathname === '/__mock/prices' && req.method === 'PUT') {
            state.prices = JSON.parse(body);
            return send(res, 200, state.prices);
        }
        if (url.pathname === '/__mock/fail' && req.method === 'POST') {
            state.failures.push({ times: 1, status: 500, ...JSON.parse(body) });
            return send(res, 200, { ok: true });
        }
        if (url.pathname === '/__mock/calls') return send(res, 200, state.calls);
        return send(res, 404, { error: 'unknown control path' });
    }

    return new Promise(resolve => server.listen(port, '127.0.0.1', () => resolve({ server, state, port: server.address().port })));
}
