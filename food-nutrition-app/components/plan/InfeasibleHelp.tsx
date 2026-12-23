'use client';

import IntentLink from '@/components/ui/IntentLink';
import { useState } from 'react';
import Icon from '@/components/ui/Icon';
import { plannerActions, type PlannerState } from '@/hooks/usePlannerState';
import { notify } from '@/hooks/useToasts';
import { biggerPortions, describePortionCap, presetTitle, type GoalRange } from '@/components/planner/goals';
import { useTopFoods, type TopFood } from '@/hooks/useTopFoods';
import { fmtNumber, nutrientLabel, nutrientUnit, nv, shortFoodName } from '@/components/planner/nutrients';
import { foodPath } from '@/lib/food-page';
import type { PlanIssue } from './analysis';
import { FADE_IN, PANEL_TITLE } from '@/components/planner/ui';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { cardVariants } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

interface InfeasibleHelpProps {
    state: PlannerState;
    parsed: { issues: PlanIssue[]; more: number };
    /** Bounds the planner used for this result (to offer Undo after "Drop this minimum"). */
    limitsAtRun: Record<string, { min?: number; max?: number }>;
    /** Foods chosen when the plan ran (suggestions leave these out, so newly added chips stay visible). */
    foodIdsAtRun: number[];
    /** Nutrients whose limit is a safe upper limit, not a user goal. */
    upperLimitKeys: string[];
    headingId: string;
    headingRef: React.RefObject<HTMLHeadingElement | null>;
    stale: boolean;
    onRun: () => void;
    onEditGoals: () => void;
    debug: React.ReactNode;
    /** The plan would work if the general portion cap were lifted. */
    portionCapBinding?: boolean;
}

const SHOWN_AT_FIRST = 6;
/** The row of suggested foods under a goal that can't be met. */
const SUGGESTIONS = 'mt-3 flex flex-wrap gap-2';

/** "vitamin D" stays capitalised; "Sodium" becomes "sodium" mid-sentence. */
function inSentence(label: string): string {
    return /^vitamin/i.test(label) ? label : label.toLowerCase();
}

/**
 * Plain-language help when no combination of foods meets every goal:
 * which goals are the problem, foods that would help, and one-click fixes,
 * each of which confirms what it did.
 */
