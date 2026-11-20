/** JSON responses for the /api/recipes routes, in the app's { error, code, details? } shape. */
import { NextResponse } from 'next/server';
import { handleError } from '../api';
import { AiError } from '../ai/types';
import { ImageError } from '../ai/image';
import { RequestError } from './request';

export function errorResponse(status: number, code: string, message: string, headers: Record<string, string> = {}, details?: unknown) {
    return NextResponse.json(details === undefined ? { error: message, code } : { error: message, code, details }, {
        status,
        headers: { 'Cache-Control': 'no-store', ...headers },
    });
}

/** Seconds to wait before trying a photo again when moderation couldn't run. */
const MODERATION_RETRY_AFTER_S = '60';

/**
 * AiError codes go out as they are, each with its own status (lib/ai/types.ts) and a
 * message written for the user. For photos (lib/ai/moderation.ts):
 *   ai_image_rejected          422  moderation turned the photo down. The message is
 *                                   neutral and the same for every reason: it names no label.
 *   ai_moderation_unavailable  503  moderation couldn't run, so the photo wasn't read.
 *   ai_not_food                422  the model saw no recipe or food, or its reply carried instructions.
 */
export function handleRecipeError(err: unknown, context: string) {
    if (err instanceof RequestError) return errorResponse(err.status, err.code, err.message, {}, err.details);
    if (err instanceof AiError) {
        const headers: Record<string, string> = err.code === 'ai_moderation_unavailable' ? { 'Retry-After': MODERATION_RETRY_AFTER_S } : {};
        return errorResponse(err.status, err.code, err.message, headers);
    }
    if (err instanceof ImageError) {
        return errorResponse(err.status, err.status === 415 ? 'unsupported_media_type' : 'payload_too_large', err.message);
    }
    return handleError(err, context);
}
