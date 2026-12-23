'use client';

import type { Food } from '@/lib/food-types';
import Icon from '@/components/ui/Icon';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import FoodLink from '@/components/food/FoodLink';
import { dataSourceLabel, fmtNumber, hasCoreData, nv, splitFoodName } from '@/components/planner/nutrients';
import { cn } from '@/lib/utils';

/** Add / Added, for a food in a list (aria-pressed shows which). */
export const ADD_BUTTON = 'min-w-[5.5rem] aria-pressed:border-success aria-pressed:bg-success-soft aria-pressed:text-success';

/** A row in a list of foods: rows are divided by a line, and lay themselves out (the list is plain). */
export const ROW = 'flex items-center gap-3 border-b border-border px-1 py-3 last:border-b-0';

/** The name line, category chip, calories and protein per 100 g, and data source of a food in a row. */
export function FoodRowMain({ food, name }: { food: Food; name: React.ReactNode }) {
    const ok = hasCoreData(food);
    const source = dataSourceLabel(food.data_type);
    return (
        <div className="min-w-0 flex-1">
            <div className="line-clamp-2 text-[15px] leading-snug" title={food.description}>
                <FoodLink food={food}>{name}</FoodLink>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[13px] text-subtle-foreground">
                {food.food_category && <Badge variant="secondary" className="max-w-full">{food.food_category}</Badge>}
                {ok ? (
                    <span className="tabular-nums">
                        <b className="font-bold text-foreground">{fmtNumber(nv(food, 'calories'), { decimals: 0 })}</b> kcal · <b className="font-bold text-foreground">{fmtNumber(nv(food, 'protein_g'))}</b> g protein <span className="text-subtle-foreground">per 100 g</span>
                    </span>
                ) : (
                    <Badge variant="warning" title="USDA has little or no nutrient data for this food, so plans may undercount it.">
                        <Icon name="alert" size={12} /> Limited data
                    </Badge>
                )}
                {source && <span className="text-xs">{source}</span>}
            </div>
        </div>
    );
}

interface FoodRowProps {
    food: Food;
    added: boolean;
    onToggle: (food: Food) => void;
    /** Optional highlighted value, e.g. "38 g protein". */
    highlight?: string;
    /** Small text under the highlight, e.g. "per 1 cup". */
    highlightSub?: string;
}

/** One compact, scannable search/browse result. Designed for long USDA names and thousands of results. */
export default function FoodRow({ food, added, onToggle, highlight, highlightSub }: FoodRowProps) {
    const { name, detail } = splitFoodName(food.description);
    return (
        <li className={ROW}>
            <FoodRowMain food={food} name={<>
                <span className="font-bold">{name}</span>
                {detail && <span className="text-muted-foreground">, {detail}</span>}
            </>} />
            {highlight && (
                <span className="flex max-w-[40%] flex-none flex-col items-end gap-0.5">
                    <Badge className="tabular-nums">{highlight}</Badge>
                    {highlightSub && <span className="text-right text-xs leading-tight text-subtle-foreground">{highlightSub}</span>}
                </span>
            )}
            <Button
                type="button"
                variant="outline"
                className={ADD_BUTTON}
                aria-pressed={added}
                aria-label={added ? `Remove ${food.description} from your foods` : `Add ${food.description} to your foods`}
                onClick={() => onToggle(food)}
            >
                {added ? <><Icon name="check" size={14} /> Added</> : <><Icon name="plus" size={14} /> Add</>}
            </Button>
        </li>
    );
}

export function FoodRowSkeleton({ count = 5 }: { count?: number }) {
    return (
        <div aria-hidden="true">
            {Array.from({ length: count }, (_, i) => (
                <div className={cn(ROW, 'py-3.5')} key={i}>
                    <div className="flex flex-1 flex-col gap-2">
                        <Skeleton className="h-3.5 rounded-full" style={{ width: `${60 + ((i * 17) % 30)}%` }} />
                        <Skeleton className="h-2.5 w-2/5 rounded-full" />
                    </div>
                    <Skeleton className="h-9 w-20 rounded-full" />
                </div>
            ))}
        </div>
    );
}
