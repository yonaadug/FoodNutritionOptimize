'use client';

/**
 * /plan/week: seven days from the planner's foods and goals.
 *
 * PLUS-GATE: weekPlanner (UI entry). The whole page is this component, so wrapping it is the gate.
 */
import IntentLink from '@/components/ui/IntentLink';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Food } from '@/lib/food-types';
import { fetchHistoryItem, fetchLatestHistory, useCurrentUser } from '@/lib/auth/client';
import type { HistoryItem } from '@/lib/user-store/history';
import { savedWeekFrom, weekFromSaved, WEEK_HISTORY_KIND } from '@/lib/week-planner/history';
import { WEEKLY_AVERAGE_KEYS } from '@/lib/week-planner/goals';
import { daysPerFood, weekGoalProgress } from '@/lib/week-planner/totals';
import type { WeekResult } from '@/lib/week-planner/types';
import { fetchFoodsByFdcIds } from '@/hooks/useFoodSearch';
import { getPlannerSnapshot, plannerActions, usePlannerState, type PlannerState } from '@/hooks/usePlannerState';
import { notify } from '@/hooks/useToasts';
import { biggerPortions, countGoals, presetTitle } from '@/components/planner/goals';
import { displayFoodName, fmtNumber, nutrientLabel, nutrientUnit, shortFoodName } from '@/components/planner/nutrients';
import PlanContaminants from '@/components/plan/PlanContaminants';
import { plannerContaminantActions } from '@/components/plan/contaminantActions';
import Icon from '@/components/ui/Icon';
import GroceryList from './GroceryList';
import WeekDays, { DAY_NAMES } from './WeekDays';
import { getWeekSnapshot, runWeek, useWeek, weekActions, type WeekState } from './weekStore';
import PlusGate from '@/components/billing/PlusGate';
import PageContainer from '@/components/shell/PageContainer';
import { PageDecor } from '@/components/decor';
import { EYEBROW, FADE_IN, PANEL_SUB, PANEL_TITLE, SETTING_ROW, Spinner, UPDATING } from '@/components/planner/ui';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cardVariants } from '@/components/ui/card';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';

const replan = () => void runWeek(getPlannerSnapshot(), true);

/** A card on the week page. */
const CARD = cn(cardVariants(), 'gap-0 p-5 sm:p-6');
const PAGE = 'pt-8 pb-16 md:pt-12';
const H1 = 'text-[2rem] leading-[1.1] tracking-[-0.02em] md:text-[2.75rem]';
/** Printing the week leaves out the site's menus, the toasts and every button (Print hides each `print:hidden`). */
const PRINT_ROOT = 'min-w-0 print:[body:has(&)_.site-header]:hidden! print:[body:has(&)_.site-footer]:hidden! print:[body:has(&)_.toaster]:hidden!';
const SETTING_TITLE = 'font-bold';
const SETTING_HELP = 'text-sm text-muted-foreground';
const ALERT_ROW = 'col-start-2 flex flex-wrap items-center gap-x-4 gap-y-2';

/**
 * The side vine (on the right, as on a food page: the day planner has it on the left) and the
 * molecules, only where the margins clear the planner's 1280px column.
 */
function Decor() {
    return <div className="hidden min-[1840px]:block print:hidden"><PageDecor vine="right" content="default" molecules={['vitamin-c', 'folate', 'vitamin-a', 'vitamin-b2']} /></div>;
}

