import type { ExtensionContext, ExtensionRows } from "@oh-my-pi/pi-coding-agent";
import { decodeKey } from "@oh-my-pi/pi-tui/driver/input/keys";
import { truncate } from "@oh-my-pi/pi-tui/text/width";
import type { Report } from "./report.ts";

/** Copy `text` to the clipboard and say what actually happened. */
export type CopyToClipboard = (text: string, write: (data: string) => void) => Promise<string>;

/** Read-only Status Overlay: the report scrolls, `c` copies the delete command, Enter/Esc close. */
export async function showReportOverlay(ctx: ExtensionContext, report: Report, copy: CopyToClipboard): Promise<void> {
	await ctx.ui.custom<void>((ui, _theme, _keybindings, done) => {
		let scroll = 0;
		let status = "";
		let copying = false;
		const viewport = (): number => Math.max(1, ui.size().rows - 4);
		const maxScroll = (): number => Math.max(0, report.lines.length - viewport());
		const move = (to: number): void => {
			scroll = Math.min(maxScroll(), Math.max(0, to));
			ui.requestRender();
		};
		const rows: ExtensionRows = {
			render(width) {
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
			handleInput(data) {
				switch (decodeKey(data, { kitty: false, backspaceIsCtrl: false })?.id) {
					case "enter":
					case "escape":
						done(undefined);
						break;
					case "up": move(scroll - 1); break;
					case "down": move(scroll + 1); break;
					case "pageUp": move(scroll - viewport()); break;
					case "pageDown": move(scroll + viewport()); break;
					case "home": move(0); break;
					case "end": move(maxScroll()); break;
					case "c":
						if (report.command === undefined || copying) break;
						copying = true;
						void copy(report.command, text => void process.stdout.write(text)).then(message => {
							status = message;
							copying = false;
							ui.requestRender();
						});
						break;
				}
			},
		};
		return rows;
	}, { overlay: true });
}
