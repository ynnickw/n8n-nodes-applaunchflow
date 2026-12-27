import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { AppLaunchFlow } = require('../dist/nodes/AppLaunchFlow/AppLaunchFlow.node.js');
const {
	AppLaunchFlowTrigger,
} = require('../dist/nodes/AppLaunchFlowTrigger/AppLaunchFlowTrigger.node.js');

const project = '3f2b8c1e-5a47-4d0f-9b6e-2c7d1a9e4f30';
const node = { id: 'node-1', name: 'AppLaunchFlow', type: 'test', typeVersion: 1 };

function fakeContext(parameters, routes, extra = {}) {
	const calls = [];
	const nodeContext = {};
	return {
		calls,
		getInputData: () => [{ json: {} }],
		getNodeParameter: (name) => parameters[name],
		getNode: () => node,
		getExecutionId: () => '77',
		getContext: () => nodeContext,
		evaluateExpression: () => 0,
		continueOnFail: () => false,
		helpers: {
			async httpRequestWithAuthentication(credential, { method, url, qs, body, headers }) {
				assert.equal(credential, 'appLaunchFlowApi');
				const path = url.replace('https://dashboard.applaunchflow.com/api/v1', '');
				calls.push({ method, path, qs, body, headers });
				const reply = routes[`${method} ${path}`];
				const value = typeof reply === 'function' ? reply({ body, qs }) : reply;
				return value?.problem
					? { statusCode: value.problem.status, body: value.problem }
					: { statusCode: 200, body: { data: value } };
			},
			httpRequest: async ({ url }) => Buffer.from(`file from ${url}`),
			prepareBinaryData: async (data, fileName, mimeType) => ({
				data: data.toString(),
				fileName,
				mimeType,
			}),
			returnJsonArray: (rows) => [rows].flat().map((json) => ({ json })),
		},
		...extra,
	};
}

const run = (context) => new AppLaunchFlow().execute.call(context);

test('export waits for the package and returns it as a file', async () => {
	const context = fakeContext(
		{
			resource: 'screenshot',
			operation: 'export',
			projectId: project,
			formats: ['ios.phone.6.9'],
			languages: ['en'],
			variantId: '',
			wait: true,
			timeout: 1,
			binaryField: 'data',
		},
		{
			'POST /renders': { id: 'r1', status: 'queued' },
			'GET /renders/r1': { id: 'r1', status: 'succeeded' },
			'GET /renders/r1/download': { url: 'https://files.example/r1.zip' },
		},
	);
	const [[item]] = await run(context);
	assert.equal(item.json.status, 'succeeded');
	assert.deepEqual(item.binary.data, {
		data: 'file from https://files.example/r1.zip',
		fileName: 'screenshots-r1.zip',
		mimeType: 'application/zip',
	});
	assert.deepEqual(context.calls[0].body, {
		projectId: project,
		formats: ['ios.phone.6.9'],
		languages: ['en'],
	});
	assert.equal(context.calls[0].headers['Idempotency-Key'], 'n8n-77-node-1-0-0-export');
});

for (const { status, retryKey } of [
	{ status: 'failed', retryKey: 'n8n-77-node-1-0-0-export-1' },
	{ status: 'indeterminate', retryKey: 'n8n-77-node-1-0-0-export' },
])
	test(`retrying an export that ended as ${status} uses the key ${retryKey}`, async () => {
		const context = fakeContext(
			{ resource: 'screenshot', operation: 'export', wait: true, timeout: 1 },
			{ 'POST /renders': { id: 'r1', status: 'queued' }, 'GET /renders/r1': { id: 'r1', status } },
		);
		await assert.rejects(run(context), /could not be exported/);
		await assert.rejects(run(context), /could not be exported/);
		assert.deepEqual(
			context.calls
				.filter(({ method }) => method === 'POST')
				.map(({ headers }) => headers['Idempotency-Key']),
			['n8n-77-node-1-0-0-export', retryKey],
		);
	});

