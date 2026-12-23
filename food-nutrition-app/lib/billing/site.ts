/**
 * Which site a Checkout belongs to. One Stripe account can serve more than one copy of the
 * site (a laptop and dev share the test account), and Stripe sends every event to every
 * endpoint. Checkout stamps its session and subscription with the site's host
 * (metadata.site), and the webhook acts only on its own: a checkout from another site isn't
 * "paid by an account that's gone" and must never be cancelled from here.
 */

/** The host of a site URL ("nutritiondictionary.com", "localhost:3900"), or null. */
export function siteHost(url: string | null | undefined): string | null {
    if (!url) return null;
    try {
        return new URL(url).host || null;
    } catch {
        return null;
    }
}

/** The site a Stripe object was started on, from its metadata, or null for older ones. */
export function siteOf(object: { metadata?: unknown }): string | null {
    const metadata = object.metadata as Record<string, unknown> | null | undefined;
    return typeof metadata?.site === 'string' && metadata.site ? metadata.site : null;
}
