import type { Metadata } from 'next';
import IntentLink from '@/components/ui/IntentLink';
import PageContainer from '@/components/shell/PageContainer';
import { FOOD_MOLECULES, PageDecor } from '@/components/decor';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import Icon from '@/components/ui/Icon';

export const metadata: Metadata = { title: 'Food not found', robots: { index: false } };

export default function FoodNotFound() {
    return (
        <PageContainer className="pt-10 pb-16 md:pt-14">
            <PageDecor vine="right" molecules={FOOD_MOLECULES} />
            <Card className="items-center gap-2 px-6 py-12 text-center">
                <span aria-hidden="true" className="mb-2 grid size-12 place-items-center rounded-full bg-primary-soft text-primary-soft-foreground">
                    <Icon name="search" size={20} />
                </span>
                <h1 className="text-[1.75rem]">We don&apos;t have that food</h1>
                <p className="max-w-[28rem] text-[15px] text-muted-foreground">The link may be out of date. USDA IDs can change between data releases.</p>
                <Button asChild className="mt-4"><IntentLink href="/">Search all foods</IntentLink></Button>
            </Card>
        </PageContainer>
    );
}
