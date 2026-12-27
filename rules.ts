// A person's rules as they change: one pattern has one rule, and a rule that sets nothing is no rule.

import { FILE_KINDS, type FileKind } from "./kinds.ts";
import type { Rule } from "./support.ts";

type Mutable = { model: string } & { [kind in FileKind]?: boolean };

/**
 * `rules` with `kind` of `model`'s rule set to `on`, or back to the table without it. A new rule goes last, where it wins
 * over the ones before it; a rule for one model given by its whole name stays after the patterns.
 */
export function withRule(rules: readonly Rule[], model: string, kind: FileKind, on: boolean | undefined): Mutable[] {
	const pattern = model.trim();
	const at = rules.findIndex((rule) => rule.model === pattern);
	const { [kind]: _before, ...rest } = at === -1 ? { model: pattern } : rules[at]!;
	const rule: Mutable = on === undefined ? { ...rest, model: pattern } : { ...rest, model: pattern, [kind]: on };
	const empty = FILE_KINDS.every((one) => rule[one] === undefined);
	const next = rules.map((one) => ({ ...one }));
	if (at !== -1) next.splice(at, 1, ...(empty ? [] : [rule]));
	else if (!empty) {
		const firstExact = next.findIndex((one) => !one.model.includes("*"));
		if (pattern.includes("*") && firstExact !== -1) next.splice(firstExact, 0, rule);
		else next.push(rule);
	}
	return next;
}
