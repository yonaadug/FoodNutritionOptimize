'use client';

import IntentLink from '@/components/ui/IntentLink';
import { useEffect, useState } from 'react';
import { FORM_CARD } from '@/components/account/parts';
import { Button } from '@/components/ui/button';
import { refreshCurrentUser } from '@/lib/auth/client';
import { signInPath } from '@/lib/auth/next-path';
import { usePlus } from './usePlus';

const POLL_MS = 2_000;
const GIVE_UP_MS = 40_000;

/**
 * After Stripe Checkout. The webhook, not this page, turns Plus on, so this only waits
 * for it and says so plainly.
 */
export default function WelcomeStatus() {
    const { plan, loading, signedIn } = usePlus();
    const [waitedTooLong, setWaitedTooLong] = useState(false);
    const isPlus = plan?.plan === 'plus';

    useEffect(() => {
        if (isPlus) return;
        const started = Date.now();
        const timer = window.setInterval(() => {
            if (Date.now() - started > GIVE_UP_MS) {
                setWaitedTooLong(true);
                window.clearInterval(timer);
                return;
            }
            void refreshCurrentUser();
        }, POLL_MS);
        return () => window.clearInterval(timer);
    }, [isPlus]);

    if (!loading && !signedIn) {
        return (
            <div className={FORM_CARD} role="status">
                <div className="flex flex-col gap-2">
                    <h1 className="text-[2rem] leading-[1.08]">Thanks for subscribing</h1>
                    <p className="text-muted-foreground">Sign in with the same email to use Plus.</p>
                </div>
                <div className="flex flex-wrap gap-3"><Button asChild><IntentLink href={signInPath('/account')}>Sign in</IntentLink></Button></div>
            </div>
        );
    }

    return (
        <div className={FORM_CARD} role="status" aria-live="polite" data-testid="welcome-status" data-plus={isPlus || undefined}>
            <div className="flex flex-col gap-2">
                <h1 className="text-[2rem] leading-[1.08]">{isPlus ? 'Welcome to Plus' : 'Payment received. Finishing setup…'}</h1>
                <p className="text-muted-foreground">
                    {isPlus
                        ? 'The week planner, the whole-plan contaminant check, AI recipe reading and all your saved plans are ready.'
                        : waitedTooLong
                            ? 'This is taking longer than usual. Your plan updates on its own within a few minutes; check your account page then.'
                            : 'This usually takes a few seconds.'}
                </p>
            </div>
            <div className="flex flex-wrap gap-3">
                <Button asChild variant={isPlus ? 'default' : 'outline'}><IntentLink href="/plan">Make a plan</IntentLink></Button>
                <Button asChild variant="outline"><IntentLink href="/account">Your account</IntentLink></Button>
            </div>
        </div>
    );
}
