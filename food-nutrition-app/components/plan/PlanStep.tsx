'use client';

import IntentLink from '@/components/ui/IntentLink';
import { useEffect, useId, useMemo, useRef } from 'react';
import type { Food } from '@/lib/food-types';
import { isFilled } from '@/lib/nutrient-fill';
import FoodLink, { OlderEntryMark } from '@/components/food/FoodLink';
import { useCurrentUser } from '@/lib/auth/client';
import Icon from '@/components/ui/Icon';
import NutrientBreakdown, { type BreakdownItem } from '@/components/NutrientBreakdown';
import { plannerActions, type FixedFood, type PlannerState } from '@/hooks/usePlannerState';
import { savePlanNow, type PlanResult, type PlanRunInfo, type PlanStatus } from '@/hooks/usePlan';
import { notify } from '@/hooks/useToasts';
import { presetTitle } from '@/components/planner/goals';
import {
    GOAL_KEYS, amountFor, displayFoodName, fmtNumber, householdAmount, nutrientLabel, nutrientUnit, num, shortFoodName, splitFoodName,
} from '@/components/planner/nutrients';
import { Disclosure, EYEBROW, FADE_IN, PANEL_SUB, PANEL_TITLE, Spinner, UPDATING } from '@/components/planner/ui';
import { typicalServing } from '@/lib/servings';
import { goalProgress, goalSummary, olderEntryUse, parseIssues, recipeCaveats, unusedFoods, warningText, type GoalProgress } from './analysis';
import InfeasibleHelp from './InfeasibleHelp';
import PlusGate from '@/components/billing/PlusGate';
import PlanContaminants from './PlanContaminants';
import { plannerContaminantActions } from './contaminantActions';
import WeekPlanEntry from './WeekPlanEntry';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cardVariants } from '@/components/ui/card';
import { Meter, type MeterTone } from '@/components/ui/meter';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

interface PlanStepProps {
    state: PlannerState;
    status: PlanStatus;
    result: PlanResult | null;
    error: string | null;
    stale: boolean;
    runInfo: PlanRunInfo | null;
    /** Increments when a run finishes in this page view (0 after a reload). */
    finished: number;
    onRun: () => void;
    onEditFoods: () => void;
    onEditGoals: () => void;
    onTrySample: () => void;
    sampleLoading: boolean;
    sampleError: string | null;
}

/** A card in the plan (the theme's Card, as a <section> or <div>). */
const CARD = cn(cardVariants(), 'gap-0 p-5 sm:p-6');
/** The numbers tiles at the top of a result. */
const STAT = 'min-w-0 rounded-lg bg-surface-2 p-4';
const STAT_LABEL = 'text-xs font-bold uppercase tracking-[0.06em] text-subtle-foreground';
const STAT_VALUE = 'mt-0.5 font-heading text-[30px] leading-tight font-semibold tracking-[-0.01em] tabular-nums max-[560px]:text-2xl';
const STAT_UNIT = 'ml-1 font-sans text-sm font-semibold tracking-normal text-muted-foreground';
/** A row inside a callout: the words, then a button that wraps under them on a phone. */
const ALERT_ROW = 'col-start-2 flex flex-wrap items-center gap-x-4 gap-y-2';

