## Problem Statement

The current OMP plugins depend on OMP 18-era TUI components, a custom editor, and internal SDK modules. On OMP 19, selected extensions may fail to load or lose interactive behavior; installing successfully or passing a typecheck does not establish that the user's commands, configuration, composer, and Agent Session behavior still work. The root Settings extension also imports optional feature runtimes, so enabling an unrelated feature can load Prompt Border unexpectedly.

## Solution

Make every root extension and the separately distributed pstack extension work on OMP 19.4.0 and later stable OMP releases without requiring OMP 18 compatibility. Keep the same user-visible commands, Root Plugin Configuration, Agent Session behavior, Project Integrations, safety prompts, and display behavior. Migrate the composer and custom views to supported reactive APIs, isolate optional features, and verify each selected feature in a disposable real OMP installation and interactive terminal. Treat any functionality that cannot be preserved as a release-blocking decision requiring specific user approval, not an automatic or silent fallback.

## User Stories

1. As an OMP user, I want the root plugin to load on OMP 19.4.0, so that `/omp-plugins` remains available.
2. As an OMP user, I want each selectable feature to install and load independently, so that enabling one feature does not activate an unrelated feature.
3. As a Settings user, I want Settings to open without optional features installed, so that configuration remains accessible in a minimal installation.
4. As a Settings user, I want selecting Ponytail or Caveman not to load Prompt Border, so that feature selection matches what I enabled.
5. As a Settings user, I want my Root Plugin Configuration and valid legacy feature settings migrated without losing unknown fields, so that an upgrade preserves my choices.
6. As a Settings user, I want an invalid Root Plugin Configuration left untouched, so that an upgrade does not overwrite data I need to repair.
7. As a Settings user, I want Apply to persist validated staged changes and Cancel or Reload to discard drafts, so that I can explore settings without accidental writes.
8. As a Settings user, I want Plugin Lifecycle State shown as a next-start fact rather than a live toggle, so that the interface does not imply OMP unloaded a feature mid-session.
9. As a Prompt Border user, I want my border styles and layouts preserved, so that my prompt still looks and behaves as configured.
10. As a Context Rail user, I want inside, above, and below Placement to remain meaningful, so that the rail appears at my chosen location.
11. As a Context Rail user, I want the rail to keep displaying context usage and compaction boundaries, so that I can see relevant usage limits.
12. As a Context Rail user, I want the Native Context Gauge and my plugin-owned rail to remain independent, so that either or both can be enabled.
13. As a Prompt Border user, I want my configured glyph assets, custom spinner behavior, and attachment presentation preserved, so that the composer does not silently lose existing features.
14. As a user of interactive settings and overlays, I want keyboard navigation, focus, scrolling, confirmations, and dismissal to work in the terminal, so that the UI remains usable without a mouse.
15. As a user of read-only status overlays, I want Enter or Escape to dismiss them without sending a prompt or aborting work, so that inspecting status is safe.
16. As a Shared Display user, I want one Display Host to compose each enabled Display Producer's Status Segment in the established order, so that the display remains coherent.
17. As a Shared Display user, I want producers to recover from different feature load orders and session changes, so that the display does not show stale segments.
18. As a Headroom user, I want compression status, health, Headroom Savings, and configuration to survive the migration, so that an External Proxy remains observable without the plugin managing its lifecycle.
19. As an RTK user, I want supported shell commands rewritten only when safe and RTK Savings reported, so that command results and exit behavior remain trustworthy.
20. As a CodeGraph user, I want my Project Integration policy and Ready Integration status preserved, so that guidance remains conditional on a usable integration.
21. As a Beads user, I want on-demand commands and issue-status display preserved, so that merely having Beads available does not authorize unrelated issue operations.
22. As a process-monitor user, I want Leftover Processes and Stop Candidates identified correctly, so that I do not confuse suggestions with proof that a process is safe to kill.
23. As a process-monitor user, I want explicit confirmation before terminating a process, so that migration does not weaken the existing safety boundary.
24. As a skill-stats user, I want Skill Uses, attribution, reset points, and dashboards to remain available, so that my history remains useful.
25. As a Ponytail user, I want my Instruction Mode, Mode Level, and Session Override behavior retained, so that mode changes still apply to the intended Agent Session.
26. As a Caveman user, I want my Instruction Mode, Mode Level, and Session Override behavior retained, so that mode changes still apply to the intended Agent Session.
27. As a pstack user, I want its commands, model roles, guards, and subagent behavior to load from its separate package, so that installing the root plugin does not displace it.
28. As a theme-pack user, I want Catppuccin themes to remain discoverable and valid, so that the SDK migration does not break the separately packaged themes.
29. As an OMP user, I want commands invoked without an interactive terminal to return useful results or a clear unsupported-UI outcome, so that headless operation is not silently broken.
30. As an OMP user, I want UI views that can use supported reactive nodes to work in Tern where practical, so that the migration does not needlessly restrict supported surfaces.
31. As an OMP user, I want tool hooks, events, and Agent Session lifecycle behavior preserved across root features, so that commands and integrations behave consistently after reloads or new sessions.
32. As a maintainer, I want every root feature and pstack validated against a real OMP binary in an isolated installation, so that loading and command failures are caught without changing my live plugin registry.
33. As a maintainer, I want interactive TTY checks beyond install, list, and doctor, so that a successful manifest check cannot hide broken keyboard or composer behavior.
34. As a maintainer, I want the OMP 19.4.0 minimum and latest stable release required in CI, so that the documented floor and forward compatibility are both checked.
35. As an upgrade user, I want the supported minimum and any specifically approved behavior differences documented, so that I know what the update guarantees.

