import { ChevronDownIcon, Loader2Icon } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Small pieces the day planner and the week planner share, built from the Vine theme's
 * tokens (docs/design/COMPONENTS.md). Everything else comes from components/ui.
 */

/** A spinner beside "Planning…" and the like; the words next to it say what's happening. */
export function Spinner({ className }: { className?: string }) {
    return <Loader2Icon aria-hidden="true" className={cn('size-4 shrink-0 animate-spin', className)} />;
}

/** The eyebrow above a result's headline ("Your day · Everyday essentials"). */
export const EYEBROW = 'text-[13px] font-bold uppercase tracking-[0.12em] text-eyebrow';
/** A card's title (an h2 or h3). */
export const PANEL_TITLE = 'font-heading text-xl font-semibold leading-tight md:text-[22px]';
/** The line under a card's title. */
export const PANEL_SUB = 'mt-1 text-[15px] text-muted-foreground';
/** A small label over a group of rows ("MINERALS", an aisle). */
export const GROUP_LABEL = 'font-sans text-[13px] font-bold uppercase tracking-[0.06em] text-subtle-foreground';
/** A row of settings: text on the left, its control on the right, wrapping on phones. */
export const SETTING_ROW = 'flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-border py-4 first:border-t-0 first:pt-0 last:pb-0';
/** A card or callout arriving after a plan runs. */
export const FADE_IN = 'duration-300 animate-in fade-in-0 slide-in-from-bottom-1';
/** Content that's being replaced by a newer plan. */
export const UPDATING = 'pointer-events-none opacity-60 transition-opacity duration-200';

/**
 * A native <details> (so `el.open = true` and the browser's find-in-page keep working),
 * in the theme: a `card` with a chevron, a `soft` panel inside a card, or `plain` for a quiet
 * inline "See which foods".
 */
export function Disclosure({ summary, children, variant = 'card', className, bodyClassName, ...props }: Omit<React.ComponentProps<'details'>, 'children'> & {
    summary: React.ReactNode;
    children: React.ReactNode;
    variant?: 'card' | 'soft' | 'plain';
    bodyClassName?: string;
}) {
    return (
        <details className={cn(DETAILS[variant], className)} {...props}>
            <summary
                className={cn(
                    'flex cursor-pointer list-none items-center gap-2.5 [&::-webkit-details-marker]:hidden',
                    SUMMARY[variant],
                )}
            >
                <ChevronDownIcon aria-hidden="true" className="size-4 shrink-0 -rotate-90 text-subtle-foreground transition-transform duration-200 [details[open]>summary>&]:rotate-0" />
                {summary}
            </summary>
            <div className={cn(BODY[variant], bodyClassName)}>{children}</div>
        </details>
    );
}

const DETAILS = {
    card: 'rounded-xl border border-border bg-card text-card-foreground shadow-card',
    soft: 'rounded-lg border border-border bg-surface-2',
    plain: '',
};
const SUMMARY = {
    card: 'min-h-14 rounded-xl px-5 py-3.5 font-bold hover:bg-surface-2 [details[open]>&]:rounded-b-none',
    soft: 'min-h-11 rounded-lg px-3.5 py-2.5 text-sm font-bold hover:text-primary-soft-foreground',
    plain: 'min-h-11 rounded-sm py-2 text-sm font-semibold text-muted-foreground hover:text-primary',
};
const BODY = {
    card: 'px-5 pb-5',
    soft: 'px-3.5 pb-3',
    plain: 'pb-2',
};
