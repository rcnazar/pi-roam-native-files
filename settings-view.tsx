// The settings page: the switch, the largest file, every model offered here with the kinds it takes, and the person's
// rules. The table shows what a request would do: it asks the same function the sessions ask (`supportOf`).

import { Button, Chip, IconButton, Input } from "@earendil-works/elanor-react";
import { BUILT_IN_PROVIDERS, type ProviderRows } from "@earendil-works/pi-roam/v1/providers";
import {
	CloseIcon,
	ErrorLine,
	PickRow,
	RowHeading,
	RowList,
	RowNote,
	SearchField,
	SwitchRow,
	type ThingSettingsProps,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { type SessionModelsHold, useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { useState } from "react";
import type { SettingsKind } from "./contract.ts";
import { FILE_KINDS, type FileKind } from "./kinds.ts";
import { messages } from "./messages.ts";
import styles from "./settings-view.module.css";
import { type Answer, CATALOG_DATE, type Rule, supportOf } from "./support.ts";

export const SETTINGS_READ = ["values"] as const;

const SIZES = [5, 10, 20, 30, 50] as const;

/** Provider types by the names people read. Doppelclaude's models are Claude Code's. */
const TYPES = new Map<string, string>([
	...BUILT_IN_PROVIDERS.map(({ name, providerType }): [string, string] => [name, providerType]),
	["Claude Code", "doppelclaude"],
]);

/**
 * What a rule for one of this provider's models starts with. Pi's own providers by their name, which reads well in the
 * list of rules; a server of one's own by its id, for all of those go by one name ("Compatible endpoint").
 */
const ruleName = ({ provider, providerName }: ProviderRows) => (TYPES.has(providerName) ? providerName : provider);

/** Sets a kind for a model or pattern; without `on`, gives it back to the table. */
type SetRule = (model: string, kind: FileKind, on: boolean | undefined) => void;

export function SettingsView({
	workspace,
	held,
	readOnly,
}: ThingSettingsProps<typeof SettingsKind, typeof SETTINGS_READ>) {
	const { t } = useMessages(messages);
	const { on, rules, maxMegabytes } = held.data.values;
	const edit = readOnly ? undefined : held.can.edit;
	const action = useAction(held);
	const models = useSessionModels(workspace, "new");
	/** A rule's pattern as people read it: a server's name for its id. */
	const readable = (pattern: string) => {
		const row =
			models.kind === "ready" ? models.rows.find(({ provider }) => pattern.startsWith(`${provider}/`)) : undefined;
		return row === undefined ? pattern : `${row.name}/${pattern.slice(row.provider.length + 1)}`;
	};
	const setRule: SetRule | undefined =
		edit === undefined
			? undefined
			: (model, kind, value) =>
					void action.overlap((ctx) =>
						edit.setRule({ model, kind, ...(value === undefined ? {} : { on: value }) }, ctx),
					);
	return (
		<div data-native-files-settings>
			<RowList>
				<SwitchRow
					checked={on}
					description={t("onLine")}
					label={t("on")}
					onChange={
						edit === undefined ? undefined : (next) => action.run((ctx) => edit.configure({ on: next }, ctx))
					}
				/>
				<PickRow
					description={t("largestLine")}
					label={t("largest")}
					onPick={
						edit === undefined
							? undefined
							: (size) => action.run((ctx) => edit.configure({ maxMegabytes: Number(size) }, ctx))
					}
					options={SIZES.map((size) => ({ value: String(size), label: t("megabytes", size) }))}
					placeholder={t("megabytes", maxMegabytes)}
					value={String(maxMegabytes)}
				/>
			</RowList>
			<ErrorLine text={action.error} />
			<Models hold={models} rules={rules} setRule={setRule} />
			<Rules
				remove={edit === undefined ? undefined : (model) => action.run((ctx) => edit.removeRule({ model }, ctx))}
				readable={readable}
				rules={rules}
				setRule={setRule}
			/>
		</div>
	);
}

/** Every model offered here, by provider, with what it takes. */
function Models({
	hold,
	rules,
	setRule,
}: {
	readonly hold: SessionModelsHold;
	readonly rules: readonly Rule[];
	readonly setRule: SetRule | undefined;
}) {
	const { t } = useMessages(messages);
	const [query, setQuery] = useState("");
	if (hold.kind === "loading") return null;
	if (hold.kind !== "ready") return <RowNote>{hold.kind === "failed" ? hold.error : hold.why}</RowNote>;
	const wanted = query.trim().toLowerCase();
	const shown = hold.rows
		.map((row) => ({
			...row,
			models: row.models.filter(({ name, model }) => `${row.name} ${name} ${model}`.toLowerCase().includes(wanted)),
		}))
		.filter(({ models }) => models.length > 0);
	return (
		<section>
			<RowHeading>{t("models")}</RowHeading>
			<RowNote>{t("modelsLine", CATALOG_DATE)}</RowNote>
			<SearchField autoFocus={false} onChange={setQuery} placeholder={t("filter")} value={query} />
			{shown.length === 0 ? <RowNote>{t("noModels")}</RowNote> : null}
			{shown.map((row) => (
				<ProviderModels key={row.provider} row={row} rules={rules} setRule={setRule} />
			))}
		</section>
	);
}

function ProviderModels({
	row,
	rules,
	setRule,
}: {
	readonly row: ProviderRows;
	readonly rules: readonly Rule[];
	readonly setRule: SetRule | undefined;
}) {
	const { provider, name: heading, providerName, models } = row;
	/** What `model` takes by `among`. */
	const supported = (model: string, among: readonly Rule[]) =>
		supportOf({ provider: TYPES.get(providerName) ?? providerName, aliases: [provider, providerName], model }, among);
	return (
		<div>
			<div className={styles.provider}>{heading}</div>
			<ul className={styles.models}>
				{models.map(({ model, name }) => {
					const pattern = `${ruleName(row)}/${model}`;
					const flip = (kind: FileKind, now: boolean | undefined) => {
						const on = now !== true;
						// Back to what holds without it, a rule for this one model has nothing left to say.
						const without = supported(
							model,
							rules.filter((rule) => rule.model !== pattern),
						);
						setRule?.(pattern, kind, without[kind].on === on ? undefined : on);
					};
					return (
						<li className={styles.model} data-native-files-model={pattern} key={model}>
							<span className={styles.name}>{name}</span>
							<Kinds
								answers={supported(model, rules)}
								of={name}
								set={setRule === undefined ? undefined : flip}
							/>
						</li>
					);
				})}
			</ul>
		</div>
	);
}

/** A kind as its button shows it: without `on`, a rule that says nothing of it. */
type Shown = { readonly on?: boolean | undefined; readonly by?: Answer["by"] };

/** The four kinds as buttons, pressed for what goes natively. */
function Kinds({
	answers,
	of,
	set,
}: {
	readonly answers: { readonly [kind in FileKind]: Shown };
	readonly of: string;
	readonly set: ((kind: FileKind, now: boolean | undefined) => void) | undefined;
}) {
	const { t } = useMessages(messages);
	const titleOf = ({ on, by }: Shown) => {
		if (by !== undefined) return by === "rule" ? t("byRule") : undefined;
		if (on === undefined) return t("asInTable");
		return on ? t("alwaysOn") : t("alwaysOff");
	};
	return (
		<span className={styles.kinds}>
			{FILE_KINDS.map((kind) => {
				const { on, by } = answers[kind];
				return (
					<Chip.Root
						className={styles.kind}
						data-by={by}
						data-kind={kind}
						data-state={on === undefined ? "unset" : on ? "on" : "off"}
						key={kind}
						render={
							<button
								aria-label={t("kindOn", t(kind), of)}
								aria-pressed={on === undefined ? "mixed" : on}
								disabled={set === undefined}
								onClick={() => set?.(kind, on)}
								title={titleOf(answers[kind])}
								type="button"
							/>
						}
						variant={on === true ? "soft" : "outline"}
					>
						<Chip.Label>{t(kind)}</Chip.Label>
					</Chip.Root>
				);
			})}
		</span>
	);
}

/** The state after `now` when a rule's kind is pressed: round and round, on, off, as in the table. */
const NEXT = new Map<boolean | undefined, boolean | undefined>([
	[undefined, true],
	[true, false],
	[false, undefined],
]);

/** The rules, last one winning, and the field for a new one. */
function Rules({
	readable,
	rules,
	setRule,
	remove,
}: {
	readonly readable: (pattern: string) => string;
	readonly rules: readonly Rule[];
	readonly setRule: SetRule | undefined;
	readonly remove: ((model: string) => void) | undefined;
}) {
	const { t } = useMessages(messages);
	const [draft, setDraft] = useState("");
	const pattern = draft.trim();
	return (
		<section>
			<RowHeading>{t("rules")}</RowHeading>
			<RowNote>{t("rulesLine")}</RowNote>
			{rules.length === 0 ? <RowNote>{t("noRules")}</RowNote> : null}
			<ul className={styles.models}>
				{rules.map((rule) => (
					<li className={styles.model} data-native-files-rule={rule.model} key={rule.model}>
						<span className={styles.pattern}>{readable(rule.model)}</span>
						<span className={styles.kinds}>
							<Kinds
								answers={{
									pdf: { on: rule.pdf },
									office: { on: rule.office },
									audio: { on: rule.audio },
									video: { on: rule.video },
								}}
								of={readable(rule.model)}
								set={
									setRule === undefined ? undefined : (kind, now) => setRule(rule.model, kind, NEXT.get(now))
								}
							/>
							{remove === undefined ? null : (
								<IconButton
									aria-label={t("remove", readable(rule.model))}
									density="compact"
									onClick={() => remove(rule.model)}
								>
									<CloseIcon />
								</IconButton>
							)}
						</span>
					</li>
				))}
			</ul>
			{setRule === undefined ? null : (
				<form
					className={styles.add}
					onSubmit={(event) => {
						event.preventDefault();
						if (pattern === "") return;
						// A new rule starts with PDF on: what most models take, and one press from anything else.
						setRule(pattern, "pdf", true);
						setDraft("");
					}}
				>
					<Input
						aria-label={t("newRule")}
						data-native-files-new-rule
						maxLength={200}
						onValueChange={setDraft}
						placeholder="openrouter/*"
						value={draft}
					/>
					<Button disabled={pattern === ""} type="submit">
						{t("add")}
					</Button>
				</form>
			)}
		</section>
	);
}
