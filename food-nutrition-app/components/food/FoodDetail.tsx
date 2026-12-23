'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import IntentLink from '@/components/ui/IntentLink';
import { useRouter } from 'next/navigation';
import type { Food } from '@/lib/food-types';
import { servingForType, servingParam, type FoodTypeOption } from '@/lib/food-groups';
import { fmt, foodPath, keyNutrients, servingOptions } from '@/lib/food-page';
import { isFilled } from '@/lib/nutrient-fill';
import { typicalServing } from '@/lib/servings';
import { FALLBACK_GRAMS, amountLabel, labelNutrient, parseServingAmount, scaleAmount, type MassUnit } from '@/lib/serving-scale';
import { cn } from '@/lib/utils';
import NutritionLabel from '@/components/NutritionLabel';
import Icon from '@/components/ui/Icon';
import { Button } from '@/components/ui/button';
import { cardVariants } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { MeterRow } from '@/components/ui/meter';
import { plannerActions, usePlannerState } from '@/hooks/usePlannerState';
import { notify } from '@/hooks/useToasts';
import { displayFoodName, nv, shortFoodName } from '@/components/planner/nutrients';
import ComparePanel from './ComparePanel';
import CustomAmount from './CustomAmount';
import ServingSelect, { CUSTOM_SERVING } from './ServingSelect';
import { OlderEntryMark } from './FoodLink';
import NutrientTable from './NutrientTable';
import SafetySlot from './SafetySlot';
import TypeSwitcher from './TypeSwitcher';
import { onFoodViewed } from './onFoodViewed';

/**
 * The interactive heart of a food page, rendered on the server for the default
 * serving and then live in the browser: serving selector, Nutrition Facts,
 * nutrient table, and the plan / compare / share actions.
 */
