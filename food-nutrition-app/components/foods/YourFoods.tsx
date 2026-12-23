'use client';

import { useId, useState } from 'react';
import type { Food } from '@/lib/food-types';
import Icon from '@/components/ui/Icon';
import NumberInput from '@/components/ui/NumberInput';
import FoodLink from '@/components/food/FoodLink';
import { getPlanSnapshot, restorePlanSnapshot, type PlanStoreState } from '@/hooks/usePlan';
import { plannerActions, type FixedFood, type FoodLimits } from '@/hooks/usePlannerState';
import { householdAmount, splitFoodName, hasCoreData } from '@/components/planner/nutrients';
import { PANEL_SUB, PANEL_TITLE } from '@/components/planner/ui';
import { Spinner } from '@/components/ui/spinner';
import { friendlyServingLabel } from '@/lib/servings';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cardVariants } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { cn } from '@/lib/utils';

interface YourFoodsProps {
    foods: Food[];
    fixedFoods: FixedFood[];
    foodLimits: FoodLimits;
    onCompare: () => void;
    onTrySample: () => void;
    sampleLoading: boolean;
    sampleError?: string | null;
    /** Called after "Clear all" (the page keeps the welcome panel away so nothing jumps). */
    onCleared?: () => void;
}

/** The small bordered icon buttons on a basket row. */
const ROW_ICON = 'border-border bg-card text-foreground hover:border-input aria-expanded:border-primary aria-expanded:bg-primary-soft aria-expanded:text-primary-soft-foreground';
/** A small bold label over a group of controls. */
const FIELD_LABEL = 'text-[13px] font-bold text-chip-foreground';

