/**
 * The molecule drawings in public/decor/ (black outlines, drawn from their SMILES by
 * scripts/design/molecules.py), with what each caption says. The one list of them: add a
 * drawing here and every page can use it. lib/decor.test.ts checks this list against the
 * files.
 *
 * The images are imported rather than linked as /decor/..., so the build gives them hashed
 * addresses that browsers cache for good.
 */
import folate from '@/public/decor/folate.svg';
import vitaminA from '@/public/decor/vitamin-a.svg';
import vitaminB2 from '@/public/decor/vitamin-b2.svg';
import vitaminB3 from '@/public/decor/vitamin-b3.svg';
import vitaminB6 from '@/public/decor/vitamin-b6.svg';
import vitaminC from '@/public/decor/vitamin-c.svg';
import vitaminD3 from '@/public/decor/vitamin-d3.svg';

export interface Molecule {
    id: MoleculeId;
    /** The file in public/decor/. */
    file: string;
    /** Built asset URL (hashed). */
    src: string;
    /** The caption's first half: "Vitamin D3". */
    name: string;
    /** The caption's second half: "cholecalciferol". */
    chemical: string;
    /** Width it's drawn at in the side column, in px (the approved preview's sizes); height follows. */
    width: number;
    /** Nutrient keys (columns in nutrition.db) this molecule stands for, to pick relevant decor. */
    nutrients: readonly string[];
}

export type MoleculeId = 'vitamin-d3' | 'vitamin-c' | 'folate' | 'vitamin-b6' | 'vitamin-b2' | 'vitamin-a' | 'vitamin-b3';

/** Static image imports are `{ src }` objects in a Next build. */
const url = (asset: unknown): string => (typeof asset === 'string' ? asset : (asset as { src: string }).src);

export const MOLECULES: readonly Molecule[] = [
    { id: 'vitamin-d3', file: 'vitamin-d3.svg', src: url(vitaminD3), name: 'Vitamin D3', chemical: 'cholecalciferol', width: 240, nutrients: ['vitamin_d_ug'] },
    { id: 'vitamin-c', file: 'vitamin-c.svg', src: url(vitaminC), name: 'Vitamin C', chemical: 'ascorbic acid', width: 140, nutrients: ['vitamin_c_mg'] },
    { id: 'folate', file: 'folate.svg', src: url(folate), name: 'Folate', chemical: 'folic acid', width: 240, nutrients: ['folate_ug'] },
    { id: 'vitamin-b6', file: 'vitamin-b6.svg', src: url(vitaminB6), name: 'Vitamin B6', chemical: 'pyridoxine', width: 120, nutrients: ['vitamin_b6_mg'] },
    { id: 'vitamin-b2', file: 'vitamin-b2.svg', src: url(vitaminB2), name: 'Vitamin B2', chemical: 'riboflavin', width: 150, nutrients: ['riboflavin_mg'] },
    { id: 'vitamin-a', file: 'vitamin-a.svg', src: url(vitaminA), name: 'Vitamin A', chemical: 'retinol', width: 230, nutrients: ['vitamin_a_ug'] },
    { id: 'vitamin-b3', file: 'vitamin-b3.svg', src: url(vitaminB3), name: 'Vitamin B3', chemical: 'niacin', width: 60, nutrients: ['niacin_mg'] },
];

const BY_ID = new Map(MOLECULES.map(m => [m.id, m]));

export function molecule(id: MoleculeId): Molecule {
    return BY_ID.get(id)!;
}

/** The home page's column (the approved preview). */
export const HOME_MOLECULES: readonly MoleculeId[] = ['vitamin-d3', 'vitamin-c', 'folate', 'vitamin-b6'];
/** The food page's column (the approved preview). */
export const FOOD_MOLECULES: readonly MoleculeId[] = ['vitamin-d3', 'vitamin-b2', 'vitamin-a', 'vitamin-b3'];

/**
 * Up to `count` molecules for a page about these nutrients (e.g. a food's richest ones):
 * the relevant drawings first, in the order given, then `fallback` to fill the column.
 */
export function moleculesFor(nutrientKeys: readonly string[], count = 4, fallback: readonly MoleculeId[] = HOME_MOLECULES): MoleculeId[] {
    const picked: MoleculeId[] = [];
    for (const key of nutrientKeys) {
        const m = MOLECULES.find(x => x.nutrients.includes(key));
        if (m && !picked.includes(m.id)) picked.push(m.id);
    }
    for (const id of fallback) if (!picked.includes(id)) picked.push(id);
    return picked.slice(0, count);
}
