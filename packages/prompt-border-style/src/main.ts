import type { ComposerShape, ExtensionAPI, ExtensionUIContext, Theme } from "@oh-my-pi/pi-coding-agent";
import { cfgCompaction } from "@oh-my-pi/pi-coding-agent/session/context-settings";
import { settings } from "@oh-my-pi/pi-coding-agent/config/settings";
import { computeCompactionBoundaries } from "@oh-my-pi/pi-coding-agent/session/context-usage";
import { mkdir, rename, unlink } from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import {
	CODESOOK_OMP_CONFIG_CHANGED,
	isRecord as isCodesookOmpRecord,
	readCodesookOmpConfig,
	readCodesookOmpSection,
	updateCodesookOmpConfig,
	writeCodesookOmpConfig,
	type CodesookOmpConfig,
} from "@codesook/omp-shared-display/config-store";
import { parseFrameSequenceAsset } from "@codesook/omp-shared-display/client";
import { decodeKey } from "@oh-my-pi/pi-tui/driver/input/keys";
import { truncate as truncateToWidth, visibleWidth } from "@oh-my-pi/pi-tui/text/width";
import type { AutocompleteItem } from "@oh-my-pi/pi-coding-agent/autocomplete/autocomplete";
import {
	CONTEXT_RAIL_ROLES,
	DEFAULT_CONTEXT_RAIL_CONFIG,
	parseContextRailGlyphAsset,
	type ContextRailBoundaries,
	type ContextRailGlyphAsset,
	type ContextRailConfig,
	type ContextRailConfigUpdate,
	type ContextRailMeaningPlacement,
	type ContextRailLabels,
	type ContextRailLabelPosition,
	type ContextRailPalette,
	type ContextRailPlacement,
	type ContextRailPointer,
	type ContextRailRenderOptions,
	type ContextRailRole,
	type ContextRailMode,
	type ContextRailUsage,
	type ContextRailVisibility,
	renderContextRailRows,
	normalizeContextRailConfig,
} from "./context-rail";
import {
	borderStyles,
	STYLE_NAMES,
	LAYOUT_NAMES,
	GLYPH_TEXT_FILE_NAMES,
	CONFIG_DIRECTORY,
	CONFIG_PATH,
	LEGACY_CONFIG_PATH,
	DEFAULT_LEFT_GLYPH_FRAME,
	DEFAULT_PROMPT_BORDER_CONFIG,
	HOST_SPINNER_FRAME_MS,
	buildTimedSpinnerFrames,
	getGlyphTextPath,
	isBorderStyleName,
	isBorderLayoutName,
	normalizePromptBorderConfig,
	type BorderStyleName,
	type BorderLayoutName,
	type PromptBorderState,
	type PromptBorderConfig,
	type PromptBorderConfigInput,
	type PromptBorderGlyphSide,
	type PromptBorderGlyphSlot,
	type PromptBorderSpinnerGlyphConfig,
	type PromptBorderGlyphs,
	type SpinnerType,
} from "./config.ts";
export * from "./config.ts";
export { DEFAULT_CONTEXT_RAIL_CONFIG } from "./context-rail";

export type PromptBorderConfigPathOptions = {
	configPath?: string;
	destinationPath?: string;
	destination?: string;
	legacyConfigPath?: string;
	legacyPath?: string;
	legacy?: string;
	legacyAssetDirectory?: string;
};

type PromptBorderConfigPathInput = string | PromptBorderConfigPathOptions | undefined;

type ContextRailRoleAssets = Record<ContextRailRole, ContextRailGlyphAsset>;
type ContextRailRoleFrames = Record<ContextRailRole, number>;
type ContextRailRoleTimers = Record<ContextRailRole, Timer | undefined>;
type ContextRailRoleFallbacks = Record<ContextRailRole, string>;

type ContextRailRuntime = {
	config: ContextRailConfig;
	usage: ContextRailUsage | undefined;
	boundaries: ContextRailBoundaries | undefined;
	toggledVisible: boolean;
	compactUntil: number;
	compactTimer: Timer | undefined;
	roleAssets: ContextRailRoleAssets;
	roleFrames: ContextRailRoleFrames;
	roleTimers: ContextRailRoleTimers;
	roleFallbacks: ContextRailRoleFallbacks;
	/** Legacy label state retained for existing callers and persisted files. */
	labelGlyphFrame: number;
	labelGlyphTimer: Timer | undefined;
	labelGlyphFallback: string;
	/** Legacy pointer state retained for existing callers and persisted files. */
	pointerGlyphFrame: number;
	pointerGlyphTimer: Timer | undefined;
	pointerGlyphFallback: string;
	getContextUsage?: () => ContextRailUsage | undefined;
	requestRender: (() => void) | undefined;
	palette: (horizontal: string) => ContextRailPalette;
};

const CONTEXT_RAIL_WIDGET_KEY = "prompt-context-rail";

const CONTEXT_RAIL_COMPACT_IDLE_MS = 650;

function emptyContextRailRoleAssets(): ContextRailRoleAssets {
	return Object.fromEntries(
		CONTEXT_RAIL_ROLES.map(role => [role, { frames: [], fps: undefined } satisfies ContextRailGlyphAsset]),
	) as unknown as ContextRailRoleAssets;
}

function emptyContextRailRoleFrames(): ContextRailRoleFrames {
	return Object.fromEntries(CONTEXT_RAIL_ROLES.map(role => [role, 0])) as ContextRailRoleFrames;
}

function emptyContextRailRoleTimers(): ContextRailRoleTimers {
	return Object.fromEntries(CONTEXT_RAIL_ROLES.map(role => [role, undefined])) as ContextRailRoleTimers;
}

function contextRailRoleFrameCount(runtime: ContextRailRuntime, role: ContextRailRole): number {
	return runtime.roleAssets[role].frames.filter(frame => frame.trim().length > 0).length;
}

function contextRailRoleFps(runtime: ContextRailRuntime, role: ContextRailRole): number | undefined {
	const fps = runtime.roleAssets[role].fps;
	return typeof fps === "number" && Number.isFinite(fps) && fps > 0 ? fps : undefined;
}

function createContextRailRuntime(
	config: ContextRailConfig,
	palette: (horizontal: string) => ContextRailPalette,
	labelGlyphFallback: string,
	pointerGlyphFallback: string,
	roleAssets: ContextRailRoleAssets = emptyContextRailRoleAssets(),
	roleFallbacks: ContextRailRoleFallbacks = emptyContextRailRoleFallbacks(),
): ContextRailRuntime {
	return {
		config,
		usage: undefined,
		boundaries: undefined,
		toggledVisible: true,
		compactUntil: 0,
		compactTimer: undefined,
		roleAssets,
		roleFrames: emptyContextRailRoleFrames(),
		roleTimers: emptyContextRailRoleTimers(),
		roleFallbacks,
		labelGlyphFrame: 0,
		labelGlyphTimer: undefined,
		labelGlyphFallback,
		pointerGlyphFrame: 0,
		pointerGlyphTimer: undefined,
		pointerGlyphFallback,
		requestRender: undefined,
		palette,
	};
}

function contextRailVisible(runtime: ContextRailRuntime): boolean {
	return runtime.config.enabled && (runtime.config.visibility !== "toggle" || runtime.toggledVisible);
}

function contextRailCompact(runtime: ContextRailRuntime, now = Date.now()): boolean {
	return runtime.config.visibility === "collapse-while-typing" && runtime.compactUntil > now;
}

function contextRailBoundariesEqual(
	previous: ContextRailBoundaries | undefined,
	next: ContextRailBoundaries | undefined,
): boolean {
	return (
		previous?.thresholdPercent === next?.thresholdPercent &&
		previous?.speculationPercent === next?.speculationPercent
	);
}

function updateContextRailState(runtime: ContextRailRuntime, usage: ContextRailUsage | undefined): boolean {
	const previousUsage = runtime.usage;
	const usageChanged =
		previousUsage?.tokens !== usage?.tokens ||
		previousUsage?.contextWindow !== usage?.contextWindow ||
		previousUsage?.percent !== usage?.percent;
	let boundaries: ContextRailBoundaries | undefined;
	if (
		usage !== undefined &&
		Number.isFinite(usage.contextWindow) &&
		usage.contextWindow > 0 &&
		Number.isFinite(usage.percent)
	) {
		const compaction = cfgCompaction.get(settings);
		boundaries =
			compaction.methodOrder.length > 0
				? (computeCompactionBoundaries(compaction, usage.contextWindow) ?? undefined)
				: undefined;
	}
	const boundariesChanged = !contextRailBoundariesEqual(runtime.boundaries, boundaries);
	if (!usageChanged && !boundariesChanged) return false;
	runtime.usage = usage;
	runtime.boundaries = boundaries;
	runtime.requestRender?.();
	return true;
}

function markContextRailDraftActivity(runtime: ContextRailRuntime, text: string): void {
	if (runtime.config.visibility !== "collapse-while-typing") return;
	clearTimeout(runtime.compactTimer);
	runtime.compactTimer = undefined;
	if (text.length === 0) {
		runtime.compactUntil = 0;
		runtime.requestRender?.();
		return;
	}
	runtime.compactUntil = Date.now() + CONTEXT_RAIL_COMPACT_IDLE_MS;
	runtime.compactTimer = setTimeout(() => {
		runtime.compactTimer = undefined;
		runtime.compactUntil = 0;
		runtime.requestRender?.();
	}, CONTEXT_RAIL_COMPACT_IDLE_MS);
	runtime.compactTimer.unref?.();
}

function resolveThemeSymbol(theme: unknown, name: string, fallback: string): string {
	try {
		const symbol = isRecord(theme) ? theme.symbol : undefined;
		if (typeof symbol !== "function") return fallback;
		const value = symbol.call(theme, name);
		return typeof value === "string" && value.trim().length > 0 ? value : fallback;
	} catch {
		return fallback;
	}
}

function resolveContextRailFallback(theme: unknown): string {
	return resolveThemeSymbol(theme, "status.success", "✓");
}

function resolveContextRailPointerFallback(theme: unknown): string {
	return resolveThemeSymbol(theme, "context.pointer", "●");
}

function emptyContextRailRoleFallbacks(): ContextRailRoleFallbacks {
	return Object.fromEntries(CONTEXT_RAIL_ROLES.map(role => [role, ""])) as ContextRailRoleFallbacks;
}

function resolveContextRailRoleFallbacks(theme: unknown): ContextRailRoleFallbacks {
	return {
		speculation: resolveThemeSymbol(theme, "context.speculation", "╎"),
		pointer: resolveThemeSymbol(theme, "context.pointer", "●"),
		compaction: resolveThemeSymbol(theme, "context.compaction", "┃"),
		maximum: resolveThemeSymbol(theme, "boxRound.vertical", "│"),
	};
}

function clearContextRailRoleTimers(runtime: ContextRailRuntime): void {
	for (const role of CONTEXT_RAIL_ROLES) {
		const timer = runtime.roleTimers[role];
		if (timer !== undefined) clearTimeout(timer);
		runtime.roleTimers[role] = undefined;
	}
	if (runtime.labelGlyphTimer !== undefined) clearTimeout(runtime.labelGlyphTimer);
	if (runtime.pointerGlyphTimer !== undefined) clearTimeout(runtime.pointerGlyphTimer);
	runtime.labelGlyphTimer = undefined;
	runtime.pointerGlyphTimer = undefined;
}

