import IntentLink from '@/components/ui/IntentLink';

export interface BreadcrumbItem {
    label: React.ReactNode;
    /** Leave out for the last item, the page itself. */
    href?: string;
}

/**
 * The trail above a page's title, the same on every page: "Foods / Finfish and shellfish /
 * Cod", "Home / Privacy Policy". Every entry but the last is a link (a 44px target, by an
 * invisible hit area, so the line stays 20px); the last is the page itself
 * (aria-current="page").
 *
 * Root labels: "Foods" for the food, category, nutrient and methodology pages (the Foods
 * section of the header), "Home" for pages outside a section (the policies).
 */
export function Breadcrumb({ items }: { items: BreadcrumbItem[] }) {
    return (
        <nav aria-label="Breadcrumb">
            <ol className="m-0 flex list-none flex-wrap items-center gap-x-1.5 gap-y-1 p-0 text-sm text-subtle-foreground">
                {items.map((item, i) => (
                    <li key={i} className="flex min-w-0 items-center gap-1.5">
                        {i > 0 && <span aria-hidden="true">/</span>}
                        {item.href
                            ? (
                                <IntentLink href={item.href}
                                    className="relative text-muted-foreground no-underline after:absolute after:-inset-x-1 after:-inset-y-3 hover:text-primary hover:underline">
                                    {item.label}
                                </IntentLink>
                            )
                            : <span aria-current="page" className="font-semibold text-foreground">{item.label}</span>}
                    </li>
                ))}
            </ol>
        </nav>
    );
}

export default Breadcrumb;
