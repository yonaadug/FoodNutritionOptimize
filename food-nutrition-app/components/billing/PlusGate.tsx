'use client';

import IntentLink from '@/components/ui/IntentLink';
import { usePathname } from 'next/navigation';
import { Button } from '@/components/ui/button';
import Icon from '@/components/ui/Icon';
import { UpgradeCard } from '@/components/ui/upgrade-card';
import { Skeleton } from '@/components/ui/skeleton';
import PageContainer from '@/components/shell/PageContainer';
import { PageDecor } from '@/components/decor';
import { signInPath } from '@/lib/auth/next-path';
import { PRICES, TRIAL_DAYS, type Feature } from '@/lib/billing/entitlements';
import { FEATURE_COPY } from '@/lib/billing/features';
import { usePlus } from './usePlus';

interface Props {
    feature: Feature;
    children: React.ReactNode;
    /** Replaces the standard locked card. */
    fallback?: React.ReactNode;
    /** Shown while we don't yet know who is signed in. Defaults to nothing. */
    loading?: React.ReactNode;
    /**
     * A smaller card, for a gate inside a panel. Without it the gate stands in for a whole
     * page (/plan/week): the locked card is the page's <main>, and its title the <h1>.
     */
    compact?: boolean;
}

/**
 * Shows `children` when the plan includes `feature`, and a calm locked card otherwise.
 * Wrapping a feature is one line:
 *
 *   // PLUS-GATE: weekPlanner
 *   <PlusGate feature="weekPlanner"><WeekPlanner /></PlusGate>
 *
 * This only hides the UI. Any API route doing the work checks too, with requireFeature
 * or plusRoute (lib/billing/gate.ts, lib/billing/server.ts).
 */
export default function PlusGate({ feature, children, fallback, loading, compact = false }: Props) {
    const plus = usePlus();
    if (plus.loading) return <>{loading ?? (compact ? null : <PageLoading />)}</>;
    if (plus.has(feature)) return <>{children}</>;
    if (fallback !== undefined) return <>{fallback}</>;
    return <PlusLocked feature={feature} signedIn={plus.signedIn} compact={compact} />;
}

/** A whole-page gate while we find out who's signed in: the page's column, holding its place. */
function PageLoading() {
    return (
        <PageContainer className="flex flex-col gap-6 pt-10 pb-16 md:pt-14" aria-busy="true">
            <Skeleton className="h-64 w-full rounded-2xl" />
        </PageContainer>
    );
}

/**
 * The locked state on its own, for pages that render their own layout around it: the
 * theme's UpgradeCard. The full-size card stands in for a whole page (/plan/week): it's the
 * page's <main> (reading column, side decor) and its title is the <h1>. The compact one fits
 * inside a panel.
 */
export function PlusLocked({ feature, signedIn, compact = false }: { feature: Feature; signedIn: boolean; compact?: boolean }) {
    const pathname = usePathname() ?? '/';
    const copy = FEATURE_COPY[feature];
    const card = (
        <UpgradeCard
            aria-label={`${copy.name} is part of Plus`}
            data-testid="plus-gate"
            headingLevel={compact ? 3 : 1}
            className={compact ? 'gap-3 p-5 shadow-none md:p-6' : undefined}
            title={<span className="inline-flex items-center gap-2"><Icon name="sparkle" size={compact ? 18 : 22} className="flex-none text-primary" />{copy.name} is part of Plus</span>}
            description={copy.what}
            action={(
                <>
                    {!signedIn && (
                        <Button asChild>
                            <IntentLink href={signInPath(pathname)}>{feature === 'aiReads' ? 'Sign in' : 'Sign in to try it'}</IntentLink>
                        </Button>
                    )}
                    <Button asChild variant={signedIn ? 'default' : 'outline'}>
                        <IntentLink href="/pricing">See what Plus adds</IntentLink>
                    </Button>
                </>
            )}
            note={signedIn || feature === 'aiReads'
                ? `Plus is ${PRICES.month.label} a month or ${PRICES.year.label} a year.`
                : `New accounts get ${TRIAL_DAYS} days of Plus free, with no card.`}
        />
    );
    if (compact) return card;
    return (
        <PageContainer className="flex flex-col gap-6 pt-10 pb-16 md:pt-14">
            <PageDecor />
            {card}
        </PageContainer>
    );
}