const publishing = {
	resource: 'storePage',
	operation: 'publish',
	projectId: project,
	provider: 'apple',
	content: ['screenshots', 'texts'],
	locales: ['en', 'de'],
	appleSizes: ['APP_IPHONE_67'],
	options: {},
	wait: true,
	timeout: 1,
};
const publishRoutes = {
	'GET /variants': ({ qs }) => ({ activeVariant: { id: `active-${qs.contentType}` } }),
	'POST /stores/inspect': ({ body }) =>
		body.view === 'jobs'
			? { jobs: [{ id: body.jobId, state: 'completed' }] }
			: {
					versions: [
						{ id: 'live', versionString: '1.0', editable: false },
						{ id: 'draft', versionString: '1.1', editable: true },
					],
				},
	'POST /stores/prepare': { approvalId: 'approval', token: 'sealed', exportRequired: true },
	'POST /stores/publish-screenshots': { id: 'job', state: 'rendering' },
};

test('publish prepares the change for the editable version and applies exactly that', async () => {
	const context = fakeContext(publishing, publishRoutes);
	const [[item]] = await run(context);
	assert.deepEqual(item.json, { id: 'job', state: 'completed' });
	const prepare = context.calls.find(({ path }) => path === '/stores/prepare');
	assert.deepEqual(prepare.body, {
		projectId: project,
		provider: 'apple',
		change: {
			action: 'publish',
			locales: ['en', 'de'],
			sizes: ['APP_IPHONE_67'],
			versionId: 'draft',
			version: '1.1',
			screenshots: 'active-screenshots',
			listing: 'active-asoCopy',
		},
	});
	const apply = context.calls.find(({ path }) => path === '/stores/publish-screenshots');
	assert.deepEqual(apply.body, { approvalId: 'approval', token: 'sealed', confirmed: true });
	assert.equal(apply.headers['Idempotency-Key'], 'approval');
});

test('store texts alone go to Google Play without sizes or a version', async () => {
	const context = fakeContext(
		{ ...publishing, provider: 'google_play', content: ['texts'], wait: false },
		{
			...publishRoutes,
			'POST /stores/prepare': { approvalId: 'a', token: 't', exportRequired: false },
			'POST /stores/apply': { id: 'job', state: 'publishing' },
		},
	);
	const [[item]] = await run(context);
	assert.equal(item.json.state, 'publishing');
	assert.deepEqual(context.calls.find(({ path }) => path === '/stores/prepare').body.change, {
		action: 'publish',
		locales: ['en', 'de'],
		sizes: [],
		listing: 'active-asoCopy',
	});
});

test('a missing App Store version stops before anything is changed', async () => {
	const context = fakeContext({ ...publishing, options: { version: '9.9' } }, publishRoutes);
	await assert.rejects(run(context), /Version 9\.9 does not exist/);
	assert.ok(!context.calls.some(({ path }) => path === '/stores/prepare'));
});

test('a failed publication reports the reason from the store', async () => {
	const context = fakeContext(publishing, {
		...publishRoutes,
		'POST /stores/inspect': ({ body }) =>
			body.view === 'jobs'
				? { jobs: [{ id: 'job', state: 'failed', message: 'Apple rejected the size.' }] }
				: publishRoutes['POST /stores/inspect']({ body }),
	});
	await assert.rejects(run(context), (error) => {
		assert.equal(error.message, 'The store page could not be published');
		assert.equal(error.description, 'Apple rejected the size.');
		return true;
	});
});

test('API problems keep their explanation and request ID', async () => {
	const context = fakeContext(publishing, {
		...publishRoutes,
		'POST /stores/inspect': {
			problem: { status: 403, detail: 'Create an API key with stores:read', requestId: 'abc' },
		},
	});
	await assert.rejects(run(context), (error) => {
		assert.equal(error.message, 'Create an API key with stores:read');
		assert.equal(error.description, 'Request ID: abc');
		assert.equal(error.httpCode, '403');
		return true;
	});
});

test('store texts become one item per language', async () => {
	const context = fakeContext(
		{ resource: 'storeText', operation: 'get', projectId: project },
		{
			'GET /aso/copy': {
				asoCopy: {
					draftSourceLanguage: 'en',
					appName: 'Closer',
					fullDescription: 'Hello',
					translations: { de: { appName: 'Closer', fullDescription: 'Hallo' } },
				},
			},
		},
	);
	const [items] = await run(context);
	assert.deepEqual(
		items.map(({ json }) => [json.language, json.isSource, json.description]),
		[
			['en', true, 'Hello'],
			['de', false, 'Hallo'],
		],
	);
});

