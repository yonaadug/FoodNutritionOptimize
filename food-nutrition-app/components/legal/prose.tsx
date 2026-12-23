import IntentLink from '@/components/ui/IntentLink';
import { cn } from '@/lib/utils';

/**
 * Long-form reading in the Vine theme, for the legal pages and /methodology: 17px text at
 * a 1.7 line height in the 760px column, Fraunces section headings with room above them,
 * and plain HTML tables drawn like components/ui/table.tsx.
 *
 * Put PROSE on the element whose direct children are the text (h2, h3, p, ul, a table's
 * scroller), so cards and notes inside it keep their own spacing. Tables go in
 * <div className={TABLE_SCROLL} tabIndex={0} role="group" aria-label="...">.
 */
export const PROSE = cn(
    'text-[17px] leading-[1.7] [overflow-wrap:break-word]',
    '[&>*:first-child]:mt-0',
    '[&>h2]:mt-14 [&>h2]:mb-3 [&>h2]:text-[1.625rem] [&>h2]:leading-tight md:[&>h2]:text-[1.75rem]',
    '[&>h3]:mt-9 [&>h3]:mb-2 [&>h3]:text-[1.25rem] [&>h3]:leading-snug',
    '[&>h2+h3]:mt-5',
    '[&>p]:my-4 [&>ul]:my-4 [&>ol]:my-4 [&>ul>li]:my-2 [&>ol>li]:my-2 [&>ul>li]:pl-1 [&>ol>li]:pl-1',
    '[&_li::marker]:text-subtle-foreground',
    // Tables: 15px, a soft header row, 1px row borders (as the Table component).
    '[&_table]:w-full [&_table]:border-collapse [&_table]:text-[15px] [&_table]:leading-normal',
    '[&_th]:px-4 [&_th]:py-3 [&_th]:text-left [&_th]:align-top [&_th]:font-bold',
    '[&_td]:px-4 [&_td]:py-3 [&_td]:align-top',
    '[&_thead_th]:bg-surface-2 [&_thead_th]:text-[13px] [&_thead_th]:text-subtle-foreground',
    '[&_tr]:border-b [&_tr]:border-border [&_tbody_tr:last-child]:border-b-0',
    '[&_code]:rounded-sm [&_code]:bg-surface-2 [&_code]:px-1 [&_code]:text-[0.9em] [&_code]:[overflow-wrap:anywhere]',
);

/** The scroller around a wide table, so the page never scrolls sideways. Focusable, for keyboard scrolling. */
export const TABLE_SCROLL = 'my-6 overflow-x-auto rounded-xl border border-border bg-card shadow-card focus-visible:ring-[3px] focus-visible:ring-ring/35';

/** "Foods › This page" above a reading page's title (COMPONENTS.md, "Breadcrumb"). */
export function Breadcrumb({ current }: { current: string }) {
    return (
        <nav aria-label="Breadcrumb">
            <ol className="flex flex-wrap gap-1.5 text-sm text-subtle-foreground [&>li+li]:before:mr-1.5 [&>li+li]:before:content-['›']">
                <li><IntentLink href="/" className="text-muted-foreground no-underline hover:text-primary hover:underline">Foods</IntentLink></li>
                <li aria-current="page" className="font-semibold text-foreground">{current}</li>
            </ol>
        </nav>
    );
}
