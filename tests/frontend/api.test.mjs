import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { ApiError, listTodos, createTodo, editTodo, setTodoDone, deleteTodo } from '../../todolist-frontend/api.js';

import { formatDueDate, isIsoDate } from '../../todolist-frontend/dates.js';

const base = 'http://localhost:8090/todos';
const task = { id: 12, name: 'Read', description: '', priority: 3, done: false, dueDate: null, overdue: false };

const localConfig = await readFile(new URL('../../todolist-frontend/api-url.txt', import.meta.url), 'utf8');

function mockApi(t, send, config = localConfig) {
    const api = t.mock.fn(send);
    t.mock.method(globalThis, 'fetch', async (url, options) => {
        if (url instanceof URL && url.pathname.endsWith('/api-url.txt')) {
            assert.equal(options.cache, 'no-store');
            return new Response(config);
        }
        return api(url, options);
    });
    return api;
}

function respond(t, response) {
    return mockApi(t, async () => response);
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
    ['POST', '', () => createTodo(task), { name: 'Read', description: '', priority: 3, dueDate: null }],
    ['POST', '', () => createTodo({ ...task, dueDate: '2000-02-29', overdue: true, extra: 'ignored' }),
        { name: 'Read', description: '', priority: 3, dueDate: '2000-02-29' }],
    ['PATCH', '/12', () => editTodo(12, { ...task, description: null, extra: 'ignored' }),
        { name: 'Read', description: null, priority: 3, dueDate: null }],
    ['PATCH', '/12', () => editTodo(12, { ...task, dueDate: '2027-01-15', overdue: true }),
        { name: 'Read', description: '', priority: 3, dueDate: '2027-01-15' }],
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
    for (const id of [unsafe, 0, -1, 1.5, '12']) {
        await assert.rejects(editTodo(id, task), { code: 'INVALID_PARAMETER' });
    }
    assert.equal(fetch.mock.callCount(), 0);
});

test('network failure does not retry POST', async t => {
    const fetch = mockApi(t, async () => { throw new TypeError('private'); });
    await assert.rejects(createTodo(task), error => error instanceof ApiError && error.code === 'NETWORK_ERROR');
    assert.equal(fetch.mock.callCount(), 1);
});

test('HTML cannot replace the list even when the content parses as JSON', async t => {
    respond(t, new Response('[]', { headers: { 'Content-Type': 'text/html' } }));
    await assert.rejects(listTodos(), { code: 'INVALID_RESPONSE' });
});

test('custom public URL preserves the base path and normalizes trailing slashes', async t => {
    const client = await import('../../todolist-frontend/api.js?custom-config');
    const fetch = mockApi(t, async () => Response.json([]), '  https://api.example:8443/tasks///\n');
    await client.listTodos();
    await client.setTodoDone(12, false);
    await client.editTodo(12, { ...task, priority: 1, dueDate: '2027-01-15' });
    assert.equal(fetch.mock.calls[0].arguments[0], 'https://api.example:8443/tasks/todos');
    assert.deepEqual(fetch.mock.calls[1].arguments, ['https://api.example:8443/tasks/todos/12/done', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: '{"done":false}'
    }]);
    assert.deepEqual(fetch.mock.calls[2].arguments, ['https://api.example:8443/tasks/todos/12', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: '{"name":"Read","description":"","priority":1,"dueDate":"2027-01-15"}'
    }]);
});

test('edit exposes ProblemDetail and rejects an incompatible success', async t => {
    const errors = [{ field: 'dueDate', message: 'Due date must be between 1000-01-01 and 9999-12-31.' }];
    const responses = [
        Response.json({ code: 'VALIDATION_ERROR', errors }, {
            status: 400, headers: { 'Content-Type': 'application/problem+json' }
        }),
        Response.json([{ ...task, done: 'false' }])
    ];
    mockApi(t, async () => responses.shift());
    await assert.rejects(editTodo(12, task), { code: 'VALIDATION_ERROR', status: 400, errors });
    await assert.rejects(editTodo(12, task), { code: 'INVALID_RESPONSE', status: 200 });
});

