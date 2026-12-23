import { cn } from '@/lib/utils';

const WIDTHS = {
    /** 760px: reading pages (home, a food, a nutrient, legal, methodology, account). */
    reading: 'page-reading',
    /** 1120px: the header's width; lists and grids that need the room. */
    default: 'page-default',
    /** 1280px: the planners. */
    wide: 'page-wide',
} as const;

export type PageWidth = keyof typeof WIDTHS;

type PageContainerProps = Omit<React.ComponentProps<'main'>, 'ref'> & {
    width?: PageWidth;
    /** The element: 'main' (default, once per page) or 'div'/'section' for an inner column. */
    as?: 'main' | 'div' | 'section';
};

/**
 * A page's content column: centred, the width for its kind of page, 16px gutters on
 * phones and 24px from 768px. Vertical spacing is the page's own (pt-10 pb-16 is typical).
 * The same widths are Tailwind utilities (page-reading, page-default, page-wide).
 */
export default function PageContainer({ width = 'reading', as: Tag = 'main', className, ...props }: PageContainerProps) {
    return <Tag className={cn(WIDTHS[width], className)} {...props} />;
}
