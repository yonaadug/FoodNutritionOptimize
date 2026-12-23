'use client';

import { useEffect, useMemo } from 'react';
import IntentLink from '@/components/ui/IntentLink';
import { useRouter } from 'next/navigation';
import { OlderEntryMark } from '@/components/food/FoodLink';
import { Button } from '@/components/ui/button';
import { cardVariants } from '@/components/ui/card';
import Icon from '@/components/ui/Icon';
import { Meter } from '@/components/ui/meter';
import NutritionLabel from '@/components/NutritionLabel';
import { dailyValue, nutrientLabel, nutrientUnit } from '@/components/planner/nutrients';
import { plannerActions, usePlannerState } from '@/hooks/usePlannerState';
import { notify } from '@/hooks/useToasts';
import { fmt, nutrientName } from '@/lib/food-page';
import { filledKeys, isFilled } from '@/lib/nutrient-fill';
import { recipeServingsInPlan } from '@/lib/planner-recipes';
import { platedRange, type EditorState } from '@/lib/recipes/editor';
import { RECIPE_NUTRIENTS, recipeAsFood, recipeFoodId, UNTITLED_RECIPE } from '@/lib/recipes/nutrition';
import type { NutrientTotal, RecipeNutrition } from '@/lib/recipes/types';
import { cn } from '@/lib/utils';

const KEY_NUTRIENTS = ['protein_g', 'carbohydrate_g', 'fiber_g', 'total_fat_g', 'saturated_g', 'sodium_mg', 'iron_mg', 'calcium_mg', 'potassium_mg', 'vitamin_d_ug'];
const MORE_NUTRIENTS = [
    'vitamin_a_ug', 'vitamin_c_mg', 'vitamin_e_mg', 'vitamin_k_ug', 'thiamin_mg', 'riboflavin_mg', 'niacin_mg', 'vitamin_b6_mg',
    'folate_ug', 'vitamin_b12_ug', 'pantothenic_acid_mg', 'choline_mg', 'magnesium_mg', 'phosphorus_mg', 'zinc_mg', 'copper_mg',
    'manganese_mg', 'selenium_ug', 'sugars_g', 'cholesterol_mg',
];

/** The small print under the totals. */
const FOOTNOTE = 'text-[13px] text-subtle-foreground';

function amountText(t: NutrientTotal | undefined, unit: string): string {
    if (!t || t.value === null) return '—';
    return `${t.incomplete ? '≥ ' : ''}${fmt(t.value)} ${unit}`;
}

/** Name, amount and % Daily Value, with the bar under them (the bar is decoration: the numbers are in the text). */
function NutrientLine({ nutrientKey, total, older }: { nutrientKey: string; total: NutrientTotal | undefined; older: boolean }) {
    const dv = dailyValue(nutrientKey);
    const pct = dv && total?.value !== null && total?.value !== undefined ? Math.round((total.value / dv) * 100) : null;
    return (
        <li className="grid grid-cols-[minmax(0,1fr)_auto_3.25rem] items-baseline gap-x-3 gap-y-1.5 text-[15px]" data-nutrient={nutrientKey}>
            <span className="min-w-0 font-bold">{nutrientLabel(nutrientKey)}</span>
            <span className="text-right whitespace-nowrap tabular-nums">{amountText(total, nutrientUnit(nutrientKey))}{older && <OlderEntryMark />}</span>
            <span className="text-right whitespace-nowrap text-muted-foreground tabular-nums">{pct === null ? '' : `${total?.incomplete ? '≥ ' : ''}${pct}%`}</span>
            {pct !== null && <Meter value={pct} className="col-span-3" />}
        </li>
    );
}