function Settings({ week, planner, onRun }: { week: WeekState; planner: PlannerState; onRun: () => void }) {
    const varietyId = useId();
    const leftoversId = useId();
    const weeklyId = useId();
    const recipes = planner.fixedFoods.filter(f => f.food.recipe).length;
    const n = planner.foods.length + planner.fixedFoods.length;
    const goals = countGoals(planner.goals);
    return (
        <section className={cn(CARD, 'print:hidden')} aria-label="Week settings">
            <div className="mb-4">
                <p className={EYEBROW}>Your foods and goals</p>
                <p className="mt-1.5 text-[15px]">
                    {n} {n === 1 ? 'food' : 'foods'}{recipes ? ` (${recipes} ${recipes === 1 ? 'recipe' : 'recipes'})` : ''} · {presetTitle(planner.presetId)}, {goals} {goals === 1 ? 'goal' : 'goals'}.{' '}
                    <IntentLink href="/plan#foods">Edit foods</IntentLink> · <IntentLink href="/plan#goals">Edit goals</IntentLink>
                </p>
            </div>
            <div className="border-t border-border pt-4">
                <div className={SETTING_ROW}>
                    <div className="min-w-0 flex-[1_1_260px]">
                        <div className={SETTING_TITLE} id={varietyId}>Variety</div>
                        <div className={SETTING_HELP}>The most days any one food appears in the week. Back-to-back days are avoided when possible.</div>
                    </div>
                    <NativeSelect aria-labelledby={varietyId} value={week.settings.maxDaysPerFood} data-testid="variety-select"
                        onChange={e => weekActions.setSettings({ maxDaysPerFood: Number(e.target.value) })}>
                        {[2, 3, 4, 5, 7].map(k => <NativeSelectOption key={k} value={k}>{k === 7 ? 'Any day' : `At most ${k} days a week`}</NativeSelectOption>)}
                    </NativeSelect>
                </div>
                <div className={SETTING_ROW}>
                    <div className="min-w-0 flex-[1_1_260px]">
                        <div className={SETTING_TITLE} id={leftoversId}>Cook once, eat twice</div>
                        <div className={SETTING_HELP}>{recipes ? 'Recipes cooked one day can be eaten that day and the next.' : 'For recipes in your plan: add one from the Recipes page to use this.'}</div>
                    </div>
                    <Switch checked={week.settings.leftovers} aria-labelledby={leftoversId}
                        onCheckedChange={checked => weekActions.setSettings({ leftovers: checked })} />
                </div>
                <div className={SETTING_ROW}>
                    <div className="min-w-0 flex-[1_1_260px]">
                        <div className={SETTING_TITLE} id={weeklyId}>Average stored vitamins and minerals over the week</div>
                        <div className={SETTING_HELP}>
                            {WEEKLY_AVERAGE_KEYS.map(nutrientLabel).join(', ')} are met on average across the 7 days, since the body stores them
                            or intake naturally varies. Calories, protein, fiber, sodium, the other nutrients and every upper limit are met each day.
                        </div>
                    </div>
                    <Switch checked={week.settings.weeklyAverages} aria-labelledby={weeklyId}
                        onCheckedChange={checked => weekActions.setSettings({ weeklyAverages: checked })} />
                </div>
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
                <Button type="button" size="lg" onClick={onRun} disabled={n === 0 || week.status === 'loading'} data-testid="make-week">
                    {week.status === 'loading' ? <><Spinner /> Planning your week…</> : week.result ? 'Make a new week' : 'Make my week'}
                </Button>
                {n === 0 && <span className="text-sm text-subtle-foreground">Add foods in the <IntentLink href="/plan#foods">day planner</IntentLink> first.</span>}
            </div>
        </section>
    );
}

const CELL = 'px-2 py-2 align-top whitespace-normal';

