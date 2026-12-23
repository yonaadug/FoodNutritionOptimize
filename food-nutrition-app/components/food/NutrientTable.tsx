'use client';

import { Fragment, useMemo } from 'react';
import type { Food } from '@/lib/food-types';
import IntentLink from '@/components/ui/IntentLink';
import { cardVariants } from '@/components/ui/card';
import { Meter } from '@/components/ui/meter';
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { fmt, nutrientTable } from '@/lib/food-page';
import { filledKeys, isFilled, OLDER_ENTRY_NOTE } from '@/lib/nutrient-fill';
import { cn } from '@/lib/utils';
import { OlderEntryMark } from './FoodLink';

/** Number cells: right-aligned, tabular, never wrapped. Phones get tighter padding. */
const NUM = 'text-right whitespace-nowrap tabular-nums max-sm:px-1.5';

/**
 * Every nutrient we have for this food, scaled to the chosen serving and grouped.
 * "—" always means "not measured", never zero.
 */
export default function NutrientTable({ food, grams, servingLabel }: { food: Food; grams: number; servingLabel: string }) {
    const groups = useMemo(() => nutrientTable(food, grams), [food, grams]);
    const olderIds = Array.from(new Set(filledKeys(food).map(k => food.filledFrom![k])));
    return (
        <section className={cn(cardVariants(), 'gap-4 px-4 py-6 sm:px-6')} aria-labelledby="nutrients-table-title">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <h2 className="text-2xl" id="nutrients-table-title">All nutrients</h2>
                <p className="text-[15px] text-subtle-foreground">Per {servingLabel}.</p>
            </div>
            <div className="-mx-1 overflow-x-auto rounded-sm px-1" tabIndex={0} role="group" aria-labelledby="nutrients-table-title">
                <table className="w-full border-collapse text-[15px] max-sm:text-sm">
                    <TableHeader>
                        <TableRow className="hover:bg-transparent">
                            <TableHead scope="col" className="max-sm:px-1.5">Nutrient</TableHead>
                            <TableHead scope="col" className={NUM}>Amount</TableHead>
                            <TableHead scope="col" className={NUM} colSpan={2}>% DV</TableHead>
                            <TableHead scope="col" className={cn(NUM, 'hidden sm:table-cell')}>Per 100 g</TableHead>
                        </TableRow>
                    </TableHeader>
                    {groups.map(g => (
                        <TableBody key={g.id} data-group={g.id}>
                            <TableRow className="border-input hover:bg-transparent">
                                <TableHead colSpan={5} scope="rowgroup" className="h-auto pt-5 pb-2 text-[15px] text-foreground max-sm:px-1.5 [tbody:first-of-type_&]:pt-3">{g.title}</TableHead>
                            </TableRow>
                            {g.rows.map(r => (
                                <TableRow key={r.key} data-missing={r.amount === null || undefined}>
                                    <TableHead scope="row" className={cn(
                                        'h-auto py-2.5 text-[length:inherit] font-normal whitespace-normal text-foreground max-sm:px-1.5',
                                        r.indent && 'pl-6 text-muted-foreground max-sm:pl-4',
                                        r.amount === null && 'text-subtle-foreground',
                                    )}>{r.label}</TableHead>
                                    <TableCell className={NUM} title={r.amount === null ? 'Not measured by USDA for this food' : undefined}>
                                        {r.amount === null ? <span className="text-subtle-foreground">—</span> : `${fmt(r.amount)} ${r.unit}`}
                                        {isFilled(food, r.key) && <OlderEntryMark />}
                                    </TableCell>
                                    {/* Bar and number in their own columns, so every bar starts at the same x. */}
                                    <TableCell className="w-px pr-0 text-right max-sm:pl-1">
                                        {r.dvPct !== null && <Meter value={r.dvPct} className="inline-block h-1.5 w-11 align-middle max-sm:w-7" />}
                                    </TableCell>
                                    <TableCell className={cn(NUM, 'w-px')}>
                                        {r.dvPct === null ? <span className="text-subtle-foreground">{r.amount === null ? '—' : ''}</span> : `${fmt(r.dvPct, 0)}%`}
                                    </TableCell>
                                    <TableCell className={cn(NUM, 'hidden text-muted-foreground sm:table-cell')}>{r.per100g === null ? '—' : `${fmt(r.per100g)} ${r.unit}`}</TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    ))}
                </table>
            </div>
            {olderIds.length > 0 && (
                <p className="text-sm text-muted-foreground" data-testid="older-entry-note">
                    <span aria-hidden="true">† </span>
                    Values marked † are {OLDER_ENTRY_NOTE}, because the newest entry has no measurement for them.{' '}
                    {olderIds.map((id, i) => <Fragment key={id}>{i > 0 && ', '}<IntentLink href={`/food/${id}`}>See the older entry</IntentLink></Fragment>)}
                    {' · '}<IntentLink href="/methodology#older-entries">Why we do this</IntentLink>
                </p>
            )}
            <p className="text-[13px] text-subtle-foreground">
                % DV = share of the FDA Daily Value for adults (a 2,000-calorie reference diet; adequate intake where no Daily Value exists).
                &ldquo;—&rdquo; means USDA has no measurement for this nutrient, which is not the same as zero.
            </p>
        </section>
    );
}
