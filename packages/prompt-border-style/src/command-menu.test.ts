import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";

function runCommandScenario(scenario: string): void {
	const root = realpathSync(mkdtempSync(path.join(tmpdir(), "omp-border-menu-")));
	const home = path.join(root, "home");
	const environment = {
		...Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(BEADS|DOLT|CODEGRAPH|GIT|PI_|OMP_|ANTHROPIC|OPENAI|GOOGLE|GEMINI|AZURE|AWS|BEDROCK|MISTRAL|GROQ|XAI|OPENROUTER|DEEPSEEK|COHERE|HF_|HUGGING|CODESOOK)|API_KEY|TOKEN|AUTH|CREDENTIAL/u.test(key))),
		HOME: home,
		PI_CODING_AGENT_DIR: path.join(root, "agent"),
		PI_SESSION_DIR: path.join(root, "sessions"),
		XDG_CONFIG_HOME: path.join(home, ".config"),
		XDG_CACHE_HOME: path.join(root, "cache"),
		XDG_DATA_HOME: path.join(root, "data"),
		XDG_STATE_HOME: path.join(root, "state"),
		TMPDIR: path.join(root, "tmp"),
		BUN_INSTALL_CACHE_DIR: path.join(root, "bun-cache"),
		GIT_CONFIG_GLOBAL: path.join(root, "git-global"),
		GIT_CONFIG_SYSTEM: path.join(root, "git-system"),
		GIT_CONFIG_NOSYSTEM: "1",
	};
	for (const directory of [home, environment.PI_CODING_AGENT_DIR, environment.PI_SESSION_DIR, environment.XDG_CONFIG_HOME, environment.XDG_CACHE_HOME, environment.XDG_DATA_HOME, environment.XDG_STATE_HOME, environment.TMPDIR, environment.BUN_INSTALL_CACHE_DIR]) mkdirSync(directory, { recursive: true });
	const source = `
		import assert from "node:assert/strict";
		import * as fs from "node:fs";
		import * as os from "node:os";
		import * as path from "node:path";
		const root = ${JSON.stringify(root)};
		assert.equal(os.homedir(), ${JSON.stringify(home)});
		assert.equal(process.cwd(), root);
		for (const value of [os.homedir(), process.env.PI_CODING_AGENT_DIR, process.env.PI_SESSION_DIR, process.env.XDG_CONFIG_HOME, process.env.XDG_CACHE_HOME, process.env.XDG_DATA_HOME, process.env.TMPDIR, process.env.BUN_INSTALL_CACHE_DIR, process.env.GIT_CONFIG_GLOBAL, process.env.GIT_CONFIG_SYSTEM, path.join(os.homedir(), ".pi", "agent"), path.join(os.homedir(), ".config", "omp")]) assert.ok(value.startsWith(root + path.sep), value);
		// Load only after verifying the disposable child's home and environment.
		const border = await import(${JSON.stringify(path.join(import.meta.dir, "main.ts"))});
		for (const value of [border.CONFIG_PATH, border.LEGACY_CONFIG_PATH, border.DEFAULT_LEFT_GLYPH_TEXT_PATH, border.DEFAULT_RIGHT_GLYPH_TEXT_PATH, border.DEFAULT_STATUS_SPINNER_GLYPH_TEXT_PATH, border.DEFAULT_ACTIVITY_SPINNER_GLYPH_TEXT_PATH, path.resolve(os.homedir(), border.DEFAULT_CONTEXT_RAIL_CONFIG.glyphDirectory.replace(/^~\\//u, ""))]) assert.ok(value.startsWith(root + path.sep), value);
		// Assert the host's real project, session, settings and auth storage paths before any operation.
		const dirs = await import(${JSON.stringify(import.meta.resolve("@oh-my-pi/pi-utils/dirs", import.meta.resolve("@oh-my-pi/pi-coding-agent/config/settings")))});
		for (const value of [dirs.getAgentDir(), dirs.getAgentDbPath(), dirs.getSessionsDir(), dirs.getConfigRootDir(), dirs.getProjectAgentDir(root), path.join(dirs.getAgentDir(), "auth.json"), path.join(dirs.getAgentDir(), "config.yml"), path.join(dirs.getProjectAgentDir(root), "config.yml")]) assert.ok(value.startsWith(root + path.sep), value);
		// The real editor needs the host singleton; keep it entirely in memory.
		const { Settings } = await import(${JSON.stringify(import.meta.resolve("@oh-my-pi/pi-coding-agent/config/settings"))});
		await Settings.init({ inMemory: true, cwd: root, agentDir: process.env.PI_CODING_AGENT_DIR });
		const commands = new Map(), hooks = new Map(), notifications = [], widgets = new Map(), shapes = new Map();
		let choices = [], selections = 0, selectedShape, workingMessage, customView, customDoneCount = 0;
		const theme = {
			fg: (_role, text) => text,
			symbol: () => undefined,
			symbols: { boxRound: border.borderStyles.round },
		};
		const context = { hasUI: true, getContextUsage: () => undefined, ui: {
			theme,
			composer: { setShape: id => { selectedShape = id; } },
			select: async (_title, options) => {
				selections++;
				const choice = choices.shift();
				if (choice === undefined) return undefined;
				const option = options.find(option => option.label === choice);
				assert.ok(option, 'Missing menu choice: ' + choice);
				assert.ok(option.description, 'Missing description: ' + choice);
				return option.label;
			},
			notify: (message, level) => notifications.push({ message, level }),
			setWidget: (key, factory) => { if (factory) widgets.set(key, factory); else widgets.delete(key); },
			setWorkingMessage: message => { workingMessage = message; },
			custom: async (factory) => {
				customView = factory({ requestRender() {} }, theme, {}, () => { customDoneCount++; });
			},
		} };
		const renderPromptRow = text => {
			const shape = shapes.get(selectedShape);
			assert.ok(shape, "Selected prompt shape is registered");
			const contentWidth = shape.sideBorders ? 16 : 20;
			const rendered = shape.row({
				width: 20,
				paddingX: shape.paddingX,
				theme,
				border: value => value,
				accent: value => value,
				surface: value => value,
				box: border.borderStyles.round,
				status: undefined,
				text,
				pad: " ".repeat(contentWidth - text.length),
				gutter: "",
				first: true,
				last: true,
				overflow: 0,
			});
			return Array.isArray(rendered) ? rendered[0] : rendered.rows[rendered.textRow];
		};
		const renderPromptEdge = (edge, status) => {
			const shape = shapes.get(selectedShape);
			assert.ok(shape, "Selected prompt shape is registered");
			return shape[edge]?.({
				width: 20, paddingX: shape.paddingX, theme,
				border: value => value, accent: value => value, surface: value => value,
				box: border.borderStyles.round, status,
			});
		};
		border.default({
			setLabel() {},
			on: (name, handler) => hooks.set(name, handler),
			events: { on() {} },
			registerCommand: (name, command) => commands.set(name, command),
			registerComposerShape: shape => shapes.set(shape.id, shape),
		});
		const command = commands.get("prompt-border");
		assert.ok(command);
		assert.equal(commands.has("context-rail"), false);
		${scenario}
		await hooks.get("session_shutdown")({}, context);
	`;
	try {
		const child = Bun.spawnSync([process.execPath, "--eval", source], { cwd: root, env: environment, stdout: "pipe", stderr: "pipe", timeout: 20_000 });
		expect(child.stderr.toString(), child.stdout.toString()).toBe("");
		expect(child.exitCode, child.stdout.toString()).toBe(0);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
}

