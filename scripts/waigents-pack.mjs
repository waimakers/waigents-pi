#!/usr/bin/env node
// waigents fork: pack packages/coding-agent into a release tarball.
//
// Usage: node scripts/waigents-pack.mjs <build-number> [out-dir]
//
// Run `npm run build` first. The tarball keeps the upstream package name and
// version so it is a drop-in replacement; the fork build is recorded in a
// `waigents` field that is stamped into package.json for the duration of
// `npm pack` only (the committed package.json stays identical to upstream).
// Prints the sha512 integrity (npm/SRI format) and sha256 to pin in the consumer.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const packageDir = join(repoRoot, "packages", "coding-agent");
const build = Number(process.argv[2]);
if (!Number.isInteger(build) || build < 1) {
	console.error("Usage: node scripts/waigents-pack.mjs <build-number> [out-dir]");
	process.exit(1);
}
const outDir = resolve(process.argv[3] ?? join(repoRoot, ".artifacts", "waigents"));
if (!existsSync(join(packageDir, "dist", "bundle", "cli.js"))) {
	console.error("packages/coding-agent/dist/bundle/cli.js is missing; run `npm run build` first.");
	process.exit(1);
}

const git = (...args) => execFileSync("git", args, { cwd: repoRoot, encoding: "utf8" }).trim();
if (git("status", "--porcelain", "--", "packages") !== "") {
	console.error("packages/ has uncommitted changes; commit them so the recorded commit matches the tarball.");
	process.exit(1);
}

const manifestPath = join(packageDir, "package.json");
const original = readFileSync(manifestPath, "utf8");
const manifest = JSON.parse(original);
manifest.waigents = { fork: "waimakers/waigents-pi", base: manifest.version, build, commit: git("rev-parse", "HEAD") };

mkdirSync(outDir, { recursive: true });
let packed;
try {
	writeFileSync(manifestPath, `${JSON.stringify(manifest, null, "\t")}\n`);
	const result = execFileSync("npm", ["pack", "--ignore-scripts", "--json", "--pack-destination", outDir], {
		cwd: packageDir,
		encoding: "utf8",
	});
	packed = JSON.parse(result)[0];
} finally {
	writeFileSync(manifestPath, original);
}

const target = join(outDir, `waigents-pi-coding-agent-${manifest.version}-${build}.tgz`);
renameSync(join(outDir, packed.filename), target);
const bytes = readFileSync(target);
console.log(target);
console.log(`integrity: sha512-${createHash("sha512").update(bytes).digest("base64")}`);
console.log(`sha256:    ${createHash("sha256").update(bytes).digest("hex")}`);
console.log(`commit:    ${manifest.waigents.commit}`);
