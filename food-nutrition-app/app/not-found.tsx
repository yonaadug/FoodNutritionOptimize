import type { Metadata } from 'next';
import { PageDecor } from '@/components/decor';
import PageContainer from '@/components/shell/PageContainer';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import IntentLink from '@/components/ui/IntentLink';
import Icon from '@/components/ui/Icon';

export const metadata: Metadata = { title: 'Page not found', robots: { index: false } };

export default function NotFound() {
    return (
        <PageContainer className="pt-14 pb-16 md:pt-24">
            <PageDecor />
            <Card className="items-center gap-0 px-6 py-12 text-center md:py-14">
                <span aria-hidden="true" className="mb-4 grid size-12 place-items-center rounded-full bg-primary-soft text-primary-soft-foreground">
                    <Icon name="search" size={20} />
                </span>
                <h1 className="text-[2.25rem] leading-[1.1] md:text-[2.75rem]">Page not found</h1>
                <p className="mt-2 max-w-[28rem] text-muted-foreground">That page doesn&apos;t exist, but the food you&apos;re after probably does.</p>
                <p className="mt-6"><Button asChild><IntentLink href="/">Search foods</IntentLink></Button></p>
            </Card>
        </PageContainer>
    );
}