export default function InfeasibleHelp({
    state, parsed, limitsAtRun, foodIdsAtRun, upperLimitKeys, headingId, headingRef, stale, onRun, onEditGoals, debug, portionCapBinding,
}: InfeasibleHelpProps) {
    const { issues, more } = parsed;
    const [showAll, setShowAll] = useState(false);
    const allNutrientIssues = issues.filter(i => i.nutrient && (i.kind === 'short' || i.kind === 'excess'));
    // Shortfalls of under 1% are a side effect of the main problem; mention them quietly.
    const bound = (i: PlanIssue) => limitsAtRun[i.nutrient!]?.[i.kind === 'short' ? 'min' : 'max'];
    const isMinor = (i: PlanIssue) => i.amount !== undefined && (bound(i) ?? 0) > 0 && i.amount / bound(i)! < 0.01;
    const major = allNutrientIssues.filter(i => !isMinor(i));
    const nutrientIssues = major.length ? major : allNutrientIssues;
    const minor = allNutrientIssues.filter(i => !nutrientIssues.includes(i));
    const otherIssues = issues.filter(i => !allNutrientIssues.includes(i));
    const visible = showAll ? nutrientIssues : nutrientIssues.slice(0, SHOWN_AT_FIRST);
    const hidden = nutrientIssues.length - visible.length;
    const selectedIds = new Set([...state.foods.map(f => f.id), ...state.fixedFoods.map(f => f.food.id)]);
    const updateAction = { label: 'Update plan', onClick: onRun };
    const foodCount = state.foods.length + state.fixedFoods.length;

    return (
        <>
            <div className={cn(cardVariants(), FADE_IN, 'gap-0 rounded-2xl p-5 sm:p-6 md:p-7')}>
                <Alert variant="warning" className="mb-5 px-5 py-4">
                    <Icon name="alert" size={20} />
                    <div className="col-start-2 flex flex-col gap-1.5">
                        <h2 className={PANEL_TITLE} id={headingId} ref={headingRef} tabIndex={-1}>
                            We can&apos;t hit every goal with these foods
                        </h2>
                        <p className="text-muted-foreground">
                            No mix of your {foodCount} {foodCount === 1 ? 'food' : 'foods'} covers everything at once.
                            Add a food that&apos;s rich in what&apos;s missing, or relax a goal. Each card shows a quick fix.
                        </p>
                        {portionCapBinding && state.portionCap.enabled && (
                            <p className="text-sm"><strong>Good news:</strong> allowing bigger portions alone would make this work.</p>
                        )}
                    </div>
                </Alert>

                {nutrientIssues.length > 0 && (
                    <ul className="flex flex-col gap-3" aria-label="Goals that can't be met">
                        {visible.map((issue, i) => (
                            <IssueCard key={`${issue.nutrient}-${issue.kind}`} issue={issue} state={state}
                                limitAtRun={limitsAtRun[issue.nutrient!] ?? {}} selectedIds={selectedIds}
                                isUpperLimit={issue.kind === 'excess' && upperLimitKeys.includes(issue.nutrient!)}
                                excludeIds={foodIdsAtRun} showSuggestions={i < 4} updateAction={updateAction} />
                        ))}
                    </ul>
                )}
                {hidden > 0 && (
                    <Button type="button" variant="ghost" className="mt-2.5 h-auto min-h-11 max-w-full justify-start py-2 text-left whitespace-normal" onClick={() => setShowAll(true)}>
                        Show {hidden} more {hidden === 1 ? 'goal' : 'goals'}: {nutrientIssues.slice(SHOWN_AT_FIRST).map(i => nutrientLabel(i.nutrient!)).join(', ')}
                    </Button>
                )}

                {minor.length > 0 && (
                    <p className="mt-3 text-sm text-subtle-foreground">
                        Also just short: {minor.map(i => `${inSentence(nutrientLabel(i.nutrient!))} (by ${fmtNumber(i.amount)} ${nutrientUnit(i.nutrient!)})`).join(', ')}. Fixing the goals above usually fixes {minor.length === 1 ? 'this' : 'these'} too.
                    </p>
                )}
                {otherIssues.length > 0 && (
                    <ul className="mt-4 list-disc pl-[18px] text-sm text-muted-foreground">
                        {otherIssues.map((i, idx) => <li key={idx}>{i.text}</li>)}
                    </ul>
                )}
                {more > 0 && <p className="mt-3 text-sm text-subtle-foreground">…and {more} more {more === 1 ? 'goal' : 'goals'} that can&apos;t be met yet.</p>}

                <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-border pt-4">
                    <span className="basis-full text-sm text-muted-foreground">Other quick fixes:</span>
                    {state.presetId !== 'essentials' && (
                        <Button type="button" variant="outline" onClick={() => {
                            plannerActions.applyPreset('essentials');
                            notify(`Switched to ${presetTitle('essentials')}.`, { action: updateAction });
                        }}>
                            Switch to Everyday essentials
                        </Button>
                    )}
                    {state.portionCap.enabled && (
                        <Button type="button" variant={portionCapBinding ? 'soft' : 'outline'}
                            onClick={() => {
                                const next = biggerPortions(state.portionCap);
                                plannerActions.setPortionCap(next);
                                notify(next.enabled ? `Portions can now go up to ${describePortionCap(next).replace(/^At most /, '')}.` : 'Portion limit turned off.',
                                    { action: updateAction });
                            }}>
                            Allow bigger portions{portionCapBinding ? ' (this would work)' : ''}
                        </Button>
                    )}
                    <Button type="button" variant="ghost" onClick={onEditGoals}>Review all goals</Button>
                    <span className="flex-1" />
                    <Button type="button" onClick={onRun}>
                        <Icon name="refresh" size={15} /> {stale ? 'Update plan' : 'Try again'}
                    </Button>
                </div>
            </div>
            {debug}
        </>
    );
}

