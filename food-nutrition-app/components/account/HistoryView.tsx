'use client';

import IntentLink from '@/components/ui/IntentLink';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import Icon from '@/components/ui/Icon';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { apiFetch, clearCurrentUser } from '@/lib/auth/client';
import { signInPath } from '@/lib/auth/next-path';
import { historySummary, isSafeHref } from '@/lib/auth/history-summary';
import type { HistoryItem } from '@/lib/user-store/history';
import { cn } from '@/lib/utils';
import { ACCOUNT_CARD, AccountNote } from './parts';

const TABS = [
    { kind: 'food', label: 'Foods', empty: 'Foods you look at will show up here.', browse: '/', browseLabel: 'Look up a food' },
    { kind: 'recipe', label: 'Recipes', empty: 'Recipes you analyze will show up here, with their nutrition.', browse: '/recipes', browseLabel: 'Analyze a recipe' },
    { kind: 'plan', label: 'Plans', empty: 'Plans you make while signed in will show up here, and you can reopen them on any device.', browse: '/plan', browseLabel: 'Make a plan' },
] as const;

type Kind = (typeof TABS)[number]['kind'];

interface TabData {
    items: HistoryItem[];
    nextCursor: string | null;
    /** Free accounts: older plans and recipes kept back (lib/billing/history-limits.ts). */
    limited?: { limit: number; hidden: number };
    status: 'loading' | 'ready' | 'error';
    loadingMore: boolean;
}

const INITIAL: TabData = { items: [], nextCursor: null, status: 'loading', loadingMore: false };
const PAGE_SIZE = 20;

const shortDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

