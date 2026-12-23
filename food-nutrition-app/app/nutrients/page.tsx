import type { Metadata } from 'next';
import { connection } from 'next/server';
import { sortableNutrients } from '@/lib/db';
import { nutrientName, nutrientSlug, nutrientUnitOf, dailyValueOf, fmt } from '@/lib/food-page';
import { PageDecor } from '@/components/decor';
import Breadcrumb from '@/components/food/Breadcrumb';
import LinkGrid from '@/components/food/LinkGrid';
import PageContainer from '@/components/shell/PageContainer';

export const metadata: Metadata = {
    title: 'Best food sources of every nutrient',
    description: 'Find the best everyday food sources of each vitamin and mineral, ranked by a realistic serving, using USDA data.',
    alternates: { canonical: '/nutrients' },
};

export default async function NutrientsPage() {
    await connection();
    const keys = sortableNutrients().filter(k => k !== 'calories');
    return (
        <PageContainer width="default" className="flex flex-col gap-6 pt-10 pb-16 md:pt-14">
            <PageDecor vine="left" content="default" />
            <Breadcrumb items={[{ label: 'Foods', href: '/' }, { label: 'Nutrients' }]} />
            <header className="flex flex-col gap-2">
                <h1 className="leading-[1.05]">Best food sources of every nutrient</h1>
                <p className="text-[17px] text-muted-foreground">Everyday foods, ranked by what a realistic serving provides.</p>
            </header>
            <LinkGrid items={keys.map(k => {
                const dv = dailyValueOf(k);
                return {
                    key: k,
                    href: `/nutrients/${nutrientSlug(k)}`,
                    label: nutrientName(k),
                    aside: dv !== null ? `${fmt(dv)} ${nutrientUnitOf(k)} a day` : undefined,
                };
            })} />
        </PageContainer>
    );
}