function contextRailRoleCanAnimate(runtime: ContextRailRuntime, role: ContextRailRole): boolean {
	if (!contextRailVisible(runtime)) return false;
	if (role === "pointer" && runtime.config.pointer.visibility === "hidden") return false;
	if (role === "speculation" && runtime.boundaries?.speculationPercent == null) return false;
	if (role === "compaction" && runtime.boundaries?.thresholdPercent == null) return false;
	if (
		role === "maximum" &&
		(runtime.usage === undefined ||
			!Number.isFinite(runtime.usage.contextWindow) ||
			runtime.usage.contextWindow <= 0 ||
			!Number.isFinite(runtime.usage.percent))
	) {
		return false;
	}
	return true;
}

function syncLegacyPointerState(runtime: ContextRailRuntime): void {
	runtime.pointerGlyphFrame = runtime.roleFrames.pointer;
	runtime.pointerGlyphTimer = runtime.roleTimers.pointer;
}

function scheduleContextRailRoleFrame(runtime: ContextRailRuntime, role: ContextRailRole): void {
	const timer = runtime.roleTimers[role];
	const frameCount = contextRailRoleFrameCount(runtime, role);
	const fps = contextRailRoleFps(runtime, role);
	if (
		!contextRailRoleCanAnimate(runtime, role) ||
		frameCount < 2 ||
		fps === undefined ||
		runtime.requestRender === undefined
	) {
		if (timer !== undefined) {
			clearTimeout(timer);
			runtime.roleTimers[role] = undefined;
			if (role === "pointer") syncLegacyPointerState(runtime);
		}
		return;
	}
	if (timer !== undefined) return;
	const frameDelay = Math.max(1, Math.round(1000 / fps));
	const scheduledTimer = setTimeout(() => {
		runtime.roleTimers[role] = undefined;
		if (!contextRailRoleCanAnimate(runtime, role)) {
			if (role === "pointer") syncLegacyPointerState(runtime);
			return;
		}
		const currentFrameCount = contextRailRoleFrameCount(runtime, role);
		if (currentFrameCount < 2) {
			if (role === "pointer") syncLegacyPointerState(runtime);
			return;
		}
		runtime.roleFrames[role] = (runtime.roleFrames[role] + 1) % currentFrameCount;
		if (role === "pointer") syncLegacyPointerState(runtime);
		runtime.requestRender?.();
	}, frameDelay);
	scheduledTimer.unref?.();
	runtime.roleTimers[role] = scheduledTimer;
	if (role === "pointer") syncLegacyPointerState(runtime);
}

function scheduleContextRailRoleFrames(runtime: ContextRailRuntime): void {
	for (const role of CONTEXT_RAIL_ROLES) scheduleContextRailRoleFrame(runtime, role);
}

function replaceContextRailConfig(
	runtime: ContextRailRuntime,
	config: ContextRailConfig,
	roleAssets?: ContextRailRoleAssets,
): void {
	clearContextRailRoleTimers(runtime);
	runtime.roleFrames = emptyContextRailRoleFrames();
	runtime.config = config;
	if (roleAssets !== undefined) runtime.roleAssets = roleAssets;
	runtime.labelGlyphFrame = 0;
	runtime.pointerGlyphFrame = 0;
	runtime.requestRender?.();
}



function createContextRailPalette(theme: Theme, horizontal: string): ContextRailPalette {
	const speculation = resolveThemeSymbol(theme, "context.speculation", "╎");
	const threshold = resolveThemeSymbol(theme, "context.compaction", "┃");
	return {
		horizontal,
		pointer: resolveContextRailPointerFallback(theme),
		speculation,
		threshold,
		used: value => theme.fg("statusLineContext", value),
		unused: value => theme.fg("border", value),
		normal: value => theme.fg("statusLineContext", value),
		warning: value => theme.fg("warning", value),
		purple: value => theme.fg("thinkingHigh", value),
		error: value => theme.fg("error", value),
		muted: value => theme.fg("muted", value),
		label: value => theme.fg("statusLineContext", value),
	};
}

const PRIMARY_COMMAND_OPTIONS = [...STYLE_NAMES, "status", "style", "layout", "reset", "rail", "glyphs"] as const;
const CONTEXT_RAIL_PLACEMENTS = ["inside", "above", "below"] as const satisfies readonly ContextRailPlacement[];
const CONTEXT_RAIL_VISIBILITIES = ["always", "toggle", "collapse-while-typing"] as const satisfies readonly ContextRailVisibility[];
const CONTEXT_RAIL_POINTERS = ["auto", "visible", "hidden"] as const satisfies readonly ContextRailPointer[];
const CONTEXT_RAIL_LABELS = ["auto", "bar-only", "always"] as const satisfies readonly ContextRailLabels[];
const CONTEXT_RAIL_POSITIONS = ["left", "center", "right"] as const satisfies readonly ContextRailLabelPosition[];
const CONTEXT_RAIL_LABEL_GLYPH_VISIBILITIES = ["on", "off"] as const;
const CONTEXT_RAIL_MODES = ["compact", "full", "custom"] as const;
const CONTEXT_RAIL_MEANING_PLACEMENTS = ["top", "below", "beside"] as const;
const CONTEXT_RAIL_ROLE_PURPOSES = {
	speculation: "speculative-compaction boundary",
	pointer: "current-context usage",
	compaction: "automatic-compaction threshold",
	maximum: "100% context-window edge",
} satisfies Record<ContextRailRole, string>;
const CONTEXT_RAIL_LABEL_FILE_NAME = "label.txt";
const CONTEXT_RAIL_POINTER_FILE_NAME = "pointer.txt";
const CONTEXT_RAIL_USAGE =
	"Usage: /context-rail [on|off|toggle|status|init [glyphs]] | placement <inside|above|below> | visibility <always|toggle|collapse-while-typing> | pointer <auto|visible|hidden> | labels <auto|bar-only|always> | label-glyph <on|off> | position <left|center|right>";
const USAGE =
	"Usage: /prompt-border [status|<style> [layout]|layout <layout>|reset|rail toggle|glyphs debug [frames|demo|on|off]]";
const LOADING_GLYPH_DEBUG_ROOT_OPTIONS = ["debug"] as const;
const LOADING_GLYPH_DEBUG_ACTIONS = ["frames", "demo", "on", "off"] as const;
const PROMPT_BORDER_MENU = [
	{ label: "Show status", description: "Open a read-only overlay with the current prompt border and Context Rail settings.", command: "status" },
	{ label: "Choose border style", description: "Choose uniform or mixed and line borders, then a style; keep the layout.", command: "style" },
	{ label: "Choose border layout", description: "Choose which border edges to show next; keep the current style for this session.", command: "layout" },
	{ label: "Reset prompt border", description: "Restore the built-in prompt editor now for this session; leave saved settings unchanged.", command: "reset" },
	{ label: "Choose Context Rail action", description: "Choose the session-only Context Rail toggle next.", command: "rail" },
	{ label: "Choose glyph action", description: "Choose a loading glyph debug action through another menu.", command: "glyphs" },
] as const;
const STYLE_DESCRIPTIONS: Record<BorderStyleName, string> = {
	round: "Apply thin lines and rounded corners; keep the current layout.",
	sharp: "Apply thin lines and square corners; keep the current layout.",
	heavy: "Apply thick lines and square corners; keep the current layout.",
	dashed: "Apply thin dashed lines and square corners; keep the current layout.",
	"heavy-dashed": "Apply thick dashed lines and square corners; keep the current layout.",
	"heavy-top": "Apply thick horizontal lines and thin sides; keep the current layout.",
	double: "Apply double lines on every edge; keep the current layout.",
	"double-top": "Apply double horizontal lines and thin sides; keep the current layout.",
	"double-side": "Apply thin horizontal lines and double sides; keep the current layout.",
	ascii: "Apply plus corners, hyphens and vertical bars; keep the current layout.",
	block: "Apply block sides and triangle corners, no horizontal lines; keep the layout.",
	vertical: "Apply thin sides with blank horizontal edges; keep the layout.",
	"double-vertical": "Apply double sides with blank horizontal edges; keep the layout.",
	horizontal: "Apply thin horizontal lines with blank sides; keep the layout.",
	"double-horizontal": "Apply double horizontal lines with blank sides; keep the layout.",
};
const STYLE_GROUP_MENU = [
	{
		label: "Choose uniform borders",
		description: "Choose a uniform border style next for this session; keep the layout.",
		styles: ["round", "sharp", "heavy", "dashed", "heavy-dashed", "double", "ascii", "block"],
	},
	{
		label: "Choose mixed and line borders",
		description: "Choose mixed-weight or line styles next for this session; keep the layout.",
		styles: ["heavy-top", "double-top", "double-side", "vertical", "double-vertical", "horizontal", "double-horizontal"],
	},
] as const;
const LAYOUT_DESCRIPTIONS: Record<BorderLayoutName, string> = {
	full: "Show all border edges with a separate bottom row; keep the current style.",
	bottom: "Show side edges and a separate bottom row without the top line; keep the current style.",
	sides: "Show side edges without top or bottom lines; keep the current style.",
	"top-bottom": "Show top and bottom lines without side edges; keep the current style.",
	default: "Use the host's merged bottom border layout with the current style.",
};
const GLYPH_DEBUG_MENU = [
	{ label: "Show frame report", description: "Report loading glyph frames and timing now without enabling a demo.", command: "frames" },
	{ label: "Show loading glyph demo", description: "Mount a loading glyph demo widget now for this session.", command: "demo" },
	{ label: "Enable debug message", description: "Show loading glyph debug details in the working message now for this session.", command: "on" },
	{ label: "Disable glyph debug", description: "Remove the loading glyph demo and debug working message now.", command: "off" },
] as const;

async function resolvePromptBorderMenu(args: string, ctx: { hasUI: boolean; ui: ExtensionUIContext }): Promise<string | undefined> {
	let command = args.trim().toLowerCase().replace(/\s+/gu, " ");
	if (!["", "style", "layout", "rail", "glyphs", "glyphs debug"].includes(command)) return args;
	if (!ctx.hasUI) {
		ctx.ui.notify(
			"Prompt Border menus need an interactive UI. Show settings with /prompt-border status; apply a session style with /prompt-border <style> [layout]; change edges with /prompt-border layout <layout>; restore the built-in editor with /prompt-border reset; toggle the rail with /prompt-border rail toggle; inspect or enable glyph debugging with /prompt-border glyphs debug <frames|demo|on|off>.\n" +
			`Styles: ${STYLE_NAMES.join(", ")}. Layouts: ${LAYOUT_NAMES.join(", ")}. Saved settings remain unchanged.`,
			"info",
		);
		return undefined;
	}
	if (command === "") {
		const selected = await ctx.ui.select("Prompt Border", PROMPT_BORDER_MENU.map(({ label, description }) => ({ label, description })));
		if (selected === undefined) return undefined;
		command = PROMPT_BORDER_MENU.find(option => option.label === selected)!.command;
	}
	if (command === "style") {
		const selected = await ctx.ui.select("Choose border style group", STYLE_GROUP_MENU.map(({ label, description }) => ({ label, description })));
		if (selected === undefined) return undefined;
		const group = STYLE_GROUP_MENU.find(option => option.label === selected)!;
		return ctx.ui.select("Choose border style", group.styles.map(label => ({ label, description: STYLE_DESCRIPTIONS[label] })));
	}
	if (command === "layout") {
		const selected = await ctx.ui.select("Choose border layout", LAYOUT_NAMES.map(label => ({ label, description: LAYOUT_DESCRIPTIONS[label] })));
		return selected === undefined ? undefined : `layout ${selected}`;
	}
	if (command === "rail") {
		const selected = await ctx.ui.select("Choose Context Rail action", [
			{ label: "Toggle Context Rail", description: "Show or hide a rail configured for toggling; otherwise enable or disable it for this session now." },
		]);
		return selected === undefined ? undefined : "rail toggle";
	}
	if (command === "glyphs") {
		const selected = await ctx.ui.select("Choose glyph action", [
			{ label: "Choose debug action", description: "Choose a loading glyph frame report, demo, or debug message action next." },
		]);
		if (selected === undefined) return undefined;
		command = "glyphs debug";
	}
	if (command === "glyphs debug") {
		const selected = await ctx.ui.select("Choose debug action", GLYPH_DEBUG_MENU.map(({ label, description }) => ({ label, description })));
		return selected === undefined ? undefined : `glyphs debug ${GLYPH_DEBUG_MENU.find(option => option.label === selected)!.command}`;
	}
	return command;
}
const SPINNER_GLYPH_SLOTS = ["status", "activity"] as const satisfies readonly SpinnerType[];

