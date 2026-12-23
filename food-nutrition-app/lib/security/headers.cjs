/**
 * Security headers for every response, applied in next.config.js. CommonJS because
 * next.config.js loads it; lib/security/headers.test.ts checks it.
 *
 * The Content-Security-Policy allows only what the site uses: its own scripts, styles,
 * fonts (Fraunces and Nunito Sans, bundled from npm by app/layout.tsx and served from this origin) and API, plus data: and blob: images
 * for the recipe photo preview and the grocery-list download. Nothing is framed, and
 * nothing may frame the site.
 *
 * Why script-src has 'unsafe-inline': the App Router streams each page's data as inline
 * <script> tags whose content differs per page, and the theme script in app/layout.tsx
 * runs inline before first paint. The alternative, a per-request nonce, needs a proxy
 * that makes every page render dynamically: no more prerendered pages, more Lambda time
 * on every view. The site renders no user or AI text as HTML (nothing passes it through
 * dangerouslySetInnerHTML), so an injected inline script has no way in; the rest of the
 * policy still blocks other origins' scripts, plugins, <base> tricks, form posts
 * elsewhere and framing. style-src needs 'unsafe-inline' for React's style attributes.
 *
 * In development (`next dev`) React's tooling needs eval and a websocket for hot reload.
 */

/** @param {{ dev?: boolean }} [options] */
function contentSecurityPolicy(options = {}) {
    const dev = Boolean(options.dev);
    const directives = {
        'default-src': ["'self'"],
        'script-src': ["'self'", "'unsafe-inline'", ...(dev ? ["'unsafe-eval'"] : [])],
        'style-src': ["'self'", "'unsafe-inline'"],
        'img-src': ["'self'", 'data:', 'blob:'],
        'font-src': ["'self'", 'data:'],
        'connect-src': ["'self'", ...(dev ? ['ws:', 'wss:'] : [])],
        'media-src': ["'self'", 'blob:'],
        'worker-src': ["'self'", 'blob:'],
        'manifest-src': ["'self'"],
        'frame-src': ["'none'"],
        'object-src': ["'none'"],
        'base-uri': ["'self'"],
        'form-action': ["'self'"],
        'frame-ancestors': ["'none'"],
    };
    return Object.entries(directives).map(([name, values]) => `${name} ${values.join(' ')}`).join('; ');
}

/**
 * camera=(self): the recipe photo button is an <input type="file" capture>, which opens
 * the phone's camera app and doesn't need this permission, but the site's own pages keep
 * it so a future in-page camera works; no other origin can use it (nothing is framed anyway).
 */
const PERMISSIONS_POLICY = [
    'camera=(self)',
    'microphone=()',
    'geolocation=()',
    'payment=()',
    'usb=()',
    'serial=()',
    'bluetooth=()',
    'hid=()',
    'midi=()',
    'magnetometer=()',
    'gyroscope=()',
    'accelerometer=()',
    'display-capture=()',
    'browsing-topics=()',
].join(', ');

/** @param {{ dev?: boolean }} [options] */
function securityHeaders(options = {}) {
    return [
        { key: 'Content-Security-Policy', value: contentSecurityPolicy(options) },
        { key: 'X-Frame-Options', value: 'DENY' },
        // Browsers ignore this over plain http, so it is safe on a laptop. Every subdomain
        // (www, dev) is served by CloudFront over HTTPS.
        { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: PERMISSIONS_POLICY },
        // Google sign-in and Stripe Checkout are full-page redirects, not popups.
        { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
        { key: 'X-Permitted-Cross-Domain-Policies', value: 'none' },
    ];
}

module.exports = { contentSecurityPolicy, securityHeaders, PERMISSIONS_POLICY };
