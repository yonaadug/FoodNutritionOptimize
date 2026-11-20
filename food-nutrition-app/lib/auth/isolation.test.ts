import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { recordConsent } from '@/lib/consent';
import { postConsent, requireHealthDataConsent, withConsentInExport } from '@/lib/consent-http';
import { FREE_HISTORY_LIMIT } from '@/lib/billing/entitlements';
import { authEndpoint, deleteAccount, deleteHistory, getAccountExport, getHistory, getMe, patchMe, postHistory, type AccountDeps } from './handlers';
import { toErrorResponse } from './http';
import { backends, harnessOn, SITE, signIn, siteRequest, type Harness } from './testing/harness';

/**
 * Two people, one attacker. Everything here goes through the handlers the routes use
 * (with the same consent wrappers as app/api/history and app/api/account/export), on
 * both storage backends. The rule under test: the account comes only from the session,
 * every read and write is scoped to it, and someone else's item looks exactly like an
 * item that doesn't exist.
 */

type Handler = (request: Request, deps: AccountDeps) => Promise<Response>;

const routes = {
    getHistory,
    postHistory: requireHealthDataConsent(postHistory),
    deleteHistory,
    exportAccount: withConsentInExport(getAccountExport),
    deleteAccount,
    patchMe,
    getMe,
    postConsent,
};

async function call(h: AccountDeps, handler: Handler, request: Request): Promise<Response> {
    try {
        return await handler(request, h);
    } catch (err) {
        return toErrorResponse(err, 'test');
    }
}

interface Person {
    email: string;
    cookie: string;
    id: string;
}

