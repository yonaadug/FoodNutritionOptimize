'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import type { FoodGroupResult } from '@/lib/food-groups';
import { RecentCache } from '@/lib/navigation-ux';
import Icon from '@/components/ui/Icon';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { appendGroups, fetchGroupedSearch } from '@/hooks/useFoodSearch';
import FoodGroupRow from './FoodGroupRow';
import { ResultCardSkeleton } from './FoodResultRow';
import { recentSearches, useRecentSearches } from './useRecentSearches';

const PAGE_SIZE = 20;
const DEBOUNCE_MS = 200;
const MIN_CHARS = 2;

interface SearchData {
    key: string;
    /** One row per food (lib/food-groups.ts). */
    groups: FoodGroupResult[];
    page: number;
    totalPages: number;
    /** Foods (groups) matching. */
    total: number;
    /** USDA entries matching. */
    entries: number;
    error?: string;
}

const EMPTY: SearchData = { key: '', groups: [], page: 0, totalPages: 0, total: 0, entries: 0 };

const keyFor = (trimmed: string, nonce: number) => `${trimmed.toLowerCase()}#${nonce}`;

/** Results already shown in this visit, by lower-cased query. */
const seenResults = new RecentCache<SearchData>(20);

export interface InitialSearch {
    query: string;
    groups: FoodGroupResult[];
    total: number;
    entries: number;
    totalPages: number;
}

interface FoodSearchProps {
    /** Results already rendered on the server for /?q=... */
    initial: InitialSearch | null;
    foodCount: number;
    /** The hero above the search box: eyebrow, the page's <h1 id={headingId}>, lede. */
    hero: React.ReactNode;
    /** The id of the <h1> in `hero`, which names the hero section. */
    headingId: string;
    /** Browse sections, shown until the visitor starts searching. */
    children: React.ReactNode;
}

/**
 * The home page search: results update as you type, and the address follows
 * (/?q=salmon), so Back from a food returns to the same results and a search can
 * be shared. Results are real links: Tab works, and the arrow keys move between
 * the box and the results. Without JavaScript the form still submits to /?q=.
 */
