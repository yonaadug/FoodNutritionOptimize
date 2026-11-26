/**
 * An email to the site's owner for every new account (owner decision 2026-11-25), sent
 * through an SNS topic whose only subscriber is the owner's address
 * (docs/aws/infra-example/cdk: prod only). It carries the new person's email address, so
 * it never goes to the logs, and the privacy page says the owner is notified.
 *
 * Sending can't hold up or break a sign-up: it waits at most NOTICE_TIMEOUT_MS and any
 * failure is logged (without the address) and dropped.
 */

/** Long enough for SNS in the same region, short enough not to slow the sign-in redirect. */
export const NOTICE_TIMEOUT_MS = 2_000;

export interface NewAccount {
    email: string;
    createdAt: Date;
    /** How they signed up, as the owner should read it. */
    method: string;
}

export type SignupNotifier = (account: NewAccount) => Promise<void>;

export interface NoticeMessage {
    subject: string;
    body: string;
}

/** "email link" or "Google", from the Better Auth endpoint that created the user. */
export function signupMethod(path: string | null | undefined): string {
    if (!path) return 'unknown';
    if (path.includes('magic-link')) return 'email link';
    if (path.includes('callback') || path.includes('social')) return 'Google';
    return 'unknown';
}

function utc(date: Date): string {
    return `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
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
            `Time: ${utc(account.createdAt)}`,
            '',
            'You get this for every new account. To stop, use the unsubscribe link below.',
        ].join('\n'),
    };
}

/** Sends one message to the topic. Swapped out in tests. */
export type PublishFn = (topicArn: string, message: NoticeMessage, signal: AbortSignal) => Promise<void>;

const snsPublish: PublishFn = async (topicArn, message, signal) => {
    const { SNSClient, PublishCommand } = await import('@aws-sdk/client-sns');
    // The topic's region is in its ARN: arn:aws:sns:<region>:<account>:<name>.
    const region = topicArn.split(':')[3] || undefined;
    const client = new SNSClient(region ? { region } : {});
    await client.send(new PublishCommand({ TopicArn: topicArn, Subject: message.subject, Message: message.body }), { abortSignal: signal });
};

/**
 * The notifier for this server: null unless SIGNUP_TOPIC_ARN is set (only the prod stack
 * sets it, so dev, laptops and tests send nothing).
 */
export function createSignupNotifier(env: NodeJS.ProcessEnv = process.env, publish: PublishFn = snsPublish): SignupNotifier | null {
    const topicArn = env.SIGNUP_TOPIC_ARN?.trim();
    if (!topicArn) return null;
    let siteHost = 'the site';
    try {
        siteHost = new URL(env.AUTH_BASE_URL || env.NEXT_PUBLIC_SITE_URL || '').host || siteHost;
    } catch {
        // keep the generic name
    }
    return account => publish(topicArn, signupMessage(account, siteHost), AbortSignal.timeout(NOTICE_TIMEOUT_MS));
}
