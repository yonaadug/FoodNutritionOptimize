# Accounts

Optional sign-in, so people can come back to the foods, recipes and plans they've looked at. The whole site works without an account. Accounts also carry the plan: free, a 14-day Plus trial for every new account, or Plus ([Plans](#plans), [STRIPE_PLAN.md](STRIPE_PLAN.md)).

**Status:** tested on a laptop against SQLite and a DynamoDB emulator. Nothing has run on AWS yet, and real email has not been sent. See [What hasn't been tested](#what-hasnt-been-tested).

## Decision: Better Auth, not Cognito

Use **[Better Auth](https://www.better-auth.com/) 1.7** with passwordless email links, storing everything in our own table (SQLite locally, DynamoDB in production).

The AWS design ([§3.5](aws/AWS_HOSTING_DESIGN.md#35-auth)) proposed Cognito and suggested self-hosted auth only above about 25k MAU, mainly because self-hosting means owning password security. This deviates from it for three reasons:

1. **Cognito can't be tested on a laptop.** That is a hard requirement here: no AWS account and no email provider needed.
2. **There are no passwords to own.** The design's main objection was password hashing and account recovery. Email links have neither, and Better Auth handles the tokens, sessions and cookies.
3. **It doesn't get more expensive with growth.** Cognito Essentials becomes the design's biggest line item at about 25k+ MAU ($450/mo at 100k app MAU, per §3.5). Here, the cost is DynamoDB requests and SES at $0.10 per 1,000 emails.

What this gives up, and you should weigh it: **security patches and abuse handling are now ours.** A vulnerability in Better Auth or in our adapter is ours to find out about and fix, where Cognito would be AWS's job. Keep Dependabot and `npm audit` on, and update Better Auth promptly. It ships often, and it is pinned to an exact version so updates are deliberate.

| Option | Verdict | Why |
|---|---|---|
| **Better Auth 1.7** | **Chosen** | Actively maintained, free, runs on any server, and has email links, Google, passkeys, rate limiting and origin checks built in. No official DynamoDB adapter, but it has a supported adapter API |
| Auth.js v5 | Rejected | Maintained by the Better Auth team since September 2025. v5 is still beta (`5.0.0-beta.32`) and new projects are pointed to Better Auth. It does have a DynamoDB adapter, its main advantage |
| Amazon Cognito | Rejected for now | Fails the offline requirement. Good fit if you'd rather pay to not own this |
| Lucia-style patterns | Rejected | Lucia itself is now a guide to writing session code yourself, which the requirements rule out |
| Clerk, WorkOS | Rejected | Paid SaaS, and they hold user data with a third party, which matters for health-adjacent data ([§6](aws/AWS_HOSTING_DESIGN.md#6-security--compliance)). Current free tiers were not checked, since SaaS fails the requirement anyway |

Community DynamoDB adapters exist (`@bjorntech/betterauth-dynamodb`, `@trkbt10/better-auth-dynamodb`), but they are young and from small maintainers, and an auth adapter sees every credential. Ours is about 300 lines, covers only what we use, and fails loudly on anything else.

**Switching to Cognito later** means replacing `lib/auth/`. History and profiles are keyed by user id, so existing users would need mapping to Cognito ids by email.

Sources (read 2026-11-04; the Auth.js status comes from secondary sources): [Better Auth 1.7 notes](https://releases.sh/better-auth/overview), [Auth.js integrations page](https://authjs.dev/getting-started/integrations), [LogRocket comparison](https://blog.logrocket.com/best-auth-library-nextjs-2026/). Two secondary sources also say Vercel acquired Better Auth in July 2026. That is unconfirmed, and worth checking for licence or roadmap changes.

## Try it on your laptop

```bash
cd food-nutrition-app
npm ci --ignore-scripts
PORT=3604 npm run dev     # no other settings needed
```

1. Open <http://localhost:3604> and press **Sign in**. On a laptop, `localhost` and `127.0.0.1` are both accepted; the sign-in link always uses `localhost`, so that's where you end up signed in. A deployed site accepts only its own address.
2. Enter any email address. Nothing is sent. The link appears in the terminal:
   ```
   [auth] Sign-in link (printed instead of emailed; AUTH_EMAIL_TRANSPORT=console):
   [auth] http://localhost:3604/account/sign-in/confirm?token=...
   ```
3. Open it and press **Sign in**. Open any food page, or analyze a recipe at `/recipes` (the offline demo provider needs no AI key), and it appears on `/account`.

Data goes in `food-nutrition-app/.data/app.db` (gitignored, excluded from Docker images). Delete that folder to start over.

To test a production build:

```bash
PORT=3604 npm run preview   # builds, then serves; sign-in links print in this terminal
```

`npm test` runs the account tests on both backends. DynamoDB tests use [dynalite](https://github.com/architect/dynalite), an in-process emulator, through the real AWS SDK, so there's nothing to install.

## For developers

```ts
import { recordHistory, useCurrentUser } from '@/lib/auth/client';

const { user, loading } = useCurrentUser();   // user is null for anonymous visitors

recordHistory({
    kind: 'recipe',                           // 'food' | 'recipe' | 'plan' | any lowercase word
    itemId: recipeId,                         // A-Z a-z 0-9 . _ : ~ -  (hash anything else)
    title: 'Lentil soup',
    href: '/recipes?id=abc',                  // must be a path on this site
    data: { caloriesPerServing: 320, proteinPerServing: 18 },
});
```

`recordHistory` is safe to call anywhere: it never throws, and **when signed out it does nothing**, with no request and nothing stored. What someone viewed before signing in is not added to their account afterwards, unless they press **Save to my account** on a recipe or plan ([Data in this browser](#data-in-this-browser)). Recording the same item again moves it to the top. Writes are best-effort and not retried.

`data` is free-form JSON up to 8 KB. The history row shows these keys (`lib/auth/history-summary.ts`):

- `calories`/`kcal`, `protein`, `carbs`, `fat`, `fiber`
- the same with `PerServing`, such as `proteinPerServing`, or a `perServing: true` flag
- `summary: [{ label, value }]` for anything else
- `incomplete: ['calories']` marks a value as a lower bound (shown with ≥), and `estimated: true` adds a "from a photo" note

What's recorded today:

- **Foods:** `components/food/onFoodViewed.ts`, once each time a food page opens, with calories per typical serving and what the food is rich in.
- **Recipes:** `components/recipes/RecipesPage.tsx`, through `lib/recipes/history.ts`. The analyzer calls this after the first read and again after edits with the same id, so one recipe stays one row. It stores a per-serving summary plus the ingredients, and the row links to `/recipes?id=<id>`, which reopens that recipe on any device. Foods are stored by id, so their nutrition is read fresh.
- **Plans:** `hooks/usePlan.ts`, through `lib/plan-history.ts`, whenever a signed-in person's plan finishes, including one that can't meet every goal. The same foods and goals give the same id, so making a plan again moves one row to the top. It stores a summary for the row (calories, protein, goals met, foods) plus the inputs: foods by id, fixed amounts, limits and goals, and recipes in full. The row links to `/plan?open=<id>`, which runs the planner again with today's data. An empty planner also offers the last saved plan, so a second browser has somewhere to start.

Recipes and plans too big for the 8 KB cap keep their summary and can't be reopened from another device. A partial recipe or plan would give the wrong numbers, so it never keeps part of one.

**After signing in,** people return to the page they started from. `lib/auth/next-path.ts` allows only same-site relative paths, and the check runs in the browser, on the sign-in page and again on the page the link lands on (`/account/sign-in/done`), which also tells the browser who signed in.

The account control is `components/account/AccountMenu.tsx`, mounted in `components/shell/SiteHeader.tsx`.

### API

All responses are `private, no-store`. Errors are `{ error, code, details? }`, the same shape as `lib/api.ts`.

| Route | Purpose | Limit |
|---|---|---|
| `GET /api/me` | `{ user }` with `user.plan` ([Plans](#plans)), or `{ user: null }` when signed out | 600/min per IP |
| `PATCH /api/me` | Update `{ displayName?, preferences? }` | writes |
| `GET /api/history?kind=&limit=&cursor=` | `{ items, nextCursor, limited? }`, newest first. On free, plans and recipes come as one page of the newest 5, with `limited: { limit, hidden }` | 240/min per user |
| `GET /api/history?kind=&itemId=` | `{ item }`, or 404. Reopens a saved recipe or plan. 403 `plus_required` for one kept back on free | 240/min per user |
| `POST /api/history` | Upsert `{ kind, itemId, title, href, data? }` | writes |
| `DELETE /api/history?kind=&itemId=` | Remove one item | writes |
| `DELETE /api/history?all=1[&kind=]` | Clear everything, or one kind | writes |
| `GET /api/account/export` | Download everything held, as JSON, including all history, the plan record and photo-read counts | 5/hour per user |
| `DELETE /api/account` | Delete permanently. Body: `{ confirmEmail }`. Cancels an active subscription first; if that fails it stops with 502/503 `subscription_cancel_failed` and deletes nothing | 5/hour per user |
| `POST /api/stripe/checkout` | `{ interval: 'month' \| 'year' }` → `{ url }` of Stripe Checkout. 409 if already subscribed, 503 when billing isn't set up | 10 per 10 min per user |
| `POST /api/stripe/portal` | `{ url }` of the Stripe Customer Portal. 409 with no customer yet | 10 per 10 min per user |
| `POST /api/stripe/webhook` | Stripe only: signature-checked, idempotent ([STRIPE_PLAN.md §5](STRIPE_PLAN.md#5-whats-built)) | |
| `/api/auth/*` | Better Auth, limited to the endpoints the site uses | 10 links per 5 min per IP; 5 emails per hour per address |

"Writes" means 120/min per user and 300/min per IP. Limits: 200-character titles, 8 KB of `data`, 16 KB bodies, and 500 items per kind, after which the oldest are removed.

### Data in this browser

The planner's foods, goals and last plan, recent recipes and recent searches live in `localStorage`, so the site works without an account. On a shared computer that needs a clear rule, in `lib/local-data.ts`:

| What happens | What happens to this browser's data |
|---|---|
| **Someone uses the site without an account** | It stays, and nothing is sent anywhere. Nothing here ever clears it |
| **They sign in** | It stays in this browser and is **not uploaded**. Their account's history is unchanged |
| **They press Save to my account** on a recipe or plan made before signing in | That one item is added to their history. It's the only way anonymous work reaches an account |
| **They use the site signed in** | New recipes and plans are recorded to their history, and marked in this browser as theirs |
| **They sign out, delete the account, or the session turns out to have ended** | All of it is cleared, including anything left from before signing in. The theme stays, because it belongs to the device |
| **Someone else signs in without signing out first** | All of it is cleared before they see it |

Why signing out clears anonymous work too: once someone has signed in, the planner holds a mix of the two and can't be split, and the next person at a shared computer shouldn't inherit either. Anything saved to the account is still there after signing in again. The account page says so next to **Sign out**.

How it works: `md.localOwner` records whose data this is, and `lib/auth/client.ts` calls `reconcileLocalData` after every definite answer about who is signed in. A failed request isn't an answer, so being offline never clears anything. Recent recipes carry an `ownerId`, and one without it is "unclaimed": opening or editing it after signing in doesn't add it to history. Stores holding a copy in memory listen for `mnd:local-data-cleared`, or the `storage` event in other tabs. Any new `localStorage` key that holds personal data must be added to `PERSONAL_KEYS`.

### Storage

Everything sits behind one `SingleTable` interface (`lib/user-store/table.ts`) with SQLite and DynamoDB versions, and the same contract tests run on both. So the code you exercise on a laptop is the code that runs in production, apart from that thin layer.

| PK | SK | What | TTL |
|---|---|---|---|
| `USER#<id>` | `PROFILE` | email, name, preferences | |
| `USER#<id>` | `ACCOUNT#<id>` | sign-in method such as Google | |
| `USER#<id>` | `HIST#<kind>#<itemId>` | history item | |
| `USER#<id>` | `HISTCOUNT#<kind>` | item count, enforces the cap | |
| `USER#<id>` | `ENT` | the plan record: trial start, Stripe customer, subscription id, status, price, interval, period end, cancel state, past-due and failed-payment times | |
| `USER#<id>` | `USAGE#photo#<counter>` | AI reads (photos and unsure pasted text), paid Plus only: `plus#yyyy-mm` (UTC months) and `plus#yyyy-mm-dd` (UTC days). Older `free#` and `trial` counters are no longer written | 400 days (days: 40) |
| `USER#<id>` | `USAGE#photo-check#<yyyy-mm-dd>` | photo checks (Rekognition calls) that day, refused photos included | 40 days |
| `USER#<id>` | `USAGE#notice#heavy-month#<yyyy-mm>`, `USAGE#notice#heavy-day#<yyyy-mm-dd>` | marker: the owner was emailed about this account's heavy AI use that month / day (written "if not exists", so one email) | 400 / 40 days |
| `STRIPECUS#<cus_id>` | `STRIPECUS` | points a Stripe customer to its user, for webhooks. Listed in the `ENT` item's `_ptrs`, so deletion removes it | |
| `STRIPEEVT#<evt_id>` | `STRIPEEVT` | a processed webhook event (idempotency). Not personal data | 30 days |
| `EMAIL#<email>` | `EMAIL` | points to the profile, guarantees one user per email | |
| `ACCOUNTID#<id>`, `ACCTKEY#<provider>#<id>` | same as PK prefix | point to a sign-in method | |
| `KV#<key>` | `KV` | sessions, sign-in tokens, sign-in rate limits | yes |
| `RL#<scope>#<hash>` | `W#<window>` | rate-limit counters (hashed, no raw IPs) | yes |

Indexes: `GSI1` is all history by recency (`USER#<id>#HIST`). The design's `STRIPECUS#` lookup is a pointer item instead of a GSI1 entry, because an index is eventually consistent and a webhook arriving a moment after Checkout must find its user. `GSI2` is **new compared with the AWS design**: history per kind (`USER#<id>#HIST#<kind>`).

Lookups by email use small pointer items, not an index. An index can't enforce uniqueness and is only eventually consistent, and neither is acceptable for "does this person already have an account?". Anonymous visitors never touch the table: no cookie means no read.

## Plans

Every account has a plan, worked out in `lib/billing/entitlements.ts` from the `ENT` item:

| Plan | When | AI reads | Plans and recipes shown |
|---|---|---|---|
| `trial` | the first 14 days, from the first time the app sees the account (a new account: its creation; an older one: its first visit after plans shipped) | none (since 2026-11-20) | all |
| `plus` | the Stripe subscription is `active` or `trialing`, or `past_due` for up to 3 days | 100 a UTC month and 20 a UTC day (3 a minute; 20 photo checks a day), only while the payment is settled (`past_due`, `unpaid`, canceled or a stale period: none; `lib/billing/ai-gate.ts`) | all |
| `free` | otherwise | none | the newest 5 of each; older ones are kept and exported |

The `ENT` item is created on first sight, by `/api/me` or any check, which is what starts the trial. Only the Stripe webhook writes subscription fields. `GET /api/me` returns the plan as `user.plan` (no Stripe ids); in the browser, `usePlus()` in `components/billing/usePlus.ts` reads it. AI reads need a paid Plus account (`lib/billing/ai-gate.ts`): signed out is 401, free and trial are 403 `plus_required`. Pasted text is always read by the free built-in reader first and never needs an account; only when that read is unsure, and only for paid Plus, does it go to AI and count as an AI read. Every photo is checked by Amazon Rekognition before the AI sees it ([IMAGE_SAFETY.md](IMAGE_SAFETY.md)). Details and reasons: [STRIPE_PLAN.md §5](STRIPE_PLAN.md#5-whats-built). Plans and prices are shown on `/pricing` (`/plus` redirects there).

**Owner notices.** On the live site the owner gets an email, through one SNS topic ("NutritionDictionary account notices", `SIGNUP_TOPIC_ARN`, prod only), for every new account and when a Plus account uses AI heavily (more than 50 AI reads in a UTC month or 10 in a UTC day; once per account per month and per day). Both carry the account's email address, so they never go to the logs, and a failed or slow notice (2 s limit) never blocks a sign-up or a read: `lib/auth/owner-notice.ts`, `lib/auth/signup-notice.ts`, `lib/billing/heavy-use.ts`.

## Going to production on AWS

**Follow [DEPLOY.md](DEPLOY.md).** It's the step-by-step runbook, and the CDK example (`docs/aws/infra-example/cdk`) now does everything accounts need. Nothing has been deployed yet. For reference, what the stack sets up for sign-in:

- **DynamoDB:** the table with `GSI1`, `GSI2` (both projecting all attributes) and TTL on `expiresAt`. PITR (35 days) in prod.
- **No Cognito.** The user pool, its client and the `cognito-idp:AdminDeleteUser` permission are gone.
- **SES:** a domain identity per stage (`nutritiondictionary.com` in prod, `dev.nutritiondictionary.com` in dev) with DKIM, a custom MAIL FROM domain and DMARC, all published into Route 53 by CDK. The web function may call `ses:SendEmail` only on that identity (dev, which stays in the SES sandbox, also on the email addresses you verify there). Production access is a request in the console ([DEPLOY.md, step 17](DEPLOY.md#17-ses-production-access)).
- **Secrets:** `AUTH_SECRET`, `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are SSM SecureStrings under `/nutrition-dictionary/<stage>/auth/`, which the owner creates ([DEPLOY.md, steps 10 and 11](DEPLOY.md#10-create-the-sign-in-secret-in-each-account)). The Lambda image's start script reads them at cold start, so `lib/auth/config.ts` is unchanged. Changing the secret signs everyone out.
- **Environment** (prod; dev uses `https://dev.nutritiondictionary.com` and sends from `no-reply@dev.nutritiondictionary.com`):
  ```
  USER_STORE=dynamodb
  DYNAMODB_TABLE=nutrition-dictionary-prod
  AUTH_BASE_URL=https://nutritiondictionary.com
  AUTH_EMAIL_TRANSPORT=ses
  AUTH_EMAIL_FROM=NutritionDictionary <no-reply@nutritiondictionary.com>
  AUTH_IP_HEADERS=cloudfront-viewer-address
  ```
- **CloudFront:** account routes stay on the default behavior, whose managed `AllViewerExceptHostHeader` origin request policy forwards cookies and `CloudFront-Viewer-Address`.
  > **Check this one after deploying** ([DEPLOY.md, step 15](DEPLOY.md#15-test-dev)). If that header doesn't arrive, per-IP limits on the app's routes are skipped and every visitor shares one sign-in bucket, so ten requests in five minutes would lock out sign-in for everyone. Better Auth logs a warning when it can't find an IP.
- **Google:** the redirect URI is `https://<site>/api/auth/callback/google`. The button appears by itself once both Google parameters exist.

Still to test on the deployed site: sign in with a real inbox, a corporate mailbox that scans links, export and delete, and POSTs through origin access control (`lib/auth/client.ts` sends the `x-amz-content-sha256` header they need; the planner and recipe reader don't yet, see [DEPLOY.md](DEPLOY.md#before-you-start)).

**Passkeys (optional, not added):** `@better-auth/passkey`, plus a `passkey` entry in `MODELS` in `lib/auth/adapter.ts`, which rejects unmapped models on purpose.

**Stripe:** the `ENT` item and the photo counters sit under `USER#<id>`, so deletion removes them with everything else. Before anything is removed, `deleteAccount` in `lib/auth/handlers.ts` cancels an active subscription (`lib/billing/cancel.ts`). If Stripe can't be reached, or billing isn't configured on that server, deletion stops and says why. Stripe itself keeps the Customer and its invoices for tax records, which the privacy policy should say.

## Threat model

| Threat | Defence |
|---|---|
| Stolen or guessed sign-in link | Random token, single use (consumed atomically, tested with concurrent requests), expires in 15 minutes, stored only as a hash |
| Mail scanners using up the link | The link opens a page with a button, and only pressing it spends the token |
| Link leaking through `Referer` or logs | Confirm page is `no-referrer` and has no third-party resources. Tokens and emails are scrubbed from logs |
| Sign-in links printed in production logs | Console delivery is refused unless the site is on localhost |
| Finding out who has an account | Same response whether or not the address is known, including when throttled |
| Flooding someone's inbox | 5 emails per hour per address, across all IPs. Over the limit, nothing is sent and the response doesn't change |
| Stolen session cookie by script | `httpOnly`, so scripts can't read it. `Secure` with the `__Secure-` prefix on https, `SameSite=Lax` |
| CSRF | `SameSite=Lax`, plus an exact `Origin` check on every change, and JSON-only bodies. Sign-in routes use Better Auth's own origin check |
| Open redirect after sign-in | `next` must be a same-site relative path (`lib/auth/next-path.ts`), checked in the browser, on the sign-in page and on the landing page. Better Auth also checks callback URLs against the site's origin |
| Data left on a shared computer | Sign-out, deletion and a changed user clear this browser's data. See [Data in this browser](#data-in-this-browser) |
| Malicious links in history | `href` must be a path on this site, checked on write and again on render |
| Reading another person's data | Every query is keyed by the session's user id, never by input. Pagination cursors are tied to their partition |
| Filling the database | Size limits, per-kind cap, rate limits |
| Rate-limit evasion by header | The internal IP header is overwritten on every request. IPv6 counts per /64 |
| Personal data in logs | Keyed pseudonyms only. Sessions don't store IP or user agent. Telemetry is off |
| Forgotten sessions after sign-out or deletion | No cookie cache, so revocation applies on the next request |
| An unattended signed-in browser | Deletion requires typing the email address. Export is **not** re-confirmed |

**Accepted risks:**

- **Anyone with access to someone's inbox can sign in as them.** That's inherent to email links.
- **Login CSRF:** someone could send you *their* link, and you'd be signed in as them. You'd see their email on the account page. Card details never reach this site (Stripe holds them), but someone signed into another person's account could pay for Plus on it. Still low harm; Checkout shows the account's email.
- **Deletion race:** a history write already past its session check when an account is deleted could recreate one orphaned item. The window is milliseconds.
- **Backups:** deleted data stays in DynamoDB point-in-time recovery for up to 35 days. The privacy policy must say so ([§6](aws/AWS_HOSTING_DESIGN.md#6-security--compliance)).
- **A leaked `AUTH_SECRET` plus table access** allows forging sessions. Rotate it, which signs everyone out.

## Before launch

Not done here, and not optional.

- **Consent and legal.** The sign-in page has a plain-language notice, but the design's §6 calls for separate, recorded consent to collect health-related data (Washington MHMDA, GDPR), an age statement, a privacy policy and terms. None of those exist yet, and no consent is recorded. Get legal review first.
- **Desktop app.** `electron-app` loads this same header, so it shows **Sign in**, which leads to "isn't available" in a packaged build. The design wants desktop free of cloud features, so that needs a build flag.
- **STRIPE_PLAN §8 still says "decision pending"** for auth. The AWS design and the CDK example no longer use Cognito (2026-11-14).

## What hasn't been tested

- **Real DynamoDB.** dynalite parses real expressions but isn't DynamoDB. It has no eventual consistency on indexes, no throttling and no TTL deletion. The design handles all three in principle (history tolerates stale indexes, retries cover unprocessed batches, reads filter expired items), but only a deployed test proves it.
- **Real email.** The SES sender has never run, because there's no AWS account here. Delivery, spam placement and the HTML email's appearance are all unverified.
- **Google sign-in.** It's configured, and `/api/auth/sign-in/social` and the callback are reachable, but the flow has never been completed with a real Google client.
- **CloudFront.** Parsing `CloudFront-Viewer-Address` has unit tests only. Cookie forwarding and the body hash have not been exercised.
- **Load.** Rate limits are tested for behaviour, not under real traffic.
