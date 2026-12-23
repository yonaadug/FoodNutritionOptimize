import IntentLink from '@/components/ui/IntentLink';
import type { Food } from '@/lib/food-types';
import { datasetInfo, fmt, foodPath, resultNutrients } from '@/lib/food-page';
import { typicalServing } from '@/lib/servings';
import { scaleAmount } from '@/lib/serving-scale';
import { hasCoreData, nv, splitFoodName } from '@/components/planner/nutrients';
import { Badge } from '@/components/ui/badge';
import Icon from '@/components/ui/Icon';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

/** USDA Foundation in soft green (as the previews), the other datasets outlined. */
export function DatasetBadge({ dataType, short = false, className }: { dataType: string | null | undefined; short?: boolean; className?: string }) {
    const info = datasetInfo(dataType);
    return (
        <Badge variant={info.tone === 'success' ? 'default' : 'outline'} title={info.name} className={className}>
            {short ? info.badge.replace(/^USDA /, '') : info.badge}
        </Badge>
    );
}

/** "Limited data": USDA has little or no nutrient data for this food. */
export function LimitedDataBadge({ title }: { title?: string }) {
    return <Badge variant="warning" title={title}><Icon name="alert" size={12} /> Limited data</Badge>;
}

/** The card a result sits on. The link inside it (or the card itself) carries the focus ring. */
export const RESULT_CARD = 'rounded-xl border border-border bg-card text-card-foreground shadow-card transition-[border-color,box-shadow] duration-150';

/** The classes of a result link; FoodSearch's arrow keys move between `[data-result-link]`. */
export const RESULT_LINK = 'group/result flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2.5 rounded-xl px-5 py-5 text-inherit no-underline outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:px-6 sm:py-[22px]';

/** Result cards while results load (hidden from screen readers: the status line says "Searching…"). */
export function ResultCardSkeleton({ count = 5 }: { count?: number }) {
    return (
        <div aria-hidden="true" className="flex flex-col gap-3.5">
            {Array.from({ length: count }, (_, i) => (
                <div key={i} className={cn(RESULT_CARD, 'flex items-center justify-between gap-4 px-6 py-5')}>
                    <div className="flex flex-1 flex-col gap-2.5">
                        <Skeleton className="h-[18px] rounded-full" style={{ width: `${50 + ((i * 17) % 30)}%` }} />
                        <div className="flex gap-2"><Skeleton className="h-5 w-28 rounded-full" /><Skeleton className="h-5 w-24 rounded-full" /></div>
                        <Skeleton className="h-3.5 w-[55%] rounded-full" />
                    </div>
                    <Skeleton className="h-8 w-16 rounded-xl" />
                </div>
            ))}
        </div>
    );
}

interface FoodResultRowProps {
    food: Food;
    /** Highlighted amount (best-sources lists), e.g. "14 mcg". */
    highlight?: { value: string; sub?: string };
    /** Called when the row is opened (client parents only). */
    onOpen?: () => void;
}

/**
 * One food in a list: name, category, data source, then calories and a few key
 * nutrients per realistic serving. The whole card is a link. No hooks, so it
 * renders on the server (category and nutrient pages) and in the live search.
 */
export default function FoodResultRow({ food, highlight, onOpen }: FoodResultRowProps) {
    const { name, detail } = splitFoodName(food.description);
    return (
        <li className={cn(RESULT_CARD, 'hover:border-primary/40')}>
            <IntentLink href={foodPath(food)} className={RESULT_LINK} data-result-link="" onClick={onOpen}>
                <ResultBody food={food} highlight={highlight} name={<>
                    <span className="font-heading text-[22px] font-semibold transition-colors group-hover/result:text-primary">{name}</span>
                    {detail && <span className="text-subtle-foreground">, {detail}</span>}
                </>} />
            </IntentLink>
        </li>
    );
}

/**
 * What a result link holds: the name line given, category and data source, then
 * calories and a few key nutrients per realistic serving of `food`.
 */
export function ResultBody({ food, name, highlight }: { food: Food; name: React.ReactNode; highlight?: FoodResultRowProps['highlight'] }) {
    const serving = typicalServing(food.serving_sizes, food);
    const ok = hasCoreData(food);
    const kcal = nv(food, 'calories');
    const nutrients = ok ? resultNutrients(food, serving.grams) : [];
    return (
        <>
            <div className="flex min-w-0 flex-[1_1_18rem] flex-col gap-2">
                <p className="line-clamp-2 text-lg leading-snug" title={food.description}>{name}</p>
                <div className="flex flex-wrap gap-2">
                    {food.food_category && <Badge variant="secondary">{food.food_category}</Badge>}
                    <DatasetBadge dataType={food.data_type} />
                </div>
                {ok ? (
                    <p className="flex flex-wrap gap-x-1.5 text-[15px] text-chip-foreground tabular-nums">
                        {nutrients.map((n, i) => (
                            <span key={n.key}>
                                {i > 0 && <span aria-hidden="true" className="mr-1.5">·</span>}
                                <strong className="font-bold text-foreground">{fmt(n.amount)} {n.unit}</strong> {n.label}
                            </span>
                        ))}
                    </p>
                ) : (
                    <p><LimitedDataBadge /></p>
                )}
            </div>
            {highlight ? (
                <p className="flex max-w-full flex-col leading-tight tabular-nums sm:max-w-[13rem] sm:items-end sm:text-right">
                    <span className="font-heading text-[26px] font-semibold whitespace-nowrap">{highlight.value}</span>
                    {highlight.sub && <span className="line-clamp-2 text-[13px] text-subtle-foreground">{highlight.sub}</span>}
                </p>
            ) : ok && (
                <p className="flex flex-col leading-tight tabular-nums sm:items-end sm:text-right">
                    <span className="whitespace-nowrap">
                        <span className="font-heading text-[30px] font-semibold">{kcal === null ? '—' : fmt(scaleAmount(kcal, serving.grams), 0)}</span>{' '}
                        <span className="text-sm">kcal</span>
                    </span>
                    <span className="text-[13px] text-subtle-foreground">per {serving.label}</span>
                </p>
            )}
        </>
    );
}
