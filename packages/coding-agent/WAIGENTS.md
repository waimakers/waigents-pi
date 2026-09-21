# waigents fork of pi-coding-agent

This is `waimakers/waigents-pi`, a fork of `earendil-works/pi` (MIT). Branch `waigents` is based on
upstream tag `v0.86.1` and carries one small feature: **brokered mode**. Only `packages/coding-agent`
is modified; `@earendil-works/pi-ai`, `pi-tui`, `pi-agent-core` and `chord` are unmodified and keep
resolving from npm at the versions pinned by `npm-shrinkwrap.json`.

The fork is consumed by the WaiHarnas `waigents` harness, which brokers subscription credentials
itself. Inside pi the user must therefore never be asked to log in, and the built-in `anthropic`
provider must never be used (a subscription token in a third-party harness is billed per token).
Stock pi cannot do this from an extension: `/login` and `/logout` are built-in commands dispatched
before extensions run.

## Brokered mode

OFF by default. Without `PI_BROKERED` the behaviour and the upstream test suite are unchanged.

| Env | Meaning |
| --- | --- |
| `PI_BROKERED=1` | enable brokered mode (`1`, `true`, `yes`) |
| `PI_BROKER_NAME=<name>` | launcher name used in guidance texts, default `the broker` |
| `PI_BROKERED_ALLOW_ANTHROPIC=1` | lift the hard block on the built-in `anthropic` provider |

When on:

1. `/login` and `/logout` are not registered, not autocompleted, and not dispatched. Typing them
   prints `Credentials are supplied by the broker; no login is needed.` and nothing reaches the agent.
   Since `/login` is the only entry to the provider selector ("Select provider to configure:"),
   unconfigured built-in providers are no longer offered anywhere.
2. The model selector shows only the scoped models (or, without a scope, only models that have a
   credential), has no `Scope: all | scoped` Tab toggle, and never prints the `/login` hint.
3. Auth guidance ("No models available", "No API key found", "Authentication failed … re-authenticate",
   the llama.cpp hint) names the launcher instead of `/login`.
4. `ModelRuntime.getAvailable()` / `getAvailableSnapshot()` drop blocked providers, so `anthropic`
   never appears in `/model`, `/scoped-models`, settings, `--list-models` or model cycling, even when
   `ANTHROPIC_API_KEY` happens to be in the environment.
5. Safety net: `ModelRuntime.getAuth(model)` and `ModelRuntime.prepareRequest()` (the single choke
   point for `stream`, `streamSimple` and deferred requests) refuse provider `anthropic` with
   `Provider "anthropic" is disabled in brokered mode …` before any credential is resolved or any
   network access happens. This also covers `--model`, settings, RPC and extensions.

### Files

- `src/core/brokered.ts` (new): env helpers, hidden commands, provider block.
- `src/core/slash-commands.ts`: `getBuiltinSlashCommands()`; `BUILTIN_SLASH_COMMANDS` is untouched.
- `src/core/auth-guidance.ts`: brokered texts, new `formatReauthenticateHint()`.
- `src/core/agent-session.ts`: uses `formatReauthenticateHint()` (two call sites).
- `src/core/model-runtime.ts`: availability filter and request/credential guard.
- `src/modes/interactive/interactive-mode.ts`: autocomplete/conflict list via
  `getBuiltinSlashCommands()`; `/login` `/logout` dispatch guard.
- `src/modes/interactive/components/model-selector.ts`: no hint, no scope toggle.
- `src/extensions/llama/index.ts`: hint text.
- `test/brokered-mode.test.ts` (new).
- `../../scripts/waigents-pack.mjs` (new): release tarball.

Not covered: the experimental `micro`/`mini` TUIs (`src/experimental`, excluded from the published
package) still know `/login`.

## Build and test

```bash
npm ci --ignore-scripts
npm run build          # whole monorepo, in dependency order
npm run check          # biome + tsgo + repo checks
./test.sh              # all non-e2e tests
# one file, from packages/coding-agent:
node ../../node_modules/vitest/dist/cli.js --run test/brokered-mode.test.ts
```

## Rebase on a new upstream release

```bash
git fetch upstream --tags
git checkout waigents
git rebase --onto v<new> v<old> waigents     # e.g. --onto v0.87.0 v0.86.1
npm ci --ignore-scripts && npm run build && npm run check && ./test.sh
git push --force-with-lease origin waigents
```

Expected conflict spots are the `/login` dispatch block in `interactive-mode.ts` and the hint block
in the `model-selector.ts` constructor. Never open a pull request against upstream from this branch
without the owner's approval, and never publish this package to npm.

## Release tarball

```bash
npm run build
node scripts/waigents-pack.mjs <build>        # -> .artifacts/waigents/waigents-pi-coding-agent-<version>-<build>.tgz
gh release create waigents-<version>-<build> --repo waimakers/waigents-pi --target waigents \
  --title "waigents pi <version> build <build>" --notes "…" \
  .artifacts/waigents/waigents-pi-coding-agent-<version>-<build>.tgz
```

The tarball keeps the upstream name and version (`@earendil-works/pi-coding-agent@<version>`), so it
is a drop-in replacement. The script stamps a `waigents: { fork, base, build, commit }` field into the
packed `package.json` only (the committed manifest stays identical to upstream) and prints the sha512
integrity and sha256. Pin both in the consumer (`src/waigents/runtime.mjs` in `local-broker-app`),
which downloads the asset, verifies the hash, and installs it with npm.
