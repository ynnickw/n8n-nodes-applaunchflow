import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	Icon,
	INodeProperties,
} from 'n8n-workflow';

export class AppLaunchFlowApi implements ICredentialType {
	name = 'appLaunchFlowApi';

	displayName = 'AppLaunchFlow API';

	icon: Icon = {
		light: 'file:../icons/applaunchflow.svg',
		dark: 'file:../icons/applaunchflow.dark.svg',
	};

	documentationUrl =
		'https://github.com/ynnickw/n8n-nodes-applaunchflow?tab=readme-ov-file#credentials';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
			description:
				'Create it in your project under Developer API. Pick "Write and publish" if a workflow should publish to the stores.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: { headers: { Authorization: '=Bearer {{$credentials.apiKey}}' } },
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://dashboard.applaunchflow.com/api/v1',
			url: '/projects',
			qs: { limit: 1 },
		},
	};
}
