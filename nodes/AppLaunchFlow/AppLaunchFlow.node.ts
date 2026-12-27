import type {
	IDataObject,
	IExecuteFunctions,
	ILoadOptionsFunctions,
	INodeExecutionData,
	INodePropertyOptions,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError, sleep } from 'n8n-workflow';
import type { StoreText } from '../shared';
import {
	apiRequest,
	getAll,
	getProjects,
	keywordRow,
	languageOptions,
	storeTextRows,
} from '../shared';
import { properties } from './properties';

const POLL_MS = 5000;
const RUNNING_EXPORTS = ['queued', 'dispatching', 'rendering'];
const FAILED_PUBLICATIONS = ['failed', 'uncertain', 'cancelled'];

type Item = { context: IExecuteFunctions; index: number };

function operationKey({ context, index }: Item, step: string) {
	const run = context.evaluateExpression('{{ $runIndex }}', index);
	return ['n8n', context.getExecutionId(), context.getNode().id, run, index, step].join('-');
}

function idempotencyKey(item: Item, step: string) {
	const key = operationKey(item, step);
	const failures = item.context.getContext('node')[key];
	return failures ? `${key}-${failures}` : key;
}

function countFailure(item: Item, step: string) {
	const failures = item.context.getContext('node');
	const key = operationKey(item, step);
	failures[key] = (failures[key] ?? 0) + 1;
}

async function waitFor<T>(
	{ context, index }: Item,
	load: () => Promise<T>,
	isRunning: (value: T) => boolean,
) {
	const minutes = context.getNodeParameter('timeout', index) as number;
	const end = Date.now() + minutes * 60000;
	let value = await load();
	while (isRunning(value)) {
		if (Date.now() > end)
			throw new NodeOperationError(
				context.getNode(),
				`AppLaunchFlow was not finished after ${minutes} minutes`,
				{ itemIndex: index, description: 'The work goes on in the background.' },
			);
		await sleep(POLL_MS);
		value = await load();
	}
	return value;
}

const getExport = ({ context, index }: Item, id: string) =>
	apiRequest(context, { path: `/renders/${encodeURIComponent(id)}`, itemIndex: index });

async function exportResult(item: Item, render: IDataObject): Promise<INodeExecutionData> {
	const { context, index } = item;
	const pairedItem = { item: index };
	if (render.status !== 'succeeded') return { json: render, pairedItem };
	const { url } = await apiRequest(context, {
		path: `/renders/${encodeURIComponent(String(render.id))}/download`,
		itemIndex: index,
	});
	const file = (await context.helpers.httpRequest({
		url: String(url),
		encoding: 'arraybuffer',
	})) as Buffer;
	const field = context.getNodeParameter('binaryField', index) as string;
	return {
		json: render,
		binary: {
			[field]: await context.helpers.prepareBinaryData(
				Buffer.from(file),
				`screenshots-${String(render.id)}.zip`,
				'application/zip',
			),
		},
		pairedItem,
	};
}

async function exportScreenshots(item: Item) {
	const { context, index } = item;
	const variantId = context.getNodeParameter('variantId', index) as string;
	let render = await apiRequest(context, {
		method: 'POST',
		path: '/renders',
		body: {
			projectId: context.getNodeParameter('projectId', index) as string,
			formats: context.getNodeParameter('formats', index) as string[],
			languages: context.getNodeParameter('languages', index) as string[],
			...(variantId ? { variantId } : {}),
		},
		idempotencyKey: idempotencyKey(item, 'export'),
		itemIndex: index,
	});
	if (context.getNodeParameter('wait', index)) {
		render = await waitFor(
			item,
			() => getExport(item, String(render.id)),
			({ status }) => RUNNING_EXPORTS.includes(String(status)),
		);
		if (render.status === 'failed') countFailure(item, 'export');
		if (render.status !== 'succeeded')
			throw new NodeOperationError(context.getNode(), 'The screenshots could not be exported', {
				itemIndex: index,
				description: `Export ${String(render.id)}: ${String(render.errorCode ?? render.status)}`,
			});
	}
	return exportResult(item, render);
}

async function activeVariant({ context, index }: Item, contentType: string, what: string) {
	const { activeVariant: active } = await apiRequest(context, {
		path: '/variants',
		qs: { generationId: context.getNodeParameter('projectId', index) as string, contentType },
		itemIndex: index,
	});
	if (!active)
		throw new NodeOperationError(context.getNode(), `This project has no ${what} yet`, {
			itemIndex: index,
		});
	return String((active as IDataObject).id);
}

