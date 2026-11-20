/**
 * The Stripe webhook runs as its own Lambda with a public function URL that Stripe calls
 * directly (no CloudFront, no firewall; docs/aws/infra-example/cdk). It runs the whole app
 * image with APP_ROLE=stripe-webhook, so everything but the webhook must be turned away
 * there, or that URL would serve the site and its APIs outside the firewall. proxy.ts
 * applies this to every request.
 */
export const WEBHOOK_ROLE = 'stripe-webhook';
export const WEBHOOK_PATH = '/api/stripe/webhook';

/** Should this request get a 404? Only on the webhook function, for any other path. */
export function blockedOnWebhookRole(pathname: string, role: string | undefined): boolean {
    if (role !== WEBHOOK_ROLE) return false;
    return pathname.replace(/\/+$/, '') !== WEBHOOK_PATH;
}
