# Changelog

All notable changes to **Passable Controls Card** will be documented in this file.

## [1.0.0] - 2026-12-13

### Added
- Initial release of `custom:passable-controls-card` built on the **Passable Material 3 Expressive (M3E)** design system.
- Connected M3 Expressive tab groups (`.popup-tabs` / `.popup-tab`) and single-view section layouts.
- Full suite of declarative M3 control section primitives:
  - `toggle_grid` (icon chips or compact dot pills) with optional `reset_all` / `turn_off_all` section header pill.
  - `toggle_row` / `toggle_rows` with M3 switches and optional dynamic subtitle entities.
  - `paired_time_rows` combining a live toggle, optional secondary pill toggle (e.g. Nap), and inline `input_datetime` time picker.
  - `day_phase_timeline` (live 24-hour visual Morning / Daytime / Late Night bar) and `time_grid`.
  - `stepper_list` and `stepper_grid` with press-and-hold stepping and automatic domain/min/max/step detection for `input_number` & `number`.
  - `slider` using Passable M3E `.slider-track` + `.dimmer-range` styling with optional `marker_entity` target pin and `badge_entity` telemetry chip.
  - `segmented` connected pill selectors and `select_row` / `select_grid` dropdowns for `select` & `input_select`.
  - `action_bar` (`grid`, `pills`, and `transport` layouts) with inline 2-tap armed confirmation (`confirm_mode: "two_tap"`, zero native `window.confirm()`).
  - `telemetry_strip` and `status_rows` (including smart future/past countdown badges for `input_datetime`).
- Dynamic header telemetry (`subtitle_entities`), live status summary pills (`status_summary`), and right-pinned circular `quick_actions`.
- `display_mode: "full" | "summary"` with `detail_mode: "expand" | "popup"` and `alert_layout: "auto" | "strip" | "compact" | "badge"` parity across phones and wall panels.
- M3 Expressive popup dialog with leading-left `.close-button`, mobile bottom-sheet drag-to-dismiss, and scroll guard.
- Visual UI Editor (`passable-controls-card-editor`), `getGridOptions()`, `prefers-reduced-motion`, and zero-CDN local Lit extraction.
