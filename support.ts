// Which kinds of file a model takes natively. Three answers, the first that knows wins: the person's own rules, the
// catalog (models.dev, by provider and model), then the families below for models newer than the catalog. Nothing known
// means nothing passed: the file stays as Pi Roam shows it.

import catalog from "./catalog.json" with { type: "json" };
import { FILE_KINDS, type FileKind } from "./kinds.ts";

/** A model as the rules and the catalog know it. */
export type ModelName = {
	/** The provider's type (`anthropic`, `openai-codex`, ...). */
	readonly provider: string;
	/** What else the provider is called here: the name a person gave it, its id. Rules match these too. */
	readonly aliases?: readonly string[];
	readonly model: string;
};

/** A person's rule: the kinds it names are set for the models `model` matches; the others are left as they are. */
export type Rule = { readonly model: string } & { readonly [kind in FileKind]?: boolean };

/** Whether a kind is passed, and who said so. */
export type Answer = { readonly on: boolean; readonly by: "rule" | "catalog" | "family" | "unknown" };
export type Support = { readonly [kind in FileKind]: Answer };

type Family = { readonly provider: RegExp; readonly model: RegExp; readonly kinds: readonly FileKind[] };

/** Models the catalog may not list yet, and what it has no word for: OpenAI reads Office files, the catalog can't say so. */
const FAMILIES: readonly Family[] = [
	{ provider: /^(anthropic|doppelclaude)$/, model: /^claude-/, kinds: ["pdf"] },
	{ provider: /^(openai|openai-codex)$/, model: /^gpt-([5-9]|\d\d)/, kinds: ["pdf", "office"] },
	{ provider: /^google(-vertex|-ai-ultra)?$/, model: /^gemini-(\d|pro|flash)/, kinds: ["pdf", "audio", "video"] },
	{ provider: /^(alibaba|qwen)/, model: /^qwen[\d.]*-omni/, kinds: ["audio", "video"] },
];

const CATALOG: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>> = catalog.providers;
export const CATALOG_DATE: string = catalog.updated;

/** A model's id without what a provider's own list adds to it: a context mark (`[1m]`). */
const plain = (model: string) => model.replace(/\[[^\]]*\]$/, "");

/** The kinds the catalog lists for `model` of `provider`; `undefined` when it doesn't know the model. */
function listed(provider: string, model: string): readonly FileKind[] | undefined {
	const row = Object.hasOwn(CATALOG, provider) ? CATALOG[provider]! : undefined;
	if (row === undefined) return undefined;
	const kinds = FILE_KINDS.filter((kind) => row[kind]?.includes(model));
	return kinds.length === 0 && !row.none?.includes(model) ? undefined : kinds;
}

/** `pattern` as a rule writes it, `*` for anything, tried on the whole `provider/model`, letter case aside. */
export function matches(pattern: string, { provider, aliases = [], model }: ModelName): boolean {
	const source = pattern
		.trim()
		.split("*")
		.map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
		.join(".*");
	const whole = new RegExp(`^${pattern.includes("/") ? source : `(.*/)?${source}`}$`, "i");
	return [provider, ...aliases].some(
		(name) => whole.test(`${name}/${model}`) || whole.test(`${name}/${plain(model)}`),
	);
}

export function supportOf(name: ModelName, rules: readonly Rule[]): Support {
	const model = plain(name.model);
	const known = listed(name.provider, model);
	const family = FAMILIES.find((one) => one.provider.test(name.provider) && one.model.test(model));
	const mine = rules.filter((rule) => matches(rule.model, name));
	const answer = (kind: FileKind): Answer => {
		// The last rule that names the kind wins, so a rule for one model goes after the one for its provider.
		const rule = mine.findLast((one) => one[kind] !== undefined);
		if (rule !== undefined) return { on: rule[kind]!, by: "rule" };
		if (known !== undefined && kind !== "office") return { on: known.includes(kind), by: "catalog" };
		// The catalog has no word for Office files: where it knows the model, they go only with PDFs.
		if (known !== undefined && !known.includes("pdf")) return { on: false, by: "catalog" };
		if (family !== undefined) return { on: family.kinds.includes(kind), by: "family" };
		return { on: false, by: "unknown" };
	};
	return { pdf: answer("pdf"), office: answer("office"), audio: answer("audio"), video: answer("video") };
}
