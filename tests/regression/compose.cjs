const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const { accessSync, constants, readFileSync, realpathSync, statSync } = require('node:fs');
const { createServer } = require('node:net');
const { resolve } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { withPage } = require('./browser.cjs');
const { assertOverdue, assertRender, exerciseDateContract, exerciseDateEditor, persisted, referenceDay } =
    require('./due-dates.cjs');
const legacySchema = readFileSync(resolve(__dirname, 'cp03-schema.sql'), 'utf8');
const defaultZone = 'America/Maceio';
const customZone = 'Pacific/Kiritimati';

const project = 'dolist-test-' + randomBytes(10).toString('hex');
const services = ['mysql', 'frontend', 'backend'];
const volume = project + '_mysql_data';
const network = project + '_default';
const loopback = 'http://127.0.0.1:';
const cliEnv = { HOME: process.env.HOME, PATH: process.env.PATH, DOCKER_CONFIG: process.env.DOCKER_CONFIG };
const env = {
    ...cliEnv,
    MYSQL_USER: 'app_test', MYSQL_DATABASE: 'dolist_test',
    MYSQL_PASSWORD: randomBytes(32).toString('hex'),
    MYSQL_ROOT_PASSWORD: randomBytes(32).toString('hex')
};
let override;
let endpoint;
let phase = 'pré-requisitos';
let interrupted = false;
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { interrupted = true; });

function dockerCli(args, env, input) {
    return execFileSync('docker', args, {
        cwd: resolve(__dirname, '../..'), env, input, encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'pipe'], timeout: 600000, maxBuffer: 16000000
    }).trim();
}

function localDockerEndpoint() {
    // Context inspection reads client metadata without connecting to the daemon.
    const host = dockerCli(['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}'], {
        ...cliEnv, DOCKER_HOST: process.env.DOCKER_HOST, DOCKER_CONTEXT: process.env.DOCKER_CONTEXT
    });
    const rootless = '/run/user/' + process.getuid() + '/docker.sock';
    const path = host.slice('unix://'.length);
    const supported = ['/var/run/docker.sock', '/run/docker.sock', rootless];
    if (!host.startsWith('unix://') || !supported.includes(path)) {
        throw new Error('Endpoint Docker incompatível.');
    }
    const expected = path === rootless ? rootless : '/run/docker.sock';
    if (realpathSync(path) !== expected || !statSync(expected).isSocket()) {
        throw new Error('Socket Docker local inválido.');
    }
    return 'unix://' + expected;
}

function docker(args, input) {
    return dockerCli(['--host', endpoint, ...args], env, input);
}

function compose(...args) {
    return docker(['compose', '--env-file', '/dev/null', '-p', project,
        '-f', 'docker-compose.yml', '-f', '-', ...args], override);
}

async function reservePorts() {
    const servers = [];
    try {
        for (let i = 0; i < 3; i++) {
            const server = createServer();
            servers.push(server);
            server.listen(0, '127.0.0.1');
            await once(server, 'listening');
        }
        return servers.map(server => server.address().port);
    } finally {
        for (const server of servers) server.close();
    }
}

function configure(front, back, zone) {
    const previousOverride = override;
    const previous = { ...env };
    try {
        configureModel(front, back, zone);
    } catch (error) {
        override = previousOverride;
        for (const key of ['TODO_CORS_ALLOWED_ORIGINS', 'PUBLIC_API_URL', 'TODO_TIME_ZONE']) {
            if (Object.hasOwn(previous, key)) env[key] = previous[key];
            else delete env[key];
        }
        throw error;
    }
}

