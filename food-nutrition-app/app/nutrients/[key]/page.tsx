import { isFilled } from '@/lib/nutrient-fill';
import type { Metadata } from 'next';
import IntentLink from '@/components/ui/IntentLink';
import { notFound } from 'next/navigation';
import { getBestSources, sortableNutrients } from '@/lib/db';
import { dailyValueOf, fmt, nutrientKeyFromSlug, nutrientName, nutrientUnitOf } from '@/lib/food-page';
import FoodResultRow from '@/components/explore/FoodResultRow';
import { FOOD_MOLECULES, moleculesFor, PageDecor } from '@/components/decor';
import Breadcrumb from '@/components/food/Breadcrumb';
import PageContainer from '@/components/shell/PageContainer';
import { Card } from '@/components/ui/card';

const LIMIT = 40;

function resolve(slug: string): string | null {
    return nutrientKeyFromSlug(slug, sortableNutrients().filter(k => k !== 'calories'));
}

const plainName = (key: string) => nutrientName(key).replace(/ \(.*\)$/, '');

export async function generateMetadata({ params, searchParams }: PageProps<'/nutrients/[key]'>): Promise<Metadata> {
    const { key: slug } = await params;
    const key = resolve(slug);
    if (!key) return { title: 'Nutrient not found', robots: { index: false } };
    const all = (await searchParams).all === '1';
    const name = plainName(key);
    const title = `Foods high in ${name}`;
    const description = `The best everyday food sources of ${name}, ranked by a realistic serving, with % Daily Value. USDA FoodData Central data.`;
    return {
        title,
        description,
        alternates: { canonical: `/nutrients/${slug}` },
        openGraph: { title, description, url: `/nutrients/${slug}` },
        ...(all ? { robots: { index: false, follow: true } } : {}),
    };
}

export default async function NutrientPage({ params, searchParams }: PageProps<'/nutrients/[key]'>) {
    const { key: slug } = await params;
    const key = resolve(slug);
    if (!key) notFound();
    const all = (await searchParams).all === '1';
    const foods = await getBestSources(key, { limit: LIMIT, everyday: !all });
    const name = plainName(key);
    const unit = nutrientUnitOf(key);
    const dv = dailyValueOf(key);

    return (
        <PageContainer className="flex flex-col gap-6 pt-10 pb-16 md:pt-14">
            {/* This nutrient's own molecule first, where there's a drawing of it. */}
            <PageDecor vine="right" molecules={moleculesFor([key], 4, FOOD_MOLECULES)} />
            <Breadcrumb items={[{ label: 'Foods', href: '/' }, { label: 'Nutrients', href: '/nutrients' }, { label: name }]} />
            <header className="flex flex-col gap-2">
                <h1 className="leading-[1.05]">Foods high in {name}</h1>
                <p className="text-[17px] text-muted-foreground">
                    {dv !== null && <>Daily Value: {fmt(dv)} {unit}. </>}
                    {all
                        ? 'Every food, ranked by a typical serving, including supplements, powders, organ meats and other specialty items.'
                        : 'Ranked by a typical serving, with familiar, well-measured foods first.'}
                    {' '}
                    <IntentLink href={all ? `/nutrients/${slug}` : `/nutrients/${slug}?all=1`} className="font-semibold text-primary underline underline-offset-2 hover:text-primary-hover">
                        {all ? 'Everyday foods only' : 'Include specialty foods'}
                    </IntentLink>
                </p>
            </header>
            <section aria-label={`Foods high in ${name}`}>
                {foods.length === 0 ? (
                    <Card className="px-6 text-subtle-foreground">No foods have data for {name} yet.</Card>
                ) : (
                    <ol className="m-0 flex list-none flex-col gap-3.5 p-0">
                        {foods.map(f => (
                            <FoodResultRow key={f.id} food={f} highlight={{
                                value: `${fmt(f.best.perServing)} ${unit}`,
                                sub: `${dv !== null ? `${fmt(f.best.perServing / dv * 100, 0)}% DV · ` : ''}per ${f.best.servingLabel}${isFilled(f, key) ? ' · from USDA’s older entry' : ''}`,
                            }} />
                        ))}
                    </ol>
                )}
            </section>
        </PageContainer>
    );
}
