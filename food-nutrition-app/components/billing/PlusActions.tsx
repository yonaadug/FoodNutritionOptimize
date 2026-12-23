'use client';

import IntentLink from '@/components/ui/IntentLink';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { cardVariants } from '@/components/ui/card';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { signInPath } from '@/lib/auth/next-path';
import { PRICES, TRIAL_DAYS, type Interval } from '@/lib/billing/entitlements';
import type { PlanSummary } from '@/lib/billing/types';
import { cn } from '@/lib/utils';
import { ManageSubscriptionButton, planDate } from './PlanSection';
import { startCheckout, usePlus } from './usePlus';

const SAVING = Math.round((1 - PRICES.year.amount / (PRICES.month.amount * 12)) * 100);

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

/** The price, the monthly/yearly choice and the one button that fits this person's plan. */
export default function PlusActions({ initial, signedIn: signedInOnServer, billingAvailable }: {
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
    const price = PRICES[interval];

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
    const subscribed = signedIn && hasOpenSubscription(plan);
    let action: React.ReactNode;
    let status: string | null = null;
    if (!signedIn) {
        action = <Button asChild size="lg"><IntentLink href={signInPath('/plus')}>Sign in to start your free trial</IntentLink></Button>;
        status = `New accounts get ${TRIAL_DAYS} days of Plus free, with no card. AI recipe reading starts when you subscribe.`;
    } else if (plan?.plan === 'plus') {
        action = <ManageSubscriptionButton primary />;
        status = !plan.features.aiReads
            ? 'You have Plus, but AI reads are paused until your subscription is active and paid again. Manage subscription shows what\'s needed.'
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
            <Button type="button" size="lg" onClick={subscribe} disabled={busy} data-testid="subscribe">
                {busy ? 'Opening checkout…' : `Get Plus for ${price.label} a ${price.per}`}
            </Button>
        );
        if (plan?.plan === 'trial') status = `Your trial has ${plan.trial.daysLeft} ${plan.trial.daysLeft === 1 ? 'day' : 'days'} left. Subscribing starts billing today and turns on AI recipe reading.`;
        else if (plan?.hasBillingAccount) status = 'Welcome back. Checkout is on Stripe, and you can cancel any time.';
        else status = 'Checkout is on Stripe. Cancel any time from your account.';
    }

    const showChoice = !subscribed;

    return (
        <div className={cn(cardVariants(), 'items-center gap-4 p-6 text-center md:p-8')} data-testid="plus-actions" data-subscribed={subscribed || undefined}>
            {showChoice && (
                <ToggleGroup
                    type="single"
                    value={interval}
                    onValueChange={v => { if (v) setPeriod(v as Interval); }}
                    aria-label="Billing period"
                >
                    {(['month', 'year'] as const).map(i => (
                        <ToggleGroupItem key={i} value={i} className="px-4">
                            {i === 'month' ? 'Monthly' : `Yearly · save ${SAVING}%`}
                        </ToggleGroupItem>
                    ))}
                </ToggleGroup>
            )}
            <div className="flex flex-col items-center gap-1">
                <p className="flex items-baseline gap-2">
                    <span className="font-heading text-5xl leading-none font-semibold tracking-[-0.02em] tabular-nums">{price.label}</span>
                    <span className="font-semibold text-muted-foreground">/ {price.per}</span>
                </p>
                <p className="text-sm text-subtle-foreground">{interval === 'year' ? `That's $${(PRICES.year.amount / 12).toFixed(2)} a month, billed once a year.` : 'Billed monthly.'}</p>
            </div>
            <div className="flex flex-wrap justify-center gap-3">{action}</div>
            {status && <p className="max-w-[32rem] text-sm text-muted-foreground" role="status">{status}</p>}
            {error && <p className="text-sm text-danger" role="alert">{error}</p>}
        </div>
    );
}
