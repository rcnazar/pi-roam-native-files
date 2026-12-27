// The files' bytes, read as the conversation's own tools would read them: the same machine, the same permissions. A
// request repeats every file the conversation still holds, so what was read stays in memory, up to a bound.

import { type Context, parentPath } from "@earendil-works/pi-roam/v1";
import type { ExecutionEnv } from "@earendil-works/pi-roam/v1/worker";
import { type FileType, fileType, HEAD_BYTES } from "./kinds.ts";
import { hashOf } from "./label.ts";

/** Where a file is. */
export type FilePlace = { readonly machine: string; readonly path: string };

export type LoadedFile = FileType & {
	readonly name: string;
	readonly size: number;
	readonly hash: string;
	readonly data: string;
};

/** Why a file can't go, for the model to read. */
export class FileProblem extends Error {}

export type EnvAt = (
	location: { readonly machine: string; readonly folder: string },
	context: Context,
) => Promise<ExecutionEnv | undefined>;

/** How much base64 is kept between requests. */
const KEPT = 96 * 1024 * 1024;

export const nameOf = (path: string): string => path.split(/[\\/]/).at(-1) ?? path;

/** File `path` of `env`, whole, when its bytes are a kind this plugin passes; `undefined` when they aren't. */
export async function readFile(
	env: ExecutionEnv,
	path: string,
	most: number,
	context: Context,
): Promise<LoadedFile | undefined> {
	const opened = await env.openBinaryReader(path, undefined, context);
	if (!opened.ok) throw new FileProblem("the file can't be read any more");
	const reader = opened.value;
	try {
		const info = await reader.info(context);
		const head = await reader.read(0, HEAD_BYTES, context);
		if (!info.ok || !head.ok) throw new FileProblem("the file can't be read any more");
		const name = nameOf(path);
		const type = fileType(name, head.value);
		if (type === undefined) return undefined;
		const { size } = info.value;
		if (size > most) throw new FileProblem(`it is over the limit of ${Math.floor(most / (1024 * 1024))} MB per file`);
		const whole = await reader.read(0, size, context);
		if (!whole.ok) throw new FileProblem("the file can't be read any more");
		const bytes = whole.value;
		return { ...type, name, size, hash: hashOf(bytes), data: Buffer.from(bytes).toString("base64") };
	} finally {
		await reader.close(context);
	}
}

/** Reads files and keeps them for the requests to come, the longest unused going first. */
export class FileStore {
	readonly #envAt: EnvAt;
	readonly #kept = new Map<string, LoadedFile>();

	constructor(envAt: EnvAt) {
		this.#envAt = envAt;
	}

	/** Keeps a file read just now, so that the request about it doesn't read it again. */
	keep(place: FilePlace, file: LoadedFile): void {
		const key = `${place.machine}\n${place.path}`;
		this.#kept.delete(key);
		this.#kept.set(key, file);
		let total = 0;
		for (const one of this.#kept.values()) total += one.data.length;
		for (const [oldest, one] of this.#kept) {
			if (total <= KEPT || oldest === key) break;
			this.#kept.delete(oldest);
			total -= one.data.length;
		}
	}

	/** The file at `place`; with `hash`, only if it is still the one that was read then. */
	async load(place: FilePlace, hash: string | undefined, most: number, context: Context) {
		const key = `${place.machine}\n${place.path}`;
		const kept = this.#kept.get(key);
		if (kept !== undefined && (hash === undefined || kept.hash === hash) && kept.size <= most) {
			this.keep(place, kept);
			return kept;
		}
		const folder = parentPath(place.path);
		const env = folder === undefined ? undefined : await this.#envAt({ machine: place.machine, folder }, context);
		if (env === undefined) throw new FileProblem("its machine can't be reached from here now");
		const file = await readFile(env, place.path, most, context);
		if (file === undefined) throw new FileProblem("it is no longer the same kind of file");
		if (hash !== undefined && file.hash !== hash)
			throw new FileProblem("it changed since it was read; read it again");
		this.keep(place, file);
		return file;
	}
}