function configureModel(front, back, zone) {
    if (zone) env.TODO_TIME_ZONE = zone;
    else delete env.TODO_TIME_ZONE;
    env.TODO_CORS_ALLOWED_ORIGINS = loopback + front;
    env.PUBLIC_API_URL = loopback + back;
    const ports = { frontend: [front, 80], backend: [back, 8080] };
    // !override removes the original published ports, including MySQL.
    override = 'services:\n' + services.map(name => {
        const binding = ports[name] ? '"127.0.0.1:' + ports[name].join(':') + '"' : '';
        return '  ' + name + ':\n    container_name: ' + project + '-' + name
            + '\n    restart: "no"\n    ports: !override [' + binding + ']\n';
    }).join('');
    compose('config', '--quiet');
    const model = JSON.parse(compose('config', '--format', 'json'));
    assert.equal(model.name, project);
    assert.deepEqual(Object.keys(model.services).sort(), [...services].sort());
    assert.deepEqual(Object.keys(model.volumes), ['mysql_data']);
    assert.deepEqual(Object.keys(model.networks), ['default']);
    assert.equal(model.volumes.mysql_data.name, volume);
    assert.equal(model.networks.default.name, network);
    assert.equal(model.volumes.mysql_data.external, undefined);
    assert.equal(model.networks.default.external, undefined);
    for (const name of services) {
        const service = model.services[name];
        assert.equal(service.container_name, project + '-' + name);
        assert.deepEqual(Object.keys(service.networks), ['default']);
        assert.deepEqual((service.ports || []).map(p => [p.host_ip, Number(p.published), p.target]),
            ports[name] ? [['127.0.0.1', ...ports[name]]] : []);
        if (name !== 'mysql') assert.equal(service.volumes?.length || 0, 0);
    }
    const { mysql, backend, frontend } = model.services;
    assert.equal(mysql.environment.MYSQL_USER, env.MYSQL_USER);
    assert.equal(mysql.environment.MYSQL_DATABASE, env.MYSQL_DATABASE);
    assert.equal(mysql.environment.MYSQL_PASSWORD, env.MYSQL_PASSWORD);
    assert.equal(mysql.environment.MYSQL_ROOT_PASSWORD, env.MYSQL_ROOT_PASSWORD);
    assert.equal(backend.depends_on.mysql.condition, 'service_healthy');
    assert.equal(mysql.image, 'mysql:8');
    assert.equal(mysql.build, undefined);
    for (const name of ['backend', 'frontend']) {
        assert.deepEqual(model.services[name].build, {
            context: resolve(__dirname, '../../todolist-' + name), dockerfile: 'Dockerfile'
        });
        assert.equal(model.services[name].image, undefined);
    }
    assert.equal(mysql.volumes.length, 2);
    assert.ok(mysql.volumes.some(m => m.source === 'mysql_data' && m.target === '/var/lib/mysql'));
    assert.ok(mysql.volumes.some(m => m.type === 'bind' && m.read_only && m.source.endsWith('/mysql/10-app-grants.sh')));
    assert.deepEqual(frontend.environment, { PUBLIC_API_URL: env.PUBLIC_API_URL });
    assert.deepEqual(backend.environment, {
        SPRING_DATASOURCE_URL: 'jdbc:mysql://mysql:3306/' + env.MYSQL_DATABASE,
        SPRING_DATASOURCE_USERNAME: env.MYSQL_USER, SPRING_DATASOURCE_PASSWORD: env.MYSQL_PASSWORD,
        TODO_CORS_ALLOWED_ORIGINS: env.TODO_CORS_ALLOWED_ORIGINS,
        TODO_TIME_ZONE: zone ?? null
    });
}

function owned(kind, name) {
    const resource = JSON.parse(docker([kind, 'inspect', name]))[0];
    const labels = resource.Config?.Labels || resource.Labels;
    assert.equal(labels['com.docker.compose.project'], project);
    return resource;
}

function verifyMysql() {
    const net = owned('network', network);
    const data = owned('volume', volume);
    const mysql = owned('container', project + '-mysql');
    assert.equal(data.Labels['com.docker.compose.volume'], 'mysql_data');
    assert.equal(net.Labels['com.docker.compose.network'], 'default');
    assert.equal(mysql.Config.Labels['com.docker.compose.service'], 'mysql');
    assert.equal(mysql.NetworkSettings.Networks[network].NetworkID, net.Id);
    assert.equal(mysql.State.Health.Status, 'healthy');
    assert.ok(Object.values(mysql.NetworkSettings.Ports).every(binding => binding === null));
    const mount = mysql.Mounts.find(m => m.Destination === '/var/lib/mysql');
    assert.equal(mount.Type, 'volume');
    assert.equal(mount.Name, volume);
    assert.equal(mount.Source, data.Mountpoint);
    return { mysql, net, identity: [data.Name, data.CreatedAt, data.Driver, data.Mountpoint] };
}

