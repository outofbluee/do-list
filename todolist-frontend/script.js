import { ApiError, listTodos, createTodo, editTodo, setTodoDone, deleteTodo } from './api.js';
import { formatDueDate, isIsoDate } from './dates.js';

const form = document.querySelector('.content--add-todo');
const fields = {
    name: document.querySelector('#input-new-todo-name'),
    description: document.querySelector('#input-new-todo-description'),
    priority: document.querySelector('#priority-btn'),
    dueDate: document.querySelector('#input-new-todo-due-date')
};
const feedback = document.querySelector('#feedback');
const refresh = document.querySelector('#refresh');
const list = document.querySelector('#todo-list');
const template = document.querySelector('#todo-template');
const editTemplate = document.querySelector('#edit-template');
let todos = null;
let busy = false;
// A null session represents IDLE. The editing form holds the draft across list renders.
let edit = null;

function showMessage(message, error = false) {
    feedback.textContent = message;
    feedback.parentElement.classList.toggle('error', error);
}

function showFields(errors, targetFields = fields) {
    for (const [field, input] of Object.entries(targetFields)) {
        const messages = errors.filter(item => item.field === field).map(item => item.message);
        input.setAttribute('aria-invalid', String(messages.length > 0));
        document.getElementById(input.getAttribute('aria-describedby')).textContent = messages.join(' ');
    }
}

function validate({ name, description, priority, dueDate }, dateInput) {
    const errors = [];
    // Java Character.isWhitespace, including control separators but excluding non-breaking spaces.
    if (/^[\u0009-\u000d\u001c-\u0020\u1680\u2000-\u2006\u2008-\u200a\u2028\u2029\u205f\u3000]*$/u.test(name)) {
        errors.push({ field: 'name', message: 'Name must not be blank.' });
    }
    if (name.length > 255) {
        errors.push({ field: 'name', message: 'Name must be at most 255 characters.' });
    }
    if (description !== null && description.length > 255) {
        errors.push({ field: 'description', message: 'Description must be at most 255 characters.' });
    }
    if (!Number.isInteger(priority) || priority < 1 || priority > 3) {
        errors.push({ field: 'priority', message: 'Select a priority from P1 to P3.' });
    }
    if (dateInput.validity.badInput || (dueDate !== null && !isIsoDate(dueDate))) {
        errors.push({ field: 'dueDate', message: 'Enter a valid due date between 1000-01-01 and 9999-12-31.' });
    }
    return errors;
}

const messages = new Map([
    ['VALIDATION_ERROR', 'One or more fields are invalid.'],
    ['INVALID_REQUEST_BODY', 'Check the task details and try again.'],
    ['INVALID_PARAMETER', 'The task identifier is invalid. Refresh the list.'],
    ['TODO_NOT_FOUND', 'This task no longer exists. Refresh the list.'],
    ['INTERNAL_ERROR', 'The server could not complete the request.'],
    ['INVALID_API_CONFIGURATION', 'The API address is missing or invalid.'],
    ['NETWORK_ERROR', 'Could not reach the server.'],
    ['INVALID_RESPONSE', 'The server returned an unexpected response.']
]);

const independentFailures = {
    create: 'Could not create the task.',
    change: 'Could not update task completion.',
    delete: 'Could not delete the task.',
    load: 'Could not refresh the list.'
};

function showFailure(error, operation) {
    let message = messages.get(error.code) ?? 'The request failed. Please refresh the list.';
    if (error.code === 'VALIDATION_ERROR' && (operation === 'edit' || operation === 'create')) {
        showFields(error.errors, operation === 'edit' ? edit.fields : fields);
    }
    if (operation !== 'load' && error.code !== 'INVALID_API_CONFIGURATION'
        && (!error.status || error.status >= 500 || error.status < 400)) {
        message += ' Your change may have been saved. Refresh the list before trying again.';
    }
    if (operation === 'edit') edit.status.textContent = message;
    else showMessage(edit ? independentFailures[operation] + ' ' + message : message, true);
    refresh.hidden = false;
}

