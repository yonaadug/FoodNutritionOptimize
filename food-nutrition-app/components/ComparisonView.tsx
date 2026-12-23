'use client';

import { useId, useMemo, useState } from 'react';
import type { Food } from '@/lib/food-types';
import FoodLink from '@/components/food/FoodLink';
import CustomAmount from '@/components/food/CustomAmount';
import ServingSelect, { CUSTOM_SERVING } from '@/components/food/ServingSelect';
import { servingOptions } from '@/lib/food-page';
import {
    basisChoices, basisFromChoice, choiceOfBasis, compareServings, initialBasis, normalizeBasis, optionAtGrams, preparationHint,
    type Anchor, type CardChoice, type ComparedServing, type CompareBasis,
} from '@/lib/compare-weights';
import { FALLBACK_GRAMS, type MassUnit } from '@/lib/serving-scale';
import NutritionLabel from './NutritionLabel';
import Icon from '@/components/ui/Icon';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cardVariants } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from '@/components/ui/native-select';
import { shortFoodName, splitFoodName } from '@/components/planner/nutrients';
import { cn } from '@/lib/utils';

interface ComparisonViewProps {
    foods: Food[];
    onClose: () => void;
    /** The food page's food and serving, when Compare opens from a food page. */
    anchor?: Anchor;
}

const FOLLOW = 'follow';

/**
 * Side-by-side Nutrition Facts labels. "Compare at" puts every food on the same weight;
 * each label's own menu can still override it, and the panel says when weights differ.
 */
export default function ComparisonView({ foods, onClose, anchor }: ComparisonViewProps) {
    const titleId = useId();
    const basisId = useId();
    const statusId = useId();
    // Equal weights by default: the weight the food page shows, or 100 g in the planner.
    const [basis, setBasis] = useState<CompareBasis>(() => initialBasis(anchor));
    const [customBasis, setCustomBasis] = useState<{ text: string; unit: MassUnit }>({ text: '100', unit: 'g' });
    const [overrides, setOverrides] = useState<Record<number, CardChoice>>({});

    const choices = useMemo(() => basisChoices(foods, anchor), [foods, anchor]);
    // A setting the menu no longer offers (its food was removed) falls back sensibly.
    const active = useMemo(() => normalizeBasis(basis, foods, anchor), [basis, foods, anchor]);
    const comparison = useMemo(() => compareServings(foods, active, overrides, anchor), [foods, active, overrides, anchor]);
    // What each label shows while it follows "Compare at", for its menu's "same as" entry.
    const following = useMemo(() => compareServings(foods, active, {}, anchor), [foods, active, anchor]);
    const hint = useMemo(() => preparationHint(foods.map(f => f.description)), [foods]);

    const chooseBasis = (value: string) => {
        setBasis(basisFromChoice(value, customBasis));
        setOverrides({}); // "Compare at" puts every label on that weight
    };
    const setCustom = (text: string, unit: MassUnit) => {
        setCustomBasis({ text, unit });
        setBasis({ kind: 'custom', text, unit });
        setOverrides({});
    };
    const sameForAll = () => {
        if (active.kind === 'usual') setBasis({ kind: 'standard', id: 'w-100g' });
        setOverrides({});
    };

    const shared = active.kind === 'usual' ? null : following.servings[0]?.grams ?? null;
    const differing = comparison.servings.filter(s => shared === null || Math.abs(s.grams - shared) > 1e-9);
    const nameOf = (id: number) => shortFoodName(foods.find(f => f.id === id)?.description ?? '');

    return (
        <section className={cn(cardVariants(), 'min-w-0 gap-4 px-5 py-6 sm:px-6')} aria-labelledby={titleId} id="compare">
            <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                    <h2 className="text-2xl" id={titleId}>Compare nutrition labels</h2>
                    <p className="mt-1 text-[15px] text-muted-foreground">Every label is scaled from USDA&apos;s values per 100 g. Scroll sideways to see every food.</p>
                </div>
                <Button type="button" variant="ghost" className="-mt-1 -mr-2" onClick={onClose}><Icon name="x" size={15} /> Close</Button>
            </div>
            {foods.length === 0 ? (
                <p className="text-subtle-foreground">Add some foods to compare them here.</p>
            ) : (
                <>
                    <div className="flex flex-wrap items-start gap-3" data-testid="compare-basis">
                        <div className="flex max-w-[380px] min-w-0 flex-[1_1_260px] flex-col gap-1.5">
                            <Label htmlFor={basisId}>Compare at</Label>
                            <NativeSelect id={basisId} wrapperClassName="w-full" value={choiceOfBasis(active)} onChange={e => chooseBasis(e.target.value)} aria-describedby={statusId}>
                                <NativeSelectOptGroup label="Same weight for every food">
                                    {choices.filter(c => c.group === 'weight').map(c => <NativeSelectOption key={c.value} value={c.value}>{c.label}</NativeSelectOption>)}
                                </NativeSelectOptGroup>
                                {choices.some(c => c.group === 'food') && (
                                    <NativeSelectOptGroup label="Every food at one food’s serving">
                                        {choices.filter(c => c.group === 'food').map(c => <NativeSelectOption key={c.value} value={c.value}>{c.label}</NativeSelectOption>)}
                                    </NativeSelectOptGroup>
                                )}
                                <NativeSelectOptGroup label="Other">
                                    {choices.filter(c => c.group === 'other').map(c => <NativeSelectOption key={c.value} value={c.value}>{c.label}</NativeSelectOption>)}
                                </NativeSelectOptGroup>
                            </NativeSelect>
                        </div>
                        {active.kind === 'custom' && (
                            <CustomAmount text={customBasis.text} unit={customBasis.unit} onChange={setCustom} className="flex-[1_1_200px]"
                                label="Amount for every food" fallbackNote={`Showing ${FALLBACK_GRAMS} g for now.`} />
                        )}
                    </div>
                    <div id={statusId} role="status" className="empty:hidden" data-testid="compare-status" data-same={comparison.sameWeight}>
                        {foods.length > 1 && comparison.sameWeight ? (
                            <p className="flex items-center gap-1.5 text-sm text-success"><Icon name="check" size={14} /> All {foods.length} labels show {comparison.basisLabel ?? comparison.servings[0].label}, so you can compare them directly.</p>
                        ) : foods.length > 1 ? (
                            <Alert variant="warning">
                                <Icon name="alert" size={16} />
                                <AlertDescription className="text-foreground">
                                    <p className="text-sm"><span className="font-bold">Not the same weight.</span>{' '}
                                        {comparison.servings.map((s, i) => <span key={s.foodId}>{i > 0 && ', '}{nameOf(s.foodId)} {s.label}</span>)}.
                                        {' '}Amounts aren&apos;t directly comparable.</p>
                                    <Button type="button" variant="outline" className="mt-1.5 h-auto min-h-11 py-2 whitespace-normal" onClick={sameForAll}>
                                        Put every food at {active.kind === 'usual' ? '100 g' : comparison.basisLabel}
                                    </Button>
                                </AlertDescription>
                            </Alert>
                        ) : null}
                    </div>
                    {hint && (
                        <Alert variant="info" data-testid="prep-hint">
                            <Icon name="info" size={16} />
                            <AlertDescription className="text-sm">{hint}</AlertDescription>
                        </Alert>
                    )}
                    <div className="grid snap-x snap-mandatory auto-cols-[minmax(280px,320px)] grid-flow-col gap-4 overflow-x-auto pb-3 max-[560px]:auto-cols-[86%] [&>*]:snap-start" role="list">
                        {foods.map((f, i) => (
                            <LabelCard key={f.id} food={f} serving={comparison.servings[i]} follow={following.servings[i]}
                                different={shared !== null && differing.includes(comparison.servings[i])}
                                onChoose={choice => setOverrides(o => {
                                    const next = { ...o };
                                    if (choice === null) delete next[f.id]; else next[f.id] = choice;
                                    return next;
                                })} />
                        ))}
                    </div>
                </>
            )}
        </section>
    );
}

