# n8n-nodes-applaunchflow

Export app store screenshots from [AppLaunchFlow](https://www.applaunchflow.com) and publish screenshots and store texts to the App Store and Google Play from an [n8n](https://n8n.io) workflow.

[Installation](#installation) · [Credentials](#credentials) · [Operations](#operations) · [Trigger](#trigger) · [Examples](#examples)

## Installation

Follow the [guide for community nodes](https://docs.n8n.io/integrations/community-nodes/installation/) and enter `n8n-nodes-applaunchflow`.

## Credentials

1. Open your project in [AppLaunchFlow](https://dashboard.applaunchflow.com) and go to **Developer API**.
2. Create an API key. Pick the permission that fits your workflow:

   | Permission            | What a workflow can do                                |
   | --------------------- | ----------------------------------------------------- |
   | **Read**              | Read exports, store texts and keyword ranks           |
   | **Write**             | Also export and translate screenshots and store texts |
   | **Write and publish** | Also publish to the App Store and Google Play         |

3. Paste the key into the **AppLaunchFlow API** credential in n8n.

Publishing also needs App Store Connect or Google Play to be connected in AppLaunchFlow, and the app to be linked to the project. The key has to belong to the owner of the project.

## Operations

| Resource       | Operation        | Result                                                                     |
| -------------- | ---------------- | -------------------------------------------------------------------------- |
| **Screenshot** | Export           | A ZIP file with the chosen sizes and languages                             |
|                | Get Export       | One export, with the file when it is finished                              |
|                | Get Many Exports | The latest exports of a project                                            |
|                | Translate        | Screenshot texts in more languages                                         |
| **Store Page** | Publish          | Sends screenshots, store texts or both to App Store Connect or Google Play |
|                | Get Publication  | The state of a publication                                                 |
| **Store Text** | Get              | One item per language with name, description, keywords and more            |
|                | Translate        | Store texts in more languages                                              |
| **Keyword**    | Get Many         | Tracked keywords with rank and change                                      |
| **Project**    | Get Many         | Your projects                                                              |

For the App Store, **Publish** fills a version you can still edit. It does not submit the version for review.

## Trigger

**AppLaunchFlow Trigger** starts a workflow when:

- a keyword rank changed
- a screenshot export finished
- a store page was published
- a translation was added

## Examples

- **Publish on release:** GitHub Trigger (release published) → AppLaunchFlow (Publish) → Slack (message)
- **Rank alert:** AppLaunchFlow Trigger (keyword rank changed) → If (position above 10) → Email
- **Keep files:** AppLaunchFlow Trigger (screenshot export finished) → AppLaunchFlow (Get Export) → Google Drive (upload)

## Development

```bash
npm ci
npm run lint
npm run build
npm test
```

`npm run release` sets the version and pushes a tag. The publish workflow then publishes to npm with provenance, which n8n requires for verified nodes.

## Resources

- [AppLaunchFlow API reference](https://dashboard.applaunchflow.com/docs/api)
- [n8n community nodes](https://docs.n8n.io/integrations/#community-nodes)

## License

[MIT](LICENSE)