test("canceling root and nested prompt border choices leaves config and composer shape untouched", () => {
	runCommandScenario(`
		fs.mkdirSync(path.dirname(border.LEGACY_CONFIG_PATH), { recursive: true });
		const legacyBytes = JSON.stringify({ promptBorder: { style: "round", layout: "sides" } });
		fs.writeFileSync(border.LEGACY_CONFIG_PATH, legacyBytes);
		const before = fs.readdirSync(path.dirname(border.LEGACY_CONFIG_PATH));
		for (const [args, route] of [["", []], ["", ["Choose border style"]], ["", ["Choose border style", "Choose uniform borders"]], ["", ["Choose border style", "Choose mixed and line borders"]], ["", ["Choose border layout"]], ["", ["Choose Context Rail action"]], ["", ["Choose glyph action"]], ["", ["Choose glyph action", "Choose debug action"]], ["style", []], ["style", ["Choose uniform borders"]], ["style", ["Choose mixed and line borders"]], ["layout", []], ["rail", []], ["glyphs", []], ["glyphs", ["Choose debug action"]], ["glyphs debug", []]]) {
			choices = [...route];
			const previousSelections = selections;
			await command.handler(args, context);
			assert.ok(selections > previousSelections, 'No menu for ' + args);
			assert.equal(selectedShape, undefined);
			assert.equal(widgets.size, 0);
			assert.equal(workingMessage, undefined);
			assert.equal(fs.existsSync(border.CONFIG_PATH), false);
			assert.equal(fs.readFileSync(border.LEGACY_CONFIG_PATH, "utf8"), legacyBytes);
			assert.deepEqual(fs.readdirSync(path.dirname(border.LEGACY_CONFIG_PATH)), before);
		}
	`);
});

