// The adapter for each of pi-ai's request formats, by the name a model's `api` has. A format without one passes nothing.

import { anthropic, claudeCode } from "./anthropic.ts";
import { gemini, geminiInteractions } from "./gemini.ts";
import { openaiChat } from "./openai-chat.ts";
import { codexResponses, openaiResponses } from "./openai-responses.ts";
import type { Wire } from "./wire.ts";

const WIRES: Readonly<Record<string, Wire>> = {
	"anthropic-messages": anthropic,
	doppelclaude: claudeCode,
	"openai-responses": openaiResponses,
	"azure-openai-responses": openaiResponses,
	"openai-codex-responses": codexResponses,
	"openai-completions": openaiChat,
	"google-generative-ai": gemini,
	"google-vertex": gemini,
	"google-interactions": geminiInteractions,
};

export const wireOf = (api: string): Wire | undefined => (Object.hasOwn(WIRES, api) ? WIRES[api] : undefined);
export type { Files, Json, Placing, Wire } from "./wire.ts";
export { isJson } from "./wire.ts";
