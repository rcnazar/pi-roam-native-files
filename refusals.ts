// What to do once a provider refuses a request over a file. The file would go with every request from then on and each
// would fail the same way, so it stays behind for the rest of the conversation, the model is told, and the request is
// made again without it.

/**
 * Failures that say nothing about the files: too many requests, no credit, an expired sign-in, a provider in trouble, or
 * a conversation too long, which Pi compacts by itself.
 */
const ELSEWHERE =
	/\b(401|402|403|408|429|5\d\d)\b|rate.?limit|overloaded|quota|usage limit|credit|billing|unauthori[sz]ed|authenticat|api key|timed? ?out|network|socket|ECONN|abort|too long|context (length|window)|tokens/i;
const ABOUT_FILES =
	/\b(400|413|415|422)\b|invalid_request|file|document|pdf|audio|video|media|mime|modalit|'input'|base64|too large|payload|unsupported|not support/i;

/** Whether a failure's words blame what was sent rather than the provider's state. */
export function blamesFiles(message: string): boolean {
	// "Rate limited (request included a file)" is no refusal of the file: what lies elsewhere is asked first.
	return !ELSEWHERE.test(message) && ABOUT_FILES.test(message);
}

/**
 * The words by which pi-ai knows a failure worth another try (`isRetryableAssistantError`), after the provider's own.
 * They are true of both cases: the next request goes over a new connection.
 */
const AGAIN = "Trying again on a new connection (connection closed)";

/** The files' fates, per model: one's refusal says nothing of another. */
export class Verdicts {
	readonly #taken = new Set<string>();
	readonly #refused = new Set<string>();
	readonly #doubted = new Set<string>();

	taken(model: string, hashes: readonly string[]): void {
		for (const hash of hashes) this.#taken.add(`${model}\n${hash}`);
		this.#doubted.delete(`${model}\n${hashes.join()}`);
	}

	/**
	 * The request with `hashes` was refused, for `why`: the ones never taken before are at fault, or all when each was.
	 * A refusal in `secondTry`'s words isn't believed the first time. Answers the failure's words for the harness.
	 */
	refused(model: string, hashes: readonly string[], why: string, secondTry?: RegExp): string {
		const request = `${model}\n${hashes.join()}`;
		if (secondTry?.test(why) === true && !this.#doubted.has(request)) {
			this.#doubted.add(request);
			return `${why} ${AGAIN}.`;
		}
		const fresh = hashes.filter((hash) => !this.#taken.has(`${model}\n${hash}`));
		for (const hash of fresh.length > 0 ? fresh : hashes) this.#refused.add(`${model}\n${hash}`);
		return `${why} ${AGAIN}, without the file.`;
	}

	isRefused(model: string, hash: string): boolean {
		return this.#refused.has(`${model}\n${hash}`);
	}
}