test('target languages accept a comma-separated list', async () => {
	const context = fakeContext(
		{
			resource: 'screenshot',
			operation: 'translate',
			projectId: project,
			targetLanguages: 'de, fr ,',
			layouts: ['mobile'],
			variantId: '',
		},
		{ 'POST /screenshots/translate': { results: [{ language: 'de' }, { language: 'fr' }] } },
	);
	const [items] = await run(context);
	assert.equal(items.length, 2);
	assert.deepEqual(context.calls[0].body, {
		generationId: project,
		targetLanguages: ['de', 'fr'],
		layouts: ['mobile'],
	});
});

test('a translation with failed languages stops the step and can be retried', async () => {
	const replies = [
		{
			results: [
				{ language: 'de', success: true },
				{ language: 'fr', success: false, error: 'Timed out' },
			],
		},
		{ results: [{ language: 'de' }, { language: 'fr' }] },
	];
	const context = fakeContext(
		{ resource: 'storeText', operation: 'translate', projectId: project, targetLanguages: 'de,fr' },
		{ 'POST /aso/translate': () => replies.shift() },
	);
	await assert.rejects(run(context), (error) => {
		assert.equal(error.message, 'Could not translate into fr');
		assert.equal(error.description, 'fr: Timed out');
		return true;
	});
	assert.equal((await run(context))[0].length, 2);
	assert.deepEqual(
		context.calls.map(({ headers }) => headers['Idempotency-Key']),
		['n8n-77-node-1-0-0-translate', 'n8n-77-node-1-0-0-translate-1'],
	);
});

test('the language list shows names in alphabetical order', async () => {
	const context = fakeContext(
		{},
		{
			'GET /translations': {
				rows: [{ language: 'ko' }, { language: 'pt-BR' }, { language: 'en' }],
			},
		},
		{ getCurrentNodeParameter: () => project },
	);
	assert.deepEqual(await new AppLaunchFlow().methods.loadOptions.getLanguages.call(context), [
		{ name: 'Brazilian Portuguese (pt-BR)', value: 'pt-BR' },
		{ name: 'English (en)', value: 'en' },
		{ name: 'Korean (ko)', value: 'ko' },
	]);
});

function poller(parameters, route, reply) {
	const state = {};
	const context = fakeContext(
		{ projectId: project, minimumChange: 1, ...parameters },
		{ [route]: () => reply.value },
		{ getMode: () => 'trigger', getWorkflowStaticData: () => state },
	);
	return () => new AppLaunchFlowTrigger().poll.call(context);
}

test('the export trigger starts once per finished export and ignores older ones', async () => {
	const reply = {
		value: {
			items: [
				{ id: 'old', status: 'succeeded' },
				{ id: 'new', status: 'rendering' },
				{ id: 'unknown', status: 'dispatching' },
			],
		},
	};
	const poll = poller({ event: 'exportFinished' }, 'GET /renders', reply);
	assert.equal(await poll(), null);
	reply.value.items[1].status = 'succeeded';
	assert.deepEqual(await poll(), [[{ json: { id: 'new', status: 'succeeded' } }]]);
	assert.equal(await poll(), null);
	reply.value.items[2].status = 'indeterminate';
	assert.deepEqual(await poll(), [[{ json: { id: 'unknown', status: 'indeterminate' } }]]);
});

test('the rank trigger adds up small moves until the minimum is reached', async () => {
	const latestScrapedAt = '2026-12-01T06:00:00.000Z';
	const reply = {
		value: { rows: [{ id: 'k', keyword: 'habit tracker', position: 20, latestScrapedAt }] },
	};
	const poll = poller(
		{ event: 'rankChanged', storeProvider: 'app_store', minimumChange: 3 },
		'GET /keywords',
		reply,
	);
	assert.equal(await poll(), null);
	reply.value.rows[0].position = 18;
	assert.equal(await poll(), null);
	const { rows } = reply.value;
	reply.value = { rows: [] };
	assert.equal(await poll(), null);
	reply.value = { rows };
	reply.value.rows[0].position = 17;
	const [[{ json }]] = await poll();
	assert.equal(json.position, 17);
	assert.equal(json.previousPosition, 20);
	reply.value.rows[0].position = null;
	assert.equal((await poll())[0][0].json.previousPosition, 17);
	reply.value.rows.push({
		id: 'added',
		keyword: 'streaks',
		position: null,
		latestScrapedAt: null,
	});
	assert.equal(await poll(), null);
	Object.assign(reply.value.rows[1], { position: 42, latestScrapedAt });
	assert.equal(await poll(), null);
	reply.value.rows[1].position = 30;
	assert.equal((await poll())[0][0].json.previousPosition, 42);
});
