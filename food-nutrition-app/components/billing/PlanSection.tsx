'use client';

import IntentLink from '@/components/ui/IntentLink';
import { useState } from 'react';
import { ACCOUNT_CARD, AccountNote } from '@/components/account/parts';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import Icon from '@/components/ui/Icon';
import { Meter } from '@/components/ui/meter';
import { FREE_HISTORY_LIMIT } from '@/lib/billing/entitlements';
import { PLUS_SUMMARY } from '@/lib/billing/features';
import type { PlanSummary } from '@/lib/billing/types';
import { openPortal, usePlus } from './usePlus';

/** Dates in UTC, so the server and the browser render the same text. */
export const planDate = (iso: string, withYear = true) => new Date(iso).toLocaleDateString('en-US', {
    month: 'long', day: 'numeric', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC',
});

const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

/** "N of <monthly cap> this month · M of <daily cap> today": the usage line on /account and /pricing. */
export function aiUsageText(reads: PlanSummary['aiReads']): string {
    const month = `${reads.used} of ${reads.limit} this month`;
    return reads.today ? `${month} · ${reads.today.used} of ${reads.today.limit} today` : month;
}

/** When the counts start again, or why there are none left. */
export function aiResetText(reads: PlanSummary['aiReads']): string {
    if (reads.remaining <= 0) return `You've used this month's AI reads. They start again on ${planDate(reads.resetsAt, false)}.`;
    if (reads.today && reads.today.remaining <= 0) return `You've used today's AI reads. More at midnight UTC; the month resets on ${planDate(reads.resetsAt, false)}.`;
    return `Resets ${planDate(reads.resetsAt, false)}; the daily count at midnight UTC.`;
}

/** The "AI recipe reads" fact on /account. Only paid Plus has any. */
export function aiReadsLine(plan: Pick<PlanSummary, 'plan' | 'features' | 'aiReads'>): string {
    if (plan.features.aiReads) return aiUsageText(plan.aiReads);
    if (plan.plan === 'plus') return 'Paused until your subscription is active and paid again';
    if (plan.plan === 'trial') return 'Not in the trial: paid Plus only';
    return 'Part of Plus';
}

/** "Manage subscription": opens the Stripe Customer Portal. */
export function ManageSubscriptionButton({ primary = false }: { primary?: boolean }) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const open = async () => {
        setBusy(true);
        setError('');
        try {
            await openPortal();
        } catch (e) {
            setError((e as Error).message);
            setBusy(false);
        }
    };
    return (
        <>
            <Button type="button" variant={primary ? 'default' : 'outline'} onClick={open} disabled={busy}>
                {busy ? 'Opening…' : 'Manage subscription'}
            </Button>
            {error && <p className="w-full text-sm text-danger" role="alert">{error}</p>}
        </>
    );
}

/** The plan panel on /account: trial days left, renewal or end date, AI reads, and the way to change it. */
export default function PlanSection({ initial }: { initial: PlanSummary | null | undefined }) {
    const live = usePlus();
    const plan = live.plan ?? initial;
    if (!plan) return null;
    const sub = plan.subscription;

    let badge = 'Free';
    let title = 'Free plan';
    let text: React.ReactNode = `Plus adds ${PLUS_SUMMARY}.`;
    if (plan.plan === 'trial') {
        badge = 'Trial';
        title = `Plus trial: ${days(plan.trial.daysLeft)} left`;
        text = `Your trial ends on ${planDate(plan.trial.endsAt)}. After that you keep everything you've saved, and the free plan shows your newest ${FREE_HISTORY_LIMIT} plans and recipes. No card needed. `
            + 'AI recipe reading (photos and tricky pasted recipes) isn\'t part of the trial: it comes with a paid Plus subscription.';
    } else if (plan.plan === 'plus') {
        badge = 'Plus';
        title = `Plus${sub?.interval === 'year' ? ', yearly' : sub?.interval === 'month' ? ', monthly' : ''}`;
        if (sub?.currentPeriodEnd) {
            text = sub.cancelAtPeriodEnd
                ? `Your subscription ends on ${planDate(sub.currentPeriodEnd)}. You keep Plus until then.`
                : `Renews on ${planDate(sub.currentPeriodEnd)}.`;
        } else text = 'Thanks for supporting NutritionDictionary.';
    }

    const reads = plan.aiReads;
    const fill = reads?.limit ? Math.min(100, Math.round((reads.used / reads.limit) * 100)) : 0;

    return (
        <section className={ACCOUNT_CARD} aria-labelledby="plan-title" data-testid="plan-section" data-plan={plan.plan}>
            <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    <h2 id="plan-title" className="text-[1.375rem]">{title}</h2>
                    <Badge variant={plan.plan === 'free' ? 'secondary' : 'default'}>{badge}</Badge>
                </div>
                <p className="text-muted-foreground">{text}</p>
            </div>

            {sub?.paymentProblem && plan.hasBillingAccount && (
                <Alert variant="warning" role="status">
                    <Icon name="alert" />
                    <AlertDescription className="text-foreground">Your last payment didn&apos;t go through. Update your card under Manage subscription to keep Plus.</AlertDescription>
                </Alert>
            )}

            <div className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-3">
                <div className="rounded-lg border border-border bg-surface-2 px-4 py-3.5">
                    <p className="text-[13px] font-bold text-subtle-foreground">AI recipe reads</p>
                    <p className="mt-0.5 font-semibold tabular-nums" data-testid="ai-reads-usage">{reads ? aiReadsLine(plan) : 'Part of Plus'}</p>
                    {plan.features.aiReads && (
                        <>
                            <Meter value={fill} className="mt-2.5 h-2" />
                            <p className="mt-2 text-[13px] text-subtle-foreground" data-testid="ai-reads-reset">{aiResetText(reads)}</p>
                        </>
                    )}
                </div>
                <div className="rounded-lg border border-border bg-surface-2 px-4 py-3.5">
                    <p className="text-[13px] font-bold text-subtle-foreground">Saved plans and recipes</p>
                    <p className="mt-0.5 font-semibold">{plan.historyLimit === null ? 'All of them, on every device' : `Your newest ${plan.historyLimit} of each`}</p>
                </div>
            </div>

            <div className="flex flex-col gap-3">
                <div className="flex flex-wrap gap-3">
                    {plan.plan === 'plus' || plan.hasBillingAccount
                        ? <ManageSubscriptionButton primary={plan.plan === 'plus'} />
                        : null}
                    {plan.plan !== 'plus' && (
                        <Button asChild variant={plan.hasBillingAccount ? 'outline' : 'default'}>
                            <IntentLink href="/pricing">{plan.plan === 'trial' ? 'Keep Plus after the trial' : 'See what Plus adds'}</IntentLink>
                        </Button>
                    )}
                </div>
                {!plan.billingAvailable && plan.plan !== 'plus' && (
                    <AccountNote>Billing isn&apos;t set up on this site yet, so upgrades are off.</AccountNote>
                )}
            </div>
        </section>
    );
}
