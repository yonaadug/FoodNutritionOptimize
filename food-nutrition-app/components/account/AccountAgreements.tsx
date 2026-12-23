import IntentLink from '@/components/ui/IntentLink';
import { redirect } from 'next/navigation';
import { Alert, AlertDescription } from '@/components/ui/alert';
import Icon from '@/components/ui/Icon';
import { afterSignInPath } from '@/lib/auth/next-path';
import { getPageConsent } from '@/lib/consent-pages';
import { LEGAL_PATHS, MINIMUM_AGE, POLICY_TITLES, RETENTION, type PolicyKey } from '@/lib/legal';
import { ACCOUNT_CARD, AccountNote } from './parts';

const ORDER: PolicyKey[] = ['terms', 'privacy', 'healthData'];

const when = (iso: string) => new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });

/**
 * The account page's record of what this person agreed to, and where deleted data goes.
 * Kept out of AccountView so consent and billing work don't collide. An account with no
 * consent on record (it signed in some other way) is sent to the consent step first.
 */
export default async function AccountAgreements({ userId }: { userId: string }) {
    const consent = await getPageConsent(userId);
    if (consent.status === 'missing') redirect(afterSignInPath('/account'));
    const record = consent.record;

    return (
        <section className={ACCOUNT_CARD} aria-labelledby="agreements-title" data-testid="account-agreements">
            <h2 id="agreements-title" className="text-[1.375rem]">Your agreements and data</h2>
            {consent.status === 'outdated' && (
                <Alert role="status" variant="warning">
                    <Icon name="info" />
                    <AlertDescription className="block text-foreground">
                        We&apos;ve updated our policies. <IntentLink href={afterSignInPath('/account')}>Review and agree</IntentLink>, or you&apos;ll be asked next time you sign in.
                    </AlertDescription>
                </Alert>
            )}
            {record && (
                <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-[15px] min-[481px]:grid-cols-[max-content_1fr] min-[481px]:gap-y-2">
                    <div className="contents">
                        <dt className="text-subtle-foreground">Agreed on</dt>
                        <dd className="mb-1.5 min-[481px]:mb-0" data-testid="consent-agreed-at">{when(record.agreedAt)}</dd>
                    </div>
                    {ORDER.map(k => (
                        <div key={k} className="contents">
                            <dt><IntentLink href={LEGAL_PATHS[k]} className="inline-flex min-h-11 items-center text-primary underline underline-offset-2">{POLICY_TITLES[k]}</IntentLink></dt>
                            <dd className="mb-1.5 [overflow-wrap:anywhere] min-[481px]:mb-0">Version <span data-testid={`consent-version-${k}`}>{record.versions[k]}</span>{consent.changed.includes(k) ? ' (since updated)' : ''}</dd>
                        </div>
                    ))}
                    <div className="contents">
                        <dt className="text-subtle-foreground">Age</dt>
                        <dd className="mb-1.5 min-[481px]:mb-0">You confirmed you are {record.minimumAge || MINIMUM_AGE} or older</dd>
                    </div>
                </dl>
            )}
            <AccountNote id="deletion-and-backups">
                Deleting your account removes it from our live database straight away. Copies stay in our backups for up to {RETENTION.backupsDays} days
                before they age out. <IntentLink href={`${LEGAL_PATHS.privacy}#backups`}>How long we keep data</IntentLink>. Deleting your account also withdraws your
                consent to <IntentLink href={LEGAL_PATHS.healthData}>consumer health data</IntentLink> processing.
            </AccountNote>
        </section>
    );
}
