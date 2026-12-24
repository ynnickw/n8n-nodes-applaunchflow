import type {
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	IPollFunctions,
} from 'n8n-workflow';
import { NodeConnectionTypes } from 'n8n-workflow';
import { getProjects, projectField } from '../shared';
import type { Snapshot } from './events';
import { compare, readEvent } from './events';

export class AppLaunchFlowTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'AppLaunchFlow Trigger',
		name: 'appLaunchFlowTrigger',
		icon: {
			light: 'file:../../icons/applaunchflow.svg',
			dark: 'file:../../icons/applaunchflow.dark.svg',
		},
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["event"]}}',
		description: 'Starts a workflow when an export, a publication or a keyword rank changes',
		defaults: { name: 'AppLaunchFlow Trigger' },
		codex: {
			categories: ['Marketing & Content', 'Development'],
			resources: {
				primaryDocumentation: [{ url: 'https://github.com/ynnickw/n8n-nodes-applaunchflow' }],
			},
		},
		polling: true,
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'appLaunchFlowApi', required: true }],
		properties: [
			{
				displayName: 'Trigger On',
				name: 'event',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'Keyword Rank Changed',
						value: 'rankChanged',
						description: 'A tracked keyword moved up or down in the store search',
					},
					{
						name: 'Screenshot Export Finished',
						value: 'exportFinished',
						description: 'An export succeeded, failed or was cancelled',
					},
					{
						name: 'Store Page Published',
						value: 'publicationFinished',
						description: 'A publication to the App Store or Google Play finished or failed',
					},
					{
						name: 'Translation Added',
						value: 'translationAdded',
						description: 'The screenshots are available in a new language',
					},
				],
				default: 'exportFinished',
			},
			projectField,
			{
				displayName: 'Store',
				name: 'storeProvider',
				type: 'options',
				required: true,
				displayOptions: { show: { event: ['rankChanged'] } },
				options: [
					{ name: 'App Store', value: 'app_store' },
					{ name: 'Google Play', value: 'google_play' },
				],
				default: 'app_store',
			},
			{
				displayName: 'Minimum Change',
				name: 'minimumChange',
				type: 'number',
				required: true,
				typeOptions: { minValue: 1 },
				displayOptions: { show: { event: ['rankChanged'] } },
				default: 1,
				description: 'Number of places a keyword must move before the workflow starts',
			},
		],
	};

	methods = { loadOptions: { getProjects } };

	async poll(this: IPollFunctions): Promise<INodeExecutionData[][] | null> {
		const event = this.getNodeParameter('event') as string;
		const projectId = this.getNodeParameter('projectId') as string;
		const entries = await readEvent(this, event, projectId);
		if (this.getMode() === 'manual')
			return entries.length ? [this.helpers.returnJsonArray(entries[0].json)] : null;

		const source = [
			event,
			projectId,
			event === 'rankChanged' ? this.getNodeParameter('storeProvider') : '',
		].join(':');
		const saved = this.getWorkflowStaticData('node') as { source?: string; snapshot?: Snapshot };
		const { snapshot, items } = compare(
			entries,
			saved.snapshot ?? {},
			event,
			this.getNodeParameter('minimumChange', 1) as number,
		);
		const first = saved.source !== source;
		saved.source = source;
		saved.snapshot = snapshot;
		return first || !items.length ? null : [this.helpers.returnJsonArray(items)];
	}
}