function timeAgo(ms: number): string {
    const mins = Math.round((Date.now() - ms) / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins} min ago`;
    const hours = Math.round(mins / 60);
    if (hours < 24) return `${hours} h ago`;
    return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export default function PlanStep({ state, status, result, error, stale, runInfo, finished, onRun, onEditFoods, onEditGoals, onTrySample, sampleLoading, sampleError }: PlanStepProps) {
    const headingRef = useRef<HTMLHeadingElement>(null);
    const headingId = useId();

    // Move focus to the result heading when a run finishes (not when a saved plan is restored).
    useEffect(() => {
        if (finished > 0 && status !== 'loading') headingRef.current?.focus({ preventScroll: false });
    }, [finished, status]);

    const hasFoods = state.foods.length + state.fixedFoods.length > 0;
    const showResult = (status === 'success' || (status === 'loading' && result?.success)) && result;
    const showInfeasible = (status === 'infeasible' || (status === 'loading' && result && !result.success)) && result;
    const restored = finished === 0 && !!runInfo;
    // Recipes that left ingredients out, whether or not the plan worked out.
    const caveats = recipeCaveats(status === 'idle' ? [] : [...(runInfo?.fixed ?? []), ...(result?.diet ?? [])]);

    return (
        <section aria-labelledby={headingId} className="flex flex-col gap-6">
            <div aria-live="polite" aria-atomic="true" className="sr-only">
                {finished === 0 ? '' : status === 'loading' ? 'Building your plan…'
                    : status === 'success' ? 'Your plan is ready.'
                        : status === 'infeasible' ? "Couldn't meet every goal with these foods. Suggestions are below."
                            : status === 'error' ? 'Something went wrong building the plan.' : ''}
            </div>

            {stale && (status === 'success' || status === 'infeasible') && (
                <Alert variant="info" role="status" className={FADE_IN}>
                    <Icon name="info" />
                    <div className={ALERT_ROW}>
                        <span className="min-w-[200px] flex-1"><span className="font-bold">You changed your foods or goals.</span> This plan is out of date.</span>
                        <Button type="button" onClick={onRun}><Icon name="refresh" size={14} /> Update plan</Button>
                    </div>
                </Alert>
            )}

            {status === 'idle' && (
                <div className={cn(CARD, 'items-center px-5 py-12 text-center')}>
                    <span aria-hidden="true" className="mb-4 grid size-12 place-items-center rounded-full bg-primary-soft text-primary-soft-foreground"><Icon name="sparkle" /></span>
                    <h2 className={PANEL_TITLE} id={headingId} ref={headingRef} tabIndex={-1}>No plan yet</h2>
                    <p className="mx-auto mt-2 mb-5 max-w-[420px] text-[15px] text-muted-foreground">
                        {hasFoods ? 'Your foods and goals are ready. Build a plan whenever you like; it takes a second.' : 'A plan needs at least one food. Add a few you like, or start from a ready-made day.'}
                    </p>
                    {hasFoods
                        ? <Button type="button" size="lg" onClick={onRun}>Make my plan</Button>
                        : (
                            <div className="flex flex-wrap justify-center gap-3">
                                <Button type="button" onClick={onEditFoods}><Icon name="arrowLeft" size={16} /> Pick foods</Button>
                                <Button type="button" variant="outline" onClick={onTrySample} disabled={sampleLoading}>
                                    {sampleLoading ? <><Spinner /> Building a sample day…</> : <><Icon name="sparkle" size={16} /> Try a sample day</>}
                                </Button>
                            </div>
                        )}
                    {!hasFoods && sampleError && <p role="alert" className="mt-3 text-sm font-semibold text-danger">{sampleError}</p>}
                </div>
            )}

            {status === 'loading' && !result && (
                <div className={cn(CARD, 'rounded-2xl')} aria-busy="true">
                    <div className="mb-5 flex items-center gap-3">
                        <Spinner className="size-5 text-primary" />
                        <h2 className={PANEL_TITLE} id={headingId}>Balancing your foods…</h2>
                    </div>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
                        {[0, 1, 2].map(i => <Skeleton key={i} className="h-[84px] first:col-span-2 sm:first:col-span-1" />)}
                    </div>
                    <Skeleton className="mt-6 h-3.5 w-[70%] rounded-full" />
                    <Skeleton className="mt-3 h-3.5 w-[55%] rounded-full" />
                </div>
            )}

            {status === 'error' && (
                <div className={CARD}>
                    <Alert variant="destructive" role="alert">
                        <Icon name="alert" />
                        <div className="col-start-2 flex flex-col items-start gap-2">
                            <h2 className="font-sans text-base font-bold" id={headingId} ref={headingRef} tabIndex={-1}>Something went wrong</h2>
                            <p>{error ?? 'The planner did not respond.'}</p>
                            <p className="text-sm text-muted-foreground">Your foods and goals are saved. Check your connection, then try again.</p>
                            <Button type="button" variant="outline" onClick={onRun}><Icon name="refresh" size={14} /> Try again</Button>
                        </div>
                    </Alert>
                </div>
            )}

            {caveats.map(c => (
                <Alert key={c.recipeId} variant="warning" role="note" data-testid="recipe-not-counted">
                    <Icon name="alert" />
                    <AlertTitle>{c.name} leaves out {c.uncounted.join(', ')}</AlertTitle>
                    <p className="col-start-2 text-sm text-muted-foreground">
                        {c.uncounted.length === 1 ? 'It has' : 'They have'} no amount or no matched food, so {c.uncounted.length === 1 ? "it isn't" : "they aren't"} counted in this plan, and real totals can be higher.{' '}
                        <IntentLink href={`/recipes?id=${encodeURIComponent(c.recipeId)}`}>Edit the recipe</IntentLink>
                    </p>
                </Alert>
            ))}

            {showInfeasible && (
                <div className={cn('flex flex-col gap-6', status === 'loading' && UPDATING)} aria-busy={status === 'loading'}>
                    <InfeasibleHelp
                        state={state}
                        parsed={parseIssues(result)}
                        limitsAtRun={result.constraintLimits ?? {}}
                        foodIdsAtRun={runInfo?.foodIds ?? []}
                        upperLimitKeys={result.upperLimitKeys ?? []}
                        headingId={headingId}
                        headingRef={headingRef}
                        stale={stale}
                        onRun={onRun}
                        onEditGoals={onEditGoals}
                        debug={<ShowTheMath result={result} />}
                        portionCapBinding={result.portionCapBinding}
                    />
                </div>
            )}

            {showResult && (
                <PlanResultView state={state} result={result} runInfo={runInfo} stale={stale} restored={restored}
                    updating={status === 'loading'} headingId={headingId} headingRef={headingRef}
                    onEditFoods={onEditFoods} onEditGoals={onEditGoals} />
            )}
        </section>
    );
}

interface MealItem { food: Food; grams: number; fixed: boolean }

interface PlanResultViewProps {
    state: PlannerState;
    result: PlanResult;
    runInfo: PlanRunInfo | null;
    stale: boolean;
    restored: boolean;
    updating: boolean;
    headingId: string;
    headingRef: React.RefObject<HTMLHeadingElement | null>;
    onEditFoods: () => void;
    onEditGoals: () => void;
}

function PlanResultView({ state, result, runInfo, stale, restored, updating, headingId, headingRef, onEditFoods, onEditGoals }: PlanResultViewProps) {
    const fixedAtRun: FixedFood[] = useMemo(() => runInfo?.fixed ?? [], [runInfo]);
    const items: MealItem[] = useMemo(() => [
        ...fixedAtRun.filter(f => f.grams > 0).map(f => ({ food: f.food, grams: f.grams, fixed: true })),
        ...(result.diet ?? []).map(d => ({ food: d.food, grams: d.grams, fixed: false })),
    ].sort((a, b) => (amountFor(b.food, 'calories', b.grams) ?? 0) - (amountFor(a.food, 'calories', a.grams) ?? 0)), [result, fixedAtRun]);

    const progress = useMemo(() => goalProgress(result), [result]);
    const summary = goalSummary(progress);
    const { met, total } = summary;
    const goalRows = progress.filter(p => p.kind === 'goal');
    const totalKcal = num(result.totalCalories);
    const P = num(result.totalNutrients?.protein_g) ?? 0;
    const C = num(result.totalNutrients?.carbohydrate_g) ?? 0;
    const F = num(result.totalNutrients?.total_fat_g) ?? 0;
    const macroKcal = P * 4 + C * 4 + F * 9;
    const pct = (v: number) => macroKcal > 0 ? (v / macroKcal) * 100 : 0;
    const totalGrams = items.reduce((s, i) => s + i.grams, 0);
    const cost = num(result.totalCost);

    // Only foods actually in the plan matter for the data note.
    const usedIds = new Set(items.map(i => i.food.id));
    const warnings = (Array.isArray(result.warnings) ? result.warnings : [])
        .filter(w => typeof w !== 'object' || w === null || w.inDiet !== false || (typeof w.foodId === 'number' && usedIds.has(w.foodId)));
    const floors = goalRows.filter(p => p.missing.length > 0 && p.min !== undefined && !p.uncertain);

    // Chosen foods (when the plan ran) that the plan left out.
    const chosenAtRun = new Set(runInfo?.foodIds ?? []);
    const chosen = state.foods.filter(f => chosenAtRun.has(f.id));
    const unused = unusedFoods(chosen, result, goalRows.map(g => g.key));
    const chosenCount = chosen.length + fixedAtRun.length;

    const goalKeys = goalRows.map(g => g.key);
    const olderUse = olderEntryUse(items, goalKeys);
    const { user } = useCurrentUser();
    const canSaveToAccount = restored && !stale && !!user && !!runInfo && !runInfo.ownerId;

    const breakdown: BreakdownItem[] = items.map(i => ({
        name: i.food.description,
        fixed: i.fixed,
        food: i.food,
        amounts: Object.fromEntries(['calories', ...GOAL_KEYS].map(k => [k, amountFor(i.food, k, i.grams)])),
    }));

    const presetAtRun = runInfo?.presetId ?? state.presetId;
    // The contaminant check follows the plan on screen, at exactly the grams shown.
    const contaminantDays = useMemo(() => [items.map(i => ({
        key: i.food.id, fdcId: i.food.recipe ? null : i.food.fdc_id, name: displayFoodName(i.food.description), grams: i.grams,
    }))], [items]);
    const contaminantActions = useMemo(() => plannerContaminantActions(), []);

    return (
        <div className={cn('flex flex-col gap-6', updating && UPDATING)} aria-busy={updating}>
            <div className={cn(CARD, FADE_IN, 'gap-6 rounded-2xl md:p-7')}>
                <div className="flex flex-wrap items-start gap-x-6 gap-y-4">
                    <div className="min-w-[220px] flex-1">
                        <p className={EYEBROW}>
                            Your day · {presetTitle(presetAtRun)}{stale && presetAtRun !== state.presetId ? ' (before your changes)' : ''}
                        </p>
                        <h2 className="mt-2 text-[1.75rem] leading-tight tracking-[-0.015em] md:text-[2.25rem]" id={headingId} ref={headingRef} tabIndex={-1}>
                            {updating && <Spinner className="mr-2.5 inline-block size-6 align-[-2px] text-primary" />}
                            {total === 0 ? 'Here’s your day' : met === total ? 'Every goal met' : `${met} of ${total} goals met`}
                        </h2>
                        <p className={cn(PANEL_SUB, 'mt-2')}>
                            {items.length} {items.length === 1 ? 'food' : 'foods'}, about {fmtNumber(totalGrams, { decimals: 0 })} g in total. Amounts are for the whole day.
                            {restored && runInfo && <span className="text-subtle-foreground"> {runInfo.ownerId ? 'Saved to your account' : 'Saved on this device'} · made {timeAgo(runInfo.at)}.</span>}
                        </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        <Button type="button" variant="outline" onClick={onEditFoods}>Edit foods</Button>
                        <Button type="button" variant="outline" onClick={onEditGoals}>Edit goals</Button>
                    </div>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(170px,1fr))] sm:gap-4">
                    <div className={cn(STAT, 'col-span-2 sm:col-span-1')}>
                        <div className={STAT_LABEL}>Calories</div>
                        <div className={STAT_VALUE}>{fmtNumber(totalKcal, { decimals: 0 })}<small className={STAT_UNIT}>kcal</small></div>
                        <div className="mt-2.5 flex h-2.5 overflow-hidden rounded-full bg-meter-track" aria-hidden="true">
                            <span className="h-full bg-protein transition-[width] duration-500" style={{ width: `${pct(P * 4)}%` }} />
                            <span className="h-full bg-carbs transition-[width] duration-500" style={{ width: `${pct(C * 4)}%` }} />
                            <span className="h-full bg-fat transition-[width] duration-500" style={{ width: `${pct(F * 9)}%` }} />
                        </div>
                        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
                            <span><i className="mr-1.5 inline-block size-2 rounded-full bg-protein" />Protein {Math.round(pct(P * 4))}%</span>
                            <span><i className="mr-1.5 inline-block size-2 rounded-full bg-carbs" />Carbs {Math.round(pct(C * 4))}%</span>
                            <span><i className="mr-1.5 inline-block size-2 rounded-full bg-fat" />Fat {Math.round(pct(F * 9))}%</span>
                        </div>
                    </div>
                    <div className={cn(STAT, 'flex items-center gap-4 max-[560px]:flex-col max-[560px]:items-start max-[560px]:gap-2')}>
                        <GoalRing met={met} total={total} />
                        <div className="min-w-0">
                            <div className={STAT_LABEL}>Goals met</div>
                            <div className="text-sm text-muted-foreground">
                                {met === total ? 'All on target' : `${total - met} need${total - met === 1 ? 's' : ''} attention`}
                            </div>
                            {summary.uncertain.length > 0 && (
                                <div className="text-xs font-semibold text-warning">
                                    {summary.uncertain.length} {summary.uncertain.length === 1 ? 'limit' : 'limits'} uncertain (missing data)
                                </div>
                            )}
                        </div>
                    </div>
                    <div className={STAT}>
                        <div className={STAT_LABEL}>Protein</div>
                        <div className={STAT_VALUE}>{fmtNumber(P, { decimals: 0 })}<small className={STAT_UNIT}>g</small></div>
                        <div className="text-sm text-muted-foreground tabular-nums">Fiber {fmtNumber(num(result.totalNutrients?.fiber_g), { decimals: 0 })} g</div>
                    </div>
                    {cost !== null && (
                        <div className={STAT}>
                            <div className={STAT_LABEL}>Estimated cost</div>
                            <div className={STAT_VALUE}>${cost.toFixed(2)}</div>
                        </div>
                    )}
                </div>
            </div>

            {canSaveToAccount && (
                <Alert variant="info" role="note" data-testid="plan-unclaimed">
                    <Icon name="info" />
                    <div className={ALERT_ROW}>
                        <span className="min-w-[200px] flex-1">This plan was made before you signed in, so it&apos;s only in this browser.</span>
                        <Button type="button" variant="outline" onClick={() => {
                            void savePlanNow(state).then(() => notify('Saved to your account.'));
                        }}>Save to my account</Button>
                    </div>
                </Alert>
            )}

            {warnings.length > 0 && (
                <Alert variant="warning" role="note">
                    <Icon name="alert" />
                    <AlertTitle>
                        {warnings.length} {warnings.length === 1 ? 'food in this plan is' : 'foods in this plan are'} missing some USDA data
                    </AlertTitle>
                    <div className="col-start-2 min-w-0">
                        <p className="text-sm text-muted-foreground">
                            Unmeasured values count as 0, so real totals can be higher than shown.
                            {floors.length > 0 && <> Totals marked <strong>≥</strong> are at least that much.</>}
                            {summary.uncertain.length > 0 && <> {summary.uncertain.map(u => nutrientLabel(u.key)).join(', ')} {summary.uncertain.length === 1 ? 'looks' : 'look'} within {summary.uncertain.length === 1 ? 'its limit' : 'their limits'} but could actually be over.</>}
                        </p>
                        <Disclosure variant="plain" summary="See which foods" className="mt-1">
                            <ul className="list-disc pl-[18px] text-sm">
                                {warnings.map((w, i) => <li key={i}>{warningText(w)}</li>)}
                            </ul>
                        </Disclosure>
                    </div>
                </Alert>
            )}

            {olderUse.length > 0 && (
                <Alert variant="info" role="note" data-testid="plan-older-entries">
                    <Icon name="info" />
                    <AlertTitle>Values marked † are from USDA&apos;s older entry for the food</AlertTitle>
                    <div className="col-start-2 min-w-0">
                        <p className="text-sm">
                            The newest entry has no measurement for them, so we use the older one. <IntentLink href="/methodology#older-entries">Why we do this</IntentLink>
                        </p>
                        <Disclosure variant="plain" summary="See which foods" className="mt-1">
                            <ul className="list-disc pl-[18px] text-sm">
                                {olderUse.map(u => (
                                    <li key={u.food.id}><FoodLink food={u.food}>{shortFoodName(u.food.description)}</FoodLink>: {u.nutrients.map(nutrientLabel).join(', ')}</li>
                                ))}
                            </ul>
                        </Disclosure>
                    </div>
                </Alert>
            )}

            <div className="grid items-start gap-6 min-[960px]:grid-cols-[minmax(0,1fr)_380px]">
                <section className={cn(CARD, 'min-w-0')} aria-labelledby={`${headingId}-eat`}>
                    <h3 className={PANEL_TITLE} id={`${headingId}-eat`}>What to eat</h3>
                    <p className="mt-1 mb-2 text-[13px] text-subtle-foreground">Weights are as listed in USDA data (raw or cooked as named).</p>
                    <ul className="flex flex-col">
                        {items.map((i, idx) => <MealRow key={`${i.food.id}-${i.fixed}`} item={i} index={idx} />)}
                    </ul>
                    {items.length === 0 && <p className="text-subtle-foreground">The planner didn&apos;t need any of your foods. Try adding a calorie minimum in Goals.</p>}
                    {unused.length > 0 && <UnusedFoods unused={unused} chosenCount={chosenCount} state={state} />}
                </section>

                <section className={cn(CARD, 'min-w-0 min-[960px]:sticky min-[960px]:top-[calc(var(--header-height)+12px)]')} aria-labelledby={`${headingId}-progress`}>
                    <h3 className={cn(PANEL_TITLE, 'mb-4')} id={`${headingId}-progress`}>Goal progress</h3>
                    {progress.filter(p => p.kind === 'goal').length === 0
                        ? <p className="text-sm text-subtle-foreground">No goals are switched on.</p>
                        : <div className="flex flex-col gap-4">{goalRows.map(p => <ProgressBar key={p.key} p={p} usesOlderEntry={items.some(i => isFilled(i.food, p.key))} />)}</div>}
                    {summary.safety.length > 0 && <SafetyLimits rows={summary.safety} />}
                </section>
            </div>

            {/* PLUS-GATE: planContaminants (UI entry for the whole-plan check). */}
            <PlusGate feature="planContaminants" compact>
                <PlanContaminants days={contaminantDays} busy={updating} {...contaminantActions} />
            </PlusGate>

            {/* PLUS-GATE: weekPlanner (UI entry: "Plan a week"). */}
            <PlusGate feature="weekPlanner" compact>
                <WeekPlanEntry />
            </PlusGate>

            <Disclosure summary="Where each nutrient comes from"><NutrientBreakdown items={breakdown} /></Disclosure>

            <ShowTheMath result={result} />
        </div>
    );
}

/** How many goals are met, as a ring (the words beside it say the same). */
function GoalRing({ met, total }: { met: number; total: number }) {
    const share = total ? met / total : 1;
    const r = 26;
    const length = 2 * Math.PI * r;
    return (
        <div className="relative grid size-16 shrink-0 place-items-center" role="img" aria-label={`${met} of ${total} goals met`}>
            <svg viewBox="0 0 64 64" className="absolute inset-0 size-full -rotate-90" aria-hidden="true">
                <circle cx="32" cy="32" r={r} fill="none" strokeWidth="7" className="stroke-meter-track" />
                {share > 0 && (
                    <circle cx="32" cy="32" r={r} fill="none" strokeWidth="7" strokeLinecap="round" className="stroke-success transition-[stroke-dashoffset] duration-700"
                        strokeDasharray={length} strokeDashoffset={length * (1 - share)} />
                )}
            </svg>
            <span className="relative font-heading text-sm font-semibold tabular-nums" aria-hidden="true">{met}/{total}</span>
        </div>
    );
}

/** "6 of your 15 foods weren't needed", with a reason each and a one-click way to include one. */
function UnusedFoods({ unused, chosenCount, state }: { unused: ReturnType<typeof unusedFoods>; chosenCount: number; state: PlannerState }) {
    const n = unused.length;
    return (
        <Disclosure variant="soft" className="mt-4" open={n <= 3}
            summary={<span>{n} of your {chosenCount} foods {n === 1 ? "wasn't" : "weren't"} needed for these goals</span>}>
            <p className="mt-0.5 mb-2.5 text-sm text-muted-foreground">
                The planner finds the mix with the fewest calories that meets every goal, so it leaves out foods it doesn&apos;t need.
                Want one anyway? Include it and update the plan.
            </p>
            <ul className="flex flex-col">
                {unused.map(({ food, reason }) => {
                    const limit = state.foodLimits[food.id]?.min;
                    const serving = typicalServing(food.serving_sizes, food);
                    const grams = Math.round(Math.min(serving.grams, 150));
                    const stillChosen = state.foods.some(f => f.id === food.id);
                    return (
                        <li key={food.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-border py-2.5 text-sm">
                            <div className="min-w-[160px] flex-1">
                                <div className="line-clamp-2">
                                    <FoodLink food={food}>
                                        <strong>{shortFoodName(food.description)}</strong>
                                        {splitFoodName(food.description).detail && <span className="text-muted-foreground">, {splitFoodName(food.description).detail}</span>}
                                    </FoodLink>
                                </div>
                                <div className="text-xs text-subtle-foreground">{reason}</div>
                            </div>
                            {!stillChosen ? <span className="text-xs text-subtle-foreground">Removed</span>
                                : limit !== undefined
                                    ? <Badge variant="success"><Icon name="check" size={12} strokeWidth={3} /> At least {fmtNumber(limit, { decimals: 0 })} g</Badge>
                                    : (
                                        <Button type="button" variant="outline" onClick={() => {
                                            plannerActions.setFoodLimit(food.id, 'min', grams);
                                            notify(`${shortFoodName(food.description)} will be included (at least ${grams} g). Update the plan to see it.`);
                                        }}>
                                            <Icon name="plus" size={13} /> Include it
                                        </Button>
                                    )}
                        </li>
                    );
                })}
            </ul>
        </Disclosure>
    );
}

function MealRow({ item, index }: { item: MealItem; index: number }) {
    const { name, detail } = splitFoodName(item.food.description);
    const kcal = amountFor(item.food, 'calories', item.grams);
    const protein = amountFor(item.food, 'protein_g', item.grams);
    const hh = householdAmount(item.food, item.grams);
    return (
        <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 border-b border-border py-3.5 duration-300 animate-in fade-in-0 slide-in-from-bottom-1 fill-mode-both last:border-b-0"
            style={{ animationDelay: `${Math.min(index, 10) * 40}ms` }}>
            <div className="min-w-0">
                <div className="line-clamp-2 text-[15px]" title={item.food.description}>
                    <FoodLink food={item.food}>
                        <span className="font-bold">{name}</span>{detail && <span className="text-muted-foreground">, {detail}</span>}
                    </FoodLink>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                    {item.fixed && <Badge><Icon name="pin" size={11} /> Fixed amount</Badge>}
                    <span className="text-[13px] text-subtle-foreground tabular-nums">{fmtNumber(kcal, { decimals: 0 })} kcal · {fmtNumber(protein)} g protein</span>
                </div>
            </div>
            <div className="text-right">
                <div className="font-heading text-[22px] leading-tight font-semibold whitespace-nowrap text-primary tabular-nums">{fmtNumber(item.grams, { decimals: item.grams < 10 ? 1 : 0 })} g</div>
                {hh && <div className="text-[13px] text-muted-foreground">{hh}</div>}
            </div>
        </li>
    );
}

/** The bar's colour for each state; "could be over" is striped, since it isn't known. */
const TONE: Record<string, MeterTone> = { met: 'default', low: 'low', high: 'high', uncertain: 'low', unknown: 'default' };
const STATUS_TEXT: Record<string, string> = { met: 'text-success', low: 'text-warning', high: 'text-danger', uncertain: 'text-warning' };
const STRIPES = '[&>span]:bg-[repeating-linear-gradient(-45deg,var(--warning)_0_6px,color-mix(in_srgb,var(--warning)_55%,transparent)_6px_12px)]';

function ProgressBar({ p, usesOlderEntry }: { p: GoalProgress; usesOlderEntry: boolean }) {
    const unit = nutrientUnit(p.key);
    const label = nutrientLabel(p.key);
    const ref = p.max ?? p.min ?? p.value ?? 1;
    const fillPct = p.value === null || ref <= 0 ? 0 : Math.min(100, (p.value / ref) * 100);
    const target = p.min !== undefined && p.max !== undefined ? `${fmtNumber(p.min)}–${fmtNumber(p.max)} ${unit}`
        : p.min !== undefined ? `at least ${fmtNumber(p.min)} ${unit}` : `at most ${fmtNumber(p.max)} ${unit}`;
    const floor = p.missing.length > 0;
    const who = p.missing.length === 1 ? p.missing[0] : `${p.missing.length} foods`;
    let statusText = 'On target';
    let tone: string = p.status;
    if (p.status === 'low' && p.min !== undefined && p.value !== null) {
        statusText = floor ? `Short by up to ${fmtNumber(p.min - p.value)} ${unit} (no data for ${who})` : `Short by ${fmtNumber(p.min - p.value)} ${unit}`;
    }
    if (p.status === 'high' && p.value !== null) {
        statusText = p.max !== undefined && p.value > p.max
            ? `Over by ${fmtNumber(p.value - p.max)} ${unit}`
            : `Over the safe upper limit by ${fmtNumber(p.value - (p.safeMax ?? 0))} ${unit}`;
    }
    if (p.status === 'unknown') statusText = 'No data';
    if (p.uncertain) { statusText = `Could be over: no data for ${who}`; tone = 'uncertain'; }

    return (
        <div className="text-sm">
            <div className="mb-1.5 flex justify-between gap-2">
                <span className="font-semibold">{label}{usesOlderEntry && <OlderEntryMark />}</span>
                <span className="text-right text-muted-foreground tabular-nums">
                    {floor && <span className="text-subtle-foreground" title="At least this much: some foods have no data">≥ </span>}
                    <strong className="text-foreground">{fmtNumber(p.value)}</strong> {unit} <span className="text-subtle-foreground">/ {target}</span>
                </span>
            </div>
            <div className="relative" role="meter" aria-label={`${label}: ${floor ? 'at least ' : ''}${fmtNumber(p.value)} ${unit}, goal ${target}`}
                aria-valuenow={p.value ?? 0} aria-valuemin={0} aria-valuemax={ref}>
                <Meter value={fillPct} tone={TONE[tone] ?? 'default'} className={cn('h-2', tone === 'uncertain' && STRIPES)} />
                {p.min !== undefined && p.max !== undefined && p.max > 0 && (
                    <span aria-hidden="true" className="absolute -top-0.5 -bottom-0.5 w-0.5 rounded-full bg-muted-foreground/70" style={{ left: `${Math.min(100, (p.min / p.max) * 100)}%` }} />
                )}
            </div>
            <div className={cn('mt-1 text-xs font-semibold', STATUS_TEXT[p.status === 'unknown' ? 'low' : tone])}>
                {p.status === 'met' && !p.uncertain ? '✓ ' : p.uncertain ? '⚠ ' : ''}{statusText}
                {p.safeMax !== undefined && p.status !== 'high' && <span className="font-normal text-subtle-foreground"> · safe upper limit {fmtNumber(p.safeMax)} {unit}</span>}
            </div>
        </div>
    );
}

/** Ceiling-only safe upper limits: a quiet check, not goals. */
function SafetyLimits({ rows }: { rows: GoalProgress[] }) {
    const over = rows.filter(r => r.status === 'high');
    return (
        <div className="mt-5 border-t border-border pt-4">
            <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-bold">Safe upper limits</span>
                <span className={cn('text-xs font-semibold', over.length ? 'text-danger' : 'text-success')}>
                    {over.length ? `${over.length} over the limit` : `✓ All ${rows.length} within`}
                </span>
            </div>
            <p className="mt-0.5 text-xs text-subtle-foreground">Not goals: the planner only made sure these stay under the adult Tolerable Upper Intake Level.</p>
            <ul className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-x-4 gap-y-1 text-xs">
                {rows.map(r => (
                    <li key={r.key} data-status={r.status} className="flex justify-between gap-2 text-muted-foreground data-[status=high]:font-semibold data-[status=high]:text-danger">
                        <span>{nutrientLabel(r.key)}</span>
                        <span className="text-right tabular-nums">{r.missing.length > 0 ? '≥ ' : ''}{fmtNumber(r.value)} <span className="text-subtle-foreground">/ max {fmtNumber(r.safeMax)} {nutrientUnit(r.key)}</span></span>
                    </li>
                ))}
            </ul>
        </div>
    );
}

const CODE = 'm-0 max-h-80 overflow-auto rounded-sm bg-meter-track p-3 font-mono text-xs leading-relaxed break-words whitespace-pre-wrap text-muted-foreground';

export function ShowTheMath({ result }: { result: PlanResult }) {
    if (!result.debugEquations?.length && !result.lpModel) return null;
    return (
        <Disclosure summary={<>Show the math <span className="text-xs font-normal text-subtle-foreground">(advanced)</span></>} bodyClassName="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">
                NutritionDictionary uses linear programming: it finds the amounts of your foods with the fewest calories that satisfy every goal.
                Numbers are per 100 g of each food.
            </p>
            {result.debugEquations?.length ? (
                <pre className={CODE}>{result.debugEquations.join('\n')}</pre>
            ) : null}
            {result.lpModel?.constraints ? (
                <Disclosure variant="plain" summary="Raw solver constraints">
                    <pre className={CODE}>{JSON.stringify(result.lpModel.constraints, null, 2)}</pre>
                </Disclosure>
            ) : null}
        </Disclosure>
    );
}
