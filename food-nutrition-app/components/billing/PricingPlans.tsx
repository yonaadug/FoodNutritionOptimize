'use client';

import IntentLink from '@/components/ui/IntentLink';
import { useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cardVariants } from '@/components/ui/card';
import Icon from '@/components/ui/Icon';
import { Meter } from '@/components/ui/meter';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { signInPath } from '@/lib/auth/next-path';
import { FREE_HISTORY_LIMIT, PRICES, TRIAL_DAYS, type Interval } from '@/lib/billing/entitlements';
import { ALWAYS_FREE, FEATURE_COPY, FEATURE_ORDER } from '@/lib/billing/features';
import { AI_ALLOWANCE, priceLine, YEARLY_LABEL } from '@/lib/billing/pricing';
import type { PlanSummary } from '@/lib/billing/types';
import { cn } from '@/lib/utils';
import { ManageSubscriptionButton, planDate } from './PlanSection';
import { startCheckout, usePlus } from './usePlus';

/**
 * The two plans on /pricing, Free and Plus, with the monthly/yearly switch and the one
 * button that fits this person: signed out, start the free trial; free or trial, Get Plus
 * (Stripe Checkout); Plus, Manage subscription and this month's AI reads.
 */

/**
 * Subscription statuses that still hold a subscription open. Checkout answers these with
 * the Customer Portal instead of a second subscription (STILL_OPEN in
 * lib/billing/checkout.ts), so the page offers Manage subscription for them too.
 */
const OPEN_STATUSES = new Set(['active', 'trialing', 'past_due', 'unpaid', 'incomplete', 'paused']);

/** Already subscribed, or a subscription with a payment to fix: Manage subscription, not Get Plus. */
export function hasOpenSubscription(plan: PlanSummary | null | undefined): boolean {
    if (!plan) return false;
    if (plan.plan === 'plus') return true;
    return Boolean(plan.hasBillingAccount && plan.subscription && OPEN_STATUSES.has(plan.subscription.status));
}

const CARD = cn(cardVariants(), 'relative gap-5 px-6 py-7 md:px-7');
const LIST = 'flex flex-col gap-3 text-[15px]';

function Included({ children }: { children: React.ReactNode }) {
    return (
        <li className="flex items-start gap-2.5">
            <Icon name="check" size={16} className="mt-1 flex-none text-success" />
            <span>{children}</span>
        </li>
    );
}

function Price({ price, per }: { price: string; per: string }) {
    return (
        <p className="flex items-baseline gap-2">
            <span className="font-heading text-5xl leading-none font-semibold tracking-[-0.02em] tabular-nums">{price}</span>
            <span className="font-semibold text-muted-foreground">/ {per}</span>
        </p>
    );
}

function YourPlan({ label = 'Your plan' }: { label?: string }) {
    return <Badge className="absolute top-6 right-6" data-testid="your-plan">{label}</Badge>;
}

/** Plus with AI on: this month's and today's reads, and when they reset. */
function PlusUsage({ plan }: { plan: PlanSummary }) {
    const reads = plan.aiReads;
    if (!plan.features.aiReads) {
        return (
            <Alert variant="warning" role="status">
                <Icon name="alert" />
                <AlertDescription className="text-foreground">
                    AI reads are paused until your subscription is active and paid again. Manage subscription shows what&apos;s needed.
                </AlertDescription>
            </Alert>
        );
    }
    const monthDone = reads.remaining <= 0;
    const dayDone = !monthDone && Boolean(reads.today && reads.today.remaining <= 0);
    // The bar shows whichever count is the one stopping reads: today's at the daily cap, else the month's.
    const [used, limit] = dayDone ? [reads.today.used, reads.today.limit] : [reads.used, reads.limit];
    const fill = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
    return (
        <div className="flex flex-col gap-2 rounded-lg border border-border bg-surface-2 px-4 py-3.5" data-testid="pricing-usage">
            <p className="text-[13px] font-bold text-subtle-foreground">Your AI recipe reads</p>
            <p className="font-semibold tabular-nums">
                {reads.used} of {reads.limit} this month <span className="font-normal text-muted-foreground">(resets {planDate(reads.resetsAt, false)})</span>
                {reads.today && <> · {reads.today.used} of {reads.today.limit} today <span className="font-normal text-muted-foreground">(resets at midnight UTC)</span></>}
            </p>
            <Meter value={fill} className="h-2" data-testid="pricing-usage-meter" data-fill={fill} />
            {(monthDone || dayDone) && (
                <p className="text-sm text-muted-foreground" role="status" data-testid="pricing-usage-cap">
                    {monthDone
                        ? `You've used this month's ${reads.limit} AI reads. They start again on ${planDate(reads.resetsAt, false)}.`
                        : `You've used today's ${reads.today.limit} AI reads. More at midnight UTC. Pasted recipes are still read by our built-in reader.`}
                </p>
            )}
        </div>
    );
}

