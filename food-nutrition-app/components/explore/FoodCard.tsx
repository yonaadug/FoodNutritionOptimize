import IntentLink from '@/components/ui/IntentLink';
import type { Food } from '@/lib/food-types';
import { fmt, foodPath, keyNutrients } from '@/lib/food-page';
import { typicalServing } from '@/lib/servings';
import { scaleAmount } from '@/lib/serving-scale';
import { nv, splitFoodName } from '@/components/planner/nutrients';

/** A grid of FoodCards: two across on phones, three from 640px. */
export const FOOD_GRID = 'm-0 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-3 [&>li]:flex [&>li]:min-w-0';

/** A compact link to a food: name, calories per realistic serving, what it's richest in. Must sit inside a <li>. */
export default function FoodCard({ food }: { food: Food }) {
    const { name, detail } = splitFoodName(food.description);
    const serving = typicalServing(food.serving_sizes, food);
    const top = keyNutrients(food, serving.grams, 1)[0];
    const kcal = nv(food, 'calories');
    return (
        <IntentLink href={foodPath(food)} title={food.description}
            className="group flex min-w-0 flex-1 flex-col gap-0.5 rounded-xl border border-border bg-card p-4 text-inherit no-underline shadow-card transition-[border-color,box-shadow,transform] duration-150 outline-none hover:-translate-y-px hover:border-primary/40 hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:p-[18px]">
            <span className="font-heading text-lg leading-snug font-semibold group-hover:text-primary">{name}</span>
            <span className="truncate text-[13px] text-muted-foreground">{detail || ' '}</span>
            <span className="mt-1.5 text-[13px] text-muted-foreground tabular-nums">
                <b className="font-bold text-foreground">{kcal === null ? '—' : fmt(scaleAmount(kcal, serving.grams), 0)}</b> kcal per {serving.label}
            </span>
            {top && <span className="text-[13px] font-semibold text-primary">Rich in {top.label.replace(/ \(.*\)$/, '')}</span>}
        </IntentLink>
    );
}
