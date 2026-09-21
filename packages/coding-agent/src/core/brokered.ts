/**
 * Brokered mode.
 *
 * Some launchers start pi with credentials they manage themselves (a local
 * broker that owns the subscription tokens). In that setup pi must never ask
 * the user to log in, and must never offer providers the launcher did not
 * configure. Brokered mode is OFF by default; stock behaviour is unchanged
 * unless the launcher sets `PI_BROKERED=1`.
 *
 * Environment:
 * - `PI_BROKERED=1`                  enable brokered mode
 * - `PI_BROKER_NAME=<name>`          launcher name used in guidance texts (default "the broker")
 * - `PI_BROKERED_ALLOW_ANTHROPIC=1`  lift the hard block on the built-in `anthropic` provider
 *
 * All helpers read the environment at call time so tests can toggle it.
 */

type Env = Record<string, string | undefined>;

const TRUTHY = new Set(["1", "true", "yes"]);

function isTruthy(value: string | undefined): boolean {
	return value !== undefined && TRUTHY.has(value.trim().toLowerCase());
}

export function isBrokeredMode(env: Env = process.env): boolean {
	return isTruthy(env.PI_BROKERED);
}

export function getBrokerName(env: Env = process.env): string {
	return env.PI_BROKER_NAME?.trim() || "the broker";
}

/** Built-in slash commands that do not exist in brokered mode. */
export const BROKERED_HIDDEN_COMMANDS: ReadonlySet<string> = new Set(["login", "logout"]);

/** One-line reply when a user types a hidden auth command anyway. */
export const BROKERED_LOGIN_MESSAGE = "Credentials are supplied by the broker; no login is needed.";

/** True when `text` is `/login`, `/logout` or one of them followed by arguments. */
export function isBrokeredHiddenCommandText(text: string): boolean {
	const match = /^\/([^\s]+)/.exec(text.trim());
	return match !== null && BROKERED_HIDDEN_COMMANDS.has(match[1]);
}

/**
 * Providers that must never be reachable in brokered mode.
 *
 * An Anthropic subscription token used from a third-party harness is billed per
 * token, so a broker that manages subscriptions cannot safely route it through
 * pi. This is a safety net below the UI: it also covers `--model`, settings,
 * RPC and extensions that pick the model programmatically.
 */
export function isBrokeredProviderBlocked(providerId: string, env: Env = process.env): boolean {
	return isBrokeredMode(env) && providerId === "anthropic" && !isTruthy(env.PI_BROKERED_ALLOW_ANTHROPIC);
}

export function formatBrokeredProviderBlockedMessage(providerId: string, env: Env = process.env): string {
	return `Provider "${providerId}" is disabled in brokered mode (credentials are managed by ${getBrokerName(env)}). Set PI_BROKERED_ALLOW_ANTHROPIC=1 to override.`;
}
