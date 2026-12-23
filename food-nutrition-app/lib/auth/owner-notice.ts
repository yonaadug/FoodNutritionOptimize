/**
 * Emails to the site's owner about accounts (owner decisions 2026-11-25 and 2026-12-23),
 * sent through one SNS topic whose only subscriber is the owner's address
 * (docs/aws/infra-example/cdk, "NutritionDictionary account notices": prod only). Today:
 *
 *   - a new account (lib/auth/signup-notice.ts, from the Better Auth create hook)
 *   - heavy AI use on a Plus account (lib/billing/heavy-use.ts)
 *
 * Each carries the person's email address, so none of it ever goes to the logs, and the
 * privacy page says the owner is told. Sending can't hold up or break what the person is
 * doing: it waits at most NOTICE_TIMEOUT_MS, and the caller drops (and logs, without the
 * address) any failure.
 */

/** Long enough for SNS in the same region, short enough not to slow a sign-in redirect or a recipe read. */
export const NOTICE_TIMEOUT_MS = 2_000;

export interface NoticeMessage {
    subject: string;
    body: string;
}

/** Sends one message to the owner. Swapped out in tests. */
export type OwnerNotifier = (message: NoticeMessage) => Promise<void>;

/** Sends one message to the topic. Swapped out in tests. */
export type PublishFn = (topicArn: string, message: NoticeMessage, signal: AbortSignal) => Promise<void>;

/** "2026-11-25 14:03 UTC". */
export function utcTime(date: Date): string {
    return `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

/** The host the owner knows the site by, for the first line of a notice. */
export function noticeSiteHost(env: NodeJS.ProcessEnv = process.env): string {
    try {
        return new URL(env.AUTH_BASE_URL || env.NEXT_PUBLIC_SITE_URL || '').host || 'the site';
    } catch {
        return 'the site';
    }
}

const snsPublish: PublishFn = async (topicArn, message, signal) => {
    const { SNSClient, PublishCommand } = await import('@aws-sdk/client-sns');
    // The topic's region is in its ARN: arn:aws:sns:<region>:<account>:<name>.
    const region = topicArn.split(':')[3] || undefined;
    // One attempt: a publish that timed out may still have been delivered, and a retry would
    // email the owner twice. A lost notice is better than a duplicate.
    const client = new SNSClient({ ...(region ? { region } : {}), maxAttempts: 1 });
    await client.send(new PublishCommand({ TopicArn: topicArn, Subject: message.subject, Message: message.body }), { abortSignal: signal });
};

/** SNS subjects: printable ASCII, at most 100 characters. */
function snsSubject(subject: string): string {
    return subject.replace(/[^\x20-\x7e]/g, '').slice(0, 100) || 'NutritionDictionary notice';
}

/**
 * The notifier for this server: null unless SIGNUP_TOPIC_ARN is set (only the prod stack
 * sets it, so dev, laptops and tests send nothing). The variable keeps its first name so the
 * deployed stack needs no change.
 */
export function createOwnerNotifier(env: NodeJS.ProcessEnv = process.env, publish: PublishFn = snsPublish): OwnerNotifier | null {
    const topicArn = env.SIGNUP_TOPIC_ARN?.trim();
    if (!topicArn) return null;
    return message => publish(topicArn, { ...message, subject: snsSubject(message.subject) }, AbortSignal.timeout(NOTICE_TIMEOUT_MS));
}
