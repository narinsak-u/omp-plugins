import { readFileSync } from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { CONTEXT_RAIL_ROLES, CAVEMAN_ACTIVE_MODES, DISPLAY_STATES, DEFAULT_GLYPHS, PONYTAIL_MODES, parseSettingsGlyphText, resolveSettingsThemeGlyph } from "./settings-metadata.ts";
import type { UnifiedSettingsDraft } from "./index.ts";
import * as caveman from "@codesook/omp-caveman/types";
import * as ponytail from "@codesook/omp-ponytail/types";
import * as promptBorder from "@codesook/omp-prompt-border-style/src/config.ts";

type InitAsset = { path: string; content: string };

function resolveGlyphDirectory(directory: string): string {
	if (directory === "~") return os.homedir();
	if (directory.startsWith("~/")) return path.join(os.homedir(), directory.slice(2));
	return directory;
}

function themeSymbol(theme: unknown, name: string, fallback: string): string {
	try {
		const symbol = theme && typeof theme === "object" ? (theme as Record<string, unknown>).symbol : undefined;
		if (typeof symbol !== "function") return fallback;
		const value = symbol.call(theme, name);
		return typeof value === "string" && value.trim().length > 0 ? value : fallback;
	} catch {
		return fallback;
	}
}

export function configuredInitAssets(draft: UnifiedSettingsDraft, theme: unknown): InitAsset[] {
	const assets: InitAsset[] = [];
	const ponytailDirectory = resolveGlyphDirectory(draft.display.ponytail.display.glyphDirectory);
	for (const mode of PONYTAIL_MODES) {
		const source = readFileSync(path.join(ponytail.PACKAGE_ASSET_DIRECTORY, `${mode}.txt`), "utf8");
		assets.push({ path: path.join(ponytailDirectory, `${mode}.txt`), content: parseSettingsGlyphText(source) });
	}
	const cavemanDirectory = resolveGlyphDirectory(draft.display.caveman.display.glyphDirectory);
	for (const mode of CAVEMAN_ACTIVE_MODES) {
		const source = readFileSync(path.join(caveman.PACKAGE_ASSET_DIRECTORY, `${mode}.txt`), "utf8");
		assets.push({ path: path.join(cavemanDirectory, `${mode}.txt`), content: parseSettingsGlyphText(source) });
	}
	const headroomDirectory = resolveGlyphDirectory(draft.display.headroom.glyphDirectory);
	for (const state of DISPLAY_STATES) {
		assets.push({ path: path.join(headroomDirectory, `${state}.txt`), content: `${resolveSettingsThemeGlyph(theme, state) || DEFAULT_GLYPHS[state]}\n` });
	}
	assets.push(
		{ path: promptBorder.DEFAULT_LEFT_GLYPH_TEXT_PATH, content: parseSettingsGlyphText(promptBorder.DEFAULT_LEFT_GLYPH_TEXT) },
		{ path: promptBorder.DEFAULT_RIGHT_GLYPH_TEXT_PATH, content: "" },
		{ path: promptBorder.DEFAULT_STATUS_SPINNER_GLYPH_TEXT_PATH, content: "" },
		{ path: promptBorder.DEFAULT_ACTIVITY_SPINNER_GLYPH_TEXT_PATH, content: "" },
	);
	const rail = draft.display.contextRail;
	const railDirectory = resolveGlyphDirectory(rail.glyphDirectory);
	const roleGlyphs: Record<(typeof CONTEXT_RAIL_ROLES)[number], string> = {
		speculation: themeSymbol(theme, "context.speculation", "╎"),
		pointer: themeSymbol(theme, "context.pointer", "●"),
		compaction: themeSymbol(theme, "context.compaction", "┃"),
		maximum: themeSymbol(theme, "boxRound.vertical", "│"),
	};
	assets.push(
		{ path: path.join(railDirectory, "label.txt"), content: `${themeSymbol(theme, "status.success", "✓")}\n` },
		{ path: path.join(railDirectory, "pointer.txt"), content: `${roleGlyphs.pointer}\n` },
		...CONTEXT_RAIL_ROLES.map(role => ({ path: path.join(railDirectory, rail[role].framesFile), content: `${roleGlyphs[role]}\n` })),
	);
	return assets;
}
