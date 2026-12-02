import type { ExtensionContext, ExtensionRows } from "@oh-my-pi/pi-coding-agent";
import { writeTerminalSequence } from "@oh-my-pi/pi-tui/driver/session";
import { truncate } from "@oh-my-pi/pi-tui/text/width";
import { keyOf } from "@codesook/omp-shared-display/tui";
import type { Report } from "./report.ts";

/** Copy `text` to the clipboard and say what actually happened. */
export type CopyToClipboard = (text: string, write: (data: string) => void) => Promise<string>;

/** Read-only Status Overlay: the report scrolls, `c` copies the delete command, Enter/Esc close. */
export async function showReportOverlay(ctx: ExtensionContext, report: Report, copy: CopyToClipboard): Promise<void> {
	await ctx.ui.custom<void>((ui, _theme, _keybindings, done) => {
		let scroll = 0;
		let status = "";
		let copying = false;
		const viewport = (): number => Math.max(5, ui.size().rows - 4);
		const maxScroll = (): number => Math.max(0, report.lines.length - viewport());
		const move = (to: number): void => {
			scroll = Math.min(maxScroll(), Math.max(0, to));
			ui.requestRender();
		};
		const component: ExtensionRows = {
			render(width: number): readonly string[] {
				const hint = [
					report.lines.length > viewport() ? `↑↓ PgUp/PgDn scroll (${scroll + 1}-${Math.min(report.lines.length, scroll + viewport())}/${report.lines.length})` : "",
					report.command === undefined ? "" : "c copy command",
					"Enter/Esc close",
				].filter(Boolean);
				return [
					...report.lines.slice(scroll, scroll + viewport()).map(line => truncate(line, width)),
					"",
					truncate(status === "" ? hint.join(" · ") : status, width),
				];
			},
			handleInput(data: string): void {
				const key = keyOf(data);
				if (key === "enter" || key === "escape" || data === "\r" || data === "\n" || data === "\x1b") return done(undefined);
				if (key === "up") return move(scroll - 1);
				if (key === "down") return move(scroll + 1);
				if (key === "pageUp") return move(scroll - viewport());
				if (key === "pageDown") return move(scroll + viewport());
				if (key === "home") return move(0);
				if (key === "end") return move(maxScroll());
				if (data === "c" && report.command !== undefined && !copying) {
					copying = true;
					void copy(report.command, writeTerminalSequence).then(message => {
						status = message;
						copying = false;
						ui.requestRender();
					});
				}
			},
		};
		return component;
	}, { overlay: true });
}