function renderTodo(todo) {
    const row = template.content.firstElementChild.cloneNode(true);
    row.dataset.id = todo.id;
    row.classList.toggle('done', todo.done);
    row.querySelector('.todo-title').textContent = todo.name;
    row.querySelector('.todo-description').textContent = todo.description ?? '';
    const badge = row.querySelector('.priority-badge');
    badge.textContent = 'P' + todo.priority;
    badge.classList.add('p' + todo.priority);

    if (todo.dueDate !== null) {
        const due = row.querySelector('.todo-due');
        const date = due.querySelector('time');
        date.dateTime = todo.dueDate;
        date.textContent = formatDueDate(todo.dueDate);
        due.querySelector('.todo-overdue').hidden = !todo.overdue;
        due.hidden = false;
    }

    const checkbox = row.querySelector('.checkbox');
    checkbox.classList.toggle('checked', todo.done);
    checkbox.setAttribute('aria-checked', String(todo.done));
    checkbox.setAttribute('aria-label', todo.name);
    checkbox.addEventListener('click', () => run('change', () => setTodoDone(todo.id, !todo.done), todo.id));

    const pencil = row.querySelector('.btn-edit');
    pencil.setAttribute('aria-label', 'Edit ' + todo.name);
    pencil.addEventListener('click', () => selectEditor(todo.id));

    const remove = row.querySelector('.btn-delete');
    remove.setAttribute('aria-label', 'Delete ' + todo.name);
    remove.addEventListener('click', () => run('delete', () => deleteTodo(todo.id), todo.id));
    return row;
}

function updateControls() {
    for (const control of document.querySelectorAll('button, input, select, textarea')) {
        control.disabled = busy || Boolean(edit?.missing && control === edit.save);
    }
    const activeDelete = edit && taskRow(edit.id)?.querySelector('.btn-delete');
    if (activeDelete) activeDelete.disabled = true;
}

function taskRow(id) {
    return list.querySelector('[data-id="' + id + '"]');
}

function editButton(id) {
    return taskRow(id)?.querySelector('.btn-edit');
}

function renderList() {
    list.replaceChildren(...todos.map(renderTodo));
    if (!edit) return;
    let row = taskRow(edit.id);
    if (!row) {
        row = document.createElement('li');
        list.append(row);
    }
    row.classList.add('has-editor');
    row.append(edit.form);
    edit.form.querySelector('.edit-unavailable').hidden = !edit.missing;
}

function hasSameFields(first, second) {
    return first.name === second.name && first.description === second.description
        && first.priority === second.priority && first.dueDate === second.dueDate;
}

function readDraft() {
    const { fields: draft, original, initial } = edit;
    return {
        name: draft.name.value === initial.name ? original.name : draft.name.value,
        description: draft.description.value === initial.description ? original.description : draft.description.value,
        priority: draft.priority.value === initial.priority ? original.priority : Number(draft.priority.value),
        dueDate: draft.dueDate.value || null
    };
}

function selectEditor(id) {
    if (busy || edit?.id === id) return;
    const target = todos.find(todo => todo.id === id);
    if (!target) return;
    if (edit) {
        if (edit.missing) {
            edit.status.textContent = 'This task no longer exists. Copy your draft or cancel before editing another task.';
            edit.fields.name.focus();
            return;
        }
        const draft = readDraft();
        const confirmed = todos.find(todo => todo.id === edit.id);
        // A refresh can change confirmed values without changing what the user typed.
        if (edit.fields.dueDate.validity.badInput
            || (!hasSameFields(draft, edit.original) && !hasSameFields(draft, confirmed))) {
            saveDraft(draft, id);
            return;
        }
        closeEdit();
    }
    openEdit(target);
}

function openEdit(todo) {
    if (busy || edit) return;
    const editor = editTemplate.content.firstElementChild.cloneNode(true);
    const editFields = Object.fromEntries(['name', 'description', 'priority', 'dueDate']
        .map(field => [field, editor.elements.namedItem(field)]));
    editFields.name.value = todo.name;
    editFields.description.value = todo.description ?? '';
    editFields.priority.value = String(todo.priority);
    editFields.dueDate.value = todo.dueDate ?? '';
    bindDateClear(editor, editFields.dueDate);
    edit = {
        id: todo.id, state: 'EDITING', form: editor, fields: editFields,
        initial: Object.fromEntries(Object.entries(editFields).map(([field, control]) => [field, control.value])),
        original: todo, missing: false, save: editor.querySelector('[type="submit"]'),
        status: editor.querySelector('.edit-status')
    };
    editor.addEventListener('submit', saveEdit);
    editor.addEventListener('input', () => {
        if (!busy && edit?.form === editor && edit.state === 'ERROR') {
            edit.state = 'EDITING';
            showFields([], edit.fields);
        }
    });
    editor.querySelector('.edit-cancel').addEventListener('click', cancelEdit);
    editor.addEventListener('keydown', event => {
        if (event.key === 'Escape' && !event.isComposing) {
            event.preventDefault();
            cancelEdit();
        }
    });
    refresh.hidden = false;
    const row = taskRow(todo.id);
    row.classList.add('has-editor');
    row.append(editor);
    updateControls();
    editFields.name.focus();
}

