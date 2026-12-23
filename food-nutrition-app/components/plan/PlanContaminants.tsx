'use client';

/**
 * "Contaminants in this plan": the whole day's (or week's) totals at the planned grams, each
 * food's share, and one-click fixes for the foods that push a total up.
 *
 * PLUS-GATE: planContaminants. Self-contained: wrapping <PlanContaminants> is the whole gate.
 */
import IntentLink from '@/components/ui/IntentLink';
import { useEffect, useId, useMemo, useState } from 'react';
import { formatAmount, formatPercent, LEVELS } from '@/lib/contaminants-meter';
import { reduceFactor, type PlanContaminantRow, type PlanContaminantSummary, type PlanPortion } from '@/lib/plan-contaminants-core';
import type { SwapCandidate } from '@/lib/plan-contaminants';
import { RecentCache } from '@/lib/navigation-ux';
import { sameOriginFetch } from '@/lib/same-origin-fetch';
import { formatGrams } from '@/lib/serving-scale';
import Icon from '@/components/ui/Icon';
import { Disclosure, FADE_IN, PANEL_TITLE } from '@/components/planner/ui';
import { Alert } from '@/components/ui/alert';
import { Badge as ThemeBadge, type badgeVariants } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cardVariants } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import type { VariantProps } from 'class-variance-authority';

export interface PlanContaminantActions {
    /** Keep `factor` (0-1) of this food and plan again. `grams` is what the plan has of it now (the period's total). */
    onReduce?: (key: number, factor: number, grams: number) => void;
    /** Leave the food out and plan again. */
    onExclude?: (key: number) => void;
    /** Use another food instead and plan again. */
    onSwap?: (key: number, to: SwapCandidate) => void;
}

interface Props extends PlanContaminantActions {
    /** Each day's foods at their planned grams. A day plan is one day. */
    days: PlanPortion[][];
    /** Week view: names for days, for "highest day". */
    dayNames?: string[];
    /** Turn the action buttons off (e.g. while a plan is being made). */
    busy?: boolean;
}

interface Loaded { summary: PlanContaminantSummary; swaps: Record<string, SwapCandidate[]> }

const cache = new RecentCache<Loaded>(30);
const FETCH_DELAY_MS = 150;
const METHODOLOGY = '/methodology#plan-totals';

/** The request body for a plan: also the cache key, so the panel follows the planned grams exactly. */
export function contaminantRequest(days: PlanPortion[][]): string {
    return JSON.stringify({ days: days.map(d => d.filter(p => p.grams > 0).map(p => ({ key: p.key, fdcId: p.fdcId, name: p.name, grams: p.grams }))) });
}

function useSummary(days: PlanPortion[][]) {
    const body = useMemo(() => contaminantRequest(days), [days]);
    const [state, setState] = useState<{ body: string; data: Loaded | null; failed: boolean }>(() => ({ body, data: cache.get(body) ?? null, failed: false }));
    const [attempt, setAttempt] = useState(0);
    const current = state.body === body ? state : { body, data: cache.get(body) ?? null, failed: false };

    useEffect(() => {
        if (cache.get(body)) return;
        const ctrl = new AbortController();
        const timer = setTimeout(() => {
            sameOriginFetch('/api/plan/contaminants', { method: 'POST', json: JSON.parse(body), signal: ctrl.signal })
                .then(async res => {
                    if (!res.ok) throw new Error(String(res.status));
                    const data = await res.json() as Loaded;
                    cache.set(body, data);
                    setState({ body, data, failed: false });
                })
                .catch(() => { if (!ctrl.signal.aborted) setState({ body, data: null, failed: true }); });
        }, FETCH_DELAY_MS);
        return () => { clearTimeout(timer); ctrl.abort(); };
    }, [body, attempt]);

    return { ...current, retry: () => { setState({ body, data: null, failed: false }); setAttempt(a => a + 1); } };
}

