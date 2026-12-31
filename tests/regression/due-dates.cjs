const assert = require('node:assert/strict');

const past = '1904-02-29';
const future = '9999-12-31';

function assertOverdue(list, days) {
    for (const task of list) {
        assert.ok(Object.hasOwn(task, 'dueDate'));
        assert.ok(task.dueDate === null || /^\d{4}-\d{2}-\d{2}$/.test(task.dueDate));
        assert.equal(typeof task.overdue, 'boolean');
    }
    assert.ok(days.some(day => list.every(task =>
        task.overdue === (!task.done && task.dueDate !== null && task.dueDate < day))));
}

function referenceDay(zone) {
    const parts = new Intl.DateTimeFormat('en', {
        timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts();
    const part = type => parts.find(item => item.type === type).value;
    return [part('year'), part('month'), part('day')].join('-');
}

function persisted(list) {
    return list.map(({ overdue, ...task }) => task).sort((a, b) => a.id - b.id);
}

function assertRender(task, row) {
    return Promise.all([
        row.locator('time').getAttribute('datetime'),
        row.locator('.todo-due').isVisible(),
        row.locator('.todo-overdue').isVisible(),
        row.getByRole('checkbox').getAttribute('aria-checked')
    ]).then(values => assert.deepEqual(values, [
        task.dueDate, task.dueDate !== null, task.overdue, String(task.done)
    ]));
}

async function exerciseDateEditor(page, request, calls, idle) {
    const editor = page.getByRole('form', { name: 'Edit task' });
    const editName = editor.getByRole('textbox', { name: 'Name', exact: true });
    const date = editor.getByLabel('Due date', { exact: true });
    const save = editor.getByRole('button', { name: 'Save' });
    const edit = title => page.getByRole('button', { name: 'Edit ' + title, exact: true });
    const done = title => page.getByRole('checkbox', { name: title, exact: true });
    const row = id => page.locator('#todo-list li[data-id="' + id + '"]');
    const patches = () => calls.filter(method => method === 'PATCH').length;
    const tasks = new Map();
    async function confirmed(title, dueDate, completed = false) {
        const task = (await request('GET')).find(item => item.name === title);
        assert.ok(task);
        if (tasks.has(title)) assert.equal(task.id, tasks.get(title));
        else tasks.set(title, task.id);
        assert.equal(task.dueDate, dueDate);
        assert.equal(task.done, completed);
        await assertRender(task, row(task.id));
        return task;
    }

    for (const [title, dueDate] of [['No Date', null], ['Past Date', past], ['Future Date', future]]) {
        await page.locator('#input-new-todo-name').fill(title);
        await page.locator('#input-new-todo-due-date').fill(dueDate ?? '');
        await page.locator('#btn-new-todo').click();
        await idle();
        const task = await confirmed(title, dueDate);
        assert.equal(task.overdue, dueDate === past);
    }
    assert.equal(await row(tasks.get('Past Date')).locator('time').innerText(), '29 Feb 1904');
    assert.equal(await row(tasks.get('Future Date')).locator('time').innerText(), '31 Dec 9999');
    for (const state of [true, false]) {
        await done('Past Date').click();
        await idle();
        assert.equal((await confirmed('Past Date', past, state)).overdue, !state);
    }

    const beforeSwitch = patches();
    await edit('No Date').click();
    await edit('Future Date').click();
    assert.equal(await date.inputValue(), future);
    await edit('No Date').click();
    assert.equal(await editName.inputValue(), 'No Date');
    assert.equal(await date.inputValue(), '');
    assert.equal(patches(), beforeSwitch);
    await date.fill(past);
    await edit('Future Date').click();
    await idle();
    assert.equal(await editName.inputValue(), 'Future Date');
    assert.equal(patches(), beforeSwitch + 1);
    await confirmed('No Date', past);

    // The independent PATCH changes done while the new civil date is still local.
    await date.fill('9998-12-31');
    await done('Future Date').click();
    await idle();
    assert.equal(await date.inputValue(), '9998-12-31');
    await confirmed('Future Date', future, true);
    await date.fill(past);
    await save.click();
    await idle();
    assert.equal((await confirmed('Future Date', past, true)).overdue, false);

    for (const [field, change] of [
        ['name', async () => editName.fill('Renamed Date')],
        ['description', async () => editor.getByRole('textbox', { name: 'Description' }).fill('Kept its date')],
        ['priority', async () => editor.getByRole('combobox').selectOption('1')]
    ]) {
        await edit(field === 'name' ? 'Future Date' : 'Renamed Date').click();
        assert.equal(await date.inputValue(), past);
        await change();
        await save.click();
        await idle();
        const task = await confirmed('Renamed Date', past, true);
        assert.equal(task.id, tasks.get('Future Date'));
        if (field === 'description') assert.equal(task.description, 'Kept its date');
        if (field === 'priority') assert.equal(task.priority, 1);
    }

    await edit('No Date').click();
    await editor.getByRole('button', { name: 'Clear due date' }).click();
    await save.click();
    await idle();
    await confirmed('No Date', null);
    await edit('Past Date').click();
    await date.fill(future);
    const beforeReload = patches();
    await page.reload();
    await idle();
    assert.equal(await editor.count(), 0);
    assert.equal(patches(), beforeReload);
    await confirmed('Past Date', past);
    await confirmed('Renamed Date', past, true);
    await confirmed('No Date', null);
}

async function exerciseDateContract(request, readDate) {
    const fields = { name: 'REST dates', description: '', priority: 2 };
    const existing = persisted(await request('GET'));
    const created = await request('POST', '', { ...fields, dueDate: null, id: 1, done: true, overdue: true });
    const item = created.find(task => task.name === fields.name);
    assert.ok(Number.isSafeInteger(item.id) && item.id > 1);
    assert.deepEqual(item, { ...fields, id: item.id, dueDate: null, done: false, overdue: false });
    const path = '/' + item.id;
    for (const dueDate of ['1000-01-01', '1582-10-10', past, future, null]) {
        const overdue = dueDate !== null && dueDate !== future;
        const edited = await request('PATCH', path, { ...fields, dueDate, id: 1, done: true, overdue: !overdue });
        const expected = { ...fields, id: item.id, dueDate, done: false, overdue };
        assert.deepEqual(edited.find(task => task.id === item.id), expected);
        assert.equal(readDate(item.id), dueDate);
        assert.deepEqual((await request('GET')).find(task => task.id === item.id), expected);
        const completed = await request('PATCH', path + '/done', { done: true, dueDate: '2000-01-01', overdue: true });
        assert.deepEqual(completed.find(task => task.id === item.id), { ...expected, done: true, overdue: false });
        const opened = await request('PATCH', path + '/done', { done: false });
        assert.deepEqual(opened.find(task => task.id === item.id), expected);
    }
    const unchanged = persisted(await request('GET'));
    for (const [dueDate, code] of [
        ['2027-04-31', 'INVALID_REQUEST_BODY'], ['1900-02-29', 'INVALID_REQUEST_BODY'],
        ['1904-2-29', 'INVALID_REQUEST_BODY'], ['1904-02-29T00:00:00Z', 'INVALID_REQUEST_BODY'],
        [19040229, 'INVALID_REQUEST_BODY'], [false, 'INVALID_REQUEST_BODY'], [{}, 'INVALID_REQUEST_BODY'],
        ['0999-12-31', 'VALIDATION_ERROR'], ['10000-01-01', 'INVALID_REQUEST_BODY']
    ]) {
        for (const [method, target] of [['POST', ''], ['PATCH', path]]) {
            const problem = await request(method, target, { ...fields, name: 'Must not be written', dueDate }, 400, code);
            if (code === 'VALIDATION_ERROR') assert.ok(problem.errors.some(error => error.field === 'dueDate'));
            assert.deepEqual(persisted(await request('GET')), unchanged);
        }
    }
    assert.deepEqual(persisted(await request('DELETE', path)), existing);
}

module.exports = { assertOverdue, assertRender, exerciseDateContract, exerciseDateEditor, persisted, referenceDay };
