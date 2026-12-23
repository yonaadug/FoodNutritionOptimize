import { NextResponse, type NextRequest } from 'next/server';
import { webhookRoleAnswer } from '@/lib/security/webhook-only';

/**
 * On the Stripe webhook's own function, everything but the webhook is a 404, except Lambda
 * Web Adapter's readiness probe, which gets a bare 200 (lib/security/webhook-only.ts).
 */
export function proxy(request: NextRequest) {
    const answer = webhookRoleAnswer(request.nextUrl.pathname, request.method, process.env.APP_ROLE, process.env.AWS_LWA_READINESS_CHECK_PATH);
    if (answer === 'ready') return new NextResponse('ok', { status: 200, headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain' } });
    if (answer === 'not_found') return new NextResponse('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
    return NextResponse.next();
}

export const config = {
    // Static files never reach it; everything else, pages and APIs, does.
    matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
