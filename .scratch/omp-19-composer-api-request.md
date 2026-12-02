# Public APIs for composer animation and attachment rendering

## Problem

OMP 19 preserves the host-owned composer, but extensions cannot safely restore custom animated spinner glyphs inside the composer or customize how draft attachments are displayed. Plugins should not depend on private OMP internals or replace the host editor to do this.

## Requested APIs

- A documented way for an extension to request a composer redraw when extension-owned state changes, suitable for managed timers and cleaned up at session shutdown.
- A documented attachment-rendering or composition hook that exposes draft attachment data without taking ownership of the editor, draft text, cursor, IME, or undo behavior.

## Current public surface

`registerComposerShape` styles the composer chrome. `ctx.ui.composer` exposes key handlers, draft decorators, submit transforms, and shape selection. Managed timers are public, but there is no composer redraw hook or attachment-rendering hook.

## Compatibility constraints

Keep one composer owner. The hooks must work with OMP's supported terminal and Tern surfaces, preserve host editor behavior, and avoid undocumented imports or side effects such as repeatedly selecting a shape to force redraws.
