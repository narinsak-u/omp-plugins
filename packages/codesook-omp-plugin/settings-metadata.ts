import * as os from "node:os";
import * as path from "node:path";
import { parseFrameSequenceAsset } from "@codesook/omp-shared-display/client";
import { CODESOOK_OMP_CONFIG_PATH } from "@codesook/omp-shared-display/config-store";
import type { UnifiedSettingsDraft } from "./index.ts";

export const DISPLAY_STATES = ["off", "remote-blocked", "starting", "loading", "offline", "unavailable", "idle", "online", "compressed"] as const;
export type DisplayState = (typeof DISPLAY_STATES)[number];
export type HeadroomDisplayConfig = { visible: boolean; glyphDirectory: string; template: string; status: Record<DisplayState, string> };
export type HeadroomConfig = {
	enabled: boolean; baseUrl: string; allowRemote: boolean; autoStart: boolean; command: string;
	minContextTokens: number; minMessageChars: number; timeoutMs: number; proxyTokenFile: string;
	display: HeadroomDisplayConfig;
};
export const DEFAULT_GLYPHS: Record<DisplayState, string> = {
	off: "○", "remote-blocked": "⚠", starting: "⏳", loading: "⏳", offline: "○",
	unavailable: "⚠", idle: "○", online: "✓", compressed: "✓",
};
const DEFAULT_HEADROOM_TEMPLATES: Record<DisplayState, string> = {
	off: "{glyph} Headroom off", "remote-blocked": "{glyph} Headroom remote blocked",
	starting: "{glyph} Headroom starting", loading: "{glyph} Headroom loading",
	offline: "{glyph} Headroom not running", unavailable: "{glyph} Headroom unavailable ({reason})",
	idle: "{glyph} Headroom idle", online: "{glyph} Headroom", compressed: "{glyph} Headroom {tokensSaved} saved",
};
export const HEADROOM_PROXY_TOKEN_FILE = path.join(os.homedir(), ".config", "codesook-omp", "headroom", "proxy-token");
const DEFAULT_HEADROOM_DISPLAY: HeadroomDisplayConfig = {
	visible: true, glyphDirectory: "~/.config/codesook-omp/headroom", template: "{status}", status: { ...DEFAULT_HEADROOM_TEMPLATES },
};
const DEFAULT_HEADROOM: HeadroomConfig = {
	enabled: true, baseUrl: "http://127.0.0.1:8788", allowRemote: false, autoStart: false, command: "headroom",
	minContextTokens: 8000, minMessageChars: 1000, timeoutMs: 35000, proxyTokenFile: HEADROOM_PROXY_TOKEN_FILE,
	display: DEFAULT_HEADROOM_DISPLAY,
};
const HEADROOM_THEME_KEYS: Record<DisplayState, string> = {
	off: "status.disabled", "remote-blocked": "status.warning", starting: "status.pending", loading: "status.pending",
	offline: "status.aborted", idle: "status.shadowed", online: "status.success", compressed: "status.success", unavailable: "status.warning",
};
export function resolveSettingsThemeGlyph(theme: unknown, state: DisplayState): string {
	const symbol = theme && typeof theme === "object" ? (theme as Record<string, unknown>).symbol : undefined;
	if (typeof symbol === "function") {
		try {
			const glyph = symbol.call(theme, HEADROOM_THEME_KEYS[state]);
			if (typeof glyph === "string" && glyph.trim()) return glyph;
		} catch { /* use the static glyph */ }
	}
	return DEFAULT_GLYPHS[state];
}
function settingsRecord(value: unknown): Record<string, unknown> {
	return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function settingsString(value: unknown, fallback: string): string {
	return typeof value === "string" && value.trim() ? value.trim() : fallback;
}
function settingsBoolean(value: unknown, fallback: boolean): boolean {
	if (typeof value === "boolean") return value;
	if (typeof value === "string") {
		const normalized = value.trim().toLowerCase();
		if (["1", "true", "yes", "on"].includes(normalized)) return true;
		if (["0", "false", "no", "off"].includes(normalized)) return false;
	}
	return fallback;
}
function settingsUrl(value: unknown, fallback: string): string {
	const candidate = settingsString(value, "");
	try {
		const parsed = new URL(candidate);
		return ["http:", "https:"].includes(parsed.protocol) && parsed.hostname ? candidate.replace(/\/+$/u, "") : fallback;
	} catch {
		return fallback;
	}
}
function settingsInteger(value: unknown, fallback: number, min: number): number {
	const parsed = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value.trim()) : Number.NaN;
	return Number.isSafeInteger(parsed) && parsed >= min ? parsed : fallback;
}
function normalizeHeadroomDisplay(raw: unknown): HeadroomDisplayConfig {
	const source = settingsRecord(raw);
	const wrapped = settingsRecord(source.display);
	const root = Object.keys(wrapped).length ? wrapped : source;
	const legacySegments = settingsRecord(root.segments);
	const legacy = settingsRecord(legacySegments.headroom ?? root.headroom ?? root);
	const rawStatus = settingsRecord(legacy.status ?? legacy.templates ?? root.status);
	const status = { ...DEFAULT_HEADROOM_TEMPLATES };
	for (const state of DISPLAY_STATES) if (typeof rawStatus[state] === "string") status[state] = (rawStatus[state] as string).replaceAll("{icon}", "{glyph}");
	return {
		visible: typeof legacy.visible === "boolean" ? legacy.visible : true,
		glyphDirectory: settingsString(legacy.glyphDirectory, DEFAULT_HEADROOM_DISPLAY.glyphDirectory),
		template: typeof legacy.template === "string" ? legacy.template.replaceAll("{icon}", "{glyph}") : DEFAULT_HEADROOM_DISPLAY.template,
		status,
	};
}
export function normalizeSettingsHeadroom(raw: unknown): HeadroomConfig {
	const source = settingsRecord(raw);
	const rootBehavior = settingsRecord(source.behavior);
	const behavior = settingsRecord(rootBehavior.headroom ?? source);
	const rootDisplay = settingsRecord(source.display);
	const rawDisplay = settingsRecord(rootDisplay.headroom ?? source.display);
	return {
		enabled: settingsBoolean(behavior.enabled, DEFAULT_HEADROOM.enabled),
		baseUrl: settingsUrl(behavior.baseUrl ?? behavior.url, DEFAULT_HEADROOM.baseUrl),
		allowRemote: settingsBoolean(behavior.allowRemote, DEFAULT_HEADROOM.allowRemote),
		autoStart: false,
		command: settingsString(behavior.command, DEFAULT_HEADROOM.command),
		minContextTokens: settingsInteger(behavior.minContextTokens, DEFAULT_HEADROOM.minContextTokens, 0),
		minMessageChars: settingsInteger(behavior.minMessageChars, DEFAULT_HEADROOM.minMessageChars, 1),
		timeoutMs: settingsInteger(behavior.timeoutMs, DEFAULT_HEADROOM.timeoutMs, 100),
		proxyTokenFile: settingsString(behavior.proxyTokenFile, DEFAULT_HEADROOM.proxyTokenFile),
		display: normalizeHeadroomDisplay(behavior.display ?? rawDisplay),
	};
}
export type RtkConfig = { enabled: boolean; retentionDays: number; display: { visible: boolean; glyphDirectory: string; template: string } };
export function normalizeSettingsRtk(raw: unknown): RtkConfig {
	const source = settingsRecord(raw);
	const behavior = settingsRecord(settingsRecord(source.behavior).rtk);
	const display = settingsRecord(settingsRecord(source.display).rtk);
	return {
		enabled: typeof behavior.enabled === "boolean" ? behavior.enabled : true,
		retentionDays: typeof behavior.retentionDays === "number" && Number.isSafeInteger(behavior.retentionDays) && behavior.retentionDays >= 1 ? behavior.retentionDays : 7,
		display: {
			visible: typeof display.visible === "boolean" ? display.visible : true,
			glyphDirectory: settingsString(display.glyphDirectory, "~/.config/codesook-omp/rtk"),
			template: settingsString(display.template, "{glyph} rtk {tokensSaved} saved · {commands} cmds"),
		},
	};
}

