import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/** tailwind-merge, told about the theme's own names (app/globals.css) so they override like the built-in ones. */
const twMerge = extendTailwindMerge<'page-width'>({
    extend: {
        theme: {
            shadow: ['card'],
        },
        classGroups: {
            'page-width': ['page-reading', 'page-default', 'page-wide', 'container'],
        },
    },
});

/** Joins class names, letting a later Tailwind class override an earlier one (shadcn/ui's helper). */
export function cn(...inputs: ClassValue[]) {
    return twMerge(clsx(inputs));
}
