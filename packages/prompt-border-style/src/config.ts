import * as os from "node:os";
import * as path from "node:path";
export type SpinnerType = "status" | "activity";
import { CODESOOK_OMP_CONFIG_PATH, isRecord } from "@codesook/omp-shared-display/config-store";
import { parseFrameSequenceAsset } from "@codesook/omp-shared-display/client";
import {
	DEFAULT_CONTEXT_RAIL_CONFIG,
	normalizeContextRailConfig,
	type ContextRailConfig,
	type ContextRailGlyphAsset,
} from "./context-rail.ts";

export type BorderStyleName =
	| "round" | "sharp" | "heavy" | "dashed" | "heavy-dashed" | "heavy-top"
	| "double" | "double-top" | "double-side" | "ascii" | "block" | "vertical"
	| "double-vertical" | "horizontal" | "double-horizontal";
export type BorderLayoutName = "full" | "bottom" | "sides" | "top-bottom" | "default";
export type PromptBorderState = { style: BorderStyleName; layout: BorderLayoutName };
export type PromptBorderGlyphConfig = { frameMs: number; glyphs: string; frames: string[] };
export type PromptBorderGlyphSide = "left" | "right";
type PromptBorderSpinnerGlyphSlot = SpinnerType;
export type PromptBorderGlyphSlot = PromptBorderGlyphSide | PromptBorderSpinnerGlyphSlot;
export type PromptBorderSpinnerGlyphConfig = Record<PromptBorderSpinnerGlyphSlot, PromptBorderGlyphConfig>;
export type PromptBorderConfig = {
	style: BorderStyleName;
	layout: BorderLayoutName;
	leftGlyph: PromptBorderGlyphConfig;
	rightGlyph: PromptBorderGlyphConfig;
	spinnerGlyphs: PromptBorderSpinnerGlyphConfig;
	contextRail: ContextRailConfig;
};
export type PromptBorderConfigInput = Omit<PromptBorderConfig, "contextRail"> & { contextRail?: ContextRailConfig };

export type PromptBorderGlyphs = {
	topLeft: string;
	topRight: string;
	bottomLeft: string;
	bottomRight: string;
	horizontal: string;
	vertical: string;
};
export const borderStyles: Record<BorderStyleName, PromptBorderGlyphs> = {
	round: { topLeft: "╭", topRight: "╮", bottomLeft: "╰", bottomRight: "╯", horizontal: "─", vertical: "│" },
	sharp: { topLeft: "┌", topRight: "┐", bottomLeft: "└", bottomRight: "┘", horizontal: "─", vertical: "│" },
	heavy: { topLeft: "┏", topRight: "┓", bottomLeft: "┗", bottomRight: "┛", horizontal: "━", vertical: "┃" },
	dashed: { topLeft: "┌", topRight: "┐", bottomLeft: "└", bottomRight: "┘", horizontal: "╌", vertical: "╎" },
	"heavy-dashed": { topLeft: "┏", topRight: "┓", bottomLeft: "┗", bottomRight: "┛", horizontal: "╍", vertical: "╏" },
	"heavy-top": { topLeft: "┍", topRight: "┑", bottomLeft: "┕", bottomRight: "┙", horizontal: "━", vertical: "│" },
	double: { topLeft: "╔", topRight: "╗", bottomLeft: "╚", bottomRight: "╝", horizontal: "═", vertical: "║" },
	"double-top": { topLeft: "╒", topRight: "╕", bottomLeft: "╘", bottomRight: "╛", horizontal: "═", vertical: "│" },
	"double-side": { topLeft: "╓", topRight: "╖", bottomLeft: "╙", bottomRight: "╜", horizontal: "─", vertical: "║" },
	ascii: { topLeft: "+", topRight: "+", bottomLeft: "+", bottomRight: "+", horizontal: "-", vertical: "|" },
	block: { topLeft: "▲", topRight: "▲", bottomLeft: "▼", bottomRight: "▼", horizontal: " ", vertical: "█" },
	vertical: { topLeft: "┌", topRight: "┐", bottomLeft: "└", bottomRight: "┘", horizontal: " ", vertical: "│" },
	"double-vertical": { topLeft: "╓", topRight: "╖", bottomLeft: "╙", bottomRight: "╜", horizontal: " ", vertical: "║" },
	horizontal: { topLeft: "┌", topRight: "┐", bottomLeft: "└", bottomRight: "┘", horizontal: "─", vertical: " " },
	"double-horizontal": { topLeft: "╒", topRight: "╕", bottomLeft: "╘", bottomRight: "╛", horizontal: "═", vertical: " " },
};
export const STYLE_NAMES = Object.keys(borderStyles) as BorderStyleName[];
export const LAYOUT_NAMES = ["full", "bottom", "sides", "top-bottom", "default"] as const;
export function isBorderStyleName(value: string): value is BorderStyleName {
	return (STYLE_NAMES as readonly string[]).includes(value);
}
export function isBorderLayoutName(value: string): value is BorderLayoutName {
	return (LAYOUT_NAMES as readonly string[]).includes(value);
}

