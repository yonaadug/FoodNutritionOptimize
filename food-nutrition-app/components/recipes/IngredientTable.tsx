'use client';

import { useRef, useState } from 'react';
import { LoaderCircleIcon } from 'lucide-react';
import IntentLink from '@/components/ui/IntentLink';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import Icon from '@/components/ui/Icon';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import NumberInput from '@/components/ui/NumberInput';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { shortFoodName } from '@/components/planner/nutrients';
import { foodPath } from '@/lib/food-page';
import { rowFlags } from '@/lib/recipes/editor';
import { UNIT_CHOICES, UNITS, unitLabel } from '@/lib/recipes/units';
import type { AnalyzedIngredient, RecipeFood } from '@/lib/recipes/types';
import { cn } from '@/lib/utils';
import FoodChooser from './FoodChooser';

interface Props {
    rows: AnalyzedIngredient[];
    onAmount: (id: string, quantity: number | null, unit: string | null) => void;
    onFood: (id: string, food: RecipeFood) => void;
    onRemove: (row: AnalyzedIngredient, index: number) => void;
    onAdd: (line: string) => Promise<AnalyzedIngredient>;
}

/*
 * Up to 680px wide each table row becomes a card: the name and the remove button on top, then
 * the amount, the food and the weight, each under its column's name (from data-label).
 */
const CELL = 'px-2 py-3.5 align-top first:pl-0 max-[680px]:block max-[680px]:p-0';
const LABELLED = 'max-[680px]:col-span-full max-[680px]:before:mb-1 max-[680px]:before:block max-[680px]:before:text-[13px] max-[680px]:before:font-bold max-[680px]:before:text-subtle-foreground max-[680px]:before:content-[attr(data-label)]';
/** The look of the theme's Input, for NumberInput (components/ui), whose own classes are the old ones. */
const NUMBER_INPUT = 'h-11 w-[72px] rounded-md border-[1.5px] border-input bg-card px-2.5 text-base text-foreground tabular-nums shadow-none outline-none transition-[color,border-color,box-shadow] hover:border-subtle-foreground/50 focus:border-ring focus:shadow-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30 max-[680px]:w-[88px]';

function gramsText(g: number | null): string {
    if (g === null) return '—';
    if (g >= 100) return `${Math.round(g)} g`;
    if (g >= 10) return `${Math.round(g * 10) / 10} g`;
    return `${Math.round(g * 100) / 100} g`;
}

/** Editable ingredients. A real table on wide screens; each row stacks into a card on a phone. */
export default function IngredientTable({ rows, onAmount, onFood, onRemove, onAdd }: Props) {
    return (
        <div className="flex flex-col gap-6">
            {rows.length > 0 ? (
                <Table className="max-[680px]:block">
                    <caption className="sr-only">Ingredients, their amounts and the USDA food each is matched to</caption>
                    <TableHeader className="max-[680px]:hidden">
                        <TableRow className="hover:bg-transparent">
                            <TableHead scope="col" className="pl-0">Ingredient</TableHead>
                            <TableHead scope="col">Amount</TableHead>
                            <TableHead scope="col">USDA food</TableHead>
                            <TableHead scope="col">Weight</TableHead>
                            <TableHead scope="col" className="pr-0"><span className="sr-only">Remove</span></TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody className="max-[680px]:block">
                        {rows.map((row, i) => (
                            <IngredientRow key={row.id} row={row} index={i} onAmount={onAmount} onFood={onFood} onRemove={onRemove} />
                        ))}
                    </TableBody>
                </Table>
            ) : (
                <p className="py-3 text-[15px] text-muted-foreground">No ingredients yet. Add the first one below.</p>
            )}
            <AddIngredient onAdd={onAdd} />
        </div>
    );
}