export type PromptLoadingGlyphDebugAction =
	| { kind: "frames" }
	| { kind: "demo" }
	| { kind: "on" }
	| { kind: "off" }
	| { kind: "invalid" };

export type SpinnerFrameDebugMode = "empty" | "unchanged" | "repeated" | "skipped";

export type SpinnerFrameDebugReport = {
	type: SpinnerType;
	frameMs: number;
	sourceFrames: readonly string[];
	visibleFrames: readonly string[];
	mode: SpinnerFrameDebugMode;
};

export function createSpinnerFrameDebugReport(type: SpinnerType, config: SpinnerGlyphFrameOverride): SpinnerFrameDebugReport {
	const visibleFrames = buildTimedSpinnerFrames(config.frames, config.frameMs);
	const mode: SpinnerFrameDebugMode =
		config.frames.length === 0
			? "empty"
			: visibleFrames.length === 0 || (visibleFrames.length === config.frames.length && visibleFrames.every((frame, index) => frame === config.frames[index]))
				? "unchanged"
				: visibleFrames.length > config.frames.length
					? "repeated"
					: "skipped";
	return {
		type,
		frameMs: config.frameMs,
		sourceFrames: Array.from(config.frames),
		visibleFrames,
		mode,
	};
}

export function formatSpinnerFrameDebugReport(report: SpinnerFrameDebugReport): string {
	const modeLine =
		report.mode === "repeated"
			? "mode: repeats frames to match 80ms host tick"
			: report.mode === "skipped"
				? "mode: skips source frames to match 80ms host tick"
				: report.mode === "empty"
					? "mode: no configured frames; host defaults will render"
					: "mode: keeps frames unchanged at 80ms host tick";
	const note =
		report.mode === "skipped"
			? "note: smooth looping must hold on the visible subsequence, not only the full source list"
			: undefined;
	return [
		`Prompt loading glyphs: ${report.type}`,
		`frameMs: ${report.frameMs}`,
		`source (${report.sourceFrames.length}): ${report.sourceFrames.join(" ") || "<empty>"}`,
		`visible (${report.visibleFrames.length}): ${report.visibleFrames.join(" ") || "<host defaults>"}`,
		modeLine,
		note,
	]
		.filter(Boolean)
		.join("\n");
}

function formatAllSpinnerFrameDebugReports(config: PromptBorderConfig): string {
	return [
		formatSpinnerFrameDebugReport(createSpinnerFrameDebugReport("status", config.spinnerGlyphs.status)),
		formatSpinnerFrameDebugReport(createSpinnerFrameDebugReport("activity", config.spinnerGlyphs.activity)),
	].join("\n\n");
}

export function formatPromptLoadingGlyphDemoSummary(config: PromptBorderConfigInput): string {
	return [
		"Prompt loading glyphs demo",
		...SPINNER_GLYPH_SLOTS.map(slot => {
			const report = createSpinnerFrameDebugReport(slot, config.spinnerGlyphs[slot]);
			return `${slot} loading — visible (${report.visibleFrames.length}): ${report.visibleFrames.join(" ") || "<host defaults>"}`;
		}),
	].join("\n");
}


export type PromptBorderAction =
	| { kind: "status" }
	| { kind: "reset" }
	| { kind: "apply"; state: PromptBorderState }
	| { kind: "rail-toggle" }
	| { kind: "glyph-debug"; action: (typeof LOADING_GLYPH_DEBUG_ACTIONS)[number] }
	| { kind: "invalid" };

let activeBorder: PromptBorderState = { style: "double", layout: "full" };
let activeConfig: PromptBorderConfig = DEFAULT_PROMPT_BORDER_CONFIG;
let activeContextRailRuntime: ContextRailRuntime | undefined;
let sessionStyleOverride: BorderStyleName | undefined;
let sessionLayoutOverride: BorderLayoutName | undefined;
let sessionRailEnabledOverride: boolean | undefined;
let builtInEditorOverride = false;
let didReadInvalidConfig = false;
let didNotifyInvalidConfig = false;
let lastInvalidConfigPath = CONFIG_PATH;
const promptLoadingGlyphDebugEnabledSessions = new WeakSet<ExtensionUIContext["setWorkingMessage"]>();

function notifyInvalidConfig(ctx: { ui: { notify: (message: string, level?: "info" | "warning" | "error") => void } }): void {
	if (!didReadInvalidConfig || didNotifyInvalidConfig) return;
	didNotifyInvalidConfig = true;
	ctx.ui.notify(
		`Prompt border config at ${lastInvalidConfigPath} is invalid JSON; using defaults without overwriting the file.`,
		"warning",
	);
}
function buildPromptLoadingGlyphDebugMessage(config: PromptBorderConfig): string {
	const statusReport = createSpinnerFrameDebugReport("status", config.spinnerGlyphs.status);
	const activityReport = createSpinnerFrameDebugReport("activity", config.spinnerGlyphs.activity);
	return `[status ${statusReport.visibleFrames.length}/${statusReport.sourceFrames.length}] [activity ${activityReport.visibleFrames.length}/${activityReport.sourceFrames.length}] Working…`;
}

function clearPromptLoadingGlyphDebugUi(ctx: { ui: Pick<ExtensionUIContext, "setWorkingMessage"> }): void {
	if (!promptLoadingGlyphDebugEnabledSessions.has(ctx.ui.setWorkingMessage)) return;
	ctx.ui.setWorkingMessage();
	promptLoadingGlyphDebugEnabledSessions.delete(ctx.ui.setWorkingMessage);
}

function contextRailRoleFrame(runtime: ContextRailRuntime, role: ContextRailRole): string {
	const asset = runtime.roleAssets[role];
	const frames = asset.frames.filter(frame => frame.trim().length > 0);
	if (frames.length === 0) return runtime.roleFallbacks[role];
	return frames[Math.abs(Math.trunc(runtime.roleFrames[role])) % frames.length] ?? runtime.roleFallbacks[role];
}

function contextRailRenderOptions(runtime: ContextRailRuntime): ContextRailRenderOptions {
	const presentationMode = runtime.config.mode;
	return {
		compact: contextRailCompact(runtime),
		pointer: runtime.config.pointer.visibility,
		labels: runtime.config.labels,
		labelPosition: runtime.config.labelPosition,
		showLabelGlyph: runtime.config.showLabelGlyph,
		labelGlyphs: runtime.config.labelGlyph.frames,
		labelFrame: runtime.labelGlyphFrame,
		labelGlyphFallback: runtime.labelGlyphFallback,
		labelGlyphSize: runtime.config.labelGlyph.size,
		pointerGlyphs: runtime.config.pointerGlyph.frames,
		pointerFrame: runtime.pointerGlyphFrame,
		pointerGlyphFallback: runtime.pointerGlyphFallback,
		presentation: {
			mode: presentationMode,
			meaningPlacement: presentationMode === "full" ? "beside" : runtime.config.custom.meaningPlacement,
			roles: {
				speculation: {
					frame: contextRailRoleFrame(runtime, "speculation"),
					meaning: runtime.config.speculation.meaning,
					visible: runtime.boundaries?.speculationPercent != null,
				},
				pointer: {
					frame: contextRailRoleFrame(runtime, "pointer"),
					meaning: runtime.config.pointer.meaning,
					visible: runtime.config.pointer.visibility !== "hidden",
				},
				compaction: {
					frame: contextRailRoleFrame(runtime, "compaction"),
					meaning: runtime.config.compaction.meaning,
					visible: runtime.boundaries?.thresholdPercent != null,
				},
				maximum: {
					frame: contextRailRoleFrame(runtime, "maximum"),
					meaning: runtime.config.maximum.meaning,
					visible: true,
				},
			},
			customItems: runtime.config.custom.items,
		},
	};
}



function mountContextRailWidget(ctx: { hasUI: boolean; ui: { setWidget?: ExtensionUIContext["setWidget"] } }): void {
	const runtime = activeContextRailRuntime;
	if (runtime !== undefined && !contextRailVisible(runtime)) clearContextRailRoleTimers(runtime);
	if (
		!ctx.hasUI ||
		ctx.ui.setWidget === undefined ||
		runtime === undefined ||
		!contextRailVisible(runtime) ||
		runtime.config.placement === "inside"
	) {
		ctx.ui.setWidget?.(CONTEXT_RAIL_WIDGET_KEY, undefined);
		return;
	}
	const placement = runtime.config.placement === "above" ? "aboveEditor" : "belowEditor";
	ctx.ui.setWidget(
		CONTEXT_RAIL_WIDGET_KEY,
		(ui, theme) => {
			runtime.requestRender = ui.requestRender;
			return {
				render(width: number): readonly string[] {
					if (!contextRailVisible(runtime)) return [];
					refreshContextRailUsage(runtime);
					scheduleContextRailRoleFrames(runtime);
					const horizontal = borderStyles[activeBorder.style].horizontal;
					return renderContextRailRows(
						width,
						createContextRailPalette(theme, horizontal),
						runtime.usage,
						runtime.boundaries,
						contextRailRenderOptions(runtime),
					);
				},
				dispose(): void {
					runtime.requestRender = undefined;
				},
			};
		},
		{ placement },
	);
}


function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function expandHome(rawPath: string): string {
	if (rawPath === "~") return os.homedir();
	if (rawPath.startsWith("~/")) return path.join(os.homedir(), rawPath.slice(2));
	return rawPath;
}

function getContextRailLabelPath(config: ContextRailConfig): string {
	return path.join(expandHome(config.glyphDirectory), CONTEXT_RAIL_LABEL_FILE_NAME);
}

async function readContextRailLabelText(config: ContextRailConfig): Promise<string | undefined> {
	try {
		const file = Bun.file(getContextRailLabelPath(config));
		if (!(await file.exists())) return undefined;
		return await file.text();
	} catch {
		return undefined;
	}
}
function getContextRailPointerPath(config: ContextRailConfig): string {
	return path.join(expandHome(config.glyphDirectory), CONTEXT_RAIL_POINTER_FILE_NAME);
}

async function readContextRailPointerText(config: ContextRailConfig): Promise<string | undefined> {
	try {
		const file = Bun.file(getContextRailPointerPath(config));
		if (!(await file.exists())) return undefined;
		return await file.text();
	} catch {
		return undefined;
	}
}

