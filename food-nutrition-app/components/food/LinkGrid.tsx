import IntentLink from '@/components/ui/IntentLink';

/**
 * A grid of links with a figure on the right ("Vegetables and Vegetable Products 814"),
 * for the all-categories and all-nutrients pages: one column on phones, up to three.
 */
export default function LinkGrid({ items }: { items: { key: string; href: string; label: React.ReactNode; aside?: React.ReactNode }[] }) {
    return (
        <ul className="m-0 grid list-none grid-cols-1 gap-2.5 p-0 sm:grid-cols-2 lg:grid-cols-3">
            {items.map(item => (
                <li key={item.key} className="flex min-w-0">
                    <IntentLink href={item.href}
                        className="group flex min-h-12 min-w-0 flex-1 items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-2.5 text-[15px] font-semibold text-inherit no-underline transition-colors outline-none hover:border-primary/40 hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background">
                        <span className="min-w-0">{item.label}</span>
                        {item.aside && <span className="shrink-0 text-sm font-normal text-subtle-foreground tabular-nums">{item.aside}</span>}
                    </IntentLink>
                </li>
            ))}
        </ul>
    );
}