for (const backend of backends) {
    describe(`account isolation: ${backend.name}`, () => {
        let h: Harness;
        let n = 0;
        const run = (handler: Handler, path: string, init: Parameters<typeof siteRequest>[1] = {}) => call(h, handler, siteRequest(path, init));

        const newPerson = async (): Promise<Person> => {
            const email = `iso${++n}@example.com`;
            const cookie = await signIn(h, email);
            const me = await (await run(getMe, '/api/me', { cookie })).json();
            await recordConsent(h.table, me.user.id, 'sign-in-form');
            return { email, cookie, id: me.user.id };
        };
        const save = async (p: Person, item: Record<string, unknown>) => {
            const res = await run(routes.postHistory, '/api/history', { method: 'POST', cookie: p.cookie, body: item });
            assert.equal(res.status, 200, JSON.stringify(await res.clone().json()));
            return res;
        };
        const listAll = async (p: Person, query = '') => (await (await run(getHistory, `/api/history${query}`, { cookie: p.cookie })).json()).items as { kind: string; itemId: string; title: string }[];
        const getItem = (p: Person, kind: string, itemId: string, extra: Record<string, string> = {}, headers?: Record<string, string>) =>
            run(getHistory, `/api/history?${new URLSearchParams({ kind, itemId, ...extra })}`, { cookie: p.cookie, headers });
        const deleteItem = (p: Person, kind: string, itemId: string) =>
            run(deleteHistory, `/api/history?${new URLSearchParams({ kind, itemId })}`, { method: 'DELETE', cookie: p.cookie });

        let alice: Person;
        let bob: Person;
        const aliceItems = [
            { kind: 'recipe', itemId: 'r-alice-1', title: 'Alice secret soup', href: '/recipes?open=r-alice-1', data: { note: 'alice-private-note', caloriesPerServing: 320 } },
            { kind: 'plan', itemId: 'p-alice-1', title: 'Alice cutting plan', href: '/plan?open=p-alice-1', data: { reopen: { foods: [171689] } } },
            { kind: 'food', itemId: '171689', title: 'Apples, raw', href: '/food/171689' },
        ];

        before(async () => {
            const { table, close } = await backend.start();
            h = { ...harnessOn(table), close };
            alice = await newPerson();
            bob = await newPerson();
            for (const item of aliceItems) await save(alice, item);
            await save(bob, { kind: 'food', itemId: '1', title: 'Bob food', href: '/food/1' });
        });
        after(() => h.close());

        it("lists only the caller's items, in every view", async () => {
            for (const query of ['', '?kind=recipe', '?kind=plan', '?kind=food', '?limit=100']) {
                const items = await listAll(bob, query);
                assert.ok(items.every(i => !i.title.startsWith('Alice') && !i.itemId.includes('alice') && i.itemId !== '171689'), `${query}: ${JSON.stringify(items)}`);
            }
            assert.deepEqual((await listAll(bob)).map(i => i.itemId), ['1']);
            assert.equal((await listAll(alice)).length, 3);
        });

        it("someone else's item answers exactly like a missing one (404, never 403)", async () => {
            const missing = await getItem(bob, 'recipe', 'no-such-item');
            const missingBody = await missing.json();
            for (const item of aliceItems) {
                const res = await getItem(bob, item.kind, item.itemId);
                assert.equal(res.status, 404, item.itemId);
                assert.deepEqual(await res.json(), missingBody, 'same body as a missing item');
                assert.equal(res.headers.get('cache-control'), 'private, no-store');
            }
        });

        it("a free account's own older plans are Plus-only, but another person's are still just missing", async () => {
            const carol = await newPerson();
            for (let i = 0; i <= FREE_HISTORY_LIMIT; i++) {
                await save(carol, { kind: 'plan', itemId: `p-carol-${i}`, title: `Carol plan ${i}`, href: '/plan' });
                await new Promise(r => setTimeout(r, 3));
            }
            const oldest = 'p-carol-0';
            const own = await getItem(carol, 'plan', oldest);
            assert.ok(own.status === 403 || own.status === 200, `the owner sees it exists (${own.status})`);
            assert.equal((await getItem(bob, 'plan', oldest)).status, 404, 'the plan limit never reveals that it exists');
        });

        it("can't delete or clear someone else's items", async () => {
            for (const item of aliceItems) assert.equal((await deleteItem(bob, item.kind, item.itemId)).status, 404, item.itemId);
            // Bob clears everything he has: only his own goes.
            const temp = { kind: 'food', itemId: 'bob-temp', title: 'Temp', href: '/food/2' };
            await save(bob, temp);
            const cleared = await run(deleteHistory, '/api/history?all=1&kind=food', { method: 'DELETE', cookie: bob.cookie });
            assert.deepEqual(await cleared.json(), { removed: 2 });
            await save(bob, { kind: 'food', itemId: '1', title: 'Bob food', href: '/food/1' });
            const clearAll = await run(deleteHistory, '/api/history?all=1', { method: 'DELETE', cookie: bob.cookie });
            assert.equal((await clearAll.json()).removed, 1);
            assert.equal((await listAll(alice)).length, 3, "Alice's history is untouched");
            await save(bob, { kind: 'food', itemId: '1', title: 'Bob food', href: '/food/1' });
        });

        it("writing the same kind and id makes the caller's own copy, never overwrites the other person's", async () => {
            await save(bob, { kind: 'recipe', itemId: 'r-alice-1', title: 'Bob overwrite', href: '/recipes', data: { note: 'bob' } });
            const alicesCopy = await (await getItem(alice, 'recipe', 'r-alice-1')).json();
            assert.equal(alicesCopy.item.title, 'Alice secret soup');
            assert.deepEqual(alicesCopy.item.data.note, 'alice-private-note');
            const bobsCopy = await (await getItem(bob, 'recipe', 'r-alice-1')).json();
            assert.equal(bobsCopy.item.title, 'Bob overwrite');
            assert.equal((await deleteItem(bob, 'recipe', 'r-alice-1')).status, 200);
            assert.equal((await getItem(alice, 'recipe', 'r-alice-1')).status, 200, "deleting his copy leaves hers");
        });

        it('ignores any other account named in the query, the headers or the body', async () => {
            const smuggled = { userId: alice.id, user: alice.id, uid: alice.id, owner: alice.id, PK: `USER#${alice.id}` };
            const viaQuery = await getItem(bob, 'recipe', 'r-alice-1', { userId: alice.id, user: alice.id });
            assert.equal(viaQuery.status, 404);
            const viaHeaders = await getItem(bob, 'recipe', 'r-alice-1', {}, { 'x-user-id': alice.id, 'x-md-user': alice.id, 'x-forwarded-user': alice.email });
            assert.equal(viaHeaders.status, 404);
            const list = await run(getHistory, `/api/history?userId=${alice.id}`, { cookie: bob.cookie });
            assert.ok((await list.json()).items.every((i: { title: string }) => !i.title.startsWith('Alice')));

            await save(bob, { kind: 'recipe', itemId: 'smuggle', title: 'Smuggled', href: '/recipes', ...smuggled });
            assert.equal((await getItem(alice, 'recipe', 'smuggle')).status, 404, 'the write landed in Bob\'s account, not Alice\'s');
            assert.equal((await getItem(bob, 'recipe', 'smuggle')).status, 200);
            const aliceRaw = await h.table.query({ pk: `USER#${alice.id}`, skPrefix: 'HIST#recipe#' });
            assert.deepEqual(aliceRaw.items.map(i => i.itemId), ['r-alice-1']);

            // A profile update can only touch the caller's profile, whatever the body says.
            const patched = await run(patchMe, '/api/me', { method: 'PATCH', cookie: bob.cookie, body: { displayName: 'Bob', id: alice.id, email: alice.email } });
            const body = await patched.json();
            assert.equal(body.user.id, bob.id);
            assert.equal(body.user.email, bob.email);
            const aliceMe = await (await run(getMe, '/api/me', { cookie: alice.cookie })).json();
            assert.equal(aliceMe.user.displayName, '');
            assert.equal(aliceMe.user.email, alice.email);
        });

        it('refuses crafted ids and kinds that try to reach outside the item key', async () => {
            const badIds = [
                'r-alice-1#', '#r-alice-1', 'HIST#recipe#r-alice-1', `USER#${alice.id}`, '../r-alice-1', 'r-alice-1/..', '/r-alice-1',
                '*', '%', 'r-alice-1 ', ' r-alice-1', 'r-alice-1\u0000', 'r‮alice', 'r-alice-1\n', '', 'x'.repeat(129),
            ];
            for (const itemId of badIds) {
                const got = await getItem(bob, 'recipe', itemId);
                assert.equal(got.status, 400, `GET ${JSON.stringify(itemId)}`);
                const del = await deleteItem(bob, 'recipe', itemId);
                assert.equal(del.status, 400, `DELETE ${JSON.stringify(itemId)}`);
                const post = await run(routes.postHistory, '/api/history', { method: 'POST', cookie: bob.cookie, body: { kind: 'recipe', itemId, title: 'x', href: '/' } });
                assert.equal(post.status, 400, `POST ${JSON.stringify(itemId)}`);
            }
            for (const kind of ['recipe#r-alice-1', 'RECIPE', 'recipe ', 'recipe#', '#', 'HIST', 'x'.repeat(33), '']) {
                assert.equal((await getItem(bob, kind, 'r-alice-1')).status, 400, `kind ${JSON.stringify(kind)}`);
            }
            // A kind that is a prefix of another kind matches nothing of it.
            const prefix = await run(deleteHistory, '/api/history?all=1&kind=rec', { method: 'DELETE', cookie: alice.cookie });
            assert.deepEqual(await prefix.json(), { removed: 0 });
            assert.equal((await getItem(alice, 'recipe', 'r-alice-1')).status, 200);
        });

        it("a page cursor from one account doesn't open another's", async () => {
            const { nextCursor } = await (await run(getHistory, '/api/history?limit=1', { cookie: alice.cookie })).json();
            assert.ok(nextCursor);
            const stolen = await run(getHistory, `/api/history?limit=1&cursor=${encodeURIComponent(nextCursor)}`, { cookie: bob.cookie });
            assert.equal(stolen.status, 400);
            // A hand-made cursor that names Alice's partition is refused too.
            const forged = Buffer.from(JSON.stringify({ p: `USER#${alice.id}#HIST`, k: { PK: `USER#${alice.id}`, SK: 'HIST#plan#p-alice-1' } })).toString('base64url');
            assert.equal((await run(getHistory, `/api/history?cursor=${forged}`, { cookie: bob.cookie })).status, 400);
        });

        it("export holds the caller's data and nobody else's", async () => {
            const res = await run(routes.exportAccount, '/api/account/export', { cookie: bob.cookie });
            assert.equal(res.status, 200);
            assert.equal(res.headers.get('cache-control'), 'private, no-store');
            const text = await res.text();
            const data = JSON.parse(text);
            assert.equal(data.profile.id, bob.id);
            assert.equal(data.profile.email, bob.email);
            assert.ok(data.consent?.current, 'consent records are included');
            for (const secret of [alice.id, alice.email, 'Alice secret soup', 'alice-private-note', 'p-alice-1']) {
                assert.ok(!text.includes(secret), `Bob's export mentions ${secret}`);
            }
            const aliceText = await (await run(routes.exportAccount, '/api/account/export', { cookie: alice.cookie })).text();
            assert.ok(aliceText.includes('alice-private-note'));
            for (const secret of [bob.id, bob.email, 'Bob food', 'Smuggled']) assert.ok(!aliceText.includes(secret), `Alice's export mentions ${secret}`);
        });

        it('a link from another site can\'t read history or start an export download', async () => {
            for (const site of ['cross-site', 'same-site']) {
                const headers = { 'sec-fetch-site': site, 'sec-fetch-mode': 'navigate' };
                assert.equal((await run(routes.exportAccount, '/api/account/export', { cookie: alice.cookie, headers })).status, 403, site);
                assert.equal((await run(getHistory, '/api/history', { cookie: alice.cookie, headers })).status, 403, site);
                assert.equal((await run(getMe, '/api/me', { cookie: alice.cookie, headers })).status, 403, site);
            }
            // The account page's own link and a typed address work.
            for (const site of ['same-origin', 'none']) {
                assert.equal((await run(getHistory, '/api/history', { cookie: alice.cookie, headers: { 'sec-fetch-site': site } })).status, 200, site);
            }
        });

        it('signed out, with a forged cookie, or after signing out, every personal route refuses', async () => {
            const dave = await newPerson();
            const signOut = await authEndpoint(siteRequest('/api/auth/sign-out', { method: 'POST', cookie: dave.cookie, body: {} }), h);
            assert.equal(signOut.status, 200);
            const cookieName = dave.cookie.split('=')[0];
            const cookies: [string, string | undefined][] = [
                ['no cookie', undefined],
                ['forged', `${cookieName}=forged-token.forged-signature`],
                ['another person\'s id as the token', `${cookieName}=${alice.id}`],
                ['signed out', dave.cookie],
            ];
            for (const [label, cookie] of cookies) {
                const checks: [string, Handler, string, string, unknown?][] = [
                    ['list', getHistory, 'GET', '/api/history'],
                    ['get one', getHistory, 'GET', '/api/history?kind=recipe&itemId=r-alice-1'],
                    ['save', routes.postHistory, 'POST', '/api/history', aliceItems[0]],
                    ['delete one', deleteHistory, 'DELETE', '/api/history?kind=recipe&itemId=r-alice-1'],
                    ['clear', deleteHistory, 'DELETE', '/api/history?all=1'],
                    ['export', routes.exportAccount, 'GET', '/api/account/export'],
                    ['delete account', deleteAccount, 'DELETE', '/api/account', { confirmEmail: alice.email }],
                    ['profile', patchMe, 'PATCH', '/api/me', { displayName: 'x' }],
                    ['record consent', postConsent, 'POST', '/api/consent', { usePending: true }],
                ];
                for (const [name, handler, method, path, body] of checks) {
                    const res = await run(handler, path, { method, cookie, body });
                    assert.equal(res.status, 401, `${label}: ${name}`);
                }
                assert.deepEqual(await (await run(getMe, '/api/me', { cookie })).json(), { user: null }, `${label}: /api/me`);
            }
            assert.equal((await listAll(alice)).length >= 3, true, 'nothing of Alice\'s was touched');
        });

        it('deleting an account ends every one of its sessions on the next request, and only its data goes', async () => {
            const erin = await newPerson();
            const otherDevice = await signIn(h, erin.email);
            await save(erin, { kind: 'plan', itemId: 'p-erin', title: 'Erin plan', href: '/plan' });
            const del = await run(deleteAccount, '/api/account', { method: 'DELETE', cookie: erin.cookie, body: { confirmEmail: erin.email } });
            assert.equal(del.status, 200);
            for (const cookie of [erin.cookie, otherDevice]) {
                assert.equal((await run(getHistory, '/api/history', { cookie })).status, 401);
                assert.equal((await run(routes.postHistory, '/api/history', { method: 'POST', cookie, body: { kind: 'plan', itemId: 'p-erin', title: 'Back', href: '/plan' } })).status, 401);
                assert.equal((await run(routes.exportAccount, '/api/account/export', { cookie })).status, 401);
                assert.deepEqual(await (await run(getMe, '/api/me', { cookie })).json(), { user: null });
            }
            assert.deepEqual((await h.table.query({ pk: `USER#${erin.id}` })).items, [], 'nothing was written back after deletion');
            assert.equal((await listAll(alice)).length >= 3, true);
            assert.equal((await getItem(alice, 'plan', 'p-alice-1')).status, 200, "another person's data stays");
        });

        it("one person can't delete another's account, even knowing their email", async () => {
            const res = await run(deleteAccount, '/api/account', { method: 'DELETE', cookie: bob.cookie, body: { confirmEmail: alice.email } });
            assert.equal(res.status, 400);
            assert.equal((await run(getMe, '/api/me', { cookie: alice.cookie })).status, 200);
            assert.ok((await (await run(getMe, '/api/me', { cookie: alice.cookie })).json()).user);
            assert.ok((await (await run(getMe, '/api/me', { cookie: bob.cookie })).json()).user, 'and his own stays too');
        });
    });
}

