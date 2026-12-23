'use client';

import { useEffect, useRef, useState } from 'react';
import { LoaderCircleIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import Icon from '@/components/ui/Icon';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { AnalyzedIngredient, RecipeFood } from '@/lib/recipes/types';
import { fetchFood, searchFoods } from './api';

const DEBOUNCE_MS = 250;

interface Option { fdcId: number; description: string }

/** Pick a different USDA food: the matcher's suggestions, or a search through /api/search. */
export default function FoodChooser({ row, onPick, onClose }: {
    row: AnalyzedIngredient;
    onPick: (food: RecipeFood) => void;
    onClose: () => void;
}) {
    const [query, setQuery] = useState('');
    const [results, setResults] = useState<Option[] | null>(null);
    const [searching, setSearching] = useState(false);
    const [picking, setPicking] = useState<number | null>(null);
    const [error, setError] = useState<string | null>(null);
    const input = useRef<HTMLInputElement>(null);

    useEffect(() => { input.current?.focus(); }, []);

    useEffect(() => {
        const q = query.trim();
        if (q.length < 2) return;
        const controller = new AbortController();
        const timer = setTimeout(async () => {
            setSearching(true);
            setError(null);
            try {
                const foods = await searchFoods(q, controller.signal);
                setResults(foods.map(f => ({ fdcId: f.fdc_id, description: f.description })));
            } catch (e) {
                if ((e as Error).name !== 'AbortError') setError((e as Error).message);
            } finally {
                if (!controller.signal.aborted) setSearching(false);
            }
        }, DEBOUNCE_MS);
        return () => { clearTimeout(timer); controller.abort(); };
    }, [query]);

    const pick = async (fdcId: number) => {
        setPicking(fdcId);
        setError(null);
        try {
            onPick(await fetchFood(fdcId));
        } catch (e) {
            setError((e as Error).message);
            setPicking(null);
        }
    };

    const showResults = query.trim().length >= 2 && results !== null;
    const suggestions: Option[] = row.candidates.filter(c => c.fdcId !== row.food?.fdc_id);
    const options = showResults ? results : suggestions;

    return (
        <div
            className="flex flex-col gap-2.5 rounded-lg border border-border bg-surface-2 p-4"
            role="group"
            aria-label={`Choose a food for ${row.name}`}
            onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}
        >
            <div className="-mt-1 -mr-1 flex items-center justify-between gap-2">
                <Label htmlFor={`chooser-${row.id}`}>Search USDA foods</Label>
                <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close food search">
                    <Icon name="x" size={16} />
                </Button>
            </div>
            <Input
                id={`chooser-${row.id}`} ref={input} type="search" autoComplete="off"
                placeholder={row.name} value={query} onChange={e => setQuery(e.target.value)}
            />
            {error && <p className="text-[13px] text-danger" role="alert">{error}</p>}
            <p className="min-h-5 text-[13px] text-subtle-foreground" role="status">
                {searching ? 'Searching…' : showResults ? `${options.length} ${options.length === 1 ? 'food' : 'foods'} found` : options.length ? 'Suggestions' : ''}
            </p>
            {options.length > 0 && (
                <ul className="flex max-h-[280px] flex-col gap-1.5 overflow-y-auto">
                    {options.map(o => (
                        <li key={o.fdcId}>
                            <button
                                type="button"
                                className="flex min-h-11 w-full items-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-left text-[15px] text-foreground transition-colors outline-none hover:enabled:border-primary focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-55"
                                disabled={picking !== null}
                                onClick={() => void pick(o.fdcId)}
                            >
                                {picking === o.fdcId && <LoaderCircleIcon className="size-4 flex-none animate-spin text-primary" aria-hidden="true" />}
                                {o.description}
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