function GoalsSummary({ result }: { result: WeekResult }) {
    const rows = weekGoalProgress(result.days ?? [], result.goals);
    const days = result.days?.length ?? 7;
    return (
        <section className={CARD} aria-labelledby="week-goals-title" data-testid="week-goals">
            <h2 className={PANEL_TITLE} id="week-goals-title">Goals over the week</h2>
            <p className="mt-1 mb-3 text-sm text-muted-foreground">
                &ldquo;Each day&rdquo; goals are checked on every day; &ldquo;weekly average&rdquo; goals on the average of the {days} days.
            </p>
            <Table className="text-sm">
                    <TableHeader><TableRow className="hover:bg-transparent"><TableHead scope="col" className="px-2">Goal</TableHead><TableHead scope="col" className="px-2">Target</TableHead><TableHead scope="col" className="px-2">Measured</TableHead><TableHead scope="col" className="px-2">Result</TableHead></TableRow></TableHeader>
                    <TableBody>
                        {rows.map(r => {
                            const unit = nutrientUnit(r.key);
                            const target = r.min !== undefined && r.max !== undefined ? `${fmtNumber(r.min)}–${fmtNumber(r.max)} ${unit}`
                                : r.min !== undefined ? `at least ${fmtNumber(r.min)} ${unit}` : `at most ${fmtNumber(r.max)} ${unit}`;
                            const result = r.mode === 'weekly'
                                ? `average ${fmtNumber(r.average)} ${unit}`
                                : `${r.daysMet} of ${r.days} days`;
                            return (
                                <TableRow key={r.key}>
                                    <TableCell className={CELL}>{nutrientLabel(r.key)}{r.upperLimit ? ' (safe upper limit)' : ''}</TableCell>
                                    <TableCell className={cn(CELL, 'tabular-nums')}>{target}</TableCell>
                                    <TableCell className={CELL}>{r.mode === 'weekly' ? 'Weekly average' : 'Each day'}</TableCell>
                                    <TableCell className={cn(CELL, 'font-semibold tabular-nums', r.status === 'met' ? 'text-success' : r.status === 'low' ? 'text-warning' : 'text-danger')}>
                                        {r.status === 'met' ? '✓ ' : '⚠ '}{result}
                                    </TableCell>
                                </TableRow>
                            );
                        })}
                    </TableBody>
            </Table>
        </section>
    );
}

function Variety({ result }: { result: WeekResult }) {
    const counts = [...daysPerFood(result.days ?? []).entries()].sort((a, b) => b[1] - a[1]);
    const foods = result.foods ?? {};
    return (
        <div data-testid="week-variety">
            <p className="text-sm text-muted-foreground">{counts.length} different foods this week. Days each one appears:</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
                {counts.map(([id, n]) => foods[String(id)] && (
                    <Badge key={id} variant="secondary">{shortFoodName(foods[String(id)].description)} · {n} {n === 1 ? 'day' : 'days'}</Badge>
                ))}
            </div>
        </div>
    );
}

function Infeasible({ result, planner, onRun, hasLocks }: { result: WeekResult; planner: PlannerState; onRun: () => void; hasLocks: boolean }) {
    const lines = (result.message ?? '').replace(/^Optimization Failed:\n?/, '').split('\n').map(l => l.replace(/^•\s*/, '')).filter(Boolean);
    return (
        <section className={cn(CARD, FADE_IN, 'rounded-2xl')} aria-labelledby="week-infeasible" data-testid="week-infeasible">
            <Alert variant="warning" role="alert">
                <Icon name="alert" />
                <div className="col-start-2 min-w-0">
                    <h2 className="font-sans text-base font-bold" id="week-infeasible">This week can&apos;t meet every goal yet</h2>
                    <ul className="mt-1.5 list-disc pl-[18px] text-sm">{lines.map(l => <li key={l}>{l}</li>)}</ul>
                </div>
            </Alert>
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-4">
                {result.portionCapBinding && planner.portionCap.enabled && (
                    <Button type="button" variant="outline" onClick={() => { plannerActions.setPortionCap(biggerPortions(planner.portionCap)); setTimeout(onRun, 0); }}>
                        Allow bigger portions
                    </Button>
                )}
                {hasLocks && <Button type="button" variant="outline" onClick={() => { weekActions.clearLocks(); setTimeout(onRun, 0); }}>Unlock all days and foods</Button>}
                {result.diagnosis === 'time' && <Button type="button" variant="outline" onClick={onRun}>Try again</Button>}
                <Button asChild variant="outline"><IntentLink href="/plan#foods">Add or change foods</IntentLink></Button>
                <Button asChild variant="outline"><IntentLink href="/plan#goals">Change goals</IntentLink></Button>
            </div>
        </section>
    );
}

