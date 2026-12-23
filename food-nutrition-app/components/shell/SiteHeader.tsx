'use client';

import IntentLink from '@/components/ui/IntentLink';
import { usePathname } from 'next/navigation';
import AccountMenu from '@/components/account/AccountMenu';
import ThemeToggle from '@/components/ThemeToggle';
import { isAccountPath, isNavActive, NAV_ITEMS, SITE_NAME } from '@/lib/nav';

/** Skips the header without changing the address (the planner keeps its step in the #hash). */
export function SkipLink() {
    return (
        <a href="#main" className="skip-link" onClick={e => {
            e.preventDefault();
            const main = document.getElementById('main');
            main?.focus();
            main?.scrollIntoView();
        }}>Skip to content</a>
    );
}

/** The logo mark: a leaf in a ring, in the primary green (the approved preview). */
export function LogoMark({ className }: { className?: string }) {
    return (
        <svg aria-hidden="true" focusable="false" viewBox="0 0 34 34" className={className}>
            <circle cx="17" cy="17" r="16" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <path d="M17 26 C11 20 10 13 17 8 C24 13 23 20 17 26 Z M17 26 V12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
    );
}

/**
 * Site header: the logo, the main navigation (lib/nav.ts) as pills, the account control
 * and the theme switch. On phones the navigation is a second, full-width row of pills, so
 * no section is hidden behind a menu. Account pages are reached from the account menu
 * ("Sign in", or the signed-in person's initial). Sticky; see .site-header in globals.css
 * for how it stays clear over the vine at the top of the page.
 */
export default function SiteHeader() {
    const pathname = usePathname();
    return (
        <header className="site-header">
            <div className="mx-auto flex w-full max-w-(--page-default) flex-wrap items-center gap-x-2 gap-y-1.5 px-4 pt-3 pb-2.5 md:flex-nowrap md:gap-3 md:px-6 md:py-4">
                <IntentLink href="/" aria-label={`${SITE_NAME} home`}
                    className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-full text-foreground no-underline md:flex-none md:gap-2.5">
                    <LogoMark className="size-[30px] flex-none text-primary md:size-[34px]" />
                    <span className="truncate font-heading text-[clamp(1.0625rem,4.6vw,1.375rem)] leading-none font-semibold tracking-[-0.01em]">
                        {SITE_NAME}
                    </span>
                </IntentLink>
                <nav aria-label="Main" className="order-last flex w-full gap-1 md:order-none md:ml-auto md:w-auto">
                    {NAV_ITEMS.map(item => {
                        const active = isNavActive(item, pathname);
                        return (
                            <IntentLink key={item.href} href={item.href} title={item.hint} aria-current={active ? 'page' : undefined}
                                className="inline-flex h-11 flex-1 items-center justify-center rounded-full px-4 text-[15px] font-semibold text-heading-soft no-underline transition-colors hover:bg-primary-soft/60 hover:text-primary-soft-foreground aria-[current=page]:bg-primary-soft aria-[current=page]:font-bold aria-[current=page]:text-primary-soft-foreground md:flex-none">
                                {item.label}
                            </IntentLink>
                        );
                    })}
                </nav>
                <div className="flex flex-none items-center gap-2 md:ml-2">
                    <AccountMenu current={isAccountPath(pathname)} />
                    <ThemeToggle />
                </div>
            </div>
        </header>
    );
}
