import IntentLink from '@/components/ui/IntentLink';

/**
 * "Foods / Finfish and shellfish / Cod" above a food, category or nutrient page. Every
 * entry but the last is a link; the last is the page itself.
 */
export default function Breadcrumb({ items }: { items: { label: React.ReactNode; href?: string }[] }) {
    return (
        <nav aria-label="Breadcrumb">
            <ol className="flex flex-wrap items-center gap-1.5 text-sm text-subtle-foreground">
                {items.map((item, i) => (
                    <li key={i} className="flex min-w-0 items-center gap-1.5">
                        {i > 0 && <span aria-hidden="true">/</span>}
                        {item.href
                            ? <IntentLink href={item.href} className="text-muted-foreground no-underline hover:text-primary hover:underline">{item.label}</IntentLink>
                            : <span aria-current="page" className="font-semibold text-foreground">{item.label}</span>}
                    </li>
                ))}
            </ol>
        </nav>
    );
}
