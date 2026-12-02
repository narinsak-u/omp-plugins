import { decodeKey } from "@oh-my-pi/pi-tui/driver/input/keys";

const DECODE_CONTEXT = { kitty: false, backspaceIsCtrl: false } as const;

/**
 * Chord id of one raw input sequence, as a `ctx.ui.custom` rows object's `handleInput` receives it:
 * `escape`, `enter`, `up`, `ctrl+c`, `shift+tab`, `j`, `shift+j`. Undefined when the sequence is not a key.
 */
export function keyOf(data: string): string | undefined {
	return decodeKey(data, DECODE_CONTEXT)?.id;
}
