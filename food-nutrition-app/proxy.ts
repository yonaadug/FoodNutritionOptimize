import { NextResponse, type NextRequest } from 'next/server';
import { blockedOnWebhookRole } from '@/lib/security/webhook-only';

/** On the Stripe webhook's own function, everything but the webhook is a 404 (lib/security/webhook-only.ts). */
export function proxy(request: NextRequest) {
    if (blockedOnWebhookRole(request.nextUrl.pathname, process.env.APP_ROLE)) {
        return new NextResponse('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
    }
    return NextResponse.next();
}

export const config = {
    // Static files never reach it; everything else, pages and APIs, does.
    matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
