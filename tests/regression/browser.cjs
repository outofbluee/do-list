const { chromium } = require('playwright-core');

async function withPage(frontend, base, run, { hasTouch = true } = {}) {
    const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
    try {
        const page = await browser.newPage({ hasTouch, serviceWorkers: 'block' });
        const api = base + '/todos';
        const blocked = [];
        await page.context().route('**/*', route => {
            const request = route.request();
            const url = request.url();
            if ((url.startsWith(frontend + '/') && request.method() === 'GET')
                || url === api || url.startsWith(api + '/')) {
                return route.continue();
            }
            blocked.push(request.method());
            return route.abort();
        });
        const result = await run(page);
        if (blocked.length) throw new Error('Destino inesperado bloqueado pelo teste.');
        return result;
    } finally {
        await browser.close();
    }
}

module.exports = { withPage };
