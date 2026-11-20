'use client';

import IntentLink from '@/components/ui/IntentLink';
import { usePathname } from 'next/navigation';
import Icon from '@/components/ui/Icon';
import { signInPath } from '@/lib/auth/next-path';
import { AI_READ_LIMITS, PRICES } from '@/lib/billing/entitlements';
import { aiQuotaMessage } from '@/lib/billing/quota';
import { usePlus } from './usePlus';
import styles from './billing.module.css';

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
    const pasteFree = <p className={styles.inline}>You can still paste the recipe as text, free.</p>;

    if (loading) return <p className={styles.inline} aria-busy="true">Checking your plan…</p>;

    if (!signedIn) {
        return (
            <div className={`${styles.gate} ${styles.gateCompact}`} data-testid="photo-sign-in">
                <p className={styles.gateTitle}><Icon name="sparkle" size={18} />Photo reading is part of Plus</p>
                <p className={styles.gateText}>
                    We read photos with AI, which is part of Plus: up to {AI_READ_LIMITS.plus.limit} AI reads a month for {PRICES.month.label}.
                    Sign in, then choose Plus.
                </p>
                <div className={styles.gateActions}>
                    <IntentLink href={signInPath(pathname)} className="btn btn-primary-soft btn-sm">Sign in</IntentLink>
                    <IntentLink href="/plus" className="btn btn-secondary btn-sm">See what Plus adds</IntentLink>
                </div>
                {pasteFree}
            </div>
        );
    }

    if (!plan?.features.aiReads) {
        if (plan?.plan === 'plus') {
            return (
                <div className={`${styles.gate} ${styles.gateCompact}`} data-testid="photo-payment-gate">
                    <p className={styles.gateTitle}><Icon name="alert" size={18} />AI reads are paused</p>
                    <p className={styles.gateText}>They start again once your Plus subscription is active and paid again. Manage subscription on your account page shows what&apos;s needed.</p>
                    <div className={styles.gateActions}>
                        <IntentLink href="/account" className="btn btn-primary-soft btn-sm">Go to your account</IntentLink>
                    </div>
                    {pasteFree}
                </div>
            );
        }
        return (
            <div className={`${styles.gate} ${styles.gateCompact}`} data-testid="photo-plus-gate">
                <p className={styles.gateTitle}><Icon name="sparkle" size={18} />Photo reading is part of Plus</p>
                <p className={styles.gateText}>
                    {plan?.plan === 'trial'
                        ? `Your trial includes the week planner and more, but not AI reads. With Plus (${PRICES.month.label} a month), we read up to ${AI_READ_LIMITS.plus.limit} recipe photos and tricky pasted recipes a month with AI.`
                        : `With Plus (${PRICES.month.label} a month), we read up to ${AI_READ_LIMITS.plus.limit} recipe photos and tricky pasted recipes a month with AI.`}
                </p>
                <div className={styles.gateActions}>
                    <IntentLink href="/plus" className="btn btn-primary btn-sm">See what Plus adds</IntentLink>
                </div>
                {pasteFree}
            </div>
        );
    }

    const reads = plan.aiReads;
    if (reads.remaining <= 0) {
        return (
            <div className={`${styles.gate} ${styles.gateCompact}`} data-testid="photo-quota-gate">
                <p className={styles.gateText}>{aiQuotaMessage(reads)}</p>
                {pasteFree}
            </div>
        );
    }
    return (
        <>
            {children}
            <p className={styles.inline} data-testid="photo-quota-left">
                {reads.remaining} of {reads.limit} AI {reads.limit === 1 ? 'read' : 'reads'} left this month.
            </p>
        </>
    );
}