async function start(recreate) {
    phase = 'inicialização e identidade dos recursos';
    compose('up', '-d', '--wait', '--wait-timeout', '120', '--no-build', ...(recreate ? ['--force-recreate'] : []));
    const { mysql, net, identity } = verifyMysql();
    const containers = { mysql };
    assert.equal(mysql.Image, docker(['image', 'inspect', '--format', '{{.Id}}', 'mysql:8']));
    for (const name of ['frontend', 'backend']) {
        const container = owned('container', project + '-' + name);
        assert.equal(container.Config.Labels['com.docker.compose.service'], name);
        assert.equal(container.NetworkSettings.Networks[network].NetworkID, net.Id);
        assert.equal(container.Image, docker(['image', 'inspect', '--format', '{{.Id}}', project + '-' + name]));
        containers[name] = container;
    }
    const { frontend, backend } = containers;
    for (const [name, container] of Object.entries(containers)) {
        const expected = name === 'backend' && env.TODO_TIME_ZONE ? ['TODO_TIME_ZONE=' + env.TODO_TIME_ZONE] : [];
        assert.deepEqual(container.Config.Env.filter(value => value.startsWith('TODO_TIME_ZONE=')), expected);
    }
    for (const [container, port, url] of [[frontend, 80, env.TODO_CORS_ALLOWED_ORIGINS], [backend, 8080, env.PUBLIC_API_URL]]) {
        const bindings = container.NetworkSettings.Ports[port + '/tcp'];
        assert.deepEqual(bindings, [{ HostIp: '127.0.0.1', HostPort: new URL(url).port }]);
    }
    phase = 'disponibilidade da API';
    for (let attempt = 0; attempt < 60; attempt++) {
        if (interrupted) throw new Error();
        const response = await get(env.PUBLIC_API_URL + '/todos').catch(() => null);
        if (response?.status === 200) {
            assert.ok(Array.isArray(await response.json()));
            return { containers, identity };
        }
        await delay(500);
    }
    throw new Error();
}

function get(url, options) {
    const target = new URL(url);
    assert.ok([env.PUBLIC_API_URL, env.TODO_CORS_ALLOWED_ORIGINS].includes(target.origin));
    assert.equal(target.username + target.password, '');
    if (target.origin === env.PUBLIC_API_URL) assert.match(target.pathname, /^\/todos(?:\/|$)/);
    return fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(2500) });
}

async function verifyDeployment() {
    phase = 'MySQL e privilégios';
    const grants = compose('exec', '-T', 'mysql', 'sh', '-c',
        'MYSQL_PWD="$MYSQL_PASSWORD" mysql -u "$MYSQL_USER" -BNr -e "SELECT CURRENT_USER(); SHOW GRANTS"');
    assert.deepEqual(grants.split('\n'), [
        'app_test@%', 'GRANT USAGE ON *.* TO `app_test`@`%`',
        'GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, INDEX, ALTER ON `dolist\\_test`.* TO `app_test`@`%`'
    ]);
    const sessions = compose('exec', '-T', 'mysql', 'sh', '-c',
        'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot -BN -e "SELECT DISTINCT USER FROM performance_schema.processlist WHERE DB=DATABASE()" "$MYSQL_DATABASE"');
    assert.ok(sessions.split('\n').includes(env.MYSQL_USER));
    phase = 'arquivos públicos e CORS';
    const origin = env.TODO_CORS_ALLOWED_ORIGINS;
    const config = await get(origin + '/api-url.txt');
    assert.equal(config.status, 200);
    assert.equal(await config.text().then(text => text.trim()), env.PUBLIC_API_URL);
    const dates = await get(origin + '/dates.js');
    assert.equal(dates.status, 200);
    assert.match(dates.headers.get('content-type'), /^(?:application|text)\/(?:java|ecma)script\b/i);
    assert.match(config.headers.get('cache-control'), /no-store/);
    for (const path of ['.env', '.env.local', '.env.example', 'default.conf', 'Dockerfile', '20-public-api-url.sh', '.codex']) {
        assert.equal((await get(origin + '/' + path)).status, 404);
    }
    for (const method of ['PATCH', 'DELETE']) {
        for (const from of [origin, 'https://other.example']) {
            const response = await get(env.PUBLIC_API_URL + '/todos/1', {
                method: 'OPTIONS', headers: { Origin: from, 'Access-Control-Request-Method': method }
            });
            assert.equal(response.status, from === origin ? 200 : 403);
            assert.equal(response.headers.get('access-control-allow-origin'), from === origin ? origin : null);
        }
    }
}