type OpenState = 'opening' | 'signed-out' | 'not-found' | 'too-long' | 'failed' | null;
const OPEN_MESSAGES: Record<Exclude<OpenState, 'opening' | null>, string> = {
    'signed-out': 'Sign in to open this saved week.',
    'not-found': "We couldn't find that saved week. It may have been removed.",
    'too-long': 'That week was too big to keep in full, so it can only be seen in your history.',
    failed: "We couldn't open that saved week. Check your connection, then try again.",
};

async function openSaved(item: HistoryItem): Promise<Exclude<OpenState, 'opening' | 'signed-out' | 'not-found'> | null> {
    const saved = savedWeekFrom(item.data);
    if (!saved) return 'too-long';
    try {
        const ids = [...saved.foods, ...saved.fixed.map(f => f[0]), ...saved.days.flat().map(e => e[0]).filter((r): r is number => typeof r === 'number')];
        const fetched = await fetchFoodsByFdcIds(ids);
        const { planner, result, missing } = weekFromSaved(saved, new Map(fetched.map(f => [f.fdc_id, f])), getPlannerSnapshot().fixedFoods);
        const before = getPlannerSnapshot();
        const weekBefore = getWeekSnapshot();
        plannerActions.replaceAll(planner);
        weekActions.open(result);
        const gone = missing > 0 ? ` ${missing} ${missing === 1 ? 'food is' : 'foods are'} no longer available, so ${missing === 1 ? 'it was' : 'they were'} left out.` : '';
        notify(`Opened your saved week.${gone}`, {
            action: {
                label: 'Undo',
                onClick: () => {
                    const { hydrated: _h, ...prev } = before;
                    void _h;
                    plannerActions.replaceAll(prev);
                    if (weekBefore.result) weekActions.open(weekBefore.result); else weekActions.reset();
                },
            },
        });
        return null;
    } catch {
        return 'failed';
    }
}

