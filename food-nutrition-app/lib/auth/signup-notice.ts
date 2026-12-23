/**
 * An email to the site's owner for every new account (owner decision 2026-11-25), one of
 * the owner notices in lib/auth/owner-notice.ts (the same SNS topic, prod only). It carries
 * the new person's email address, so it never goes to the logs, and the privacy page says
 * the owner is notified.
 *
 * Sending can't hold up or break a sign-up: it waits at most NOTICE_TIMEOUT_MS and any
 * failure is logged (without the address) and dropped (lib/auth/auth.ts).
 */
import { createOwnerNotifier, noticeSiteHost, utcTime, type NoticeMessage, type PublishFn } from './owner-notice';

export { NOTICE_TIMEOUT_MS, type NoticeMessage, type PublishFn } from './owner-notice';

export interface NewAccount {
    email: string;
    createdAt: Date;
    /** How they signed up, as the owner should read it. */
    method: string;
}

export type SignupNotifier = (account: NewAccount) => Promise<void>;

/** "email link" or "Google", from the Better Auth endpoint that created the user. */
export function signupMethod(path: string | null | undefined): string {
    if (!path) return 'unknown';
    if (path.includes('magic-link')) return 'email link';
    if (path.includes('callback') || path.includes('social')) return 'Google';
    return 'unknown';
}

export function signupMessage(account: NewAccount, siteHost: string): NoticeMessage {
    return {
        // SNS subjects: ASCII, at most 100 characters.
        subject: 'New NutritionDictionary account',
        body: [
            `Someone created an account on ${siteHost}.`,
            '',
            `Email: ${account.email}`,
            `Signed up with: ${account.method}`,
            `Time: ${utcTime(account.createdAt)}`,
            '',
            'You get this for every new account. To stop, use the unsubscribe link below.',
        ].join('\n'),
    };
}

/**
 * The new-account notifier for this server: null unless SIGNUP_TOPIC_ARN is set (only the
 * prod stack sets it, so dev, laptops and tests send nothing).
 */
export function createSignupNotifier(env: NodeJS.ProcessEnv = process.env, publish?: PublishFn): SignupNotifier | null {
    const notify = createOwnerNotifier(env, publish);
    if (!notify) return null;
    const siteHost = noticeSiteHost(env);
    return account => notify(signupMessage(account, siteHost));
}
