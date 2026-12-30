export async function loadApiUrl() {
    const response = await fetch(new URL('./api-url.txt', import.meta.url), { cache: 'no-store' });
    if (!response.ok) throw new Error('Could not load the public API URL.');

    const value = (await response.text()).trim();
    const authority = /^https?:\/\/([^/\s?#]+)/i.exec(value)?.[1];
    if (!authority || authority.includes('@') || authority.endsWith(':') || /[\s\\?#]/u.test(value)) {
        throw new Error('Invalid public API URL.');
    }

    const url = new URL(value);
    return url.origin + url.pathname.replace(/\/+$/, '') + '/todos';
}