export default function YourFoods({ foods, fixedFoods, foodLimits, onCompare, onTrySample, sampleLoading, sampleError, onCleared }: YourFoodsProps) {
    const [undo, setUndo] = useState<{ foods: Food[]; fixedFoods: FixedFood[]; foodLimits: FoodLimits; plan: PlanStoreState } | null>(null);
    const titleId = useId();
    const count = foods.length + fixedFoods.length;
    const limited = [...foods, ...fixedFoods.map(f => f.food)].filter(f => !hasCoreData(f)).length;

    const clearAll = () => {
        setUndo({ foods, fixedFoods, foodLimits, plan: getPlanSnapshot() });
        plannerActions.clearFoods();
        onCleared?.();
    };

    return (
        <section className={cn(cardVariants(), 'gap-4 p-5 sm:p-6')} aria-labelledby={titleId}>
            <div>
                <h2 className={PANEL_TITLE} id={titleId}>Your foods <span className="font-sans text-lg font-semibold text-subtle-foreground">({count})</span></h2>
                <p className={PANEL_SUB}>The planner decides how much of each to eat. Open a food to set a fixed amount or limits.</p>
            </div>

            {undo && count === 0 && (
                <div className="flex items-center gap-3 rounded-lg bg-surface-2 px-3.5 py-2.5 text-sm" role="status">
                    <span className="flex-1">Cleared {undo.foods.length + undo.fixedFoods.length} {undo.foods.length + undo.fixedFoods.length === 1 ? 'food' : 'foods'}.</span>
                    <Button type="button" variant="outline"
                        onClick={() => { plannerActions.restoreFoods(undo.foods, undo.fixedFoods, undo.foodLimits); restorePlanSnapshot(undo.plan); setUndo(null); }}>Undo</Button>
                </div>
            )}

            {count === 0 && !undo && (
                <div>
                    <EmptyState headingLevel={3} className="px-2 py-6" icon={<Icon name="leaf" />} title="No foods yet"
                        description={<>Search and tap <strong className="text-foreground">Add</strong>, or start from a ready-made day.</>}
                        action={(
                            <Button type="button" variant="outline" onClick={onTrySample} disabled={sampleLoading}>
                                {sampleLoading ? <><Spinner /> Building a sample day…</> : <><Icon name="sparkle" size={16} /> Try a sample day</>}
                            </Button>
                        )} />
                    {sampleError && <p role="alert" className="-mt-2 text-center text-sm font-semibold text-danger">{sampleError}</p>}
                </div>
            )}

            {count > 0 && (
                <>
                    <ul className="flex flex-col gap-2" aria-label="Your foods">
                        {[
                            ...foods.map(f => ({ food: f, grams: null as number | null })),
                            ...fixedFoods.map(f => ({ food: f.food, grams: f.grams as number | null })),
                        ].sort((a, b) => a.food.description.localeCompare(b.food.description)).map(({ food, grams }) => (
                            <BasketItem key={food.id} food={food} fixedGrams={grams} limits={grams === null ? foodLimits[food.id] : undefined} />
                        ))}
                    </ul>
                    {limited > 0 && (
                        <p className="flex items-start gap-1.5 text-[13px] font-semibold text-warning">
                            <Icon name="alert" size={14} className="mt-0.5 shrink-0" /> {limited} {limited === 1 ? 'food has' : 'foods have'} limited USDA data and may be undercounted.
                        </p>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                        <Button type="button" variant="outline" onClick={onCompare} disabled={count < 1}>
                            <Icon name="compare" size={15} /> Compare nutrition labels
                        </Button>
                        <span className="flex-1" />
                        <Button type="button" variant="ghost" className="text-danger hover:bg-danger-soft hover:text-danger" onClick={clearAll}>
                            <Icon name="trash" size={15} /> Clear all
                        </Button>
                    </div>
                </>
            )}
        </section>
    );
}

function BasketItem({ food, fixedGrams, limits }: { food: Food; fixedGrams: number | null; limits?: { min?: number; max?: number } }) {
    const [open, setOpen] = useState(false);
    const optionsId = useId();
    const radioId = useId();
    const { name, detail } = splitFoodName(food.description);
    const isFixed = fixedGrams !== null;

    let sub = 'Planner chooses the amount';
    if (isFixed) {
        const hh = householdAmount(food, fixedGrams);
        sub = `Fixed: ${fixedGrams} g${hh ? ` (${hh})` : ''}`;
    } else if (limits && (limits.min !== undefined || limits.max !== undefined)) {
        sub = `Planner chooses, ${limits.min !== undefined ? `at least ${Math.round(limits.min)} g` : ''}${limits.min !== undefined && limits.max !== undefined ? ', ' : ''}${limits.max !== undefined ? `at most ${Math.round(limits.max)} g` : ''}`;
    }

    return (
        <li className="rounded-lg border border-border bg-card duration-200 animate-in fade-in-0 slide-in-from-bottom-1 data-[fixed=true]:border-primary/45 data-[fixed=true]:bg-primary-soft/45" data-fixed={isFixed}>
            <div className="flex items-start gap-2 py-2.5 pr-2 pl-3.5">
                <div className="min-w-0 flex-1 text-[15px] font-semibold">
                    <div className="line-clamp-2" title={food.description}>
                        <FoodLink food={food}>
                            {name}{detail && <span className="font-normal text-muted-foreground">, {detail}</span>}
                        </FoodLink>
                    </div>
                    <div className="mt-0.5 text-[13px] font-normal text-subtle-foreground">
                        {isFixed && <Badge className="mr-1.5 align-[1px]"><Icon name="pin" size={11} /> Fixed</Badge>}{sub}
                    </div>
                    {food.recipe && food.recipe.uncounted.length > 0 && (
                        <div className="text-xs font-normal text-warning">Not counted: {food.recipe.uncounted.join(', ')}</div>
                    )}
                </div>
                <Button type="button" variant="ghost" size="icon-sm" className={ROW_ICON} aria-expanded={open} aria-controls={optionsId}
                    aria-label={`Options for ${food.description}`} title="More options" onClick={() => setOpen(o => !o)}>
                    <Icon name="sliders" size={15} />
                </Button>
                <Button type="button" variant="ghost" size="icon-sm" className={ROW_ICON} aria-label={`Remove ${food.description}`} title="Remove"
                    onClick={() => plannerActions.removeFood(food.id)}>
                    <Icon name="x" size={15} />
                </Button>
            </div>
            {open && (
                <div className="flex flex-col gap-3.5 border-t border-dashed border-border px-3.5 pt-3 pb-3.5 duration-200 animate-in fade-in-0" id={optionsId}>
                    <div className="flex flex-col gap-2.5">
                        <span className={FIELD_LABEL} id={`${radioId}-label`}>How much should I eat?</span>
                        <RadioGroup aria-labelledby={`${radioId}-label`} className="gap-2.5" value={isFixed ? 'fixed' : 'auto'}
                            onValueChange={v => plannerActions.setFixed(food, v === 'fixed' ? fixedGrams ?? 100 : null)}>
                            <div className="flex min-h-9 items-center gap-2.5">
                                <RadioGroupItem value="auto" id={`${radioId}-auto`} />
                                <Label htmlFor={`${radioId}-auto`} className="text-sm font-normal text-foreground">Let the planner choose</Label>
                            </div>
                            <div className="flex min-h-9 flex-wrap items-center gap-2.5">
                                <RadioGroupItem value="fixed" id={`${radioId}-fixed`} />
                                <Label htmlFor={`${radioId}-fixed`} className="text-sm font-normal text-foreground">I&apos;ll eat exactly</Label>
                                <NumberInput label={`Fixed amount of ${name} in grams`} hideLabel unit="g" className="w-[110px]"
                                    value={fixedGrams ?? undefined} placeholder="100"
                                    onChange={v => plannerActions.setFixed(food, v ?? 0)} />
                            </div>
                        </RadioGroup>
                    </div>
                    {!isFixed && (
                        <div className="flex flex-col gap-1.5">
                            <span className={FIELD_LABEL}>Limit the planner (optional)</span>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                                <NumberInput label="At least" unit="g" className="w-[110px]" value={limits?.min}
                                    onChange={v => plannerActions.setFoodLimit(food.id, 'min', v)} />
                                <NumberInput label="At most" unit="g" className="w-[110px]" value={limits?.max}
                                    onChange={v => plannerActions.setFoodLimit(food.id, 'max', v)} />
                            </div>
                            <ServingHints food={food} />
                        </div>
                    )}
                </div>
            )}
        </li>
    );
}

function ServingHints({ food }: { food: Food }) {
    const servings = (food.serving_sizes ?? [])
        .filter(s => s.weight_g > 0 && !/^100\s?g/i.test(s.label) && !/yield from|surface inch|cubic inch/i.test(s.label))
        .slice(0, 4);
    if (!servings.length) return null;
    return (
        <p className="text-xs text-subtle-foreground">
            For reference: {servings.map(s => `${friendlyServingLabel(s.label)} = ${Math.round(s.weight_g)} g`).join(' · ')}
        </p>
    );
}
