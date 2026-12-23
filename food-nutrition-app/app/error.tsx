'use client';

import PageContainer from '@/components/shell/PageContainer';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import Icon from '@/components/ui/Icon';

/** Shown when a server-rendered page fails (for example the database can't be read). */
export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
    return (
        <PageContainer className="pt-10 pb-16 md:pt-14">
            <Alert variant="destructive" role="alert">
                <Icon name="alert" />
                <AlertDescription className="gap-3 text-foreground">
                    <span><span className="font-bold">Something went wrong loading this page.</span> Please try again in a moment.</span>
                    <Button type="button" variant="outline" onClick={reset}><Icon name="refresh" size={14} /> Try again</Button>
                </AlertDescription>
            </Alert>
        </PageContainer>
    );
}
