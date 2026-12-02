# 03 — Restore Glyph Studio on OMP 19

**What to build:** The Settings command opens Glyph Studio and preserves glyph preview, editing, and asset persistence on the supported TUI.

**Blocked by:** 01 — Decouple Settings from optional feature runtimes, 02 — Restore Settings on OMP 19

**Status:** ready-for-agent

- [ ] Interactive keyboard navigation and preview render correctly at narrow and ordinary terminal widths.
- [ ] Saving a glyph updates only its intended asset; cancellation leaves existing bytes and Root Plugin Configuration untouched.
- [ ] The root extension still loads when Prompt Border is absent; opening unavailable glyph features reports an accurate state.
