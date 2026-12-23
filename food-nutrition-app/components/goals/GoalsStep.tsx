'use client';

import { useId, useState } from 'react';
import Icon from '@/components/ui/Icon';
import NumberInput from '@/components/ui/NumberInput';
import { plannerActions, type PlannerState } from '@/hooks/usePlannerState';
import { DEFAULT_PORTION_SERVINGS, GOAL_PRESETS, countGoals, fdaGoal, isGoalOn, type GoalRange } from '@/components/planner/goals';
import { NUTRIENT_GROUPS, dailyValue, fmtNumber, nutrientLabel, nutrientUnit, referenceKind, upperLimit } from '@/components/planner/nutrients';
import { Disclosure, GROUP_LABEL, PANEL_SUB, PANEL_TITLE, SETTING_ROW } from '@/components/planner/ui';
import { Badge } from '@/components/ui/badge';
import { cardVariants } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';

/** A preset is a card around a radio: the whole card picks it, the ring shows the choice. */
const PRESET_CARD = cn(
    'group/preset relative flex cursor-pointer flex-col gap-1.5 rounded-xl border-[1.5px] border-border bg-card p-4 transition-[border-color,box-shadow,transform] duration-150',
    'hover:-translate-y-px hover:border-input has-checked:border-primary has-checked:bg-primary-soft/40 has-checked:ring-[3px] has-checked:ring-primary-soft',
    'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring',
    // Five cards: 3 + 2 on a desktop rather than 4 + a lonely "Custom".
    'min-[900px]:col-span-2 min-[900px]:nth-[n+4]:col-span-3',
);
const PRESET_TITLE = 'flex flex-wrap items-center gap-x-2 gap-y-1.5 pr-8 font-heading text-lg font-semibold leading-snug';
const PRESET_CHECK = 'absolute top-4 right-4 grid size-5 shrink-0 place-items-center rounded-full border-[1.5px] border-input text-transparent group-has-checked/preset:border-primary group-has-checked/preset:bg-primary group-has-checked/preset:text-primary-foreground';
const SETTING_TITLE = 'font-bold';
const SETTING_HELP = 'text-sm text-muted-foreground';

