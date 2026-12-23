import type { Metadata } from 'next';
import IntentLink from '@/components/ui/IntentLink';
import { getCategories, getDbInfo, getTopHits, searchFoodGroups, SEARCH_MAX_QUERY_LENGTH } from '@/lib/db';
import { categorySlug, nutrientName, nutrientSlug } from '@/lib/food-page';
import { SITE_TAGLINE } from '@/lib/nav';
import FoodCard, { FOOD_GRID } from '@/components/explore/FoodCard';
import FoodSearch, { type InitialSearch } from '@/components/explore/FoodSearch';
import PlanNudge, { LegacyPlannerRedirect } from '@/components/explore/PlanNudge';
import { HOME_CATEGORIES, NUTRIENT_SHORTCUTS, POPULAR_QUERIES } from '@/components/explore/home-data';
import { PageDecor } from '@/components/decor';
import PageContainer from '@/components/shell/PageContainer';
import { cardVariants } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import Icon from '@/components/ui/Icon';
import { cn } from '@/lib/utils';

function queryParam(v: string | string[] | undefined): string {
    const q = Array.isArray(v) ? v[0] : v;
    return (q ?? '').trim().slice(0, SEARCH_MAX_QUERY_LENGTH);
}

export async function generateMetadata({ searchParams }: PageProps<'/'>): Promise<Metadata> {
    const q = queryParam((await searchParams).q);
    if (q) {
        // Search result pages are for people, not for the index.
        return { title: `“${q}” nutrition search`, robots: { index: false, follow: true }, alternates: { canonical: '/' } };
    }
    return { alternates: { canonical: '/' } };
}

export default async function Home({ searchParams }: PageProps<'/'>) {
    const q = queryParam((await searchParams).q);
    let initial: InitialSearch | null = null;
    if (q.length >= 2) {
        const r = await searchFoodGroups(q, 1, 20);
        initial = { query: q, groups: r.groups, total: r.total, entries: r.entries, totalPages: r.totalPages };
    }
    const { foodCount } = getDbInfo();
    const about = Math.round(foodCount / 100) * 100;

    return (
        <PageContainer className="flex flex-col gap-14 pt-14 pb-16 md:pt-24">
            <PageDecor vine="left" />
            <LegacyPlannerRedirect />
            <FoodSearch initial={initial} foodCount={foodCount} headingId="home-title" hero={<>
                {about > 0 && <p className="text-[13px] font-bold tracking-[0.12em] text-eyebrow uppercase md:text-sm">USDA data for about {about.toLocaleString('en-US')} foods</p>}
                <h1 id="home-title" className="text-5xl leading-[1.05] tracking-[-0.02em] md:text-[4rem]">What&apos;s in your food?</h1>
                <p className="max-w-[35rem] text-lg text-muted-foreground">{SITE_TAGLINE}</p>
            </>}>
                <BrowseSections />
            </FoodSearch>
        </PageContainer>
    );
}

/** A browse section's heading, with an "All ..." link on the right when there's more. */
function SectionHead({ id, title, more }: { id: string; title: string; more?: { href: string; label: string } }) {
    return (
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h2 className="text-[1.375rem] md:text-2xl" id={id}>{title}</h2>
            {more && (
                <IntentLink href={more.href} className="inline-flex min-h-11 items-center gap-1 text-[15px] font-semibold text-primary no-underline hover:text-primary-hover hover:underline">
                    {more.label} <Icon name="arrowRight" size={14} />
                </IntentLink>
            )}
        </div>
    );
}

const CHIP_LIST = 'm-0 flex list-none flex-wrap gap-2 p-0';

/** What the home page offers before anyone types. */
async function BrowseSections() {
    const [popular, categories] = await Promise.all([getTopHits(POPULAR_QUERIES), getCategories()]);
    const counts = new Map(categories.map(c => [c.category, c.count]));

    return (
        <div className="flex flex-col gap-12">
            <section className="flex flex-col gap-4" aria-labelledby="popular-title">
                <SectionHead id="popular-title" title="Popular foods" />
                <ul className={FOOD_GRID}>
                    {popular.map(food => <li key={food.id}><FoodCard food={food} /></li>)}
                </ul>
            </section>

            <section className="flex flex-col gap-3" aria-labelledby="categories-title">
                <SectionHead id="categories-title" title="Browse by category" more={{ href: '/food/category', label: 'All categories' }} />
                <ul className={CHIP_LIST}>
                    {HOME_CATEGORIES.filter(c => counts.has(c.category)).map(c => (
                        <li key={c.category}>
                            <Chip asChild>
                                <IntentLink href={`/food/category/${categorySlug(c.category)}`}>
                                    {c.label} <span className="text-[13px] font-normal text-subtle-foreground tabular-nums">{counts.get(c.category)}</span>
                                </IntentLink>
                            </Chip>
                        </li>
                    ))}
                </ul>
            </section>

            <section className="flex flex-col gap-3" aria-labelledby="nutrients-title">
                <SectionHead id="nutrients-title" title="Best sources of" more={{ href: '/nutrients', label: 'All nutrients' }} />
                <ul className={CHIP_LIST}>
                    {NUTRIENT_SHORTCUTS.map(key => (
                        <li key={key}>
                            <Chip asChild>
                                <IntentLink href={`/nutrients/${nutrientSlug(key)}`}>{nutrientName(key).replace(/ \(.*\)$/, '')}</IntentLink>
                            </Chip>
                        </li>
                    ))}
                </ul>
            </section>

            <section className={cn(cardVariants({ variant: 'soft' }), 'flex-row flex-wrap items-center justify-between gap-4 p-[22px] sm:p-6')} aria-labelledby="plan-title">
                <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-1.5">
                    <h2 className="text-xl md:text-[1.375rem]" id="plan-title">Planning a whole day?</h2>
                    <p className="text-[15px] text-muted-foreground">Pick foods you like, set your goals, and get amounts in grams and household servings that meet them.</p>
                </div>
                <PlanNudge />
            </section>
        </div>
    );
}
