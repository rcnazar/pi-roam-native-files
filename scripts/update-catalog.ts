// Writes `catalog.json` from models.dev (MIT): which models of which providers take PDFs, audio and video. Only providers
// Pi knows, under Pi's own names. Run it with `npm run update-catalog`; review the diff like any other change.

import { writeFile } from "node:fs/promises";

/** Pi's provider names and models.dev's, where the two differ. A missing pair means the name is the same. */
const RENAMED: Readonly<Record<string, string>> = {
	doppelclaude: "anthropic",
	"openai-codex": "openai",
	"google-ai-ultra": "google",
	"qwen-token-plan": "alibaba-token-plan",
	"qwen-token-plan-individual": "alibaba-token-plan",
	"qwen-token-plan-cn": "alibaba-token-plan-cn",
	"qwen-token-plan-individual-cn": "alibaba-token-plan-cn",
	"vercel-ai-gateway": "vercel",
	fireworks: "fireworks-ai",
	together: "togetherai",
	"zai-coding-cn": "zhipuai-coding-plan",
};
const SAME = [
	...["anthropic", "openai", "google", "google-vertex", "amazon-bedrock", "azure", "openrouter", "github-copilot"],
	...[
		"mistral",
		"xai",
		"groq",
		"zai",
		"minimax",
		"minimax-cn",
		"moonshotai",
		"moonshotai-cn",
		"huggingface",
		"baseten",
	],
	...["opencode", "opencode-go", "meta", "nvidia", "cloudflare-workers-ai", "cloudflare-ai-gateway", "xiaomi"],
	...["xiaomi-token-plan-cn", "xiaomi-token-plan-ams", "xiaomi-token-plan-sgp", "alibaba", "alibaba-cn"],
];
const KINDS = ["pdf", "audio", "video"] as const;
/** The providers `support.ts` has family rules for. */
const GUESSED = /^(anthropic|doppelclaude|openai|openai-codex|google.*|alibaba.*|qwen.*)$/;

type Listed = { readonly id: string; readonly modalities?: { readonly input?: readonly string[] } };
type Source = Readonly<Record<string, { readonly models: Readonly<Record<string, Listed>> }>>;

const answer = await fetch("https://models.dev/api.json");
if (!answer.ok) throw new Error(`models.dev answered ${answer.status}`);
// Cast: the shape is models.dev's public one, and only the fields read below are relied on.
const source = (await answer.json()) as Source;

const providers: Record<string, Record<string, string[]>> = {};
for (const [ours, theirs] of [...SAME.map((name) => [name, name]), ...Object.entries(RENAMED)].sort()) {
	const models = Object.values(source[theirs!]?.models ?? {});
	const row: Record<string, string[]> = {};
	for (const kind of KINDS) {
		const ids = models.filter((model) => model.modalities?.input?.includes(kind)).map(({ id }) => id);
		if (ids.length > 0) row[kind] = ids.sort();
	}
	// Only where a family rule could answer for a model the catalog knows to take none.
	const none = models.filter((model) => !KINDS.some((kind) => model.modalities?.input?.includes(kind)));
	if (GUESSED.test(ours!) && none.length > 0) row.none = none.map(({ id }) => id).sort();
	if (Object.keys(row).length > 0) providers[ours!] = row;
}
const count = Object.values(providers).flatMap((row) => Object.values(row).flat()).length;
if (providers.anthropic?.pdf === undefined || count < 200)
	throw new Error("models.dev looks incomplete: nothing written");
const file = { source: "https://models.dev/api.json (MIT)", updated: new Date().toISOString().slice(0, 10), providers };
await writeFile(new URL("../catalog.json", import.meta.url), `${JSON.stringify(file, null, "\t")}\n`);
console.log(`${Object.keys(providers).length} providers, ${count} entries`);
