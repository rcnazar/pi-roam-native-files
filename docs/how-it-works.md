# How it works

Pi's messages hold text and pictures. There is no type for a document, so a plugin can't simply add one to a conversation. What it can do is change a request on its way out. The plugin works at three moments of a turn, all in [`worker.ts`](../worker.ts).

## 1. The agent reads a file

After the built-in `read` ran on a file the model takes natively, the result becomes one line ("q3.pdf (application/pdf, 1.2 MB). It comes as a file, not as text.") and remembers the file: its machine, path, type, size and hash. A `read` inside a script is left alone, because its result goes to the script.

## 2. Before a request

[`passing.ts`](../passing.ts) finds every file the conversation holds and decides its fate.

- **Which files.** A person's attachments come from the record Pi Roam keeps with each input, and the agent's from the details of its `read` results. A text that looks like either counts for nothing.
- **Whether they go.** [`support.ts`](../support.ts) asks your rules, then the catalog, then a few families for models newer than the catalog. Nothing known means nothing sent. The provider's format must have a place for the file too.
- **What stays behind** gets a reason the model can read.

Each file gets a line in the message right after its mention or result:

```
<native-file id="1264dbe533b4-1" name="q3.pdf" type="application/pdf" size="1.2 MB">...</native-file>
```

## 3. Once Pi has written the request

The body is now in the provider's own format. An adapter in [`wire/`](../wire) finds the lines and puts each file right after its own:

| Format | In a message | In a tool's result |
| --- | --- | --- |
| Anthropic Messages | `document` | `document` inside the `tool_result` |
| OpenAI Responses | `input_file`, `input_audio` | the same, in the call's `output` |
| Chat Completions | `file`, `input_audio`, `video_url` | in a message after the round's results |
| Gemini `generateContent` | `inlineData` | `inlineData` in the `functionResponse` |
| Gemini Interactions | `document`, `audio`, `video` | the same, in the step's `result` |

Nothing else in the body changes, and nothing is written to the conversation.

## Things we learned the hard way

**Claude Code keeps the conversation itself.** Doppelclaude sends it only the newest turn and compares the rest with what it sent before. A file goes once, in its own turn, and its line must read the same ever after. One word changed in an old message, and Claude Code starts over from text alone, without the file. The same happens whenever a tool's result holds a document, so such a result brings the conversation's earlier files along. Before it did, an agent asked to compare two files read one, lost the other, read that one, lost the first, and never stopped. That is also why one file goes three times at most.

**Codex is particular about connections.** Pi keeps one connection open per conversation. Codex refuses a file on a connection whose first request had none, with "The 'input' parameter is not supported for this request." The very same request passes on a new connection. So a refusal in those words isn't believed the first time.

**A refusal shouldn't cost an answer.** The hook that sees a response runs before Pi decides whether to try again. When the provider refuses a file, the plugin puts it aside, says so in the failure's text, and Pi makes the request again at once. An overloaded provider or an expired sign-in is never taken for a refusal.

**The same file, once.** A file attached twice goes once per request, and the second line points to the first.
