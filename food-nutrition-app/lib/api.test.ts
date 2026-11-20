import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { errorLogLine } from './api';

describe('errorLogLine', () => {
    it('logs the name, a scrubbed message and code locations, never the error object', () => {
        const err = Object.assign(new TypeError('no account for someone@example.com?token=abc123'), { requestBody: 'secret recipe text' });
        const line = JSON.parse(errorLogLine(err, 'recipes/parse'));
        assert.equal(line.context, 'recipes/parse');
        assert.equal(line.name, 'TypeError');
        assert.doesNotMatch(line.message, /someone@example\.com|abc123/);
        assert.ok(Array.isArray(line.at) && line.at.length > 0);
        assert.doesNotMatch(JSON.stringify(line), /secret recipe text/);
    });
    it('cuts long messages short, and handles things that aren\'t errors', () => {
        assert.ok(JSON.parse(errorLogLine(new Error('x'.repeat(5000)), 'c')).message.length <= 300);
        const line = JSON.parse(errorLogLine('plain string', 'c'));
        assert.equal(line.name, 'string');
        assert.deepEqual(line.at, []);
    });
});