async function request(method, path = '', body, status = 200, code) {
    const zone = env.TODO_TIME_ZONE ?? defaultZone;
    const before = referenceDay(zone);
    const response = await get(env.PUBLIC_API_URL + '/todos' + path, {
        method, body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' }
    });
    assert.equal(response.status, status);
    const json = await response.json();
    if (status === 200) {
        assert.ok(Array.isArray(json));
        // A response spanning midnight may refer to either day, consistently for the whole list.
        assertOverdue(json, [before, referenceDay(zone)]);
        return json;
    }
    assert.match(response.headers.get('content-type'), /^application\/problem\+json/);
    assert.equal(json.code, code);
    assert.equal(json.status, status);
    assert.equal(json.instance, '/todos' + path);
    if (status === 405) {
        const allow = response.headers.get('allow').split(/,\s*/);
        assert.ok(allow.includes('GET') && allow.includes('POST') && !allow.includes('PUT'));
    }
    return json;
}

async function exercise(saved, legacy = []) {
    const origin = env.TODO_CORS_ALLOWED_ORIGINS;
    const base = env.PUBLIC_API_URL;
    const api = base + '/todos';
    return withPage(origin, base, async page => {
        page.setDefaultTimeout(8000);
        const calls = [];
        page.on('request', r => { if (r.url().startsWith(api)) calls.push(r.method()); });
        const errors = [];
        page.on('pageerror', error => errors.push(error.name));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.type()); });
        const idle = () => page.waitForSelector('#btn-new-todo:enabled');
        const titles = page.locator('.todo-title');
        await Promise.all([
            page.waitForResponse(r => r.url() === api && r.status() === 200),
            ...['api.js', 'script.js', 'dates.js'].map(file =>
                page.waitForResponse(r => r.url() === origin + '/' + file && r.status() === 200)),
            page.goto(origin)
        ]);
        await idle();
        if (saved) {
            phase = 'persistência e exclusão';
            const list = await request('GET');
            assert.deepEqual(persisted(list), saved);
            await page.reload();
            await idle();
            assert.deepEqual(await titles.allTextContents(), list.map(task => task.name));
            for (const task of list) {
                await assertRender(task, page.locator('#todo-list li[data-id="' + task.id + '"]'));
            }
            for (const task of list) {
                await page.getByRole('button', { name: 'Delete ' + task.name, exact: true }).click();
                await idle();
            }
            assert.deepEqual(calls, ['GET', 'GET', ...list.map(() => 'DELETE')]);
            assert.deepEqual(await request('GET'), []);
            assert.deepEqual(errors, []);
            return;
        }
        phase = 'criação e ordenação no Chrome';
        assert.deepEqual(await titles.allTextContents(), legacy.map(task => task.name));
        const legacyNames = new Set(legacy.map(task => task.name));
        const uiTitles = async () => (await titles.allTextContents()).filter(name => !legacyNames.has(name));
        for (const [name, priority] of [['Zulu', '2'], ['Alfa', '2'], ['Beta', '1']]) {
            await page.locator('#input-new-todo-name').fill(name);
            await page.locator('#priority-btn').selectOption(priority);
            await page.locator('#btn-new-todo').click();
            await idle();
        }
        assert.deepEqual(await uiTitles(), ['Beta', 'Alfa', 'Zulu']);
        const check = page.getByRole('checkbox', { name: 'Beta' });
        await check.click();
        await idle();
        assert.deepEqual(await uiTitles(), ['Alfa', 'Zulu', 'Beta']);
        await check.click();
        await idle();
        assert.deepEqual(calls, ['GET', 'POST', 'POST', 'POST', 'PATCH', 'PATCH']);
        phase = 'edição visual no Chrome';
        const created = await request('GET');
        const editor = page.getByRole('form', { name: 'Edit task' });
        // Exercise an unchanged null description through the real form and API.
        const alfa = created.find(item => item.name === 'Alfa');
        await request('PATCH', '/' + alfa.id, { name: 'Alfa', description: null, priority: 2 });
        await page.reload();
        await idle();
        await page.getByRole('checkbox', { name: 'Alfa' }).click();
        await idle();
        const editName = editor.getByRole('textbox', { name: 'Name', exact: true });
        await page.getByRole('button', { name: 'Edit Zulu', exact: true }).click();
        for (const [name, updated, description, priority, done] of [
            ['Zulu', 'Aardvark', 'UI pending', '1', false],
            ['Alfa', 'Finished UI', null, '3', true]
        ]) {
            assert.equal(await editName.inputValue(), name);
            await editName.fill(updated);
            if (description !== null) await editor.getByRole('textbox', { name: 'Description' }).fill(description);
            await editor.getByRole('combobox').selectOption(priority);
            if (!done) {
                await page.getByRole('button', { name: 'Edit Alfa', exact: true }).click();
            } else {
                await check.click();
                await idle();
                assert.equal(await check.getAttribute('aria-checked'), 'true');
                assert.equal(await editName.inputValue(), updated);
                assert.ok((await request('GET')).some(item => item.id === alfa.id && item.name === 'Alfa'));
                await editor.getByRole('button', { name: 'Save' }).click();
            }
            await idle();
            assert.equal(await page.getByRole('checkbox', { name: updated }).getAttribute('aria-checked'), String(done));
            const list = await request('GET');
            const { id } = created.find(item => item.name === name);
            assert.deepEqual(list.find(item => item.id === id), {
                id, name: updated, description, priority: Number(priority), done, dueDate: null, overdue: false
            });
            assert.deepEqual(await titles.allTextContents(), list.map(item => item.name));
        }
        await check.click();
        await idle();
        await page.reload();
        await idle();
        assert.deepEqual(await uiTitles(), ['Aardvark', 'Beta', 'Finished UI']);
        assert.deepEqual(calls.slice(6), ['GET', 'PATCH', 'PATCH', 'PATCH', 'PATCH', 'PATCH', 'GET']);
        phase = 'contratos REST e erros reais';
        const task = (await request('GET')).find(item => item.name === 'Beta');
        assert.equal(task.name, 'Beta');
        assert.equal(task.done, false);
        assert.ok(Number.isSafeInteger(task.id) && task.id > 0);
        const path = '/' + task.id;
        for (const done of [false, true]) {
            if (done) await request('PATCH', path + '/done', { done });
            const edit = { name: done ? 'Final' : 'Pending', description: done ? null : '', priority: 1 };
            const list = await request('PATCH', path, { ...edit, id: 0, done: !done });
            assert.deepEqual(list.find(item => item.id === task.id), {
                ...edit, id: task.id, done, dueDate: null, overdue: false
            });
        }
        await request('PUT', '', {}, 405, 'METHOD_NOT_ALLOWED');
        await request('POST', '', { priority: 1 }, 400, 'VALIDATION_ERROR');
        await request('POST', '', { name: 'Bad', priority: '1' }, 400, 'INVALID_REQUEST_BODY');
        await request('DELETE', '/0', undefined, 400, 'INVALID_PARAMETER');
        await request('DELETE', '/9223372036854775807', undefined, 404, 'TODO_NOT_FOUND');
        const list = await request('GET');
        assert.deepEqual(list.filter(task => !legacyNames.has(task.name)).map(item => item.name),
            ['Aardvark', 'Final', 'Finished UI']);
        phase = 'vencimentos no Chrome';
        await exerciseDateEditor(page, request, calls, idle);
        assert.ok(!calls.includes('PUT'));
        assert.deepEqual(errors, []);
    });
}

