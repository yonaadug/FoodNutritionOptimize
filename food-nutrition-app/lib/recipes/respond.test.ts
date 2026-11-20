import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { handleRecipeError } from './respond';
import { AiError } from '../ai/types';
import { ImageError } from '../ai/image';
import { REJECTED_MESSAGE, UNAVAILABLE_MESSAGE } from '../ai/moderation';

describe('recipe error responses', () => {
    it('turns a moderated photo down with a neutral message that names no label', async () => {
        const res = handleRecipeError(new AiError('ai_image_rejected', REJECTED_MESSAGE), 'test');
        assert.equal(res.status, 422);
        assert.equal(res.headers.get('cache-control'), 'no-store');
        assert.deepEqual(await res.json(), { error: 'This photo can\'t be read. Upload a photo of a recipe or a dish.', code: 'ai_image_rejected' });
    });
    it('says when photos can\'t be checked, and when to try again', async () => {
        const res = handleRecipeError(new AiError('ai_moderation_unavailable', UNAVAILABLE_MESSAGE), 'test');
        assert.equal(res.status, 503);
        assert.equal(res.headers.get('retry-after'), '60');
        assert.deepEqual(await res.json(), { error: UNAVAILABLE_MESSAGE, code: 'ai_moderation_unavailable' });
    });
    it('keeps the other codes as they were', async () => {
        const notFood = handleRecipeError(new AiError('ai_not_food', 'nope'), 'test');
        assert.equal(notFood.status, 422);
        assert.equal((await notFood.json()).code, 'ai_not_food');
        assert.equal(notFood.headers.get('retry-after'), null);
        const small = handleRecipeError(new ImageError(415, 'That photo is too small to read. Please use a larger one.'), 'test');
        assert.deepEqual([small.status, (await small.json()).code], [415, 'unsupported_media_type']);
    });
});
