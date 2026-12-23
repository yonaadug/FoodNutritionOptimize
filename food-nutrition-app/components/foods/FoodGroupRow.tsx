'use client';

import { useId, useRef, useState } from 'react';
import type { Food } from '@/lib/food-types';
import type { FoodGroupResult, FoodTypeOption } from '@/lib/food-groups';
import Icon from '@/components/ui/Icon';
import { Button } from '@/components/ui/button';
import { MostCommonNote } from '@/components/explore/FoodGroupRow';
import { fetchTypeFood } from '@/hooks/useFoodSearch';
import { cn } from '@/lib/utils';
import FoodRow, { ADD_BUTTON, FoodRowMain, ROW } from './FoodRow';
import TypePicker, { TypesToggle } from './TypePicker';

interface FoodGroupRowProps {
    group: FoodGroupResult;
    query: string;
    isAdded: (id: number) => boolean;
    onToggle: (food: Food) => void;
}

/** The full food for a picked type: the row's own food for the representative, else fetched. */
export function foodForType(group: FoodGroupResult, t: FoodTypeOption): Promise<Food> {
    return t.id === group.food.id ? Promise.resolve(group.food) : fetchTypeFood(t.fdc_id);
}

/**
 * One food in the planner's search. A single-entry food is the usual row. A food with
 * several types shows its most common type with the usual Add button (one click for
 * people who don't mind which), and a "9 types" control that opens a picker where each
 * type has its own Add / Added button.
 */
export default function FoodGroupRow({ group, query, isAdded, onToggle }: FoodGroupRowProps) {
    const [open, setOpen] = useState(false);
    const toggleRef = useRef<HTMLButtonElement>(null);
    const pickerId = useId();
    if (group.count <= 1) return <FoodRow food={group.food} added={isAdded(group.food.id)} onToggle={onToggle} />;

    const food = group.food;
    const added = isAdded(food.id);
    const addedTypes = group.types.filter(t => isAdded(t.id)).length;
    const commonLabel = group.types.find(t => t.mostCommon)?.label;
    const close = () => {
        setOpen(false);
        toggleRef.current?.focus();
    };

    return (
        <li className="border-b border-border last:border-b-0" data-open={open || undefined}>
            <div className={cn(ROW, 'border-b-0 max-sm:flex-wrap')}>
                <FoodRowMain food={food} name={<>
                    <span className="font-bold">{group.name}</span>
                    <MostCommonNote group={group} />
                </>} />
                <div className="flex flex-none items-center gap-2 max-sm:basis-full max-sm:justify-between">
                    <TypesToggle ref={toggleRef} name={group.name} count={group.count} open={open} controls={pickerId}
                        added={addedTypes} onClick={() => (open ? close() : setOpen(true))} />
                    <Button
                        type="button"
                        variant="outline"
                        className={ADD_BUTTON}
                        aria-pressed={added}
                        aria-label={`${added ? 'Remove' : 'Add'} ${group.name}, ${commonLabel ?? food.description} (most common type) ${added ? 'from' : 'to'} your foods`}
                        onClick={() => onToggle(food)}
                    >
                        {added ? <><Icon name="check" size={14} /> Added</> : <><Icon name="plus" size={14} /> Add</>}
                    </Button>
                </div>
            </div>
            {open && (
                <div className="mb-3">
                    <TypePicker id={pickerId} name={group.name} count={group.count} types={group.types}
                        more={{ query, groupKey: group.key }} onClose={close}
                        mode={{
                            kind: 'toggle', target: 'your foods',
                            isOn: t => isAdded(t.id),
                            onToggle: async t => onToggle(await foodForType(group, t)),
                        }} />
                </div>
            )}
        </li>
    );
}