function cancelEdit() {
    if (busy || !edit || edit.state === 'SAVING') return;
    const id = edit.id;
    closeEdit();
    if (!todos.length && !feedback.parentElement.classList.contains('error')) showMessage('No tasks yet.');
    (editButton(id) ?? fields.name).focus();
}

function closeEdit() {
    const hadError = Boolean(edit.status.textContent);
    edit = null;
    renderList();
    refresh.hidden = !hadError && !feedback.parentElement.classList.contains('error');
    updateControls();
}

function saveEdit(event) {
    event.preventDefault();
    if (busy || edit?.form !== event.currentTarget || edit.state === 'SAVING' || edit.missing) return;
    saveDraft(readDraft());
}

function saveDraft(task, nextId) {
    edit.state = 'EDITING';
    const { id, fields: draft } = edit;
    const errors = validate(task, draft.dueDate);
    showFields(errors, draft);
    if (errors.length) {
        edit.state = 'ERROR';
        edit.status.textContent = 'Check the highlighted fields.';
        draft[errors[0].field].focus();
        return;
    }
    edit.state = 'SAVING';
    run('edit', () => editTodo(id, task), id, nextId);
}

async function run(operation, request, taskId, nextId) {
    const loading = operation === 'load';
    const savingEdit = operation === 'edit';
    if (busy || (operation === 'delete' && edit?.id === taskId)) return;
    let focusTarget = document.activeElement;
    let nextEditor;
    busy = true;
    updateControls();
    if (savingEdit) edit.status.textContent = 'Saving changes…';
    else {
        showFields([]);
        showMessage(loading ? 'Loading tasks…' : 'Saving changes…');
    }
    try {
        const result = await request();
        if (savingEdit && !result.some(todo => todo.id === taskId)) {
            throw new ApiError('INVALID_RESPONSE', 200);
        }
        todos = result;
        if (savingEdit) edit = null;
        if (edit) edit.missing = !todos.some(todo => todo.id === edit.id);
        renderList();
        refresh.hidden = !edit;
        if (savingEdit) {
            nextEditor = todos.find(todo => todo.id === nextId);
            showMessage(nextId !== undefined && !nextEditor
                ? 'Changes saved. The requested task no longer exists.' : '', nextId !== undefined && !nextEditor);
            focusTarget = editButton(taskId);
        } else {
            const message = loading && edit
                ? edit.missing ? 'List updated. The task being edited was not found.' : 'List updated. Draft kept.'
                : todos.length ? '' : 'No tasks yet.';
            showMessage(message);
            if (operation === 'create') form.reset();
            focusTarget = operation === 'change' ? taskRow(taskId)?.querySelector('.checkbox')
                : loading && edit ? edit.fields.name : fields.name;
        }
    } catch (error) {
        if (!(error instanceof ApiError)) throw error;
        if (savingEdit) {
            edit.state = 'ERROR';
            if (error.code === 'TODO_NOT_FOUND') {
                edit.missing = true;
                edit.form.querySelector('.edit-unavailable').hidden = false;
            }
            const invalidField = error.code === 'VALIDATION_ERROR'
                && error.errors.find(item => Object.hasOwn(edit.fields, item.field));
            focusTarget = invalidField ? edit.fields[invalidField.field] : edit.fields.name;
        }
        showFailure(error, operation);
        if (loading) focusTarget = refresh;
    } finally {
        busy = false;
        updateControls();
        if (nextEditor) openEdit(nextEditor);
        else focusTarget?.focus();
    }
}

function bindDateClear(container, input) {
    container.querySelector('.clear-due-date').addEventListener('click', () => {
        if (busy) return;
        input.value = '';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.focus();
    });
}

bindDateClear(form, fields.dueDate);
form.addEventListener('submit', event => {
    event.preventDefault();
    if (busy) return;
    const task = {
        name: fields.name.value,
        description: fields.description.value,
        priority: Number(fields.priority.value),
        dueDate: fields.dueDate.value || null
    };
    const errors = validate(task, fields.dueDate);
    if (errors.length) {
        showFields(errors);
        showMessage('Check the highlighted fields.', true);
        fields[errors[0].field].focus();
        return;
    }
    run('create', () => createTodo(task));
});

fields.name.addEventListener('keydown', event => {
    if (!busy && event.key === 'Enter' && !event.isComposing && !fields.description.value) {
        event.preventDefault();
        fields.description.focus();
    }
});

refresh.addEventListener('click', () => {
    if (!refresh.hidden) run('load', listTodos);
});
run('load', listTodos);