export const CAVEMAN_MODES = ["off", "caveman", "ultracave", "megacave"] as const;
export const CAVEMAN_ACTIVE_MODES = ["caveman", "ultracave", "megacave"] as const;
export type CavemanMode = (typeof CAVEMAN_MODES)[number];
export type CavemanConfig = { defaultMode: CavemanMode; nativeVisible: boolean; display: { visible: boolean; template: string; glyphDirectory: string } };
export const CAVEMAN_DEFAULTS: CavemanConfig = {
	defaultMode: "caveman", nativeVisible: false,
	display: { visible: true, template: "{activity} {glyph} {mode}", glyphDirectory: "~/.config/codesook-omp/caveman/glyphs" },
};

export const PONYTAIL_RUNTIME_MODES = ["off", "lite", "full", "ultra"] as const;
export const PONYTAIL_MODES = [...PONYTAIL_RUNTIME_MODES, "review"] as const;
export type PonytailConfig = { defaultMode: (typeof PONYTAIL_RUNTIME_MODES)[number]; nativeVisible: boolean; display: { visible: boolean; template: string; glyphDirectory: string } };
export const PONYTAIL_DEFAULTS: PonytailConfig = {
	defaultMode: "full", nativeVisible: false,
	display: { visible: true, template: "{activity} {glyph} ponytail", glyphDirectory: "~/.config/codesook-omp/ponytail" },
};

