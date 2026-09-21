import { InMemoryCredentialStore } from "@earendil-works/pi-ai";
import { setKeybindings, type TUI } from "@earendil-works/pi-tui";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
	formatNoApiKeyFoundMessage,
	formatNoModelSelectedMessage,
	formatNoModelsAvailableMessage,
	formatReauthenticateHint,
} from "../src/core/auth-guidance.ts";
import {
	BROKERED_LOGIN_MESSAGE,
	getBrokerName,
	isBrokeredHiddenCommandText,
	isBrokeredMode,
	isBrokeredProviderBlocked,
} from "../src/core/brokered.ts";
import { KeybindingsManager } from "../src/core/keybindings.ts";
import { ModelRuntime } from "../src/core/model-runtime.ts";
import { BUILTIN_SLASH_COMMANDS, getBuiltinSlashCommands } from "../src/core/slash-commands.ts";
import { ModelSelectorComponent } from "../src/modes/interactive/components/model-selector.ts";
import { InteractiveMode } from "../src/modes/interactive/interactive-mode.ts";
import { initTheme } from "../src/modes/interactive/theme/theme.ts";
import { stripAnsi } from "../src/utils/ansi.ts";
import { createHarness, type Harness } from "./suite/harness.ts";

const BROKERED_ENV_KEYS = ["PI_BROKERED", "PI_BROKER_NAME", "PI_BROKERED_ALLOW_ANTHROPIC"] as const;

function createFakeTui(): TUI {
	return { requestRender: () => {} } as unknown as TUI;
}