function getContextRailRolePath(config: ContextRailConfig, role: ContextRailRole): string {
	return path.join(expandHome(config.glyphDirectory), config[role].framesFile);
}

async function readContextRailRoleAsset(
	config: ContextRailConfig,
	role: ContextRailRole,
): Promise<ContextRailGlyphAsset> {
	try {
		const file = Bun.file(getContextRailRolePath(config, role));
		if (!(await file.exists())) return { frames: [], fps: undefined };
		return parseContextRailGlyphAsset(await file.text());
	} catch {
		return { frames: [], fps: undefined };
	}
}

async function loadContextRailRoleAssets(config: ContextRailConfig): Promise<ContextRailRoleAssets> {
	const entries = await Promise.all(
		CONTEXT_RAIL_ROLES.map(async role => [role, await readContextRailRoleAsset(config, role)] as const),
	);
	return Object.fromEntries(entries) as ContextRailRoleAssets;
}

function toPromptBorderJson(config: PromptBorderConfig): Record<string, unknown> {
	return {
		style: config.style,
		layout: config.layout,
	};
}

function toContextRailJson(config: ContextRailConfig): Record<string, unknown> {
	const serializeRole = (role: ContextRailRole): Record<string, unknown> => {
		const roleConfig = config[role];
		const serialized: Record<string, unknown> = {
			framesFile: roleConfig.framesFile,
			meaning: roleConfig.meaning,
		};
		if (role === "pointer") serialized.visibility = config.pointer.visibility;
		return serialized;
	};
	return {
		enabled: config.enabled,
		placement: config.placement,
		visibility: config.visibility,
		mode: config.mode,
		speculation: serializeRole("speculation"),
		pointer: serializeRole("pointer"),
		compaction: serializeRole("compaction"),
		maximum: serializeRole("maximum"),
		custom: {
			meaningPlacement: config.custom.meaningPlacement,
			items: config.custom.items.map(item => ({ role: item.role, template: item.template })),
		},
		labels: config.labels,
		labelPosition: config.labelPosition,
		showLabelGlyph: config.showLabelGlyph !== false,
		glyphDirectory: config.glyphDirectory,
	};
}


type ResolvedPromptBorderConfigPaths = {
	configPath: string;
	assetDirectory: string;
	root: boolean;
	legacyConfigPath?: string;
	legacyAssetDirectories: string[];
};

function uniquePaths(paths: readonly (string | undefined)[]): string[] {
	return [...new Set(paths.filter((value): value is string => value !== undefined))];
}

function resolveConfigPaths(input: PromptBorderConfigPathInput = CONFIG_PATH): ResolvedPromptBorderConfigPaths {
	if (typeof input === "string") {
		const configPath = input;
		const root = configPath === CONFIG_PATH;
		const legacyConfigPath = root
			? LEGACY_CONFIG_PATH
			: path.basename(path.dirname(configPath)) === "prompt-border"
				? path.join(path.dirname(path.dirname(configPath)), "config.json")
				: undefined;
		return {
			configPath,
			assetDirectory: root ? CONFIG_DIRECTORY : path.dirname(configPath),
			root,
			legacyConfigPath,
			legacyAssetDirectories: uniquePaths(
				root
					? [CONFIG_DIRECTORY, path.dirname(configPath)]
					: legacyConfigPath
						? [path.dirname(legacyConfigPath)]
						: [],
			),
		};
	}
	const configPath = input?.destinationPath ?? input?.destination ?? input?.configPath ?? CONFIG_PATH;
	const root = configPath === CONFIG_PATH;
	const legacyConfigPath =
		input?.legacyConfigPath ??
		input?.legacyPath ??
		input?.legacy ??
		(root ? LEGACY_CONFIG_PATH : undefined);
	const legacyAssetDirectory =
		input?.legacyAssetDirectory ?? (legacyConfigPath ? path.dirname(legacyConfigPath) : undefined);
	return {
		configPath,
		assetDirectory: root ? CONFIG_DIRECTORY : path.dirname(configPath),
		root,
		legacyConfigPath,
		legacyAssetDirectories: uniquePaths(
			root ? [legacyAssetDirectory, CONFIG_DIRECTORY, path.dirname(configPath)] : [legacyAssetDirectory],
		),
	};
}

function promptBorderSections(config: CodesookOmpConfig): Record<string, unknown> {
	return {
		promptBorder: readCodesookOmpSection(config, "display", "promptBorder"),
		contextRail: readCodesookOmpSection(config, "display", "contextRail"),
	};
}

function isLegacyPromptBorderShape(raw: unknown): raw is Record<string, unknown> {
	if (!isCodesookOmpRecord(raw)) return false;
	if (isCodesookOmpRecord(raw.promptBorder) || isCodesookOmpRecord(raw.contextRail)) return true;
	return ["style", "layout", "leftGlyph", "rightGlyph", "spinnerGlyphs"].some(key => key in raw);
}
const LEGACY_PROMPT_BORDER_KEYS = ["style", "layout", "leftGlyph", "rightGlyph", "spinnerGlyphs"] as const;

function legacyPromptBorderSource(raw: Record<string, unknown>): Record<string, unknown> {
	if (isRecord(raw.promptBorder)) return raw;
	const promptBorder = Object.fromEntries(
		LEGACY_PROMPT_BORDER_KEYS.filter(key => Object.prototype.hasOwnProperty.call(raw, key)).map(key => [key, raw[key]]),
	);
	return { ...raw, promptBorder };
}


function rootEnvelopeFromLegacy(raw: Record<string, unknown>, config: PromptBorderConfig): CodesookOmpConfig {
	const preservedDisplay = isCodesookOmpRecord(raw.display) ? { ...raw.display } : {};
	const preservedBehavior = isCodesookOmpRecord(raw.behavior) ? { ...raw.behavior } : {};
	const preservedRoot = Object.fromEntries(
		Object.entries(raw).filter(
			([key]) =>
				![...LEGACY_PROMPT_BORDER_KEYS, "version", "display", "behavior", "promptBorder", "contextRail"].includes(key),
		),
	);
	return {
		...preservedRoot,
		version: 1,
		display: {
			...preservedDisplay,
			promptBorder: toPromptBorderJson(config),
			contextRail: toContextRailJson(config.contextRail),
		},
		behavior: preservedBehavior,
	};
}
function persistedConfigJson(config: PromptBorderConfig): Record<string, unknown> {
	return {
		promptBorder: toPromptBorderJson(config),
		contextRail: toContextRailJson(config.contextRail),
	};
}


async function writeJsonAtomically(filePath: string, value: unknown): Promise<void> {
	await mkdir(path.dirname(filePath), { recursive: true });
	const temporaryPath = path.join(
		path.dirname(filePath),
		`.${path.basename(filePath)}.${crypto.randomUUID()}.tmp`,
	);
	try {
		await Bun.write(temporaryPath, `${JSON.stringify(value, null, 2)}\n`);
		await rename(temporaryPath, filePath);
	} catch (error) {
		await unlink(temporaryPath).catch(() => {});
		throw error;
	}
}

function legacyInlineGlyphSeed(
	rawPromptBorder: Record<string, unknown>,
	slot: PromptBorderGlyphSlot,
	fallback: string,
): string {
	const key = slot === "left" || slot === "right" ? `${slot}Glyph` : "spinnerGlyphs";
	const value = slot === "left" || slot === "right" ? rawPromptBorder[key] : isRecord(rawPromptBorder[key]) ? rawPromptBorder[key][slot] : undefined;
	const glyphConfig = isRecord(value) ? value : {};
	if (typeof glyphConfig.glyphs === "string" && glyphConfig.glyphs.trim().length > 0) return glyphConfig.glyphs;
	if (
		Array.isArray(glyphConfig.frames) &&
		glyphConfig.frames.length > 0 &&
		glyphConfig.frames.every(frame => typeof frame === "string")
	) {
		const frames = glyphConfig.frames as string[];
		const joined = frames.join(" ");
		if (joined.trim().length > 0) return joined;
	}
	return fallback;
}

async function readGlyphTextFile(configPath: string, slot: PromptBorderGlyphSlot): Promise<string | undefined> {
	const file = Bun.file(getGlyphTextPath(configPath, slot));
	if (!(await file.exists())) return undefined;
	return await file.text();
}

async function ensureGlyphTextFile(configPath: string, slot: PromptBorderGlyphSlot, seedText: string): Promise<string> {
	const glyphPath = getGlyphTextPath(configPath, slot);
	await mkdir(path.dirname(glyphPath), { recursive: true });
	const file = Bun.file(glyphPath);
	if (await file.exists()) return await file.text();
	const contents = seedText.length > 0 && !seedText.endsWith("\n") ? `${seedText}\n` : seedText;
	await Bun.write(glyphPath, contents);
	return contents;
}

async function ensureMigratedGlyphTextFile(
	paths: ResolvedPromptBorderConfigPaths,
	slot: PromptBorderGlyphSlot,
	seedText: string,
): Promise<string> {
	const destinationPath = path.join(paths.assetDirectory, GLYPH_TEXT_FILE_NAMES[slot]);
	const destination = Bun.file(destinationPath);
	if (await destination.exists()) return await destination.text();
	for (const legacyAssetDirectory of paths.legacyAssetDirectories) {
		const legacyPath = path.join(legacyAssetDirectory, GLYPH_TEXT_FILE_NAMES[slot]);
		const legacy = Bun.file(legacyPath);
		if (!(await legacy.exists())) continue;
		const bytes = await legacy.arrayBuffer();
		await mkdir(path.dirname(destinationPath), { recursive: true });
		await Bun.write(destinationPath, bytes);
		return await destination.text();
	}
	return seedText.length > 0 && !seedText.endsWith("\n") ? `${seedText}\n` : seedText;
}

function parsePromptBorderConfigJson(rawText: string): { json: unknown; invalid: boolean } {
	try {
		return { json: JSON.parse(rawText), invalid: false };
	} catch {
		return { json: null, invalid: true };
	}
}


type PersistedPromptBorderConfig = {
	merged: Record<string, unknown>;
	glyphTexts: Record<PromptBorderGlyphSlot, string>;
	contextRailLabelText?: string;
	contextRailPointerText?: string;
	config: PromptBorderConfig;
};

async function buildPersistedPromptBorderConfig(
	paths: ResolvedPromptBorderConfigPaths,
	raw: unknown,
	glyphTexts: Record<PromptBorderGlyphSlot, string>,
): Promise<PersistedPromptBorderConfig> {
	const contextRail = normalizeContextRailConfig(isRecord(raw) ? raw.contextRail : undefined);
	const [contextRailLabelText, contextRailPointerText] = await Promise.all([
		readContextRailLabelText(contextRail),
		readContextRailPointerText(contextRail),
	]);
	const config = normalizePromptBorderConfig(
		raw,
		glyphTexts,
		parseContextRailGlyphAsset(contextRailLabelText ?? ""),
		parseContextRailGlyphAsset(contextRailPointerText ?? ""),
	);
	return {
		merged: persistedConfigJson(config),
		glyphTexts,
		contextRailLabelText,
		contextRailPointerText,
		config,
	};
}

async function readJsonFile(filePath: string): Promise<{ exists: boolean; json?: unknown; invalid: boolean }> {
	const file = Bun.file(filePath);
	if (!(await file.exists())) return { exists: false, invalid: false };
	try {
		return { exists: true, json: JSON.parse(await file.text()), invalid: false };
	} catch {
		return { exists: true, invalid: true };
	}
}

