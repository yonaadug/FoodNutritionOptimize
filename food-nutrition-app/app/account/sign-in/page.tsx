import type { Metadata } from 'next';
import IntentLink from '@/components/ui/IntentLink';
import { redirect } from 'next/navigation';
import AccountFrame from '@/components/account/AccountFrame';
import { AccountHeading, AccountNote, FORM_CARD } from '@/components/account/parts';
import SignInForm from '@/components/account/SignInForm';
import { Alert, AlertDescription } from '@/components/ui/alert';
import Icon from '@/components/ui/Icon';
import { DEFAULT_AFTER_SIGN_IN, safeNextPath } from '@/lib/auth/next-path';
import { getPageUser, getSignInOptions } from '@/lib/auth/pages';
import { LEGAL_PATHS } from '@/lib/legal';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Sign in' };

const single = (v: string | string[] | undefined) => (typeof v === 'string' ? v : undefined);

function errorMessage(code: string | undefined): string | null {
    if (!code) return null;
    if (code === 'INVALID_TOKEN' || code === 'EXPIRED_TOKEN') return 'That sign-in link has expired or was already used. Request a new one below.';
    return 'We couldn\'t sign you in with that link. Request a new one below.';
}

export default async function SignInPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
    const params = await searchParams;
    const next = safeNextPath(single(params.next));

    if (await getPageUser()) redirect(next);

    const options = getSignInOptions();
    const error = errorMessage(single(params.error));

    return (
        <AccountFrame narrow>
            {single(params.deleted) === '1' && (
                <Alert role="status" variant="success">
                    <Icon name="check" />
                    <AlertDescription className="text-foreground">Your account and history have been deleted.</AlertDescription>
                </Alert>
            )}
            <section className={FORM_CARD} aria-labelledby="sign-in-title">
                <AccountHeading
                    id="sign-in-title"
                    inCard
                    lede={<>Keep the foods, recipes and plans you look at, on any device. No password: we&apos;ll email you a link.</>}
                >
                    Sign in
                </AccountHeading>
                {error && (
                    <Alert role="alert" variant="warning">
                        <Icon name="alert" />
                        <AlertDescription className="text-foreground">{error}</AlertDescription>
                    </Alert>
                )}
                {options.available
                    ? <SignInForm next={next} consoleLinks={options.consoleLinks} google={options.google} />
                    : (
                        <Alert role="status">
                            <Icon name="info" />
                            <AlertDescription className="text-foreground">Sign-in isn&apos;t available right now. Everything else on the site works without an account.</AlertDescription>
                        </Alert>
                    )}
                <AccountNote>
                    We store your email and what you choose to keep here, and you can export or delete it at any time
                    (<IntentLink href={LEGAL_PATHS.privacy}>Privacy Policy</IntentLink>).
                    The whole site works without an account. <IntentLink href={next === DEFAULT_AFTER_SIGN_IN ? '/' : next}>Continue without signing in</IntentLink>
                </AccountNote>
            </section>
        </AccountFrame>
    );
}