interface IssueCardProps {
    issue: PlanIssue;
    state: PlannerState;
    limitAtRun: { min?: number; max?: number };
    selectedIds: Set<number>;
    excludeIds: number[];
    showSuggestions: boolean;
    updateAction: { label: string; onClick: () => void };
    /** The limit is a safe upper limit ("Respect safe upper limits"), not a goal. */
    isUpperLimit: boolean;
}

function IssueCard({ issue, state, limitAtRun, selectedIds, excludeIds, showSuggestions, updateAction, isUpperLimit }: IssueCardProps) {
    const key = issue.nutrient!;
    const label = nutrientLabel(key);
    const unit = nutrientUnit(key);
    const isCalories = key === 'calories';
    const isShort = issue.kind === 'short';
    const side: 'min' | 'max' = isShort ? 'min' : 'max';
    const amount = issue.amount !== undefined ? `${fmtNumber(issue.amount)} ${issue.unit && issue.unit !== 'g' && issue.unit !== unit ? issue.unit : unit}` : null;
    const title = `${isShort ? 'Not enough' : 'Too much'} ${inSentence(label)}`;

    // "Dropped" is derived from the live goals, so it also reflects edits made elsewhere.
    const current: GoalRange = isCalories ? state.calories : state.goals[key] ?? {};
    const dropped = isUpperLimit ? !state.upperLimits : current[side] === undefined && limitAtRun[side] !== undefined;

    const setBound = (value: number | undefined) => {
        if (isCalories) plannerActions.setCalories({ ...state.calories, [side]: value });
        else plannerActions.setGoal(key, { ...state.goals[key], [side]: value });
    };
    const drop = () => {
        if (isUpperLimit) {
            plannerActions.setUpperLimits(false);
            notify('Safe upper limits turned off.', { action: updateAction });
            return;
        }
        setBound(undefined);
        notify(`Dropped the ${inSentence(label)} ${isShort ? 'minimum' : 'limit'}.`, { action: updateAction });
    };
    const undo = () => (isUpperLimit ? plannerActions.setUpperLimits(true) : setBound(limitAtRun[side]));

    return (
        <li className="group/issue rounded-xl border border-border bg-card p-4 data-[resolved=true]:bg-surface-2" data-resolved={dropped}>
            <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-[180px] flex-1 font-bold group-data-[resolved=true]/issue:text-muted-foreground group-data-[resolved=true]/issue:line-through">{title}</span>
                {amount && <Badge variant={isShort ? 'warning' : 'destructive'} className="tabular-nums">{isShort ? 'short by' : 'over by'} {amount}</Badge>}
                {dropped ? (
                    <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-success" role="status">
                        <Icon name="check" size={14} strokeWidth={3} /> {isUpperLimit ? 'Upper limits off' : isShort ? 'Minimum dropped' : 'Limit dropped'}
                        <Button type="button" variant="ghost" className="sm:h-9" onClick={undo}>Undo</Button>
                    </span>
                ) : (
                    <Button type="button" variant="ghost" className="sm:h-9" onClick={drop}>
                        {isUpperLimit ? 'Turn off upper limits' : isShort ? 'Drop this minimum' : 'Drop this limit'}
                    </Button>
                )}
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
                {dropped
                    ? 'Update the plan to see the result.'
                    : isUpperLimit
                        ? `This is the safe upper limit for ${inSentence(label)}, not one of your goals. Your other goals need more than it allows with these foods.`
                    : issue.fixedFoodsCause
                        ? `Your fixed-amount foods already go over this on their own${amount ? ` (by ${amount})` : ''}. Lower their amounts in Your foods.`
                        : isShort
                            ? isCalories ? 'Your foods can’t add up to the minimum calories within the portion limits. Add more foods or allow bigger portions.'
                                : `None of your foods have enough ${inSentence(label)} to reach the goal within realistic portions.`
                            : isCalories ? 'Meeting your other goals takes more calories than your maximum allows.'
                                : `Meeting your other goals pushes this over the limit. Swap in foods lower in ${inSentence(label)}, or relax the limit.`}
            </p>
            {isShort && !isCalories && showSuggestions && !dropped && (
                <Suggestions nutrient={key} selectedIds={selectedIds} excludeIds={excludeIds} updateAction={updateAction} />
            )}
        </li>
    );
}

