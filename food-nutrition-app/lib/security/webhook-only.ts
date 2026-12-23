/**
 * The Stripe webhook runs as its own Lambda with a public function URL that Stripe calls
 * directly (no CloudFront, no firewall; docs/aws/infra-example/cdk). It runs the whole app
 * image with APP_ROLE=stripe-webhook, so everything but the webhook must be turned away
 * there, or that URL would serve the site and its APIs outside the firewall. proxy.ts
 * applies this to every request.
 *
 * One exception: Lambda Web Adapter's readiness check. The image probes
 * AWS_LWA_READINESS_CHECK_PATH (/api/meta, Dockerfile.lambda) and counts only 2xx as ready
 * (AWS_LWA_READINESS_CHECK_HEALTHY_STATUS=200-299). A 404 there means the function never
 * becomes ready, so no event is ever delivered. On the webhook function that path gets a
 * bare 200 "ok" from the proxy itself (GET or HEAD only), without running the route behind it.
 */
export const WEBHOOK_ROLE = 'stripe-webhook';
export const WEBHOOK_PATH = '/api/stripe/webhook';
export const DEFAULT_READINESS_PATH = '/api/meta';

const trim = (pathname: string) => pathname.replace(/\/+$/, '') || '/';

/** Should this request get a 404? Only on the webhook function, for any other path. */
export function blockedOnWebhookRole(pathname: string, role: string | undefined): boolean {
    if (role !== WEBHOOK_ROLE) return false;
    return trim(pathname) !== WEBHOOK_PATH;
}

/**
 * What the proxy does with a request: `next` (let the app answer), `ready` (the readiness
 * probe on the webhook function: answer 200 at once) or `not_found`.
 */
export function webhookRoleAnswer(
    pathname: string,
    method: string,
    role: string | undefined,
    readinessPath: string | undefined = DEFAULT_READINESS_PATH,
): 'next' | 'ready' | 'not_found' {
    if (!blockedOnWebhookRole(pathname, role)) return 'next';
    const probe = trim(readinessPath || DEFAULT_READINESS_PATH);
    if ((method === 'GET' || method === 'HEAD') && trim(pathname) === probe) return 'ready';
    return 'not_found';
}
