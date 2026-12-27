import type { IDataObject, IPollFunctions } from 'n8n-workflow';
import { apiRequest, keywordRow } from '../shared';

type Entry = { key: string; value: string | number | null; json: IDataObject };
export type Snapshot = Record<string, Entry['value']>;

const FINISHED_EXPORTS = ['succeeded', 'failed', 'cancelled', 'indeterminate'];
const FINISHED_PUBLICATIONS = ['completed', 'failed', 'uncertain', 'cancelled'];

const finished = (rows: IDataObject[], field: string, states: string[]): Entry[] =>
	rows
		.filter((row) => states.includes(String(row[field])))
		.map((row) => ({ key: String(row.id), value: String(row[field]), json: row }));

const readers: Record<string, (context: IPollFunctions, projectId: string) => Promise<Entry[]>> = {
	async exportFinished(context, projectId) {
		const { items } = await apiRequest(context, {
			path: '/renders',
			qs: { projectId, limit: 50 },
		});
		return finished(items as IDataObject[], 'status', FINISHED_EXPORTS);
	},
	async publicationFinished(context, projectId) {
		const { jobs } = await apiRequest(context, {
			method: 'POST',
			path: '/stores/inspect',
			body: { projectId, provider: 'apple', view: 'jobs' },
		});
		return finished(jobs as IDataObject[], 'state', FINISHED_PUBLICATIONS);
	},
	async translationAdded(context, projectId) {
		const { rows } = await apiRequest(context, {
			path: '/translations',
			qs: { generationId: projectId, summary: '1' },
		});
		return (rows as IDataObject[]).map((row) => ({
			key: String(row.language),
			value: null,
			json: { projectId, language: row.language },
		}));
	},
	async rankChanged(context, projectId) {
		const { rows } = await apiRequest(context, {
			path: '/keywords',
			qs: { projectId, storeProvider: context.getNodeParameter('storeProvider') as string },
		});
		return (rows as IDataObject[])
			.filter((row) => row.latestScrapedAt)
			.map((row) => ({
				key: String(row.id),
				value: row.position as number | null,
				json: keywordRow(row),
			}));
	},
};

function movedEnough(before: Entry['value'], now: Entry['value'], minimum: number) {
	if (before === now) return false;
	return typeof before === 'number' && typeof now === 'number'
		? Math.abs(before - now) >= minimum
		: true;
}

export function compare(entries: Entry[], before: Snapshot, event: string, minimum: number) {
	if (event === 'rankChanged' && !entries.length) return { snapshot: before, items: [] };
	const snapshot: Snapshot = {};
	const items: IDataObject[] = [];
	for (const { key, value, json } of entries) {
		const known = key in before;
		if (event !== 'rankChanged') {
			snapshot[key] = value;
			if (!known) items.push(json);
			continue;
		}
		const moved = known && movedEnough(before[key], value, minimum);
		snapshot[key] = known && !moved ? before[key] : value;
		if (moved) items.push({ ...json, previousPosition: before[key] });
	}
	return { snapshot, items };
}

export const readEvent = (context: IPollFunctions, event: string, projectId: string) =>
	readers[event](context, projectId);