async function ensureRootPersistedPromptBorderConfig(
	paths: ResolvedPromptBorderConfigPaths,
): Promise<PersistedPromptBorderConfig | undefined> {
	const destination = readCodesookOmpConfig(paths.configPath);
	let raw: Record<string, unknown> = {};
	let migratePackageConfig = false;
	if (destination.exists) {
		if (destination.valid) {
			raw = promptBorderSections(destination.value);
			const display = destination.value.display;
			const hasPromptBorder = Object.prototype.hasOwnProperty.call(display, "promptBorder");
			const hasContextRail = Object.prototype.hasOwnProperty.call(display, "contextRail");
			if ((!hasPromptBorder || !hasContextRail) && paths.legacyConfigPath !== undefined) {
				const legacy = await readJsonFile(paths.legacyConfigPath);
				if (!legacy.invalid && isLegacyPromptBorderShape(legacy.json)) {
					const legacyRaw = legacyPromptBorderSource(legacy.json);
					if (!hasPromptBorder && Object.prototype.hasOwnProperty.call(legacyRaw, "promptBorder")) {
						raw.promptBorder = legacyRaw.promptBorder;
						migratePackageConfig = true;
					}
					if (!hasContextRail && Object.prototype.hasOwnProperty.call(legacyRaw, "contextRail")) {
						raw.contextRail = legacyRaw.contextRail;
						migratePackageConfig = true;
					}
				}
			}
		} else {
			const parsed = await readJsonFile(paths.configPath);
			if (!isLegacyPromptBorderShape(parsed.json)) return undefined;
			raw = legacyPromptBorderSource(parsed.json);
		}
	} else if (paths.legacyConfigPath !== undefined) {
		const legacy = await readJsonFile(paths.legacyConfigPath);
		if (!legacy.invalid && isLegacyPromptBorderShape(legacy.json)) {
			raw = legacyPromptBorderSource(legacy.json);
			migratePackageConfig = true;
		}
	}

	const promptBorder = isRecord(raw.promptBorder) ? raw.promptBorder : {};
	const glyphTexts = {
		left: await ensureMigratedGlyphTextFile(paths, "left", legacyInlineGlyphSeed(promptBorder, "left", DEFAULT_LEFT_GLYPH_FRAME)),
		right: await ensureMigratedGlyphTextFile(paths, "right", legacyInlineGlyphSeed(promptBorder, "right", "")),
		status: await ensureMigratedGlyphTextFile(paths, "status", legacyInlineGlyphSeed(promptBorder, "status", "")),
		activity: await ensureMigratedGlyphTextFile(paths, "activity", legacyInlineGlyphSeed(promptBorder, "activity", "")),
	};
	const persisted = await buildPersistedPromptBorderConfig(paths, raw, glyphTexts);
	if (!destination.exists && migratePackageConfig) {
		writeCodesookOmpConfig(rootEnvelopeFromLegacy(raw, persisted.config), paths.configPath);
	} else if (destination.exists && destination.valid && migratePackageConfig) {
		updateCodesookOmpConfig(config => {
			config.display.promptBorder = toPromptBorderJson(persisted.config);
			config.display.contextRail = toContextRailJson(persisted.config.contextRail);
		}, paths.configPath);
	} else if (destination.exists && !destination.valid) {
		writeCodesookOmpConfig(rootEnvelopeFromLegacy(raw, persisted.config), paths.configPath);
	}
	if (migratePackageConfig && paths.legacyConfigPath !== undefined) {
		await unlink(paths.legacyConfigPath).catch(() => {});
	}
	return persisted;
}

async function ensurePersistedPromptBorderConfig(
	input: PromptBorderConfigPathInput = CONFIG_PATH,
): Promise<PersistedPromptBorderConfig | undefined> {
	const paths = resolveConfigPaths(input);
	if (paths.root) return ensureRootPersistedPromptBorderConfig(paths);

	await mkdir(path.dirname(paths.configPath), { recursive: true });
	const file = Bun.file(paths.configPath);
	if (await file.exists()) {
		const parsed = parsePromptBorderConfigJson(await file.text());
		if (parsed.invalid || !isRecord(parsed.json)) return undefined;
		const promptBorder = isRecord(parsed.json.promptBorder) ? parsed.json.promptBorder : {};
		const glyphTexts = {
			left: await ensureGlyphTextFile(
				paths.configPath,
				"left",
				legacyInlineGlyphSeed(promptBorder, "left", DEFAULT_LEFT_GLYPH_FRAME),
			),
			right: await ensureGlyphTextFile(paths.configPath, "right", legacyInlineGlyphSeed(promptBorder, "right", "")),
			status: await ensureGlyphTextFile(paths.configPath, "status", legacyInlineGlyphSeed(promptBorder, "status", "")),
			activity: await ensureGlyphTextFile(paths.configPath, "activity", legacyInlineGlyphSeed(promptBorder, "activity", "")),
		};
		const persisted = await buildPersistedPromptBorderConfig(paths, parsed.json, glyphTexts);
		await writeJsonAtomically(paths.configPath, persisted.merged);
		return persisted;
	}

	let legacyRaw: unknown = {};
	if (paths.legacyConfigPath !== undefined) {
		const legacyFile = Bun.file(paths.legacyConfigPath);
		if (await legacyFile.exists()) {
			const parsed = parsePromptBorderConfigJson(await legacyFile.text());
			if (!parsed.invalid && isRecord(parsed.json)) legacyRaw = parsed.json;
		}
	}
	const legacyPromptBorder = isRecord(legacyRaw) && isRecord(legacyRaw.promptBorder) ? legacyRaw.promptBorder : {};
	const glyphTexts = {
		left: await ensureMigratedGlyphTextFile(
			paths,
			"left",
			legacyInlineGlyphSeed(legacyPromptBorder, "left", DEFAULT_LEFT_GLYPH_FRAME),
		),
		right: await ensureMigratedGlyphTextFile(
			paths,
			"right",
			legacyInlineGlyphSeed(legacyPromptBorder, "right", ""),
		),
		status: await ensureMigratedGlyphTextFile(
			paths,
			"status",
			legacyInlineGlyphSeed(legacyPromptBorder, "status", ""),
		),
		activity: await ensureMigratedGlyphTextFile(
			paths,
			"activity",
			legacyInlineGlyphSeed(legacyPromptBorder, "activity", ""),
		),
	};
	const persisted = await buildPersistedPromptBorderConfig(paths, legacyRaw, glyphTexts);
	await writeJsonAtomically(paths.configPath, persisted.merged);
	return persisted;
}

async function readPromptBorderConfigFromRaw(
	paths: ResolvedPromptBorderConfigPaths,
	raw: unknown,
): Promise<PromptBorderConfig> {
	const [leftText, rightText, statusText, activityText] = await Promise.all([
		readGlyphTextFile(paths.configPath, "left"),
		readGlyphTextFile(paths.configPath, "right"),
		readGlyphTextFile(paths.configPath, "status"),
		readGlyphTextFile(paths.configPath, "activity"),
	]);
	const glyphTexts: Partial<Record<PromptBorderGlyphSlot, string>> = {};
	if (leftText !== undefined) glyphTexts.left = leftText;
	if (rightText !== undefined) glyphTexts.right = rightText;
	if (statusText !== undefined) glyphTexts.status = statusText;
	if (activityText !== undefined) glyphTexts.activity = activityText;
	const contextRail = normalizeContextRailConfig(isRecord(raw) ? raw.contextRail : undefined);
	const [contextRailLabelText, contextRailPointerText] = await Promise.all([
		readContextRailLabelText(contextRail),
		readContextRailPointerText(contextRail),
	]);
	return normalizePromptBorderConfig(
		raw,
		glyphTexts,
		parseContextRailGlyphAsset(contextRailLabelText ?? ""),
		parseContextRailGlyphAsset(contextRailPointerText ?? ""),
	);
}

export async function readPromptBorderConfig(input: PromptBorderConfigPathInput = CONFIG_PATH): Promise<PromptBorderConfig> {
	const paths = resolveConfigPaths(input);
	if (paths.root) {
		const root = readCodesookOmpConfig(paths.configPath);
		if (!root.exists || !root.valid) {
			const persisted = await ensureRootPersistedPromptBorderConfig(paths);
			if (persisted !== undefined) {
				didReadInvalidConfig = false;
				return persisted.config;
			}
			didReadInvalidConfig = root.exists;
			if (root.exists) lastInvalidConfigPath = paths.configPath;
			return DEFAULT_PROMPT_BORDER_CONFIG;
		}
		const display = root.value.display;
		if (
			!Object.prototype.hasOwnProperty.call(display, "promptBorder") ||
			!Object.prototype.hasOwnProperty.call(display, "contextRail")
		) {
			const persisted = await ensureRootPersistedPromptBorderConfig(paths);
			if (persisted !== undefined) {
				didReadInvalidConfig = false;
				return persisted.config;
			}
		}
		didReadInvalidConfig = false;
		return readPromptBorderConfigFromRaw(paths, promptBorderSections(root.value));
	}

	const file = Bun.file(paths.configPath);
	if (!(await file.exists())) {
		didReadInvalidConfig = false;
		return DEFAULT_PROMPT_BORDER_CONFIG;
	}
	const parsed = parsePromptBorderConfigJson(await file.text());
	if (parsed.invalid || !isRecord(parsed.json)) {
		didReadInvalidConfig = true;
		lastInvalidConfigPath = paths.configPath;
		return DEFAULT_PROMPT_BORDER_CONFIG;
	}
	didReadInvalidConfig = false;
	return readPromptBorderConfigFromRaw(paths, parsed.json);
}

export async function ensurePromptBorderConfigFile(input: PromptBorderConfigPathInput = CONFIG_PATH): Promise<PromptBorderConfig> {
	const persisted = await ensurePersistedPromptBorderConfig(input);
	if (persisted === undefined) {
		didReadInvalidConfig = true;
		lastInvalidConfigPath = resolveConfigPaths(input).configPath;
		return DEFAULT_PROMPT_BORDER_CONFIG;
	}
	didReadInvalidConfig = false;
	return readPromptBorderConfig(input);
}

export async function writePromptBorderConfig(
	config: PromptBorderConfig,
	input: PromptBorderConfigPathInput = CONFIG_PATH,
): Promise<PromptBorderConfig> {
	const paths = resolveConfigPaths(input);
	const persisted = await ensurePersistedPromptBorderConfig(input);
	if (persisted === undefined) {
		didReadInvalidConfig = true;
		lastInvalidConfigPath = paths.configPath;
		return DEFAULT_PROMPT_BORDER_CONFIG;
	}
	const next = normalizePromptBorderConfig(
		{
			promptBorder: toPromptBorderJson(config),
			contextRail: toContextRailJson(config.contextRail),
		},
		persisted.glyphTexts,
		parseContextRailGlyphAsset(persisted.contextRailLabelText ?? ""),
		parseContextRailGlyphAsset(persisted.contextRailPointerText ?? ""),
	);
	if (paths.root) {
		updateCodesookOmpConfig(root => {
			root.display.promptBorder = toPromptBorderJson(next);
			root.display.contextRail = toContextRailJson(next.contextRail);
		}, paths.configPath);
	} else {
		await writeJsonAtomically(paths.configPath, persistedConfigJson(next));
	}
	didReadInvalidConfig = false;
	return next;
}

