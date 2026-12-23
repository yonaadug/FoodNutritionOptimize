import type { Metadata } from 'next';
import IntentLink from '@/components/ui/IntentLink';
import { redirect } from 'next/navigation';
import AccountFrame from '@/components/account/AccountFrame';
import { PrimeUser } from '@/components/account/AccountView';
import HistoryView from '@/components/account/HistoryView';
import { AccountHeading } from '@/components/account/parts';
import { getPageUser } from '@/lib/auth/pages';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'History' };

export default async function HistoryPage() {
    const user = await getPageUser();
    if (!user) redirect('/account/sign-in?next=/account/history');
    return (
        <AccountFrame>
            <PrimeUser user={user} />
            <AccountHeading lede={<>The foods, recipes and plans you&apos;ve looked at. <IntentLink href="/account">Back to your account</IntentLink></>}>
                Your history
            </AccountHeading>
            <HistoryView />
        </AccountFrame>
    );
}
