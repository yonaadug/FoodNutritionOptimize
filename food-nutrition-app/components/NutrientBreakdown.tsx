'use client';

import { useId, useMemo, useState } from 'react';
import FoodLink, { OlderEntryMark } from '@/components/food/FoodLink';
import { GOAL_KEYS, fmtNumber, nutrientLabel, nutrientUnit, splitFoodName } from '@/components/planner/nutrients';
import type { Food } from '@/lib/food-types';
import { isFilled } from '@/lib/nutrient-fill';
import { Label } from '@/components/ui/label';
import { Meter } from '@/components/ui/meter';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';

export interface BreakdownItem {
    name: string;
    fixed: boolean;
    /** For the link to its page, and to mark values from an older USDA entry. */
    food?: Pick<Food, 'fdc_id' | 'description' | 'recipe' | 'filledFrom'>;
    /** Absolute amounts in this plan (not per 100 g); null = no data. */
    amounts: Record<string, number | null>;
}

/** "Where does my iron come from?": per-food contribution to one nutrient. */
export default function NutrientBreakdown({ items, initial = 'protein_g' }: { items: BreakdownItem[]; initial?: string }) {
    const [nutrient, setNutrient] = useState(initial);
    const selectId = useId();
    const unit = nutrientUnit(nutrient);

    const { rows, missing } = useMemo(() => {
        const withVals = items.map(i => ({ ...i, value: i.amounts[nutrient] ?? null }));
        const total = withVals.reduce((s, i) => s + (i.value ?? 0), 0);
        return {
            rows: withVals.filter(i => (i.value ?? 0) > 0)
                .map(i => ({ ...i, pct: total > 0 ? ((i.value ?? 0) / total) * 100 : 0 }))
                .sort((a, b) => (b.value ?? 0) - (a.value ?? 0)),
            missing: withVals.filter(i => i.value === null).map(i => i.name),
        };
    }, [items, nutrient]);

    return (
        <div className="flex flex-col gap-4">
            <div className="flex max-w-[280px] flex-col gap-1.5">
                <Label htmlFor={selectId}>Nutrient</Label>
                <NativeSelect id={selectId} wrapperClassName="w-full" value={nutrient} onChange={e => setNutrient(e.target.value)}>
                    <NativeSelectOption value="calories">Calories</NativeSelectOption>
                    {GOAL_KEYS.map(k => <NativeSelectOption key={k} value={k}>{nutrientLabel(k)}</NativeSelectOption>)}
                </NativeSelect>
            </div>
            {rows.length === 0 ? (
                <p className="text-sm text-subtle-foreground">None of the foods in this plan provide {nutrientLabel(nutrient)}.</p>
            ) : (
                <ul className="flex flex-col gap-3">
                    {rows.map((r, i) => (
                        <li key={i} className="text-sm">
                            <div className="mb-1.5 flex justify-between gap-2">
                                <span className="min-w-0 font-semibold">
                                    {r.food ? <FoodLink food={r.food}>{splitFoodName(r.name).name}</FoodLink> : splitFoodName(r.name).name}
                                    {r.fixed && <span className="text-xs font-normal text-subtle-foreground"> (fixed)</span>}
                                </span>
                                <span className="shrink-0 text-right text-muted-foreground tabular-nums">{fmtNumber(r.value)} {unit}{isFilled(r.food, nutrient) && <OlderEntryMark />} · {Math.round(r.pct)}%</span>
                            </div>
                            {/* Fixed-amount foods in a quieter colour than the ones the planner chose. */}
                            <Meter value={r.pct} className={r.fixed ? 'h-2 [&>span]:bg-subtle-foreground' : 'h-2 [&>span]:bg-primary'} />
                        </li>
                    ))}
                </ul>
            )}
            {missing.length > 0 && (
                <p className="text-xs text-subtle-foreground">No data for: {missing.map(m => splitFoodName(m).name).join(', ')}.</p>
            )}
        </div>
    );
}
