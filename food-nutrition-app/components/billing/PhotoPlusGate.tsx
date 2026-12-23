'use client';

import IntentLink from '@/components/ui/IntentLink';
import { usePathname } from 'next/navigation';
import { Button } from '@/components/ui/button';
import Icon from '@/components/ui/Icon';
import { signInPath } from '@/lib/auth/next-path';
import { AI_READ_LIMITS, PRICES } from '@/lib/billing/entitlements';
import { aiQuotaMessage } from '@/lib/billing/quota';
import { usePlus } from './usePlus';

/** The panel shown in place of the photo buttons: a soft, dashed box inside the photo card. */
const GATE = 'flex w-full flex-col gap-2 rounded-lg border border-dashed border-primary/35 bg-surface-2 p-4';
const GATE_TITLE = 'flex items-center gap-2 font-bold text-foreground [&>svg]:flex-none [&>svg]:text-primary';
const GATE_TEXT = 'text-[15px] text-muted-foreground';
const GATE_ACTIONS = 'mt-1 flex flex-wrap gap-2.5';
/** Small print under the panel or the buttons. */
const INLINE = 'text-[13px] text-subtle-foreground';

/**
 * Wraps the photo buttons on /recipes. Reading a photo uses AI, which is paid Plus only
 * (docs/DECISIONS.md, 2026-11-20). Signed out: sign in, then Plus. Free or trial: an
 * upgrade card in place of the buttons. Plus with a payment problem: a pointer to Manage
 * subscription. Plus: the buttons and the AI reads left this month, or when more come.
 *
 * This only shapes the page. POST /api/recipes/parse checks the plan on the server
 * (lib/billing/ai-gate.ts) whatever the page shows.
 */
export default function PhotoPlusGate({ children }: { children: React.ReactNode }) {
    const { loading, signedIn, plan } = usePlus();
    const pathname = usePathname() ?? '/recipes';
    const pasteFree = <p className={INLINE}>You can still paste the recipe as text, free.</p>;

    if (loading) return <p className={INLINE} aria-busy="true">Checking your plan…</p>;

    if (!signedIn) {
        return (
            <div className={GATE} data-testid="photo-sign-in">
                <p className={GATE_TITLE}><Icon name="sparkle" size={18} />Photo reading is part of Plus</p>
                <p className={GATE_TEXT}>
                    We read photos with AI, which is part of Plus: up to {AI_READ_LIMITS.plus.limit} AI reads a month for {PRICES.month.label}.
                    Sign in, then choose Plus.
                </p>
                <div className={GATE_ACTIONS}>
                    <Button asChild variant="default"><IntentLink href={signInPath(pathname)}>Sign in</IntentLink></Button>
                    <Button asChild variant="outline"><IntentLink href="/plus">See what Plus adds</IntentLink></Button>
                </div>
                {pasteFree}
            </div>
        );
    }

    if (!plan?.features.aiReads) {
        if (plan?.plan === 'plus') {
            return (
                <div className={GATE} data-testid="photo-payment-gate">
                    <p className={GATE_TITLE}><Icon name="alert" size={18} />AI reads are paused</p>
                    <p className={GATE_TEXT}>They start again once your Plus subscription is active and paid again. Manage subscription on your account page shows what&apos;s needed.</p>
                    <div className={GATE_ACTIONS}>
                        <Button asChild variant="default"><IntentLink href="/account">Go to your account</IntentLink></Button>
                    </div>
                    {pasteFree}
                </div>
            );
        }
        return (
            <div className={GATE} data-testid="photo-plus-gate">
                <p className={GATE_TITLE}><Icon name="sparkle" size={18} />Photo reading is part of Plus</p>
                <p className={GATE_TEXT}>
                    {plan?.plan === 'trial'
                        ? `Your trial includes the week planner and more, but not AI reads. With Plus (${PRICES.month.label} a month), we read up to ${AI_READ_LIMITS.plus.limit} recipe photos and tricky pasted recipes a month with AI.`
                        : `With Plus (${PRICES.month.label} a month), we read up to ${AI_READ_LIMITS.plus.limit} recipe photos and tricky pasted recipes a month with AI.`}
                </p>
                <div className={GATE_ACTIONS}>
                    <Button asChild variant="default"><IntentLink href="/plus">See what Plus adds</IntentLink></Button>
                </div>
                {pasteFree}
            </div>
        );
    }

    const reads = plan.aiReads;
    if (reads.remaining <= 0) {
        return (
            <div className={GATE} data-testid="photo-quota-gate">
                <p className={GATE_TEXT}>{aiQuotaMessage(reads)}</p>
                {pasteFree}
            </div>
        );
    }
    return (
        <>
            {children}
            <p className={INLINE} data-testid="photo-quota-left">
                {reads.remaining} of {reads.limit} AI {reads.limit === 1 ? 'read' : 'reads'} left this month.
            </p>
        </>
    );
}
