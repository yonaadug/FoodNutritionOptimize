'use client';

import IntentLink from '@/components/ui/IntentLink';
import { useId, useMemo } from 'react';
import type { Food } from '@/lib/food-types';
import { groceryCsv, groceryList, groceryText, lineAmount } from '@/lib/week-planner/grocery';
import type { WeekDay } from '@/lib/week-planner/types';
import Icon from '@/components/ui/Icon';
import { notify } from '@/hooks/useToasts';
import { GROUP_LABEL, PANEL_SUB, PANEL_TITLE } from '@/components/planner/ui';
import { Button } from '@/components/ui/button';
import { cardVariants } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import { weekActions } from './weekStore';

async function copyText(text: string): Promise<boolean> {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        // Older or locked-down browsers: select a hidden textarea and copy that.
        try {
            const area = document.createElement('textarea');
            area.value = text;
            area.setAttribute('readonly', '');
            area.style.position = 'fixed';
            area.style.opacity = '0';
            document.body.appendChild(area);
            area.select();
            const ok = document.execCommand('copy');
            area.remove();
            return ok;
        } catch {
            return false;
        }
    }
}

function download(name: string, text: string, type: string) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The week's shopping, by aisle, with ticks that stay in this browser. */
export default function GroceryList({ days, foods, checked }: { days: WeekDay[]; foods: Record<string, Food>; checked: number[] }) {
    const headingId = useId();
    const groups = useMemo(() => groceryList(days, foods), [days, foods]);
    const ticked = new Set(checked);
    const total = groups.reduce((s, g) => s + g.lines.length, 0);
    const done = groups.reduce((s, g) => s + g.lines.filter(l => ticked.has(l.foodId)).length, 0);

    return (
        <section className={cn(cardVariants(), 'gap-0 p-5 sm:p-6 print:break-before-page')} aria-labelledby={headingId} data-testid="grocery-list">
            <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
                <div className="min-w-[200px] flex-1">
                    <h2 className={PANEL_TITLE} id={headingId}>Grocery list</h2>
                    <p className={PANEL_SUB}>
                        The whole week, in weights and the units shops sell. {done > 0 ? `${done} of ${total} ticked.` : `${total} items.`}
                    </p>
                </div>
                <div className="flex flex-wrap gap-2 print:hidden">
                    <Button type="button" variant="outline" data-testid="grocery-copy" onClick={async () => {
                        const ok = await copyText(groceryText(groups, ticked));
                        notify(ok ? 'Copied the list.' : "Couldn't copy. Select the list and copy it yourself.", { tone: ok ? 'success' : 'info' });
                    }}>Copy as text</Button>
                    <Button type="button" variant="outline" data-testid="grocery-csv"
                        onClick={() => download('grocery-list.csv', groceryCsv(groups, ticked), 'text/csv;charset=utf-8')}>
                        Download CSV
                    </Button>
                    {done > 0 && <Button type="button" variant="ghost" onClick={weekActions.clearChecked}>Clear ticks</Button>}
                </div>
            </div>
            <p className="mt-3 mb-4 text-xs text-subtle-foreground print:hidden">
                To print the week and this list, use your browser&apos;s Print (Ctrl+P, or ⌘P on a Mac). The page prints without the menus and buttons.
            </p>
            <div className="grid gap-5 sm:grid-cols-[repeat(auto-fill,minmax(280px,1fr))] sm:gap-x-8">
                {groups.map(g => (
                    <div key={g.aisle} className="min-w-0 break-inside-avoid">
                        <h3 className={cn(GROUP_LABEL, 'mb-1')}>{g.aisle}</h3>
                        <ul className="flex flex-col">
                            {g.lines.map(l => {
                                const isTicked = ticked.has(l.foodId);
                                const boxId = `${headingId}-${l.foodId}`;
                                return (
                                    <li key={l.foodId} className="group/line border-t border-border" data-checked={isTicked} data-testid="grocery-line">
                                        <label htmlFor={boxId} className="flex min-h-11 cursor-pointer items-start gap-3 px-0.5 py-2.5">
                                            <Checkbox id={boxId} className="mt-0.5" checked={isTicked} onCheckedChange={() => weekActions.toggleChecked(l.foodId)} />
                                            <span className="min-w-0">
                                                <span className="text-sm font-semibold [overflow-wrap:anywhere] group-data-[checked=true]/line:text-subtle-foreground group-data-[checked=true]/line:line-through">{l.name}</span>
                                                <span className="block text-[13px] text-muted-foreground tabular-nums [overflow-wrap:anywhere]">{lineAmount(l)}</span>
                                            </span>
                                        </label>
                                        {l.recipe && (
                                            <p className="mt-0 mr-0 mb-2 ml-8 text-xs">
                                                <IntentLink href={`/recipes?id=${encodeURIComponent(l.recipe.recipeId)}`}>See the recipe&apos;s ingredients</IntentLink>
                                            </p>
                                        )}
                                    </li>
                                );
                            })}
                        </ul>
                    </div>
                ))}
            </div>
            <p className="mt-3 flex items-start gap-1.5 text-xs text-subtle-foreground">
                <Icon name="info" size={12} className="mt-0.5 shrink-0" /> Weights are as USDA lists the food (raw or cooked as named). Counts are rounded up so you buy enough.
            </p>
        </section>
    );
}