/** Live per-serving totals, the FDA-style label and "Add to my plan". */
export default function RecipeTotals({ state, nutrition }: { state: EditorState; nutrition: RecipeNutrition }) {
    const router = useRouter();
    const hasData = nutrition.totalGrams > 0;
    const calories = nutrition.perServing.calories;
    const food = useMemo(
        () => recipeAsFood(nutrition, state.title, recipeFoodId(state.id), state.id),
        [nutrition, state.title, state.id],
    );
    const planner = usePlannerState();
    const servingsInPlan = recipeServingsInPlan(planner.fixedFoods, food.id);
    // Edits reach the plan, which then reads as out of date until it's made again.
    useEffect(() => { plannerActions.syncRecipe(food); }, [food]);
    const lowerBounds = useMemo(
        () => [...KEY_NUTRIENTS, ...MORE_NUTRIENTS].filter(k => nutrition.perServing[k]?.incomplete).map(nutrientLabel),
        [nutrition],
    );
    const range = state.platedMeal && calories?.value ? platedRange(calories.value) : null;
    const servingText = state.servings === 1
        ? `1 serving (${fmt(nutrition.servingGrams, 0)} g)`
        : `1 of ${fmt(state.servings)} servings (${fmt(nutrition.servingGrams, 0)} g)`;
    const olderEntries = state.rows.flatMap(r => {
        const nutrients = filledKeys(r.food, RECIPE_NUTRIENTS);
        return r.conversion.grams && nutrients.length > 0 ? [{ food: r.food!.description, nutrients }] : [];
    });

    const addToPlan = () => {
        plannerActions.addRecipeServing(food);
        const total = servingsInPlan + 1;
        notify(`Added one serving of ${state.title.trim() || UNTITLED_RECIPE} to your plan${total > 1 ? `, ${fmt(total)} servings in all` : ''}.`, {
            action: { label: 'Open plan', onClick: () => router.push('/plan#foods') },
        });
    };

    return (
        <aside className="flex min-w-0 flex-col gap-5" id="recipe-totals" aria-label="Nutrition per serving">
            {hasData && (
                // Below 960px the totals sit under the ingredients: this keeps the headline number in view while editing.
                // `bottom-bar-narrow`: the shell gives the footer room for it (globals.css).
                <a
                    href="#recipe-totals"
                    className="bottom-bar-narrow fixed inset-x-0 bottom-0 z-20 flex items-center justify-between gap-3 border-t border-input bg-card px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))] text-[15px] text-foreground no-underline shadow-lg min-[960px]:hidden"
                >
                    <span><strong className="tabular-nums">{calories?.incomplete ? '≥ ' : ''}{fmt(calories?.value, 0)} kcal</strong> per serving</span>
                    <span className="text-sm font-bold text-primary">See totals</span>
                </a>
            )}
            <section className={cn(cardVariants(), 'gap-3 px-5 sm:px-6')}>
                <h2 className="text-2xl">Per serving</h2>
                {!hasData ? (
                    <p className="text-[15px] text-muted-foreground">Add an ingredient with an amount to see the nutrition.</p>
                ) : (
                    <>
                        <div className="flex flex-col gap-0.5">
                            <p className="font-semibold text-muted-foreground" aria-live="polite" data-testid="calories-per-serving">
                                <span className="font-heading text-[40px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground tabular-nums">{calories?.incomplete ? '≥ ' : ''}{fmt(calories?.value, 0)}</span> kcal
                            </p>
                            {range && (
                                <p className="text-sm font-bold text-warning">Could be roughly {fmt(range.low, 0)} to {fmt(range.high, 0)} kcal.</p>
                            )}
                            <p className={FOOTNOTE}>{servingText}</p>
                        </div>
                        <ul className="mt-1 flex flex-col gap-3">
                            {KEY_NUTRIENTS.map(k => <NutrientLine key={k} nutrientKey={k} total={nutrition.perServing[k]} older={isFilled(food, k)} />)}
                        </ul>
                        <details className="group border-t border-border pt-1">
                            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-md font-bold text-primary hover:text-primary-hover [&::-webkit-details-marker]:hidden">
                                All vitamins and minerals
                                <Icon name="chevronDown" size={18} className="flex-none transition-transform group-open:rotate-180" />
                            </summary>
                            <ul className="flex flex-col gap-3 pt-1 pb-2">
                                {MORE_NUTRIENTS.map(k => <NutrientLine key={k} nutrientKey={k} total={nutrition.perServing[k]} older={isFilled(food, k)} />)}
                            </ul>
                        </details>

                        {nutrition.uncounted.length > 0 && (
                            <p className="rounded-sm bg-warning-soft px-3 py-2 text-[13px] text-foreground wrap-anywhere" data-testid="uncounted-note">
                                Not counted: {nutrition.uncounted.join(', ')}. Give {nutrition.uncounted.length === 1 ? 'it' : 'them'} an amount and a food to include {nutrition.uncounted.length === 1 ? 'it' : 'them'}.
                            </p>
                        )}
                        {lowerBounds.length > 0 && (
                            <p className={FOOTNOTE}>
                                ≥ means at least this much: USDA has no value for {lowerBounds.length > 4 ? 'some nutrients' : lowerBounds.join(', ')} in one or more ingredients.
                            </p>
                        )}
                        {olderEntries.length > 0 && (
                            <p className={FOOTNOTE} data-testid="recipe-older-entries">
                                † From USDA&apos;s older entry for {olderEntries.length === 1 ? olderEntries[0].food : 'some ingredients'}, where the newest entry has no value:{' '}
                                {olderEntries.length === 1
                                    ? olderEntries[0].nutrients.map(nutrientName).join(', ')
                                    : olderEntries.map(e => `${e.food} (${e.nutrients.slice(0, 3).map(nutrientName).join(', ')}${e.nutrients.length > 3 ? ` and ${e.nutrients.length - 3} more` : ''})`).join('; ')}.{' '}
                                <IntentLink href="/methodology#older-entries">Why we do this</IntentLink>
                            </p>
                        )}
                        <p className={FOOTNOTE}>
                            Totals add up the ingredients as listed. Cooking changes water weight and can reduce some vitamins, so treat these as a close guide.
                        </p>

                        {servingsInPlan > 0 ? (
                            <div className="mt-1 flex flex-col gap-2.5" data-testid="recipe-in-plan">
                                <Button asChild variant="soft" className="h-auto min-h-11 w-full py-2 whitespace-normal">
                                    <IntentLink href="/plan#foods">
                                        <Icon name="check" size={16} /> In your plan: {fmt(servingsInPlan)} {servingsInPlan === 1 ? 'serving' : 'servings'} · Open plan
                                    </IntentLink>
                                </Button>
                                <div className="flex flex-wrap gap-2">
                                    <Button variant="secondary" onClick={addToPlan}>
                                        <Icon name="plus" size={14} /> Add another serving
                                    </Button>
                                    <Button variant="ghost" onClick={() => plannerActions.removeRecipeServing(food.id)}>
                                        Remove one
                                    </Button>
                                </div>
                            </div>
                        ) : (
                            <Button className="mt-1 w-full" onClick={addToPlan}>
                                <Icon name="plus" size={16} /> Add a serving to my plan
                            </Button>
                        )}
                    </>
                )}
            </section>

            {hasData && (
                <NutritionLabel food={food} grams={nutrition.servingGrams} servingLabel={servingText} titleAs="h3" micros="fda" />
            )}
        </aside>
    );
}
