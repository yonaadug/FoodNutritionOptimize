import type { Metadata } from 'next';
import IntentLink from '@/components/ui/IntentLink';
import AccountFrame from '@/components/account/AccountFrame';
import { AccountHeading, AccountNote, FORM_CARD } from '@/components/account/parts';
import { Button } from '@/components/ui/button';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
    title: 'Finish signing in',
    // The URL holds a sign-in token: don't let it travel in a Referer header.
    referrer: 'no-referrer',
};

const FORWARDED_PARAMS = ['token', 'callbackURL', 'errorCallbackURL', 'newUserCallbackURL'] as const;

/**
 * Where the email link lands. Security scanners in mail systems open links to check
 * them, and that would use up a one-time link before its owner gets there. They don't
 * press buttons, so the token is only spent when this form is submitted. It uses no
 * JavaScript, and Better Auth validates every forwarded value at the endpoint.
 */
export default async function ConfirmSignInPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
    const params = await searchParams;
    const values = FORWARDED_PARAMS
        .map(name => [name, params[name]] as const)
        .filter((entry): entry is readonly [typeof FORWARDED_PARAMS[number], string] => typeof entry[1] === 'string' && entry[1] !== '');
    const hasToken = values.some(([name]) => name === 'token');

    return (
        <AccountFrame narrow>
            <section className={FORM_CARD} aria-labelledby="confirm-title">
                {hasToken
                    ? (
                        <>
                            <AccountHeading id="confirm-title" inCard lede="Press the button to sign in to NutritionDictionary on this device.">Finish signing in</AccountHeading>
                            <form method="get" action="/api/auth/magic-link/verify">
                                {values.map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
                                <Button type="submit" size="lg" className="w-full">Sign in</Button>
                            </form>
                            <AccountNote>If you didn&apos;t ask to sign in, you can close this page. Nothing happens unless you press the button.</AccountNote>
                        </>
                    )
                    : (
                        <>
                            <AccountHeading
                                id="confirm-title"
                                inCard
                                lede={<>It may have been cut off by your email app. <IntentLink href="/account/sign-in">Request a new sign-in link</IntentLink>.</>}
                            >
                                That link isn&apos;t complete
                            </AccountHeading>
                        </>
                    )}
            </section>
        </AccountFrame>
    );
}
