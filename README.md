# Native files

**Give the model the file itself.** Attach a PDF, a spreadsheet, a voice note or a clip in [Pi Roam](https://pi.dev/roam), and a model that understands it natively gets it whole: layout, charts, scans, sound and all.

[![CI](https://github.com/rcnazar/pi-roam-native-files/actions/workflows/ci.yml/badge.svg)](https://github.com/rcnazar/pi-roam-native-files/actions/workflows/ci.yml)
[![Pi Roam 1.12+](https://img.shields.io/badge/Pi%20Roam-1.12%2B-2f7ea1)](https://pi.dev/roam)
[![License: MIT-0](https://img.shields.io/badge/license-MIT--0-2f7ea1)](LICENSE)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/rcnazar/pi-roam-native-files/main/docs/images/compare-dark.png">
  <img alt="The same question about a chart in a PDF, asked twice. Without the plugin the agent reads raw bytes, runs two commands, one fails, and 53K tokens later it answers. With it the model just looks at the page and answers, in one step and 34K tokens." src="https://raw.githubusercontent.com/rcnazar/pi-roam-native-files/main/docs/images/compare-light.png">
</picture>

*The same question about a bar chart in a PDF, asked of the same model. Nothing here is staged but the lemonade.*

Out of the box, Pi Roam shows models text and pictures. Anything else you attach reaches them as a path and the words "a binary file, not shown", and the agent has to dig the content out with whatever tools the machine has. Yet most models read PDFs natively, and some take Office files, audio and video too. This plugin closes that gap.

## Install

```sh
pi-roam plugin install git:github.com/rcnazar/pi-roam-native-files
```

Or paste `git:github.com/rcnazar/pi-roam-native-files` into **Plugins → Add plugin**. There is nothing to set up: attach a file and ask.

## What you can do with it

- **Attach and ask.** Use **+**, drop a file or mention one with `@`. "Which corner sold the most, judging by the chart?"
- **Let the agent open files.** When it reads `reports/q3.pdf` itself, it gets the file and not its bytes. No new tool to learn: it is the `read` it already has.
- **Read scans.** The model sees the page, so a photographed contract works like any other.
- **Switch models freely.** Each request asks again what the model at hand takes. Nothing in your conversation is rewritten.

## What goes through

| | PDF | Office | Audio | Video | Tried live |
| --- | :-: | :-: | :-: | :-: | --- |
| **Claude**, through Claude Code ([Doppelclaude](https://github.com/thurstonsand/pi-doppelclaude)) | ✓ | | | | ✓ |
| **Claude**, Anthropic API | ✓ | | | | ✓ |
| **GPT**, ChatGPT plan (Codex) | ✓ | ✓ | some | | ✓ PDF and Office |
| **GPT**, OpenAI API and Azure | ✓ | ✓ | some | | not yet |
| **Gemini**, Gemini API, Vertex AI, Interactions API | ✓ | | ✓ | ✓ | not yet |
| **Qwen**, Alibaba | some | | Omni | most | not yet |
| **Others** (OpenRouter, Mistral, xAI, ...) through Chat Completions | by model | | WAV, MP3 | by model | not yet |

"Not yet" means what it says: the requests follow each provider's documentation and are tested against the ones Pi builds, but nobody has reported a real answer so far. [Tell us](https://github.com/rcnazar/pi-roam-native-files/issues/new/choose) how it went for you.

<details>
<summary>File types</summary>

| Kind | Extensions |
| --- | --- |
| PDF | `pdf` |
| Office | `docx`, `xlsx`, `pptx` |
| Audio | `wav`, `mp3`, `m4a`, `ogg`, `oga`, `opus`, `flac`, `aac`, `aiff`, `aif`, `weba` |
| Video | `mp4`, `m4v`, `mov`, `webm`, `mpg`, `mpeg`, `avi` |

A file goes only if its first bytes agree with its name. Text and pictures are left to Pi Roam, which passes them already.

</details>

## Your models, your rules

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/rcnazar/pi-roam-native-files/main/docs/images/table-dark.png">
  <img align="right" width="420" alt="The settings page: each model with four buttons, PDF, Office, Audio and Video. The ones it takes are pressed; a dot marks what was set by hand." src="https://raw.githubusercontent.com/rcnazar/pi-roam-native-files/main/docs/images/table-light.png">
</picture>

Open **Settings → Native files**. Every model you have is there with the kinds it takes, from the open catalog [models.dev](https://models.dev), kept **by provider and model**: the same model often takes a file at one door and refuses it at another.

Press a kind to change it for that model. A dot marks what you set.

For many models at once, add a rule with `*`:

| Rule | Means |
| --- | --- |
| `openrouter/*` | everything on OpenRouter |
| `*/qwen4-*` | Qwen 4, wherever it runs |
| `gpt-6-luna` | that model, at any provider |

The last rule that matches wins, and a kind a rule doesn't name stays as in the table.

**A server of your own** (llama.cpp, vLLM, LM Studio, ...) starts with everything off, since no catalog knows what you run. Press what it takes.

<br clear="right">

## Good to know

- **Where your files go.** To the provider of the model you are talking to, and nowhere else. The plugin makes no request of its own, has no telemetry and keeps no copy.
- **What a file costs.** A page of a PDF counts as its text and a picture of it. With most providers the file is part of every request while the conversation holds it, mostly at the price of cached input.
- **Size.** Up to 20 MB per file, which you can change. When several don't fit in one request, the newest go first and the agent is told what stayed behind.
- **A file the provider refuses,** damaged or not to its liking, doesn't break the conversation: the request is made again without it, and the agent is told why.
- **Claude Code after a restart** no longer has the files from before. The agent notices and reads them again.
- **On a ChatGPT plan** the first file of a conversation that began without one shows a failed attempt before the answer. Codex takes no file on a connection opened without one, so Pi has to open another.

## How it works

```mermaid
flowchart LR
    A["You attach a file,<br>or the agent reads one"] --> B{"Does this model take it,<br>through this provider?"}
    B -- "no, or unknown" --> C["Pi Roam as ever:<br>a path to work with"]
    B -- yes --> D["The file goes into the request,<br>in the provider's own format"]
    D -- refused --> C
```

Three of Pi Roam's hooks and no patching: one answers `read`, one marks where each file belongs before a request, one puts it there once Pi has written the request. Which files count is told from what Pi Roam itself recorded, never from text, so a web page that pretends to be an attachment gets nothing sent. [More about the design](docs/how-it-works.md).

## Contributing

Issues and pull requests are welcome, above all reports from the "not yet" rows. [CONTRIBUTING.md](CONTRIBUTING.md) says how to run the tests and add a provider's format. Something that looks like a security problem? [Tell us privately](SECURITY.md).

Prefer to go your own way? Fork it. The license asks for nothing in return.

## Thanks

To [models.dev](https://github.com/anomalyco/models.dev) (MIT) for the catalog, and to [pi-native-audio](https://github.com/limouren/pi-native-audio) and [pi-ext](https://github.com/spnngl/pi-ext), which showed that Pi's hooks can carry a file. If all you need is audio on Gemini or GPT-6.3 Astra, pi-native-audio does that one thing with care.

## License

[MIT No Attribution](LICENSE). An independent plugin, not affiliated with Earendil or with any model provider.