describe("brokered mode", () => {
	let harness: Harness | undefined;
	const saved = new Map<string, string | undefined>();

	beforeAll(() => {
		initTheme("dark");
	});

	beforeEach(() => {
		setKeybindings(new KeybindingsManager());
		for (const key of BROKERED_ENV_KEYS) {
			saved.set(key, process.env[key]);
			delete process.env[key];
		}
	});

	afterEach(() => {
		harness?.cleanup();
		harness = undefined;
		for (const key of BROKERED_ENV_KEYS) {
			const value = saved.get(key);
			if (value === undefined) delete process.env[key];
			else process.env[key] = value;
		}
	});

	it("is off by default and leaves stock behaviour alone", () => {
		expect(isBrokeredMode()).toBe(false);
		expect(getBuiltinSlashCommands()).toBe(BUILTIN_SLASH_COMMANDS);
		expect(getBuiltinSlashCommands().map((command) => command.name)).toEqual(
			expect.arrayContaining(["login", "logout"]),
		);
		expect(formatNoModelsAvailableMessage()).toContain("/login");
		expect(formatReauthenticateHint("openai-codex")).toBe("Run '/login openai-codex' to re-authenticate.");
		expect(isBrokeredProviderBlocked("anthropic")).toBe(false);
	});

	it("drops /login and /logout from the built-in commands", () => {
		process.env.PI_BROKERED = "1";
		const names = getBuiltinSlashCommands().map((command) => command.name);
		expect(names).not.toContain("login");
		expect(names).not.toContain("logout");
		expect(names).toContain("model");
		expect(names.length).toBe(BUILTIN_SLASH_COMMANDS.length - 2);
		expect(isBrokeredHiddenCommandText("/login")).toBe(true);
		expect(isBrokeredHiddenCommandText("/login anthropic")).toBe(true);
		expect(isBrokeredHiddenCommandText("/logout")).toBe(true);
		expect(isBrokeredHiddenCommandText("/loginx")).toBe(false);
		expect(isBrokeredHiddenCommandText("/model")).toBe(false);
		expect(BROKERED_LOGIN_MESSAGE).toBe("Credentials are supplied by the broker; no login is needed.");
	});

	it("answers /login and /logout with one line instead of dispatching or prompting the agent", async () => {
		process.env.PI_BROKERED = "1";
		const context = {
			defaultEditor: {} as { onSubmit?: (text: string) => Promise<void> },
			editor: { setText: vi.fn(), addToHistory: vi.fn() },
			session: { isCompacting: false, isStreaming: false, isBashRunning: false, prompt: vi.fn(async () => {}) },
			showStatus: vi.fn(),
			handleLoginCommand: vi.fn(),
			showOAuthSelector: vi.fn(),
			flushPendingBashComponents: vi.fn(),
			pendingUserInputs: [] as string[],
		};
		(
			InteractiveMode.prototype as unknown as { setupEditorSubmitHandler(this: typeof context): void }
		).setupEditorSubmitHandler.call(context);

		for (const text of ["/login", "/login anthropic", "/logout"]) {
			await context.defaultEditor.onSubmit?.(text);
		}

		expect(context.showStatus.mock.calls).toEqual([
			[BROKERED_LOGIN_MESSAGE],
			[BROKERED_LOGIN_MESSAGE],
			[BROKERED_LOGIN_MESSAGE],
		]);
		expect(context.handleLoginCommand).not.toHaveBeenCalled();
		expect(context.showOAuthSelector).not.toHaveBeenCalled();
		expect(context.session.prompt).not.toHaveBeenCalled();
		expect(context.pendingUserInputs).toEqual([]);
	});

	it("names the launcher instead of /login in auth guidance", () => {
		process.env.PI_BROKERED = "1";
		expect(getBrokerName()).toBe("the broker");
		process.env.PI_BROKER_NAME = "WaiHarnas";
		for (const message of [
			formatNoModelsAvailableMessage(),
			formatNoModelSelectedMessage(),
			formatNoApiKeyFoundMessage("openai-codex"),
			formatReauthenticateHint("openai-codex"),
		]) {
			expect(message).not.toContain("/login");
			expect(message).toContain("WaiHarnas");
		}
	});

	it("shows only scoped models in the model selector, without scope toggle or /login hint", async () => {
		harness = await createHarness({
			models: [
				{ id: "scoped-model", name: "Scoped Model", reasoning: true },
				{ id: "other-model", name: "Other Model", reasoning: true },
			],
		});
		const scoped = harness.getModel("scoped-model")!;
		const render = (selector: ModelSelectorComponent) => stripAnsi(selector.render(120).join("\n"));
		const create = (scopedModels: { model: typeof scoped }[]) =>
			new ModelSelectorComponent(
				createFakeTui(),
				scoped,
				harness!.session.modelRuntime,
				scopedModels,
				() => {},
				() => {},
			);

		// Stock: Tab reveals every model.
		const stock = create([{ model: scoped }]);
		expect(render(stock)).toContain("Scope:");
		stock.handleInput("\t");
		expect(render(stock)).toContain("other-model");
		stock.dispose();

		process.env.PI_BROKERED = "1";
		const brokered = create([{ model: scoped }]);
		expect(render(brokered)).not.toContain("Scope:");
		brokered.handleInput("\t");
		expect(render(brokered)).toContain("scoped-model");
		expect(render(brokered)).not.toContain("other-model");
		brokered.dispose();

		const unscoped = create([]);
		expect(render(unscoped)).not.toContain("/login");
		unscoped.dispose();
	});

	it("never offers or serves the built-in anthropic provider", async () => {
		const credentials = new InMemoryCredentialStore();
		await credentials.modify("anthropic", async () => ({ type: "api_key", key: "stored-key" }));
		const runtime = await ModelRuntime.create({ credentials, modelsPath: null });
		const anthropicModel = (await runtime.getAvailable()).find((model) => model.provider === "anthropic");
		expect(anthropicModel).toBeDefined();

		process.env.PI_BROKERED = "1";
		process.env.PI_BROKER_NAME = "WaiHarnas";
		expect((await runtime.getAvailable()).some((model) => model.provider === "anthropic")).toBe(false);
		expect(runtime.getAvailableSnapshot().some((model) => model.provider === "anthropic")).toBe(false);
		expect(await runtime.getAvailable("anthropic")).toEqual([]);
		await expect(runtime.getAuth(anthropicModel!)).rejects.toThrow(/disabled in brokered mode.*WaiHarnas/);
		// The request is refused before any network access.
		const refused = await runtime.completeSimple(anthropicModel!, {
			messages: [{ role: "user", content: "hi", timestamp: 0 }],
		});
		expect(refused.stopReason).toBe("error");
		expect(refused.errorMessage).toMatch(/disabled in brokered mode/);

		process.env.PI_BROKERED_ALLOW_ANTHROPIC = "1";
		expect((await runtime.getAvailable()).some((model) => model.provider === "anthropic")).toBe(true);
		expect((await runtime.getAuth(anthropicModel!))?.auth.apiKey).toBe("stored-key");
	});
});
