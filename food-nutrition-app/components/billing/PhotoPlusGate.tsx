'use client';

import IntentLink from '@/components/ui/IntentLink';
import { usePathname } from 'next/navigation';
import { Button } from '@/components/ui/button';
import Icon from '@/components/ui/Icon';
import { signInPath } from '@/lib/auth/next-path';
import { AI_READ_LIMITS, PRICES } from '@/lib/billing/entitlements';
import { aiDailyQuotaMessage, aiQuotaMessage, photoCheckMessage } from '@/lib/billing/quota';
import { UpgradeCard } from '@/components/ui/upgrade-card';
import { usePlus } from './usePlus';

/** Small print under the buttons. */
const INLINE = 'text-[13px] text-subtle-foreground';
const PASTE_FREE = 'You can still paste the recipe as text, free.';

/**
 * Wraps the photo buttons on /recipes. Reading a photo uses AI, which is paid Plus only
 * (docs/DECISIONS.md, 2026-11-20). Signed out: sign in, then Plus. Free or trial: an
 * upgrade card in place of the buttons. Plus with a payment problem: a pointer to Manage
 * subscription. Plus: the buttons and the AI reads left this month and today, or when more come.
 *
 * This only shapes the page. POST /api/recipes/parse checks the plan on the server
 * (lib/billing/ai-gate.ts) whatever the page shows.
 */
export default function PhotoPlusGate({ children }: { children: React.ReactNode }) {
    const { loading, signedIn, plan } = usePlus();
    const pathname = usePathname() ?? '/recipes';

    if (loading) return <p className={INLINE} aria-busy="true">Checking your plan…</p>;

    if (!signedIn) {
        return (
            <UpgradeCard variant="compact" data-testid="photo-sign-in" icon={<Icon name="sparkle" size={18} />}
                title="Photo reading is part of Plus"
                description={`We read photos with AI, which is part of Plus: up to ${AI_READ_LIMITS.plus.limit} AI reads a month (${AI_READ_LIMITS.plus.perDay} a day) for ${PRICES.month.label}. Sign in, then choose Plus.`}
                action={<>
                    <Button asChild variant="default"><IntentLink href={signInPath(pathname)}>Sign in</IntentLink></Button>
                    <Button asChild variant="outline"><IntentLink href="/pricing">See what Plus adds</IntentLink></Button>
                </>}
                note={PASTE_FREE} />
        );
    }

    if (!plan?.features.aiReads) {
        if (plan?.plan === 'plus') {
            return (
                <UpgradeCard variant="compact" data-testid="photo-payment-gate" icon={<Icon name="alert" size={18} />}
                    title="AI reads are paused"
                    description="They start again once your Plus subscription is active and paid again. Manage subscription on your account page shows what’s needed."
                    action={<Button asChild variant="default"><IntentLink href="/account">Go to your account</IntentLink></Button>}
                    note={PASTE_FREE} />
            );
        }
        return (
            <UpgradeCard variant="compact" data-testid="photo-plus-gate" icon={<Icon name="sparkle" size={18} />}
                title="Photo reading is part of Plus"
                description={plan?.plan === 'trial'
                    ? `Your trial includes the week planner and more, but not AI reads. With Plus (${PRICES.month.label} a month), we read up to ${AI_READ_LIMITS.plus.limit} recipe photos and tricky pasted recipes a month with AI.`
                    : `With Plus (${PRICES.month.label} a month), we read up to ${AI_READ_LIMITS.plus.limit} recipe photos and tricky pasted recipes a month with AI.`}
                action={<Button asChild variant="default"><IntentLink href="/pricing">See what Plus adds</IntentLink></Button>}
                note={PASTE_FREE} />
        );
    }

    const reads = plan.aiReads;
    if (reads.remaining <= 0) {
        return (
            <UpgradeCard variant="compact" data-testid="photo-quota-gate" description={aiQuotaMessage(reads)} note={PASTE_FREE} />
        );
    }
    if (plan.photoChecks && plan.photoChecks.used >= plan.photoChecks.limit) {
        return (
            <UpgradeCard variant="compact" data-testid="photo-quota-gate" data-cap="photo-checks" description={photoCheckMessage(plan.photoChecks, new Date())} />
        );
    }
    if (reads.today && reads.today.remaining <= 0) {
        return (
            <UpgradeCard variant="compact" data-testid="photo-quota-gate" data-cap="day" description={aiDailyQuotaMessage(reads, new Date())} note={PASTE_FREE} />
        );
    }
    return (
        <>
            {children}
            <p className={INLINE} data-testid="photo-quota-left">
                {reads.remaining} of {reads.limit} AI {reads.limit === 1 ? 'read' : 'reads'} left this month
                {reads.today ? `, ${reads.today.remaining} of ${reads.today.limit} today` : ''}.
            </p>
        </>
    );
}
