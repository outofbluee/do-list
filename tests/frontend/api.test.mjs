import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, listTodos, createTodo, setTodoDone, deleteTodo } from '../../todolist-frontend/api.js';

const base = 'http://localhost:8090/todos';
const task = { id: 12, name: 'Read', description: '', priority: 3, done: false };

function respond(t, response) {
    return t.mock.method(globalThis, 'fetch', async () => response);
}

test('GET preserves server order, null descriptions and legacy data', async t => {
    const list = [task, { ...task, id: 2, name: '', description: null, priority: 0 }];
    const fetch = respond(t, Response.json(list));
    assert.deepEqual(await listTodos(), list);
    assert.deepEqual(fetch.mock.calls[0].arguments, [base, { method: 'GET' }]);
});

test('GET accepts an empty list', async t => {
    respond(t, Response.json([]));
    assert.deepEqual(await listTodos(), []);
});

for (const [method, path, action, body] of [
    ['POST', '', () => createTodo(task), { name: 'Read', description: '', priority: 3 }],
    ['PATCH', '/12/done', () => setTodoDone(12, true), { done: true }],
    ['PATCH', '/12/done', () => setTodoDone(12, false), { done: false }],
    ['DELETE', '/12', () => deleteTodo(12)]
]) {
    test(method + path + ' ' + JSON.stringify(body ?? {}), async t => {
        const result = method === 'DELETE' ? [] : [task];
        const fetch = respond(t, Response.json(result));
        assert.deepEqual(await action(), result);
        const [url, options] = fetch.mock.calls[0].arguments;
        assert.equal(url, base + path);
        assert.equal(options.method, method);
        if (body) {
            assert.equal(options.headers['Content-Type'], 'application/json');
            assert.deepEqual(JSON.parse(options.body), body);
        } else assert.equal(options.body, undefined);
    });
}

for (const [status, code] of [[400, 'VALIDATION_ERROR'], [404, 'TODO_NOT_FOUND'], [500, 'INTERNAL_ERROR']]) {
    test('ProblemDetail ' + status, async t => {
        const errors = status === 400 ? [
            { field: 'name', message: 'Name must not be blank.' },
            { field: 'name', message: 'Name must be at most 255 characters.' }
        ] : [];
        const detail = 'Public message.';
        respond(t, Response.json({ status, code, detail, errors }, {
            status, headers: { 'Content-Type': 'application/problem+json' }
        }));
        await assert.rejects(createTodo(task), { status, code, detail, errors });
    });
}

for (const body of ['', '<h1>private</h1>', '{"code":']) {
    test('HTTP failure without a usable problem ' + body, async t => {
        respond(t, new Response(body, { status: 502 }));
        await assert.rejects(listTodos(), { code: 'HTTP_ERROR', status: 502, detail: '' });
    });
}

for (const body of ['', '{', '{}', '[null]', JSON.stringify([task, { ...task, done: 1 }]),
    JSON.stringify([{ ...task, id: Number.MAX_SAFE_INTEGER + 1 }])]) {
    test('rejects incompatible success ' + body, async t => {
        respond(t, new Response(body, { headers: { 'Content-Type': 'application/json' } }));
        await assert.rejects(listTodos(), { code: 'INVALID_RESPONSE' });
    });
}

test('unsafe IDs never reach fetch', async t => {
    const fetch = respond(t, Response.json([]));
    const unsafe = Number.MAX_SAFE_INTEGER + 1;
    await assert.rejects(setTodoDone(unsafe, true), { code: 'INVALID_PARAMETER' });
    await assert.rejects(deleteTodo(unsafe), { code: 'INVALID_PARAMETER' });
    assert.equal(fetch.mock.callCount(), 0);
});

test('network failure does not retry POST', async t => {
    const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('private'); });
    await assert.rejects(createTodo(task), error => error instanceof ApiError && error.code === 'NETWORK_ERROR');
    assert.equal(fetch.mock.callCount(), 1);
});

test('HTML cannot replace the list even when the content parses as JSON', async t => {
    respond(t, new Response('[]', { headers: { 'Content-Type': 'text/html' } }));
    await assert.rejects(listTodos(), { code: 'INVALID_RESPONSE' });
});
