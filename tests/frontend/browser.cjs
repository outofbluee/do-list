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
    const dueDate = page.locator('#input-new-todo-due-date');
    assert.ok(await dueDate.evaluate(el => el === document.activeElement));
    await dueDate.press('Tab');
    await page.locator('.content--add-todo .clear-due-date').press('Tab');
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
    await testEditing(page, api, requests, markup);
    await testDueDates(page, api, requests);
    assert.ok(!requests.some(r => r.method() === 'PUT'));
    assert.deepEqual(errors, []);
    console.log('Passed', requests.map(r => r.method()).join(' '));
}

async function testEditing(page, api, requests, markup) {
    const idle = () => page.waitForSelector('#btn-new-todo:enabled');
    const createForm = page.locator('.content--add-todo');
    const createName = createForm.getByRole('textbox', { name: 'Todo name', exact: true });
    const createDescription = createForm.getByRole('textbox', { name: 'Todo description' });
    const createPriority = createForm.getByRole('combobox');
    const create = createForm.getByRole('button', { name: 'Create todo' });
    const editor = page.getByRole('form', { name: 'Edit task' });
    const name = editor.getByRole('textbox', { name: 'Name', exact: true });
    const description = editor.getByRole('textbox', { name: 'Description' });
    const priority = editor.getByRole('combobox');
    const save = editor.getByRole('button', { name: 'Save' });
    const cancel = editor.getByRole('button', { name: 'Cancel' });
    const editButton = title => page.getByRole('button', { name: 'Edit ' + title, exact: true });
    const checkbox = title => page.getByRole('checkbox', { name: title, exact: true });
    const titles = page.locator('.todo-title');
    const refresh = page.getByRole('button', { name: 'Refresh list' });
    const feedback = page.locator('#feedback');
    const editStatus = editor.locator('.edit-status');
    const focused = control => control.evaluate(el => el === document.activeElement);

    for (const [title, details, rank] of [['First edit', 'Original', '3'], ['Other', '', '2']]) {
        await createName.fill(title);
        await createDescription.fill(details);
        await createPriority.selectOption(rank);
        await create.click();
        await idle();
    }
    assert.ok(await page.evaluate(() => matchMedia('(any-pointer: coarse)').matches));
    for (const button of [editButton('Other'), page.getByRole('button', { name: 'Delete Other' })]) {
        assert.ok(Number(await button.evaluate(el => getComputedStyle(el).opacity)) > 0);
    }
    await createName.fill('Creation draft');
    await createDescription.fill('Separate description');
    await createPriority.selectOption('2');
    await editButton('First edit').focus();
    await page.keyboard.press('Enter');
    assert.ok(await focused(name));
    assert.deepEqual([await name.inputValue(), await description.inputValue(), await priority.inputValue()],
        ['First edit', 'Original', '3']);
    assert.ok(await page.getByRole('button', { name: 'Delete First edit' }).isDisabled());
    assert.ok(!(await create.isDisabled()) && !(await editButton('Other').isDisabled()));
    const deleteCurrent = page.getByRole('button', { name: 'Delete First edit' });
    const firstEditRow = page.locator('#todo-list li').filter({ has: editButton('First edit') });
    const originalEndpoint = api + '/' + await firstEditRow.getAttribute('data-id');
    const edits = () => requests.filter(r => r.method() === 'PATCH' && !r.url().endsWith('/done')).length;
    const beforeSwitch = edits();
    await name.fill('Temporary name');
    await name.fill('First edit');
    await editButton('Other').click();
    assert.equal(await name.inputValue(), 'Other');
    await editButton('First edit').click();
    assert.equal(edits(), beforeSwitch);
    await name.fill('Keep while switching');
    await editButton('First edit').click();
    await page.locator('h1').click();
    await deleteCurrent.dispatchEvent('click');
    assert.equal(await name.inputValue(), 'Keep while switching');
    assert.equal(edits(), beforeSwitch);
    await page.route(originalEndpoint, route => route.abort(), { times: 1 });
    await editButton('Other').click();
    await page.waitForFunction(() => document.querySelector('.edit-status').textContent.includes('may have been saved'));
    assert.equal(await name.inputValue(), 'Keep while switching');
    assert.ok(await focused(name));
    await description.fill('Saved during switch');
    await save.click();
    await idle();
    assert.equal(await editor.count(), 0);
    assert.ok(await focused(editButton('Keep while switching')));
    await editButton('Keep while switching').click();
    await name.fill('First edit');
    await description.fill('Original');
    await editButton('Other').click();
    await page.waitForFunction(() => document.querySelector('.todo-edit [name="name"]').value === 'Other');
    assert.equal(edits(), beforeSwitch + 3);

    // Server changes alone do not make a pristine editor dirty.
    await editButton('First edit').click();
    const externalEdit = details => page.request.patch(originalEndpoint, {
        data: { name: 'First edit', description: details, priority: 3 }, maxRedirects: 0
    });
    assert.equal((await externalEdit('External change')).status(), 200);
    await refresh.click();
    await idle();
    assert.equal(await description.inputValue(), 'Original');
    await editButton('Other').click();
    assert.equal(await name.inputValue(), 'Other');
    await editButton('First edit').click();
    assert.equal(await description.inputValue(), 'External change');

    // The server can also reach the same value as the draft before a switch.
    await description.fill('Original');
    assert.equal((await externalEdit('Original')).status(), 200);
    await refresh.click();
    await idle();
    await editButton('Other').click();
    assert.equal(await name.inputValue(), 'Other');
    assert.equal(edits(), beforeSwitch + 3);
    await editButton('First edit').click();
    const count = requests.length;
    await name.fill('Discard this');
    await name.dispatchEvent('keydown', { key: 'Escape', isComposing: true });
    assert.equal(await name.inputValue(), 'Discard this');
    await name.press('Escape');
    assert.equal(requests.length, count);
    assert.ok(await focused(editButton('First edit')));
    assert.deepEqual([await createName.inputValue(), await createDescription.inputValue(), await createPriority.inputValue()],
        ['Creation draft', 'Separate description', '2']);

    await editButton('First edit').tap();
    await name.fill(' '.repeat(256));
    await editButton('Other').click();
    const validation = await editor.locator('#edit-name-error').innerText();
    assert.match(validation, /blank.*255/);
    assert.equal(await name.inputValue(), ' '.repeat(256));
    assert.equal(await page.locator('#name-error').textContent(), '');
    assert.ok(await focused(name));
    assert.equal(requests.length, count);
    const standbyOther = checkbox('Other');
    const otherDoneUrl = api + '/' + await page.locator('#todo-list li')
        .filter({ has: editButton('Other') }).getAttribute('data-id') + '/done';
    let releaseOther;
    const otherGate = new Promise(resolve => { releaseOther = resolve; });
    await page.route(otherDoneUrl, async route => {
        await otherGate;
        await route.fulfill({ status: 500, json: { code: 'INTERNAL_ERROR' } });
    }, { times: 1 });
    await Promise.all([page.waitForRequest(otherDoneUrl), standbyOther.click()]);
    try {
        assert.ok(await save.isDisabled() && await create.isDisabled() && await cancel.isDisabled());
        await standbyOther.dispatchEvent('click');
        await createForm.dispatchEvent('submit');
        await editor.dispatchEvent('submit');
    } finally {
        releaseOther();
    }
    await idle();
    assert.equal(requests.length, count + 1);
    assert.match(await feedback.innerText(), /Could not update task completion/);
    assert.match(await feedback.innerText(), /may have been saved/);
    assert.equal(await editor.locator('#edit-name-error').innerText(), validation);
    assert.match(await editor.locator('.edit-status').innerText(), /highlighted fields/);

    await description.fill('Draft across independent operations');
    for (const title of ['Other', 'First edit']) {
        for (const done of ['true', 'false']) {
            await checkbox(title).click();
            await idle();
            assert.equal(await checkbox(title).getAttribute('aria-checked'), done);
            assert.equal(await name.inputValue(), ' '.repeat(256));
            assert.equal(await description.inputValue(), 'Draft across independent operations');
        }
    }
    await createName.fill('Temporary other');
    await create.click();
    await idle();
    assert.equal(await page.getByRole('button', { name: 'Edit Temporary other' }).count(), 1);
    await page.getByRole('button', { name: 'Delete Temporary other' }).click();
    await idle();
    await refresh.click();
    await idle();
    assert.equal(edits(), beforeSwitch + 3);
    assert.equal(await name.inputValue(), ' '.repeat(256));
    assert.equal(await description.inputValue(), 'Draft across independent operations');

    await name.fill(markup);
    await description.fill(markup);
    await priority.selectOption('1');
    await name.press('Enter');
    await idle();
    assert.deepEqual(await titles.allTextContents(), [markup, 'Other']);
    assert.equal(await page.locator('img').count(), 0);
    assert.ok(await focused(editButton(markup)));
    assert.equal(await checkbox(markup).getAttribute('aria-checked'), 'false');

    await checkbox(markup).click();
    await idle();
    await editButton(markup).tap();
    assert.equal(await checkbox(markup).getAttribute('aria-checked'), 'true');
    await name.fill('Done revised');
    await description.fill('');
    await save.tap();
    await idle();
    assert.equal(await checkbox('Done revised').getAttribute('aria-checked'), 'true');
    assert.deepEqual(await titles.allTextContents(), ['Other', 'Done revised']);
    await page.reload();
    await idle();
    const row = page.locator('#todo-list li').filter({ has: editButton('Done revised') });
    assert.equal(await row.locator('.todo-description').textContent(), '');
    const endpoint = api + '/' + await row.getAttribute('data-id');

    await editButton('Done revised').click();
    await name.fill('Keep the edit draft');
    await description.fill('Draft only');
    for (const [code, status, expected] of [
        ['VALIDATION_ERROR', 400, /fields are invalid/],
        ['INTERNAL_ERROR', 500, /may have been saved/],
        ['bad response', 200, /unexpected response/],
        ['offline', 0, /may have been saved/]
    ]) {
        let release;
        const gate = new Promise(resolve => { release = resolve; });
        await page.route(endpoint, async route => {
            await gate;
            if (!status) return route.abort();
            await route.fulfill({ status, json: { code, detail: '<b>private</b>',
                errors: [markup, 'Second error.'].map(message => ({ field: 'name', message })) } });
        }, { times: 1 });
        const before = requests.length;
        await Promise.all([page.waitForRequest(endpoint), save.click()]);
        try {
            assert.ok(await name.isDisabled() && await save.isDisabled() && await cancel.isDisabled());
            await editor.dispatchEvent('submit');
            await cancel.dispatchEvent('click');
            await name.dispatchEvent('keydown', { key: 'Escape' });
        } finally {
            release();
        }
        await save.waitFor();
        await page.waitForFunction(() => !document.querySelector('.todo-edit [type="submit"]').disabled);
        assert.equal(requests.length, before + 1);
        assert.match(await editStatus.innerText(), expected);
        assert.doesNotMatch(await editStatus.innerText(), /private/);
        assert.equal(await name.inputValue(), 'Keep the edit draft');
        assert.equal(await description.inputValue(), 'Draft only');
        assert.deepEqual(await titles.allTextContents(), ['Other', 'Done revised']);
        assert.ok(!(await create.isDisabled()));
        if (status === 400) {
            assert.equal(await editor.locator('#edit-name-error').textContent(), markup + ' Second error.');
            assert.equal(await page.locator('img').count(), 0);
        }
    }

    await save.click(); // The next request reaches the API after the simulated failures.
    await idle();
    assert.equal(await checkbox('Keep the edit draft').getAttribute('aria-checked'), 'true');
    await editButton('Keep the edit draft').click();
    await name.fill('Committed once');
    await page.route(endpoint, async route => {
        const response = await route.fetch({ maxRedirects: 0 });
        assert.equal(response.status(), 200);
        await route.abort();
    }, { times: 1 });
    const patches = () => requests.filter(r => r.url() === endpoint && r.method() === 'PATCH').length;
    const beforeLost = patches();
    await save.click();
    await idle();
    assert.match(await editStatus.innerText(), /may have been saved/);
    assert.deepEqual(await titles.allTextContents(), ['Other', 'Keep the edit draft']);
    await description.fill('Changed locally after the lost response');
    await refresh.click();
    await page.waitForFunction(() => document.querySelector('#feedback').textContent.includes('Draft kept'));
    assert.deepEqual(await titles.allTextContents(), ['Other', 'Committed once']);
    assert.equal(await name.inputValue(), 'Committed once');
    assert.equal(await description.inputValue(), 'Changed locally after the lost response');
    assert.equal(await page.locator('#todo-list li').filter({ has: editButton('Committed once') })
        .locator('.todo-description').textContent(), 'Draft only');
    assert.equal(patches(), beforeLost + 1);

    // Another client deletes this test task. The next edit gets a real 404.
    const removed = await page.request.delete(endpoint, { maxRedirects: 0 });
    assert.equal(removed.status(), 200);
    await name.fill('Keep even if missing');
    await save.click();
    await idle();
    assert.match(await editStatus.innerText(), /no longer exists/);
    await refresh.click();
    await page.waitForFunction(() => document.querySelector('#feedback').textContent.includes('was not found'));
    assert.deepEqual(await titles.allTextContents(), ['Other']);
    assert.equal(await name.inputValue(), 'Keep even if missing');
    assert.ok(await save.isDisabled() && !(await cancel.isDisabled()));
    const beforeMissing = patches();
    await editButton('Other').click();
    assert.equal(await name.inputValue(), 'Keep even if missing');
    await checkbox('Other').click();
    await idle();
    assert.equal(await checkbox('Other').getAttribute('aria-checked'), 'true');
    assert.equal(await name.inputValue(), 'Keep even if missing');
    await editor.dispatchEvent('submit');
    await cancel.click();
    assert.equal(patches(), beforeMissing);
    assert.ok(await focused(createName));

    await createName.fill('Vanishing destination');
    await create.click();
    await idle();
    const destination = page.locator('#todo-list li').filter({ has: editButton('Vanishing destination') });
    const destinationUrl = api + '/' + await destination.getAttribute('data-id');
    await editButton('Other').click();
    await description.fill('Saved even if destination disappeared');
    assert.equal((await page.request.delete(destinationUrl, { maxRedirects: 0 })).status(), 200);
    await editButton('Vanishing destination').click();
    await idle();
    assert.equal(await editor.count(), 0);
    assert.match(await feedback.innerText(), /Changes saved.*requested task no longer exists/);
    assert.equal(await page.locator('#todo-list .todo-description').textContent(), 'Saved even if destination disappeared');

    // The client must open legacy values for correction, even when it cannot save them.
    const legacyName = 'L'.repeat(256);
    await page.route(api, async route => {
        const response = await route.fetch({ maxRedirects: 0 });
        const list = await response.json();
        await route.fulfill({ json: list.map(todo => ({ ...todo, name: legacyName, priority: 0 })) });
    }, { times: 1 });
    await page.reload();
    await idle();
    await editButton(legacyName).click();
    assert.equal(await name.inputValue(), legacyName);
    const beforeInvalid = requests.length;
    await save.click();
    assert.match(await editor.locator('#edit-name-error').innerText(), /255/);
    assert.match(await editor.locator('#edit-priority-error').innerText(), /P1 to P3/);
    assert.equal(requests.length, beforeInvalid);
    await name.press('Escape');
    await idle();
    assert.ok(await focused(editButton(legacyName)));
}