export default function FoodDetail({ food, compareSuggestions, types = [], groupName }: {
    food: Food;
    compareSuggestions: Food[];
    /** Every type of this food (the Type switcher); fewer than two hides it. */
    types?: FoodTypeOption[];
    groupName?: string;
}) {
    const { options, defaultId } = useMemo(() => servingOptions(food), [food]);
    const [servingId, setServingId] = useState(defaultId);
    const [custom, setCustom] = useState<{ text: string; unit: MassUnit }>({ text: '150', unit: 'g' });
    const [comparing, setComparing] = useState(false);
    const selectId = useId();

    // Arriving from another type of this food: keep the serving chosen there (?serving=).
    useEffect(() => {
        const param = new URLSearchParams(window.location.search).get('serving');
        if (!param) return;
        const carried = servingForType(param, options);
        /* eslint-disable react-hooks/set-state-in-effect -- one-shot read of the address after hydration */
        if (carried) {
            setServingId(carried.servingId);
            if (carried.custom) setCustom(carried.custom);
        }
        /* eslint-enable react-hooks/set-state-in-effect */
        const url = new URL(window.location.href);
        url.searchParams.delete('serving');
        window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    }, [options]);

    const fdcId = food.fdc_id;
    const description = food.description;
    // What a history row shows: calories in a typical serving, and what the food is richest in.
    const viewSummary = useMemo(() => {
        const serving = typicalServing(food.serving_sizes, food);
        const kcal = nv(food, 'calories');
        const richIn = keyNutrients(food, serving.grams, 3, 20).map(k => k.label.replace(/ \(.*\)$/, ''));
        return [
            ...(kcal === null ? [] : [{ label: 'Calories', value: `${fmt(scaleAmount(kcal, serving.grams), 0)} kcal per ${serving.label}` }]),
            ...(richIn.length ? [{ label: 'Rich in', value: richIn.join(', ') }] : []),
        ];
    }, [food]);
    useEffect(() => {
        onFoodViewed({ fdcId, description, title: displayFoodName(description), path: foodPath({ fdc_id: fdcId, description }), summary: viewSummary });
    }, [fdcId, description, viewSummary]);

    const parsedCustom = parseServingAmount(custom.text, custom.unit);
    const customValid = parsedCustom.ok;
    const chosen = options.find(o => o.id === servingId) ?? options[0];
    const isCustom = servingId === CUSTOM_SERVING;
    // While the custom amount is being typed (empty or out of range), show 100 g.
    const grams = isCustom ? (parsedCustom.ok ? parsedCustom.grams : FALLBACK_GRAMS) : chosen.grams;
    const servingLabel = isCustom ? amountLabel(grams, parsedCustom.ok ? custom.unit : 'g') : chosen.label;
    const rich = useMemo(() => keyNutrients(food, grams, 5, 20), [food, grams]);
    const carry = servingParam({ servingId, options, defaultId, custom });

    const kcal = labelNutrient(food, 'calories', grams, '', null, 0);
    const olderInCard = kcal.olderEntry || rich.some(k => isFilled(food, k.key));

    return (
        <>
            <FoodActions food={food} grams={grams} servingLabel={servingLabel} gramsValid={!isCustom || customValid} comparing={comparing} onCompare={() => {
                setComparing(true);
                requestAnimationFrame(() => document.getElementById('compare-area')?.scrollIntoView({ behavior: 'smooth' }));
            }} />

            <div className="flex flex-col gap-3.5">
                <TypeSwitcher foodId={food.id} name={groupName ?? ''} types={groupName ? types : []} serving={carry}>
                    <div className="flex max-w-full min-w-0 flex-col gap-1.5">
                        <Label htmlFor={selectId}>Serving size</Label>
                        <ServingSelect id={selectId} value={servingId} options={options} onChange={setServingId} />
                    </div>
                </TypeSwitcher>
                {isCustom && (
                    <CustomAmount text={custom.text} unit={custom.unit} onChange={(text, unit) => setCustom({ text, unit })}
                        fallbackNote={`Showing ${FALLBACK_GRAMS} g for now.`} />
                )}
            </div>

            <section className={cn(cardVariants(), 'gap-5 rounded-2xl px-5 py-6 sm:p-[26px]')} aria-labelledby="per-serving-title">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <h2 className="text-2xl" id="per-serving-title">Per {servingLabel}</h2>
                    <p className="whitespace-nowrap tabular-nums" data-testid="serving-kcal">
                        <span className="font-heading text-[40px] leading-none font-semibold">{kcal.amount}</span>{kcal.olderEntry && <OlderEntryMark />}{' '}
                        <span>kcal</span>
                    </p>
                </div>
                {rich.length > 0 && (
                    <section aria-label="What this serving is richest in" className="flex flex-col gap-3.5">
                        <p className="text-[13px] font-bold tracking-[0.06em] text-subtle-foreground uppercase">Rich in</p>
                        {rich.map(k => (
                            <MeterRow key={k.key} name={k.label.replace(/ \(.*\)$/, '')} value={k.dvPct}
                                amount={<>{fmt(k.amount)} {k.unit}{isFilled(food, k.key) && <OlderEntryMark />}</>}
                                percent={`${fmt(k.dvPct, 0)}%`} />
                        ))}
                    </section>
                )}
                {(rich.length > 0 || olderInCard) && (
                    <p className="text-[13px] text-subtle-foreground">
                        {rich.length > 0 && <>% of Daily Value for adults, per serving. </>}
                        {olderInCard && <>† From USDA&apos;s older entry for this food, because this record has no measurement for it.</>}
                    </p>
                )}
            </section>

            <div className="mx-auto w-full max-w-[22rem]">
                <NutritionLabel food={food} grams={grams} servingLabel={servingLabel} titleAs="h2" micros="fda" />
            </div>
            <NutrientTable food={food} grams={grams} servingLabel={servingLabel} />
            <SafetySlot fdcId={fdcId} servingGrams={grams} />

            {comparing && <ComparePanel food={food} suggestions={compareSuggestions} onClose={() => setComparing(false)}
                anchor={{ foodId: food.id, grams, label: servingLabel }} />}
        </>
    );
}

interface FoodActionsProps {
    food: Food;
    /** The serving chosen on this page. */
    grams: number;
    servingLabel: string;
    gramsValid: boolean;
    comparing: boolean;
    onCompare: () => void;
}