test("composer shape selections retain counterpart and reset at session boundary", () => {
	runCommandScenario(`
		fs.mkdirSync(path.dirname(border.CONFIG_PATH), { recursive: true });
		const configBytes = JSON.stringify({ version: 1, display: { promptBorder: { style: "round", layout: "sides" }, contextRail: { enabled: false } }, behavior: {} });
		fs.writeFileSync(border.CONFIG_PATH, configBytes);
		await hooks.get("session_start")({}, context);
		assert.equal(selectedShape, "prompt-border-round-sides");
		assert.equal(renderPromptEdge("top", { content: "BUSY", width: 4 }), "BUSY");
		choices = ["Choose border style", "Choose uniform borders", "heavy-dashed"];
		await command.handler("", context);
		assert.equal(selectedShape, "prompt-border-heavy-dashed-sides");
		assert.match(renderPromptRow("draft"), /^╏.*draft.*╏$/u);
		assert.equal(renderPromptEdge("top"), undefined);
		assert.equal(renderPromptEdge("bottom"), undefined);
		choices = ["bottom"];
		await command.handler("layout", context);
		assert.equal(selectedShape, "prompt-border-heavy-dashed-bottom");
		assert.equal(renderPromptEdge("bottom"), "┗" + "╍".repeat(18) + "┛");
		assert.equal(renderPromptEdge("top", { content: "BUSY", width: 4 }), "BUSY");
		assert.equal(renderPromptEdge("top"), undefined);
		choices = ["Choose mixed and line borders", "double-side"];
		await command.handler("style", context);
		assert.equal(selectedShape, "prompt-border-double-side-bottom");
		assert.equal(renderPromptEdge("bottom"), "╙" + "─".repeat(18) + "╜");
		await command.handler("double-side top-bottom", context);
		assert.equal(selectedShape, "prompt-border-double-side-top-bottom");
		assert.equal(renderPromptEdge("top"), "╓" + "─".repeat(18) + "╖");
		assert.ok(renderPromptEdge("top", { content: "BUSY", width: 4 }).includes("BUSY"));
		assert.equal(renderPromptEdge("bottom"), "╙" + "─".repeat(18) + "╜");
		assert.equal(renderPromptRow("draft").includes("║"), false);
		assert.equal(fs.readFileSync(border.CONFIG_PATH, "utf8"), configBytes);
		await hooks.get("session_switch")({}, context);
		assert.equal(selectedShape, "prompt-border-round-sides");
		assert.match(renderPromptRow("draft"), /^│.*draft.*│$/u);
		assert.equal(renderPromptEdge("top"), undefined);
		assert.equal(renderPromptEdge("bottom"), undefined);
	`);
});

test("spinner debug preserves saved frames and reports unavailable animation hook", () => {
	runCommandScenario(`
		fs.mkdirSync(path.dirname(border.CONFIG_PATH), { recursive: true });
		const configBytes = JSON.stringify({ version: 1, display: { promptBorder: { style: "round", layout: "full" }, contextRail: { enabled: false } }, behavior: {} });
		fs.writeFileSync(border.CONFIG_PATH, configBytes);
		fs.mkdirSync(path.dirname(border.DEFAULT_STATUS_SPINNER_GLYPH_TEXT_PATH), { recursive: true });
		fs.writeFileSync(border.DEFAULT_STATUS_SPINNER_GLYPH_TEXT_PATH, "fps=20\\nA\\n\\nB");
		const glyphBytes = fs.readFileSync(border.DEFAULT_STATUS_SPINNER_GLYPH_TEXT_PATH, "utf8");
		choices = ["Choose glyph action", "Choose debug action", "Enable debug message"];
		await command.handler("", context);
		assert.ok(workingMessage.includes("[status 1/2]"), workingMessage);
		choices = ["Disable glyph debug"];
		await command.handler("glyphs debug", context);
		assert.equal(workingMessage, undefined);
		choices = ["Show loading glyph demo"];
		await command.handler("glyphs debug", context);
		assert.equal(notifications.at(-1).level, "warning");
		assert.ok(notifications.at(-1).message.includes("cannot be animated"));
		assert.equal(widgets.size, 0);
		assert.equal(fs.readFileSync(border.CONFIG_PATH, "utf8"), configBytes);
		assert.equal(fs.readFileSync(border.DEFAULT_STATUS_SPINNER_GLYPH_TEXT_PATH, "utf8"), glyphBytes);
	`);
});

test("status overlay closes on kitty-protocol Enter and Escape", () => {
	runCommandScenario(`
		await command.handler("status", context);
		customView.handleInput("\\x1b[13u");
		assert.equal(customDoneCount, 1);
		await command.handler("status", context);
		customView.handleInput("\\x1b[27u");
		assert.equal(customDoneCount, 2);
	`);
});

test("noninteractive root and prefixes explain explicit operations without reading or changing configuration", () => {
	runCommandScenario(`
		context.hasUI = false;
		fs.mkdirSync(path.dirname(border.LEGACY_CONFIG_PATH), { recursive: true });
		const legacyBytes = JSON.stringify({ promptBorder: { style: "round", layout: "sides" } });
		fs.writeFileSync(border.LEGACY_CONFIG_PATH, legacyBytes);
		for (const args of ["", "style", "layout", "rail", "glyphs", "glyphs debug"]) {
			const before = notifications.length;
			await command.handler(args, context);
			assert.ok(notifications.length > before);
			assert.ok(notifications.at(-1).message.includes("/prompt-border"));
			assert.equal(selections, 0);
			assert.equal(selectedShape, undefined);
			assert.equal(fs.existsSync(border.CONFIG_PATH), false);
			assert.equal(fs.readFileSync(border.LEGACY_CONFIG_PATH, "utf8"), legacyBytes);
		}
		const before = notifications.length;
		await command.handler("round bottom", context);
		assert.equal(notifications.length, before, 'Complete explicit non-UI behavior remains unchanged');
	`);
});
