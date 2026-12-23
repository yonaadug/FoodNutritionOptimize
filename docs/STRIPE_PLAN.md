# NutritionDictionary: Stripe Integration Plan

*Generated 2026-11-04 with Stripe's `stripe_implementation_planner` (guide `iguide_61VhbzFAc0bobNT3c41BJBe1RKB2N`, account `acct_1UYAsNBJBe1RKB2N`, live), then adapted to this codebase. Stripe products: **Payments, Billing, Invoicing**. Status: **built 2026-11-14; verified end to end on 2026-12-23 against Stripe's official mock (stripe/stripe-mock) on local production servers** (§5, §7). Nothing has been created in Stripe and the app has never called it. What the owner still has to set up is §10.*

## 1. What we're building

- **Free** (today's app): planning with no account and no card.
- **NutritionDictionary Plus**: a subscription at **$5.99/month or $39.99/year** that unlocks the week planner with a grocery list, a whole-plan contaminant check, up to 100 AI recipe reads a month and 20 a day (photos, and pasted recipes the built-in reader is unsure of), and all saved plans and recipes on every device ([DECISIONS.md](DECISIONS.md)). Prices, the comparison and the FAQ are on `/pricing` (2026-12-23; `/plus` redirects there). Every new account gets 14 days of Plus with no card, **without AI reads**: anything that calls Bedrock needs a paid subscription (2026-11-20).
- People subscribe on a **Stripe-hosted Checkout page**. They manage their subscription in the **Stripe Customer Portal**: switch monthly ↔ annual, cancel, update their card, download invoices and receipts.
- **Webhooks** keep our database in sync, and the app turns Plus features on or off from that data.
- Stripe sends receipts and invoices automatically. We sell no physical goods and give no medical advice.

## 2. Decisions (from the planner)

| Planner question | Choice | Why |
|---|---|---|
| Surface | **Web** | Browser app; no mobile app |
| No-code (Payment Link / Pricing Table)? | **No: code integration** | Subscriptions must link to our own user accounts and sync by webhook |
| Control page layout or branding? | **No** → redirect is fine | Use **Stripe-hosted Checkout** ⭐ (Stripe's default). Brand it under Dashboard → Settings → Branding |
| Managed Payments (Stripe handles tax, fraud and compliance)? | **No, for now** | Standard fees (2.9% + 30¢ + 0.7% Billing) instead of an extra ~3.5%. Revisit if global VAT/GST compliance becomes a burden ([docs](https://docs.stripe.com/payments/managed-payments/set-up?mode=subscription)) |
| Pricing model | **Flat rate** ⭐ | One product, "NutritionDictionary Plus", with two recurring prices: monthly and annual |
| Free access before charging | **Freemium** (no card) | The free tier needs no card. A Plus trial (§9) is a plan-design detail on top |
| Subscription changes | **Customer Portal** ⭐ | Upgrades, downgrades, cancellations, card updates and invoice history, with no custom UI |
| Failed payments | **Smart Retries + automated emails** ⭐ | Configured in the Dashboard; no code |
| Tax | **Free threshold monitoring** | No tax registrations yet. Set the product tax code and head-office address, and Stripe alerts you before you cross a threshold ([docs](https://docs.stripe.com/tax/monitoring)) |
| Sales-led quotes/contracts | Not applicable | Self-serve consumer product |

**Billing mode:** subscriptions created on Stripe API `2025-09-30.clover` or later default to **flexible billing mode**. That's the planner's recommended setting, which gives more accurate prorations when people switch monthly ↔ annual. Use the latest `stripe` Node SDK so this is automatic ([docs](https://docs.stripe.com/billing/subscriptions/billing-mode)).

**Customer objects:** the planner's portal blueprint uses Accounts v2 (`customer_account`). For non-Connect businesses that API is still in **public preview** and requires opting in. We'll use the generally available **Customers v1** (`customer`) and can migrate later ([docs](https://docs.stripe.com/accounts-v2/use-accounts-as-customers)).

## 3. How it fits together

```mermaid
sequenceDiagram
    participant U as User (browser)
    participant A as NutritionDictionary (Next.js)
    participant S as Stripe
    participant DB as User store
    U->>A: Click "Upgrade to Plus" (monthly/annual)
    A->>A: Require sign-in (§8)
    A->>S: POST /v1/checkout/sessions (mode=subscription, price, customer or customer_email, client_reference_id=userId)
    S-->>A: session.url
    A-->>U: { url } (the page redirects to Stripe Checkout)
    U->>S: Pays on the Stripe-hosted page
    S-->>U: Redirect to /plus/welcome?session_id=...
    S->>A: webhook checkout.session.completed / customer.subscription.created
    A->>DB: Save stripeCustomerId, subscriptionId, status, period end, plan
    U->>A: Uses Plus features (gated on DB status)
    U->>A: "Manage subscription"
    A->>S: POST /v1/billing_portal/sessions (customer, return_url)
    S-->>U: Customer Portal (switch plan, cancel, update card, invoices)
    S->>A: webhook customer.subscription.updated/deleted, invoice.paid, invoice.payment_failed
    A->>DB: Update status (re-read from Stripe). Access follows status
```

## 4. Stripe Dashboard setup (sandbox first, then live)

Do each step in the **sandbox** ("NutritionDictionary sandbox", the `STRIPE_TEST_*` keys) first. Repeat it in **live** only when launching.

1. **Product catalog** → add product **"NutritionDictionary Plus"**.
   - Add a description, and set the tax code to SaaS for personal use. We'll check the exact `txcd_` code at setup.
   - Add two recurring prices: **$5.99 / month** with lookup key `plus_monthly`, and **$39.99 / year** with lookup key `plus_annual`.
   - The lookup keys are what the code uses: with no price id set, Checkout asks Stripe for the active prices with lookup keys `plus_monthly` and `plus_annual` (cached 10 minutes). The keys must be exactly these. Setting `STRIPE_*PRICE_PLUS_MONTHLY/ANNUAL` instead (or as well) overrides them; the deployed stack sets neither, so on AWS the lookup keys are required.
2. **Settings → Billing → Customer portal:**
   - Turn on: update payment method, invoice history, cancel at **period end** (not immediately), and switch plans between the two Plus prices (add the product with both prices under "Subscriptions → Customers can switch plans", with prorations). Leave pausing off: a paused subscription has no Plus.
   - Business information: privacy policy `https://nutritiondictionary.com/privacy`, terms `https://nutritiondictionary.com/terms`.
   - The default return URL can be `https://nutritiondictionary.com/account`; the app sends its own (`<site>/account`) with every session anyway.
   - Save. The app uses the default configuration unless `STRIPE_PORTAL_CONFIGURATION_ID` (`bpc_…`) is set.
3. **Settings → Billing → Revenue recovery:** turn on Smart Retries, failed-payment emails, and automatic card updates. After all retries fail, **cancel the subscription**.
4. **Settings → Billing → Subscriptions and emails:** turn on receipts and upcoming-renewal emails (for the annual plan). Set the default billing mode to **Flexible**.
5. **Settings → Branding:** add the logo, colours and public business name "NutritionDictionary".
6. **Tax:** add the head-office address and enable threshold monitoring.
7. **Webhooks:** create an endpoint, `https://nutritiondictionary.com/api/stripe/webhook` in live (the stack's `StripeWebhookEndpoint` output; CloudFront sends that path to the webhook Lambda). In the sandbox it's `https://dev.nutritiondictionary.com/api/stripe/webhook`. Locally, `stripe listen` forwards events (§7). Subscribe to exactly these six (anything else is acknowledged and ignored):
   - `checkout.session.completed`
   - `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`
   - `invoice.paid`, `invoice.payment_failed`

   Any API version works (the code reads invoices in both the 2025+ and older shapes, and re-reads every subscription from Stripe); the SDK's `2026-10-28.endive` is the natural choice. Copy the endpoint's **signing secret** (`whsec_…`) into SSM (§10).
8. **API keys:** use a **restricted key** (`rk_live_…`) in production. The app makes exactly these calls, so grant: **Customers** write, **Checkout Sessions** write, **Customer portal** write, **Subscriptions** write (retrieve, list, cancel), **Prices** read. Nothing else.
9. **Settings → Checkout (optional but recommended):** if your Dashboard offers "Limit customers to one subscription", turn it on. The app already sends existing subscribers to the portal instead of Checkout, but two Checkout tabs opened before either finished can still make two subscriptions; the webhook logs `billing.duplicate_subscription` when that happens, so you can refund one, and account deletion cancels both.

## 5. What's built

Server code is in `food-nutrition-app/`. The `stripe` Node SDK is pinned at **23.1.0** (API `2026-10-28.endive`, flexible billing mode by default). It's loaded only on the server, and only when billing runs.

| Where | What |
|---|---|
| `lib/billing/entitlements.ts` | **The one source of truth.** `entitlementsFor(record, now)` gives `free`, `trial` or `plus` and its features; `has(entitlements, feature)` checks `aiReads`, `unlimitedHistory`, `weekPlanner` or `planContaminants`. Plus means the subscription is `active` or `trialing`, or `past_due` for at most 3 days while Smart Retries run. `aiReads` is stricter (`paidForAi`): only `active`, not past a cancel date, not more than 2 days past the last period end Stripe reported, and from the Stripe mode this server bills in. A subscription from the other mode counts for nothing at all. The trial is 14 days from the first time the app sees the account: a new account's creation, or an older account's first visit after this shipped |
| `lib/user-store/entitlements.ts` | Storage in the existing single table, on SQLite and DynamoDB: `USER#<id>/ENT`, photo counters, a `STRIPECUS#` pointer for webhooks, and processed `STRIPEEVT#` ids. Tests run on both backends |
| `lib/billing/stripe-config.ts` | Reads `STRIPE_MODE` and the matching keys, and enforces the **live-key guard** (below) |
| `lib/billing/checkout.ts` | `POST /api/stripe/checkout { interval: 'month' \| 'year' }` → `{ url }`. Finds the price (the configured id, else the active price with lookup key `plus_monthly` / `plus_annual`), creates the Customer once (Customers v1, with an idempotency key per user and mode), then a subscription Checkout Session. The session sets `customer` and `client_reference_id`, puts `metadata.userId` on the session and the subscription, allows promotion codes, and sends people to `<site>/plus/welcome` on success or back to `<site>/pricing` on cancel. Someone who already has an open subscription (active, past_due, unpaid, trialing, incomplete, paused) gets `{ url, portal: true }`, a Customer Portal session, instead of a second subscription. `POST /api/stripe/portal` → `{ url }` of a Customer Portal session that returns to `/account` |
| `lib/billing/webhook.ts`, `webhook-deps.ts` | `POST /api/stripe/webhook`. Verifies `Stripe-Signature` on the raw body with the SDK, skips event ids it has already processed, and re-reads the subscription from Stripe on every event, so out-of-order delivery can't leave stale state. Handles `checkout.session.completed`, `customer.subscription.created/updated/deleted`, `invoice.paid` and `invoice.payment_failed` (which flags "update your card", unless the re-read subscription is already in good standing again). A failure returns 500 and isn't marked processed, so Stripe's retry applies it. If the account behind a paid Checkout was deleted meanwhile, the subscription is cancelled. The route needs only the table and the Stripe keys (`webhook-deps.ts`), never the sign-in settings, so it runs on the webhook's own Lambda, which has no `AUTH_SECRET` |
| `lib/billing/cancel.ts` | **Account deletion cancels every open subscription first** (`DELETE /api/account`): the one on record and any other the customer has at Stripe (two Checkout tabs make two). If Stripe can't be reached, or billing is off, nothing is deleted and the person sees "We couldn't cancel your Plus subscription, so your account hasn't been deleted…"; trying again later works. When the recorded subscription had already ended, the sweep for strays is best effort and never blocks deletion. No refund is issued automatically. Stripe keeps the Customer and its invoices for tax records |
| `proxy.ts`, `lib/security/webhook-only.ts` | With `APP_ROLE=stripe-webhook` (the webhook Lambda), only `/api/stripe/webhook` reaches the app; everything else is a 404, except Lambda Web Adapter's readiness probe (`GET /api/meta`, which must be a 2xx for the function to start), answered with a bare 200 by the proxy |
| `lib/billing/quota.ts`, `ai-gate.ts`, `recipe-reads.ts`, `history-limits.ts`, `gate.ts`, `server.ts` | The limits below, plus `requireFeature` / `plusRoute` for Plus-only API routes. `ai-gate.ts` is the check in front of every AI call; `recipe-reads.ts` is `POST /api/recipes/parse` (the route file only wires it up), and is the only code that calls the AI provider |
| `GET /api/me` | `user.plan`: the plan, trial days left, subscription status, renewal date, cancel state, AI reads used (`aiReads`: 0 of 0 without paid Plus), the history limit, and whether billing is set up. No Stripe ids reach the browser |
| `app/pricing`, `app/plus/welcome`, `components/billing/*`, `lib/billing/pricing.ts` | The `/pricing` page (Free and Plus, the monthly/yearly switch, the comparison table and FAQ, all from the constants), linked from the header, the account menu and every gate; `/plus` is a 308 to it (`next.config.js`). The post-Checkout page that waits for the webhook. The plan panel on `/account` with **Manage subscription**, `PlusGate`, and the photo and history notes |

**Live-key guard.** A live key (`sk_live_`, `rk_live_`) is refused unless `NODE_ENV=production` **and** `STRIPE_ALLOW_LIVE=1`. `npm run dev`, `npm test` and `npm run preview` (a production build, but without the flag) never build a Stripe client with a live key. Checkout, the portal and webhooks answer "billing isn't set up", and the server log says why. A key that doesn't match `STRIPE_MODE` is refused the same way ("STRIPE_MODE=live but the secret key is a test key. Billing is off until they match."). With no Stripe settings at all, the site works and the upgrade buttons say billing isn't set up. A subscription made in the other mode counts for nothing, and while billing is off an explicit `STRIPE_MODE` still decides which mode that is, so a live site with a broken key never honours a test subscription.

**Gating a Plus feature.** The week planner and the plan contaminant check are marked `// PLUS-GATE: weekPlanner` and `// PLUS-GATE: planContaminants`. Wrap each one like this:

```tsx
// UI: one line
import PlusGate from '@/components/billing/PlusGate';
<PlusGate feature="weekPlanner"><WeekPlanner /></PlusGate>

// API: 401 when signed out, 403 { code: 'plus_required' } on free
import { plusRoute } from '@/lib/billing/server';
export const POST = plusRoute('weekPlanner', async (request, { userId }) => Response.json({}));
```

A server component can call `pageHasFeature('weekPlanner')`, and client code can use `usePlus().has('weekPlanner')`.

### Limits, and why

| | Free | Trial (14 days) | Plus |
|---|---|---|---|
| AI recipe reads (photos, and unsure pasted text) | – | – | **100 a month and 20 a day** (paid, `active` only; at most 3 a minute) |
| Photo checks (Rekognition), refused photos included | – | – | **20 a day** |
| Saved plans and recipes shown | newest **5** of each | all | all |
| Week planner, plan contaminant check | – | ✓ | ✓ |
| Pasted-text recipes (built-in reader), food pages, meters, one-day planner, export | ✓ | ✓ | ✓ |

- **AI is for paid Plus only (2026-11-20).** Every AI read costs money, so free, trial and signed-out never reach Bedrock. On Gemma 3 27B a read is a fraction of a cent ([BEDROCK_SETUP.md](BEDROCK_SETUP.md)); even at the old worst case (Sonnet, about $0.027 a photo) 100 reads cost $2.70, against at least $3.17 net revenue per payer.
  - **Photos:** signed out is a 401 `sign_in_required`; free or trial a 403 `plus_required` whose message names Plus and whose `details.upgradeUrl` is `/pricing`. The check runs before the photo's bytes are read, so a refused upload costs nothing.
  - **Pasted text:** the built-in reader runs for everyone, at $0. When it's sure, no account is even looked up. When it's unsure, paid Plus gets an AI read (counted); everyone else gets the built-in read back with `aiNote` ("may be missing or misread", and a link to `/pricing`). No request field, query or header can pick the AI path.
  - **Plus with a payment problem** (`past_due` in its 3-day grace, a stale period, Stripe `trialing`) keeps the other Plus features, but AI is off and the page points at Manage subscription. `unpaid`, `canceled`, `incomplete`, `incomplete_expired` and `paused` lose Plus and AI together (back to the app trial if it's still running, else free).
  - **Cancelling** keeps AI until the paid period ends (`cancel_at`, or the period end when `cancel_at_period_end` is set) and not a moment longer, even if the `deleted` webhook is late. Subscribing again restores it as soon as the webhook arrives.
  - The $5/day global cap ([DECISIONS.md](DECISIONS.md)), the per-IP limits (10 a minute, 50 a day) and the budget kill switch stay as backstops. At the daily cap a photo is a 503 `ai_busy`, and unsure text falls back to the built-in read with a note.
- **Hard caps (2026-12-23).** Every cap is per account and answered on the server before any AI or photo-check call (`lib/billing/ai-gate.ts`, `lib/billing/quota.ts`, `lib/billing/recipe-reads.ts`):
  - **100 a UTC month** (`AI_READ_LIMITS.plus.limit`; yearly subscribers too) and **20 a UTC day** (`perDay`). A photo past the month is a 403 `ai_quota`, past the day a 429 `ai_quota_daily`, both with `details.resetsAt`; unsure text gets the built-in read with `aiNote` `ai_quota` / `ai_quota_daily`.
  - **3 in any minute** (`AI_BURST_LIMIT`), a rolling window (the last 3 read times in one item, `RL#ai-burst#<hash>` / `RECENT`, updated with compare-and-set) in the shared store, so it holds across Lambda instances: a 429 `ai_burst` with `Retry-After`; unsure text falls back with `aiNote` `ai_burst`. A refused read is given back to the month and the day.
  - **20 photo checks a UTC day** (`PHOTO_CHECKS_PER_DAY`, `USAGE#photo-check#<yyyy-mm-dd>`), taken before the photo is read and kept even when Rekognition refuses it (only an upload that never reached the check gives it back). Past it, a 429 `photo_checks_daily`. Without it, a refused photo (which gives its AI read back) could be sent all day.
  - **Heavy-use email.** Past the recommended level (`AI_READ_RECOMMENDED`: more than 50 in a UTC month or 10 in a UTC day) the owner gets one email per account per month and per day through the account-notices SNS topic (`lib/billing/heavy-use.ts`). It's sent only once the read is final (kept: a successful read, or one the model turned down; never one given back), awaited before the response because Lambda freezes un-awaited work, cut off at 2 s, published with one SNS attempt (no retry duplicates), never fails the read and never logs the address. Marker items `USAGE#notice#heavy-month#<yyyy-mm>` / `heavy-day#<yyyy-mm-dd>`, written "if not exists", keep it to one.
- **How reads are counted.** A read reserves one unit with an atomic increment before the model is called, so parallel requests can't overshoot. It gives the read back if the upload was bad or the model was busy, slow or down. A read the model turned down (not food, refused, a reply that isn't a recipe) still counts, because that call was paid for and could otherwise be repeated for free. A photo the moderation check refused is given back: it never reached the model, and the check can be wrong about food (repeat uploads still meet the per-IP AI limit). A plan refusal (401/403) is never counted.
  - Months are **UTC calendar months** for everyone, resetting at 00:00 UTC on the 1st. A counter then means the same thing on every server, and the reset date is one fact the UI can show.
  - Days are UTC days too, resetting at 00:00 UTC. The counters are `USAGE#photo#plus#yyyy-mm` and `USAGE#photo#plus#yyyy-mm-dd` (the name predates text reads). The old `free#…` and `trial` counters are no longer used and expire with their TTL.
- **History.** Free accounts list and reopen only their newest 5 plans and 5 recipes. Older rows are **kept, not deleted**: they come back with Plus and are always in the export. Viewed foods are never limited. The existing 500-per-kind abuse cap still applies to everyone.

## 6. Fees (what a subscriber nets you)

Fees are 2.9% + 30¢ per card payment, plus 0.7% Stripe Billing, plus 0.5% Stripe Tax once you collect tax. The figures come from `AWS_HOSTING_DESIGN.md` §4.3.

| | Monthly $5.99 | Annual $39.99 |
|---|---|---|
| Card fee | $0.47 | $1.46/yr |
| Billing 0.7% | $0.04 | $0.28/yr |
| **Net** | **≈ $5.44/mo** | **≈ $38.25/yr (≈ $3.19/mo)** |

International cards add 1.5% and currency conversion adds 1%. Disputes cost $15 each.

## 7. Testing locally (no real money)

**Without Stripe at all.** `npm test` covers:
- the entitlement rules and trial dates
- quota counting: 100 a month and 20 a day with UTC rollover, 20 photo checks a day, on both store backends (`quota.test.ts`)
- the caps end to end through `POST /api/recipes/parse` on both backends: the daily and monthly caps, 3 a minute per account, 20 photo checks a day with refused photos, and the heavy-use email sent exactly once per level and period, never for non-Plus, and never blocking the read (`ai-caps.test.ts`)
- the pricing page's numbers, derived from the constants, and the `/plus` redirect (`pricing.test.ts`)
- who reaches AI: every role (signed out, free, trial, Plus active, canceled, past_due, unpaid, Stripe trialing, stale) against a photo, an unsure paste and a sure paste, with a spy provider that proves AI is never called without paid Plus (`lib/billing/recipe-reads.test.ts`), and a source check that nothing else calls the provider (`gate-wiring.test.ts`)
- history limits and account deletion
- the live-key guard
- Checkout and portal requests, against an in-memory fake client
- the webhook, with fixture events signed using Stripe's documented scheme (`t=<time>,v1=<HMAC-SHA256 of "<time>.<body>">`) and verified by the real SDK

To see an upgrade in a running app without Stripe, deliver a signed fixture to `postWebhook` against your local database, as `lib/billing/webhook.test.ts` does.

**Against stripe-mock, on local production servers (no Stripe account, no network).** `scripts/billing-e2e/run.mjs` runs the whole flow through the real routes of a production build:

```bash
cd food-nutrition-app
npm run build
docker run --rm -d --name stripe-mock -p 12111:12111 stripe/stripe-mock
node --import ./lib/testing/register.mjs scripts/billing-e2e/run.mjs     # 70 checks; exit 1 on any failure
docker stop stripe-mock
```

It starts three servers on one scratch user store: the site on :3840 (test mode, `AI_PROVIDER=mock`), the webhook Lambda as the stack runs it on :3841 (`APP_ROLE=stripe-webhook`, `NODE_ENV=production`, no `AUTH_SECRET`), and a live-mode site whose live key is refused on :3842. Every Stripe call goes to `scripts/billing-e2e/stateful-stripe-mock.mjs`, which first forwards it to stripe-mock (so a parameter Stripe's API spec doesn't accept fails the run) and then answers from state the script sets (stripe-mock alone is stateless, so it can't show a subscription going `past_due`). Webhook events are signed locally with the SDK's `generateTestHeaderString`. It covers Checkout for trial and free accounts (monthly, yearly, prices by lookup key), 401 signed out, subscribers sent to the portal, every webhook event type and status, the paid-AI gate through `POST /api/recipes/parse`, the portal, deletion with Stripe failing, and the webhook role's 404s and readiness probe.

The hook that makes this possible is `STRIPE_TEST_API_BASE=http://localhost:<port>`: the SDK calls that address instead of api.stripe.com. It is honoured only in test mode and only for a loopback address, and refused (billing off, with an owner message) in live mode, with `STRIPE_ALLOW_LIVE` set, or on AWS Lambda. Use a key like `sk_test_abc123` with stripe-mock: it rejects keys with underscores after the prefix.

**In the Stripe sandbox** (never with live keys):

1. In the sandbox, do §4 steps 1–2: the product with both prices, and the Customer Portal settings.
2. In `food-nutrition-app/.env.local`:
   - set `STRIPE_MODE=test`
   - fill in `STRIPE_TEST_SECRET_KEY` (`sk_test_…` or `rk_test_…`). `STRIPE_TEST_PRICE_PLUS_MONTHLY` and `STRIPE_TEST_PRICE_PLUS_ANNUAL` are optional: without them the prices are found by their lookup keys
   - leave `STRIPE_ALLOW_LIVE` unset

   The live `STRIPE_*` values can stay: test mode ignores them, and they'd be refused anyway.
3. Install the Stripe CLI (`brew install stripe/stripe-cli/stripe`), run `stripe login`, then:
   ```bash
   stripe listen --forward-to localhost:3000/api/stripe/webhook \
     --events checkout.session.completed,customer.subscription.created,customer.subscription.updated,customer.subscription.deleted,invoice.paid,invoice.payment_failed
   ```
   Copy the `whsec_…` it prints into `STRIPE_TEST_WEBHOOK_SECRET`. Then start the app on port 3000 (`npm run dev`) in another terminal.
4. Sign in at <http://localhost:3000/account/sign-in>. The sign-in link prints in the app's terminal. `/account` shows the 14-day trial.
5. Open `/pricing`, pick monthly or yearly, and press **Get Plus**. Pay on Stripe's page with a test card, using any future expiry date, any CVC and any postcode:

   | Card | What happens |
   |---|---|
   | `4242 4242 4242 4242` | Succeeds |
   | `4000 0025 0000 3155` | Asks for 3D Secure; complete it to succeed |
   | `4000 0000 0000 9995` | Declined at Checkout (insufficient funds) |
   | `4000 0000 0000 0341` | Attaches, then fails on the next charge. Use it with a test clock to see `past_due`, the card warning and the 3-day grace |

6. You land on `/plus/welcome`, which changes to "Welcome to Plus" when the webhook arrives (watch the `stripe listen` output). `/account` then shows Plus, the renewal date and **Manage subscription**.
7. **Manage subscription** opens the portal. Switch between monthly and yearly, cancel (the account page then says when Plus ends), or update the card. Each change comes back through `customer.subscription.updated`.
8. **Deletion.** Delete the account on `/account`. The subscription is cancelled in the sandbox first; check Dashboard → Subscriptions. To see deletion refuse with a clear message, repeat with a subscribed account after changing `STRIPE_TEST_SECRET_KEY` to an invalid test key.
9. **Time travel.** Create a subscription on a **test clock** (Dashboard → Billing → Test clocks) to fast-forward renewals and failed-payment retries. `stripe trigger customer.subscription.deleted` and similar commands send synthetic events. Those belong to new test customers, so the app acknowledges and ignores them unless the customer is one of yours.

> **Live keys stay safe on a laptop.** Even with `STRIPE_MODE=live` and live keys in `.env.local`, the app refuses them unless `NODE_ENV=production` and `STRIPE_ALLOW_LIVE=1`. So `npm run dev` and `npm run preview` can't charge a real card. Set `STRIPE_ALLOW_LIVE=1` only on the production server, from the secret store.

## 8. Prerequisite: sign-in

A subscription has to belong to a person, and today the app has no accounts (everything lives in the browser). Before Checkout can be built, we need at least:
- sign-in
- a user record holding `stripeCustomerId` and subscription state
- server-side checks on Plus-only API routes

**Update: decided and built.** Accounts use **Better Auth with passwordless email links** (see [ACCOUNTS.md](ACCOUNTS.md)), and users live in `lib/user-store` (SQLite locally, DynamoDB on AWS). The plan record with `stripeCustomerId` and subscription state lives there too (§5), and account deletion cancels the subscription first. The rest of this section is the original reasoning.

The AWS design proposes **Amazon Cognito** for production. For a laptop-testable first version, an email-link sign-in behind an interface that Cognito can replace later is the simplest path. **Decision pending.**

## 9. Open decisions

1. ~~**What Plus unlocks first.**~~ Decided 2026-11-14 ([DECISIONS.md](DECISIONS.md)): AI photo quota, unlimited history, week planner + grocery list, and a whole-plan contaminant check. Price stays $5.99/month or $39.99/year.
2. ~~**Trial.**~~ Decided 2026-11-14: a 14-day no-card "reverse trial" with capped AI.
3. ~~**Sign-in method** (§8).~~ Decided: Better Auth email links.
4. **Managed Payments** later, if you'd rather Stripe handle global tax as merchant of record.
5. **EU/UK VAT** before selling there (AWS design §3.6): restrict Checkout to US/CA, register for VAT OSS, or use Managed Payments.

## 10. Go-live checklist (what the owner sets up)

Also follow Stripe's [go-live checklist](https://docs.stripe.com/get-started/checklist/go-live).

**Already in place (nothing to do):**
- The app: Checkout, portal, webhook, the paid-AI gate, deletion, the live-key guard (§5), verified end to end against stripe-mock (§7).
- The stack (`docs/aws/infra-example/cdk`): `STRIPE_MODE=live` on prod and `test` on dev; the webhook Lambda (`APP_ROLE=stripe-webhook`, public function URL, only the Stripe secrets and the table); CloudFront routing `/api/stripe/webhook` to it; both functions reading `/nutrition-dictionary/<stage>/stripe/secret-key`, and the webhook function also `/stripe/webhook-secret`, from SSM at cold start (with the IAM grant); the `StripeWebhookEndpoint` output; a `WebhookErrors` alarm. The image sets `NODE_ENV=production`.
- Prices: none to configure in AWS. The app finds them by lookup key (§4 step 1).

**1. One change to the stack, before the first live deploy.** The live-key guard needs `STRIPE_ALLOW_LIVE=1` next to the live key, and the stack doesn't set it, so prod billing would stay off ("Stripe live keys are refused here" in the log; upgrade buttons say billing isn't set up). In `docs/aws/infra-example/cdk/lib/nutrition-dictionary-stack.ts`, in **both** the `Web` and the `StripeWebhook` function's `environment`, right after `STRIPE_MODE: stripeMode,`:

```ts
        // The live-key guard (lib/billing/stripe-config.ts): live keys only with this flag, prod only.
        ...(isProd ? { STRIPE_ALLOW_LIVE: '1' } : {}),
```

Dev needs nothing: it runs in test mode, which never needs the flag.

**2. In Stripe (live mode; sandbox first for dev, §4):**
1. Product "NutritionDictionary Plus" with two recurring prices: $5.99/month, lookup key **`plus_monthly`**; $39.99/year, lookup key **`plus_annual`**.
2. Customer portal (§4 step 2): card updates, invoices, cancel at period end, switching between the two prices; privacy and terms links.
3. Revenue recovery (§4 step 3): Smart Retries, failed-payment emails; after the last retry, cancel the subscription.
4. Webhook endpoint **`https://nutritiondictionary.com/api/stripe/webhook`** (dev: `https://dev.nutritiondictionary.com/api/stripe/webhook` in the sandbox) with the six events: `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`. Copy its signing secret.
5. A restricted key (`rk_live_…`): Customers write, Checkout Sessions write, Customer portal write, Subscriptions write, Prices read.
6. Optional: "Limit customers to one subscription" (§4 step 9), branding, tax threshold monitoring.

**3. In AWS SSM (the prod account; SecureString; `--overwrite` to change one):**

| Parameter | Value | Read by |
|---|---|---|
| `/nutrition-dictionary/prod/stripe/secret-key` | the restricted key, `rk_live_…` (or `sk_live_…`) | both functions, as `STRIPE_SECRET_KEY` |
| `/nutrition-dictionary/prod/stripe/webhook-secret` | the live endpoint's signing secret, `whsec_…` | the webhook function, as `STRIPE_WEBHOOK_SECRET` |

For dev, the same two names under `/nutrition-dictionary/dev/` with the sandbox `rk_test_…`/`sk_test_…` key and the sandbox endpoint's `whsec_…` (they become `STRIPE_TEST_*`).

```bash
aws ssm put-parameter --profile nd-prod --type SecureString --name /nutrition-dictionary/prod/stripe/secret-key     --value 'rk_live_…'
aws ssm put-parameter --profile nd-prod --type SecureString --name /nutrition-dictionary/prod/stripe/webhook-secret --value 'whsec_…'
```

No other variables are needed. Optional ones the stack doesn't set: `STRIPE_PORTAL_CONFIGURATION_ID` (only for a portal configuration other than the default) and `STRIPE_PRICE_PLUS_MONTHLY/ANNUAL` (only to override the lookup keys). Never set `STRIPE_TEST_API_BASE` on a server; it's refused there anyway.

**4. Deploy and check:**
1. Deploy the stack (it rebuilds the image with the webhook fixes). If the parameters were created after the last deploy, start fresh Lambdas: `aws lambda update-function-configuration --function-name <fn> --description "secrets $(date +%s)"` for both functions.
2. The web log at cold start says `[secrets] loaded … STRIPE_SECRET_KEY`, and there's no `billing-config` error. `/pricing` shows working upgrade buttons.
3. Buy monthly with a real card. The webhook log (`StripeWebhookLogs`) shows `billing.webhook` lines with `outcome: applied`; `/account` shows Plus and its renewal date; a recipe photo is read. In Stripe, Developers → Webhooks shows 200s.
4. Manage subscription opens the portal; switch to yearly and back; cancel (the account says when Plus ends). Refund the payment in Stripe.
5. Receipts arrive, and the portal's links point at `nutritiondictionary.com`.