/* Every level is also written out as text, so nothing relies on colour alone. */
type BadgeVariant = NonNullable<VariantProps<typeof badgeVariants>['variant']>;
const LEVEL_BADGE: Record<string, BadgeVariant> = { low: 'success', moderate: 'warning', elevated: 'warning', high: 'destructive' };
/** Moderate is the soft warning chip with a lighter edge; elevated gets the full warning edge. */
const LEVEL_EDGE: Record<string, string> = {
    low: 'border-success/60',
    moderate: 'border-warning/30 bg-card',
    elevated: 'border-warning',
    high: 'border-danger',
};
/** The four bands of the scale, lightest to strongest. */
const SEGMENT: Record<string, string> = {
    low: 'border-success bg-[color-mix(in_srgb,var(--success)_45%,var(--card))]',
    moderate: 'border-warning bg-[color-mix(in_srgb,var(--warning)_28%,var(--card))]',
    elevated: 'border-warning bg-[color-mix(in_srgb,var(--warning)_60%,var(--card))]',
    high: 'border-danger bg-[color-mix(in_srgb,var(--danger)_60%,var(--card))]',
};

function Badge({ row }: { row: PlanContaminantRow }) {
    if (row.status === 'no_data') return <ThemeBadge variant="secondary">No data</ThemeBadge>;
    if (row.status === 'not_detected') return <ThemeBadge variant="secondary">Not detected</ThemeBadge>;
    if (row.kind === 'comparison') return <ThemeBadge variant="secondary">Comparison only</ThemeBadge>;
    if (!row.level || !row.levelLabel) return null;
    return <ThemeBadge variant={LEVEL_BADGE[row.level] ?? 'secondary'} className={LEVEL_EDGE[row.level]}>{row.levelLabel}</ThemeBadge>;
}

function Meter({ row }: { row: PlanContaminantRow }) {
    if (row.kind === 'comparison' || row.status !== 'measured' || row.percent === null) return null;
    return (
        <div className="relative mt-2.5 grid h-2 grid-cols-4 gap-0.5" role="img" aria-label={`${row.name}: ${row.levelLabel?.toLowerCase()}. ${row.text}`}>
            {LEVELS.map(level => <span key={level} className={cn('block rounded-[2px] border', SEGMENT[level])} />)}
            <span className="absolute -top-[3px] -bottom-[3px] -ml-0.5 w-1 rounded-[2px] bg-foreground shadow-[0_0_0_2px_var(--card)]" style={{ left: `${row.position}%` }} />
        </div>
    );
}

/** The fix buttons wrap their long labels ("Swap for Salmon, Atlantic, farmed, raw"). */
const ACTION = 'h-auto min-h-11 max-w-full shrink py-2 text-left whitespace-normal sm:min-h-9 sm:py-1.5 sm:text-sm';
const HEAD = 'h-8 px-1.5 text-xs';
const NUM_HEAD = 'h-8 px-1.5 text-right text-xs';
const CELL = 'px-1.5 py-1 align-top [overflow-wrap:anywhere] whitespace-normal';
const NUM_CELL = 'px-1.5 py-1 text-right align-top tabular-nums';

function names(list: { name: string }[], max = 3): string {
    const shown = list.slice(0, max).map(f => f.name).join(', ');
    return list.length > max ? `${shown} and ${list.length - max} more` : shown;
}

function Flagged({ row, swaps, actions, days, busy }: { row: PlanContaminantRow; swaps: Record<string, SwapCandidate[]>; actions: PlanContaminantActions; days: number; busy?: boolean }) {
    if (row.flagged.length === 0) return null;
    const elevated = row.id === 'mercury' ? (days === 1 ? "a third of the week's reference" : "half the week's reference") : "half the day's reference";
    return (
        <>
            {row.flagged.map(key => {
                const c = row.contributors.find(x => x.key === key);
                if (!c) return null;
                const keep = reduceFactor(row, key, days);
                const options = c.fdcId ? swaps[`${c.fdcId}:${row.id}`] ?? [] : [];
                const pct = c.percent === null ? null : row.id === 'mercury' ? c.percent : c.percent / Math.max(1, days);
                return (
                    <div key={key} className="mt-2.5 rounded-lg border border-border bg-surface-2 px-3.5 py-3" data-testid="contaminant-flag">
                        <div className="text-[13px] font-semibold [overflow-wrap:anywhere]">
                            {c.name} adds {pct === null ? 'most of this' : `${formatPercent(pct)} of the reference`}{days > 1 && row.id !== 'mercury' ? ' on an average day' : ''}, pushing the total past {elevated}.
                        </div>
                        <div className="mt-2 flex flex-wrap gap-2 print:hidden">
                            {keep !== null && actions.onReduce && (
                                <Button type="button" variant="outline" className={ACTION} disabled={busy} onClick={() => actions.onReduce!(key, keep, c.grams)}>
                                    {days > 1 ? `Cut it by ${Math.round((1 - keep) * 100)}%` : `Reduce to ${formatGrams(Math.floor((c.grams * keep) / 5) * 5)} g`}
                                </Button>
                            )}
                            {options.slice(0, 2).map(o => actions.onSwap && (
                                <Button key={o.fdcId} type="button" variant="outline" className={ACTION} disabled={busy} onClick={() => actions.onSwap!(key, o)}
                                    title={`${formatPercent(o.percentPer100g)} of the reference per 100 g, against ${formatPercent(o.originalPercentPer100g)}`}>
                                    Swap for {o.description}
                                </Button>
                            ))}
                            {actions.onExclude && (
                                <Button type="button" variant="outline" className={ACTION} disabled={busy} onClick={() => actions.onExclude!(key)}>
                                    <Icon name="x" size={13} /> Leave it out and re-plan
                                </Button>
                            )}
                        </div>
                    </div>
                );
            })}
        </>
    );
}

