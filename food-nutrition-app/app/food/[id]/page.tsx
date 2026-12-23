import type { Metadata } from 'next';
import IntentLink from '@/components/ui/IntentLink';
import { notFound, permanentRedirect } from 'next/navigation';
import { getFoodByFdcId, getFoodsByFdcIds, getFoodTypes, getRelatedFoods } from '@/lib/db';
import { foodGroupOf } from '@/lib/food-groups';
import type { Food } from '@/lib/food-types';
import { categorySlug, datasetInfo, fdcUrl, fmt, foodPath, formatPublicationDate, keyNutrients, nutrientName, parseFoodParam, resultNutrients } from '@/lib/food-page';
import { olderEntrySources } from '@/lib/nutrient-fill';
import { typicalServing } from '@/lib/servings';
import { scaleAmount } from '@/lib/serving-scale';
import { cn } from '@/lib/utils';
import { dataSourceLabel, displayFoodName, hasCoreData, nv, splitFoodName } from '@/components/planner/nutrients';
import FoodCard, { FOOD_GRID } from '@/components/explore/FoodCard';
import { DatasetBadge, LimitedDataBadge } from '@/components/explore/FoodResultRow';
import Breadcrumb from '@/components/ui/breadcrumb';
import FoodDetail from '@/components/food/FoodDetail';
import { FOOD_MOLECULES, moleculesFor, PageDecor } from '@/components/decor';
import PageContainer from '@/components/shell/PageContainer';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { cardVariants } from '@/components/ui/card';
import Icon from '@/components/ui/Icon';

async function loadFood(idParam: string): Promise<Food | null> {
    const parsed = parseFoodParam(idParam);
    if (!parsed) return null;
    return (await getFoodByFdcId(parsed.fdcId)) ?? null;
}

const displayName = (food: Food) => displayFoodName(food.description);

export async function generateMetadata({ params }: PageProps<'/food/[id]'>): Promise<Metadata> {
    const food = await loadFood((await params).id);
    if (!food) return { title: 'Food not found', robots: { index: false } };

    const title = `${displayName(food)}: nutrition facts`;
    const serving = typicalServing(food.serving_sizes, food);
    const kcal = nv(food, 'calories');
    const amounts = resultNutrients(food, serving.grams, 3).map(n => `${fmt(n.amount)} ${n.unit} ${n.label.replace(/ \(.*\)$/, '').toLowerCase()}`);
    const description = `${food.description}, per ${serving.label}: ${kcal === null ? '' : `${fmt(scaleAmount(kcal, serving.grams), 0)} calories, `}${amounts.join(', ')}. Full vitamins and minerals with % Daily Value, from USDA FoodData Central.`;
    // A superseded record's page is a pointer: the replacement is the page to index.
    const replacement = food.superseded_by_fdc_id ? await getFoodByFdcId(food.superseded_by_fdc_id) : undefined;
    const canonical = foodPath(replacement ?? food);

    return {
        title,
        description,
        alternates: { canonical },
        openGraph: { type: 'article', title, description, url: foodPath(food) },
        twitter: { card: 'summary', title, description },
    };
}