export async function writePromptBorderConfigSelection(
	state: PromptBorderState,
	input: PromptBorderConfigPathInput = CONFIG_PATH,
): Promise<PromptBorderConfig> {
	const current = await ensurePromptBorderConfigFile(input);
	return writePromptBorderConfig(
		{
			...current,
			style: state.style,
			layout: state.layout,
		},
		input,
	);
}

function mergeContextRailConfigUpdate(
	current: ContextRailConfig,
	update: ContextRailConfigUpdate,
): Record<string, unknown> {
	const merged: Record<string, unknown> = { ...current };
	for (const [key, value] of Object.entries(update)) {
		if (key === "pointer" && typeof value === "string" && isRecord(merged.pointer)) {
			merged.pointer = { ...(merged.pointer as Record<string, unknown>), visibility: value };
		} else if (
			((CONTEXT_RAIL_ROLES as readonly string[]).includes(key) || key === "custom") &&
			isRecord(value) &&
			isRecord(merged[key])
		) {
			merged[key] = { ...(merged[key] as Record<string, unknown>), ...value };
		} else {
			merged[key] = value;
		}
	}
	return merged;
}

export async function writeContextRailConfigSelection(
	update: ContextRailConfigUpdate,
	input: PromptBorderConfigPathInput = CONFIG_PATH,
): Promise<PromptBorderConfig> {
	const current = await ensurePromptBorderConfigFile(input);
	const nextContextRail = normalizeContextRailConfig(mergeContextRailConfigUpdate(current.contextRail, update));
	return writePromptBorderConfig({ ...current, contextRail: nextContextRail }, input);
}

export type SpinnerGlyphFrameOverride = {
	frames: readonly string[];
	frameMs: number;
};
export type SpinnerGlyphFrameOverrides = Partial<Record<SpinnerType, SpinnerGlyphFrameOverride>>;

export function getPromptBorderArgumentCompletions(argumentPrefix: string): AutocompleteItem[] | null {
	const normalized = argumentPrefix.toLowerCase();
	const hasTrailingSpace = /\s$/u.test(normalized);
	const parts = normalized.trim().split(/\s+/u).filter(Boolean);
	const tokenPrefix = hasTrailingSpace ? "" : (parts.at(-1) ?? "");
	const complete = (value: string): AutocompleteItem => ({ value, label: value });
	if (parts.length === 0) return PRIMARY_COMMAND_OPTIONS.map(complete);
	if (parts.length === 1 && !hasTrailingSpace) {
		return PRIMARY_COMMAND_OPTIONS.filter(option => option.startsWith(tokenPrefix)).map(complete);
	}
	const first = parts[0]!;
	if (first === "layout" && parts.length <= 2) {
		return LAYOUT_NAMES.filter(layout => layout.startsWith(tokenPrefix)).map(layout => ({
			value: `layout ${layout}`,
			label: layout,
		}));
	}
	if (isBorderStyleName(first) && parts.length <= 2) {
		return LAYOUT_NAMES.filter(layout => layout.startsWith(tokenPrefix)).map(layout => ({
			value: `${first} ${layout}`,
			label: layout,
		}));
	}
	if (first === "rail" && parts.length <= 2) {
		return ["toggle"].filter(value => value.startsWith(tokenPrefix)).map(value => ({ value: `rail ${value}`, label: value }));
	}
	if (first === "glyphs" && parts.length <= 3) {
		if (parts.length === 1) return [{ value: "glyphs debug", label: "debug" }];
		if (parts.length === 2 && parts[1] !== "debug") {
			if ("debug".startsWith(tokenPrefix)) return [{ value: "glyphs debug", label: "debug" }];
			return [];
		}
		if (parts.length === 2) {
			return LOADING_GLYPH_DEBUG_ACTIONS.map(action => ({
				value: `glyphs debug ${action}`,
				label: action,
			}));
		}
		return LOADING_GLYPH_DEBUG_ACTIONS.filter(action => action.startsWith(tokenPrefix)).map(action => ({
			value: `glyphs debug ${action}`,
			label: action,
		}));
	}
	return null;
}

export type ContextRailAction =
	| { kind: "status" }
	| { kind: "toggle" }
	| { kind: "set"; update: ContextRailConfigUpdate }
	| { kind: "init"; target: "glyphs" }
	| { kind: "invalid" };

const CONTEXT_RAIL_ROOT_OPTIONS = ["on", "off", "toggle", "status", "init", "placement", "visibility", "pointer", "labels", "label-glyph", "position"] as const;

function isContextRailPlacement(value: string): value is ContextRailPlacement {
	return (CONTEXT_RAIL_PLACEMENTS as readonly string[]).includes(value);
}

function isContextRailVisibility(value: string): value is ContextRailVisibility {
	return (CONTEXT_RAIL_VISIBILITIES as readonly string[]).includes(value);
}

function isContextRailPointer(value: string): value is ContextRailPointer {
	return (CONTEXT_RAIL_POINTERS as readonly string[]).includes(value);
}

function isContextRailLabels(value: string): value is ContextRailLabels {
	return (CONTEXT_RAIL_LABELS as readonly string[]).includes(value);
}

function isContextRailLabelPosition(value: string): value is ContextRailLabelPosition {
	return (CONTEXT_RAIL_POSITIONS as readonly string[]).includes(value);
}
function isContextRailLabelGlyphVisibility(value: string): value is (typeof CONTEXT_RAIL_LABEL_GLYPH_VISIBILITIES)[number] {
	return (CONTEXT_RAIL_LABEL_GLYPH_VISIBILITIES as readonly string[]).includes(value);
}

export function getContextRailArgumentCompletions(argumentPrefix: string): AutocompleteItem[] | null {
	const normalized = argumentPrefix.toLowerCase();
	const hasTrailingSpace = /\s$/u.test(normalized);
	const parts = normalized.trim().split(/\s+/u).filter(Boolean);
	const tokenPrefix = hasTrailingSpace ? "" : (parts.at(-1) ?? "");
	const complete = (value: string): AutocompleteItem => ({ value, label: value });
	if (parts.length === 0) return CONTEXT_RAIL_ROOT_OPTIONS.map(complete);
	if (parts.length === 1 && !hasTrailingSpace) {
		return CONTEXT_RAIL_ROOT_OPTIONS.filter(option => option.startsWith(tokenPrefix)).map(complete);
	}
	if (parts.length === 1 || (parts.length === 2 && !hasTrailingSpace)) {
		const options =
			parts[0] === "placement"
				? CONTEXT_RAIL_PLACEMENTS
				: parts[0] === "visibility"
					? CONTEXT_RAIL_VISIBILITIES
					: parts[0] === "pointer"
						? CONTEXT_RAIL_POINTERS
						: parts[0] === "labels"
							? CONTEXT_RAIL_LABELS
							: parts[0] === "label-glyph"
								? CONTEXT_RAIL_LABEL_GLYPH_VISIBILITIES
								: parts[0] === "position"
									? CONTEXT_RAIL_POSITIONS
									: parts[0] === "init"
										? ["glyphs"]
										: [];
		return options
			.filter(option => option.startsWith(tokenPrefix))
			.map(option => ({ value: `${parts[0]} ${option}`, label: option }));
	}
	return null;
}

export function parseContextRailArgs(args: string): ContextRailAction {
	const parts = args.trim().toLowerCase().split(/\s+/u).filter(Boolean);
	if (parts.length === 0 || (parts.length === 1 && parts[0] === "status")) return { kind: "status" };
	if (parts.length === 1 && parts[0] === "toggle") return { kind: "toggle" };
	if (parts.length === 1 && parts[0] === "on") return { kind: "set", update: { enabled: true } };
	if (parts.length === 1 && parts[0] === "off") return { kind: "set", update: { enabled: false } };
	if (parts.length === 1 && parts[0] === "init") return { kind: "init", target: "glyphs" };
	if (parts.length === 2 && parts[0] === "init" && parts[1] === "glyphs") return { kind: "init", target: "glyphs" };
	if (parts.length !== 2) return { kind: "invalid" };
	const value = parts[1]!;
	if (parts[0] === "placement" && isContextRailPlacement(value)) return { kind: "set", update: { placement: value } };
	if (parts[0] === "visibility" && isContextRailVisibility(value)) return { kind: "set", update: { visibility: value } };
	if (parts[0] === "pointer" && isContextRailPointer(value)) return { kind: "set", update: { pointer: value } };
	if (parts[0] === "labels" && isContextRailLabels(value)) return { kind: "set", update: { labels: value } };
	if (parts[0] === "position" && isContextRailLabelPosition(value)) return { kind: "set", update: { labelPosition: value } };
	if (parts[0] === "label-glyph" && isContextRailLabelGlyphVisibility(value)) {
		return { kind: "set", update: { showLabelGlyph: value === "on" } };
	}
	return { kind: "invalid" };
}

export function getPromptLoadingGlyphArgumentCompletions(argumentPrefix: string): AutocompleteItem[] | null {
	const normalized = argumentPrefix.toLowerCase();
	const hasTrailingSpace = /\s$/.test(normalized);
	const parts = normalized.trim().split(/\s+/u).filter(Boolean);
	const tokenPrefix = hasTrailingSpace ? "" : (parts.at(-1) ?? "");
	if (parts.length === 0) return [{ value: "debug", label: "debug" }];
	if (parts.length === 1) {
		if (parts[0] === "debug") {
			return LOADING_GLYPH_DEBUG_ACTIONS.map(action => ({ value: `debug ${action}`, label: action }));
		}
		if (!hasTrailingSpace) {
			return LOADING_GLYPH_DEBUG_ROOT_OPTIONS
				.filter(option => option.startsWith(tokenPrefix))
				.map(option => ({ value: option, label: option }));
		}
	}
	if (parts[0] === "debug" && parts.length === 2 && !hasTrailingSpace) {
		return LOADING_GLYPH_DEBUG_ACTIONS
			.filter(action => action.startsWith(tokenPrefix))
			.map(action => ({ value: `debug ${action}`, label: action }));
	}
	return null;
}

export function parsePromptLoadingGlyphArgs(args: string): PromptLoadingGlyphDebugAction {
	const parts = args.trim().toLowerCase().split(/\s+/u).filter(Boolean);
	if (parts.length === 2 && parts[0] === "debug" && parts[1] === "frames") return { kind: "frames" };
	if (parts.length === 2 && parts[0] === "debug" && parts[1] === "demo") return { kind: "demo" };
	if (parts.length === 2 && parts[0] === "debug" && parts[1] === "on") return { kind: "on" };
	if (parts.length === 2 && parts[0] === "debug" && parts[1] === "off") return { kind: "off" };
	return { kind: "invalid" };
}
export function parsePromptBorderArgs(args: string, current: PromptBorderState): PromptBorderAction {
	const parts = args.trim().toLowerCase().split(/\s+/u).filter(Boolean);
	if (parts.length === 1 && parts[0] === "status") return { kind: "status" };
	if (parts.length === 1 && parts[0] === "reset") return { kind: "reset" };
	if (parts.length === 2 && parts[0] === "rail" && parts[1] === "toggle") return { kind: "rail-toggle" };
	if (parts.length === 3 && parts[0] === "glyphs" && parts[1] === "debug") {
		const action = parts[2];
		if ((LOADING_GLYPH_DEBUG_ACTIONS as readonly string[]).includes(action!)) {
			return { kind: "glyph-debug", action: action as (typeof LOADING_GLYPH_DEBUG_ACTIONS)[number] };
		}
		return { kind: "invalid" };
	}
	if (parts[0] === "layout") {
		if (parts.length !== 2 || !isBorderLayoutName(parts[1]!)) return { kind: "invalid" };
		return { kind: "apply", state: { ...current, layout: parts[1]! } };
	}
	if (!isBorderStyleName(parts[0]!)) return { kind: "invalid" };
	if (parts.length === 1) return { kind: "apply", state: { ...current, style: parts[0]! } };
	if (parts.length === 2 && isBorderLayoutName(parts[1]!)) {
		return { kind: "apply", state: { style: parts[0]!, layout: parts[1]! } };
	}
	return { kind: "invalid" };
}