test('edit reports network failure without retrying', async t => {
    const fetch = mockApi(t, async () => { throw new TypeError('private'); });
    await assert.rejects(editTodo(12, task), { code: 'NETWORK_ERROR' });
    assert.equal(fetch.mock.callCount(), 1);
});

for (const [index, value] of ['', 'javascript:alert(1)', 'ftp://api.example', '//api.example',
    'https:///api.example', 'https://', 'https://api.example:65536', 'https://api.example:',
    'https://user@api.example', 'https://@api.example',
    'https://api.example/?q=value', 'https://api.example/#fragment', 'https://api example', 'https://api.example\\path']
    .entries()) {
    test('invalid public URL blocks API calls ' + JSON.stringify(value), async t => {
        const client = await import('../../todolist-frontend/api.js?invalid-config=' + index);
        const fetch = mockApi(t, async () => Response.json([]), value);
        await assert.rejects(client.listTodos(), { code: 'INVALID_API_CONFIGURATION' });
        assert.equal(fetch.mock.callCount(), 0);
    });
}

test('a missing public config can be retried without calling the API with a fallback', async t => {
    const client = await import('../../todolist-frontend/api.js?missing-config');
    const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 404 }));
    await assert.rejects(client.listTodos(), { code: 'INVALID_API_CONFIGURATION' });
    assert.equal(fetch.mock.callCount(), 1);
    const api = mockApi(t, async () => Response.json([]));
    assert.deepEqual(await client.listTodos(), []);
    assert.equal(api.mock.calls[0].arguments[0], base);
});


test('GET accepts optional dates and trusts the backend overdue flag', async t => {
    const rows = [
        { ...task, dueDate: '9999-12-31', overdue: true },
        { ...task, id: 13, dueDate: '2000-02-29', overdue: false },
        { ...task, id: 14, done: true, dueDate: '1000-01-01' },
        { ...task, id: 15 }
    ];
    respond(t, Response.json(rows));
    assert.deepEqual(await listTodos(), rows);
});

for (const [label, changes] of [
    ['missing dueDate', { dueDate: undefined }],
    ['missing overdue', { overdue: undefined }],
    ['non-boolean overdue', { overdue: 0 }],
    ['null overdue', { overdue: null }],
    ['impossible date', { dueDate: '1900-02-29' }],
    ['below supported range', { dueDate: '0999-12-31' }],
    ['expanded year', { dueDate: '10000-01-01' }],
    ['date with time', { dueDate: '2027-01-15T00:00:00Z' }],
    ['empty date', { dueDate: '' }],
    ['numeric date', { dueDate: 20270115 }]
]) {
    test('GET rejects a task with ' + label, async t => {
        respond(t, Response.json([task, { ...task, id: 13, ...changes }]));
        await assert.rejects(listTodos(), { code: 'INVALID_RESPONSE', status: 200 });
    });
}

test('civil date validation handles calendar boundaries without an instant', () => {
    for (const date of ['1000-01-01', '1582-10-10', '2000-02-29', '2024-02-29', '9999-12-31']) {
        assert.equal(isIsoDate(date), true, date);
    }
    for (const date of ['0999-12-31', '1900-02-29', '2100-02-29', '2027-04-31', '2027-00-01',
        '2027-01-00', '2027-01-32', '2027-13-01', '2027-1-01', ' 2027-01-01', '2027-01-01\n']) {
        assert.equal(isIsoDate(date), false, date);
    }
});

test('civil date formatting preserves its day and year', () => {
    assert.equal(formatDueDate('2027-01-14'), '14 Jan 2027');
    assert.equal(formatDueDate('1000-01-01'), '1 Jan 1000');
    assert.equal(formatDueDate('2000-02-29'), '29 Feb 2000');
    assert.equal(formatDueDate('9999-12-31'), '31 Dec 9999');
});
