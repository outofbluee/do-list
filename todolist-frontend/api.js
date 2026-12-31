import { loadApiUrl } from './config.js';
import { isIsoDate } from './dates.js';

let apiUrl;

export class ApiError extends Error {
    constructor(code, status, problem) {
        super(code);
        this.code = code;
        this.status = status;
        this.detail = typeof problem?.detail === 'string' ? problem.detail : '';
        this.errors = Array.isArray(problem?.errors) ? problem.errors.filter(error =>
            typeof error?.field === 'string' && typeof error.message === 'string'
        ) : [];
    }
}

function validId(id) {
    return Number.isSafeInteger(id) && id > 0;
}

function isTodo(item) {
    return validId(item?.id) && typeof item.name === 'string'
        && (item.description === null || typeof item.description === 'string')
        && typeof item.done === 'boolean' && Number.isInteger(item.priority)
        && (item.dueDate === null || isIsoDate(item.dueDate)) && typeof item.overdue === 'boolean';
}

async function request(method, path = '', data) {
    try {
        apiUrl ??= await loadApiUrl();
    } catch {
        throw new ApiError('INVALID_API_CONFIGURATION');
    }

    let response;
    let body;
    try {
        response = await fetch(apiUrl + path, {
            method,
            ...(data && {
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data)
            })
        });
        body = await response.text();
    } catch {
        throw new ApiError('NETWORK_ERROR');
    }

    const mediaType = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
    let result;
    if (mediaType === 'application/json' || mediaType === 'application/problem+json') {
        try {
            result = JSON.parse(body);
        } catch {
            // Empty and malformed responses still carry an HTTP status.
        }
    }
    if (!response.ok) {
        const code = typeof result?.code === 'string' ? result.code : 'HTTP_ERROR';
        throw new ApiError(code, response.status, result);
    }
    if (mediaType !== 'application/json' || !Array.isArray(result) || !result.every(isTodo)) {
        throw new ApiError('INVALID_RESPONSE', response.status);
    }
    return result;
}

export function listTodos() {
    return request('GET');
}

export function createTodo({ name, description, priority, dueDate = null }) {
    return request('POST', '', { name, description, priority, dueDate });
}

export async function editTodo(id, { name, description, priority, dueDate = null }) {
    if (!validId(id)) throw new ApiError('INVALID_PARAMETER');
    return request('PATCH', '/' + id, { name, description, priority, dueDate });
}

export async function setTodoDone(id, done) {
    if (!validId(id)) throw new ApiError('INVALID_PARAMETER');
    return request('PATCH', '/' + id + '/done', { done });
}

export async function deleteTodo(id) {
    if (!validId(id)) throw new ApiError('INVALID_PARAMETER');
    return request('DELETE', '/' + id);
}
