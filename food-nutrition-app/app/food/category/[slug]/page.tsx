import type { Metadata } from 'next';
import IntentLink from '@/components/ui/IntentLink';
import { notFound } from 'next/navigation';
import { getCategories, getFoodsInCategory } from '@/lib/db';
import FoodResultRow from '@/components/explore/FoodResultRow';
import { FOOD_MOLECULES, moleculesFor, PageDecor } from '@/components/decor';
import Breadcrumb from '@/components/food/Breadcrumb';
import PageContainer from '@/components/shell/PageContainer';
import { Button } from '@/components/ui/button';
import Icon from '@/components/ui/Icon';

const PAGE_SIZE = 40;

async function findCategory(slug: string) {
    return (await getCategories()).find(c => c.slug === slug) ?? null;
}

/** What a category's foods are known for, to put the relevant molecule drawings first. */
const CATEGORY_NUTRIENTS: [RegExp, string[]][] = [
    [/fish|shellfish/i, ['vitamin_d_ug', 'niacin_mg']],
    [/vegetable|legume/i, ['folate_ug', 'vitamin_a_ug', 'vitamin_c_mg']],
    [/fruit/i, ['vitamin_c_mg', 'vitamin_a_ug']],
    [/dairy|egg/i, ['riboflavin_mg', 'vitamin_d_ug', 'vitamin_a_ug']],
    [/beef|pork|poultry|lamb|veal|game|sausage/i, ['niacin_mg', 'vitamin_b6_mg', 'riboflavin_mg']],
    [/cereal|grain|baked/i, ['niacin_mg', 'folate_ug', 'riboflavin_mg']],
    [/nut|seed/i, ['vitamin_b6_mg', 'folate_ug']],
];

function categoryMolecules(category: string) {
    const keys = CATEGORY_NUTRIENTS.find(([re]) => re.test(category))?.[1] ?? [];
    return moleculesFor(keys, 4, FOOD_MOLECULES);
}

function pageParam(v: string | string[] | undefined): number {
    const n = Number.parseInt((Array.isArray(v) ? v[0] : v) ?? '1', 10);
    return Number.isSafeInteger(n) && n > 0 ? n : 1;
}

export async function generateMetadata({ params, searchParams }: PageProps<'/food/category/[slug]'>): Promise<Metadata> {
    const { slug } = await params;
    const cat = await findCategory(slug);
    if (!cat) return { title: 'Category not found', robots: { index: false } };
    const page = pageParam((await searchParams).page);
    const path = `/food/category/${slug}${page > 1 ? `?page=${page}` : ''}`;
    const title = `${cat.category}: nutrition facts${page > 1 ? ` (page ${page})` : ''}`;
    const description = `Calories, protein, vitamins and minerals for ${cat.count.toLocaleString('en-US')} foods in ${cat.category}, per realistic serving, from USDA FoodData Central.`;
    return { title, description, alternates: { canonical: path }, openGraph: { title, description, url: path } };
}

export default async function CategoryPage({ params, searchParams }: PageProps<'/food/category/[slug]'>) {
    const { slug } = await params;
    const cat = await findCategory(slug);
    if (!cat) notFound();
    const page = pageParam((await searchParams).page);
    const result = await getFoodsInCategory(cat.category, page, PAGE_SIZE);
    if (page > 1 && result.foods.length === 0) notFound();
    const href = (p: number) => `/food/category/${slug}${p > 1 ? `?page=${p}` : ''}`;

    return (
        <PageContainer className="flex flex-col gap-6 pt-10 pb-16 md:pt-14">
            <PageDecor vine="right" molecules={categoryMolecules(cat.category)} />
            <Breadcrumb items={[{ label: 'Foods', href: '/' }, { label: 'Categories', href: '/food/category' }, { label: cat.category }]} />
            <header className="flex flex-col gap-2">
                <h1 className="leading-[1.05] [overflow-wrap:anywhere]">{cat.category}</h1>
                <p className="text-[17px] text-muted-foreground">{result.total.toLocaleString('en-US')} foods, USDA&apos;s newest measurements first.{result.totalPages > 1 && ` Page ${result.page} of ${result.totalPages}.`}</p>
            </header>
            <section className="flex flex-col gap-5" aria-label={`Foods in ${cat.category}`}>
                <ul className="m-0 flex list-none flex-col gap-3.5 p-0">
                    {result.foods.map(f => <FoodResultRow key={f.id} food={f} />)}
                </ul>
                {result.totalPages > 1 && (
                    <nav className="flex items-center justify-between gap-3 border-t border-border pt-5" aria-label="Pages">
                        {result.page > 1
                            ? <Button asChild variant="outline"><IntentLink href={href(result.page - 1)} rel="prev"><Icon name="arrowLeft" size={15} /> Previous</IntentLink></Button>
                            : <span />}
                        <span className="text-sm text-subtle-foreground tabular-nums">Page {result.page} of {result.totalPages}</span>
                        {result.page < result.totalPages
                            ? <Button asChild variant="outline"><IntentLink href={href(result.page + 1)} rel="next">Next <Icon name="arrowRight" size={15} /></IntentLink></Button>
                            : <span />}
                    </nav>
                )}
            </section>
        </PageContainer>
    );
}
