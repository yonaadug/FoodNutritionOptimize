import { cardVariants } from '@/components/ui/card';
import { cn } from '@/lib/utils';

/**
 * Pieces every account page shares (sign-in, the account page, history). No hooks, so
 * server and client components can both use them.
 */

/** A card that is a <section>: each account card is labelled by its heading. */
export const ACCOUNT_CARD = cn(cardVariants(), 'gap-5 p-6 md:p-7');

/** The single card that holds a narrow page's form (sign-in, its confirm and finish steps). */
export const FORM_CARD = cn(cardVariants(), 'gap-6 p-6 md:p-8');

/** A page's <h1> and its lede. Inside a card (`inCard`) the heading is a size smaller. */
export function AccountHeading({ id, children, lede, inCard = false }: {
    id?: string;
    children: React.ReactNode;
    lede?: React.ReactNode;
    inCard?: boolean;
}) {
    return (
        <div className="flex flex-col gap-2">
            <h1 id={id} className={cn('leading-[1.08]', inCard && 'text-[2rem]')}>{children}</h1>
            {lede && <p className={cn('text-muted-foreground', inCard ? 'text-base' : 'text-lg')}>{lede}</p>}
        </div>
    );
}

/** Small print under a form or a section: 14px tertiary text. */
export function AccountNote({ className, ...props }: React.ComponentProps<'p'>) {
    return <p className={cn('text-sm text-subtle-foreground', className)} {...props} />;
}