export default function WeekPlannerApp() {
    const planner = usePlannerState();
    const week = useWeek(planner);
    const { user } = useCurrentUser();
    const [openState, setOpenState] = useState<OpenState>(null);
    const [latest, setLatest] = useState<HistoryItem | null>(null);
    const headingRef = useRef<HTMLHeadingElement>(null);

    const run = useCallback(() => void runWeek(getPlannerSnapshot(), false), []);

    // Focus the result when a run finishes in this page view.
    useEffect(() => {
        if (week.finished > 0 && week.status !== 'loading') headingRef.current?.focus({ preventScroll: true });
    }, [week.finished, week.status]);

    // /plan/week?open=<id>: a week from history.
    const handled = useRef(false);
    useEffect(() => {
        if (handled.current) return;
        handled.current = true;
        const id = new URLSearchParams(window.location.search).get('open');
        if (!id) return;
        void (async () => {
            setOpenState('opening');
            const found = await fetchHistoryItem(WEEK_HISTORY_KIND, id);
            if (found.status === 'signed-out') { setOpenState('signed-out'); return; }
            window.history.replaceState(window.history.state, '', window.location.pathname);
            if (found.status !== 'ok') { setOpenState(found.status); return; }
            setOpenState(await openSaved(found.item));
        })();
    }, []);

    // Signed in with no week here yet: offer the last saved one.
    useEffect(() => {
        if (!user || week.result || openState !== null) return;
        let current = true;
        fetchLatestHistory(WEEK_HISTORY_KIND, 1).then(items => { if (current) setLatest(items[0] ?? null); }).catch(() => { /* only an offer */ });
        return () => { current = false; };
    }, [user, week.result, openState]);

    const result = week.result;
    const success = result?.success && result.days ? result : null;
    const foods: Record<string, Food> = useMemo(() => result?.foods ?? {}, [result]);
    const contaminantDays = useMemo(() => (success?.days ?? []).map(d => d.entries.map(e => {
        const f = foods[String(e.foodId)];
        return { key: e.foodId, fdcId: f && !f.recipe ? f.fdc_id : null, name: f ? displayFoodName(f.description) : `Food ${e.foodId}`, grams: e.grams };
    })), [success, foods]);
    const contaminantActions = useMemo(() => plannerContaminantActions(replan, key => {
        const grams = (getWeekSnapshot().result?.days ?? []).flatMap(d => d.entries.filter(e => e.foodId === key).map(e => e.grams));
        return grams.length ? Math.max(...grams) : undefined;
    }), []);
    const hasLocks = week.lockedDays.length + week.lockedItems.length > 0;
    const busy = week.status === 'loading';

    if (!planner.hydrated) {
        return (
            <PageContainer width="wide" className={PAGE}>
                <Decor />
                <h1 className={cn(H1, 'mb-4')}>Plan your week</h1>
                <Skeleton className="planner-pending rounded-xl" aria-hidden="true" />
            </PageContainer>
        );
    }

    return (
        <PageContainer width="wide" className={cn(PAGE, PRINT_ROOT)} data-week-print>
            <Decor />
            <div className="mb-3 print:hidden">
                <IntentLink href="/plan#plan" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary no-underline hover:text-primary-hover hover:underline"><Icon name="arrowLeft" size={14} /> Back to your day plan</IntentLink>
            </div>
            <h1 className={H1}>Plan your week</h1>
            <p className="mt-2 mb-6 max-w-[44rem] text-lg text-muted-foreground">
                Seven days from your foods and goals: different foods on different days, leftovers for recipes, and one grocery list.
            </p>

            {openState === 'opening' && (
                <Alert variant="info" role="status" className="mb-4"><Spinner /><div className="col-start-2">Opening your saved week…</div></Alert>
            )}
            {openState !== null && openState !== 'opening' && (
                <Alert variant="warning" role="alert" className="mb-4">
                    <Icon name="alert" /><div className="col-start-2">{OPEN_MESSAGES[openState]}</div>
                </Alert>
            )}
            {latest && !week.result && openState === null && (
                <Alert variant="info" role="note" className="mb-4" data-testid="saved-week-offer">
                    <Icon name="info" />
                    <div className={ALERT_ROW}>
                        <span className="min-w-[200px] flex-1"><span className="font-bold">Your last week:</span> {latest.title}</span>
                        <Button type="button" variant="outline" onClick={async () => { setOpenState('opening'); setOpenState(await openSaved(latest)); setLatest(null); }}>Open it</Button>
                    </div>
                </Alert>
            )}

            <div className="flex flex-col gap-6">
                <Settings week={week} planner={planner} onRun={run} />

                {week.status === 'error' && (
                    <Alert variant="destructive" role="alert">
                        <Icon name="alert" />
                        <div className={ALERT_ROW}>
                            <span className="min-w-[200px] flex-1">{week.error}</span>
                            <Button type="button" variant="outline" onClick={run}><Icon name="refresh" size={14} /> Try again</Button>
                        </div>
                    </Alert>
                )}

                {week.stale && result && (
                    <Alert variant="info" role="status" className={cn(FADE_IN, 'print:hidden')}>
                        <Icon name="info" />
                        <div className={ALERT_ROW}>
                            <span className="min-w-[200px] flex-1"><span className="font-bold">Your foods, goals or settings changed.</span> This week is out of date.</span>
                            <Button type="button" onClick={hasLocks ? replan : run}><Icon name="refresh" size={14} /> Update the week</Button>
                        </div>
                    </Alert>
                )}

                {busy && !result && <Skeleton className="h-80 rounded-xl" aria-hidden="true" />}

                {result && !result.success && <Infeasible result={result} planner={planner} onRun={hasLocks ? replan : run} hasLocks={hasLocks} />}

                {success && (
                    <div className={cn('flex flex-col gap-6', busy && UPDATING)} aria-busy={busy}>
                        <section className={cn(CARD, FADE_IN, 'rounded-2xl md:p-7')} aria-labelledby="week-title">
                            <div className="mb-5 flex flex-wrap items-start gap-x-6 gap-y-4">
                                <div className="min-w-[220px] flex-1">
                                    <p className={EYEBROW}>Your week · {presetTitle(planner.presetId)}</p>
                                    <h2 className="mt-2 text-[1.75rem] leading-tight tracking-[-0.015em] md:text-[2.25rem]" id="week-title" ref={headingRef} tabIndex={-1}>
                                        {busy && <Spinner className="mr-2.5 inline-block size-6 align-[-2px] text-primary" />}
                                        {weekHeadline(success)}
                                    </h2>
                                    <p className={cn(PANEL_SUB, 'mt-2')}>
                                        Amounts are for each day. Tap <Icon name="pin" size={12} /> to keep a day or a food, then re-plan the rest.
                                        {success.solver.status === 'time_limit' && ' This is a good week, but the planner ran out of time before proving it the best one.'}
                                    </p>
                                </div>
                                <div className="flex flex-wrap gap-2 print:hidden">
                                    <Button type="button" onClick={replan} disabled={busy} data-testid="replan">
                                        <Icon name="refresh" size={14} /> {hasLocks ? 'Re-plan the rest' : 'Re-plan the week'}
                                    </Button>
                                    {hasLocks && <Button type="button" variant="ghost" onClick={weekActions.clearLocks} disabled={busy}>Unlock all</Button>}
                                </div>
                            </div>
                            {success.varietyUsed !== undefined && (
                                <Alert variant="info" role="note" className="mb-4" data-testid="variety-raised">
                                    <Icon name="info" />
                                    <span className="col-start-2 text-sm">
                                        Your goals couldn&apos;t all be met with each food on at most {success.settings.maxDaysPerFood} days, so this week allows {success.varietyUsed === success.settings.days ? 'any food on any day' : `up to ${success.varietyUsed} days`}. Add more foods for more variety.
                                    </span>
                                </Alert>
                            )}
                            <WeekDays days={success.days!} foods={foods} lockedDays={week.lockedDays} lockedItems={week.lockedItems} busy={busy} />
                            <div className="mt-5"><Variety result={success} /></div>
                        </section>

                        <GoalsSummary result={success} />

                        {/* PLUS-GATE: planContaminants (week view). */}
                        <PlusGate feature="planContaminants" compact>
                            <PlanContaminants days={contaminantDays} dayNames={DAY_NAMES} busy={busy} {...contaminantActions} />
                        </PlusGate>

                        <GroceryList days={success.days!} foods={foods} checked={week.checked} />

                        {(success.warnings?.length ?? 0) > 0 && (
                            <p className="text-sm text-subtle-foreground">
                                {success.warnings!.length} {success.warnings!.length === 1 ? 'food is' : 'foods are'} missing some USDA data, counted as 0, so real totals can be higher.
                            </p>
                        )}
                        <p className="text-xs text-subtle-foreground">
                            {user ? (week.run?.ownerId ? 'Saved to your account and this browser.' : 'Saved in this browser.') : 'Saved in this browser.'}
                            {success.solver.ms > 0 && ` Planned in ${fmtNumber(success.solver.ms / 1000, { decimals: 1 })} s.`}
                        </p>
                    </div>
                )}
            </div>
        </PageContainer>
    );
}

function weekHeadline(r: WeekResult): string {
    const progress = weekGoalProgress(r.days ?? [], r.goals).filter(p => p.key !== 'calories' && !p.upperLimit);
    const met = progress.filter(p => p.status === 'met').length;
    if (progress.length === 0) return 'Here’s your week';
    return met === progress.length ? 'Every goal met this week' : `${met} of ${progress.length} goals met this week`;
}