function RowView({ row, summary, swaps, actions, dayNames, busy }: { row: PlanContaminantRow; summary: PlanContaminantSummary; swaps: Record<string, SwapCandidate[]>; actions: PlanContaminantActions; dayNames?: string[]; busy?: boolean }) {
    const subs: string[] = [];
    if (row.weekIfEveryDay !== undefined && row.status === 'measured') {
        subs.push(`Eaten every day, a week like this would be ${formatPercent(row.weekIfEveryDay)} of the weekly reference.`);
    }
    if (row.highestDay && row.status === 'measured' && dayNames) {
        subs.push(`Highest day: ${dayNames[row.highestDay.day] ?? `day ${row.highestDay.day + 1}`}, ${formatPercent(row.highestDay.percent)}.`);
    }
    if (row.atLeast) subs.push(`${row.unknown.length} ${row.unknown.length === 1 ? 'food has' : 'foods have'} no ${row.id === 'pesticide_residues' ? 'pesticide testing' : 'data'} here (${names(row.unknown)}), so the real total can be higher.`);
    if (row.notRated.length > 0) subs.push(`Not counted: ${names(row.notRated)}. Arsenic in seafood is mostly organic forms considered far less harmful, and the testing can't separate them.`);
    if (row.context) subs.push(row.context);
    return (
        <li className="min-w-0 border-t border-border py-3.5 first:border-t-0 first:pt-1" data-testid={`plan-contaminant-${row.id}`} data-level={row.level ?? row.status}>
            <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[15px] font-bold">{row.name}</span>
                <Badge row={row} />
            </div>
            <Meter row={row} />
            <p className="mt-1.5 text-sm leading-normal [overflow-wrap:anywhere]">{row.text}</p>
            {subs.map(s => <p key={s} className="mt-0.5 text-[13px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">{s}</p>)}
            <Flagged row={row} swaps={swaps} actions={actions} days={summary.days} busy={busy} />
        </li>
    );
}