function sql(statement) {
    return compose('exec', '-T', 'mysql', 'sh', '-c',
        'MYSQL_PWD="$MYSQL_PASSWORD" mysql --protocol=TCP -h127.0.0.1 -u "$MYSQL_USER" -BNr "$MYSQL_DATABASE" -e "$1"',
        'sh', statement);
}

function schema() {
    return sql("SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, "
        + "COALESCE(NULLIF(COLUMN_KEY,''), '-'), COALESCE(NULLIF(EXTRA,''), '-') "
        + "FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='todos' ORDER BY COLUMN_NAME");
}

function rows(withDates = true) {
    const date = withDates ? ", 'dueDate', DATE_FORMAT(due_date, '%Y-%m-%d')" : '';
    const output = sql("SELECT JSON_OBJECT('id', id, 'name', name, 'description', description, 'priority', priority, "
        + "'done', done + 0" + date + ") FROM todos ORDER BY id");
    return output ? output.split('\n').map(line => {
        const task = JSON.parse(line);
        assert.ok(task.done === 0 || task.done === 1);
        return { ...task, done: task.done === 1 };
    }) : [];
}

function prepareLegacy() {
    phase = 'esquema CP03 e massa descartável';
    compose('up', '-d', '--wait', '--wait-timeout', '120', '--no-build', 'mysql');
    const { identity, mysql } = verifyMysql();
    assert.equal(schema(), '');
    sql(legacySchema + "\nINSERT INTO todos (id, name, description, priority, done) VALUES "
        + "(41, 'Legacy pending null', NULL, 2, 0), (73, 'Legacy pending empty', '', 1, 0), "
        + "(105, 'Legacy completed', 'Previous description', 3, 1);");
    const columns = schema();
    assert.deepEqual(columns.split('\n').map(line => line.split('\t')), [
        ['description', 'varchar(255)', 'YES', '-', '-'],
        ['done', 'bit(1)', 'NO', '-', '-'],
        ['id', 'bigint', 'NO', 'PRI', 'auto_increment'],
        ['name', 'varchar(255)', 'YES', '-', '-'],
        ['priority', 'int', 'NO', '-', '-']
    ]);
    const records = rows(false);
    assert.deepEqual(records, [
        { id: 41, name: 'Legacy pending null', description: null, priority: 2, done: false },
        { id: 73, name: 'Legacy pending empty', description: '', priority: 1, done: false },
        { id: 105, name: 'Legacy completed', description: 'Previous description', priority: 3, done: true }
    ]);
    console.log('CP03 antes da atualização:', volume, 'data de criação', identity[1], 'IDs', records.map(task => task.id).join(', '));
    return { identity, columns, records, mysqlId: mysql.Id };
}

