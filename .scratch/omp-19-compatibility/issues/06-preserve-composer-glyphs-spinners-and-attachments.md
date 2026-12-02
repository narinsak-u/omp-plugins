# 06 — Preserve composer glyphs, spinners, and attachments

**What to build:** Existing Prompt Border glyph animations, working indicators, and attachment presentation remain visible and correctly timed with OMP 19 public APIs.

**Blocked by:** OMP public API support for timed composer redraw and custom attachment rendering (not present in OMP 19.4.1; ticket 04 is complete).

**Status:** blocked — preserve behavior; do not use private APIs or silently accept loss.

- [ ] Configured glyph assets and spinner frames render at the intended positions during work and editing.
- [ ] Attachments retain their user-visible presentation and do not erase draft text, cursor, or Context Rail behavior.
- [ ] No required behavior silently degrades when old internal modules are unavailable; any concrete public-API limitation blocks completion pending explicit approval.
- [ ] Interactive TTY checks cover animation teardown and prompt focus across Agent Session changes.