describe('per-kind counters', () => {
    it('clearing one kind leaves the counter of a kind that starts with the same letters', async () => {
        const { table, close } = await backends[0].start();
        const h = harnessOn(table);
        const cookie = await signIn(h, 'counter@example.com');
        const id = (await (await call(h, getMe, siteRequest('/api/me', { cookie }))).json()).user.id;
        await h.store.upsertHistory(id, { kind: 'plan', itemId: 'a', title: 'A', href: '/' });
        await h.store.upsertHistory(id, { kind: 'plan-x', itemId: 'b', title: 'B', href: '/' });
        await h.store.clearHistory(id, 'plan');
        assert.equal(await h.store.countHistory(id, 'plan'), 0);
        assert.equal(await h.store.countHistory(id, 'plan-x'), 1);
        await close();
    });
});

describe('sign-in endpoint hardening', () => {
    let h: Harness;
    before(async () => {
        const { table, close } = await backends[0].start();
        h = { ...harnessOn(table), close };
    });
    after(() => h.close());
    const auth = (path: string, init: Parameters<typeof siteRequest>[1] = {}) => call(h, authEndpoint, siteRequest(path, init));

    it('refuses callbacks that leave the site, in the body or the query', async () => {
        for (const callbackURL of ['https://evil.example/', '//evil.example', '/\\evil.example', '/%2F%2Fevil.example', 'javascript:alert(1)', '/a\tb', 'evil.example']) {
            for (const field of ['callbackURL', 'errorCallbackURL', 'newUserCallbackURL']) {
                const res = await auth('/api/auth/sign-in/magic-link', { method: 'POST', body: { email: 'x@example.com', callbackURL: '/account', [field]: callbackURL } });
                assert.equal(res.status, 403, `${field}=${callbackURL}`);
            }
            const verify = await auth(`/api/auth/magic-link/verify?${new URLSearchParams({ token: 'x', errorCallbackURL: callbackURL })}`);
            assert.equal(verify.status, 403, `verify errorCallbackURL=${callbackURL}`);
            assert.equal(verify.headers.get('location'), null, 'no redirect at all');
        }
        assert.equal(h.sent.length, 0, 'no link was sent for any of them');
    });

    it('never hands the session token to page scripts (the cookie is httpOnly for a reason)', async () => {
        const cookie = await signIn(h, 'token@example.com');
        const token = decodeURIComponent(cookie.match(/session_token=([^;]+)/)![1]).split('.')[0];
        for (const path of ['/api/auth/get-session', '/api/auth/list-sessions', '/api/auth/session']) {
            const res = await auth(path, { cookie });
            assert.equal(res.status, 404, path);
            assert.ok(!(await res.text()).includes(token), `${path} must not echo the token`);
        }
        const me = await call(h, getMe, siteRequest('/api/me', { cookie }));
        assert.ok(!(await me.text()).includes(token), '/api/me must not echo the token');
    });

    it('checks callbacks in a JSON body that starts with a byte-order mark', async () => {
        const sentBefore = h.sent.length;
        const errors: unknown[] = [];
        const original = console.error;
        console.error = (...args: unknown[]) => { errors.push(args); };
        try {
            const body = '\ufeff' + JSON.stringify({ email: 'x@example.com', callbackURL: 'https://evil.example/' });
            const res = await auth('/api/auth/sign-in/magic-link', { method: 'POST', body });
            assert.equal(res.status, 403);
            assert.equal((await res.json()).code, 'forbidden', 'refused by our check, not Better Auth');
        } finally {
            console.error = original;
        }
        assert.equal(h.sent.length, sentBefore);
        assert.deepEqual(errors, []);
    });

    it('checks every copy of a repeated callback in the query, not just the last', async () => {
        const sentBefore = h.sent.length;
        for (const field of ['callbackURL', 'errorCallbackURL', 'newUserCallbackURL']) {
            const query = new URLSearchParams([['token', 'x'], [field, 'https://evil.example/'], [field, '/account']]);
            const verify = await auth(`/api/auth/magic-link/verify?${query}`);
            assert.equal(verify.status, 403, `verify ${field} repeated`);
            const res = await auth(`/api/auth/sign-in/magic-link?${query}`, { method: 'POST', body: { email: 'x@example.com', callbackURL: '/account' } });
            assert.equal(res.status, 403, `sign-in ${field} repeated in the query`);
        }
        assert.equal(h.sent.length, sentBefore, 'no link was sent');
    });

    it('refuses sign-in and sign-out bodies that are not JSON before Better Auth sees them', async () => {
        const sentBefore = h.sent.length;
        const errors: unknown[] = [];
        const original = console.error;
        console.error = (...args: unknown[]) => { errors.push(args); };
        try {
            for (const path of ['/api/auth/sign-in/magic-link', '/api/auth/sign-in/social', '/api/auth/sign-out']) {
                for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x']) {
                    const res = await auth(path, { method: 'POST', body: 'email=x%40example.com&callbackURL=%2F', headers: { 'content-type': type } });
                    assert.equal(res.status, 415, `${path} ${type}`);
                }
            }
        } finally {
            console.error = original;
        }
        assert.equal(h.sent.length, sentBefore, 'no link was sent');
        assert.deepEqual(errors, [], 'nothing printed outside our own logger');
    });

    it('limits the size of sign-in bodies', async () => {
        const res = await auth('/api/auth/sign-in/magic-link', { method: 'POST', body: { email: 'x@example.com', callbackURL: '/account', pad: 'y'.repeat(9000) } });
        assert.equal(res.status, 413);
    });

    it('a sign-out from another site does nothing', async () => {
        const cookie = await signIn(h, 'stay@example.com');
        for (const headers of [{ origin: 'https://evil.example' }, { origin: 'null' }]) {
            const res = await auth('/api/auth/sign-out', { method: 'POST', cookie, body: {}, headers });
            assert.equal(res.status, 403);
        }
        const me = await (await call(h, getMe, siteRequest('/api/me', { cookie }))).json();
        assert.equal(me.user?.email, 'stay@example.com', 'still signed in');
    });

    it('a real sign-in, with callbacks on this site, still works end to end', async () => {
        const cookie = await signIn(h, 'works@example.com');
        assert.match(cookie, /session_token=/);
        assert.ok(SITE.startsWith('http://localhost'));
    });
});
