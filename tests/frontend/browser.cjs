const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { createServer } = require('node:http');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { randomUUID } = require('node:crypto');
const { withPage } = require('../regression/browser.cjs');

async function test(page, frontend, api) {
    const requests = [];
    const errors = [];
    page.setDefaultTimeout(4000);
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
        const resourceFailure = message.text().startsWith('Failed to load resource:')
            && message.location().url.startsWith(api);
        if (message.type() === 'error' && !resourceFailure) {
            errors.push(message.text());
        }
    });
    page.on('request', request => {
        if (request.url().startsWith(api)) requests.push(request);
    });
    const name = page.locator('#input-new-todo-name');
    const description = page.locator('#input-new-todo-description');
    const priority = page.locator('#priority-btn');
    const submit = page.locator('#btn-new-todo');
    const titles = page.locator('.todo-title');
    const status = page.getByRole('status');
    const refresh = page.locator('#refresh');
    const idle = () => page.waitForSelector('#btn-new-todo:enabled');
    const markup = '<img src=x onerror="window.injected=true">';
    let failInitial;
    const firstLoad = new Promise(resolve => { failInitial = resolve; });
    await page.route(api, async route => {
        await firstLoad;
        await route.abort();
    }, { times: 1 });
    await page.goto(frontend);
    assert.match(await status.innerText(), /Loading tasks/);
    assert.ok(await submit.isDisabled());
    failInitial();
    await refresh.waitFor();
    assert.match(await status.innerText(), /reach/);
    await refresh.click();
    await idle();
    assert.match(await status.innerText(), /No tasks yet/);
    assert.equal(await priority.inputValue(), '3');

    await name.fill(' '.repeat(256));
    await description.fill('x'.repeat(256));
    await submit.click();
    assert.match(await status.innerText(), /blank.*255/);
    assert.equal(await description.getAttribute('aria-invalid'), 'true');
    assert.equal(requests.length, 2);
    await name.fill(markup);
    await description.fill(markup);
    await priority.selectOption('2');
    await submit.click();
    await idle();
    assert.equal(await name.inputValue(), '');
    assert.equal(await description.inputValue(), '');
    assert.equal(await priority.inputValue(), '3');
    assert.equal(await titles.innerText(), markup);
    assert.equal(await page.locator('.todo-description').innerText(), markup);
    assert.equal(await page.locator('img').count(), 0);

    await name.fill('First');
    await name.press('Enter');
    assert.equal(await description.evaluate(el => el === document.activeElement), true);
    await priority.selectOption('1');
    await description.press('Enter');
    await idle();
    assert.deepEqual(await titles.allTextContents(), ['First', markup]);
    const check = page.getByRole('checkbox', { name: 'First' });
    await name.press('Tab');
    await description.press('Tab');
    await priority.press('Tab');
    await submit.press('Tab');
    assert.ok(await check.evaluate(el => el === document.activeElement));
    await page.keyboard.press('Space');
    await idle();
    assert.equal(await check.getAttribute('aria-checked'), 'true');
    assert.deepEqual(await titles.allTextContents(), [markup, 'First']);
    await check.click();
    await idle();
    assert.equal(await check.getAttribute('aria-checked'), 'false');
    assert.deepEqual(requests.filter(r => r.method() === 'PATCH').map(r => r.postDataJSON()),
        [{ done: true }, { done: false }]);

    await name.fill('Draft');
    await description.fill('Keep me');
    await priority.selectOption('2');
    for (const [code, http, expected] of [
        ['VALIDATION_ERROR', 400, /First error. Second error/],
        ['INTERNAL_ERROR', 500, /may have been saved/],
        ['bad response', 200, /unexpected response/],
        ['offline', 0, /may have been saved/]
    ]) {
        let release;
        const gate = new Promise(resolve => { release = resolve; });
        await page.route(api, async route => {
            await gate;
            if (!http) return route.abort();
            await route.fulfill({ status: http, json: { code, detail: 'private',
                errors: ['First error.', 'Second error.'].map(message => ({ field: 'name', message })) } });
        }, { times: 1 });
        const count = requests.length;
        await Promise.all([page.waitForRequest(api), submit.click()]);
        assert.ok(await name.isDisabled() && await priority.isDisabled() && await check.isDisabled());
        await page.locator('form').dispatchEvent('submit');
        await check.dispatchEvent('click');
        release();
        await idle();
        assert.equal(requests.length, count + 1);
        assert.match(await status.innerText(), expected);
        assert.doesNotMatch(await status.innerText(), /private/);
        assert.deepEqual([await name.inputValue(), await description.inputValue(), await priority.inputValue()],
            ['Draft', 'Keep me', '2']);
        assert.deepEqual(await titles.allTextContents(), ['First', markup]);
    }
    await page.route(api + '/*/done', route => route.fulfill({ status: 404, json: { code: 'TODO_NOT_FOUND' } }), { times: 1 });
    await check.click();
    await idle();
    assert.match(await status.innerText(), /no longer exists/);
    assert.equal(await check.getAttribute('aria-checked'), 'false');
    await refresh.click();
    await idle();
    const remove = page.getByRole('button', { name: 'Delete First' });
    await page.route(api + '/*', route => route.fulfill({
        status: 502, contentType: 'text/html', body: '<h1>private</h1>'
    }), { times: 1 });
    await remove.click();
    await idle();
    assert.doesNotMatch(await status.innerText(), /private/);
    assert.deepEqual(await titles.allTextContents(), ['First', markup]);
    await remove.click();
    await idle();
    await page.reload();
    await idle();
    assert.deepEqual(await titles.allTextContents(), [markup]);
    await page.locator('.btn-delete').click();
    await idle();
    assert.equal(await titles.count(), 0);

    // The server commits a real POST but the browser loses its response.
    await page.route(api, async route => {
        const response = await route.fetch({ maxRedirects: 0 });
        assert.equal(response.status(), 200);
        await route.abort();
    }, { times: 1 });
    await page.setViewportSize({ width: 375, height: 740 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const posts = () => requests.filter(r => r.method() === 'POST').length;
    const before = posts();
    await name.fill('Saved once');
    await submit.tap();
    await idle();
    assert.match(await status.innerText(), /may have been saved/);
    assert.equal(await name.inputValue(), 'Saved once');
    assert.equal(await titles.count(), 0);
    await refresh.click();
    await idle();
    assert.equal(posts(), before + 1);
    assert.deepEqual(await titles.allTextContents(), ['Saved once']);
    assert.equal(await name.inputValue(), 'Saved once');
    await page.locator('.btn-delete').tap();
    await idle();
    assert.equal(await titles.count(), 0);
    assert.ok(!requests.some(r => r.method() === 'PUT'));
    assert.deepEqual(errors, []);
    console.log('Passed', requests.map(r => r.method()).join(' '));
}

async function run() {
    const root = resolve(__dirname, '../..');
    const files = new Map();
    for (const file of ['index.html', 'style.css', 'api.js', 'config.js', 'script.js', 'assets/favicon.ico']) {
        const type = { html: 'text/html', js: 'text/javascript', css: 'text/css', ico: 'image/x-icon' };
        files.set('/' + file, [type[file.split('.').pop()], readFileSync(resolve(root, 'todolist-frontend', file))]);
    }
    const server = createServer((request, response) => {
        const file = files.get(request.url === '/' ? '/index.html' : request.url);
        if (!file) return response.writeHead(404).end();
        response.writeHead(200, { 'Content-Type': file[0] }).end(file[1]);
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const frontend = 'http://127.0.0.1:' + server.address().port;
    const context = '/test-' + randomUUID();
    const args = ['spring-boot:test-run', '-Dspring-boot.run.profiles=test',
        '-Dspring-boot.run.arguments=--server.port=0 --server.address=127.0.0.1 --server.servlet.context-path=' + context];
    const backend = spawn('./mvnw', args, {
        cwd: resolve(root, 'todolist-backend'), detached: true, stdio: ['ignore', 'pipe', 'ignore'],
        env: {
            PATH: process.env.PATH, HOME: process.env.HOME,
            TODO_CORS_ALLOWED_ORIGINS: frontend,
            SPRING_DATASOURCE_URL: 'jdbc:mysql://127.0.0.1:1/unused',
            SPRING_DATASOURCE_DRIVER_CLASS_NAME: 'com.mysql.cj.jdbc.Driver'
        }
    });
    function stop() {
        server.close();
        if (backend.pid && backend.exitCode === null && !backend.killed) {
            try { process.kill(-backend.pid, 'SIGTERM'); } catch (error) {
                if (error.code !== 'ESRCH') throw error;
            }
        }
    }
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
    try {
        const port = await new Promise((ready, reject) => {
            let output = '';
            const timer = setTimeout(() => reject(new Error('Timeout iniciando H2')), 90000);
            backend.once('error', error => {
                clearTimeout(timer);
                reject(error);
            });
            backend.once('exit', () => {
                clearTimeout(timer);
                reject(new Error('O backend de teste encerrou antes de iniciar.'));
            });
            backend.stdout.setEncoding('utf8').on('data', chunk => {
                output += chunk;
                const match = output.match(/Tomcat started on port (\d+) .*context path '([^']+)'/);
                if (!match) return;
                clearTimeout(timer);
                backend.stdout.removeAllListeners('data');
                backend.stdout.resume();
                if (match[2] !== context || !output.includes('profile is active: "test"')
                    || !output.includes('Database JDBC URL [jdbc:h2:mem:')) {
                    return reject(new Error('Identidade do backend H2 não confirmada.'));
                }
                ready(match[1]);
            });
        });
        const base = 'http://127.0.0.1:' + port + context;
        files.set('/api-url.txt', ['text/plain', base]);
        await withPage(frontend, base, page => test(page, frontend, base + '/todos'));
    } finally {
        stop();
    }
}

run().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});
