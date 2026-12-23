'use client';

import { useId, useRef, useState } from 'react';
import type { Food } from '@/lib/food-types';
import Icon from '@/components/ui/Icon';
import { isFilled } from '@/lib/nutrient-fill';
import FoodRow, { FoodRowSkeleton } from './FoodRow';
import FoodGroupRow from './FoodGroupRow';
import { useFoodSearch } from '@/hooks/useFoodSearch';
import { useTopFoods } from '@/hooks/useTopFoods';
import { GOAL_KEYS, fmtNumber, nutrientLabel, nutrientUnit, nv, NUTRIENT_GROUPS } from '@/components/planner/nutrients';
import { PANEL_SUB, PANEL_TITLE } from '@/components/planner/ui';
import { Spinner } from '@/components/ui/spinner';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { cardVariants } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from '@/components/ui/native-select';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';

const QUICK_SEARCHES = ['oats', 'egg', 'salmon', 'spinach', 'yogurt', 'lentils', 'banana', 'almonds', 'chicken', 'rice', 'tofu', 'broccoli'];

/** Long result lists scroll inside the card, so the basket beside them stays in view. */
const RESULT_SCROLL = '-mx-2 max-h-[min(62vh,640px)] overflow-y-auto overscroll-contain px-2';

interface FoodFinderProps {
    isAdded: (id: number) => boolean;
    onToggle: (food: Food) => void;
    searchInputRef?: React.RefObject<HTMLInputElement | null>;
}

export default function FoodFinder({ isAdded, onToggle, searchInputRef }: FoodFinderProps) {
    const [tab, setTab] = useState<'search' | 'best'>('search');
    const tabsId = useId();

    return (
        <section className={cn(cardVariants(), 'min-w-0 gap-0 p-5 sm:p-6')} aria-labelledby={`${tabsId}-title`}>
            <Tabs value={tab} onValueChange={v => setTab(v === 'best' ? 'best' : 'search')} className="gap-5">
                <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
                    <div className="min-w-[200px] flex-1">
                        <h2 className={PANEL_TITLE} id={`${tabsId}-title`}>Find foods you like</h2>
                        <p className={PANEL_SUB}>Add a handful of foods you&apos;d happily eat. More variety makes goals easier to hit.</p>
                    </div>
                    <TabsList aria-label="How to find foods">
                        <TabsTrigger value="search">Search</TabsTrigger>
                        <TabsTrigger value="best">Best sources of…</TabsTrigger>
                    </TabsList>
                </div>

                {/* Kept mounted while hidden, so a search survives a look at the other tab. */}
                <TabsContent value="search" forceMount className="min-w-0 data-[state=inactive]:hidden">
                    <SearchPanel isAdded={isAdded} onToggle={onToggle} inputRef={searchInputRef} />
                </TabsContent>
                <TabsContent value="best" className="min-w-0">
                    <BestSourcesPanel isAdded={isAdded} onToggle={onToggle} />
                </TabsContent>
            </Tabs>
        </section>
    );
}

