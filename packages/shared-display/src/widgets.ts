import type { ExtensionRows, ExtensionTheme } from "@oh-my-pi/pi-coding-agent";
import { padTo, truncate, visibleWidth, wrap } from "@oh-my-pi/pi-tui/text/width";
import { keyOf } from "./tui.ts";

/**
 * Terminal-row ports of the pi-tui component widgets (settings list, text input, select list,
 * scroll view) as `ExtensionRows` objects, for views opened with `ctx.ui.custom`.
 */

const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const PASTE_MARKERS = /\x1b\[20[01]~/gu;
const CONTROL_CHARS = /[\x00-\x1f\x7f]/gu;

function isEnter(data: string, key: string | undefined): boolean {
	return key === "enter" || data === "\r" || data === "\n";
}

function singleLine(text: string): string {
	return text.replace(/[\r\n\t]+/gu, " ").replace(/\s+/gu, " ").trim();
}

/** Window of `count` rows around `selected`, clamped to the list. */
function windowStart(selected: number, count: number, total: number): number {
	return Math.max(0, Math.min(selected - Math.floor(count / 2), total - count));
}

// ---------------------------------------------------------------------------
// ScrollView
// ---------------------------------------------------------------------------

export interface ScrollViewTheme {
	track(text: string): string;
	thumb(text: string): string;
}

const TRACK_GLYPH = "│";
const THUMB_GLYPH = "█";
const FAST_SCROLL_LINES = 5;

/** Fixed-height viewport over pre-styled text, wrapped to the render width, with a scrollbar when it overflows. */
export class ScrollView implements ExtensionRows {
	#content: string;
	#height: number;
	#theme: ScrollViewTheme;
	#offset = 0;
	#cache: { width: number; lines: string[]; scrollbar: boolean } | undefined;

	constructor(content: string, options: { height: number; theme: ScrollViewTheme }) {
		this.#content = content;
		this.#height = Math.max(0, Math.trunc(options.height));
		this.#theme = options.theme;
	}

	setHeight(height: number): void {
		const next = Math.max(0, Math.trunc(height));
		if (next === this.#height) return;
		this.#height = next;
		this.#cache = undefined;
		this.#clamp();
	}

	#layout(width: number): { lines: string[]; scrollbar: boolean } {
		if (this.#cache?.width === width) return this.#cache;
		const wrapAll = (w: number): string[] =>
			this.#content.split("\n").flatMap(line => {
				const wrapped = wrap(line, Math.max(1, w));
				return wrapped.length > 0 ? wrapped : [""];
			});
		let lines = wrapAll(width);
		let scrollbar = false;
		if (lines.length > this.#height && width > 1) {
			scrollbar = true;
			lines = wrapAll(width - 1);
		}
		this.#cache = { width, lines, scrollbar };
		return this.#cache;
	}

	#maxOffset(): number {
		const lines = this.#cache?.lines.length ?? 0;
		return Math.max(0, lines - this.#height);
	}

	#clamp(): void {
		this.#offset = Math.max(0, Math.min(this.#offset, this.#maxOffset()));
	}

	#scroll(delta: number): void {
		this.#offset = Math.max(0, Math.min(this.#offset + delta, this.#maxOffset()));
	}

	handleScrollKey(data: string): boolean {
		const page = Math.max(1, this.#height - 1);
		switch (keyOf(data)) {
			case "up":
				this.#scroll(-1);
				return true;
			case "down":
				this.#scroll(1);
				return true;
			case "shift+up":
				this.#scroll(-FAST_SCROLL_LINES);
				return true;
			case "shift+down":
				this.#scroll(FAST_SCROLL_LINES);
				return true;
			case "pageUp":
				this.#scroll(-page);
				return true;
			case "pageDown":
				this.#scroll(page);
				return true;
			case "home":
				this.#offset = 0;
				return true;
			case "end":
				this.#offset = this.#maxOffset();
				return true;
			default:
				return false;
		}
	}

	render(width: number): string[] {
		if (this.#height === 0 || width <= 0) return [];
		const { lines, scrollbar } = this.#layout(width);
		this.#clamp();
		const contentWidth = scrollbar ? width - 1 : width;
		const total = lines.length;
		const maxOffset = Math.max(0, total - this.#height);
		const thumbSize = scrollbar ? Math.max(1, Math.round((this.#height * this.#height) / total)) : 0;
		const thumbStart =
			scrollbar && maxOffset > 0 ? Math.round((this.#offset / maxOffset) * (this.#height - thumbSize)) : 0;
		const rows: string[] = [];
		for (let row = 0; row < this.#height; row++) {
			const line = truncate(lines[this.#offset + row] ?? "", contentWidth);
			if (!scrollbar) {
				rows.push(line);
				continue;
			}
			const inThumb = row >= thumbStart && row < thumbStart + thumbSize;
			rows.push(padTo(line, contentWidth) + (inThumb ? this.#theme.thumb(THUMB_GLYPH) : this.#theme.track(TRACK_GLYPH)));
		}
		return rows;
	}

	invalidate(): void {
		this.#cache = undefined;
	}

	dispose(): void {
		this.#cache = undefined;
	}
}

// ---------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------

const CURSOR_ON = "\x1b[7m";
const CURSOR_OFF = "\x1b[27m";

/** Single-line text input with horizontal scrolling. */
export class Input implements ExtensionRows {
	prompt = "";
	onSubmit?: (value: string) => void;
	onEscape?: () => void;
	#chars: string[] = [];
	#cursor = 0;

	getValue(): string {
		return this.#chars.join("");
	}

	setValue(value: string): void {
		this.#chars = Array.from(segmenter.segment(value), part => part.segment);
		this.#cursor = this.#chars.length;
	}

	#insert(text: string): void {
		const chars = Array.from(segmenter.segment(text), part => part.segment);
		this.#chars.splice(this.#cursor, 0, ...chars);
		this.#cursor += chars.length;
	}

	handleInput(data: string): void {
		const key = keyOf(data);
		if (key === "escape") {
			this.onEscape?.();
			return;
		}
		if (isEnter(data, key)) {
			this.onSubmit?.(this.getValue());
			return;
		}
		switch (key) {
			case "backspace":
				if (this.#cursor > 0) this.#chars.splice(--this.#cursor, 1);
				return;
			case "delete":
				if (this.#cursor < this.#chars.length) this.#chars.splice(this.#cursor, 1);
				return;
			case "left":
				this.#cursor = Math.max(0, this.#cursor - 1);
				return;
			case "right":
				this.#cursor = Math.min(this.#chars.length, this.#cursor + 1);
				return;
			case "home":
			case "ctrl+a":
				this.#cursor = 0;
				return;
			case "end":
			case "ctrl+e":
				this.#cursor = this.#chars.length;
				return;
			default:
				break;
		}
		const text = data.replace(PASTE_MARKERS, "");
		if (text.includes("\x1b")) return;
		const clean = text.replace(CONTROL_CHARS, "");
		if (clean.length > 0) this.#insert(clean);
	}

	render(width: number): string[] {
		const available = Math.max(1, width - visibleWidth(this.prompt));
		let start = 0;
		// Scroll right until the cursor cell fits.
		while (start < this.#cursor && visibleWidth(this.#chars.slice(start, this.#cursor).join("")) + 1 > available) start++;
		let used = 0;
		let out = "";
		for (let i = start; i < this.#chars.length; i++) {
			const char = this.#chars[i] ?? "";
			const cell = visibleWidth(char);
			const isCursor = i === this.#cursor;
			if (used + Math.max(cell, 1) > available) break;
			out += isCursor ? `${CURSOR_ON}${char}${CURSOR_OFF}` : char;
			used += cell;
		}
		if (this.#cursor >= this.#chars.length && used < available) out += `${CURSOR_ON} ${CURSOR_OFF}`;
		return [this.prompt + out];
	}

	invalidate(): void {}
}

// ---------------------------------------------------------------------------
// SelectList
// ---------------------------------------------------------------------------

export interface SelectItem {
	value: string;
	label: string;
	description?: string;
}

export interface SelectListTheme {
	cursor: string;
	selectedText(text: string): string;
	description(text: string): string;
	scrollInfo(text: string): string;
	noMatch(text: string): string;
}

/** The theme's selection cursor (`nav.cursor`, preset-aware) plus a space; `>` for a theme without symbols. */
function navCursor(theme: ExtensionTheme): string {
	return theme.fg("accent", `${theme.symbols?.symbol("nav.cursor") ?? ">"} `);
}

export function selectListTheme(theme: ExtensionTheme): SelectListTheme {
	return {
		cursor: navCursor(theme),
		selectedText: text => theme.fg("accent", text),
		description: text => theme.fg("muted", text),
		scrollInfo: text => theme.fg("muted", text),
		noMatch: text => theme.fg("muted", text),
	};
}

const PRIMARY_COLUMN = 32;

export class SelectList implements ExtensionRows {
	onSelect?: (item: SelectItem) => void;
	onCancel?: () => void;
	#items: SelectItem[];
	#maxVisible: number;
	#theme: SelectListTheme;
	#selected = 0;

	constructor(items: SelectItem[], maxVisible: number, theme: SelectListTheme) {
		this.#items = items;
		this.#maxVisible = Math.max(1, maxVisible);
		this.#theme = theme;
	}

	setSelectedIndex(index: number): void {
		this.#selected = Math.max(0, Math.min(index, this.#items.length - 1));
	}

	getSelectedItem(): SelectItem | undefined {
		return this.#items[this.#selected];
	}

	#move(delta: number, wrapAround: boolean): void {
		const count = this.#items.length;
		if (count === 0) return;
		const next = this.#selected + delta;
		this.#selected = wrapAround ? (next + count) % count : Math.max(0, Math.min(next, count - 1));
	}

	handleInput(data: string): void {
		const key = keyOf(data);
		if (key === "up") this.#move(-1, true);
		else if (key === "down") this.#move(1, true);
		else if (key === "pageUp") this.#move(-this.#maxVisible, false);
		else if (key === "pageDown") this.#move(this.#maxVisible, false);
		else if (key === "home") this.#selected = 0;
		else if (key === "end") this.#selected = Math.max(0, this.#items.length - 1);
		else if (isEnter(data, key)) {
			const item = this.getSelectedItem();
			if (item) this.onSelect?.(item);
		} else if (key === "escape" || key === "ctrl+c") this.onCancel?.();
	}

	render(width: number): string[] {
		if (this.#items.length === 0) return [truncate(this.#theme.noMatch("  No matching items"), width)];
		const count = Math.min(this.#maxVisible, this.#items.length);
		const start = windowStart(this.#selected, count, this.#items.length);
		const rows: string[] = [];
		for (let i = start; i < start + count; i++) {
			const item = this.#items[i];
			if (!item) break;
			const selected = i === this.#selected;
			const prefix = selected ? this.#theme.cursor : "  ";
			const prefixWidth = 2;
			const label = singleLine(item.label || item.value);
			const description = item.description ? singleLine(item.description) : undefined;
			if (description && width > 40) {
				const primary = Math.max(1, Math.min(PRIMARY_COLUMN, width - prefixWidth - 4));
				const primaryText = truncate(label, Math.max(1, primary - 2));
				const gap = " ".repeat(Math.max(1, primary - visibleWidth(primaryText)));
				const remaining = width - prefixWidth - visibleWidth(primaryText) - gap.length - 2;
				if (remaining > 10) {
					const descText = truncate(description, remaining);
					rows.push(
						selected
							? prefix + this.#theme.selectedText(primaryText) + this.#theme.description(gap + descText)
							: prefix + primaryText + this.#theme.description(gap + descText),
					);
					continue;
				}
			}
			const text = truncate(label, Math.max(1, width - prefixWidth - 2));
			rows.push(prefix + (selected ? this.#theme.selectedText(text) : text));
		}
		if (this.#items.length > count) {
			rows.push(truncate(this.#theme.scrollInfo(`  (${this.#selected + 1}/${this.#items.length})`), width));
		}
		return rows;
	}

	invalidate(): void {}
}

// ---------------------------------------------------------------------------
// SettingsList
// ---------------------------------------------------------------------------

export type SettingEditor = (currentValue: string, done: (selectedValue?: string) => void) => ExtensionRows;

export interface SettingItem {
	id: string;
	label: string;
	currentValue: string;
	description?: string;
	warning?: string;
	/** Enter/Space cycles to the next value. */
	values?: string[];
	/** Enter opens it in place; `done(v)` closes it and, when `v` is defined, applies it. */
	submenu?: SettingEditor;
	/** Marker dot on the row. */
	changed?: boolean;
	/** Non-interactive section heading, skipped by navigation. */
	heading?: boolean;
}

export interface SettingsListTheme {
	label(text: string, selected: boolean, changed: boolean): string;
	value(text: string, selected: boolean, changed: boolean): string;
	description(text: string): string;
	warning(text: string): string;
	warningMark: string;
	cursor: string;
	hint(text: string): string;
	heading(text: string): string;
	changedMark: string;
	track(text: string): string;
	thumb(text: string): string;
}

export function settingsListTheme(theme: ExtensionTheme): SettingsListTheme {
	return {
		label: (text, selected) => (selected ? theme.fg("accent", text) : text),
		value: (text, selected, changed) => theme.fg(selected || changed ? "accent" : "muted", text),
		description: text => theme.fg("muted", text),
		warning: text => theme.fg("warning", text),
		warningMark: "⚠",
		cursor: navCursor(theme),
		hint: text => theme.fg("dim", text),
		heading: text => theme.bold(theme.fg("accent", text)),
		changedMark: theme.fg("accent", "●"),
		track: text => theme.fg("dim", text),
		thumb: text => theme.fg("accent", text),
	};
}

export interface SettingsListOptions {
	layout?: "flat";
	hint?: string;
}

const MAX_LABEL_WIDTH = 30;
const DESCRIPTION_ROWS = 3;
const DEFAULT_HINT = "Enter/Space to change · Esc to cancel";

export class SettingsList implements ExtensionRows {
	#items: SettingItem[];
	#maxVisible: number;
	#theme: SettingsListTheme;
	#onChange: (id: string, value: string) => void;
	#onCancel: () => void;
	#options: SettingsListOptions;
	#selected = 0;
	#submenu: { id: string; rows: ExtensionRows } | undefined;

	constructor(
		items: SettingItem[],
		maxVisible: number,
		theme: SettingsListTheme,
		onChange: (id: string, value: string) => void,
		onCancel: () => void,
		options: SettingsListOptions = {},
	) {
		this.#items = items;
		this.#maxVisible = Math.max(1, maxVisible);
		this.#theme = theme;
		this.#onChange = onChange;
		this.#onCancel = onCancel;
		this.#options = options;
		this.#selected = this.#firstSelectable();
	}

	#firstSelectable(): number {
		const index = this.#items.findIndex(item => !item.heading);
		return index < 0 ? 0 : index;
	}

	setItems(items: SettingItem[]): void {
		const selectedId = this.getSelectedItem()?.id;
		const previous = this.#selected;
		this.#items = items;
		const kept = selectedId === undefined ? -1 : items.findIndex(item => !item.heading && item.id === selectedId);
		if (kept >= 0) {
			this.#selected = kept;
			return;
		}
		this.#selected = Math.max(0, Math.min(previous, items.length - 1));
		if (items[this.#selected]?.heading) this.#step(1);
	}

	updateValue(id: string, value: string): void {
		const item = this.#items.find(candidate => candidate.id === id);
		if (item) item.currentValue = value;
	}

	getSelectedItem(): SettingItem | undefined {
		const item = this.#items[this.#selected];
		return item && !item.heading ? item : undefined;
	}

	/** Moves to the next selectable row in `delta` direction, wrapping and skipping headings. */
	#step(delta: -1 | 1): void {
		const count = this.#items.length;
		for (let i = 1; i <= count; i++) {
			const index = (((this.#selected + delta * i) % count) + count) % count;
			if (!this.#items[index]?.heading) {
				this.#selected = index;
				return;
			}
		}
	}

	#jump(delta: number): void {
		const count = this.#items.length;
		if (count === 0) return;
		const target = Math.max(0, Math.min(this.#selected + delta, count - 1));
		this.#selected = target;
		if (!this.#items[target]?.heading) return;
		const direction = delta < 0 ? 1 : -1;
		let index = target;
		while (index >= 0 && index < count && this.#items[index]?.heading) index += direction;
		if (index < 0 || index >= count) {
			index = target;
			while (index >= 0 && index < count && this.#items[index]?.heading) index -= direction;
		}
		if (index >= 0 && index < count) this.#selected = index;
	}

	#boundary(first: boolean): void {
		const index = first
			? this.#items.findIndex(item => !item.heading)
			: this.#items.reduce((last, item, i) => (item.heading ? last : i), -1);
		if (index >= 0) this.#selected = index;
	}

	#activate(): void {
		const item = this.getSelectedItem();
		if (!item) return;
		if (item.submenu) {
			const id = item.id;
			const rows = item.submenu(item.currentValue, selected => {
				const open = this.#submenu;
				if (open?.id === id) {
					this.#submenu = undefined;
					open.rows.dispose?.();
				}
				if (selected !== undefined) {
					item.currentValue = selected;
					this.#onChange(id, selected);
				}
			});
			// done() may have run synchronously while the editor was being built.
			this.#submenu = { id, rows };
			return;
		}
		if (item.values && item.values.length > 0) {
			const index = item.values.indexOf(item.currentValue);
			const next = item.values[(index + 1) % item.values.length] ?? item.currentValue;
			item.currentValue = next;
			this.#onChange(item.id, next);
		}
	}

	handleInput(data: string): void {
		const key = keyOf(data);
		if (this.#submenu) {
			const { rows } = this.#submenu;
			if (rows.handleInput) rows.handleInput(data);
			else if (key === "escape") {
				this.#submenu = undefined;
				rows.dispose?.();
			}
			return;
		}
		switch (key) {
			case "up":
			case "k":
				this.#step(-1);
				return;
			case "down":
			case "j":
				this.#step(1);
				return;
			case "pageUp":
				this.#jump(-this.#maxVisible);
				return;
			case "pageDown":
				this.#jump(this.#maxVisible);
				return;
			case "home":
				this.#boundary(true);
				return;
			case "end":
				this.#boundary(false);
				return;
			case "escape":
			case "ctrl+c":
				this.#onCancel();
				return;
			default:
				break;
		}
		if (isEnter(data, key) || key === "space") this.#activate();
	}

	#warningMark(item: SettingItem): string {
		return item.warning ? ` ${this.#theme.warningMark}` : "";
	}

	#itemRow(item: SettingItem, index: number, labelWidth: number, width: number): string {
		if (item.heading) return truncate(`  ${this.#theme.heading(item.label)}`, width);
		const selected = index === this.#selected;
		const changed = item.changed === true;
		const prefix = selected ? this.#theme.cursor : "  ";
		const mark = this.#warningMark(item);
		const pad = " ".repeat(Math.max(0, labelWidth - visibleWidth(item.label + mark)));
		const label =
			this.#theme.label(item.label, selected, changed) + (mark ? this.#theme.warning(mark) : "") + pad;
		const separator = ` ${changed ? this.#theme.changedMark : " "} `;
		const valueWidth = Math.max(0, width - visibleWidth(prefix) - labelWidth - 3 - 2);
		const value = this.#theme.value(truncate(singleLine(item.currentValue), valueWidth, ""), selected, changed);
		return truncate(prefix + label + separator + value, width);
	}

	render(width: number): string[] {
		if (this.#submenu) return [...this.#submenu.rows.render(width)];
		const lines: string[] = [];
		const total = this.#items.length;
		if (total === 0) {
			lines.push(this.#theme.hint("  No settings available"));
		} else {
			const count = Math.min(this.#maxVisible, total);
			const start = windowStart(this.#selected, count, total);
			const labelWidth = Math.min(
				MAX_LABEL_WIDTH,
				Math.max(0, ...this.#items.filter(item => !item.heading).map(item => visibleWidth(item.label + this.#warningMark(item)))),
			);
			const overflow = total > count;
			const rowWidth = Math.max(0, width - (overflow ? 1 : 0));
			const thumbSize = Math.max(1, Math.round((count * count) / total));
			const maxStart = total - count;
			const thumbStart = maxStart > 0 ? Math.round((start / maxStart) * (count - thumbSize)) : 0;
			for (let row = 0; row < count; row++) {
				const item = this.#items[start + row];
				if (!item) break;
				let line = this.#itemRow(item, start + row, labelWidth, rowWidth);
				if (overflow) {
					const inThumb = row >= thumbStart && row < thumbStart + thumbSize;
					line = padTo(line, rowWidth) + (inThumb ? this.#theme.thumb(THUMB_GLYPH) : this.#theme.track(TRACK_GLYPH));
				}
				lines.push(line);
			}
			while (lines.length < this.#maxVisible) lines.push("");
		}

		lines.push("");
		const selected = this.getSelectedItem();
		const details: string[] = [];
		if (selected?.warning) {
			for (const line of wrap(`${this.#theme.warningMark} ${selected.warning}`, Math.max(1, width - 4))) {
				details.push(this.#theme.warning(`  ${line}`));
			}
		}
		if (selected?.description) {
			for (const line of wrap(selected.description, Math.max(1, width - 4))) {
				details.push(this.#theme.description(`  ${line}`));
			}
		}
		if (details.length > DESCRIPTION_ROWS) {
			details.length = DESCRIPTION_ROWS;
			details[DESCRIPTION_ROWS - 1] = truncate(`${details[DESCRIPTION_ROWS - 1]}…`, width);
		}
		while (details.length < DESCRIPTION_ROWS) details.push("");
		lines.push(...details);

		const hint = this.#options.hint ?? DEFAULT_HINT;
		if (hint !== "") {
			lines.push("");
			lines.push(truncate(this.#theme.hint(`  ${hint}`), width));
		}
		return lines;
	}

	invalidate(): void {}

	dispose(): void {
		const open = this.#submenu;
		this.#submenu = undefined;
		open?.rows.dispose?.();
	}
}
