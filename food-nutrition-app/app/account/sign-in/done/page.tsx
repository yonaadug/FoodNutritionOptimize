import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import AccountFrame from '@/components/account/AccountFrame';
import { AccountHeading, FORM_CARD } from '@/components/account/parts';
import ConsentGate, { TakingYouBack } from '@/components/account/ConsentGate';
import FinishSignIn from '@/components/account/FinishSignIn';
import { safeNextPath, signInPath } from '@/lib/auth/next-path';
import { getPageUser } from '@/lib/auth/pages';
import { getPageConsent } from '@/lib/consent-pages';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Signing you in' };

/**
 * Where a sign-in link lands. The session cookie is httpOnly, so the browser's scripts
 * can't see that someone has just signed in. This page can, tells them, and moves on to
 * the page they started from. `next` is checked again here: anyone can craft this address.
 *
 * It is also where consent is recorded (lib/consent.ts): an account with no consent on
 * record for the current policy versions goes through ConsentGate first.
 */
export default async function FinishSignInPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
    const raw = (await searchParams).next;
    const next = safeNextPath(typeof raw === 'string' ? raw : undefined);
    const user = await getPageUser();
    if (!user) redirect(signInPath(next));
    const consent = await getPageConsent(user.id);

    if (consent.status !== 'current') {
        return (
            <AccountFrame narrow>
                <section className={FORM_CARD} aria-labelledby="done-title">
                    <AccountHeading id="done-title" inCard>
                        {consent.pending ? 'You’re signed in' : consent.status === 'outdated' ? 'Our policies have changed' : 'One more step'}
                    </AccountHeading>
                    <ConsentGate user={user} next={next} pending={consent.pending} status={consent.status} changed={consent.changed} />
                </section>
            </AccountFrame>
        );
    }

    return (
        <AccountFrame narrow>
            <section className={FORM_CARD} aria-labelledby="done-title">
                <AccountHeading id="done-title" inCard>You&apos;re signed in</AccountHeading>
                <TakingYouBack />
                <FinishSignIn user={user} next={next} />
            </section>
        </AccountFrame>
    );
}