export type BorderStyleName = "round" | "sharp" | "heavy" | "dashed" | "heavy-dashed" | "heavy-top" | "double" | "double-top" | "double-side" | "ascii" | "block" | "vertical" | "double-vertical" | "horizontal" | "double-horizontal";
export type BorderLayoutName = "full" | "bottom" | "sides" | "top-bottom" | "default";
export type ContextRailRole = "speculation" | "pointer" | "compaction" | "maximum";
export type ContextRailPlacement = "inside" | "above" | "below";
export type ContextRailVisibility = "always" | "toggle" | "collapse-while-typing";
export type ContextRailPointer = "auto" | "visible" | "hidden";
export type ContextRailMode = "compact" | "full" | "custom";
export type ContextRailLabels = "auto" | "bar-only" | "always";
export type ContextRailLabelPosition = "left" | "center" | "right";
export type ContextRailMeaningPlacement = "top" | "below" | "beside";
export type ContextRailRoleConfig = { framesFile: string; meaning: string };
export type ContextRailConfig = {
	enabled: boolean; placement: ContextRailPlacement; visibility: ContextRailVisibility;
	pointer: ContextRailRoleConfig & { visibility: ContextRailPointer }; labels: ContextRailLabels;
	labelPosition: ContextRailLabelPosition; showLabelGlyph?: boolean; glyphDirectory: string;
	labelGlyph: { frames: string[]; fps?: number }; pointerGlyph: { frames: string[]; fps?: number };
	mode: ContextRailMode; speculation: ContextRailRoleConfig; compaction: ContextRailRoleConfig; maximum: ContextRailRoleConfig;
	custom: { meaningPlacement: ContextRailMeaningPlacement; items: { role: ContextRailRole; template: string }[] };
};
export const CONTEXT_RAIL_ROLES = ["speculation", "pointer", "compaction", "maximum"] as const;
export const BORDER_STYLES: readonly BorderStyleName[] = ["round", "sharp", "heavy", "dashed", "heavy-dashed", "heavy-top", "double", "double-top", "double-side", "ascii", "block", "vertical", "double-vertical", "horizontal", "double-horizontal"];
export const BORDER_LAYOUTS: readonly BorderLayoutName[] = ["full", "bottom", "sides", "top-bottom", "default"];
const promptDirectory = path.join(os.homedir(), ".config", "codesook-omp", "prompt-border");
export const PROMPT_GLYPH_PATHS = {
	left: path.join(promptDirectory, "prompt-border-left-glyphs.txt"),
	right: path.join(promptDirectory, "prompt-border-right-glyphs.txt"),
	status: path.join(promptDirectory, "prompt-border-status-spinner-glyphs.txt"),
	activity: path.join(promptDirectory, "prompt-border-activity-spinner-glyphs.txt"),
} as const;
export function getGlyphTextPath(configPath: string, slot: keyof typeof PROMPT_GLYPH_PATHS): string {
	const base = configPath === CODESOOK_OMP_CONFIG_PATH ? promptDirectory : path.dirname(configPath);
	return path.join(base, path.basename(PROMPT_GLYPH_PATHS[slot]));
}

