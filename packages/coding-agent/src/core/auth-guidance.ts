import { join } from "node:path";
import { getDocsPath } from "../config.ts";
import { getBrokerName, isBrokeredMode } from "./brokered.ts";

const UNKNOWN_PROVIDER = "unknown";

export function getProviderLoginHelp(): string {
	// Brokered mode: the launcher owns credentials, so never point at /login.
	if (isBrokeredMode()) {
		return `Credentials are supplied by ${getBrokerName()}; no login is needed. Restart pi from ${getBrokerName()} to refresh them.`;
	}
	return [
		"Use /login to log into a provider via OAuth or API key. See:",
		`  ${join(getDocsPath(), "providers.md")}`,
		`  ${join(getDocsPath(), "models.md")}`,
	].join("\n");
}

export function formatNoModelsAvailableMessage(): string {
	return `No models available. ${getProviderLoginHelp()}`;
}

export function formatNoModelSelectedMessage(): string {
	if (isBrokeredMode()) return `No model selected.\n\n${getProviderLoginHelp()}`;
	return `No model selected.\n\n${getProviderLoginHelp()}\n\nThen use /model to select a model.`;
}

export function formatNoApiKeyFoundMessage(provider: string): string {
	const providerDisplay = provider === UNKNOWN_PROVIDER ? "the selected model" : provider;
	return `No API key found for ${providerDisplay}.\n\n${getProviderLoginHelp()}`;
}

/** Hint appended to authentication failures for `provider`. */
export function formatReauthenticateHint(provider: string): string {
	if (isBrokeredMode())
		return `Credentials are supplied by ${getBrokerName()}; restart pi from ${getBrokerName()} to refresh them.`;
	return `Run '/login ${provider}' to re-authenticate.`;
}
