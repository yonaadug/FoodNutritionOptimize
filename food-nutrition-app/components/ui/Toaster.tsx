'use client';

import Icon from '@/components/ui/Icon';
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { dismissToast, dismissToastsNotOn, useToasts } from '@/hooks/useToasts';

/**
 * Confirmation toasts, announced to screen readers through a polite live region. A toast
 * belongs to the page it was shown on: changing page dismisses it.
 */
export default function Toaster() {
    const toasts = useToasts();
    const pathname = usePathname();
    useEffect(() => { if (pathname) dismissToastsNotOn(pathname); }, [pathname]);
    return (
        <div className="toaster" role="status" aria-live="polite" aria-relevant="additions text">
            {toasts.map(t => (
                <div key={t.id} className="toast" data-tone={t.tone}>
                    <span className="toast-icon"><Icon name={t.tone === 'info' ? 'info' : 'check'} size={16} strokeWidth={2.6} /></span>
                    <span className="toast-msg">{t.message}</span>
                    {t.action && (
                        <button type="button" className="toast-action"
                            onClick={() => { t.action!.onClick(); dismissToast(t.id); }}>
                            {t.action.label}
                        </button>
                    )}
                    <button type="button" className="toast-close" aria-label="Dismiss" onClick={() => dismissToast(t.id)}>
                        <Icon name="x" size={14} />
                    </button>
                </div>
            ))}
        </div>
    );
}
