'use client';

import { useState } from 'react';
import type { Food } from '@/lib/food-types';
import type { WeekDay, WeekEntry } from '@/lib/week-planner/types';
import FoodLink from '@/components/food/FoodLink';
import Icon from '@/components/ui/Icon';
import { fmtNumber, householdAmount, shortFoodName } from '@/components/planner/nutrients';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { weekActions } from './weekStore';

export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

interface Props {
    days: WeekDay[];
    foods: Record<string, Food>;
    lockedDays: number[];
    lockedItems: string[];
    busy: boolean;
}

/** The pin that keeps a day or a food when the rest is planned again. Not printed. */
/** The lock buttons look 36px (28px in the seven-column grid) and reach 44px with an invisible hit area. */
const LOCK = 'relative after:absolute after:-inset-1 min-[1180px]:after:-inset-2 rounded-sm border-border bg-card text-subtle-foreground hover:border-input hover:bg-card hover:text-foreground aria-pressed:border-primary aria-pressed:bg-primary-soft aria-pressed:text-primary-soft-foreground print:hidden';

function roleTag(e: WeekEntry): string | null {
    if (e.role === 'leftover') return `Leftovers · ${e.servings ?? 1} ${e.servings === 1 ? 'serving' : 'servings'}`;
    if (e.role === 'cooked') {
        const eat = `${e.servings ?? 0} ${e.servings === 1 ? 'serving' : 'servings'}`;
        return e.cooked ? `Cook ${e.cooked} servings, eat ${eat}` : `Cook and eat ${eat}`;
    }
    if (e.role === 'fixed') return 'Every day';
    return null;
}

function Entry({ day, e, food, locked, dayLocked, busy }: { day: number; e: WeekEntry; food: Food; locked: boolean; dayLocked: boolean; busy: boolean }) {
    const tag = roleTag(e);
    const hh = food.recipe ? null : householdAmount(food, e.grams);
    const name = shortFoodName(food.description);
    return (
        <li className="flex min-w-0 items-start gap-1.5 rounded-sm border border-transparent p-1.5 data-[locked=true]:border-primary/50 data-[locked=true]:bg-primary-soft min-[1180px]:p-1"
            data-locked={locked || dayLocked} data-testid="week-entry" data-food={food.id}>
            <div className="min-w-0 flex-1">
                <div className="text-sm leading-snug font-semibold [overflow-wrap:anywhere] min-[1180px]:text-[13px]" title={food.description}>
                    <FoodLink food={food}>{food.recipe ? food.description : name}</FoodLink>
                </div>
                <div className="text-xs text-muted-foreground tabular-nums">
                    {fmtNumber(e.grams, { decimals: e.grams < 10 ? 1 : 0 })} g{hh ? ` · ${hh}` : ''}
                </div>
                {tag && <Badge variant="secondary" className="mt-0.5 mr-1 px-1.5 py-0 text-[11px] leading-4 whitespace-normal">{tag}</Badge>}
            </div>
            {!dayLocked && (
                <Button type="button" variant="ghost" size="icon-sm" className={cn(LOCK, 'min-[1180px]:size-7')} aria-pressed={locked} disabled={busy}
                    aria-label={locked ? `Unlock ${name} on ${DAY_NAMES[day]}` : `Keep ${name} on ${DAY_NAMES[day]}`}
                    title={locked ? 'Kept when you re-plan. Click to unlock.' : 'Keep this when you re-plan'}
                    onClick={() => weekActions.toggleItem(day, e.foodId)}>
                    <Icon name="pin" size={14} />
                </Button>
            )}
        </li>
    );
}

/** Seven day cards: columns on a wide screen, a grid on a tablet, one at a time with a picker on a phone. */
export default function WeekDays({ days, foods, lockedDays, lockedItems, busy }: Props) {
    const [selected, setSelected] = useState(0);
    return (
        <div>
            <div className="mb-3 max-w-full overflow-x-auto md:hidden print:hidden" data-testid="day-picker">
                <div className="flex w-full flex-nowrap gap-0 rounded-full border border-border bg-surface-2 p-0.5" role="tablist" aria-label="Day">
                    {days.map(d => (
                        <button key={d.index} type="button" role="tab" aria-selected={selected === d.index} aria-controls={`week-day-${d.index}`}
                            onClick={() => setSelected(d.index)}
                            className="h-11 min-w-11 flex-1 rounded-full px-1 text-[13px] font-semibold text-muted-foreground transition-colors hover:text-foreground aria-selected:bg-card aria-selected:font-bold aria-selected:text-foreground aria-selected:shadow-sm">
                            {DAY_SHORT[d.index] ?? d.index + 1}
                        </button>
                    ))}
                </div>
            </div>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-3 max-md:grid-cols-1 min-[1180px]:grid-cols-7 min-[1180px]:gap-2 print:grid-cols-2!" data-testid="week-days">
                {days.map(d => {
                    const dayLocked = lockedDays.includes(d.index);
                    const protein = d.nutrients.protein_g ?? 0;
                    return (
                        <section key={d.index} id={`week-day-${d.index}`} data-selected={selected === d.index}
                            className="flex min-w-0 flex-col gap-2 rounded-lg border border-border bg-surface-2 p-3 data-[locked=true]:border-primary data-[locked=true]:shadow-[inset_0_0_0_1px_var(--primary)] max-md:data-[selected=false]:hidden print:flex! print:break-inside-avoid"
                            data-locked={dayLocked} aria-label={DAY_NAMES[d.index]} data-testid="week-day">
                            <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                    <div className="font-heading text-[17px] leading-tight font-semibold">{DAY_NAMES[d.index] ?? `Day ${d.index + 1}`}</div>
                                    <div className="text-xs text-muted-foreground tabular-nums">{fmtNumber(d.calories, { decimals: 0 })} kcal · {fmtNumber(protein, { decimals: 0 })} g protein</div>
                                </div>
                                <Button type="button" variant="ghost" size="icon-sm" className={LOCK} aria-pressed={dayLocked} disabled={busy}
                                    aria-label={dayLocked ? `Unlock ${DAY_NAMES[d.index]}` : `Keep ${DAY_NAMES[d.index]} as it is`}
                                    title={dayLocked ? 'This day is kept when you re-plan. Click to unlock.' : 'Keep this whole day when you re-plan'}
                                    onClick={() => weekActions.toggleDay(d.index)} data-testid="lock-day">
                                    <Icon name="pin" size={15} />
                                </Button>
                            </div>
                            {dayLocked && <span className="text-xs font-semibold text-primary">Kept as it is</span>}
                            <ul className="grid gap-1.5">
                                {d.entries.map(e => {
                                    const food = foods[String(e.foodId)];
                                    if (!food) return null;
                                    return <Entry key={`${e.foodId}-${e.role}`} day={d.index} e={e} food={food} busy={busy}
                                        locked={lockedItems.includes(`${d.index}:${e.foodId}`)} dayLocked={dayLocked} />;
                                })}
                            </ul>
                            {d.entries.length === 0 && <p className="text-sm text-subtle-foreground">Nothing planned.</p>}
                        </section>
                    );
                })}
            </div>
        </div>
    );
}
