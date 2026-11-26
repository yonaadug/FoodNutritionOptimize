# Owner decisions

Decisions the owner made, newest first. Agents and docs follow these; change them here first.

## 2026-11-25

**New-account emails to the owner**
- Every new account on the live site sends the owner one email: the person's address, how they signed up (email link or Google) and the time (UTC). Dev sends none.
- It goes through its own SNS topic (`Signups`, prod only) subscribed to the alert address, so the owner can unsubscribe from these alone. The address never goes to the logs, and a failed or slow notice (2 s limit) never blocks the sign-up.
- The privacy page says so (version 2026-11-25-draft), and lists Amazon SNS as a processor.

## 2026-11-20

**AI is paid Plus only** ([STRIPE_PLAN.md](STRIPE_PLAN.md) "Limits")
- Every feature that calls Bedrock needs an **active, paid Plus subscription**. Today that's reading a recipe photo, and reading a pasted recipe the built-in reader is unsure of. Signed-out visitors, free accounts and trial accounts never reach Bedrock.
- **The 14-day trial keeps the other Plus features** (the week planner, the whole-plan contaminant check, all saved plans) **but has no AI reads.** This replaces "capped AI" in the trial below.
- **Plus gets 50 AI reads a month** (UTC months), photos and unsure pasted text together. It's a cost cap; the per-IP limits, the daily AI budget and the kill switch stay as backstops.
- **Pasted text stays free for everyone.** The built-in reader always runs. When it's unsure, Plus gets an AI read; everyone else gets the built-in read with a note that it may be incomplete and that Plus can read it with AI. Nothing the browser sends can choose the AI path.
- **Paid means Stripe says `active`, right now.** The plan comes only from the entitlement record, which only the signature-verified Stripe webhook writes. AI stops at once on `past_due` (even inside Plus's 3-day card-retry grace, which still keeps the other Plus features), `unpaid`, `canceled`, `incomplete`, `incomplete_expired`, `paused` and Stripe-side `trialing` (nothing paid yet). It also stops past a cancel date, more than 2 days after the end of the last period Stripe reported (a missed renewal webhook fails closed), and for a subscription made in the other Stripe mode (a test-mode subscription on a live site). Cancelling at the period end keeps AI until that date, since it's paid for.
- **Checks happen before any cost.** A photo from someone without paid Plus is refused (401 `sign_in_required`, or 403 `plus_required` naming Plus and linking to `/plus`) before its bytes are read. A sure pasted recipe never looks up an account.
- Uploaded images must be recipes or food. Nudity, sexual and other unexpected content is rejected, and text inside images or pastes is treated as data, never as instructions (the image-safety work in `lib/ai`).

**Privacy, abuse and cost** (choices made while carrying out the owner's request; change them here)
- **Photos are checked by Amazon Rekognition before any AI read** (about $0.001 a photo), and refused if the check fails or can't run ([IMAGE_SAFETY.md](IMAGE_SAFETY.md)). The AWS accounts must be opted out of AI-service content use (AWS Organizations AI services opt-out policy) before this ships, because the privacy page says so.
- **Each person's data is reachable only through their own session.** Another account's item answers exactly like a missing one (404). History saves accept only the kinds the site uses (food, recipe, plan, week-plan), so one account can't grow its storage without bound.
- **Security headers on every response**, with `'unsafe-inline'` scripts kept so pages can stay prerendered (cheaper); a test forbids new raw-HTML sinks instead.
- **Public routes have per-IP limits held in memory** (no database cost for anonymous traffic); account routes keep the shared store-backed limits. Recipe reading also refuses cross-site requests and allows 30 per IP a minute; only AI reads count against the stricter AI limit.
- **The Stripe webhook's own function answers only the webhook** (everything else is a 404), since its URL skips CloudFront and the firewall.
- **Logs are kept 14 days in prod and 7 in dev**; errors are logged as name, scrubbed message and code location only. The import worker is a disconnected placeholder with no AI permissions.

## 2026-11-14

**Name and domain**
- The product is **NutritionDictionary**, at **nutritiondictionary.com** ([aws/DOMAIN.md](aws/DOMAIN.md)).
- Register it at **Porkbun** ($11.81/yr) and point its nameservers at Route 53.

**Recipe AI** (being built)
- Pasted text goes through the built-in reader first, and AI is used only when the reader is unsure.
- Since 2026-11-15: Google Gemma 3 27B on Bedrock reads photos and unsure text, and Amazon Nova Lite v1 is the fallback when Gemma errors, times out or fails validation. No escalation model, and no Claude ([research/CHEAPER_MODELS.md](research/CHEAPER_MODELS.md)). The code keeps Claude support, so switching back is settings and IAM.
- Before that (2026-11-14): Claude Haiku 5.5 by default, Sonnet 5.5 for plated food and failed reads, Amazon Nova 2 Lite while the account's Claude quota was 0.

**Plus** ([STRIPE_PLAN.md](STRIPE_PLAN.md))
- **Unlocks:**
  - a monthly AI photo quota (since 2026-11-20: AI recipe reading, for paid Plus only)
  - unlimited saved plans and recipes on every device
  - a week planner with a grocery list
  - a contaminant check across a whole plan
- **Always free:** food pages, contaminant meters, the one-day planner, pasted-text recipes, data export.
- **Trial:** every new account gets a 14-day "reverse trial" with no card and capped AI. *(Since 2026-11-20 the trial has no AI reads; see above.)*
- **Price:** $5.99/month or $39.99/year.

**AWS** ([aws/AWS_HOSTING_DESIGN.md](aws/AWS_HOSTING_DESIGN.md))
- Separate **dev and prod accounts** in one AWS Organization, in us-east-1.
- **Budget alerts:** $10/month for prod, $5 for dev. Email at 80% and 100%; at 150% the kill switch turns AI off (the site stays up).
- **AI daily cap:** $5.
- **Firewall:** the CloudFront flat-rate Free plan's built-in firewall. Revisit at about 6,000 monthly users.
- **Bot check:** no Turnstile at launch; add it only if abuse appears.
- **Deploys:** GitHub Actions with OIDC (no stored AWS keys). Dev deploys on every push to main; prod deploys only after the owner approves in GitHub.
- **Alerts** go to the owner's usual email, set as a private deploy-time setting and never committed.
- **Dev alarms don't email** (2026-11-15). They still show in the dev console, but testing trips them. Dev's budget alerts still email.
- **One entry per food** (2026-11-16). When Foundation and SR Legacy describe the exact same food, only Foundation shows; its missing values come from the SR entry (marked †), and a value neither has stays empty. Honeycrisp and golden delicious apples stay separate foods despite sharing USDA's NDB number; raw portabella stays linked to grilled portabella.

**Sign-in and email** ([ACCOUNTS.md](ACCOUNTS.md))
- **Sign-in:** email links **and Google** at launch. The owner creates the Google OAuth app.
- **Sender:** no-reply@nutritiondictionary.com.
- **Sessions:** 30 days, renewed on use. Sign-in links expire after 15 minutes.
- **Cognito:** remove it from the AWS example.

**Data**
- **Retention:** uploaded photos deleted after 1 day, logs kept 14 days, DynamoDB backups (point-in-time recovery) 35 days. The privacy policy must say a deleted account leaves backups within 35 days. *(Today photos aren't stored at all: they go straight to Bedrock. The 1-day S3 rule covers the planned import queue.)*
- **Access:** worldwide, so the privacy policy covers EU/UK users (GDPR) too.

**Launch**
- **Everything at once,** including accounts and photo AI (owner's choice; the safer staged option was declined).
- **Still required before launch:**
  - a privacy policy and terms, ideally reviewed by a lawyer (health-data laws such as Washington's My Health My Data Act apply)
  - the Google OAuth consent screen
  - SES production access
  - the Bedrock quota increase
