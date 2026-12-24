import type { INodeProperties, INodePropertyOptions } from 'n8n-workflow';
import { projectField } from '../shared';

const show = (resource: string, operation: string[], more: Record<string, string[]> = {}) => ({
	show: { resource: [resource], operation, ...more },
});

const operations = (resource: string, options: INodePropertyOptions[]): INodeProperties => ({
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: [resource] } },
	options,
	default: String(options[0].value),
});

const storeField = (resource: string, operation: string[]): INodeProperties => ({
	displayName: 'Store',
	name: 'provider',
	type: 'options',
	displayOptions: show(resource, operation),
	options: [
		{ name: 'App Store', value: 'apple' },
		{ name: 'Google Play', value: 'google_play' },
	],
	default: 'apple',
});

const waitFields = (resource: string, operation: string, what: string): INodeProperties[] => [
	{
		displayName: 'Wait Until Finished',
		name: 'wait',
		type: 'boolean',
		displayOptions: show(resource, [operation]),
		default: true,
		description: `Whether to continue the workflow only after ${what}`,
	},
	{
		displayName: 'Wait at Most (Minutes)',
		name: 'timeout',
		type: 'number',
		typeOptions: { minValue: 1, maxValue: 120 },
		displayOptions: {
			show: { resource: [resource], operation: [operation], wait: [true] },
		},
		default: 30,
	},
];

const listFields = (resource: string, operation: string): INodeProperties[] => [
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		displayOptions: show(resource, [operation]),
		default: false,
		description: 'Whether to return all results or only up to a given limit',
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1 },
		displayOptions: {
			show: { resource: [resource], operation: [operation], returnAll: [false] },
		},
		default: 50,
		description: 'Max number of results to return',
	},
];

