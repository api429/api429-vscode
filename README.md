# API429 Selection Assistant
[Русский](README.ru.md) · Desktop VS Code 1.95+ · MIT

Select one piece of code, choose a chat model and ask for a review, an explanation, unit tests or a custom answer. Responses open beside the source in an unsaved plain-text document. Your files stay unchanged.

## Install and try it

1. Download the VSIX from [Releases](https://github.com/api429/api429-vscode/releases) or build it below. In the Command Palette choose **Extensions: Install from VSIX...** and select the file.
2. In a trusted workspace run **API429: Set API Key**. Enter your [API429](https://api429.com/en?utm_source=github&utm_medium=referral&utm_campaign=api429-vscode&utm_content=en) key in the masked input.
3. Select this example and right-click **API429: Ask About Selection**.

```js
function total(items) {
  return items.reduce((sum, item) => sum + item.price);
}
```

4. Choose **Custom question…** and ask “What happens for an empty array or a single item?” Enter an available chat model ID from your API429 account.
5. Check the destination, instruction, length and preview. Choose **Send selection** only after reviewing the complete highlighted text. A request may cost money.

Check the answer against JavaScript behavior. An empty array throws, and a single element returns the object itself. An initial accumulator of zero fixes both cases for numeric prices. This is a manual reference, not a recorded model response.

## What leaves the editor?

Each confirmation authorizes one non-streaming POST to the [chat API](https://api429.com/en/docs/api-reference/chat-completions?utm_source=github&utm_medium=referral&utm_campaign=api429-vscode&utm_content=en) at `https://gateway.api429.com/v1/chat/completions`. The request includes the model ID, instruction, selected text and a bearer credential. The extension does not read other files, include file names, log requests, follow redirects, retry or apply edits. No startup traffic.

- The confirmation previews the first 260 UTF-16 units. The complete selection is sent, up to 16,000 units. Custom instructions allow 500. Remove secrets first.
- The model ID is remembered in global extension state. The key lives in VS Code SecretStorage. **API429: Forget API Key** deletes the local copy. Revoke exposed credentials separately in your API429 account.
- The timeout is 60 seconds. Cancelling a request may still incur charges if processing already began. HTTP 401 indicates an authentication issue. For 429, check usage and rate limits before retrying.
- Responses are untrusted text. Inspect suggestions before using them. VS Code may retain unsaved documents in its backups.

## Build and check

With Node.js 22 or 24 and npm, from the project root

```sh
npm test
npm run package
```

The tests mock VS Code and HTTP. Packaging downloads the pinned VSIX builder via npm. The runtime has no third-party dependencies. To check cancellation manually, follow the example and dismiss the confirmation. No request should appear and no document should open.
