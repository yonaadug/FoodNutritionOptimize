'use client';

import type { ServingOption } from '@/lib/food-page';
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from '@/components/ui/native-select';

export const CUSTOM_SERVING = 'custom';

interface ServingSelectProps {
    id: string;
    value: string;
    options: readonly ServingOption[];
    onChange: (value: string) => void;
    /** Extra entries before the food's own (e.g. the shared Compare weight when the food has no option at it). */
    leading?: readonly { value: string; label: string }[];
    'aria-describedby'?: string;
    /** For the select's box, e.g. "w-full". */
    wrapperClassName?: string;
}

/**
 * A food's serving menu: USDA household measures, then 1 oz, 3 oz and 100 g, then
 * "Custom amount…". The same menu on the food page and in Compare.
 */
export default function ServingSelect({ id, value, options, onChange, leading = [], wrapperClassName, ...rest }: ServingSelectProps) {
    const household = options.filter(o => o.group === 'household');
    const weights = options.filter(o => o.group === 'weight');
    return (
        <NativeSelect id={id} value={value} onChange={e => onChange(e.target.value)} aria-describedby={rest['aria-describedby']}
            wrapperClassName={wrapperClassName}>
            {leading.map(o => <NativeSelectOption key={o.value} value={o.value}>{o.label}</NativeSelectOption>)}
            {household.length > 0 && (
                <NativeSelectOptGroup label="Household measures">
                    {household.map(o => <NativeSelectOption key={o.id} value={o.id}>{o.label}</NativeSelectOption>)}
                </NativeSelectOptGroup>
            )}
            <NativeSelectOptGroup label="By weight">
                {weights.map(o => <NativeSelectOption key={o.id} value={o.id}>{o.label}</NativeSelectOption>)}
                <NativeSelectOption value={CUSTOM_SERVING}>Custom amount (g or oz)…</NativeSelectOption>
            </NativeSelectOptGroup>
        </NativeSelect>
    );
}
