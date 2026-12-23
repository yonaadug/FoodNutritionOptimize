'use client';

import { OlderEntryMark } from '@/components/food/FoodLink';
import { isFilled } from '@/lib/nutrient-fill';
import type { Food } from '@/lib/food-types';
import { dailyValue, hasCoreData, nutrientLabel, nutrientUnit } from '@/components/planner/nutrients';
import { formatGrams, labelNutrient } from '@/lib/serving-scale';
import { cn } from '@/lib/utils';

interface NutritionLabelProps {
    food: Food;
    /** Amount the label describes, in grams (default 100 g). */
    grams?: number;
    /** Text shown as the serving size, e.g. "1 cup, chopped (91 g)". */
    servingLabel?: string;
    /** Heading level of "Nutrition Facts", to fit the page's outline. */
    titleAs?: 'h2' | 'h3' | 'h4';
    /** 'fda' lists only the four micronutrients the FDA requires (the rest are in a table beside it). */
    micros?: 'all' | 'fda';
}

const FDA_MICROS = ['vitamin_d_ug', 'calcium_mg', 'iron_mg', 'potassium_mg'];

const MAIN: { key: string; label?: string; bold?: boolean; indent?: boolean; dv?: boolean }[] = [
    { key: 'total_fat_g', label: 'Total Fat', bold: true, dv: true },
    { key: 'saturated_g', label: 'Saturated Fat', indent: true, dv: true },
    { key: 'trans_g', label: 'Trans Fat', indent: true },
    { key: 'cholesterol_mg', bold: true, dv: true },
    { key: 'sodium_mg', bold: true, dv: true },
    { key: 'carbohydrate_g', label: 'Total Carbohydrate', bold: true, dv: true },
    { key: 'fiber_g', label: 'Dietary Fiber', indent: true, dv: true },
    { key: 'sugars_g', label: 'Total Sugars', indent: true },
    { key: 'protein_g', bold: true },
];

const MICROS = [
    'vitamin_d_ug', 'calcium_mg', 'iron_mg', 'potassium_mg', 'vitamin_a_ug', 'vitamin_c_mg', 'vitamin_e_mg', 'vitamin_k_ug',
    'thiamin_mg', 'riboflavin_mg', 'niacin_mg', 'vitamin_b6_mg', 'folate_ug', 'vitamin_b12_ug', 'pantothenic_acid_mg',
    'choline_mg', 'magnesium_mg', 'phosphorus_mg', 'zinc_mg', 'copper_mg', 'manganese_mg', 'selenium_ug',
];

const EXTRA_UNITS: Record<string, string> = { trans_g: 'g', pantothenic_acid_mg: 'mg', phosphorus_mg: 'mg', choline_mg: 'mg' };

function unitOf(key: string) {
    return EXTRA_UNITS[key] ?? nutrientUnit(key);
}

/**
 * FDA-style Nutrition Facts label. Every number is scaled from the food's unrounded
 * per-100 g value and rounded only for display (lib/serving-scale.ts); % Daily Value
 * comes from the unrounded amount. Missing values show "—" (no data), never 0.
 */
export default function NutritionLabel({ food, grams = 100, servingLabel, titleAs: Title = 'h4', micros = 'all' }: NutritionLabelProps) {
    const show = (key: string, withDv: boolean) => labelNutrient(food, key, grams, unitOf(key), withDv ? dailyValue(key) : null);
    const kcal = labelNutrient(food, 'calories', grams, '', null, 0);
    const shownKeys = [...MAIN.map(r => r.key), ...(micros === 'fda' ? FDA_MICROS : MICROS)];
    const lowerBound = !!food.recipe?.incomplete?.some(k => k === 'calories' || shownKeys.includes(k));
    const usesOlderEntry = ['calories', ...MAIN.map(r => r.key), ...(micros === 'fda' ? FDA_MICROS : MICROS)].some(k => isFilled(food, k));

    return (
        // The FDA label's own look (Helvetica, black rules) on purpose: people recognise it. Colours are tokens, so it works in dark mode.
        <div data-nutrition-label="" className="rounded-sm border-2 border-foreground bg-card p-3.5 font-[family-name:Helvetica,Arial,sans-serif] text-[13px] leading-normal text-foreground">
            <div className="mb-1.5 border-b-8 border-foreground pb-1">
                <Title className="m-0 font-[family-name:inherit] text-[26px] leading-tight font-black tracking-[-0.01em]">Nutrition Facts</Title>
                <div className="mt-1 flex justify-between gap-2 text-sm font-bold">
                    <span>Serving size</span>
                    <span className="text-right" data-testid="label-serving">{servingLabel ?? `${formatGrams(grams)} g`}</span>
                </div>
            </div>

            {!hasCoreData(food) && (
                <p className="mb-1.5 rounded-[4px] bg-warning-soft px-2 py-1.5 text-xs text-warning">
                    USDA has limited data for this food. &ldquo;—&rdquo; means not measured.
                </p>
            )}

            <div className="mb-1 flex items-end justify-between border-b-4 border-foreground pb-1">
                <div>
                    <div className="text-xs font-bold">Amount per serving</div>
                    <div className="text-[22px] font-black">Calories</div>
                </div>
                <span className="text-[34px] leading-none font-black tabular-nums" data-nutrient="calories">{kcal.amount}{kcal.olderEntry && <OlderEntryMark />}</span>
            </div>

            <div className="border-b border-foreground py-0.5 text-right font-bold">% Daily Value*</div>

            {MAIN.map(row => {
                const v = show(row.key, !!row.dv);
                return (
                    <div key={row.key} data-nutrient={row.key} className={cn(
                        'flex justify-between gap-2 py-[3px]',
                        row.key !== 'protein_g' && 'border-b border-input',
                        row.indent && 'pl-3.5',
                        row.bold && 'font-bold',
                    )}>
                        <span>{row.label ?? nutrientLabel(row.key)} <span className="font-normal tabular-nums" data-amount>{v.amount}{v.olderEntry && <OlderEntryMark />}</span></span>
                        {v.dv !== null && <span className="font-bold tabular-nums" data-dv>{v.dv}</span>}
                    </div>
                );
            })}

            <div className="my-1.5 border-t-8 border-foreground" />

            <div className="text-xs">
                {(micros === 'fda' ? FDA_MICROS : MICROS).map(key => {
                    const raw = (food as unknown as Record<string, unknown>)[key];
                    if (raw === undefined) return null; // column not in this DB
                    const v = show(key, true);
                    return (
                        <div key={key} data-nutrient={key} className="flex justify-between gap-2 border-b border-border py-0.5">
                            <span>{nutrientLabel(key)} <span className="text-muted-foreground tabular-nums" data-amount>{v.amount}{v.olderEntry && <OlderEntryMark />}</span></span>
                            {v.dv !== null && <span className="font-bold tabular-nums" data-dv>{v.dv}</span>}
                        </div>
                    );
                })}
            </div>

            <div className="mt-1.5 border-t-4 border-foreground pt-1 text-[11px] leading-[1.35]">
                {lowerBound && <>≥ means at least this much: an ingredient has no data for that nutrient. </>}
                {usesOlderEntry && <>† From USDA&apos;s older entry for {food.recipe ? 'that ingredient' : 'this food'}, which has a value where the newest entry doesn&apos;t. </>}
                * The % Daily Value tells you how much a nutrient in a serving contributes to a daily diet. 2,000 calories a day is used for general nutrition advice. &ldquo;—&rdquo; = no data.
            </div>
        </div>
    );
}
