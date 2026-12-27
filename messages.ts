// The plugin's texts people see. The model reads its own, in `label.ts` and `worker.ts`, always in English.

import { nativeFiles } from "./plugin.ts";

export const messages = nativeFiles.messages({
	en: {
		kindTitle: "Native files",
		tickRead: "See which files go to the model natively",
		tickUse: "Get files natively",
		tickEdit: "Change which files go natively",
		tooManyRules: "That is too many rules. Remove one first.",
		on: "Pass files natively",
		onLine: "PDFs, Office files, audio and video go to the model as they are, whenever it understands them.",
		largest: "Largest file",
		largestLine: "A larger file stays behind, and the agent is told.",
		megabytes: (count: number) => `${count} MB`,
		models: "Your models",
		modelsLine: (date: string) =>
			`What each model takes, from a table of models.dev (${date}). Press a kind to change it for that model.`,
		filter: "Filter models",
		noModels: "No model matches.",
		rules: "Your rules",
		rulesLine:
			"A rule names a model, or several with *, as in openrouter/*. The last one that matches wins. Press a kind for on, off, or as in the table.",
		noRules: "None yet.",
		newRule: "Model or pattern",
		add: "Add",
		remove: (model: string) => `Remove the rule for ${model}`,
		pdf: "PDF",
		office: "Office",
		audio: "Audio",
		video: "Video",
		kindOn: (kind: string, model: string) => `${kind} goes natively to ${model}`,
		byRule: "Set by you",
		alwaysOn: "Always passed",
		alwaysOff: "Never passed",
		asInTable: "As in the table",
	},
});