function Suggestions({ nutrient, selectedIds, excludeIds, updateAction }: {
    nutrient: string; selectedIds: Set<number>; excludeIds: number[]; updateAction: { label: string; onClick: () => void };
}) {
    // Ranked server-side by a realistic serving, everyday foods first (lib/best-sources.ts).
    // Foods chosen when the plan ran are excluded; ones added since stay, marked "Added".
    const top = useTopFoods(nutrient, 3, { exclude: excludeIds });
    const unit = nutrientUnit(nutrient);
    const picks = top.foods.slice(0, 3);
    const added = picks.filter(f => selectedIds.has(f.id)).length;

    if (top.loading) {
        return <div className={SUGGESTIONS} aria-hidden="true">{[0, 1, 2].map(i => <Skeleton key={i} className="h-10 w-[150px] rounded-full" />)}</div>;
    }
    if (top.error || picks.length === 0) return null;
    return (
        <div className={SUGGESTIONS} role="group" aria-label={`Good sources of ${nutrientLabel(nutrient)}`}>
            <span className="self-center text-xs text-subtle-foreground">Good sources:</span>
            {picks.map(f => {
                const isAdded = selectedIds.has(f.id);
                return (
                    <span key={f.id} className="inline-flex max-w-full items-center gap-0.5">
                    <Chip size="sm" className="h-auto min-h-10 max-w-full flex-wrap justify-start gap-x-1.5 gap-y-0 py-1.5 text-left leading-snug whitespace-normal" title={f.description} aria-pressed={isAdded}
                        aria-label={`${isAdded ? 'Remove' : 'Add'} ${f.description} (${perServingText(f, nutrient, unit)})`}
                        onClick={() => {
                            if (isAdded) {
                                plannerActions.removeFood(f.id);
                                notify(`Removed ${shortFoodName(f.description)}.`, { tone: 'info' });
                            } else {
                                plannerActions.addFood(f);
                                notify(`Added ${shortFoodName(f.description)} to your foods.`, { action: updateAction });
                            }
                        }}>
                        <Icon name={isAdded ? 'check' : 'plus'} size={12} strokeWidth={isAdded ? 3 : 2} />
                        <span className="font-semibold">{isAdded ? 'Added: ' : ''}{shortName(f.description)}</span>
                        <span className="text-xs font-normal text-subtle-foreground">{perServingText(f, nutrient, unit)}</span>
                    </Chip>
                    <IntentLink href={foodPath(f)} className={cn(buttonVariants({ variant: 'ghost', size: 'icon-sm' }), 'text-subtle-foreground')} aria-label={`About ${f.description}`} title="See this food's nutrients and contaminants">
                        <Icon name="info" size={14} />
                    </IntentLink>
                    </span>
                );
            })}
            {added > 0 && <span className="self-center text-xs text-muted-foreground">Update the plan to check.</span>}
        </div>
    );
}

function perServingText(f: TopFood, nutrient: string, unit: string): string {
    if (f.best) return `${fmtNumber(f.best.perServing)} ${unit} per ${f.best.servingLabel}`;
    return `${fmtNumber(nv(f, nutrient))} ${unit} per 100 g`;
}

/** A readable but bounded name, e.g. "Mushrooms, portabella, exposed to ultraviolet…". */
function shortName(description: string): string {
    const clean = description.replace(/\s*\(includes foods for usda's food distribution program\)/i, '');
    return clean.length > 44 ? `${clean.slice(0, 42).trimEnd()}…` : clean;
}