interface LabelCardProps {
    food: Food;
    serving: ComparedServing;
    /** This food's serving while it follows "Compare at". */
    follow: ComparedServing;
    /** Its weight differs from "Compare at". */
    different: boolean;
    /** null: follow "Compare at" again. */
    onChoose: (choice: CardChoice | null) => void;
}

function LabelCard({ food, serving, follow, different, onChoose }: LabelCardProps) {
    const { options } = useMemo(() => servingOptions(food), [food]);
    const [custom, setCustom] = useState<{ text: string; unit: MassUnit } | null>(null);
    const selectId = useId();
    const { name, detail } = splitFoodName(food.description);

    // The food's own entry at the shared weight, or a "same as Compare at" entry when it has none.
    const followOption = optionAtGrams(options, follow.grams);
    const leading = followOption ? [] : [{ value: FOLLOW, label: `Same as Compare at: ${follow.label}` }];
    const value = custom !== null && !serving.followsBasis ? CUSTOM_SERVING
        : serving.followsBasis ? (followOption?.id ?? FOLLOW)
        : (optionAtGrams(options, serving.grams)?.id ?? CUSTOM_SERVING);

    const choose = (v: string) => {
        if (v === CUSTOM_SERVING) {
            const start = { text: String(Number(serving.grams.toFixed(2))), unit: 'g' as MassUnit };
            setCustom(start);
            onChoose({ kind: 'custom', ...start });
            return;
        }
        setCustom(null);
        const picked = options.find(o => o.id === v);
        // Picking the shared weight itself means following it again.
        if (v === FOLLOW || (picked && Math.abs(picked.grams - follow.grams) <= 1e-9)) onChoose(null);
        else onChoose({ kind: 'option', id: v });
    };

    return (
        <div role="listitem" className="flex min-w-0 flex-col gap-2.5" data-testid="compare-card" data-food-id={food.id} data-grams={serving.grams}>
            <div>
                <h3 className="font-sans text-[15px] font-bold" title={food.description}><FoodLink food={food}>{name}</FoodLink></h3>
                {detail && <p className="line-clamp-2 text-sm text-muted-foreground">{detail}</p>}
                <div className="mt-1.5 flex flex-wrap gap-2">
                    {food.food_category && <Badge variant="secondary" className="max-w-full">{food.food_category}</Badge>}
                    {different && <Badge variant="warning" data-testid="different-weight">Different weight</Badge>}
                </div>
            </div>
            <div className="flex flex-col gap-1.5">
                <Label htmlFor={selectId}>Serving size<span className="sr-only"> for {name}{detail ? `, ${detail}` : ''}</span></Label>
                <ServingSelect id={selectId} value={value} options={options} onChange={choose} leading={leading} wrapperClassName="w-full" />
            </div>
            {value === CUSTOM_SERVING && custom && (
                <CustomAmount text={custom.text} unit={custom.unit} context={name} fallbackNote={`Showing ${FALLBACK_GRAMS} g for now.`}
                    onChange={(text, unit) => { setCustom({ text, unit }); onChoose({ kind: 'custom', text, unit }); }} />
            )}
            <NutritionLabel food={food} grams={serving.grams} servingLabel={serving.label} />
        </div>
    );
}