export default function PricingPlans({ initial, signedIn: signedInOnServer, billingAvailable }: {
    initial: PlanSummary | null;
    signedIn: boolean;
    billingAvailable: boolean;
}) {
    const live = usePlus();
    const plan = live.plan ?? initial;
    const signedIn = live.loading ? signedInOnServer : live.signedIn;
    const [interval, setPeriod] = useState<Interval>(plan?.subscription?.interval ?? 'year');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const subscribe = async () => {
        setBusy(true);
        setError('');
        try {
            await startCheckout(interval);
        } catch (e) {
            setError((e as Error).message);
            setBusy(false);
        }
    };

    const sub = plan?.subscription;
    const isPlus = signedIn && plan?.plan === 'plus';
    const subscribed = signedIn && hasOpenSubscription(plan);
    // A subscriber sees the price they pay; everyone else the one they picked.
    const shown = priceLine(isPlus && sub?.interval ? sub.interval : interval);
    const price = PRICES[interval];

    let action: React.ReactNode;
    let status: React.ReactNode = null;
    if (!signedIn) {
        action = <Button asChild size="lg" className="w-full sm:w-auto"><IntentLink href={signInPath('/pricing')}>Start your free trial</IntentLink></Button>;
        status = `New accounts get ${TRIAL_DAYS} days of Plus free, with no card. AI recipe reading starts when you subscribe.`;
    } else if (isPlus) {
        action = <ManageSubscriptionButton primary />;
        status = sub?.paymentProblem && plan?.hasBillingAccount
            ? 'Your last payment didn\'t go through. Update your card under Manage subscription to keep Plus.'
            : sub?.currentPeriodEnd
            ? sub.cancelAtPeriodEnd ? `You have Plus until ${planDate(sub.currentPeriodEnd)}.` : `You have Plus. It renews on ${planDate(sub.currentPeriodEnd)}.`
            : 'You have Plus.';
    } else if (subscribed) {
        // A subscription that no longer gives Plus but is still open (a payment to fix):
        // checkout would only open the portal, so say so and offer it directly.
        action = <ManageSubscriptionButton primary />;
        status = 'Your Plus subscription needs attention. Open Manage subscription to update your card.';
    } else if (!billingAvailable) {
        action = <Button type="button" size="lg" disabled>Get Plus</Button>;
        status = 'Billing isn\'t set up on this site yet, so upgrades are off.';
    } else {
        action = (
            <Button type="button" size="lg" className="w-full sm:w-auto" onClick={subscribe} disabled={busy} data-testid="subscribe">
                {busy ? 'Opening checkout…' : `Get Plus for ${price.label} a ${price.per}`}
            </Button>
        );
        if (plan?.plan === 'trial') status = `Your trial has ${plan.trial.daysLeft} ${plan.trial.daysLeft === 1 ? 'day' : 'days'} left. Subscribing starts billing today and turns on AI recipe reading.`;
        else if (plan?.hasBillingAccount) status = 'Welcome back. Checkout is on Stripe, and you can cancel any time.';
        else status = 'Checkout is on Stripe. Cancel any time from your account.';
    }

    const current = signedIn ? plan?.plan ?? null : null;

    return (
        <section aria-labelledby="plans-title" className="flex flex-col items-center gap-6" data-testid="pricing-plans" data-plan={current ?? 'signed-out'}>
            <h2 id="plans-title" className="sr-only">Plans</h2>
            {!subscribed && (
                <ToggleGroup type="single" value={interval} onValueChange={v => { if (v) setPeriod(v as Interval); }} aria-label="Billing period">
                    <ToggleGroupItem value="month" className="h-11 px-4">Monthly</ToggleGroupItem>
                    <ToggleGroupItem value="year" className="h-11 px-4">{YEARLY_LABEL}</ToggleGroupItem>
                </ToggleGroup>
            )}

            <div className="grid w-full items-stretch gap-5 md:grid-cols-2">
                <div className={CARD} data-testid="plan-free">
                    {current === 'free' && <YourPlan />}
                    <div className="flex flex-col gap-1.5">
                        <h3 className="text-2xl">Free</h3>
                        <p className="text-[15px] text-muted-foreground">Look up foods and plan a day, for good.</p>
                    </div>
                    <div className="flex flex-col gap-1">
                        <Price price="$0" per="forever" />
                        <p className="text-sm text-subtle-foreground">No card. Most of it works without an account.</p>
                    </div>
                    <ul className={LIST}>
                        {ALWAYS_FREE.map(item => <Included key={item}>{item}</Included>)}
                        <Included>With a free account, your newest {FREE_HISTORY_LIMIT} plans and recipes on every device</Included>
                    </ul>
                    {current === 'trial' && (
                        <p className="mt-auto text-sm text-subtle-foreground">Where your account goes when the trial ends, unless you subscribe. Nothing you saved is deleted.</p>
                    )}
                </div>

                <div className={cn(CARD, 'border-primary/50')} data-testid="plan-plus">
                    {current === 'plus' && <YourPlan />}
                    {current === 'trial' && <YourPlan label="Your trial" />}
                    <div className="flex flex-col gap-1.5">
                        <h3 className="text-2xl">Plus</h3>
                        <p className="text-[15px] text-muted-foreground">Plan your whole week, and let AI read your recipes.</p>
                    </div>
                    <div className="flex flex-col gap-1">
                        <Price price={shown.price} per={shown.per} />
                        <p className="text-sm text-subtle-foreground" data-testid="price-detail">{shown.detail}</p>
                    </div>
                    <ul className={LIST}>
                        <Included>Everything in Free</Included>
                        {FEATURE_ORDER.map(f => (
                            <Included key={f}>
                                <span className="font-semibold">{FEATURE_COPY[f].name}</span>
                                {f === 'aiReads' && <span className="text-muted-foreground">: {AI_ALLOWANCE.toLowerCase()}, not in the trial</span>}
                            </Included>
                        ))}
                    </ul>
                    <div className="mt-auto flex flex-col gap-3">
                        {isPlus && plan && <PlusUsage plan={plan} />}
                        <div className="flex flex-wrap gap-3">{action}</div>
                        {status && <p className="text-sm text-muted-foreground" role="status">{status}</p>}
                        {error && <p className="text-sm text-danger" role="alert">{error}</p>}
                    </div>
                </div>
            </div>
        </section>
    );
}