const DEFAULT_RAIL: ContextRailConfig = {
	enabled: true, placement: "inside", visibility: "always",
	pointer: { framesFile: "pointer.txt", visibility: "auto", meaning: "now" }, labels: "auto", labelPosition: "center", showLabelGlyph: true,
	glyphDirectory: "~/.config/codesook-omp/context-rail", labelGlyph: { frames: [] }, pointerGlyph: { frames: [] }, mode: "compact",
	speculation: { framesFile: "speculation.txt", meaning: "spec" }, compaction: { framesFile: "compaction.txt", meaning: "compact" }, maximum: { framesFile: "maximum.txt", meaning: "max" },
	custom: { meaningPlacement: "beside", items: [
		{ role: "speculation", template: "{frame} {text-meaning}" }, { role: "pointer", template: "{frame} {percent}" },
		{ role: "compaction", template: "{frame} {text-meaning}" }, { role: "maximum", template: "{frame} {window} {text-meaning}" },
	] },
};
const valid = <T extends string>(value: unknown, choices: readonly T[], fallback: T): T => typeof value === "string" && choices.includes(value as T) ? value as T : fallback;
const roleDefaults: Record<ContextRailRole, ContextRailRoleConfig> = {
	speculation: { framesFile: "speculation.txt", meaning: "spec" }, pointer: { framesFile: "pointer.txt", meaning: "now" },
	compaction: { framesFile: "compaction.txt", meaning: "compact" }, maximum: { framesFile: "maximum.txt", meaning: "max" },
};
function normalizeRailRole(raw: unknown, role: ContextRailRole): ContextRailRoleConfig {
	const source = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
	const defaults = roleDefaults[role];
	return {
		framesFile: typeof source.framesFile === "string" && source.framesFile.trim() ? source.framesFile : defaults.framesFile,
		meaning: typeof source.meaning === "string" && source.meaning.trim() ? source.meaning : defaults.meaning,
	};
}
function normalizeContextRail(raw: unknown): ContextRailConfig {
	const source = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
	const customRaw = source.custom && typeof source.custom === "object" ? source.custom as Record<string, unknown> : {};
	const candidates = Array.isArray(customRaw.items) ? customRaw.items : [];
	const items = CONTEXT_RAIL_ROLES.map(role => {
		const item = candidates.find(value => value && typeof value === "object" && (value as Record<string, unknown>).role === role) as Record<string, unknown> | undefined;
		const fallback = DEFAULT_RAIL.custom.items.find(value => value.role === role)!;
		const template = item?.template;
		return { role, template: typeof template === "string" && (template.match(/\{frame\}/gu) ?? []).length === 1 ? template : fallback.template };
	});
	const pointer = source.pointer && typeof source.pointer === "object" ? source.pointer as Record<string, unknown> : {};
	return {
		enabled: typeof source.enabled === "boolean" ? source.enabled : true,
		placement: valid(source.placement, ["inside", "above", "below"], DEFAULT_RAIL.placement),
		visibility: valid(source.visibility, ["always", "toggle", "collapse-while-typing"], DEFAULT_RAIL.visibility),
		pointer: { ...normalizeRailRole(pointer, "pointer"), visibility: valid(pointer.visibility, ["auto", "visible", "hidden"], "auto") },
		labels: valid(source.labels, ["auto", "bar-only", "always"], DEFAULT_RAIL.labels),
		labelPosition: valid(source.labelPosition, ["left", "center", "right"], DEFAULT_RAIL.labelPosition),
		showLabelGlyph: typeof source.showLabelGlyph === "boolean" ? source.showLabelGlyph : true,
		glyphDirectory: typeof source.glyphDirectory === "string" && source.glyphDirectory.trim() ? source.glyphDirectory : DEFAULT_RAIL.glyphDirectory,
		labelGlyph: { frames: [] }, pointerGlyph: { frames: [] },
		mode: valid(source.mode, ["compact", "full", "custom"], DEFAULT_RAIL.mode),
		speculation: normalizeRailRole(source.speculation, "speculation"), compaction: normalizeRailRole(source.compaction, "compaction"), maximum: normalizeRailRole(source.maximum, "maximum"),
		custom: { meaningPlacement: valid(customRaw.meaningPlacement, ["top", "below", "beside"], "beside"), items },
	};
}