export default function FoodSearch({ initial, foodCount, hero, headingId, children }: FoodSearchProps) {
    // Back to /?q=salmon renders the page the router cached for this entry, which can be the
    // bare home page (the query was added to the address as you typed), so the address wins.
    const addressQuery = (useSearchParams().get('q') ?? '').trim().slice(0, 200);
    const initialQuery = initial?.query ?? addressQuery;
    const [query, setQuery] = useState(initialQuery);
    const [nonce, setNonce] = useState(0);
    const [data, setData] = useState<SearchData>(() => {
        if (initial) return { key: keyFor(initial.query.trim(), 0), groups: initial.groups, page: 1, totalPages: initial.totalPages, total: initial.total, entries: initial.entries };
        // Results seen earlier in this visit come back at once, so Back lands where it left off.
        const seen = initialQuery.trim().length >= MIN_CHARS ? seenResults.get(initialQuery.trim().toLowerCase()) : undefined;
        return seen ? { ...seen, key: keyFor(initialQuery.trim(), 0) } : EMPTY;
    });
    // Remember what's on screen (including "Show more" pages) for Back.
    useEffect(() => {
        if (data.key && !data.error && data.groups.length) seenResults.set(data.key.replace(/#\d+$/, ''), data);
    }, [data]);
    const [loadingMore, setLoadingMore] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);
    const listRef = useRef<HTMLUListElement>(null);
    const recents = useRecentSearches();
    const inputId = useId();
    const statusId = useId();

    const trimmed = query.trim();
    const active = trimmed.length >= MIN_CHARS;
    const key = keyFor(trimmed, nonce);
    const current = active && data.key === key ? data : null;
    const loading = active && !current;

    // Fetch as the visitor types; stale requests are aborted.
    useEffect(() => {
        if (!active || data.key === key) return;
        const ctrl = new AbortController();
        const timer = setTimeout(async () => {
            try {
                const r = await fetchGroupedSearch(trimmed, 1, PAGE_SIZE, ctrl.signal);
                setData({ key, groups: r.groups, page: 1, totalPages: r.totalPages, total: r.total, entries: r.entries });
            } catch (e) {
                if (ctrl.signal.aborted) return;
                setData({ ...EMPTY, key, error: e instanceof Error ? e.message : 'Search failed' });
            }
        }, DEBOUNCE_MS);
        return () => { clearTimeout(timer); ctrl.abort(); };
    }, [active, data.key, key, trimmed]);

    // Keep the address in step, without adding a history entry per keystroke.
    useEffect(() => {
        const timer = setTimeout(() => {
            const url = trimmed.length >= MIN_CHARS ? `/?q=${encodeURIComponent(trimmed)}` : '/';
            if (window.location.pathname + window.location.search !== url) window.history.replaceState(null, '', url);
        }, DEBOUNCE_MS);
        return () => clearTimeout(timer);
    }, [trimmed]);

    // Search-first: focus the box on larger screens (not on phones, where it would open the keyboard).
    useEffect(() => {
        if (!initialQuery && window.matchMedia('(min-width: 768px)').matches) inputRef.current?.focus({ preventScroll: true });
    }, [initialQuery]);

    // "/" jumps to the search box from anywhere on the page.
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
            const t = e.target as HTMLElement | null;
            if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return;
            e.preventDefault();
            inputRef.current?.focus();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);

    const loadMore = async () => {
        if (!current || current.page >= current.totalPages || loadingMore) return;
        setLoadingMore(true);
        try {
            const r = await fetchGroupedSearch(trimmed, current.page + 1, PAGE_SIZE);
            setData(d => d.key === key ? { ...d, groups: appendGroups(d.groups, r.groups), page: d.page + 1 } : d);
        } catch {
            /* keep what we have; the button stays available to retry */
        } finally {
            setLoadingMore(false);
        }
    };

    const remember = () => { if (active) recentSearches.add(trimmed); };

    const focusResult = (index: number) => {
        const links = listRef.current?.querySelectorAll<HTMLAnchorElement>('a[data-result-link]');
        if (!links || links.length === 0) return;
        links[Math.max(0, Math.min(index, links.length - 1))].focus();
    };

    const onInputKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'ArrowDown' && current?.groups.length) {
            e.preventDefault();
            focusResult(0);
        } else if (e.key === 'Escape' && query) {
            e.preventDefault();
            setQuery('');
        }
    };

    const onListKey = (e: React.KeyboardEvent<HTMLUListElement>) => {
        // A type picker handles its own keys.
        if ((e.target as HTMLElement).closest('[data-type-picker]')) return;
        const links = Array.from(listRef.current?.querySelectorAll<HTMLAnchorElement>('a[data-result-link]') ?? []);
        const at = links.indexOf(document.activeElement as HTMLAnchorElement);
        if (at < 0) return;
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            focusResult(at + 1);
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (at === 0) inputRef.current?.focus(); else focusResult(at - 1);
        } else if (e.key === 'Escape') {
            e.preventDefault();
            inputRef.current?.focus();
        }
    };

    const status = !active ? ''
        : loading ? 'Searching…'
            : current?.error ? ''
                : current?.total ? `${current.total.toLocaleString('en-US')} ${current.total === 1 ? 'food matches' : 'foods match'} “${trimmed}”${current.entries > current.total ? ` (${current.entries.toLocaleString('en-US')} USDA entries)` : ''}`
                    : '';


    const clear = () => { setQuery(''); inputRef.current?.focus(); };

    return (
        <>
            <section className="flex flex-col items-center gap-[18px] text-center" aria-labelledby={headingId}>
                {hero}
                <form role="search" action="/" method="get" className="mt-3.5 flex w-full flex-wrap gap-2.5"
                    onSubmit={e => { e.preventDefault(); remember(); }}>
                    <label htmlFor={inputId} className="sr-only">Search foods</label>
                    <div className="relative min-w-0 flex-[1_1_280px]">
                        <Input
                            ref={inputRef}
                            id={inputId}
                            name="q"
                            className="h-14 rounded-full px-5 pr-14 text-lg shadow-card"
                            type="search"
                            inputMode="search"
                            enterKeyHint="search"
                            autoComplete="off"
                            autoCorrect="off"
                            spellCheck={false}
                            maxLength={200}
                            placeholder={foodCount ? `Search ${foodCount.toLocaleString('en-US')} foods…` : 'Search foods…'}
                            value={query}
                            onChange={e => setQuery(e.target.value)}
                            onKeyDown={onInputKey}
                            aria-describedby={statusId}
                        />
                        {query && (
                            <Button type="button" variant="ghost" size="icon" className="absolute top-1/2 right-1.5 -translate-y-1/2 text-muted-foreground"
                                aria-label="Clear search" onClick={clear}>
                                <Icon name="x" size={18} />
                            </Button>
                        )}
                    </div>
                    <Button type="submit" size="lg" className="max-sm:flex-1">
                        <Icon name="search" size={18} /> Search
                    </Button>
                </form>

                {!active && recents.length > 0 && (
                    <section className="flex flex-wrap items-center justify-center gap-x-2 gap-y-2" aria-label="Recent searches">
                        <span className="text-sm text-muted-foreground">Recent:</span>
                        {recents.map(r => (
                            <span key={r} className="inline-flex items-center">
                                <Chip variant="neutral" className="rounded-r-none pr-2.5" onClick={() => { setQuery(r); inputRef.current?.focus(); }}>
                                    <Icon name="clock" size={14} /> {r}
                                </Chip>
                                <button type="button"
                                    className="relative inline-flex h-10 w-9 items-center justify-center rounded-r-full border-l border-background bg-chip text-subtle-foreground transition-colors outline-none after:absolute after:inset-x-0 after:-inset-y-1 hover:text-danger focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                                    aria-label={`Remove ${r} from recent searches`} onClick={() => recentSearches.remove(r)}>
                                    <Icon name="x" size={13} />
                                </button>
                            </span>
                        ))}
                        <Button type="button" variant="ghost" size="sm" className="h-10" onClick={() => recentSearches.clear()}>Clear</Button>
                    </section>
                )}
            </section>

            <div className="flex flex-col gap-3.5">
                <p className="font-heading text-[22px] leading-snug font-normal text-heading-soft" id={statusId} aria-live="polite">
                    {status}
                    {active && !!current?.groups.length && (
                        <span className="hidden font-sans text-sm text-subtle-foreground [@media(hover:hover)_and_(min-width:720px)]:inline"> · Press ↓ to move through results</span>
                    )}
                </p>

                {active ? (
                    <section className="search-results m-0 flex flex-col gap-3.5 rounded-none border-0 bg-transparent p-0 shadow-none" aria-label="Search results" aria-busy={loading}>
                        {loading && <ResultCardSkeleton count={5} />}

                        {current?.error && (
                            <Alert variant="destructive" role="alert">
                                <Icon name="alert" />
                                <AlertTitle>Search isn&apos;t working right now.</AlertTitle>
                                <AlertDescription>
                                    <p>{current.error}</p>
                                    <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => setNonce(n => n + 1)}>
                                        <Icon name="refresh" size={14} /> Try again
                                    </Button>
                                </AlertDescription>
                            </Alert>
                        )}

                        {current && !current.error && current.groups.length === 0 && (
                            <Card className="py-0">
                                <EmptyState
                                    icon={<Icon name="search" />}
                                    title={<>No foods match &ldquo;{trimmed}&rdquo;</>}
                                    description={<>Try a simpler word (&ldquo;bean&rdquo; instead of &ldquo;black beans canned&rdquo;) or check the spelling.</>}
                                    action={<Button type="button" variant="outline" onClick={clear}>Browse foods instead</Button>}
                                />
                            </Card>
                        )}

                        {!!current?.groups.length && (
                            <ul className="m-0 flex list-none flex-col gap-3.5 p-0" ref={listRef} onKeyDown={onListKey}>
                                {current.groups.map(g => <FoodGroupRow key={g.key} group={g} query={trimmed} onOpen={remember} />)}
                            </ul>
                        )}

                        {!!current && current.page < current.totalPages && (
                            <div className="flex justify-center pt-2">
                                <Button type="button" variant="outline" onClick={loadMore} disabled={loadingMore}>
                                    {loadingMore ? <><Spinner /> Loading…</> : `Show more (${(current.total - current.groups.length).toLocaleString('en-US')} left)`}
                                </Button>
                            </div>
                        )}
                    </section>
                ) : children}
            </div>
        </>
    );
}
