'use client';

import IntentLink from '@/components/ui/IntentLink';
import { signOut, type CurrentUser } from '@/lib/auth/client';
import {
    DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { AVATAR_CLASS, userInitial } from './AccountMenu';

/**
 * The signed-in person's initial, with a menu: Account, History, Plus, Sign out. Loaded by
 * AccountMenu. The menu is Radix's (components/ui/dropdown-menu.tsx): arrow keys, Home/End,
 * typeahead and Escape work, and focus returns to the button when it closes. Not modal, so
 * the page doesn't lose its scrollbar (and shift) while it's open.
 */
export default function SignedInMenu({ user, current, pathname }: { user: CurrentUser; current: boolean; pathname: string }) {
    const onSignOut = async () => {
        try {
            await signOut();
        } finally {
            window.location.replace('/');
        }
    };
    const here = (path: string) => (pathname === path ? 'page' as const : undefined);

    return (
        <DropdownMenu modal={false}>
            <DropdownMenuTrigger className={AVATAR_CLASS} data-current={current || undefined}
                aria-label={`Account menu for ${user.displayName || user.email}`}>
                <span aria-hidden="true">{userInitial(user)}</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={8} className="w-[min(16rem,calc(100vw-2rem))]">
                <DropdownMenuLabel className="truncate text-[13px] font-normal text-subtle-foreground" title={user.email}>{user.email}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild><IntentLink href="/account" aria-current={here('/account')}>Account</IntentLink></DropdownMenuItem>
                <DropdownMenuItem asChild><IntentLink href="/account/history" aria-current={here('/account/history')}>History</IntentLink></DropdownMenuItem>
                <DropdownMenuItem asChild>
                    <IntentLink href="/pricing" aria-current={here('/pricing')}>{user.plan?.plan === 'plus' ? 'Your Plus plan' : 'Plus'}</IntentLink>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => { void onSignOut(); }}>Sign out</DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
