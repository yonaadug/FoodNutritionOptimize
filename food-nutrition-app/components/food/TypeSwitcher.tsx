'use client';

import { useId, useRef, useState } from 'react';
import type { FoodTypeOption } from '@/lib/food-groups';
import { foodPath } from '@/lib/food-page';
import Icon from '@/components/ui/Icon';
import { Badge } from '@/components/ui/badge';
import TypePicker, { TYPES_OPEN } from '@/components/foods/TypePicker';
import { cn } from '@/lib/utils';

interface TypeSwitcherProps {
    /** The food on this page. */
    foodId: number;
    /** Its group's name ("Cod"). */
    name: string;
    /** Every type of the food, Most common first (getFoodTypes). */
    types: FoodTypeOption[];
    /** The `?serving=` value that carries the chosen serving along (servingParam), or null. */
    serving: string | null;
    /** The rest of the row the Type control sits in (the serving menu, the dataset badge). */
    children?: React.ReactNode;
}

/**
 * "Type: Atlantic · raw ▾ · 9 types of cod" at the top of a food page, in one row with
 * whatever `children` are: opens the same picker as search (under the row), whose entries
 * link to the other types' pages, keeping the serving chosen here when the other type has
 * it (lib/food-groups.ts servingForType). A food with one type shows the row without it.
 */
export default function TypeSwitcher({ foodId, name, types, serving, children }: TypeSwitcherProps) {
    const [open, setOpen] = useState(false);
    const buttonRef = useRef<HTMLButtonElement>(null);
    const pickerId = useId();
    const current = types.find(t => t.id === foodId);
    const switcher = !!current && types.length >= 2;

    const close = () => {
        setOpen(false);
        buttonRef.current?.focus();
    };
    const href = (t: FoodTypeOption) => foodPath(t) + (serving ? `?serving=${encodeURIComponent(serving)}` : '');
    const lowerName = /[A-Z]/.test(name.slice(1)) ? name : name.toLowerCase();

    return (
        <div className="flex flex-col gap-3.5">
            <div className="flex flex-wrap items-end gap-3.5">
                {switcher && (
                    <section className="flex max-w-full min-w-0 flex-col gap-1.5" aria-label={`Types of ${name}`} data-open={open || undefined}>
                        <p className="text-[13px] leading-snug font-bold text-chip-foreground">
                            Type <span className="font-normal text-subtle-foreground">· {types.length} types of {lowerName}</span>
                        </p>
                        <button ref={buttonRef} type="button" aria-expanded={open} aria-controls={pickerId}
                            aria-label={`Type: ${current.label}. ${name}, ${types.length} types, choose a type`}
                            onClick={() => (open ? close() : setOpen(true))}
                            className={cn(
                                'relative inline-flex min-h-11 max-w-full items-center gap-2 rounded-md border-[1.5px] border-input bg-card py-2 pr-10 pl-3.5 text-left text-base text-foreground',
                                'transition-[color,border-color,box-shadow] outline-none hover:border-subtle-foreground/50 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30',
                                TYPES_OPEN,
                            )}>
                            <span className="min-w-0 [overflow-wrap:anywhere]">{current.label}</span>
                            {current.mostCommon && <Badge className="px-2 text-xs leading-[18px]">Most common</Badge>}
                            <span data-chevron="" className="absolute top-1/2 right-3.5 -mt-2 inline-flex text-subtle-foreground transition-transform duration-150">
                                <Icon name="chevronDown" size={16} />
                            </span>
                        </button>
                    </section>
                )}
                {children}
            </div>
            {switcher && open && (
                <TypePicker id={pickerId} name={name} count={types.length} types={types} onClose={close}
                    mode={{ kind: 'link', href, currentId: foodId }} />
            )}
        </div>
    );
}