async function appStoreVersion({ context, index }: Item, projectId: string, wanted?: string) {
	const { versions } = await apiRequest(context, {
		method: 'POST',
		path: '/stores/inspect',
		body: { projectId, provider: 'apple', view: 'locales' },
		itemIndex: index,
	});
	const version = (versions as IDataObject[]).find(({ editable, versionString }) =>
		wanted ? versionString === wanted : editable,
	);
	if (!version)
		throw new NodeOperationError(
			context.getNode(),
			wanted
				? `Version ${wanted} does not exist in App Store Connect`
				: 'There is no App Store version you can edit',
			{ itemIndex: index, description: 'Create the version in App Store Connect first.' },
		);
	return { versionId: version.id, version: version.versionString };
}

async function getPublication({ context, index }: Item, jobId: string) {
	const { jobs } = await apiRequest(context, {
		method: 'POST',
		path: '/stores/inspect',
		body: {
			projectId: context.getNodeParameter('projectId', index) as string,
			provider: 'apple',
			view: 'jobs',
			jobId,
		},
		itemIndex: index,
	});
	const [job] = jobs as IDataObject[];
	if (!job)
		throw new NodeOperationError(context.getNode(), 'This publication does not exist', {
			itemIndex: index,
		});
	return job;
}

async function publish(item: Item) {
	const { context, index } = item;
	const projectId = context.getNodeParameter('projectId', index) as string;
	const provider = context.getNodeParameter('provider', index) as 'apple' | 'google_play';
	const content = context.getNodeParameter('content', index) as string[];
	const options = context.getNodeParameter('options', index) as {
		version?: string;
		screenshots?: string;
		listing?: string;
	};
	const withScreenshots = content.includes('screenshots');
	const change: IDataObject = {
		action: 'publish',
		locales: context.getNodeParameter('locales', index) as string[],
		sizes: withScreenshots
			? (context.getNodeParameter(
					provider === 'apple' ? 'appleSizes' : 'playSizes',
					index,
				) as string[])
			: [],
		...(provider === 'apple' ? await appStoreVersion(item, projectId, options.version) : {}),
	};
	if (withScreenshots)
		change.screenshots =
			options.screenshots || (await activeVariant(item, 'screenshots', 'screenshots'));
	if (content.includes('texts'))
		change.listing = options.listing || (await activeVariant(item, 'asoCopy', 'store texts'));

	const { approvalId, token, exportRequired } = await apiRequest(context, {
		method: 'POST',
		path: '/stores/prepare',
		body: { projectId, provider, change },
		idempotencyKey: idempotencyKey(item, 'prepare'),
		itemIndex: index,
	});
	const job = await apiRequest(context, {
		method: 'POST',
		path: exportRequired ? '/stores/publish-screenshots' : '/stores/apply',
		body: { approvalId, token, confirmed: true },
		idempotencyKey: String(approvalId),
		itemIndex: index,
	});
	if (!context.getNodeParameter('wait', index)) return job;

	const finished = await waitFor(
		item,
		() => getPublication(item, String(job.id)),
		({ state }) => state !== 'completed' && !FAILED_PUBLICATIONS.includes(String(state)),
	);
	if (finished.state !== 'completed')
		throw new NodeOperationError(context.getNode(), 'The store page could not be published', {
			itemIndex: index,
			description: String(finished.message ?? finished.state),
		});
	return finished;
}

function targetLanguages({ context, index }: Item) {
	return (context.getNodeParameter('targetLanguages', index) as string)
		.split(',')
		.map((language) => language.trim())
		.filter(Boolean);
}

async function translate(item: Item, path: string, body: IDataObject) {
	const { context, index } = item;
	const data = await apiRequest(context, {
		method: 'POST',
		path,
		body: {
			generationId: context.getNodeParameter('projectId', index) as string,
			targetLanguages: targetLanguages(item),
			...body,
		},
		idempotencyKey: idempotencyKey(item, 'translate'),
		itemIndex: index,
	});
	const results = (data.results as IDataObject[]) ?? [];
	const failed = results.filter(({ success }) => success === false);
	if (failed.length) {
		countFailure(item, 'translate');
		throw new NodeOperationError(
			context.getNode(),
			`Could not translate into ${failed.map(({ language }) => language).join(', ')}`,
			{
				itemIndex: index,
				description: failed.map(({ language, error }) => `${language}: ${error}`).join('\n'),
			},
		);
	}
	return results;
}