export const GLYPH_TEXT_FILE_NAMES = {
	left: "prompt-border-left-glyphs.txt",
	right: "prompt-border-right-glyphs.txt",
	status: "prompt-border-status-spinner-glyphs.txt",
	activity: "prompt-border-activity-spinner-glyphs.txt",
} as const;
export const CONFIG_DIRECTORY = path.join(os.homedir(), ".config", "codesook-omp", "prompt-border");
export const CONFIG_PATH = CODESOOK_OMP_CONFIG_PATH;
export const LEGACY_CONFIG_PATH = path.join(CONFIG_DIRECTORY, "config.json");
export const DEFAULT_LEFT_GLYPH_TEXT_PATH = path.join(CONFIG_DIRECTORY, GLYPH_TEXT_FILE_NAMES.left);
export const DEFAULT_RIGHT_GLYPH_TEXT_PATH = path.join(CONFIG_DIRECTORY, GLYPH_TEXT_FILE_NAMES.right);
export const DEFAULT_STATUS_SPINNER_GLYPH_TEXT_PATH = path.join(CONFIG_DIRECTORY, GLYPH_TEXT_FILE_NAMES.status);
export const DEFAULT_ACTIVITY_SPINNER_GLYPH_TEXT_PATH = path.join(CONFIG_DIRECTORY, GLYPH_TEXT_FILE_NAMES.activity);
export const DEFAULT_LEFT_GLYPH_TEXT =
	"􁦘􁦙  􁦚􁦛  􁦜􁦝  􁦞􁦟  􁦠􁦡  􁦢􁦣  􁦤􁦥  􁦦􁦧  􁦨􁦩  􁦪􁦫  􁦬􁦭  􁦮􁦯  􁦰􁦱  􁦲􁦳  􁦴􁦵  􁦶􁦷  􁦸􁦹  􁦺􁦻  􁦼􁦽  􁦾􁦿  􁧀􁧁  􁧂􁧃  􁧄􁧅  􁧆􁧇  􁧈􁧉  􁧊􁧋  􁧌􁧍  􁧐􁧑  􁧒􁧓  􁧔􁧕  􁧖􁧗  􁧘􁧙  􁧚􁧛  􁧜􁧝  􁧞􁧟  􁧠􁧡  􁧢􁧣  􁧤􁧥  􁧦􁧧  􁧨􁧩  􁧪􁧫  􁧬􁧭  􁧮􁧯  􁧰􁧱  􁧲􁧳  􁧴􁧵  􁧶􁧷  􁧸􁧹  􁧺􁧻  􁧼􁧽  􁧾􁧿  􁨀􁨁  􁨂􁨃  􁨄􁨅  􁨆􁨇  􁨈􁨉  􁨊􁨋  􁨌􁨍  􁨐􁨑  􁨒􁨓  􁨔􁨕  􁨖􁨗  􁨘􁨙  􁨚􁨛  􁨜􁨝  􁨞􁨟  􁨠􁨡  􁨢􁨣  􁨤􁨥  􁨦􁨧  􁨨􁨩";
export function getGlyphTextPath(configPath: string, slot: PromptBorderGlyphSlot): string {
	const assetDirectory = configPath === CONFIG_PATH ? CONFIG_DIRECTORY : path.dirname(configPath);
	return path.join(assetDirectory, GLYPH_TEXT_FILE_NAMES[slot]);
}

export const HOST_SPINNER_FRAME_MS = 80;
export function buildTimedSpinnerFrames(frames: readonly string[], frameMs: number, hostFrameMs = HOST_SPINNER_FRAME_MS): string[] {
	if (frames.length === 0) return [];
	if (!Number.isFinite(frameMs) || frameMs <= 0) return [frames[0]!];
	const safeHostFrameMs = Number.isFinite(hostFrameMs) && hostFrameMs > 0 ? hostFrameMs : HOST_SPINNER_FRAME_MS;
	const hostFrameCount = Math.max(1, Math.round((frames.length * frameMs) / safeHostFrameMs));
	return Array.from({ length: hostFrameCount }, (_unused, hostFrameIndex) => {
		const sourceFrameIndex = Math.floor((hostFrameIndex * safeHostFrameMs) / frameMs) % frames.length;
		return frames[sourceFrameIndex]!;
	});
}