export function normalizeSettingsCaveman(raw: unknown): CavemanConfig {
	const source = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
	const display = source.display && typeof source.display === "object" ? source.display as Record<string, unknown> : {};
	const mode = source.defaultMode;
	return {
		defaultMode: CAVEMAN_MODES.includes(mode as CavemanMode) ? mode as CavemanMode : (Object.hasOwn(source, "defaultMode") || Object.hasOwn(source, "defaultLevel") ? "off" : "caveman"),
		nativeVisible: typeof source.nativeVisible === "boolean" ? source.nativeVisible : false,
		display: {
			visible: typeof display.visible === "boolean" ? display.visible : true,
			template: typeof display.template === "string" && display.template.trim() && !/[\r\n]/u.test(display.template) ? display.template : CAVEMAN_DEFAULTS.display.template,
			glyphDirectory: typeof display.glyphDirectory === "string" && display.glyphDirectory.trim() && !/[\r\n]/u.test(display.glyphDirectory) ? display.glyphDirectory.trim() : CAVEMAN_DEFAULTS.display.glyphDirectory,
		},
	};
}
export function normalizeLegacySettingsCaveman(raw: unknown): CavemanConfig {
	const source = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
	return { ...CAVEMAN_DEFAULTS, defaultMode: Object.hasOwn(source, "defaultLevel") ? "off" : "caveman", nativeVisible: typeof source.showStatus === "boolean" ? source.showStatus : true, display: { ...CAVEMAN_DEFAULTS.display } };
}
export function validateSettingsCaveman(config: CavemanConfig): string | undefined {
	if (!CAVEMAN_MODES.includes(config.defaultMode)) return "Default mode must be off, caveman, ultracave, or megacave.";
	if (typeof config.nativeVisible !== "boolean") return "Native visibility must be on or off.";
	if (typeof config.display.visible !== "boolean") return "Display visibility must be on or off.";
	if (![config.display.template, config.display.glyphDirectory].every(value => typeof value === "string" && value.trim() && !/[\r\n]/u.test(value))) return "Display template and glyph directory must be nonempty and single-line.";
	return undefined;
}
export function normalizeSettingsPonytail(raw: unknown): PonytailConfig {
	const source = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
	const display = source.display && typeof source.display === "object" ? source.display as Record<string, unknown> : {};
	const defaultMode = source.defaultMode;
	return {
		defaultMode: PONYTAIL_RUNTIME_MODES.includes(defaultMode as PonytailConfig["defaultMode"]) ? defaultMode as PonytailConfig["defaultMode"] : Object.hasOwn(source, "defaultMode") ? "off" : "full",
		nativeVisible: typeof source.nativeVisible === "boolean" ? source.nativeVisible : false,
		display: {
			visible: typeof display.visible === "boolean" ? display.visible : true,
			template: typeof display.template === "string" && display.template.trim() && !/[\r\n]/u.test(display.template) ? display.template : PONYTAIL_DEFAULTS.display.template,
			glyphDirectory: typeof display.glyphDirectory === "string" && display.glyphDirectory.trim() && !/[\r\n]/u.test(display.glyphDirectory) ? display.glyphDirectory.trim() : PONYTAIL_DEFAULTS.display.glyphDirectory,
		},
	};
}
export function validateSettingsPonytail(config: PonytailConfig): string | undefined {
	if (!PONYTAIL_RUNTIME_MODES.includes(config.defaultMode)) return "Default mode must be off, lite, full, or ultra.";
	if (typeof config.nativeVisible !== "boolean") return "Native visibility must be on or off.";
	if (typeof config.display.visible !== "boolean") return "Display visibility must be on or off.";
	if (![config.display.template, config.display.glyphDirectory].every(value => typeof value === "string" && value.trim() && !/[\r\n]/u.test(value))) return "Display template and glyph directory must be nonempty and single-line.";
	return undefined;
}
export function normalizeSettingsPrompt(raw: unknown): { style: BorderStyleName; layout: BorderLayoutName; contextRail: ContextRailConfig } {
	const source = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
	const prompt = source.promptBorder && typeof source.promptBorder === "object" ? source.promptBorder as Record<string, unknown> : {};
	return {
		style: valid(prompt.style, BORDER_STYLES, "double"),
		layout: valid(prompt.layout, BORDER_LAYOUTS, "full"),
		contextRail: normalizeContextRail(source.contextRail),
	};
}
export function isBorderStyleName(value: string): value is BorderStyleName { return BORDER_STYLES.includes(value as BorderStyleName); }
export function isBorderLayoutName(value: string): value is BorderLayoutName { return BORDER_LAYOUTS.includes(value as BorderLayoutName); }
export function parseSettingsGlyphText(source: string): string {
	const frame = parseFrameSequenceAsset(source)?.frames[0];
	return frame === undefined ? "" : `${frame.join("\n")}\n`;
}