function Details({ summary }: { summary: PlanContaminantSummary }) {
    const rows = summary.rows.filter(r => r.contributors.some(c => c.amount > 0));
    const week = summary.period === 'week';
    return (
        <Disclosure variant="plain" summary="Each food's share" className="mt-3">
                {rows.length === 0 && <p className="text-sm text-subtle-foreground">No food in this plan has a measured amount.</p>}
                {rows.map(r => (
                    <div key={r.id} className="mt-4 first:mt-0">
                        <h4 className="font-sans text-sm font-bold">{r.name}</h4>
                        <Table className="mt-1.5 text-[13px]">
                            <TableHeader>
                                <TableRow className="hover:bg-transparent">
                                    <TableHead scope="col" className={HEAD}>Food</TableHead>
                                    <TableHead scope="col" className={NUM_HEAD}>{week ? 'Grams this week' : 'Grams'}</TableHead>
                                    <TableHead scope="col" className={NUM_HEAD}>{r.unit === 'particles' ? 'Particles' : 'mcg'}</TableHead>
                                    {r.kind === 'reference' && r.percent !== null && <TableHead scope="col" className={NUM_HEAD}>{r.id === 'mercury' ? '% of week' : week ? '% of a day, averaged' : '% of the day'}</TableHead>}
                                    <TableHead scope="col" className={NUM_HEAD}>Share</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {r.contributors.filter(c => c.amount > 0).map(c => (
                                    <TableRow key={c.key}>
                                        <TableCell className={CELL}>{c.name}{c.upperBoundOnly ? ' (at most)' : ''}</TableCell>
                                        <TableCell className={NUM_CELL}>{formatGrams(Math.round(c.grams * 10) / 10)}</TableCell>
                                        <TableCell className={NUM_CELL}>{formatAmount(c.amount)}</TableCell>
                                        {r.kind === 'reference' && r.percent !== null && (
                                            <TableCell className={NUM_CELL}>{c.percent === null ? '—' : formatPercent(r.id === 'mercury' || !week ? c.percent : c.percent / summary.days)}</TableCell>
                                        )}
                                        <TableCell className={NUM_CELL}>{formatPercent(c.share * 100)}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                        {r.reference && (
                            <p className="mt-1 text-xs text-subtle-foreground">
                                Reference: {formatAmount(r.reference.amountUg)} mcg per {r.reference.period}, {r.reference.authority} ({r.reference.population.toLowerCase()}).
                            </p>
                        )}
                    </div>
                ))}
                <p className="mt-3 text-sm">
                    Each food&apos;s amount is the food page&apos;s figure at the planned grams. <IntentLink href={METHODOLOGY}>How we total a plan</IntentLink>
                </p>
        </Disclosure>
    );
}

export default function PlanContaminants({ days, dayNames, busy, ...actions }: Props) {
    const headingId = useId();
    const { data, failed, retry } = useSummary(days);
    const summary = data?.summary;
    const hasFoods = days.some(d => d.some(p => p.grams > 0));
    if (!hasFoods) return null;

    return (
        <section className={cn(cardVariants(), FADE_IN, 'gap-0 p-5 sm:p-6')} aria-labelledby={headingId} data-testid="plan-contaminants" aria-busy={!summary && !failed}>
            <h3 className={PANEL_TITLE} id={headingId}>Contaminants in this {days.length > 1 ? 'week' : 'plan'}</h3>
            <p className="mt-1 text-sm text-muted-foreground">
                Lead, cadmium, arsenic and pesticides are totalled against a day&apos;s reference, and mercury against a week&apos;s, at the planned amounts.{' '}
                <IntentLink href={METHODOLOGY}>How we total a plan</IntentLink>
            </p>
            {failed && (
                <Alert variant="warning" role="alert" className="mt-3">
                    <Icon name="alert" />
                    <div className="col-start-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                        <span className="min-w-[180px] flex-1">We couldn&apos;t check contaminants for this plan.</span>
                        <Button type="button" variant="outline" onClick={retry}><Icon name="refresh" size={14} /> Try again</Button>
                    </div>
                </Alert>
            )}
            {!summary && !failed && (
                <div aria-hidden="true" className="mt-3">
                    {[0, 1, 2].map(i => <Skeleton key={i} className="mt-3 h-3.5 rounded-full" style={{ width: `${80 - i * 12}%` }} />)}
                </div>
            )}
            {summary && !summary.available && <p className="mt-3 text-sm text-subtle-foreground">This copy of the database has no contaminant data.</p>}
            {summary && summary.available && (
                <>
                    {summary.noDataFoods.length > 0 && (
                        <p className="mt-3 rounded-sm border-l-[3px] border-dashed border-input bg-surface-2 px-3.5 py-2.5 text-[13px] leading-normal text-muted-foreground" data-testid="plan-contaminants-nodata">
                            <strong>{summary.noDataFoods.length} of {summary.foodsInPlan} {summary.foodsInPlan === 1 ? 'food has' : 'foods have'} no data</strong> ({names(summary.noDataFoods)}).
                            {' '}No data is not the same as none, so they count as unknown, never as zero.
                        </p>
                    )}
                    <ul className="mt-3">
                        {summary.rows.map(r => <RowView key={r.id} row={r} summary={summary} swaps={data.swaps} actions={actions} dayNames={dayNames} busy={busy} />)}
                    </ul>
                    <Details summary={summary} />
                    <p className="mt-3 text-xs leading-normal text-subtle-foreground">
                        General information from public food testing, not medical advice. Levels in any one package differ. Reference levels are cautious planning values, not a line between safe and harmful.
                    </p>
                </>
            )}
        </section>
    );
}