function FoodActions({ food, grams, servingLabel, gramsValid, comparing, onCompare }: FoodActionsProps) {
    const state = usePlannerState();
    const router = useRouter();
    const openPlan = useRef<HTMLAnchorElement>(null);
    const [moveFocus, setMoveFocus] = useState(false);
    const name = shortFoodName(food.description);
    const fixed = state.fixedFoods.find(f => f.food.fdc_id === food.fdc_id);
    const inPlan = !!fixed || state.foods.some(f => f.fdc_id === food.fdc_id);
    const amount = Math.round(grams * 10) / 10;
    const toast = { action: { label: 'Open plan', onClick: () => router.push('/plan#foods') } };

    // The button that was just pressed is replaced by a link: keep keyboard users in place.
    useEffect(() => {
        if (moveFocus && inPlan) {
            openPlan.current?.focus();
            setMoveFocus(false); // eslint-disable-line react-hooks/set-state-in-effect -- one-shot request from the click
        }
    }, [moveFocus, inPlan]);

    const add = () => {
        plannerActions.addFood(food);
        setMoveFocus(true);
        notify(`Added ${name} to your plan. The planner will choose how much.`, toast);
    };

    const addExactly = () => {
        const target = fixed?.food ?? state.foods.find(f => f.fdc_id === food.fdc_id) ?? food;
        plannerActions.setFixed(target, amount);
        setMoveFocus(!inPlan);
        notify(`${name}: exactly ${servingLabel} in your plan. The rest of the day is planned around it.`, toast);
    };

    const share = async () => {
        const url = window.location.href;
        // The share sheet suits phones; on desktop, copying the link is what people expect.
        if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
            try { await navigator.share({ title: `${food.description}: nutrition facts`, url }); return; } catch (e) {
                if ((e as Error).name === 'AbortError') return;
            }
        }
        try {
            await navigator.clipboard.writeText(url);
            notify('Link copied.', { ms: 3000 });
        } catch {
            notify("Couldn't copy the link. You can copy it from the address bar.", { tone: 'info' });
        }
    };

    const exactLabel = fixed
        ? `Change to exactly ${fmt(amount)} g`
        : inPlan ? `Use exactly ${fmt(amount)} g instead` : `Add exactly ${fmt(amount)} g`;
    const showExact = gramsValid && fixed?.grams !== amount;

    return (
        <div className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-2.5">
                {inPlan ? (
                    <Button asChild variant="soft">
                        <IntentLink ref={openPlan} href="/plan#foods" data-testid="in-plan" className="whitespace-normal">
                            <Icon name="check" size={16} /> In your plan{fixed ? ` · exactly ${fmt(fixed.grams)} g` : ''} · Open plan
                        </IntentLink>
                    </Button>
                ) : (
                    <Button type="button" onClick={add}>
                        <Icon name="plus" size={16} /> Add to my plan
                    </Button>
                )}
                {showExact && (
                    <Button type="button" variant="soft" onClick={addExactly} title={`Keep ${servingLabel} fixed in your plan`}>
                        <Icon name="pin" size={15} /> {exactLabel}
                    </Button>
                )}
                <Button type="button" variant="outline" onClick={onCompare} aria-expanded={comparing}>
                    <Icon name="compare" size={16} /> Compare
                </Button>
                <Button type="button" variant="outline" onClick={share}>
                    <Icon name="share" size={16} /> Share
                </Button>
            </div>
            <p className="max-w-[40rem] text-[13px] text-subtle-foreground" data-testid="plan-hint">
                {fixed
                    ? `Your plan keeps exactly ${fmt(fixed.grams)} g of this and plans the rest of the day around it.`
                    : inPlan
                        ? 'The planner chooses how much of this to eat. To fix the amount, pick a serving below and use the button above.'
                        : 'Add to my plan lets the planner choose how much. Add exactly keeps the serving you pick below, and plans the rest of the day around it.'}
            </p>
        </div>
    );
}