/** Foods, Recipes and Plans tabs over /api/history. Each tab loads the first time it is opened. */
export default function HistoryView() {
    const [active, setActive] = useState<Kind>('food');
    const [tabs, setTabs] = useState<Partial<Record<Kind, TabData>>>({});
    const [message, setMessage] = useState('');
    const [confirmingClear, setConfirmingClear] = useState(false);

    const fetchPage = useCallback(async (kind: Kind, cursor?: string) => {
        const params = new URLSearchParams({ kind, limit: String(PAGE_SIZE) });
        if (cursor) params.set('cursor', cursor);
        const res = await apiFetch(`/api/history?${params}`);
        if (res.status === 401) {
            // Signed out in another tab or expired: this page isn't theirs to see any more.
            clearCurrentUser();
            window.location.replace(signInPath(window.location.pathname));
        }
        if (!res.ok) throw new Error(String(res.status));
        return (await res.json()) as { items: HistoryItem[]; nextCursor: string | null; limited?: { limit: number; hidden: number } };
    }, []);

    const load = useCallback(async (kind: Kind) => {
        setTabs(t => ({ ...t, [kind]: INITIAL }));
        try {
            const page = await fetchPage(kind);
            setTabs(t => ({ ...t, [kind]: { ...page, status: 'ready', loadingMore: false } }));
        } catch {
            setTabs(t => ({ ...t, [kind]: { ...INITIAL, status: 'error' } }));
        }
    }, [fetchPage]);

    const loaded = Boolean(tabs[active]);
    useEffect(() => {
        if (!loaded) void load(active); // eslint-disable-line react-hooks/set-state-in-effect -- first fetch of a tab
    }, [active, loaded, load]);

    const data = tabs[active] ?? INITIAL;
    const tab = TABS.find(t => t.kind === active)!;

    const loadMore = async () => {
        if (!data.nextCursor) return;
        setTabs(t => ({ ...t, [active]: { ...data, loadingMore: true } }));
        try {
            const page = await fetchPage(active, data.nextCursor);
            setTabs(t => ({ ...t, [active]: { items: [...data.items, ...page.items], nextCursor: page.nextCursor, status: 'ready', loadingMore: false } }));
        } catch {
            setTabs(t => ({ ...t, [active]: { ...data, loadingMore: false } }));
            setMessage('Couldn\'t load more. Please try again.');
        }
    };

    const remove = async (item: HistoryItem) => {
        const params = new URLSearchParams({ kind: item.kind, itemId: item.itemId });
        try {
            const res = await apiFetch(`/api/history?${params}`, { method: 'DELETE' });
            if (!res.ok && res.status !== 404) throw new Error(String(res.status));
            setTabs(t => ({ ...t, [active]: { ...data, items: data.items.filter(i => i.itemId !== item.itemId) } }));
            setMessage(`Removed ${item.title}.`);
        } catch {
            setMessage(`Couldn't remove ${item.title}. Please try again.`);
        }
    };

    const clear = async () => {
        setConfirmingClear(false);
        try {
            const res = await apiFetch(`/api/history?all=1&kind=${active}`, { method: 'DELETE' });
            if (!res.ok) throw new Error(String(res.status));
            setTabs(t => ({ ...t, [active]: { ...INITIAL, status: 'ready' } }));
            setMessage(`${tab.label} history cleared.`);
        } catch {
            setMessage('Couldn\'t clear your history. Please try again.');
        }
    };

    const selectTab = (kind: Kind) => {
        setActive(kind);
        setConfirmingClear(false);
        setMessage('');
    };

    const panel = (
        <>
            {data.status === 'loading' && (
                <div aria-busy="true" aria-label="Loading history" className="flex flex-col">
                    {[0, 1, 2].map(i => (
                        <div className="flex flex-col gap-2 border-b border-border py-4 last:border-b-0" key={i}>
                            <Skeleton className="h-3.5 w-[55%]" />
                            <Skeleton className="h-3 w-[30%]" />
                        </div>
                    ))}
                </div>
            )}

            {data.status === 'error' && (
                <div className="flex flex-col items-center gap-3 px-4 py-8 text-center">
                    <p className="text-muted-foreground">Couldn&apos;t load your history.</p>
                    <Button type="button" variant="outline" onClick={() => load(active)}>Try again</Button>
                </div>
            )}

            {data.status === 'ready' && data.items.length === 0 && (
                <div className="flex flex-col items-center gap-3 rounded-lg bg-surface-2 px-4 py-8 text-center">
                    <p className="max-w-[28rem] text-[15px] text-muted-foreground">{tab.empty}</p>
                    <Button asChild variant="outline"><IntentLink href={tab.browse}>{tab.browseLabel}</IntentLink></Button>
                </div>
            )}

            {data.status === 'ready' && data.items.length > 0 && (
                <div className="flex flex-col gap-4">
                    <ul className="flex flex-col">
                        {data.items.map(item => <HistoryRow key={item.itemId} item={item} onRemove={() => remove(item)} />)}
                    </ul>
                    {data.limited && data.limited.hidden > 0 && (
                        <AccountNote data-testid="history-limited">
                            Showing your newest {data.limited.limit} {tab.label.toLowerCase()}. {data.limited.hidden} older {data.limited.hidden === 1 ? 'one is' : 'ones are'} kept
                            in your account and come back with <IntentLink href="/pricing">Plus</IntentLink>. Your data export includes them all.
                        </AccountNote>
                    )}
                    {data.nextCursor && (
                        <div className="flex justify-center">
                            <Button type="button" variant="outline" onClick={loadMore} disabled={data.loadingMore}>
                                {data.loadingMore ? 'Loading…' : 'Show more'}
                            </Button>
                        </div>
                    )}
                    <div className="flex justify-center">
                        {confirmingClear
                            ? (
                                <span className="flex flex-wrap items-center justify-center gap-2">
                                    <span className="text-sm text-muted-foreground">Clear all {tab.label.toLowerCase()}?</span>
                                    <Button type="button" variant="ghost" size="sm" className="text-danger hover:bg-danger-soft hover:text-danger" onClick={clear}>Yes, clear</Button>
                                    <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmingClear(false)}>Cancel</Button>
                                </span>
                            )
                            : <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmingClear(true)}>Clear {tab.label.toLowerCase()}</Button>}
                    </div>
                </div>
            )}
        </>
    );

    return (
        <section className={ACCOUNT_CARD} aria-labelledby="history-title">
            <Tabs value={active} onValueChange={v => selectTab(v as Kind)} className="gap-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 id="history-title" className="text-[1.375rem]">History</h2>
                    <TabsList aria-label="History type" className="w-full sm:w-auto">
                        {TABS.map(t => <TabsTrigger key={t.kind} value={t.kind}>{t.label}</TabsTrigger>)}
                    </TabsList>
                </div>
                {TABS.map(t => <TabsContent key={t.kind} value={t.kind}>{t.kind === active && panel}</TabsContent>)}
            </Tabs>
            <p className="sr-only" role="status">{message}</p>
        </section>
    );
}

function HistoryRow({ item, onRemove }: { item: HistoryItem; onRemove: () => void }) {
    const facts = historySummary(item.data);
    const title = 'font-bold text-foreground [overflow-wrap:anywhere]';
    return (
        <li className="flex items-start gap-3 border-b border-border py-3.5 last:border-b-0">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                {isSafeHref(item.href)
                    ? <IntentLink href={item.href} className={cn(title, 'relative no-underline after:absolute after:inset-x-0 after:-inset-y-2.5 hover:text-primary hover:underline')}>{item.title}</IntentLink>
                    : <span className={title}>{item.title}</span>}
                <p className="text-[13px] text-subtle-foreground">{shortDate(item.updatedAt)}</p>
                {facts.length > 0 && (
                    <ul className="mt-1.5 flex flex-wrap gap-1.5">
                        {facts.map(f => (
                            <li key={f.label}>
                                <Badge variant="secondary" className="font-normal tabular-nums"><span className="text-subtle-foreground">{f.label}</span> {f.value}</Badge>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
            <Button type="button" variant="ghost" size="icon" className="-my-1.5 text-muted-foreground" aria-label={`Remove ${item.title} from history`} title="Remove" onClick={onRemove}>
                <Icon name="x" size={16} />
            </Button>
        </li>
    );
}