async function run(item: Item): Promise<IDataObject | IDataObject[] | INodeExecutionData> {
	const { context, index } = item;
	const resource = context.getNodeParameter('resource', index) as string;
	const operation = context.getNodeParameter('operation', index) as string;
	const project = () => context.getNodeParameter('projectId', index) as string;
	const limit = () =>
		context.getNodeParameter('returnAll', index)
			? Infinity
			: (context.getNodeParameter('limit', index) as number);

	switch (`${resource}.${operation}`) {
		case 'screenshot.export':
			return exportScreenshots(item);
		case 'screenshot.getExport':
			return exportResult(
				item,
				await getExport(item, context.getNodeParameter('exportId', index) as string),
			);
		case 'screenshot.getExports':
			return getAll(context, '/renders', 'items', { projectId: project() }, limit());
		case 'screenshot.translate': {
			const variantId = context.getNodeParameter('variantId', index) as string;
			return translate(item, '/screenshots/translate', {
				layouts: context.getNodeParameter('layouts', index) as string[],
				...(variantId ? { variantId } : {}),
			});
		}
		case 'storePage.publish':
			return publish(item);
		case 'storePage.getPublication':
			return getPublication(item, context.getNodeParameter('publicationId', index) as string);
		case 'storeText.get': {
			const { asoCopy } = await apiRequest<{ asoCopy: StoreText | null }>(context, {
				path: '/aso/copy',
				qs: { generationId: project() },
				itemIndex: index,
			});
			return storeTextRows(asoCopy);
		}
		case 'storeText.translate':
			return translate(item, '/aso/translate', {});
		case 'keyword.getAll': {
			const { rows } = await apiRequest(context, {
				path: '/keywords',
				qs: {
					projectId: project(),
					storeProvider: context.getNodeParameter('storeProvider', index) as string,
				},
				itemIndex: index,
			});
			return (rows as IDataObject[]).slice(0, limit()).map(keywordRow);
		}
		case 'project.getAll':
			return getAll(context, '/projects', 'projects', {}, limit());
		default:
			throw new NodeOperationError(context.getNode(), `Unknown operation: ${operation}`, {
				itemIndex: index,
			});
	}
}

async function getVariants(context: ILoadOptionsFunctions, contentType: string) {
	const { variants } = await apiRequest(context, {
		path: '/variants',
		qs: { generationId: context.getCurrentNodeParameter('projectId') as string, contentType },
	});
	return [
		{ name: 'Active Set', value: '' },
		...(variants as IDataObject[]).map(({ id, label }) => ({
			name: String(label ?? 'Untitled'),
			value: String(id),
		})),
	];
}

export class AppLaunchFlow implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'AppLaunchFlow',
		name: 'appLaunchFlow',
		icon: {
			light: 'file:../../icons/applaunchflow.svg',
			dark: 'file:../../icons/applaunchflow.dark.svg',
		},
		group: ['output'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Export app store screenshots and publish them to the App Store and Google Play',
		defaults: { name: 'AppLaunchFlow' },
		codex: {
			categories: ['Marketing & Content', 'Development'],
			resources: {
				primaryDocumentation: [{ url: 'https://github.com/ynnickw/n8n-nodes-applaunchflow' }],
			},
		},
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'appLaunchFlowApi', required: true }],
		properties,
	};

	methods = {
		loadOptions: {
			getProjects,
			async getLanguages(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const { rows } = await apiRequest(this, {
					path: '/translations',
					qs: { generationId: this.getCurrentNodeParameter('projectId') as string, summary: '1' },
				});
				return languageOptions((rows as IDataObject[]).map(({ language }) => String(language)));
			},
			async getScreenshotSets(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				return getVariants(this, 'screenshots');
			},
			async getTextSets(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				return getVariants(this, 'asoCopy');
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const output: INodeExecutionData[] = [];
		for (let index = 0; index < this.getInputData().length; index++) {
			try {
				const result = await run({ context: this, index });
				if ('json' in result) output.push(result as INodeExecutionData);
				else
					for (const json of Array.isArray(result) ? result : [result])
						output.push({ json, pairedItem: { item: index } });
			} catch (error) {
				if (this.continueOnFail()) {
					output.push({ json: { error: (error as Error).message }, pairedItem: { item: index } });
					continue;
				}
				if (error instanceof NodeApiError)
					throw new NodeApiError(this.getNode(), error as unknown as JsonObject);
				throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: index });
			}
		}
		return [output];
	}
}