async function verifyUpgrade(legacy, deployment) {
    phase = 'evolução do esquema com Hibernate';
    assert.deepEqual(deployment.identity, legacy.identity);
    assert.equal(deployment.containers.mysql.Id, legacy.mysqlId);
    const columns = schema().split('\n');
    const date = columns.find(line => line.startsWith('due_date\t'));
    assert.ok(!columns.some(line => line.startsWith('overdue\t')));
    assert.equal(date, 'due_date\tdate\tYES\t-\t-');
    assert.equal(columns.filter(line => line !== date).join('\n'), legacy.columns);
    const expected = legacy.records.map(task => ({ ...task, dueDate: null }));
    assert.deepEqual(rows(), expected);
    const list = await request('GET');
    assert.deepEqual(persisted(list), expected);
    assert.ok(list.every(task => task.overdue === false));
    for (const [task, dueDate] of [[legacy.records[0], '1000-01-01'], [legacy.records[2], '1582-10-10']]) {
        const { name, description, priority } = task;
        const edited = await request('PATCH', '/' + task.id, { name, description, priority, dueDate });
        assert.deepEqual(persisted(edited).find(item => item.id === task.id), { ...task, dueDate });
    }
    const fields = { name: 'After upgrade', description: '', priority: 2, dueDate: '9999-12-31' };
    const created = await request('POST', '', fields);
    const item = created.find(task => task.name === fields.name);
    assert.ok(item.id > Math.max(...legacy.records.map(task => task.id)));
    assert.deepEqual(item, { ...fields, id: item.id, done: false, overdue: false });
    assert.deepEqual(rows(), persisted(created));
    console.log('CP03 atualizado no mesmo volume: DATE opcional, três registros íntegros e novo ID', item.id);
    return created;
}

async function verifyCivilDay() {
    phase = 'data de referência no Compose';
    const zone = env.TODO_TIME_ZONE ?? defaultZone;
    // Probe yesterday, today and tomorrow. request() brackets each response
    // independently, including if midnight falls between these operations.
    const day = referenceDay(zone);
    const morning = Date.parse(day + 'T00:00:00Z');
    const ids = [];
    for (const offset of [-1, 0, 1]) {
        const dueDate = new Date(morning + offset * 86400000).toISOString().slice(0, 10);
        const name = 'Reference day ' + offset;
        const list = await request('POST', '', { name, priority: 3, dueDate });
        const task = list.find(item => item.name === name);
        assert.equal(task.dueDate, dueDate);
        ids.push(task.id);
    }
    await request('GET');
    for (const id of ids) await request('DELETE', '/' + id);
    console.log('Data de referência, configuração do serviço e sondas de calendário verificadas em', zone);
}

const inventoryFormats = {
    container: ['-a', '--no-trunc', '{{.Names}}\t{{.ID}}\t{{.State}}'],
    network: ['--no-trunc', '{{.Name}}\t{{.ID}}'],
    volume: ['{{.Name}}\t{{.Driver}}'],
    image: ['--no-trunc', '{{.Repository}}:{{.Tag}}\t{{.ID}}']
};

