// Fonts, self-hosted from npm (the CSP allows only this site): Fraunces for headings, Nunito Sans for text.
import '@fontsource-variable/fraunces/opsz.css';
import '@fontsource-variable/fraunces/opsz-italic.css';
import '@fontsource-variable/nunito-sans/wght.css';
import './globals.css';
import type { Metadata, Viewport } from 'next';
import TopVine from '@/components/decor/TopVine';
import ThemeSync from '@/components/shell/ThemeSync';
import SiteHeader, { SkipLink } from '@/components/shell/SiteHeader';
import SiteFooter from '@/components/shell/SiteFooter';
import { Suspense } from 'react';
import NavigationEffects from '@/components/shell/NavigationEffects';
import RouteTransition from '@/components/shell/RouteTransition';
import Toaster from '@/components/ui/Toaster';
import { SITE_NAME, SITE_TAGLINE, SITE_URL } from '@/lib/nav';

export const metadata: Metadata = {
    metadataBase: new URL(SITE_URL),
    title: {
        default: `${SITE_NAME}: look up the nutrients in any food`,
        template: `%s | ${SITE_NAME}`,
    },
    applicationName: SITE_NAME,
    description: SITE_TAGLINE,
    openGraph: {
        type: 'website',
        siteName: SITE_NAME,
        title: SITE_NAME,
        description: SITE_TAGLINE,
        url: '/',
    },
};

export const viewport: Viewport = {
    width: 'device-width',
    initialScale: 1,
    themeColor: [
        { media: '(prefers-color-scheme: light)', color: '#fbfaf6' },
        { media: '(prefers-color-scheme: dark)', color: '#161a17' },
    ],
};

// Apply the saved theme (or the OS preference) before first paint to avoid a flash.
const themeScript = `(function(){try{var t=localStorage.getItem('theme');if(t!=='light'&&t!=='dark'){t=window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}document.documentElement.setAttribute('data-theme',t)}catch(e){document.documentElement.setAttribute('data-theme','light')}})();`
    // Page changes: a browser that was signed in (lib/auth/client.ts's hint) keeps the header's account spot steady while it's checked.
    + `(function(){try{if(localStorage.getItem('md.signedIn')!==null)document.documentElement.setAttribute('data-signed-in','')}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
    return (
        <html lang="en" suppressHydrationWarning>
            <head>
                <script dangerouslySetInnerHTML={{ __html: themeScript }} />
            </head>
            <body>
                <ThemeSync />
                <SkipLink />
                <TopVine />
                <SiteHeader />
                {/* Pages render their own <main>; this is the skip link's target. */}
                {/* --- Page changes: cross-fade, scroll and focus (components/shell/RouteTransition.tsx, NavigationEffects.tsx) --- */}
                <div id="main" tabIndex={-1} className="site-main"><RouteTransition>{children}</RouteTransition></div>
                <Suspense fallback={null}><NavigationEffects /></Suspense>
                {/* --- end page changes --- */}
                <SiteFooter />
                <Toaster />
            </body>
        </html>
    );
}
