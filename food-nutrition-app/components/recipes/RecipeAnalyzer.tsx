'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Icon from '@/components/ui/Icon';
import IntentLink from '@/components/ui/IntentLink';
import type { AiReadNote } from '@/lib/billing/types';
import { currentUserId, fetchHistoryItem, refreshCurrentUser, useCurrentUser } from '@/lib/auth/client';
import { LOCAL_DATA_CLEARED_EVENT } from '@/lib/local-data';
import { recipeFromHistory, recipeHref } from '@/lib/recipes/history';
import { notify } from '@/hooks/useToasts';
import {
    blankEditor, clampServings, editorFromParse, editorFromRecord, loadRecents, RECENTS_KEY, removeRecent, rowsNutrition,
    saveRecent, setRowAmount, setRowFood, toRecord, type EditorState,
} from '@/lib/recipes/editor';
import { UNTITLED_RECIPE } from '@/lib/recipes/nutrition';
import type { AnalyzedIngredient, AnalyzedRecipe, RecipeFood, RecipeNutrition } from '@/lib/recipes/types';
import { fetchFood, matchLine, parseImage, parseText, RecipeApiError, type ParseResult } from './api';
import { downscaleForUpload } from './downscale';
import IngredientTable from './IngredientTable';
import RecipeStart from './RecipeStart';
import RecipeTotals from './RecipeTotals';
import styles from './recipes.module.css';

function browserStorage(): Storage | null {
    try {
        return window.localStorage;
    } catch {
        return null;
    }
}