const PROMPT_BORDER_SHAPE_ID = "prompt-border";

function promptBorderShapeId(state: PromptBorderState): string {
	return `${PROMPT_BORDER_SHAPE_ID}-${state.style}-${state.layout}`;
}

function createPromptBorderShape(state: PromptBorderState): ComposerShape & { readonly label: string } {
	const glyphs = borderStyles[state.style];
	const sideBorders = state.layout !== "top-bottom";
	const hasTop = state.layout === "full" || state.layout === "top-bottom" || state.layout === "default";
	const hasBottom = state.layout === "full" || state.layout === "bottom" || state.layout === "top-bottom";
	return {
		id: promptBorderShapeId(state),
		label: `Prompt Border: ${state.style} ${state.layout}`,
		description: "Prompt Border chrome with the host-owned editor",
		statusAttachment: hasTop ? "top-border" : "top-band",
		sideBorders,
		paddingX: 1,
		sideWidth: paddingX => (sideBorders ? paddingX + 1 : 0),
		top(cx) {
			const status = cx.status;
			if (!hasTop) return status?.content;
			const fill = Math.max(0, cx.width - 4);
			const left = cx.border(`${glyphs.topLeft}${glyphs.horizontal}`);
			const right = cx.border(`${glyphs.horizontal}${glyphs.topRight}`);
			if (!status) return left + cx.border(glyphs.horizontal.repeat(fill)) + right;
			const content = status.width <= fill ? status.content : truncateToWidth(status.content, Math.max(0, fill - 1));
			const used = status.width <= fill ? status.width : visibleWidth(content);
			return left + content + cx.border(glyphs.horizontal.repeat(Math.max(0, fill - used))) + right;
		},
		bottom: hasBottom
			? cx => cx.border(`${glyphs.bottomLeft}${glyphs.horizontal.repeat(Math.max(0, cx.width - 2))}${glyphs.bottomRight}`)
			: undefined,
		row(cx) {
			const rail = activeContextRailRuntime;
			const railWidth = Math.max(0, cx.width - (sideBorders ? 2 * (cx.paddingX + 1) : 2));
			const railRows =
				cx.first && rail?.config.placement === "inside" && contextRailVisible(rail)
					? (refreshContextRailUsage(rail),
						renderContextRailRows(
							railWidth,
							rail.palette(glyphs.horizontal),
							rail.usage,
							rail.boundaries,
							contextRailRenderOptions(rail),
						).map(row =>
							sideBorders
								? cx.border(`${glyphs.vertical}${" ".repeat(cx.paddingX)}`) +
									row +
									cx.border(`${" ".repeat(cx.paddingX)}${glyphs.vertical}`)
								: ` ${row} `,
						))
					: [];
			const text = `${cx.gutter ? cx.border(cx.gutter) : ""}${cx.text}${cx.pad}`;
			const content = sideBorders
				? cx.border(`${glyphs.vertical}${" ".repeat(cx.paddingX)}`) +
					text +
					cx.border(`${" ".repeat(Math.max(0, cx.paddingX - cx.overflow))}${glyphs.vertical}`)
				: text;
			return railRows.length === 0 ? [content] : { rows: [...railRows, content], textRow: railRows.length };
		},
	};
}

function registerPromptBorderShapes(pi: ExtensionAPI): void {
	for (const style of STYLE_NAMES) {
		for (const layout of LAYOUT_NAMES) {
			pi.registerComposerShape(createPromptBorderShape({ style, layout }));
		}
	}
}

function applyPromptBorderShape(ctx: { ui: ExtensionUIContext }, state: PromptBorderState): void {
	ctx.ui.composer?.setShape(promptBorderShapeId(state));
}

function restorePromptBorderShape(ctx: { ui: ExtensionUIContext }): void {
	ctx.ui.composer?.setShape(undefined);
}

function refreshContextRailUsage(runtime: ContextRailRuntime): void {
	updateContextRailState(runtime, runtime.getContextUsage?.());
}

function refreshContextRail(ctx: {
	hasUI: boolean;
	getContextUsage?: () => ContextRailUsage | undefined;
}): void {
	if (!ctx.hasUI || activeContextRailRuntime === undefined) return;
	activeContextRailRuntime.getContextUsage = ctx.getContextUsage?.bind(ctx);
	refreshContextRailUsage(activeContextRailRuntime);
}

function disposeContextRailRuntime(): void {
	if (activeContextRailRuntime === undefined) return;
	clearTimeout(activeContextRailRuntime.compactTimer);
	activeContextRailRuntime.compactTimer = undefined;
	clearContextRailRoleTimers(activeContextRailRuntime);
	activeContextRailRuntime.roleFrames = emptyContextRailRoleFrames();
	activeContextRailRuntime.labelGlyphFrame = 0;
	activeContextRailRuntime.pointerGlyphFrame = 0;
	activeContextRailRuntime.requestRender = undefined;
	activeContextRailRuntime = undefined;
}

function formatContextRailStatus(runtime: ContextRailRuntime): string {
	const usage = runtime.usage;
	const usageText =
		usage !== undefined && Number.isFinite(usage.percent)
			? `${usage.percent.toFixed(1)}%/${usage.contextWindow.toLocaleString()}`
			: "unknown";
	return `Context Rail: ${runtime.config.enabled ? "on" : "off"} · ${runtime.config.mode} · ${runtime.config.placement} · ${runtime.config.visibility} · pointer ${runtime.config.pointer.visibility} · label-position ${runtime.config.labelPosition} · label-glyph ${runtime.config.showLabelGlyph === false ? "off" : "on"} · ${usageText}`;
}

async function initializeContextRailGlyphs(
	ctx: { hasUI: boolean; ui: ExtensionUIContext },
	configPath: string,
): Promise<void> {
	const contextRail = activeConfig.contextRail;
	const files = [
		{
			path: getContextRailLabelPath(contextRail),
			content: `${resolveContextRailFallback(ctx.ui.theme)}\n`,
		},
		{
			path: getContextRailRolePath(contextRail, "pointer"),
			content: `${resolveContextRailPointerFallback(ctx.ui.theme)}\n`,
		},
	];
	const created: string[] = [];
	const overwritten: string[] = [];
	const skipped: string[] = [];
	const failed: string[] = [];
	for (const file of files) {
		try {
			await mkdir(path.dirname(file.path), { recursive: true });
			const exists = await Bun.file(file.path).exists();
			if (exists) {
				const overwrite = await ctx.ui.confirm(
					"Overwrite Context Rail glyph file?",
					`${file.path} already exists. Overwrite it?`,
				);
				if (!overwrite) {
					skipped.push(file.path);
					continue;
				}
			}
			await Bun.write(file.path, file.content);
			(exists ? overwritten : created).push(file.path);
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			failed.push(`${file.path}: ${message}`);
		}
	}

	const summary = [
		"Context Rail glyph initialization:",
		created.length > 0 ? `Created: ${created.join(", ")}` : "",
		overwritten.length > 0 ? `Overwritten: ${overwritten.join(", ")}` : "",
		skipped.length > 0 ? `Skipped: ${skipped.join(", ")}` : "",
		failed.length > 0 ? `Failed: ${failed.join(", ")}` : "",
	]
		.filter(Boolean)
		.join("\n");
	ctx.ui.notify(summary, failed.length > 0 ? "error" : skipped.length > 0 ? "warning" : "info");
	if (created.length === 0 && overwritten.length === 0) return;

	activeConfig = await ensurePromptBorderConfigFile(configPath);
	if (activeContextRailRuntime !== undefined) {
		replaceContextRailConfig(
			activeContextRailRuntime,
			activeConfig.contextRail,
			await loadContextRailRoleAssets(activeConfig.contextRail),
		);
		mountContextRailWidget(ctx);
		activeContextRailRuntime.requestRender?.();
	}
}

async function persistContextRailUpdate(
	ctx: { hasUI: boolean; ui: ExtensionUIContext },
	update: ContextRailConfigUpdate,
	configPath: string,
): Promise<void> {
	activeConfig = await writeContextRailConfigSelection(update, configPath);
	if (activeContextRailRuntime !== undefined) {
		replaceContextRailConfig(
			activeContextRailRuntime,
			activeConfig.contextRail,
			await loadContextRailRoleAssets(activeConfig.contextRail),
		);
		if (update.enabled === true || update.visibility !== undefined) activeContextRailRuntime.toggledVisible = true;
		mountContextRailWidget(ctx);
		activeContextRailRuntime.requestRender?.();
	}
}



async function initializeMissingPromptBorderAssets(input: PromptBorderConfigPathInput, ctx: { ui: ExtensionUIContext }): Promise<void> {
	if (!(await ctx.ui.confirm("Initialize Prompt Border assets?", "Create only missing Prompt Border glyph files?"))) return;
	const paths = resolveConfigPaths(input);
	const seeds: Record<PromptBorderGlyphSlot, string> = {
		left: DEFAULT_LEFT_GLYPH_FRAME,
		right: "",
		status: "",
		activity: "",
	};
	const created: string[] = [];
	for (const slot of ["left", "right", "status", "activity"] as const) {
		const filePath = getGlyphTextPath(paths.configPath, slot);
		await mkdir(path.dirname(filePath), { recursive: true });
		if (await Bun.file(filePath).exists()) continue;
		const seed = seeds[slot];
		await Bun.write(filePath, seed.length > 0 && !seed.endsWith("\n") ? `${seed}\n` : seed);
		created.push(filePath);
	}
	ctx.ui.notify(
		created.length > 0 ? `Initialized missing Prompt Border assets:\n${created.join("\n")}` : "Prompt Border assets already exist",
		"info",
	);
}

async function initializeMissingContextRailAssets(
	config: PromptBorderConfig,
	ctx: { ui: ExtensionUIContext },
): Promise<void> {
	if (!(await ctx.ui.confirm("Initialize Context Rail assets?", "Create only missing Context Rail glyph files?"))) return;
	const rail = config.contextRail;
	const roleFallbacks = resolveContextRailRoleFallbacks(ctx.ui.theme);
	const files: Array<{ path: string; content: string }> = [
		{ path: getContextRailLabelPath(rail), content: `${resolveContextRailFallback(ctx.ui.theme)}\n` },
		{ path: getContextRailPointerPath(rail), content: `${resolveContextRailPointerFallback(ctx.ui.theme)}\n` },
		...CONTEXT_RAIL_ROLES.map(role => ({
			path: getContextRailRolePath(rail, role),
			content: `${roleFallbacks[role]}\n`,
		})),
	];
	const created: string[] = [];
	for (const file of files) {
		await mkdir(path.dirname(file.path), { recursive: true });
		if (await Bun.file(file.path).exists()) continue;
		await Bun.write(file.path, file.content);
		created.push(file.path);
	}
	ctx.ui.notify(
		created.length > 0 ? `Initialized missing Context Rail assets:\n${created.join("\n")}` : "Context Rail assets already exist",
		"info",
	);
}