function IngredientRow({ row, index, onAmount, onFood, onRemove }: {
    row: AnalyzedIngredient;
    index: number;
    onAmount: Props['onAmount'];
    onFood: Props['onFood'];
    onRemove: Props['onRemove'];
}) {
    const [choosing, setChoosing] = useState(false);
    const changeButton = useRef<HTMLButtonElement>(null);
    const flags = rowFlags(row);
    const details = [row.preparation, row.notes].filter(Boolean).join(' · ');
    const unitValue = row.unit ?? '';
    const unitKnown = row.unit === null || UNIT_CHOICES.includes(row.unit);
    const unitId = `unit-${row.id}`;

    return (
        <>
            <TableRow
                className={cn(
                    'hover:bg-transparent',
                    choosing && 'border-b-0',
                    'max-[680px]:grid max-[680px]:grid-cols-[minmax(0,1fr)_44px] max-[680px]:gap-x-2 max-[680px]:gap-y-3 max-[680px]:py-4',
                )}
                data-testid="ingredient-row"
            >
                <TableCell className={cn(CELL, 'max-[680px]:col-start-1 max-[680px]:row-start-1')} data-label="Ingredient">
                    <div className="flex flex-col items-start gap-1">
                        <span className="font-bold wrap-anywhere">{row.name}</span>
                        {details && <span className="text-[13px] text-subtle-foreground wrap-anywhere">{details}</span>}
                        {flags.checkAmount && <Badge variant="warning">Check this</Badge>}
                    </div>
                </TableCell>
                <TableCell className={cn(CELL, LABELLED)} data-label="Amount">
                    <div className="flex items-center gap-1.5">
                        <NumberInput
                            label={`Amount of ${row.name}`}
                            hideLabel
                            className={NUMBER_INPUT}
                            value={row.quantity ?? undefined}
                            onChange={v => onAmount(row.id, v ?? null, row.unit)}
                        />
                        <label className="sr-only" htmlFor={unitId}>Unit for {row.name}</label>
                        <NativeSelect
                            id={unitId}
                            wrapperClassName="w-[96px] max-[680px]:w-[116px]"
                            className="pr-8 pl-2.5"
                            value={unitValue}
                            onChange={e => onAmount(row.id, row.quantity, e.target.value || null)}
                        >
                            <NativeSelectOption value="">item</NativeSelectOption>
                            {!unitKnown && row.unit && <NativeSelectOption value={row.unit}>{UNITS[row.unit]?.unit ?? row.unit}</NativeSelectOption>}
                            {UNIT_CHOICES.map(u => <NativeSelectOption key={u} value={u}>{unitLabel(u, row.quantity)}</NativeSelectOption>)}
                        </NativeSelect>
                    </div>
                </TableCell>
                <TableCell className={cn(CELL, LABELLED, 'min-w-0')} data-label="USDA food">
                    <div className="flex flex-col items-start gap-1">
                        {row.food ? (
                            <IntentLink href={foodPath(row.food)} className="group block min-w-0 no-underline" target="_blank" title={row.food.description}>
                                <span className="block font-bold text-primary group-hover:underline">{shortFoodName(row.food.description)}</span>
                                <span className="block text-[13px] text-subtle-foreground wrap-anywhere">{row.food.description}</span>
                            </IntentLink>
                        ) : (
                            <Badge variant="destructive">No match yet</Badge>
                        )}
                        {flags.checkMatch && <Badge variant="warning">Check match</Badge>}
                        <Button
                            ref={changeButton}
                            variant="link"
                            className="-ml-1"
                            aria-expanded={choosing}
                            aria-label={`${row.food ? 'Change' : 'Choose'} the food for ${row.name}`}
                            onClick={() => setChoosing(c => !c)}
                        >
                            {row.food ? 'Change' : 'Choose a food'}
                        </Button>
                    </div>
                </TableCell>
                <TableCell className={cn(CELL, LABELLED)} data-label="Weight">
                    <div className="flex flex-col items-start gap-1">
                        <span className="font-bold whitespace-nowrap tabular-nums" data-testid="row-grams">{gramsText(row.conversion.grams)}</span>
                        {flags.estimated && <Badge variant="warning" title={row.conversion.basis}>Estimated</Badge>}
                        {flags.uncounted && <Badge variant="destructive">Not counted</Badge>}
                        <span className="text-[13px] text-subtle-foreground wrap-anywhere">{row.conversion.basis}</span>
                    </div>
                </TableCell>
                <TableCell className={cn(CELL, 'w-12 pr-0 max-[680px]:col-start-2 max-[680px]:row-start-1 max-[680px]:w-auto')}>
                    <Button
                        variant="ghost"
                        size="icon"
                        className="text-danger hover:bg-danger-soft hover:text-danger"
                        aria-label={`Remove ${row.name}`}
                        onClick={() => onRemove(row, index)}
                    >
                        <Icon name="trash" size={16} />
                    </Button>
                </TableCell>
            </TableRow>
            {choosing && (
                <TableRow className="hover:bg-transparent max-[680px]:block max-[680px]:pb-4">
                    <TableCell colSpan={5} className="px-0 pt-0 pb-4 max-[680px]:block max-[680px]:p-0">
                        <FoodChooser
                            row={row}
                            onPick={food => { onFood(row.id, food); setChoosing(false); changeButton.current?.focus(); }}
                            onClose={() => { setChoosing(false); changeButton.current?.focus(); }}
                        />
                    </TableCell>
                </TableRow>
            )}
        </>
    );
}

function AddIngredient({ onAdd }: { onAdd: Props['onAdd'] }) {
    const [line, setLine] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [added, setAdded] = useState('');

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        const value = line.trim();
        if (!value || busy) return;
        setBusy(true);
        setError(null);
        try {
            const ingredient = await onAdd(value);
            setLine('');
            setAdded(`Added ${ingredient.name}.`);
        } catch (err) {
            setError((err as Error).message);
        } finally {
            setBusy(false);
        }
    };

    return (
        <form className="flex flex-col gap-1.5" onSubmit={e => void submit(e)}>
            <Label htmlFor="add-ingredient">Add an ingredient</Label>
            <div className="flex gap-2.5">
                <Input
                    id="add-ingredient" className="flex-1" value={line} maxLength={300} autoComplete="off"
                    placeholder="e.g. 2 tbsp olive oil"
                    aria-describedby={error ? 'add-ingredient-error' : undefined}
                    aria-invalid={!!error}
                    onChange={e => setLine(e.target.value)}
                />
                <Button type="submit" variant="soft" disabled={!line.trim() || busy}>
                    {busy ? <LoaderCircleIcon className="animate-spin" aria-hidden="true" /> : <Icon name="plus" size={16} />} Add
                </Button>
            </div>
            {error && <p id="add-ingredient-error" className="text-[13px] text-danger" role="alert">{error}</p>}
            <span className="sr-only" role="status">{added}</span>
        </form>
    );
}