export default async function FoodPage({ params }: PageProps<'/food/[id]'>) {
    const { id } = await params;
    const food = await loadFood(id);
    if (!food) notFound();

    const canonical = foodPath(food);
    if (`/food/${id}` !== canonical) permanentRedirect(canonical);

    const sources = olderEntrySources(food);
    const [related, replacement, types, sourceFoods] = await Promise.all([
        getRelatedFoods(food),
        food.superseded_by_fdc_id ? getFoodByFdcId(food.superseded_by_fdc_id) : Promise.resolve(undefined),
        getFoodTypes(food),
        sources.length > 0 ? getFoodsByFdcIds(sources.map(s => s.fdcId)) : Promise.resolve([]),
    ]);
    const { name, detail } = splitFoodName(food.description);
    const dataset = datasetInfo(food.data_type);
    const published = formatPublicationDate(food.publication_date);
    const compareSuggestions = [...related.forms.slice(0, 5), ...related.similar.slice(0, 3)];
    // The Type switcher lists this food's types: "Other forms" keeps only the forms it doesn't.
    const typeIds = new Set(types.map(t => t.id));
    const otherForms = related.forms.filter(f => !typeIds.has(f.id));
    // Every other entry this food's values came from, cited in full under "Where this data comes from".
    const sourceById = new Map(sourceFoods.map(f => [f.fdc_id, f]));
    const citedSources = sources.flatMap(s => {
        const entry = sourceById.get(s.fdcId);
        return entry ? [{ ...s, entry }] : [];
    });
    const listNutrients = (keys: string[]) => keys.map(nutrientName).join(', ').replace(/, ([^,]*)$/, ' and $1');

    // Molecule drawings for what this food is rich in (vitamin D on fish, folate on greens).
    const serving = typicalServing(food.serving_sizes, food);
    const decor = moleculesFor(keyNutrients(food, serving.grams, 12, 5).map(k => k.key), 4, FOOD_MOLECULES);

    return (
        <PageContainer className="flex flex-col gap-7 pt-10 pb-16 md:pt-14">
            <PageDecor vine="right" molecules={decor} />
            <Breadcrumb items={[
                { label: 'Foods', href: '/' },
                ...(food.food_category ? [{ label: food.food_category, href: `/food/category/${categorySlug(food.food_category)}` }] : []),
                { label: name },
            ]} />

            <header className="flex flex-col gap-3.5">
                <h1 className="text-[2.5rem] leading-[1.05] tracking-[-0.02em] [overflow-wrap:anywhere] sm:text-5xl md:text-[3.25rem]">
                    {name}
                    {detail && <span className="mt-1.5 block font-heading text-xl leading-snug font-normal tracking-normal text-muted-foreground sm:text-2xl">{detail}</span>}
                </h1>
                <div className="flex flex-wrap gap-2">
                    <DatasetBadge dataType={food.data_type} />
                    {!hasCoreData(food) && <LimitedDataBadge />}
                </div>
            </header>

            {replacement && (
                <Alert variant="info" role="note">
                    <Icon name="info" />
                    <AlertDescription className="block text-primary-soft-foreground [&_a]:font-semibold">
                        USDA has newer measurements for this food.{' '}
                        <IntentLink href={foodPath(replacement)}>See {displayName(replacement)} in {datasetInfo(replacement.data_type).name}</IntentLink>.
                        This older {dataset.name} record is kept for reference.
                    </AlertDescription>
                </Alert>
            )}

            <FoodDetail food={food} compareSuggestions={compareSuggestions} types={types} groupName={foodGroupOf(food.description).name} />

            {otherForms.length > 0 && (
                <section className="flex flex-col gap-4" aria-labelledby="forms-title">
                    <h2 className="text-[1.375rem] md:text-2xl" id="forms-title">Other forms of {name.toLowerCase()}</h2>
                    <ul className={FOOD_GRID}>
                        {otherForms.map(f => <li key={f.id}><FoodCard food={f} /></li>)}
                    </ul>
                </section>
            )}

            {related.similar.length > 0 && (
                <section className="flex flex-col gap-4" aria-labelledby="similar-title">
                    <h2 className="text-[1.375rem] md:text-2xl" id="similar-title">Nutritionally similar foods</h2>
                    <ul className={FOOD_GRID}>
                        {related.similar.map(f => <li key={f.id}><FoodCard food={f} /></li>)}
                    </ul>
                </section>
            )}

            <section className={cn(cardVariants({ variant: 'soft' }), 'gap-3 px-5 py-[22px] text-sm sm:px-6')} aria-labelledby="source-title">
                <h2 className="text-xl" id="source-title">Where this data comes from</h2>
                <p className="text-muted-foreground">{dataset.blurb}</p>
                <dl className="m-0 grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-x-6 gap-y-2.5 [&_dd]:m-0 [&_dt]:text-[13px] [&_dt]:font-bold [&_dt]:text-subtle-foreground">
                    <div>
                        <dt>Dataset</dt>
                        <dd>USDA FoodData Central, {dataset.name}</dd>
                    </div>
                    <div>
                        <dt>FDC ID</dt>
                        <dd>
                            <a href={fdcUrl(food.fdc_id)} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 text-primary underline underline-offset-2">
                                {food.fdc_id} <Icon name="external" size={13} className="align-[-2px]" /><span className="sr-only"> (opens USDA FoodData Central in a new tab)</span>
                            </a>
                        </dd>
                    </div>
                    {published && (
                        <div>
                            <dt>Published</dt>
                            <dd>{published}</dd>
                        </div>
                    )}
                    {food.source_release && (
                        <div>
                            <dt>Release used</dt>
                            <dd>{food.source_release}</dd>
                        </div>
                    )}
                    {citedSources.length > 0 && (
                        <div className="col-span-full">
                            <dt>{citedSources.length === 1 ? 'Values from another entry' : 'Values from other entries'}</dt>
                            <dd>
                                <ul className="mt-0.5 mb-1.5 grid list-disc gap-1 pl-[18px]" data-testid="older-entry-sources">
                                    {citedSources.map(({ fdcId, keys, entry }) => {
                                        const entryPublished = formatPublicationDate(entry.publication_date);
                                        return (
                                            <li key={fdcId}>
                                                <strong>{listNutrients(keys)}</strong>: from{' '}
                                                <IntentLink href={foodPath(entry)}>{entry.description}</IntentLink>, USDA FoodData Central,{' '}
                                                {datasetInfo(entry.data_type).name}, FDC ID{' '}
                                                <a href={fdcUrl(entry.fdc_id)} target="_blank" rel="noreferrer">
                                                    {entry.fdc_id} <Icon name="external" size={13} className="align-[-2px]" /><span className="sr-only"> (opens USDA FoodData Central in a new tab)</span>
                                                </a>
                                                {entryPublished ? `, published ${entryPublished}` : ''}.
                                            </li>
                                        );
                                    })}
                                </ul>
                                This record has no value for {citedSources.length === 1 && citedSources[0].keys.length === 1 ? 'it' : 'these'}, so
                                USDA&apos;s older entry for the same food supplies {citedSources.length === 1 && citedSources[0].keys.length === 1 ? 'it' : 'them'}, marked †.
                                Values measured in this record are never replaced.
                            </dd>
                        </div>
                    )}
                    {related.equivalents.length > 0 && (
                        <div>
                            <dt>Same food elsewhere</dt>
                            <dd>
                                {related.equivalents.map((f, i) => (
                                    <span key={f.id}>{i > 0 && ', '}<IntentLink href={foodPath(f)} className="inline-flex min-h-11 items-center text-primary underline underline-offset-2">{dataSourceLabel(f.data_type) ?? f.description}</IntentLink></span>
                                ))}
                            </dd>
                        </div>
                    )}
                </dl>
                <p className="text-[13px] text-subtle-foreground">Values are per 100 g of edible portion, scaled to the serving you choose. USDA data is public domain. For general information, not medical advice.</p>
            </section>
        </PageContainer>
    );
}