export default function GoalsStep({ state }: { state: PlannerState }) {
    const presetsId = useId();
    const fineId = useId();
    const portionId = useId();
    const ulId = useId();
    const n = countGoals(state.goals);

    return (
        <div className="flex flex-col gap-6">
            <section className={cn(cardVariants(), 'gap-5 p-5 sm:p-6')} aria-labelledby={presetsId}>
                <div>
                    <h2 className={PANEL_TITLE} id={presetsId}>What are you aiming for?</h2>
                    <p className={PANEL_SUB}>Pick a starting point. You can fine-tune any goal below.</p>
                </div>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3 min-[900px]:grid-cols-6" role="radiogroup" aria-labelledby={presetsId}>
                    {GOAL_PRESETS.map(p => (
                        <label key={p.id} className={PRESET_CARD}>
                            <input type="radio" className="sr-only" name="goal-preset" value={p.id} checked={state.presetId === p.id}
                                onChange={() => plannerActions.applyPreset(p.id)} />
                            <span className={PRESET_TITLE}>
                                {p.title}
                                {p.id === 'essentials' && <Badge variant="success" className="font-sans">Recommended</Badge>}
                                <span className={PRESET_CHECK}><Icon name="check" size={12} strokeWidth={3} /></span>
                            </span>
                            <span className="text-sm text-muted-foreground">{p.blurb}</span>
                            <span className="mt-auto pt-1 text-[13px] text-subtle-foreground tabular-nums">{countGoals(p.goals)} goals · {p.calories.min?.toLocaleString()}–{p.calories.max?.toLocaleString()} kcal</span>
                        </label>
                    ))}
                    <label className={PRESET_CARD}>
                        <input type="radio" className="sr-only" name="goal-preset" value="custom" checked={state.presetId === 'custom'}
                            onChange={() => { plannerActions.applyPreset('custom'); const el = document.getElementById(fineId) as HTMLDetailsElement | null; if (el) { el.open = true; el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }} />
                        <span className={PRESET_TITLE}>
                            Custom
                            <span className={PRESET_CHECK}><Icon name="check" size={12} strokeWidth={3} /></span>
                        </span>
                        <span className="text-sm text-muted-foreground">Set your own. Any change below switches to Custom automatically.</span>
                        <span className="mt-auto pt-1 text-[13px] text-subtle-foreground">{state.presetId === 'custom' ? `${n} goals on` : 'Edit goals below'}</span>
                    </label>
                </div>
            </section>

            <section className={cn(cardVariants(), 'gap-0 p-5 sm:p-6')} aria-label="Calories and portions">
                <div className={SETTING_ROW}>
                    <div className="min-w-0 flex-[1_1_260px]">
                        <div className={SETTING_TITLE}>Daily calories</div>
                        <div className={SETTING_HELP}>The plan uses the fewest calories that still meet your goals, within this range. Leave a box empty for no limit.</div>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                        <NumberInput label="Between" unit="" className="w-[110px]" value={state.calories.min} placeholder="no min"
                            onChange={v => plannerActions.setCalories({ ...state.calories, min: v })} />
                        <NumberInput label="and" unit="kcal" className="w-[110px]" value={state.calories.max} placeholder="no max"
                            onChange={v => plannerActions.setCalories({ ...state.calories, max: v })} />
                    </div>
                </div>
                <div className={SETTING_ROW}>
                    <div className="min-w-0 flex-[1_1_260px]">
                        <div className={SETTING_TITLE} id={portionId}>Keep portions realistic</div>
                        <div className={SETTING_HELP}>
                            {state.portionCap.enabled
                                ? <>Stops the plan from leaning on one food (like a kilo of spinach). A serving is USDA&apos;s usual amount for that food, such as 1 cup of milk or 1 oz of nuts; foods without one count 100 g as a serving. Limits you set on a single food always win.</>
                                : <>Off: the planner may use as much of any one food as it needs. Limits you set on a single food in step 1 still apply.</>}
                        </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                        <Switch checked={state.portionCap.enabled} aria-labelledby={portionId}
                            onCheckedChange={checked => plannerActions.setPortionCap({ ...state.portionCap, enabled: checked })} />
                        {state.portionCap.enabled && (
                            <>
                                <NumberInput label="At most" unit="servings" className="w-[72px]" min={1} step={1}
                                    value={state.portionCap.servings ?? DEFAULT_PORTION_SERVINGS}
                                    onChange={v => plannerActions.setPortionCap({ ...state.portionCap, servings: v ?? DEFAULT_PORTION_SERVINGS })} />
                                <NumberInput label="or" unit="g of each food" className="w-[110px]" min={1}
                                    value={state.portionCap.grams}
                                    onChange={v => plannerActions.setPortionCap({ ...state.portionCap, grams: v ?? 300 })} />
                            </>
                        )}
                    </div>
                </div>
                <div className={SETTING_ROW}>
                    <div className="min-w-0 flex-[1_1_260px]">
                        <div className={SETTING_TITLE} id={ulId}>Respect safe upper limits <Badge variant="secondary" className="ml-1 align-[1px]">Optional</Badge></div>
                        <div className={SETTING_HELP}>
                            Also keeps nutrients like iron, zinc and selenium under the adult Tolerable Upper Intake Level.
                            These are safety checks, not extra goals. Limits that only apply to supplements (such as magnesium&apos;s) are skipped.
                        </div>
                    </div>
                    <Switch checked={state.upperLimits} aria-labelledby={ulId}
                        onCheckedChange={checked => plannerActions.setUpperLimits(checked)} />
                </div>
            </section>

            <Disclosure id={fineId} summary={<>
                <Icon name="sliders" size={16} /> Fine-tune individual goals
                <Badge variant="secondary" className="ml-auto">{n} on</Badge>
            </>}>
                <p className="mb-5 text-sm text-muted-foreground">
                    Switch a goal off to ignore it. &ldquo;At least&rdquo; is a minimum to reach and &ldquo;at most&rdquo; is a limit to stay under.
                    Reference values are FDA Daily Values unless noted. Total sugars is off by default because the FDA value is for <em>added</em> sugars only.
                </p>
                {NUTRIENT_GROUPS.map(g => (
                    <div className="mt-6 first-of-type:mt-0" key={g.id}>
                        <h4 className={cn(GROUP_LABEL, 'mb-1')}>{g.title}</h4>
                        {g.keys.map(k => <GoalRow key={k} nutrient={k} goal={state.goals[k]} />)}
                    </div>
                ))}
            </Disclosure>
        </div>
    );
}

function GoalRow({ nutrient, goal }: { nutrient: string; goal: GoalRange | undefined }) {
    const on = isGoalOn(goal);
    const label = nutrientLabel(nutrient);
    const unit = nutrientUnit(nutrient);
    const dv = dailyValue(nutrient);
    const ref = fdaGoal(nutrient);
    const ul = upperLimit(nutrient);
    const set = (r: GoalRange) => plannerActions.setGoal(nutrient, r);
    const minInputId = useId();
    // Nutrients with no official target (EPA, DHA) have nothing sensible to switch on to:
    // ask for an amount instead of silently setting "at least 0".
    const [askAmount, setAskAmount] = useState(false);
    const hasTarget = dv !== null;

    return (
        <div className="group/goal grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2 border-b border-border py-2.5 sm:grid-cols-[auto_minmax(120px,1fr)_auto_auto]" data-on={on || askAmount}>
            <Switch checked={on || askAmount} aria-label={`${label} goal`}
                onCheckedChange={checked => {
                    if (!checked) { setAskAmount(false); set({}); return; }
                    if (hasTarget) { set(ref); return; }
                    setAskAmount(true);
                    requestAnimationFrame(() => document.getElementById(minInputId)?.focus());
                }} />
            <div className="min-w-0">
                <div className="text-[15px] font-semibold">{label}</div>
                <div className="text-xs text-subtle-foreground">
                    {dv !== null ? `${referenceKind(nutrient)}: ${fmtNumber(dv)} ${unit}${ref.max !== undefined ? ' (limit)' : ''}` : referenceKind(nutrient)}
                    {ul?.total ? ` · Upper limit ${fmtNumber(ul.value)} ${unit}` : ''}
                </div>
                {askAmount && !on && <div className="text-xs font-semibold text-primary">Type the amount you want to aim for.</div>}
            </div>
            <div className="col-span-full flex flex-wrap items-center gap-2 pl-14 transition-opacity group-data-[on=false]/goal:opacity-50 sm:col-span-2 sm:pl-0">
                <NumberInput id={minInputId} label="At least" unit={unit} className="w-[92px]" value={goal?.min} placeholder="—"
                    onChange={v => set({ ...goal, min: v })} />
                <NumberInput label="At most" unit={unit} className="w-[92px]" value={goal?.max} placeholder="—"
                    onChange={v => set({ ...goal, max: v })} />
            </div>
        </div>
    );
}
