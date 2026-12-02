import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

for (const unavailable of ["@codesook/omp-caveman", "@codesook/omp-ponytail", "@codesook/omp-prompt-border-style", "@codesook/omp-headroom", "@codesook/omp-rtk"]) {
	test(`Settings and mode selection work with ${unavailable} unavailable`, () => {
		const directory = mkdtempSync(path.join(os.tmpdir(), "optional-settings-"));
		try {
			const configPath = path.join(directory, "config.json");
			const script = `
				Bun.plugin({
					name: "optional-runtime-guard",
					setup(build) {
						build.onResolve({ filter: /^@codesook/ }, args => {
							if (args.path === process.env.OPTIONAL_UNAVAILABLE || args.path.startsWith(process.env.OPTIONAL_UNAVAILABLE + "/")) {
								throw new Error("Optional package unavailable: " + args.path);
							}
							return undefined;
						});
					}
				});
				const { loadSettingsDraft, openSettings } = await import("./index.ts");
				const directory = process.env.OPTIONAL_SETTINGS_DIR;
				const config = process.env.OPTIONAL_SETTINGS_CONFIG_PATH;
				await Bun.write(config, JSON.stringify({ version: 1, display: {}, behavior: { ponytail: { defaultMode: "full" }, caveman: { defaultMode: "caveman" } } }));
				const draft = loadSettingsDraft(directory, config).draft;
				if (draft.behavior.ponytail.defaultMode !== "full" || draft.behavior.caveman.defaultMode !== "caveman") throw new Error("Settings defaults did not load");
				const pi = { exec: async () => ({ code: 0, stdout: JSON.stringify({ npm: [] }), stderr: "" }), events: { emit() {} } };
				const ctx = {
					mode: "tui", cwd: directory, hasUI: true,
					ui: { custom: async builder => {
						let repaint = Promise.withResolvers<void>();
						const component = builder({ requestRender() { repaint.resolve(); }, size: () => ({ columns: 140, rows: 40 }) }, { fg: (_c, value) => value, bold: value => value }, {}, () => {});
						const moveTo = (label, selected) => {
							for (let index = 0; index < 150; index++) {
								const page = component.render(140).join("\\n");
								if (page.includes(selected ? "> " + label : label)) return;
								component.handleInput("\\x1b[57353u");
							}
							throw new Error("Setting not reachable: " + label);
						};
						for (const section of ["Ponytail", "Caveman"]) {
							moveTo(section, true);
							component.handleInput("\\x1b[13u");
							moveTo("Default mode:", true);
							component.handleInput("\\x1b[57351u");
							component.handleInput("\\x1b[27u");
						}
						moveTo("Headroom", true);
						component.handleInput("\\x1b[13u");
						moveTo("Base URL:", true);
						component.handleInput("\\x1b[13u");
						component.handleInput("\\x1b[57350u");
						component.handleInput("\\x1b[127u");
						component.handleInput("\\x1b[13u");
						component.handleInput("\\x1b[27u");
						if (process.env.OPTIONAL_UNAVAILABLE === "@codesook/omp-prompt-border-style") {
							moveTo("Edit glyph frames", true);
							repaint = Promise.withResolvers<void>();
							component.handleInput("\\x1b[13u");
							await repaint.promise;
							if (!component.render(140).join("\\n").includes("Glyph Studio unavailable:")) throw new Error("Missing Prompt Border should be reported when Glyph Studio is explicitly opened");
							component.handleInput("\\x1b[27u");
						}
					} },
				};
				await openSettings(pi, ctx, config);
			`;
			const result = spawnSync(process.execPath, ["-e", script], {
				cwd: path.dirname(fileURLToPath(import.meta.url)),
				env: {
					...process.env,
					HOME: directory,
					OPTIONAL_UNAVAILABLE: unavailable,
					OPTIONAL_SETTINGS_CONFIG_PATH: configPath,
					OPTIONAL_SETTINGS_DIR: directory,
				},
				encoding: "utf8",
			});
			expect(result.status, result.stderr).toBe(0);
			expect(readFileSync(configPath, "utf8")).toContain('"version":1');
			expect(readdirSync(directory).filter(entry => entry !== ".bun").sort()).toEqual(["config.json"]);
		} finally {
			rmSync(directory, { recursive: true, force: true });
		}
	});
}

test("valid legacy sections migrate and invalid root configuration remains untouched", () => {
	const directory = mkdtempSync(path.join(os.tmpdir(), "settings-migration-"));
	try {
		const script = `
			import assert from "node:assert/strict";
			import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
			import path from "node:path";
			const home = process.env.SETTINGS_MIGRATION_HOME;
			const config = path.join(home, ".config/codesook-omp/config.json");
			const caveman = path.join(home, ".config/codesook-omp/caveman/config.json");
			const prompt = path.join(home, ".config/codesook-omp/prompt-border/config.json");
			for (const file of [config, caveman, prompt]) mkdirSync(path.dirname(file), { recursive: true });
			writeFileSync(config, JSON.stringify({ version: 1, rootCustom: "retain", display: { custom: { keep: true } }, behavior: { custom: { keep: true } } }));
			writeFileSync(caveman, JSON.stringify({ defaultMode: "ultracave", nativeVisible: true, display: { visible: false, template: "legacy", glyphDirectory: "~/legacy-glyphs" } }));
			writeFileSync(prompt, JSON.stringify({ promptBorder: { style: "round", layout: "bottom" }, contextRail: { enabled: false } }));
			const { loadSettingsDraft, persistDraftToRoot } = await import("./index.ts");
			const loaded = loadSettingsDraft(home, config);
			persistDraftToRoot(loaded.draft, config, loaded.legacySources);
			const saved = JSON.parse(readFileSync(config, "utf8"));
			assert.equal(saved.rootCustom, "retain");
			assert.deepEqual(saved.display.custom, { keep: true });
			assert.deepEqual(saved.behavior.custom, { keep: true });
			assert.equal(saved.behavior.caveman.defaultMode, "ultracave");
			assert.equal(saved.display.caveman.visible, false);
			assert.equal(saved.display.promptBorder.style, "round");
			assert.equal(saved.display.contextRail.enabled, false);
			const invalid = path.join(home, "invalid.json");
			const original = "{broken root";
			writeFileSync(invalid, original);
			assert.throws(() => persistDraftToRoot(loaded.draft, invalid), /Invalid Codesook OMP config/);
			assert.equal(readFileSync(invalid, "utf8"), original);
		`;
		const result = spawnSync(process.execPath, ["-e", script], {
			cwd: path.dirname(fileURLToPath(import.meta.url)),
			env: { ...process.env, HOME: directory, SETTINGS_MIGRATION_HOME: directory },
			encoding: "utf8",
		});
		expect(result.status, result.stderr).toBe(0);
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
});