async function testDueDates(page, api, requests) {
    const past = '1904-02-29';
    const future = '9990-12-31';
    const later = '9991-01-01';
    const createForm = page.locator('.content--add-todo');
    const createName = page.locator('#input-new-todo-name');
    const createDate = createForm.getByLabel('Due date', { exact: true });
    const create = createForm.getByRole('button', { name: 'Create todo' });
    const editor = page.getByRole('form', { name: 'Edit task' });
    const name = editor.getByRole('textbox', { name: 'Name', exact: true });
    const date = editor.getByLabel('Due date', { exact: true });
    const save = editor.getByRole('button', { name: 'Save' });
    const refresh = page.getByRole('button', { name: 'Refresh list' });
    const edit = title => page.getByRole('button', { name: 'Edit ' + title, exact: true });
    const row = title => page.locator('#todo-list li').filter({ has: edit(title) });
    const done = title => page.getByRole('checkbox', { name: title, exact: true });
    const idle = () => page.waitForSelector('#btn-new-todo:enabled');
    const edits = () => requests.filter(request => request.method() === 'PATCH' && !request.url().endsWith('/done')).length;
    const shownDate = title => row(title).locator('time').getAttribute('datetime');
    const overdue = title => row(title).locator('.todo-overdue').isVisible();

    assert.equal(await createDate.inputValue(), '');
    await createName.fill('Date optional');
    await createDate.fill('0999-12-31');
    const beforeInvalid = requests.length;
    await create.click();
    assert.match(await page.locator('#due-date-error').innerText(), /valid due date/);
    assert.equal(requests.length, beforeInvalid);
    await createForm.getByRole('button', { name: 'Clear due date' }).click();
    assert.equal(await createDate.inputValue(), '');

    // Native segmented entry can have an empty value while a date is incomplete.
    await createDate.press('ArrowUp');
    assert.ok(await createDate.evaluate(input => input.validity.badInput && input.value === ''));
    await create.click();
    assert.match(await page.locator('#due-date-error').innerText(), /valid due date/);
    assert.equal(requests.length, beforeInvalid);
    await createForm.getByRole('button', { name: 'Clear due date' }).click();

    await createDate.fill(past);
    await page.route(api, route => route.fulfill({
        status: 400, contentType: 'application/problem+json',
        json: { code: 'VALIDATION_ERROR', errors: [{ field: 'dueDate', message: 'Rejected creation date.' }] }
    }), { times: 1 });
    await create.click();
    await idle();
    assert.equal(await page.locator('#due-date-error').innerText(), 'Rejected creation date.');
    assert.equal(await createName.inputValue(), 'Date optional');
    assert.equal(await createDate.inputValue(), past);

    const beforeCreations = requests.filter(request => request.method() === 'POST').length;
    for (const [title, value] of [['Date optional', ''], ['Date past', past], ['Date future', future]]) {
        await createName.fill(title);
        await createDate.fill(value);
        await create.tap();
        await idle();
        assert.equal(await createDate.inputValue(), '');
    }
    assert.deepEqual(requests.filter(request => request.method() === 'POST').slice(beforeCreations)
        .map(request => request.postDataJSON().dueDate), [null, past, future]);
    assert.ok(!await row('Date optional').locator('.todo-due').isVisible());
    assert.ok(!await overdue('Date optional'));
    assert.equal(await shownDate('Date past'), past);
    assert.equal(await row('Date past').locator('time').innerText(), '29 Feb 1904');
    assert.ok(await overdue('Date past'));
    assert.equal(await shownDate('Date future'), future);
    assert.ok(!await overdue('Date future'));

    for (const checked of [true, false]) {
        await done('Date past').click();
        await idle();
        assert.equal(await shownDate('Date past'), past);
        assert.equal(await overdue('Date past'), !checked);
        assert.deepEqual(requests.at(-1).postDataJSON(), { done: checked });
    }

    const beforeSwitches = edits();
    await edit('Date optional').tap();
    assert.equal(await date.inputValue(), '');
    await edit('Date future').click();
    assert.equal(await date.inputValue(), future);
    await date.fill(later);
    await date.fill(future);
    await edit('Date optional').click();
    assert.equal(edits(), beforeSwitches);

    // A partial date cannot be mistaken for an unchanged null on switch.
    await date.press('ArrowUp');
    assert.ok(await date.evaluate(input => input.validity.badInput && input.value === ''));
    await edit('Date future').click();
    assert.equal(await name.inputValue(), 'Date optional');
    assert.match(await editor.locator('#edit-due-date-error').innerText(), /valid due date/);
    assert.equal(edits(), beforeSwitches);
    await editor.getByRole('button', { name: 'Clear due date' }).click();

    await date.fill(later);
    await edit('Date future').click();
    await idle();
    assert.equal(await name.inputValue(), 'Date future');
    assert.equal(await shownDate('Date optional'), later);
    assert.equal(edits(), beforeSwitches + 1);
    await date.fill(past);
    await date.press('Escape');
    assert.equal(await shownDate('Date future'), future);
    assert.equal(edits(), beforeSwitches + 1);

    await edit('Date past').tap();
    const path = api + '/' + await row('Date past').getAttribute('data-id');
    await date.fill(later);
    for (const title of ['Date future', 'Date past']) {
        for (const checked of [true, false]) {
            await done(title).click();
            await idle();
            assert.equal(await done(title).getAttribute('aria-checked'), String(checked));
            assert.equal(await date.inputValue(), later);
            assert.equal(await shownDate('Date past'), past);
        }
    }
    await refresh.click();
    await idle();
    const confirmed = await (await page.request.get(api, { maxRedirects: 0 })).json();
    assert.deepEqual(await page.locator('.todo-title').allTextContents(), confirmed.map(task => task.name));
    assert.equal(await date.inputValue(), later);
    assert.ok(await overdue('Date past'));
    assert.equal(edits(), beforeSwitches + 1);

    await page.route(path, route => route.fulfill({
        status: 400, contentType: 'application/problem+json',
        json: { code: 'VALIDATION_ERROR', errors: [{ field: 'dueDate', message: 'Rejected due date.' }] }
    }), { times: 1 });
    await edit('Date future').click();
    await idle();
    assert.equal(await name.inputValue(), 'Date past');
    assert.equal(await date.inputValue(), later);
    assert.equal(await editor.locator('#edit-due-date-error').innerText(), 'Rejected due date.');
    assert.equal(await page.locator('#due-date-error').textContent(), '');

    await page.route(path + '/done', route => route.abort(), { times: 1 });
    await done('Date past').click();
    await idle();
    assert.equal(await date.inputValue(), later);
    assert.equal(await editor.locator('#edit-due-date-error').innerText(), 'Rejected due date.');

    const incompatible = confirmed.map(task => ({ ...task, overdue: undefined }));
    await page.route(path, route => route.fulfill({ json: incompatible }), { times: 1 });
    await save.click();
    await idle();
    assert.match(await editor.locator('.edit-status').innerText(), /unexpected response/);
    assert.equal(await date.inputValue(), later);
    assert.equal(await shownDate('Date past'), past);

    await page.route(path, async route => {
        const result = await route.fetch({ maxRedirects: 0 });
        assert.equal(result.status(), 200);
        await route.abort();
    }, { times: 1 });
    const beforeLost = edits();
    await save.click();
    await idle();
    assert.match(await editor.locator('.edit-status').innerText(), /may have been saved/);
    assert.equal(await shownDate('Date past'), past);
    await date.fill(future);
    await refresh.click();
    await idle();
    assert.equal(await shownDate('Date past'), later);
    assert.equal(await date.inputValue(), future);
    assert.ok(!await overdue('Date past'));
    assert.equal(edits(), beforeLost + 1);

    await done('Date past').click();
    await idle();
    await date.fill(past);
    await save.tap();
    await idle();
    assert.equal(await done('Date past').getAttribute('aria-checked'), 'true');
    assert.equal(await shownDate('Date past'), past);
    assert.ok(!await overdue('Date past'));
    await edit('Date past').click();
    await name.fill('Date renamed');
    await save.click();
    await idle();
    assert.equal(requests.at(-1).postDataJSON().dueDate, past);

    await edit('Date optional').click();
    await editor.getByRole('button', { name: 'Clear due date' }).tap();
    await save.click();
    await idle();
    assert.equal(requests.at(-1).postDataJSON().dueDate, null);
    await page.reload();
    await idle();
    assert.ok(!await row('Date optional').locator('.todo-due').isVisible());
    assert.equal(await shownDate('Date renamed'), past);
    assert.equal(await shownDate('Date future'), future);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await edit('Date renamed').tap();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await date.press('Escape');

    for (const title of ['Date optional', 'Date renamed', 'Date future']) {
        await row(title).getByRole('button', { name: 'Delete ' + title, exact: true }).click();
        await idle();
    }
}