function newId(): string {
    // randomUUID needs a secure context; plain http on a LAN doesn't have one.
    return globalThis.crypto?.randomUUID?.() ?? `r-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

const recentsListeners = new Set<() => void>();
const subscribeRecents = (cb: () => void) => {
    recentsListeners.add(cb);
    // Cleared or changed in another tab.
    const onStorage = (e: StorageEvent) => { if (e.key === RECENTS_KEY) cb(); };
    window.addEventListener('storage', onStorage);
    return () => {
        recentsListeners.delete(cb);
        window.removeEventListener('storage', onStorage);
    };
};
const recentsSnapshot = () => { try { return browserStorage()?.getItem(RECENTS_KEY) ?? null; } catch { return null; } };
const emitRecents = () => recentsListeners.forEach(l => l());

/** How long edits must settle before the record is saved and reported. */
const SAVE_DEBOUNCE_MS = 800;

type Phase = 'start' | 'reading' | 'editing';

/**
 * The editor as it was when the page was left, so Back to /recipes?id=… shows it at once,
 * scrolled where it was, instead of reopening it from storage.
 */
let leftEditor: { id: string; editor: EditorState; savedKey: string } | null = null;
const subscribeNothing = () => () => {};
// Signed out (here or in another tab): the recipe goes with the rest of this browser's data.
if (typeof window !== 'undefined') window.addEventListener(LOCAL_DATA_CLEARED_EVENT, () => { leftEditor = null; });

/** Put a recipe in the address, so Back, a reload and sign-in can all return to it. */
function showInAddress(id: string | null) {
    const url = id === null ? '/recipes' : recipeHref(id);
    if (`${window.location.pathname}${window.location.search}` !== url) window.history.pushState(null, '', url);
}

interface RecipeAnalyzerProps {
    onRecipeAnalyzed?: (recipe: AnalyzedRecipe) => void;
    /** The recipe the address names: undefined until read, null when it names none. */
    urlId?: string | null;
}

export default function RecipeAnalyzer({ onRecipeAnalyzed, urlId }: RecipeAnalyzerProps) {
    const { user } = useCurrentUser();
    // A client-side visit (Back, a link) can pick up the editor that was left; hydrating server HTML can't.
    const clientVisit = useSyncExternalStore(subscribeNothing, () => true, () => false);
    const [resumed] = useState(() => {
        if (!clientVisit || !leftEditor) return null;
        return new URLSearchParams(window.location.search).get('id') === leftEditor.id ? leftEditor : null;
    });
    const [phase, setPhase] = useState<Phase>(resumed ? 'editing' : 'start');
    // What's in the paste box. Lives here so a failed or cancelled read doesn't lose it.
    const [draft, setDraft] = useState('');
    const [readingPhoto, setReadingPhoto] = useState(false);
    const [openingSaved, setOpeningSaved] = useState(false);
    const [editor, setEditor] = useState<EditorState | null>(resumed?.editor ?? null);
    // An error to show on the start screen, with the API's code when there is one.
    const [failure, setFailure] = useState<{ message: string; code: string | null } | null>(null);
    // Why an unsure pasted recipe wasn't read with AI (not on this page's saved state: it's about this read only).
    const [aiNote, setAiNote] = useState<AiReadNote | null>(null);
    const [photoUrl, setPhotoUrl] = useState<string | null>(null);
    const abort = useRef<AbortController | null>(null);
    const heading = useRef<HTMLHeadingElement>(null);
    const lastSaved = useRef<string>(resumed?.savedKey ?? '');
    const pendingSave = useRef<{ editor: EditorState; nutrition: RecipeNutrition } | null>(null);
    // The recipe on screen or on its way, to tell our own address changes from Back and links.
    const shownId = useRef<string | null>(resumed?.id ?? null);
    // A resumed editor keeps the scroll position and focus that Back restores.
    const skipHeadingFocus = useRef(!!resumed);
    const latestEditor = useRef(editor);
    useEffect(() => { latestEditor.current = editor; }, [editor]);
    useEffect(() => () => {
        leftEditor = shownId.current && latestEditor.current
            ? { id: shownId.current, editor: latestEditor.current, savedKey: lastSaved.current }
            : null;
    }, []);

    const rawRecents = useSyncExternalStore(subscribeRecents, recentsSnapshot, () => null);
    const recents = useMemo(() => (rawRecents ? loadRecents(browserStorage()) : []), [rawRecents]);

    const nutrition = useMemo(() => (editor ? rowsNutrition(editor.rows, editor.servings) : null), [editor]);

    // Move focus to the editor when it appears, so keyboard and screen reader users land on the result.
    useEffect(() => {
        if (phase !== 'editing') return;
        if (skipHeadingFocus.current) skipHeadingFocus.current = false;
        else heading.current?.focus();
    }, [phase]);

    useEffect(() => () => { if (photoUrl) URL.revokeObjectURL(photoUrl); }, [photoUrl]);

    // Save and report once edits settle. The record has a stable id, so this is an upsert.
    const flushSave = useCallback(() => {
        const current = pendingSave.current;
        if (!current) return;
        pendingSave.current = null;
        const record = toRecord(current.editor, current.nutrition, new Date().toISOString());
        // Work that isn't this account's stays out of its history until they choose to save it.
        const claimed = !current.editor.unclaimed;
        const ownerId = claimed ? currentUserId() : null;
        if (ownerId) record.ownerId = ownerId;
        const key = JSON.stringify({ ...record, updatedAt: '' });
        if (key === lastSaved.current) return;
        lastSaved.current = key;
        saveRecent(browserStorage(), record);
        emitRecents();
        if (claimed) onRecipeAnalyzed?.(record);
    }, [onRecipeAnalyzed]);

    useEffect(() => {
        if (phase !== 'editing' || !editor || !nutrition || editor.rows.length === 0) return;
        pendingSave.current = { editor, nutrition };
        const timer = setTimeout(flushSave, SAVE_DEBOUNCE_MS);
        return () => clearTimeout(timer);
    }, [phase, editor, nutrition, flushSave]);

    // Don't lose the last edits to a quick navigation or a closed tab.
    useEffect(() => {
        window.addEventListener('pagehide', flushSave);
        return () => {
            window.removeEventListener('pagehide', flushSave);
            flushSave();
        };
    }, [flushSave]);

    const read = useCallback(async (run: (signal: AbortSignal) => Promise<ParseResult>, isPhoto: boolean) => {
        abort.current?.abort();
        const controller = new AbortController();
        abort.current = controller;
        setFailure(null);
        setAiNote(null);
        setReadingPhoto(isPhoto);
        setOpeningSaved(false);
        setPhase('reading');
        try {
            const parsed = await run(controller.signal);
            setAiNote(parsed.aiNote ?? null);
            // An AI read used one of this month's AI reads: show the new count.
            if (parsed.provider !== 'builtin' && currentUserId()) void refreshCurrentUser();
            const id = newId();
            shownId.current = id;
            setEditor(editorFromParse(parsed, id, new Date().toISOString()));
            setPhase('editing');
            setDraft('');
            showInAddress(id);
        } catch (e) {
            if ((e as Error).name === 'AbortError') return;
            setFailure({ message: (e as Error).message, code: e instanceof RecipeApiError ? e.code : null });
            setPhase('start');
        }
    }, []);

    const onText = useCallback((text: string) => {
        setPhotoUrl(null);
        void read(signal => parseText(text, signal), false);
    }, [read]);

    const onPhoto = useCallback((file: File) => {
        setPhotoUrl(URL.createObjectURL(file));
        void read(async signal => {
            try {
                return await parseImage(await downscaleForUpload(file), signal);
            } finally {
                if (currentUserId()) void refreshCurrentUser(); // the AI-read count changed (lib/billing/quota.ts)
            }
        }, true);
    }, [read]);

    const onBlank = useCallback(() => {
        setFailure(null);
        setAiNote(null);
        setPhotoUrl(null);
        const id = newId();
        shownId.current = id;
        setEditor(blankEditor(id, new Date().toISOString()));
        setPhase('editing');
        showInAddress(id);
    }, []);

    const cancelReading = useCallback(() => {
        abort.current?.abort();
        setPhotoUrl(null);
        setPhase('start');
    }, []);

    const backToStart = useCallback(() => {
        flushSave();
        lastSaved.current = '';
        shownId.current = null;
        setEditor(null);
        setPhotoUrl(null);
        setFailure(null);
        setAiNote(null);
        setPhase('start');
    }, [flushSave]);

    const startOver = useCallback(() => {
        backToStart();
        showInAddress(null);
    }, [backToStart]);

    const onOpenRecent = useCallback(async (record: AnalyzedRecipe) => {
        flushSave();
        lastSaved.current = '';
        shownId.current = record.id;
        showInAddress(record.id);
        setFailure(null);
        setAiNote(null);
        setReadingPhoto(false);
        setOpeningSaved(true);
        setPhotoUrl(null);
        setPhase('reading');
        try {
            const ids = Array.from(new Set(record.ingredients.map(i => i.fdcId).filter((id): id is number => id !== null)));
            const results = await Promise.allSettled(ids.map(id => fetchFood(id)));
            const foods = new Map<number, RecipeFood>();
            results.forEach(r => { if (r.status === 'fulfilled') foods.set(r.value.fdc_id, r.value); });
            setEditor(editorFromRecord(record, foods));
            setPhase('editing');
        } catch (e) {
            setFailure({ message: (e as Error).message, code: null });
            setPhase('start');
        }
    }, [flushSave]);

    // Open a recipe by its id: from this browser, or from the account on any other.
    const openById = useCallback(async (id: string) => {
        const local = loadRecents(browserStorage()).find(r => r.id === id);
        if (local) {
            await onOpenRecent(local);
            return;
        }
        shownId.current = id;
        setFailure(null);
        setAiNote(null);
        setOpeningSaved(true);
        setPhase('reading');
        const found = await fetchHistoryItem('recipe', id);
        if (shownId.current !== id) return;
        const record = found.status === 'ok' ? recipeFromHistory(found.item) : null;
        if (record) {
            record.ownerId = currentUserId() ?? undefined;
            await onOpenRecent(record);
            return;
        }
        // Keep the address when signing in could still find it.
        const keepAddress = found.status === 'signed-out' || found.status === 'failed';
        if (!keepAddress) {
            shownId.current = null;
            window.history.replaceState(window.history.state, '', '/recipes');
        }
        setFailure({ code: null, message:
            found.status === 'signed-out' ? 'That recipe isn’t saved in this browser. Sign in to the account that saved it to open it here.'
                : found.status === 'failed' ? 'We couldn’t open that recipe. Check your connection, then try again.'
                    : found.status === 'ok' ? 'That recipe was too long to keep in full, so it can only be opened in the browser where you made it.'
                        : 'We couldn’t find that recipe. It may have been removed.',
        });
        setPhase('start');
    }, [onOpenRecent]);

    // The address changed: Back, Forward, a link, or arriving at this page.
    const followAddress = useCallback((id: string | null) => {
        if (id === shownId.current) return;
        if (id === null) backToStart();
        else void openById(id);
    }, [backToStart, openById]);

    useEffect(() => {
        if (urlId !== undefined) followAddress(urlId); // eslint-disable-line react-hooks/set-state-in-effect -- following the address
    }, [urlId, followAddress]);

    // Back and Forward directly too: the router's copy of the address can lag behind a quick press.
    useEffect(() => {
        const onPop = () => followAddress(new URLSearchParams(window.location.search).get('id'));
        window.addEventListener('popstate', onPop);
        return () => window.removeEventListener('popstate', onPop);
    }, [followAddress]);

    // Signed out here: what was on screen went with the rest of this browser's data.
    useEffect(() => {
        const onCleared = () => {
            abort.current?.abort();
            pendingSave.current = null;
            lastSaved.current = '';
            shownId.current = null;
            setEditor(null);
            setDraft('');
            setPhotoUrl(null);
            setFailure(null);
            setAiNote(null);
            setPhase('start');
            emitRecents();
        };
        window.addEventListener(LOCAL_DATA_CLEARED_EVENT, onCleared);
        return () => window.removeEventListener(LOCAL_DATA_CLEARED_EVENT, onCleared);
    }, []);

    const onRemoveRecent = useCallback((id: string) => {
        removeRecent(browserStorage(), id);
        emitRecents();
    }, []);

    const patch = useCallback((fn: (s: EditorState) => EditorState) => setEditor(s => (s ? fn(s) : s)), []);
    const patchRow = useCallback((id: string, fn: (r: AnalyzedIngredient) => AnalyzedIngredient) => {
        patch(s => ({ ...s, rows: s.rows.map(r => (r.id === id ? fn(r) : r)) }));
    }, [patch]);

    const onAmount = useCallback((id: string, quantity: number | null, unit: string | null) => {
        patchRow(id, r => setRowAmount(r, quantity, unit));
    }, [patchRow]);
    const onFood = useCallback((id: string, food: RecipeFood) => {
        patchRow(id, r => setRowFood(r, food));
    }, [patchRow]);
    const onRemove = useCallback((row: AnalyzedIngredient, index: number) => {
        patch(s => ({ ...s, rows: s.rows.filter(r => r.id !== row.id) }));
        notify(`Removed ${row.name}.`, {
            tone: 'info',
            action: {
                label: 'Undo',
                onClick: () => patch(s => {
                    const rows = [...s.rows];
                    rows.splice(Math.min(index, rows.length), 0, row);
                    return { ...s, rows };
                }),
            },
        });
    }, [patch]);
    const onAdd = useCallback(async (line: string) => {
        const ingredient = await matchLine(line);
        patch(s => ({ ...s, rows: [...s.rows, ingredient] }));
        return ingredient;
    }, [patch]);

    if (phase === 'start' || !editor && phase !== 'reading') {
        return (
            <main className={`container ${styles.page}`}>
                <RecipeStart
                    error={failure?.message ?? null}
                    errorCode={failure?.code ?? null}
                    text={draft}
                    onTextChange={setDraft}
                    recents={recents}
                    onText={onText}
                    onPhoto={onPhoto}
                    onBlank={onBlank}
                    onOpenRecent={r => void onOpenRecent(r)}
                    onRemoveRecent={onRemoveRecent}
                />
            </main>
        );
    }

    if (phase === 'reading') {
        return (
            <main className={`container ${styles.page}`}>
                <div className={`panel ${styles.reading}`} role="status">
                    {readingPhoto && photoUrl && (
                        // A local object URL for a preview: next/image doesn't apply.
                        // eslint-disable-next-line @next/next/no-img-element
                        <img className={styles.readingPhoto} src={photoUrl} alt="Your photo" />
                    )}
                    <span className="spinner" aria-hidden="true" />
                    <p className={styles.readingText}>{openingSaved ? 'Opening your recipe…' : 'Reading your recipe…'}</p>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={cancelReading}>Cancel</button>
                </div>
            </main>
        );
    }

    return (
        <main className={`container ${styles.page}`}>
            <div className={styles.editorHead}>
                <div className={styles.titleBlock}>
                    <h1 className="section-title" ref={heading} tabIndex={-1}>Check your recipe</h1>
                    <p className="small muted">Fix anything we misread. The totals update as you go.</p>
                </div>
                <button type="button" className="btn btn-secondary btn-sm" onClick={startOver}>
                    <Icon name="arrowLeft" size={15} /> New recipe
                </button>
            </div>

            {user && editor!.unclaimed && (
                <div className={styles.noticeInfo} role="note" data-testid="recipe-unclaimed">
                    <Icon name="info" size={18} />
                    <div>
                        This recipe was made before you signed in, so it&apos;s only in this browser.{' '}
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => {
                            patch(s => ({ ...s, unclaimed: false }));
                            notify('Saved to your account.');
                        }}>Save to my account</button>
                    </div>
                </div>
            )}

            <Notices state={editor!} photoUrl={photoUrl} aiNote={aiNote} />

            <div className={styles.editorGrid}>
                <section className={`panel ${styles.editorMain}`} aria-label="Recipe details and ingredients">
                    <div className={styles.metaRow}>
                        <div className={`field ${styles.titleField}`}>
                            <label className="field-label" htmlFor="recipe-title">Recipe name</label>
                            <input
                                id="recipe-title" className="input" value={editor!.title} maxLength={120} placeholder={UNTITLED_RECIPE}
                                onChange={e => { const title = e.target.value; patch(s => ({ ...s, title })); }}
                            />
                        </div>
                        <ServingsField servings={editor!.servings} onChange={servings => patch(s => ({ ...s, servings }))} />
                    </div>
                    <IngredientTable
                        rows={editor!.rows}
                        onAmount={onAmount}
                        onFood={onFood}
                        onRemove={onRemove}
                        onAdd={onAdd}
                    />
                </section>
                <RecipeTotals state={editor!} nutrition={nutrition!} />
            </div>
        </main>
    );
}

/** Keeps what the person is typing ("1.", "") and only reports valid servings. */
function ServingsField({ servings, onChange }: { servings: number; onChange: (n: number) => void }) {
    const [draft, setDraft] = useState<string | null>(null);
    const parsed = draft === null ? servings : clampServings(Number(draft));
    return (
        <div className={`field ${styles.servingsField}`}>
            <label className="field-label" htmlFor="recipe-servings">Servings</label>
            <input
                id="recipe-servings" className="input" type="number" inputMode="decimal" min={0.5} max={200} step="any"
                value={draft ?? String(servings)}
                aria-invalid={parsed === null}
                aria-describedby={parsed === null ? 'recipe-servings-error' : undefined}
                onChange={e => {
                    setDraft(e.target.value);
                    const n = clampServings(Number(e.target.value));
                    if (n !== null) onChange(n);
                }}
                onBlur={() => setDraft(null)}
            />
            {parsed === null && <span id="recipe-servings-error" className={styles.fieldError}>Enter a number above 0.</span>}
        </div>
    );
}

function Notices({ state, photoUrl, aiNote }: { state: EditorState; photoUrl: string | null; aiNote: AiReadNote | null }) {
    const isPhoto = state.source === 'image';
    return (
        <div className={styles.notices}>
            {aiNote && !isPhoto && (
                <div className={styles.noticeWarn} role="note" data-testid="recipe-ai-note" data-code={aiNote.code}>
                    <Icon name="alert" size={18} />
                    <div>
                        {aiNote.message}
                        {aiNote.upgradeUrl === '/plus' && <>{' '}<IntentLink href="/plus">See what Plus adds</IntentLink></>}
                        {aiNote.upgradeUrl === '/account' && <>{' '}<IntentLink href="/account">Go to your account</IntentLink></>}
                    </div>
                </div>
            )}
            {isPhoto && state.platedMeal && (
                <div className={styles.noticeWarn} role="note">
                    <Icon name="alert" size={18} />
                    <div>
                        <strong>This is a rough estimate from a photo.</strong>{' '}
                        A photo can show what&apos;s on the plate, but not how much, and it can&apos;t show oil or butter used in cooking.
                        In published tests, AI calorie estimates from meal photos were typically off by about 20–40%, and vitamins and minerals can be further off.
                        Check each amount below, and weigh the food if accuracy matters to you.
                    </div>
                </div>
            )}
            {isPhoto && !state.platedMeal && (
                <div className={styles.noticeInfo} role="note">
                    <Icon name="info" size={18} />
                    <div>Read from your photo. Compare the amounts with your recipe, especially if it&apos;s handwritten.</div>
                </div>
            )}
            {state.provider === 'mock' && (
                <div className={styles.noticeInfo} role="note">
                    <Icon name="info" size={18} />
                    <div>
                        <strong>Demo mode.</strong> No AI is connected, so pasted text uses our built-in reader
                        {isPhoto ? ', and this photo result is a built-in sample, not a reading of your photo.' : '.'}
                    </div>
                </div>
            )}
            {state.warnings.filter(w => !(state.provider === 'mock' && /^Demo mode/.test(w))).map(w => (
                <div key={w} className={styles.noticeInfo} role="note">
                    <Icon name="info" size={18} /><div>{w}</div>
                </div>
            ))}
            {photoUrl && (
                <details className={styles.photoDetails}>
                    <summary>Show my photo</summary>
                    {/* A local object URL that never leaves this page: next/image doesn't apply. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img className={styles.photo} src={photoUrl} alt="The photo you added" />
                </details>
            )}
        </div>
    );
}
