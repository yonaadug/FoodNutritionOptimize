import type { Metadata } from 'next';
import { connection } from 'next/server';
import { getCategories } from '@/lib/db';
import { PageDecor } from '@/components/decor';
import Breadcrumb from '@/components/food/Breadcrumb';
import LinkGrid from '@/components/food/LinkGrid';
import PageContainer from '@/components/shell/PageContainer';

export const metadata: Metadata = {
    title: 'Browse foods by category',
    description: 'Every food category in the USDA FoodData Central data: vegetables, fruits, fish, meats, dairy, grains and more.',
    alternates: { canonical: '/food/category' },
};

export default async function CategoriesPage() {
    await connection();
    const categories = await getCategories();
    return (
        <PageContainer width="default" className="flex flex-col gap-6 pt-10 pb-16 md:pt-14">
            <PageDecor vine="right" content="default" />
            <Breadcrumb items={[{ label: 'Foods', href: '/' }, { label: 'Categories' }]} />
            <h1 className="leading-[1.05]">Browse foods by category</h1>
            <LinkGrid items={categories.map(c => ({
                key: c.slug,
                href: `/food/category/${c.slug}`,
                label: c.category,
                aside: c.count.toLocaleString('en-US'),
            }))} />
        </PageContainer>
    );
}
