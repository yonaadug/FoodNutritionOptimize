'use client';

import { useLayoutEffect } from 'react';

/**
 * The theme for pages the browser draws without the layout's inline script. Normally that
 * script (app/layout.tsx) sets data-theme before the first paint and this does nothing.
 * But some 404s (a notFound() inside a dynamic page, like /food/999999999) arrive as
 * Next's bare error document and are drawn entirely in the browser, where an inline
 * <script> rendered by React never runs, and React takes over <html> and drops its
 * attributes. This puts the same choice back right after React draws the page, before the
 * browser paints it.
 */
export default function ThemeSync() {
    useLayoutEffect(() => {
        const html = document.documentElement;
        if (!html.hasAttribute('data-theme')) {
            let theme = 'light';
            try {
                const saved = localStorage.getItem('theme');
                theme = saved === 'light' || saved === 'dark' ? saved : (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
            } catch { /* storage blocked: light */ }
            html.setAttribute('data-theme', theme);
        }
        try {
            if (localStorage.getItem('md.signedIn') !== null && !html.hasAttribute('data-signed-in')) html.setAttribute('data-signed-in', '');
        } catch { /* ignore */ }
    }, []);
    return null;
}
