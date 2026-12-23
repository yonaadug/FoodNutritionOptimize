import { AI_READ_LIMITS, FREE_HISTORY_LIMIT, type Feature } from './entitlements';

/** Plain words for each Plus feature, used by gates, /pricing and server errors. Safe to import anywhere. */
export const FEATURE_COPY: Record<Feature, { name: string; what: string }> = {
    weekPlanner: {
        name: 'The week planner',
        what: 'Plan a whole week of meals at once, with a grocery list for the shop.',
    },
    planContaminants: {
        name: 'The whole-plan contaminant check',
        what: 'See the metals and pesticide residues across a whole plan, not one food at a time.',
    },
    aiReads: {
        name: 'AI recipe reading',
        what: `Read up to ${AI_READ_LIMITS.plus.limit} recipes a month (${AI_READ_LIMITS.plus.perDay} a day) with AI: photos of recipe cards or cookbook pages, and pasted recipes our built-in reader isn't sure of. `
            + 'Needs a paid subscription; it isn\'t part of the free trial.',
    },
    unlimitedHistory: {
        name: 'All your saved plans and recipes',
        what: `Keep every plan and recipe on every device, not just your latest ${FREE_HISTORY_LIMIT}.`,
    },
};

/** The order the Plus card on /pricing lists them in. */
export const FEATURE_ORDER: Feature[] = ['weekPlanner', 'planContaminants', 'aiReads', 'unlimitedHistory'];

export const ALWAYS_FREE = [
    'Every food page and contaminant meter',
    'The one-day meal planner',
    'Recipes you paste in, read by our built-in reader',
    'Exporting all your data, any time',
];

/** One line for places that sum up Plus. */
export const PLUS_SUMMARY = `the week planner, the whole-plan contaminant check, ${AI_READ_LIMITS.plus.limit} AI recipe reads a month, and all your saved plans and recipes`;