## Implementation Decisions

- The supported host minimum and development SDK baseline are OMP 19.4.0. Pin development SDK dependencies consistently, set peers to the oldest version actually verified, and keep the lockfile aligned. Require both minimum and latest stable CI targets; they may be the same release initially.
- Migrate Settings and all ten root features: Headroom, Prompt Border, Shared Display, Ponytail, Caveman, CodeGraph, Beads, RTK, process monitor, and skill stats. Migrate pstack as a separately installed extension. Audit the Catppuccin theme pack as theme metadata and assets rather than treating it as an extension.
- Keep one canonical Root Plugin Configuration, existing section-aware migration rules, defaults, and feature command semantics. Separate pure optional-feature metadata/configuration from runtime entry points, including the Settings and Glyph Studio dependencies, so optional extensions can truly be absent.
- Replace removed OMP component classes and legacy custom-view assumptions with supported reactive nodes, signals, or rows objects. Interactive rows can handle input but need explicit repaint; nodes use modern key events and reactive rendering. Use public width utilities and current overlay/focus host interfaces.
- Keep terminal TTY behavior and graceful headless command behavior as the required surfaces. Prefer nodes where they also work in Tern; identical Tern rendering is not required.
- Keep Prompt Border the single owner of composer border chrome and the inside Context Rail, per ADR-0011. Register a public composer shape and use composer hooks instead of inheriting a custom editor. The host owns editor text; above/below rail placement can use widgets.
- Preserve configured border styles/layouts, Context Rail behavior, spinner and attachment presentation where supported. If any existing user-visible behavior cannot be preserved with public APIs, stop and request an explicit exception for that exact difference before declaring completion. Remove silent catch-and-disable behavior for required features.
- Preserve the Shared Display EventBus snapshot/replay protocol and sole Display Host from ADR-0003; producers do not become independent widget owners.
- Preserve Root Plugin Configuration staging, section-aware migration, and next-start Plugin Lifecycle State from ADR-0004; do not replace Settings with live plugin loading.
- Keep Project Integration readiness and policy distinct from feature installation; keep Headroom's External Proxy lifecycle external to the plugin.
- Preserve process-monitor termination confirmation and RTK command-rewriting safety as hard behavior boundaries.
- Verify installation in a disposable OMP environment. The umbrella root selector contains the ten root features; pstack is a separate package and must not be installed a second time from the same Git repository in a way that displaces the root plugin. Publishing the fork or changing a user's live plugin registry requires separate authority.
- Update CI to use a frozen Bun lockfile, existing workspace checks, targeted regressions, isolated extension loading, and interactive terminal smoke. Update user documentation with the 19.4.0 minimum and only approved exceptions.

## Testing Decisions

- **Primary seam: the real OMP host boundary.** In a disposable home and plugin registry, install or link the root feature selection and separately installed pstack, then invoke representative commands and interactive terminal flows through OMP 19.4.0 and the latest stable binary. Assert observable registration, output, rendering, focus/keyboard behavior, session changes, and absence of cross-feature loading. This is the highest existing seam and the one that catches missing exports and runtime import failures that mocks and typechecks miss.
- Keep the existing package-level Bun test seams for deterministic cases the real host cannot cheaply isolate: Root Plugin Configuration migration and Apply/Cancel/Reload, optional-feature absence, Shared Display EventBus snapshots, command effects, Instruction Modes, RTK rewriting, process confirmation, lifecycle hooks, and pstack subagent guards. Prior art includes Settings' staged-draft tests, Prompt Border's disposable-home command scenarios, and per-feature command/session harnesses; adapt these rather than inventing a parallel test framework.
- Good tests assert consumer-visible outcomes and safety invariants, not class names, registration call counts, source text, or superficial not-throw behavior. Test each requested error/absence path and the affected callers; do not equate install/doctor/typecheck with interactive correctness. `doctor --json` requires inspecting its reported errors because its exit status alone can be successful.
- Deterministic CI may substitute controlled local dependencies for external CLIs/services. Validate real OMP installation and TTY interaction on both version targets; live External Proxy and third-party service smoke is optional and separately reported, not a required private-infrastructure dependency for every PR.
- Audit the theme pack's declared theme assets as data, rather than forcing theme files through extension-registration tests.

## Out of Scope

- OMP 18 compatibility, legacy-TUI adapters, or claiming support for untested 19.0–19.3 hosts.
- Replacing the Native Context Gauge, splitting Prompt Border and the inside Context Rail into competing composer shapes, or changing the Shared Display host/protocol architecture.
- Reworking Root Plugin Configuration semantics, automatically enabling/disabling plugins in a running session, or automatically initializing Project Integrations.
- Pixel-identical Tern presentation, interactive custom views in headless modes, or CI infrastructure that requires a private live Headroom proxy on every PR.
- Deploying the fork, installing into a user's live OMP environment, upgrading external CLIs/services, or granting blanket acceptance of behavior loss.

## Further Notes

- This spec expands the migration plan already agreed in the grilling session and follows ADR-0011 (composer ownership), ADR-0003 (Shared Display host), and ADR-0004 (configuration and commands). ADR-0001's old custom-editor rationale is superseded.
- The proposed test seams match the user's previously stated expectation: hermetic CI plus real isolated OMP installation and interactive TTY checks, without touching the live plugin registry.
- The tagged OMP 19.4.0 migration prose contains a self-referential `pi-tui` typo, while tagged source and published package exports confirm that the reactive package exists. Use the tagged API and the source-backed research note when implementing, rather than stale unversioned composer examples.
- Published-fork installation is final verification after separate publishing authority; before publication, validate local checkout links in the disposable environment.