async function testMouseActions(page, frontend) {
    await page.goto(frontend);
    await page.waitForSelector('#btn-new-todo:enabled');
    assert.ok(await page.evaluate(() => matchMedia('(hover: hover) and (pointer: fine)').matches));
    const row = page.locator('#todo-list li').filter({ hasText: 'Other' });
    const actions = row.locator('.btn-edit, .btn-delete');
    const opacity = () => actions.evaluateAll(buttons => buttons.map(button => getComputedStyle(button).opacity));
    const waitForOpacity = value => page.waitForFunction(expected => {
        const buttons = document.querySelectorAll('#todo-list .btn-edit, #todo-list .btn-delete');
        return buttons.length === 2 && [...buttons].every(button => getComputedStyle(button).opacity === expected);
    }, value);
    const bounds = await actions.first().boundingBox();
    await waitForOpacity('0');
    await row.hover();
    await waitForOpacity('1');
    assert.deepEqual(await actions.first().boundingBox(), bounds);
    assert.deepEqual(await opacity(), ['1', '1']);
    await page.locator('h1').hover();
    await waitForOpacity('0');
    await page.locator('#btn-new-todo').focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    assert.ok(await actions.first().evaluate(el => el === document.activeElement));
    await waitForOpacity('1');
    await page.keyboard.press('Enter');
    const editor = page.getByRole('form', { name: 'Edit task' });
    assert.ok(await editor.getByRole('button', { name: 'Save' }).isVisible());
    assert.ok(await editor.getByRole('button', { name: 'Cancel' }).isVisible());
    await editor.getByRole('textbox', { name: 'Name', exact: true }).press('Escape');
}

async function run() {
    const root = resolve(__dirname, '../..');
    const files = new Map();
    for (const file of ['index.html', 'style.css', 'api.js', 'config.js', 'dates.js', 'script.js', 'assets/favicon.ico']) {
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
        await withPage(frontend, base, page => testMouseActions(page, frontend), { hasTouch: false });
    } finally {
        stop();
    }
}

run().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});