export function parseGlyphFrames(glyphs: string): string[] {
	return parseFrameSequenceAsset(glyphs)?.frames.map(frame => frame.join("\n")) ?? [];
}
export const DEFAULT_LEFT_GLYPH_FRAME = parseGlyphFrames(DEFAULT_LEFT_GLYPH_TEXT)[0] ?? "";
const DEFAULT_GLYPH_FRAME_MS = 70;
const DEFAULT_SPINNER_GLYPH_FRAME_MS = 80;
const emptySpinnerGlyphConfig = (): PromptBorderSpinnerGlyphConfig => ({
	status: { frameMs: DEFAULT_SPINNER_GLYPH_FRAME_MS, glyphs: "", frames: [] },
	activity: { frameMs: DEFAULT_SPINNER_GLYPH_FRAME_MS, glyphs: "", frames: [] },
});
export const DEFAULT_PROMPT_BORDER_CONFIG: PromptBorderConfig = {
	style: "double", layout: "full",
	leftGlyph: { frameMs: DEFAULT_GLYPH_FRAME_MS, glyphs: "", frames: [] },
	rightGlyph: { frameMs: DEFAULT_GLYPH_FRAME_MS, glyphs: "", frames: [] },
	spinnerGlyphs: emptySpinnerGlyphConfig(),
	contextRail: { ...DEFAULT_CONTEXT_RAIL_CONFIG },
};
export const EXAMPLE_PROMPT_BORDER_CONFIG: PromptBorderConfig = {
	style: "double", layout: "full",
	leftGlyph: { frameMs: 0, glyphs: DEFAULT_LEFT_GLYPH_TEXT, frames: parseGlyphFrames(DEFAULT_LEFT_GLYPH_TEXT).slice(0, 1) },
	rightGlyph: { frameMs: DEFAULT_GLYPH_FRAME_MS, glyphs: "", frames: [] },
	spinnerGlyphs: emptySpinnerGlyphConfig(),
	contextRail: { ...DEFAULT_CONTEXT_RAIL_CONFIG },
};
export function normalizePromptBorderConfig(
	raw: unknown,
	glyphTexts: Partial<Record<PromptBorderGlyphSlot, string>> = {},
	contextRailGlyphAsset: ContextRailGlyphAsset = { frames: [], fps: undefined },
	contextRailPointerGlyphAsset: ContextRailGlyphAsset = { frames: [], fps: undefined },
): PromptBorderConfig {
	const promptBorder = isRecord(raw) && isRecord(raw.promptBorder) ? raw.promptBorder : {};
	const contextRail = isRecord(raw) && isRecord(raw.contextRail) ? raw.contextRail : {};
	const leftGlyph = isRecord(promptBorder.leftGlyph) ? promptBorder.leftGlyph : {};
	const rightGlyph = isRecord(promptBorder.rightGlyph) ? promptBorder.rightGlyph : {};
	const spinnerGlyphs = isRecord(promptBorder.spinnerGlyphs) ? promptBorder.spinnerGlyphs : {};
	const style = typeof promptBorder.style === "string" && isBorderStyleName(promptBorder.style) ? promptBorder.style : DEFAULT_PROMPT_BORDER_CONFIG.style;
	const layout = typeof promptBorder.layout === "string" && isBorderLayoutName(promptBorder.layout) ? promptBorder.layout : DEFAULT_PROMPT_BORDER_CONFIG.layout;
	const normalizeGlyph = (glyph: Record<string, unknown>, slot: PromptBorderGlyphSlot): PromptBorderGlyphConfig => {
		const glyphText = typeof glyphTexts[slot] === "string" ? glyphTexts[slot]
			: typeof glyph.glyphs === "string" ? glyph.glyphs : slot === "left" ? DEFAULT_LEFT_GLYPH_FRAME : "";
		const sequence = glyphText.trim().length > 0 ? parseFrameSequenceAsset(glyphText) : undefined;
		const sourceFrames = sequence?.frames.map(frame => frame.join("\n")) ?? [];
		const frames = sequence?.fps === undefined ? sourceFrames.slice(0, 1) : sourceFrames;
		return { frameMs: sequence?.fps === undefined ? 0 : 1000 / sequence.fps, glyphs: frames.length > 0 ? glyphText : "", frames };
	};
	return {
		style, layout,
		leftGlyph: normalizeGlyph(leftGlyph, "left"),
		rightGlyph: normalizeGlyph(rightGlyph, "right"),
		spinnerGlyphs: {
			status: normalizeGlyph(isRecord(spinnerGlyphs.status) ? spinnerGlyphs.status : {}, "status"),
			activity: normalizeGlyph(isRecord(spinnerGlyphs.activity) ? spinnerGlyphs.activity : {}, "activity"),
		},
		contextRail: normalizeContextRailConfig(contextRail, contextRailGlyphAsset, contextRailPointerGlyphAsset),
	};
}