function SearchPanel({ isAdded, onToggle, inputRef }: { isAdded: (id: number) => boolean; onToggle: (f: Food) => void; inputRef?: React.RefObject<HTMLInputElement | null> }) {
    const s = useFoodSearch();
    const localRef = useRef<HTMLInputElement>(null);
    const ref = inputRef ?? localRef;
    const inputId = useId();
    const statusId = useId();

    return (
        <div className="flex flex-col gap-3">
            <form role="search" onSubmit={e => e.preventDefault()} className="relative">
                <label htmlFor={inputId} className="sr-only">Search foods</label>
                <span className="pointer-events-none absolute top-1/2 left-4 flex -translate-y-1/2 text-subtle-foreground"><Icon name="search" /></span>
                <Input
                    ref={ref}
                    id={inputId}
                    className="h-[52px] rounded-full pr-12 pl-11 [&::-webkit-search-decoration]:appearance-none"
                    type="search"
                    autoComplete="off"
                    placeholder="Search foods, e.g. oats, salmon, black beans"
                    value={s.query}
                    onChange={e => s.setQuery(e.target.value)}
                    aria-describedby={statusId}
                />
                {s.query && (
                    <Button type="button" variant="ghost" size="icon-sm" className="absolute top-2 right-2 text-muted-foreground" aria-label="Clear search"
                        onClick={() => { s.setQuery(''); ref.current?.focus(); }}>
                        <Icon name="x" size={16} />
                    </Button>
                )}
            </form>

            <p id={statusId} className="text-[13px] text-subtle-foreground" aria-live="polite">
                {!s.active ? 'Type at least 2 letters. Results update as you type.'
                    : s.loading ? 'Searching…'
                        : s.error ? ''
                            : s.total > 0 ? `${s.total.toLocaleString()} ${s.total === 1 ? 'food matches' : 'foods match'}${s.entries > s.total ? ` (${s.entries.toLocaleString()} USDA entries)` : ''}${s.total > s.groups.length ? `, showing ${s.groups.length}` : ''}`
                                : ''}
            </p>

            {!s.active && (
                <div>
                    <p className="mb-2.5 text-sm text-muted-foreground">Popular starting points:</p>
                    <div className="flex flex-wrap gap-2">
                        {QUICK_SEARCHES.map(q => (
                            <Chip key={q} size="sm" onClick={() => { s.setQuery(q); ref.current?.focus(); }}>{q}</Chip>
                        ))}
                    </div>
                </div>
            )}

            {s.active && s.loading && <FoodRowSkeleton count={4} />}

            {s.active && s.error && (
                <Alert variant="destructive" role="alert">
                    <Icon name="alert" />
                    <div className="col-start-2 flex flex-col items-start gap-2">
                        <span><AlertTitle className="inline">Search isn&apos;t working right now.</AlertTitle> {s.error}</span>
                        <Button type="button" variant="outline" onClick={s.retry}><Icon name="refresh" size={14} /> Try again</Button>
                    </div>
                </Alert>
            )}

            {s.active && !s.loading && !s.error && s.groups.length === 0 && (
                <EmptyState headingLevel={3} icon={<Icon name="search" />}
                    title={<>No foods match &ldquo;{s.query.trim()}&rdquo;</>}
                    description={<>Try a simpler word (&ldquo;bean&rdquo; instead of &ldquo;black beans canned&rdquo;) or check the spelling.</>} />
            )}

            {s.groups.length > 0 && (
                <div className={RESULT_SCROLL}>
                    <ul className="flex flex-col" aria-label="Search results">
                        {s.groups.map(g => <FoodGroupRow key={g.key} group={g} query={s.resultsQuery} isAdded={isAdded} onToggle={onToggle} />)}
                    </ul>
                    {s.hasMore && (
                        <div className="flex justify-center pt-3 pb-1">
                            <Button type="button" variant="outline" onClick={s.loadMore} disabled={s.loadingMore}>
                                {s.loadingMore ? <><Spinner /> Loading…</> : `Show more (${(s.total - s.groups.length).toLocaleString()} left)`}
                            </Button>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

function BestSourcesPanel({ isAdded, onToggle }: { isAdded: (id: number) => boolean; onToggle: (f: Food) => void }) {
    const [nutrient, setNutrient] = useState('protein_g');
    const [everyday, setEveryday] = useState(true);
    const top = useTopFoods(nutrient, 40, { everyday });
    const selectId = useId();
    const everydayId = useId();
    const unit = nutrientUnit(nutrient);
    const foods = top.foods;

    return (
        <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
                <div className="flex max-w-80 flex-[1_1_220px] flex-col gap-1.5">
                    <Label htmlFor={selectId}>Show foods richest in</Label>
                    <NativeSelect id={selectId} wrapperClassName="w-full" value={nutrient} onChange={e => setNutrient(e.target.value)}>
                        {NUTRIENT_GROUPS.map(g => (
                            <NativeSelectOptGroup key={g.id} label={g.title}>
                                {g.keys.filter(k => GOAL_KEYS.includes(k)).map(k => <NativeSelectOption key={k} value={k}>{nutrientLabel(k)}</NativeSelectOption>)}
                            </NativeSelectOptGroup>
                        ))}
                    </NativeSelect>
                </div>
                <div className="flex min-h-11 items-center gap-3">
                    <Switch id={everydayId} checked={everyday} onCheckedChange={setEveryday} />
                    <Label htmlFor={everydayId} className="text-[15px] font-semibold text-foreground">Everyday foods only</Label>
                </div>
            </div>
            <p className="text-[13px] text-subtle-foreground">
                {everyday
                    ? 'Ranked by a typical serving, with familiar, well-measured foods first. Supplements, powders, organ meats and other specialty items are left out.'
                    : 'Every food, ranked by a typical serving, including supplements, powders, organ meats and other specialty items.'}
            </p>

            {top.loading && <FoodRowSkeleton count={5} />}
            {top.error && (
                <Alert variant="destructive" role="alert">
                    <Icon name="alert" />
                    <div className="col-start-2 flex flex-wrap items-center gap-3"><span>Couldn&apos;t load this list.</span>
                        <Button type="button" variant="outline" onClick={top.retry}><Icon name="refresh" size={14} /> Try again</Button></div>
                </Alert>
            )}
            {!top.loading && !top.error && (
                foods.length === 0
                    ? <EmptyState headingLevel={3} title="No foods found" description={<>No foods have data for {nutrientLabel(nutrient)} yet.</>} />
                    : (
                        <div className={RESULT_SCROLL}>
                            <ul className="flex flex-col" aria-label={`Foods richest in ${nutrientLabel(nutrient)}`}>
                                {foods.map(f => (
                                    <FoodRow key={f.id} food={f} added={isAdded(f.id)} onToggle={onToggle}
                                        highlight={f.best ? `${fmtNumber(f.best.perServing)} ${unit}` : `${fmtNumber(nv(f, nutrient))} ${unit}`}
                                        highlightSub={`${f.best ? `per ${f.best.servingLabel}` : 'per 100 g'}${isFilled(f, nutrient) ? ' · from USDA’s older entry' : ''}`} />
                                ))}
                            </ul>
                        </div>
                    )
            )}
        </div>
    );
}
