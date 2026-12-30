import { ApiError, listTodos, createTodo, setTodoDone, deleteTodo } from './api.js';

const form = document.querySelector('form');
const fields = {
    name: document.querySelector('#input-new-todo-name'),
    description: document.querySelector('#input-new-todo-description'),
    priority: document.querySelector('#priority-btn')
};
const feedback = document.querySelector('#feedback');
const refresh = document.querySelector('#refresh');
const list = document.querySelector('#todo-list');
const template = document.querySelector('#todo-template');
let todos = null;
let busy = false;

function showMessage(message, error = false) {
    feedback.textContent = message;
    feedback.parentElement.classList.toggle('error', error);
}

function showFields(errors) {
    for (const [field, input] of Object.entries(fields)) {
        const messages = errors.filter(item => item.field === field).map(item => item.message);
        input.setAttribute('aria-invalid', String(messages.length > 0));
        document.getElementById(field + '-error').textContent = messages.join(' ');
    }
}

function validate({ name, description, priority }) {
    const errors = [];
    // Java Character.isWhitespace, including control separators but excluding non-breaking spaces.
    if (/^[\u0009-\u000d\u001c-\u0020\u1680\u2000-\u2006\u2008-\u200a\u2028\u2029\u205f\u3000]*$/u.test(name)) {
        errors.push({ field: 'name', message: 'Name must not be blank.' });
    }
    if (name.length > 255) {
        errors.push({ field: 'name', message: 'Name must be at most 255 characters.' });
    }
    if (description.length > 255) {
        errors.push({ field: 'description', message: 'Description must be at most 255 characters.' });
    }
    if (!Number.isInteger(priority) || priority < 1 || priority > 3) {
        errors.push({ field: 'priority', message: 'Select a priority from P1 to P3.' });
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

function showFailure(error, writing) {
    let message = messages.get(error.code) ?? 'The request failed. Please refresh the list.';
    if (error.code === 'VALIDATION_ERROR') {
        showFields(error.errors);
    }
    if (writing && error.code !== 'INVALID_API_CONFIGURATION'
        && (!error.status || error.status >= 500 || error.status < 400)) {
        message += ' Your change may have been saved. Refresh the list before trying again.';
    }
    showMessage(message, true);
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

    const checkbox = row.querySelector('.checkbox');
    checkbox.classList.toggle('checked', todo.done);
    checkbox.setAttribute('aria-checked', String(todo.done));
    checkbox.setAttribute('aria-label', todo.name);
    checkbox.addEventListener('click', () => run('change', () => setTodoDone(todo.id, !todo.done), todo.id));

    const remove = row.querySelector('.btn-delete');
    remove.setAttribute('aria-label', 'Delete ' + todo.name);
    remove.addEventListener('click', () => run('delete', () => deleteTodo(todo.id)));
    return row;
}

function setBusy(value) {
    busy = value;
    for (const control of document.querySelectorAll('button, input, select')) {
        control.disabled = value;
    }
}

async function run(operation, request, taskId) {
    if (busy) return;
    const loading = operation === 'load';
    let focusTarget = document.activeElement;
    setBusy(true);
    showFields([]);
    showMessage(loading ? 'Loading tasks…' : 'Saving changes…');
    try {
        todos = await request();
        list.replaceChildren(...todos.map(renderTodo));
        refresh.hidden = true;
        showMessage(todos.length ? '' : 'No tasks yet.');
        if (operation === 'create') form.reset();
        focusTarget = operation === 'change'
            ? list.querySelector('[data-id="' + taskId + '"] .checkbox')
            : fields.name;
    } catch (error) {
        if (!(error instanceof ApiError)) throw error;
        showFailure(error, !loading);
        if (loading) focusTarget = refresh;
    } finally {
        setBusy(false);
        focusTarget?.focus();
    }
}

form.addEventListener('submit', event => {
    event.preventDefault();
    if (busy) return;
    const task = {
        name: fields.name.value,
        description: fields.description.value,
        priority: Number(fields.priority.value)
    };
    const errors = validate(task);
    if (errors.length) {
        showFields(errors);
        showMessage('Check the highlighted fields.', true);
        fields[errors[0].field].focus();
        return;
    }
    run('create', () => createTodo(task));
});

fields.name.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing && !fields.description.value) {
        event.preventDefault();
        fields.description.focus();
    }
});

refresh.addEventListener('click', () => run('load', listTodos));
run('load', listTodos);