type PromptBorderLiveContext = {
	hasUI: boolean;
	ui: ExtensionUIContext;
	getContextUsage?: () => ContextRailUsage | undefined;
};

function effectiveContextRailConfig(config: PromptBorderConfig): ContextRailConfig {
	if (sessionRailEnabledOverride === undefined) return structuredClone(config.contextRail);
	return { ...structuredClone(config.contextRail), enabled: sessionRailEnabledOverride };
}

async function rebuildPromptBorderRuntime(
	ctx: PromptBorderLiveContext,
	input: PromptBorderConfigPathInput,
	isCurrent?: () => boolean,
): Promise<void> {
	const config = activeConfig;
	const border = {
		style: sessionStyleOverride ?? config.style,
		layout: sessionLayoutOverride ?? config.layout,
	};
	const railConfig = effectiveContextRailConfig(config);
	const roleAssets = await loadContextRailRoleAssets(railConfig);
	if (isCurrent && !isCurrent()) return;
	activeBorder = border;
	// Spinner frames stay persisted; OMP 19.4 exposes no extension spinner hook.
	if (activeContextRailRuntime === undefined) {
		activeContextRailRuntime = createContextRailRuntime(
			railConfig,
			horizontal => createContextRailPalette(ctx.ui.theme, horizontal),
			resolveContextRailFallback(ctx.ui.theme),
			resolveContextRailPointerFallback(ctx.ui.theme),
			roleAssets,
			resolveContextRailRoleFallbacks(ctx.ui.theme),
		);
	} else {
		replaceContextRailConfig(activeContextRailRuntime, railConfig, roleAssets);
	}
	refreshContextRail(ctx);
	mountContextRailWidget(ctx);
	if (builtInEditorOverride) restorePromptBorderShape(ctx);
	else applyPromptBorderShape(ctx, activeBorder);
}

function tearDownPromptBorderRuntime(ctx: PromptBorderLiveContext): void {
	restorePromptBorderShape(ctx);
	if (ctx.hasUI) {
		ctx.ui.setWidget?.(CONTEXT_RAIL_WIDGET_KEY, undefined);
		clearPromptLoadingGlyphDebugUi(ctx);
		// Preserve host-owned attachments; clear only this extension's temporary working-message preview.
	}
	disposeContextRailRuntime();
}

async function activatePromptBorderSession(ctx: PromptBorderLiveContext, input: PromptBorderConfigPathInput): Promise<void> {
	tearDownPromptBorderRuntime(ctx);
	sessionStyleOverride = undefined;
	sessionLayoutOverride = undefined;
	sessionRailEnabledOverride = undefined;
	builtInEditorOverride = false;
	activeConfig = await ensurePromptBorderConfigFile(input);
	notifyInvalidConfig(ctx);
	if (!ctx.hasUI) return;
	await rebuildPromptBorderRuntime(ctx, input);
}

async function showPromptBorderStatus(
	ctx: { hasUI: boolean; ui: ExtensionUIContext },
	input: PromptBorderConfigPathInput,
): Promise<void> {
	if (!ctx.hasUI || typeof ctx.ui.custom !== "function") {
		const config = await readPromptBorderConfig(input);
		ctx.ui.notify(formatPromptBorderStatus(config, input), "info");
		return;
	}
	await ctx.ui.custom<void>(
		(ui, theme, _keybindings, done) => {
			let body = "Loading…";
			let closed = false;
			void readPromptBorderConfig(input)
				.then(config => {
					if (closed) return;
					body = formatPromptBorderStatus(config, input);
					if (didReadInvalidConfig) body += `\nError: Invalid config at ${lastInvalidConfigPath}; using defaults.`;
					ui.requestRender();
				})
				.catch(error => {
					if (closed) return;
					body = `Error: ${error instanceof Error ? error.message : String(error)}`;
					ui.requestRender();
				});
			return {
				render(width: number): readonly string[] {
					return [
						theme.fg("accent", "Prompt Border Status"),
						...body.split("\n").map(line => truncateToWidth(line, width)),
						"",
						theme.fg("dim", "Enter/Esc close"),
					];
				},
				handleInput(data: string): void {
					const key = decodeKey(data, { kitty: false, backspaceIsCtrl: false });
					if (data === "\r" || data === "\n" || key?.id === "enter" || key?.id === "escape") {
						closed = true;
						done(undefined);
					}
				},
			};
		},
		{ overlay: true },
	);
}

function formatPromptBorderStatus(config: PromptBorderConfig, input: PromptBorderConfigPathInput): string {
	const paths = resolveConfigPaths(input);
	const rail = activeContextRailRuntime?.config ?? config.contextRail;
	const assetPaths = (["left", "right", "status", "activity"] as const).map(slot => getGlyphTextPath(paths.configPath, slot));
	const rolePaths = CONTEXT_RAIL_ROLES.map(role => getContextRailRolePath(rail, role));
	return [
		`Prompt Border: ${activeBorder.style} ${activeBorder.layout} (persisted ${config.style} ${config.layout})`,
		`Session overrides: style=${sessionStyleOverride ?? "none"} layout=${sessionLayoutOverride ?? "none"} editor=${builtInEditorOverride ? "builtin" : "custom"}`,
		`Context Rail: ${rail.enabled ? "enabled" : "disabled"} ${rail.placement}/${rail.visibility}/${rail.mode}`,
		`Config: ${paths.configPath}`,
		`Prompt Border assets: ${assetPaths.join(", ")}`,
		`Context Rail assets: ${expandHome(rail.glyphDirectory)} (${rolePaths.join(", ")})`,
	].join("\n");
}


export default function promptBorderStyle(pi: ExtensionAPI, configPath: PromptBorderConfigPathInput = CONFIG_PATH): void {
	registerPromptBorderShapes(pi);
	pi.setLabel("Prompt Border Style");
	const rootConfig = resolveConfigPaths(configPath).root;
	let activeLiveContext: PromptBorderLiveContext | undefined;
	let configReloadVersion = 0;
	if (rootConfig) {
		pi.events.on(CODESOOK_OMP_CONFIG_CHANGED, data => {
			if (
				!isRecord(data) ||
				!isCodesookOmpRecord(data.config) ||
				data.config.version !== 1 ||
				!isCodesookOmpRecord(data.config.display) ||
				!isCodesookOmpRecord(data.config.behavior)
			) {
				return;
			}
			const ctx = activeLiveContext;
			const version = ++configReloadVersion;
			void (async () => {
				const next = await readPromptBorderConfig(configPath);
				if (version !== configReloadVersion) return;
				activeConfig = next;
				if (!ctx?.hasUI) return;
				notifyInvalidConfig(ctx);
				await rebuildPromptBorderRuntime(ctx, configPath, () => version === configReloadVersion);
			})();
		});
	}

	const resetSession = async (_event: unknown, ctx: PromptBorderLiveContext): Promise<void> => {
		configReloadVersion++;
		activeLiveContext = ctx;
		await activatePromptBorderSession(ctx, configPath);
	};
	pi.on("session_start", resetSession);
	pi.on("session_switch", resetSession);
	pi.on("session_branch", resetSession);

	pi.on("context", (_event, ctx) => refreshContextRail(ctx));
	pi.on("message_update", (_event, ctx) => refreshContextRail(ctx));
	pi.on("message_end", (_event, ctx) => refreshContextRail(ctx));
	pi.on("turn_end", (_event, ctx) => refreshContextRail(ctx));
	pi.on("auto_compaction_start", (_event, ctx) => refreshContextRail(ctx));
	pi.on("auto_compaction_end", (_event, ctx) => refreshContextRail(ctx));
	pi.on("session_shutdown", (_event, ctx: PromptBorderLiveContext) => {
		activeLiveContext = undefined;
		configReloadVersion++;
		tearDownPromptBorderRuntime(ctx);
		sessionStyleOverride = undefined;
		sessionLayoutOverride = undefined;
		sessionRailEnabledOverride = undefined;
		builtInEditorOverride = false;
	});

	pi.registerCommand("prompt-border", {
		description: "Control prompt border and context rail",
		getArgumentCompletions: getPromptBorderArgumentCompletions,
		handler: async (args, ctx) => {
			const command = await resolvePromptBorderMenu(args, ctx);
			if (command === undefined || !ctx.hasUI) return;
			const action = parsePromptBorderArgs(command, activeBorder);
			if (action.kind === "status") {
				await showPromptBorderStatus(ctx, configPath);
				return;
			}
			activeConfig = await readPromptBorderConfig(configPath);
			notifyInvalidConfig(ctx);
			if (action.kind === "invalid") {
				ctx.ui.notify(USAGE, "warning");
				return;
			}
			if (action.kind === "reset") {
				sessionStyleOverride = undefined;
				sessionLayoutOverride = undefined;
				builtInEditorOverride = true;
				restorePromptBorderShape(ctx);
				activeBorder = { style: activeConfig.style, layout: activeConfig.layout };
				ctx.ui.notify("Prompt border reset for this session", "info");
				return;
			}
			if (action.kind === "rail-toggle") {
				const runtime = activeContextRailRuntime;
				if (runtime !== undefined && runtime.config.enabled && runtime.config.visibility === "toggle") {
					runtime.toggledVisible = !runtime.toggledVisible;
					mountContextRailWidget(ctx);
					runtime.requestRender?.();
					ctx.ui.notify(`Context Rail: ${runtime.toggledVisible ? "shown" : "hidden"}`, "info");
					return;
				}
				sessionRailEnabledOverride = !(runtime?.config.enabled ?? activeConfig.contextRail.enabled);
				await rebuildPromptBorderRuntime(ctx, configPath);
				ctx.ui.notify(`Context Rail: ${sessionRailEnabledOverride ? "enabled" : "disabled"} for this session`, "info");
				return;
			}
			if (action.kind === "glyph-debug") {
				if (action.action === "frames") {
					ctx.ui.notify(formatAllSpinnerFrameDebugReports(activeConfig), "info");
				} else if (action.action === "demo") {
					ctx.ui.notify(
						"Configured spinner frames are retained but cannot be animated through OMP 19.4's public extension API.",
						"warning",
					);
				} else if (action.action === "on") {
					promptLoadingGlyphDebugEnabledSessions.add(ctx.ui.setWorkingMessage);
					ctx.ui.setWorkingMessage(buildPromptLoadingGlyphDebugMessage(activeConfig));
					ctx.ui.notify("Prompt loading glyph debug enabled for this session", "info");
				} else {
					clearPromptLoadingGlyphDebugUi(ctx);
					ctx.ui.notify("Prompt loading glyph debug disabled", "info");
				}
				return;
			}
			if (action.state.style !== activeBorder.style) sessionStyleOverride = action.state.style;
			if (action.state.layout !== activeBorder.layout) sessionLayoutOverride = action.state.layout;
			builtInEditorOverride = false;
			activeBorder = {
				style: sessionStyleOverride ?? activeConfig.style,
				layout: sessionLayoutOverride ?? activeConfig.layout,
			};
			await rebuildPromptBorderRuntime(ctx, configPath);
			ctx.ui.notify(`Prompt border: ${activeBorder.style} ${activeBorder.layout} for this session`, "info");
		},
	});
}
