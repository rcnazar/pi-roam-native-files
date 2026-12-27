// The plugin in a session: three moments of a turn.
//
// 1. The agent reads a file (`read`): when it is a kind the model takes natively, the result says so instead of showing
//    its bytes as text, and remembers which file it was.
// 2. Before a request, the conversation's files are found and read, and each gets a line in the messages (`passing.ts`).
// 3. Once pi-ai has written the provider's own request, each file goes in after its line (`wire/`).
//
// Nothing is written to the transcript but the `read` result, so another model, or none of this plugin, reads the same
// conversation without harm.

import { type Context, contribute, defineFacet, withTicks } from "@earendil-works/pi-roam/v1";
import { conversationKey } from "@earendil-works/pi-roam/v1/harness";
import {
	type Agent,
	type ConversationId,
	defineExtension,
	GenerationTask,
	type HookApi,
	hook,
	ToolTask,
} from "@earendil-works/pi-roam/v1/worker";
import { HarnessPlugins, HeldThings, SessionHarness, thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { DETAILS, READ_TOOL, type ReadDetails } from "./attached.ts";
import { FIRST_VALUES, SettingsKind, type Values } from "./contract.ts";
import { History } from "./history.ts";
import { namedType } from "./kinds.ts";
import { type NativeFile, sizeText } from "./label.ts";
import { pass, unsupported } from "./passing.ts";
import { nativeFiles } from "./plugin.ts";
import { FileProblem, FileStore, nameOf, readFile } from "./reader.ts";
import { blamesFiles, Verdicts } from "./refusals.ts";
import { type ModelName, type Support, supportOf } from "./support.ts";
import { isJson, type Wire, wireOf } from "./wire/index.ts";

const MEGABYTE = 1024 * 1024;

/** The model a conversation asks now, and what is known of it. */
type Asked = {
	readonly key: string;
	/** Whether files are passed at all (Settings). */
	readonly on: boolean;
	/** Its name, as people read it. */
	readonly model: string;
	readonly wire: Wire | undefined;
	readonly support: Support;
};

/** The files of a request between the hook that chose them and the one that places them. */
type Sending = {
	readonly model: string;
	readonly files: ReadonlyMap<string, NativeFile>;
	readonly hashes: ReadonlyMap<string, string>;
	readonly secondTry: RegExp | undefined;
	placed: readonly string[];
};

export default defineFacet((host, self) => {
	/** The settings in effect, followed live; the first values while none is held. */
	let settings: () => Values = () => FIRST_VALUES;
	thingHarness(self, SettingsKind, (things) => {
		const nearest = things.at(-1);
		const use = nearest === undefined ? undefined : withTicks(nearest.ref, "use");
		settings = use === undefined ? () => FIRST_VALUES : () => use.values.value;
		return {};
	});

	contribute(host, nativeFiles.id("passing"), (own) => {
		const held = own.registry(HeldThings);
		const harness = own.registry(SessionHarness);
		const history = new History();
		const verdicts = new Verdicts();
		const sending = new Map<ConversationId, Sending>();
		const store = new FileStore(async ({ machine, folder }, context) =>
			// Casts: both come from Pi Roam's own records of this session.
			harness.value?.env({ machine, folder } as Parameters<NonNullable<typeof harness.value>["env"]>[0], context),
		);

		/** How `provider` presents itself: its type, and the names people know it by. */
		const providerOf = (provider: string): Omit<ModelName, "model"> => {
			for (const things of held.value?.things.values() ?? []) {
				for (const { thing, ref } of things) {
					if (String(thing) !== provider) continue;
					// A model provider's `info`, whichever kind it is of.
					const info = (ref as { info?: { value?: unknown } }).info?.value;
					if (!isJson(info) || typeof info.providerType !== "string") continue;
					const names = [provider, info.providerName].filter((name) => typeof name === "string");
					return { provider: info.providerType, aliases: names };
				}
			}
			return { provider };
		};

		const askedOf = (agent: Pick<Agent, "model">, api: HookApi): Asked | undefined => {
			const chosen = agent.model;
			const model = chosen === undefined ? undefined : api.models.getModel(chosen.provider, chosen.modelId);
			if (model === undefined) return undefined;
			const name = { ...providerOf(model.provider), model: model.id };
			return {
				key: `${model.provider}/${model.id}`,
				on: settings().on,
				model: model.name ?? model.id,
				wire: wireOf(model.api),
				support: supportOf(name, settings().rules),
			};
		};

		const largest = () => settings().maxMegabytes * MEGABYTE;

		/** A `read` of `path` as this plugin answers it; `undefined` leaves the tool's own result. */
		const readNatively = async (path: string, api: HookApi, context: Context) => {
			const asked = askedOf(await api.agent(context), api);
			const type = namedType(path);
			if (asked === undefined || type === undefined || unsupported(asked, type) !== undefined) return undefined;
			const location = await harness.value?.location(conversationKey(api.conversationId), context);
			if (location === undefined) return undefined;
			const env = await harness.value?.env(location, context);
			if (env === undefined) return undefined;
			const whole = await env.absolutePath(path, context);
			const real = whole.ok ? await env.canonicalPath(whole.value, context) : whole;
			if (!real.ok) return undefined;
			const file = await readFile(env, real.value, largest(), context);
			if (file === undefined) return undefined;
			const place = { machine: location.machine, path: real.value };
			store.keep(place, file);
			const { data: _data, ...known } = file;
			const details: ReadDetails = { ...known, ...place, name: nameOf(path) };
			return {
				text: `${nameOf(path)} (${file.mime}, ${sizeText(file.size)}). It comes as a file, not as text.`,
				details,
			};
		};

		own.contribute(HarnessPlugins, [
			defineExtension({
				name: nativeFiles.id("passing"),
				hooks: [
					hook(ToolTask, {
						async afterTool(call, result, api, context) {
							const { path } = call.arguments;
							// A script's own `read` answers the script: its result never reaches the model as such.
							if (call.name !== READ_TOOL || call.parent !== undefined || result.isError === true)
								return undefined;
							if (typeof path !== "string") return undefined;
							try {
								const read = await readNatively(path, api, context);
								if (read === undefined) return undefined;
								const before = isJson(result.details) ? result.details : {};
								return {
									...result,
									output: [{ type: "text", text: read.text }],
									details: { ...before, [DETAILS]: read.details },
								} as typeof result;
							} catch (error) {
								if (!(error instanceof FileProblem)) throw error;
								return {
									...result,
									output: [{ type: "text", text: `${nameOf(path)} wasn't passed: ${error.message}.` }],
								};
							}
						},
					}),
					hook(GenerationTask, {
						async beforeRequest({ messages }, api, context) {
							sending.delete(api.conversationId);
							const asked = askedOf(await api.agent(context), api);
							if (asked === undefined) return undefined;
							const passed = await pass(messages, await history.mentions(api, context), {
								...asked,
								isRefused: (hash) => verdicts.isRefused(asked.key, hash),
								load: (place, hash) => store.load(place, hash, largest(), context),
							});
							if (passed === undefined) return undefined;
							const { files, hashes } = passed;
							const secondTry = asked.wire?.secondTry;
							if (files.size > 0)
								sending.set(api.conversationId, { model: asked.key, files, hashes, secondTry, placed: [] });
							return { messages: passed.messages };
						},
						beforeProviderRequest({ model, payload }, api) {
							const now = sending.get(api.conversationId);
							const wire = wireOf(model.api);
							if (now === undefined || wire === undefined || !isJson(payload)) return undefined;
							if (now.model !== `${model.provider}/${model.id}`) return undefined;
							const placed = new Set<NativeFile>();
							const next = wire.place(payload, { files: now.files, placed });
							now.placed = [...placed].map(({ id }) => now.hashes.get(id)!);
							return placed.size === 0 ? undefined : { payload: next };
						},
						// Runs before the harness decides whether to try again, on the message it decides by: what is written here of
						// a refusal makes it try again at once, so that a refused file costs a moment and no answer.
						afterResponse(message, api) {
							const now = sending.get(api.conversationId);
							sending.delete(api.conversationId);
							if (now === undefined || now.placed.length === 0 || message.stopReason === "aborted") return;
							if (message.stopReason !== "error") return verdicts.taken(now.model, now.placed);
							const why = message.errorMessage ?? "";
							if (!blamesFiles(why)) return;
							message.errorMessage = verdicts.refused(now.model, now.placed, why, now.secondTry);
						},
					}),
				],
			}),
		]);
	});
});