function inventory() {
    return Object.fromEntries(Object.entries(inventoryFormats).map(([kind, flags]) => {
        const format = flags.at(-1);
        const output = docker([kind, 'ls', ...flags.slice(0, -1), '--format', format]);
        return [kind, output ? output.split('\n') : []];
    }));
}

function projectResource(kind, key) {
    if (kind === 'container') return services.some(name => key === project + '-' + name);
    if (kind === 'image') return ['frontend', 'backend'].some(name => key.startsWith(project + '-' + name + ':'));
    return key === (kind === 'volume' ? volume : network);
}

function checkAbsent(resources) {
    for (const [kind, entries] of Object.entries(resources)) {
        assert.ok(entries.every(entry => !projectResource(kind, entry.split('\t')[0])));
    }
}

function cleanup(baseline) {
    // Verify ownership of any resources present before allowing Compose to remove them.
    for (const [kind, entries] of Object.entries(inventory())) {
        for (const entry of entries) {
            const key = entry.split('\t')[0];
            if (projectResource(kind, key)) owned(kind, key);
        }
    }
    compose('down', '--volumes', '--rmi', 'local');
    const remaining = inventory();
    checkAbsent(remaining);
    for (const [kind, entries] of Object.entries(baseline)) {
        assert.ok(entries.every(entry => remaining[kind].includes(entry)), 'Alteração no inventário de ' + kind);
    }
    assert.equal(localDockerEndpoint(), endpoint);
    console.log('Limpeza confirmada. Inventário anterior preservado (contêineres, redes, volumes e imagens):',
        Object.values(baseline).map(entries => entries.length).join(', '));
}

async function main() {
    phase = 'validação do endpoint Docker local';
    endpoint = localDockerEndpoint();
    phase = 'acesso ao daemon Docker local';
    try {
        docker(['info', '--format', '{{.ServerVersion}}']);
    } catch (error) {
        if (String(error.stderr).includes('permission denied')) console.error('Acesso ao socket negado pelo ambiente.');
        throw error;
    }
    phase = 'pré-requisitos de Chrome e Compose';
    accessSync(process.env.CHROME || '/usr/bin/google-chrome', constants.X_OK);
    docker(['compose', 'version']);
    const [front, back, next] = await reservePorts();
    phase = 'validação prévia do Compose';
    configure(front, back);
    const baseline = inventory();
    checkAbsent(baseline);
    console.log('Projeto descartável', project);
    try {
        phase = 'build';
        compose('build', '--builder', 'default');
        const legacy = prepareLegacy();
        const before = await start(false);
        const upgraded = await verifyUpgrade(legacy, before);
        await verifyDeployment();
        await verifyCivilDay();
        await exercise(undefined, upgraded);
        phase = 'contrato de vencimentos REST e SQL';
        await exerciseDateContract(request, id => rows().find(task => task.id === id).dueDate);
        const saved = persisted(await request('GET'));
        assert.deepEqual(rows(), saved);
        console.log('Chrome, cinco rotas REST, datas SQL, erros, privilégios, CORS e Nginx aprovados.');
        phase = 'validação prévia da recriação';
        configure(front, next, customZone);
        const after = await start(true);
        assert.deepEqual(before.identity, after.identity);
        for (const name of services) {
            assert.notEqual(before.containers[name].Id, after.containers[name].Id);
            assert.equal(before.containers[name].Image, after.containers[name].Image);
        }
        assert.deepEqual(rows(), saved);
        await verifyDeployment();
        await verifyCivilDay();
        await exercise(saved);
        assert.deepEqual(rows(), []);
        console.log('Recriação, nova URL, persistência de', saved.length, 'registros e exclusões aprovadas.');
    } finally {
        const previous = phase;
        phase = 'limpeza e comparação do inventário';
        cleanup(baseline);
        phase = previous;
    }
}

main().catch(error => {
    // Docker errors and assertion objects may contain interpolated credentials.
    console.error('Falha na regressão ou limpeza do projeto', project, 'na etapa', phase);
    if (error.code === 'EPERM' || error.code === 'EACCES') console.error('Operação bloqueada pelo ambiente:', error.code);
    const line = error.stack?.match(/(compose|due-dates)\.cjs:(\d+):/);
    if (line) console.error(line[1] + '.cjs, linha', line[2]);
    process.exitCode = 1;
});
