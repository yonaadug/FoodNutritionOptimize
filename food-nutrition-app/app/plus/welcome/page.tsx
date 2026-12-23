import type { Metadata } from 'next';
import WelcomeStatus from '@/components/billing/WelcomeStatus';
import { PageDecor } from '@/components/decor';
import PageContainer from '@/components/shell/PageContainer';

export const metadata: Metadata = {
    title: 'Welcome to Plus',
    robots: { index: false, follow: false },
};

/** Stripe Checkout's success_url. The session_id in the address is not used: the webhook is the source of truth. */
export default function PlusWelcomePage() {
    return (
        <PageContainer className="pt-10 pb-16 md:pt-14">
            <PageDecor />
            <div className="mx-auto w-full max-w-[35rem]"><WelcomeStatus /></div>
        </PageContainer>
    );
}
