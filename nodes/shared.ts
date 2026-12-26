import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestMethods,
	ILoadOptionsFunctions,
	INodeProperties,
	INodePropertyOptions,
	IPollFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

const BASE_URL = 'https://dashboard.applaunchflow.com/api/v1';
const PAGE_SIZE = 100;

export type Context = IExecuteFunctions | ILoadOptionsFunctions | IPollFunctions;

export type Request = {
	method?: IHttpRequestMethods;
	path: string;
	qs?: IDataObject;
	body?: IDataObject;
	idempotencyKey?: string;
	itemIndex?: number;
};

export async function apiRequest<T = IDataObject>(
	context: Context,
	{ method = 'GET', path, qs, body, idempotencyKey, itemIndex }: Request,
): Promise<T> {
	const response = (await context.helpers.httpRequestWithAuthentication.call(
		context,
		'appLaunchFlowApi',
		{
			method,
			url: `${BASE_URL}${path}`,
			qs,
			json: true,
			...(method === 'GET' ? {} : { body: body ?? {} }),
			...(idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : {}),
			returnFullResponse: true,
			ignoreHttpStatusErrors: true,
			timeout: 300000,
		},
	)) as { statusCode: number; body: IDataObject };
	if (response.statusCode >= 200 && response.statusCode < 300) return response.body.data as T;

	const problem = response.body ?? {};
	throw new NodeApiError(context.getNode(), problem as JsonObject, {
		message: String(
			problem.detail ?? problem.title ?? 'AppLaunchFlow could not finish the request',
		),
		description: problem.requestId ? `Request ID: ${String(problem.requestId)}` : undefined,
		httpCode: String(response.statusCode),
		itemIndex,
	});
}

export async function getAll(
	context: Context,
	path: string,
	key: string,
	qs: IDataObject = {},
	limit = Infinity,
) {
	const rows: IDataObject[] = [];
	let cursor: unknown;
	do {
		const page = await apiRequest<IDataObject>(context, {
			path,
			qs: { ...qs, limit: Math.min(PAGE_SIZE, limit - rows.length), ...(cursor ? { cursor } : {}) },
		});
		rows.push(...((page[key] as IDataObject[]) ?? []));
		cursor = page.nextCursor;
	} while (cursor && rows.length < limit);
	return rows.slice(0, limit);
}

export type StoreText = IDataObject & { translations?: Record<string, IDataObject> };

const TEXT_FIELDS = {
	name: 'appName',
	shortDescription: 'shortDescription',
	promotionalText: 'promotionalText',
	description: 'fullDescription',
	keywords: 'keywords',
	whatsNew: 'whatsNew',
};

export function storeTextRows(copy: StoreText | null) {
	if (!copy) return [];
	const row = (language: string | null, text: IDataObject, source: boolean) => ({
		language,
		isSource: source,
		...Object.fromEntries(
			Object.entries(TEXT_FIELDS).map(([name, field]) => [name, text[field] ?? null]),
		),
	});
	return [
		row(copy.draftSourceLanguage ? String(copy.draftSourceLanguage) : null, copy, true),
		...Object.entries(copy.translations ?? {}).map(([language, text]) =>
			row(language, text, false),
		),
	];
}

export function languageOptions(codes: string[]) {
	const names = new Intl.DisplayNames(['en'], { type: 'language' });
	return codes
		.map((code) => ({ name: `${names.of(code) ?? code} (${code})`, value: code }))
		.sort((a, b) => a.name.localeCompare(b.name));
}

export function keywordRow(row: IDataObject) {
	return Object.fromEntries(
		[
			'id',
			'keyword',
			'country',
			'lang',
			'storeProvider',
			'position',
			'delta7d',
			'delta30d',
			'difficulty',
			'traffic',
			'latestScrapedAt',
		].map((field) => [field, row[field] ?? null]),
	);
}

export const projectField: INodeProperties = {
	displayName: 'Project Name or ID',
	name: 'projectId',
	type: 'options',
	typeOptions: { loadOptionsMethod: 'getProjects' },
	required: true,
	default: '',
	description:
		'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
};

export async function getProjects(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	const projects = await getAll(this, '/projects', 'projects');
	return projects.map(({ id, name }) => ({
		name: String(name ?? 'Untitled'),
		value: String(id),
	}));
}