export type OptionalSettingsDraft = {
	display: Pick<UnifiedSettingsDraft["display"], "caveman" | "ponytail" | "headroom" | "rtk" | "promptBorder" | "contextRail">;
	behavior: Pick<UnifiedSettingsDraft["behavior"], "caveman" | "ponytail" | "headroom" | "rtk">;
};

function mergeSettingsRecords(base: unknown, patch: unknown): Record<string, unknown> {
	const result = { ...settingsRecord(base) };
	for (const [key, value] of Object.entries(settingsRecord(patch))) {
		result[key] = value && typeof value === "object" && !Array.isArray(value) && result[key] && typeof result[key] === "object" && !Array.isArray(result[key])
			? mergeSettingsRecords(result[key], value)
			: value;
	}
	return result;
}

export function normalizeSettingsFeatures(
	raw: unknown,
	legacy: { caveman?: unknown; headroom?: unknown; promptBorder?: unknown } = {},
): OptionalSettingsDraft {
	const root = settingsRecord(raw);
	const display = settingsRecord(root.display);
	const behavior = settingsRecord(root.behavior);
	const legacyCaveman = display.caveman === undefined || behavior.caveman === undefined ? settingsRecord(legacy.caveman) : {};
	const rootCavemanDisplay = settingsRecord(display.caveman);
	const rootCavemanBehavior = settingsRecord(behavior.caveman);
	const cavemanDisplay = rootCavemanDisplay.display && typeof rootCavemanDisplay.display === "object" && !Array.isArray(rootCavemanDisplay.display)
		? settingsRecord(rootCavemanDisplay.display)
		: rootCavemanDisplay;
	const caveman = normalizeSettingsCaveman({
		...legacyCaveman,
		...rootCavemanDisplay,
		...rootCavemanBehavior,
		nativeVisible: rootCavemanDisplay.nativeVisible ?? legacyCaveman.nativeVisible,
		display: display.caveman === undefined ? legacyCaveman.display ?? cavemanDisplay : cavemanDisplay,
	});
	const rootPonytailDisplay = settingsRecord(display.ponytail);
	const ponytail = normalizeSettingsPonytail({
		...settingsRecord(behavior.ponytail),
		nativeVisible: rootPonytailDisplay.nativeVisible,
		display: rootPonytailDisplay,
	});
	const legacyHeadroom = behavior.headroom === undefined || display.headroom === undefined ? settingsRecord(legacy.headroom) : {};
	const rootHeadroomBehavior = settingsRecord(behavior.headroom);
	const rootHeadroomDisplay = settingsRecord(display.headroom);
	const headroom = normalizeSettingsHeadroom({
		...legacyHeadroom,
		...rootHeadroomBehavior,
		display: display.headroom === undefined ? settingsRecord(legacyHeadroom.display) : rootHeadroomDisplay,
	});
	const headroomBehavior = {
		enabled: headroom.enabled,
		baseUrl: headroom.baseUrl,
		allowRemote: headroom.allowRemote,
		autoStart: headroom.autoStart,
		command: headroom.command,
		minContextTokens: headroom.minContextTokens,
		minMessageChars: headroom.minMessageChars,
		timeoutMs: headroom.timeoutMs,
		proxyTokenFile: typeof rootHeadroomBehavior.proxyTokenFile === "string"
			? rootHeadroomBehavior.proxyTokenFile
			: typeof rootHeadroomBehavior.tokenFile === "string"
				? rootHeadroomBehavior.tokenFile
				: typeof legacyHeadroom.proxyTokenFile === "string" ? legacyHeadroom.proxyTokenFile : HEADROOM_PROXY_TOKEN_FILE,
	};
	const legacyPrompt = display.promptBorder === undefined || display.contextRail === undefined ? settingsRecord(legacy.promptBorder) : {};
	const prompt = normalizeSettingsPrompt({
		...legacyPrompt,
		promptBorder: mergeSettingsRecords(legacyPrompt.promptBorder, display.promptBorder),
		contextRail: display.contextRail ?? legacyPrompt.contextRail,
	});
	const rtk = normalizeSettingsRtk(root);
	return {
		display: {
			caveman: { nativeVisible: caveman.nativeVisible, display: caveman.display },
			ponytail: { nativeVisible: ponytail.nativeVisible, display: ponytail.display },
			headroom: headroom.display,
			rtk: rtk.display,
			promptBorder: { style: prompt.style, layout: prompt.layout },
			contextRail: prompt.contextRail,
		},
		behavior: {
			caveman: { defaultMode: caveman.defaultMode },
			ponytail: { defaultMode: ponytail.defaultMode },
			headroom: headroomBehavior,
			rtk: { enabled: rtk.enabled, retentionDays: rtk.retentionDays },
		},
	};
}

export function validateSettingsFeatures(draft: UnifiedSettingsDraft): string | undefined {
	const cavemanError = validateSettingsCaveman({
		defaultMode: draft.behavior.caveman.defaultMode,
		nativeVisible: draft.display.caveman.nativeVisible,
		display: draft.display.caveman.display,
	});
	if (cavemanError) return cavemanError;
	return validateSettingsPonytail({
		defaultMode: draft.behavior.ponytail.defaultMode,
		nativeVisible: draft.display.ponytail.nativeVisible,
		display: draft.display.ponytail.display,
	});
}
