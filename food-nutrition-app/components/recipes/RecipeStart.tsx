'use client';

import { useId } from 'react';
import IntentLink from '@/components/ui/IntentLink';
import PhotoPlusGate from '@/components/billing/PhotoPlusGate';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { cardVariants } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import Icon from '@/components/ui/Icon';
import { Textarea } from '@/components/ui/textarea';
import type { AnalyzedRecipe } from '@/lib/recipes/types';
import { fmt } from '@/lib/food-page';
import { cn } from '@/lib/utils';

const MAX_TEXT = 20_000;

const EXAMPLE = `Banana oat pancakes
Serves 2

Ingredients
2 ripe bananas, mashed
2 large eggs
1/2 cup rolled oats
1/2 cup milk
1 tsp ground cinnamon
1 tbsp butter

Instructions
Mash the bananas, stir in everything else, and fry small pancakes in the butter.`;

const ingredientCount = (n: number) => `${n} ${n === 1 ? 'ingredient' : 'ingredients'}`;

/** A card title: Fraunces, 22px. */
const CARD_TITLE = 'font-heading text-[22px] leading-tight font-semibold text-foreground';
/** A <label> around a hidden file input, drawn as a button; the ring shows when the input has keyboard focus. */
const FILE_BUTTON = 'cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-background';

interface Props {
    error: string | null;
    /** The API's error code, so a Plus-only refusal can link to /pricing. */
    errorCode?: string | null;
    /** What's in the paste box. Kept by the page, so a failed or cancelled read doesn't lose it. */
    text: string;
    onTextChange: (text: string) => void;
    recents: AnalyzedRecipe[];
    onText: (text: string) => void;
    onPhoto: (file: File) => void;
    onBlank: () => void;
    onOpenRecent: (recipe: AnalyzedRecipe) => void;
    onRemoveRecent: (id: string) => void;
}

/** Three ways in: paste text, add a photo, or start blank. */
export default function RecipeStart({ error, errorCode = null, text, onTextChange: setText, recents, onText, onPhoto, onBlank, onOpenRecent, onRemoveRecent }: Props) {
    const textId = useId();
    const canSubmit = text.trim().length > 0;

    const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = ''; // Allows choosing the same file again after an error.
        if (file) onPhoto(file);
    };

    return (
        <>
            <header className="flex flex-col items-center gap-[18px] text-center">
                <h1 className="text-5xl leading-[1.05] tracking-[-0.02em] md:text-[4rem]">What&apos;s in your recipe?</h1>
                <p className="max-w-[35rem] text-lg text-muted-foreground">
                    Paste a recipe or add a photo, and get calories, vitamins and minerals per serving from USDA data.
                    You check the ingredients; the totals follow.
                </p>
            </header>

            {error && (
                <Alert variant="destructive" role="alert">
                    <Icon name="alert" size={18} />
                    <AlertDescription className="block text-foreground">
                        {error}
                        {errorCode === 'plus_required' && <> <IntentLink href="/pricing">See what Plus adds</IntentLink></>}
                    </AlertDescription>
                </Alert>
            )}

            <div className="flex flex-col gap-5">
                <form
                    className={cn(cardVariants(), 'gap-4 px-5 sm:px-6')}
                    onSubmit={e => { e.preventDefault(); if (canSubmit) onText(text); }}
                >
                    <div className="flex items-center justify-between gap-2">
                        <label className={CARD_TITLE} htmlFor={textId}>Paste a recipe</label>
                        <Chip variant="soft" onClick={() => setText(EXAMPLE)}>Try an example</Chip>
                    </div>
                    <Textarea
                        id={textId}
                        className="min-h-60 resize-y leading-[1.45] field-sizing-fixed"
                        rows={10}
                        maxLength={MAX_TEXT}
                        value={text}
                        onChange={e => setText(e.target.value)}
                        placeholder={'2 cups flour\n1 tsp baking powder\n2 large eggs\n1 cup milk'}
                    />
                    <Button type="submit" size="lg" className="w-full sm:w-auto sm:self-start" disabled={!canSubmit}>
                        Work out the nutrition <Icon name="arrowRight" size={16} />
                    </Button>
                </form>

                <div className="grid gap-5 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                    <section className={cn(cardVariants(), 'items-start gap-3 px-5 sm:px-6')} aria-labelledby="photo-title">
                        <div className="flex w-full items-center justify-between gap-2">
                            <h2 className={CARD_TITLE} id="photo-title">Use a photo</h2>
                            <Badge variant="solid">Plus</Badge>
                        </div>
                        <p className="text-[15px] text-muted-foreground">Works best on a recipe card or cookbook page. A photo of a finished plate gives only a rough estimate.</p>
                        <PhotoPlusGate>
                            <div className="mt-1 flex flex-wrap gap-2.5">
                                <label className={cn(buttonVariants({ variant: 'soft' }), FILE_BUTTON)}>
                                    Take a photo
                                    <input className="sr-only" type="file" accept="image/*" capture="environment" onChange={onFile} />
                                </label>
                                <label className={cn(buttonVariants({ variant: 'secondary' }), FILE_BUTTON)}>
                                    Upload a photo
                                    <input className="sr-only" type="file" accept="image/*" onChange={onFile} />
                                </label>
                            </div>
                            <p className="text-[13px] text-subtle-foreground">Your photo is checked, then read by our AI provider. We only read recipes and food, and we don&apos;t store it.</p>
                        </PhotoPlusGate>
                    </section>

                    <section className={cn(cardVariants({ variant: 'soft' }), 'items-start gap-3 px-5 sm:px-6')} aria-labelledby="blank-title">
                        <h2 className={CARD_TITLE} id="blank-title">Start blank</h2>
                        <p className="text-[15px] text-muted-foreground">Add ingredients one at a time.</p>
                        <Button variant="outline" className="mt-auto" onClick={onBlank}>
                            <Icon name="plus" size={16} /> Start blank
                        </Button>
                    </section>
                </div>
            </div>

            {recents.length > 0 && (
                <section className="flex flex-col gap-3" aria-labelledby="recents-title">
                    <div className="flex flex-col gap-1">
                        <h2 className="text-[22px] font-normal text-heading-soft" id="recents-title">Recent recipes</h2>
                        <p className="text-[13px] text-subtle-foreground">Saved in this browser. When you&apos;re signed in, they&apos;re also kept in your account.</p>
                    </div>
                    <ul className="flex flex-col gap-2.5">
                        {recents.map(r => (
                            <li key={r.id} className="flex items-center gap-2 rounded-xl border border-border bg-card py-1.5 pr-2 pl-1.5 shadow-card">
                                <button
                                    type="button"
                                    className="flex min-w-0 flex-1 flex-col gap-0.5 rounded-lg px-3.5 py-2.5 text-left transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                                    onClick={() => onOpenRecent(r)}
                                >
                                    <span className="truncate font-heading text-lg font-semibold">{r.title}</span>
                                    <span className="text-[13px] text-subtle-foreground tabular-nums">
                                        {r.perServing.calories === null || r.perServing.calories === undefined
                                            ? ingredientCount(r.ingredients.length)
                                            : `${r.incomplete.includes('calories') ? '≥ ' : ''}${fmt(r.perServing.calories, 0)} kcal per serving · ${ingredientCount(r.ingredients.length)}`}
                                    </span>
                                </button>
                                <Button variant="ghost" size="icon" aria-label={`Remove ${r.title} from recent recipes`} onClick={() => onRemoveRecent(r.id)}>
                                    <Icon name="x" size={16} />
                                </Button>
                            </li>
                        ))}
                    </ul>
                </section>
            )}
        </>
    );
}
