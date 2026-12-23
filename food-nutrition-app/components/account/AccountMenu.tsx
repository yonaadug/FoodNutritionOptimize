'use client';

import IntentLink from '@/components/ui/IntentLink';
import { usePathname, useRouter } from 'next/navigation';
import { lazy, Suspense } from 'react';
import { useCurrentUser, type CurrentUser } from '@/lib/auth/client';
import { nextFromLocation, signInPath } from '@/lib/auth/next-path';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

// Only signed-in people need the menu, so it loads on its own rather than with every page.
const SignedInMenu = lazy(() => import('./SignedInMenu'));

/** "Sign in" for anonymous visitors; an initial with a menu for signed-in people. */
export function userInitial(user: Pick<CurrentUser, 'displayName' | 'email'>): string {
    return (user.displayName.trim() || user.email).charAt(0).toUpperCase() || '?';
}

/** The round account button (and the space it holds while the menu loads). */
export const AVATAR_CLASS = 'inline-grid size-11 flex-none place-items-center rounded-full border-[1.5px] border-primary/40 bg-primary-soft font-heading text-[17px] font-semibold text-primary-soft-foreground transition-colors hover:border-primary aria-expanded:border-primary data-current:ring-2 data-current:ring-primary data-current:ring-offset-2 data-current:ring-offset-background';

/** `current`: an account page is open, so the control is marked as the current section. */
export default function AccountMenu({ current = false }: { current?: boolean }) {
    const { user, loading } = useCurrentUser();
    const router = useRouter();
    const pathname = usePathname();
    if (!user) {
        // Read the address on click: it changes without a navigation (search, the recipe editor, the plan's step).
        const goToSignIn = (e: React.MouseEvent) => {
            if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            e.preventDefault();
            router.push(signInPath(nextFromLocation(window.location)));
        };
        // While a browser that was signed in is still being checked, the link holds its place
        // invisibly (app/layout.tsx marks such browsers before the first paint; .account-sign-in
        // in globals.css), so the header doesn't show "Sign in" and then swap it for the account button.
        return (
            <IntentLink href="/account/sign-in" onClick={goToSignIn}
                className={cn(buttonVariants({ variant: 'outline' }), 'account-sign-in flex-none px-[18px] aria-[current=page]:bg-primary-soft')}
                aria-current={current ? 'page' : undefined} data-pending={loading || undefined}>
                Sign in
            </IntentLink>
        );
    }
    return (
        <Suspense fallback={<span className={AVATAR_CLASS} aria-hidden="true" />}>
            <SignedInMenu user={user} current={current} pathname={pathname} />
        </Suspense>
    );
}