export const properties: INodeProperties[] = [
	{
		displayName: 'Resource',
		name: 'resource',
		type: 'options',
		noDataExpression: true,
		options: [
			{ name: 'Keyword', value: 'keyword' },
			{ name: 'Project', value: 'project' },
			{ name: 'Screenshot', value: 'screenshot' },
			{ name: 'Store Page', value: 'storePage' },
			{ name: 'Store Text', value: 'storeText' },
		],
		default: 'screenshot',
	},
	operations('screenshot', [
		{
			name: 'Export',
			value: 'export',
			action: 'Export screenshots',
			description: 'Render the saved screenshots and download them as a ZIP file',
		},
		{
			name: 'Get Export',
			value: 'getExport',
			action: 'Get a screenshot export',
			description: 'Get the status of an export, with its ZIP file once it is finished',
		},
		{
			name: 'Get Many Exports',
			value: 'getExports',
			action: 'Get many screenshot exports',
			description: 'List the exports of a project',
		},
		{
			name: 'Translate',
			value: 'translate',
			action: 'Translate screenshots',
			description: 'Translate the texts in the screenshots into more languages',
		},
	]),
	operations('storePage', [
		{
			name: 'Publish',
			value: 'publish',
			action: 'Publish to a store page',
			description: 'Send saved screenshots and store texts to App Store Connect or Google Play',
		},
		{
			name: 'Get Publication',
			value: 'getPublication',
			action: 'Get a publication',
			description: 'Get the progress of a publication',
		},
	]),
	operations('storeText', [
		{
			name: 'Get',
			value: 'get',
			action: 'Get store texts',
			description: 'Get the name, description and keywords in every saved language',
		},
		{
			name: 'Translate',
			value: 'translate',
			action: 'Translate store texts',
			description: 'Translate the store texts into more languages',
		},
	]),
	operations('keyword', [
		{
			name: 'Get Many',
			value: 'getAll',
			action: 'Get many keywords',
			description: 'List the tracked keywords with their current rank',
		},
	]),
	operations('project', [
		{
			name: 'Get Many',
			value: 'getAll',
			action: 'Get many projects',
			description: 'List the projects your API key can open',
		},
	]),

	{
		...projectField,
		displayOptions: { hide: { resource: ['project'], operation: ['getExport'] } },
	},

	{
		displayName: 'Formats',
		name: 'formats',
		type: 'multiOptions',
		required: true,
		displayOptions: show('screenshot', ['export']),
		options: [
			{ name: 'Android Phone', value: 'android.phone' },
			{ name: 'Android Tablet 10"', value: 'android.tablet10' },
			{ name: 'Android Tablet 7"', value: 'android.tablet7' },
			{ name: 'iPad 10.5"', value: 'ios.tablet.10.5' },
			{ name: 'iPad 11"', value: 'ios.tablet.11' },
			{ name: 'iPad 12.9"', value: 'ios.tablet.12.9' },
			{ name: 'iPad 13"', value: 'ios.tablet.13' },
			{ name: 'iPhone 6.1"', value: 'ios.phone.6.1' },
			{ name: 'iPhone 6.3"', value: 'ios.phone.6.3' },
			{ name: 'iPhone 6.5"', value: 'ios.phone.6.5' },
			{ name: 'iPhone 6.9"', value: 'ios.phone.6.9' },
			{ name: 'iPhone Duo Cover Display', value: 'ios.phone.duo-outer' },
			{ name: 'iPhone Duo Main Display', value: 'ios.phone.duo-inner' },
		],
		default: ['ios.phone.6.9'],
	},
	{
		displayName: 'Language Names or IDs',
		name: 'languages',
		type: 'multiOptions',
		typeOptions: { loadOptionsMethod: 'getLanguages', loadOptionsDependsOn: ['projectId'] },
		required: true,
		displayOptions: show('screenshot', ['export']),
		default: [],
		description:
			'Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
	},
	{
		displayName: 'Screenshot Set Name or ID',
		name: 'variantId',
		type: 'options',
		typeOptions: { loadOptionsMethod: 'getScreenshotSets', loadOptionsDependsOn: ['projectId'] },
		displayOptions: show('screenshot', ['export', 'translate']),
		default: '',
		description:
			'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
	},
	...waitFields('screenshot', 'export', 'the ZIP file is ready'),
	{
		displayName: 'Export ID',
		name: 'exportId',
		type: 'string',
		required: true,
		displayOptions: show('screenshot', ['getExport']),
		default: '',
	},
	{
		displayName: 'Put Output File in Field',
		name: 'binaryField',
		type: 'string',
		displayOptions: show('screenshot', ['export', 'getExport']),
		default: 'data',
		hint: 'The name of the output binary field to put the ZIP file in',
	},
	...listFields('screenshot', 'getExports'),
	{
		displayName: 'Target Languages',
		name: 'targetLanguages',
		type: 'string',
		required: true,
		displayOptions: { show: { resource: ['screenshot', 'storeText'], operation: ['translate'] } },
		default: '',
		placeholder: 'de, fr, ja, pt-BR',
		description: 'Language codes, separated by commas',
	},
	{
		displayName: 'Devices',
		name: 'layouts',
		type: 'multiOptions',
		displayOptions: show('screenshot', ['translate']),
		options: [
			{ name: 'Laptop', value: 'desktop' },
			{ name: 'Phone', value: 'mobile' },
			{ name: 'Tablet', value: 'tablet' },
		],
		default: ['mobile'],
	},

	storeField('storePage', ['publish']),
	{
		displayName: 'Publish',
		name: 'content',
		type: 'multiOptions',
		required: true,
		displayOptions: show('storePage', ['publish']),
		options: [
			{ name: 'Screenshots', value: 'screenshots' },
			{ name: 'Store Texts', value: 'texts' },
		],
		default: ['screenshots'],
		description: 'This replaces what is on the store page for the chosen languages',
	},
	{
		displayName: 'Language Names or IDs',
		name: 'locales',
		type: 'multiOptions',
		typeOptions: { loadOptionsMethod: 'getLanguages', loadOptionsDependsOn: ['projectId'] },
		required: true,
		displayOptions: show('storePage', ['publish']),
		default: [],
		description:
			'Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
	},
	{
		displayName: 'Screenshot Sizes',
		name: 'appleSizes',
		type: 'multiOptions',
		displayOptions: show('storePage', ['publish'], {
			provider: ['apple'],
			content: ['screenshots'],
		}),
		options: [
			{ name: 'iPad 10.5"', value: 'APP_IPAD_105' },
			{ name: 'iPad 11"', value: 'APP_IPAD_PRO_3GEN_11' },
			{ name: 'iPad 12.9"', value: 'APP_IPAD_PRO_129' },
			{ name: 'iPad 13"', value: 'APP_IPAD_PRO_3GEN_129' },
			{ name: 'iPhone 6.1"', value: 'APP_IPHONE_58' },
			{ name: 'iPhone 6.3"', value: 'APP_IPHONE_61' },
			{ name: 'iPhone 6.5"', value: 'APP_IPHONE_65' },
			{ name: 'iPhone 6.9"', value: 'APP_IPHONE_67' },
			{ name: 'iPhone Duo Cover Display', value: 'ALF_IPHONE_DUO_OUTER' },
			{ name: 'iPhone Duo Main Display', value: 'ALF_IPHONE_DUO_INNER' },
		],
		default: ['APP_IPHONE_67'],
	},
	{
		displayName: 'Screenshot Sizes',
		name: 'playSizes',
		type: 'multiOptions',
		displayOptions: show('storePage', ['publish'], {
			provider: ['google_play'],
			content: ['screenshots'],
		}),
		options: [
			{ name: 'Phone', value: 'phoneScreenshots' },
			{ name: 'Tablet 10"', value: 'tenInchScreenshots' },
			{ name: 'Tablet 7"', value: 'sevenInchScreenshots' },
			{ name: 'Watch', value: 'wearScreenshots' },
		],
		default: ['phoneScreenshots'],
	},
	{
		displayName: 'Additional Fields',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Field',
		displayOptions: show('storePage', ['publish']),
		default: {},
		options: [
			{
				displayName: 'App Store Version',
				name: 'version',
				type: 'string',
				default: '',
				placeholder: '2.4.0',
				description: 'Leave empty to use the version you are preparing in App Store Connect',
			},
			{
				displayName: 'Screenshot Set Name or ID',
				name: 'screenshots',
				type: 'options',
				typeOptions: {
					loadOptionsMethod: 'getScreenshotSets',
					loadOptionsDependsOn: ['projectId'],
				},
				default: '',
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
			},
			{
				displayName: 'Store Text Set Name or ID',
				name: 'listing',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getTextSets', loadOptionsDependsOn: ['projectId'] },
				default: '',
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
			},
		],
	},
	...waitFields('storePage', 'publish', 'the store has accepted everything'),
	{
		displayName: 'Publication ID',
		name: 'publicationId',
		type: 'string',
		required: true,
		displayOptions: show('storePage', ['getPublication']),
		default: '',
	},

	{
		displayName: 'Store',
		name: 'storeProvider',
		type: 'options',
		displayOptions: show('keyword', ['getAll']),
		options: [
			{ name: 'App Store', value: 'app_store' },
			{ name: 'Google Play', value: 'google_play' },
		],
		default: 'app_store',
	},
	...listFields('keyword', 'getAll'),
	...listFields('project', 'getAll'),
];
