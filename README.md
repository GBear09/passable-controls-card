# Passable Controls Card

[![hacs_badge](https://img.shields.io/badge/HACS-Custom-orange.svg)](https://github.com/hacs/default)
[![version](https://img.shields.io/badge/version-v1.0.0-blue.svg)](https://github.com/GBear09/passable-controls-card/releases)
[![license](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

A **Material 3 Expressive (M3E)** general-purpose Settings & Controls hub card for Home Assistant Lovelace dashboards. Built as the interactive companion to `custom:passable-status-summary-card`, it replaces cluttered stacks of Bubble separators and individual tile cards with cohesive, tabbed Passable cards.

---

## Features

- **10+ Declarative M3E Control Blocks**: `toggle_grid`, `toggle_row`, `paired_time_rows`, `day_phase_timeline`, `time_grid`, `stepper_list`, `stepper_grid`, `slider`, `segmented`, `select_grid`, `action_bar` (`grid` / `transport`), `telemetry_strip`, and `status_rows`.
- **Connected M3 Expressive Tabs & Collapsible Sections**: Tuck rarely-changed timers, rates, or kiosk transitions one tap away while keeping daily toggles front and center.
- **Smart Master Actions & Inline 2-Tap Confirmation**: Auto-appearing `Reset All` / `Wake All` section pills and 4-second armed `confirm_mode: two_tap` danger buttons (zero native `window.confirm()`).
- **Full & Compact Summary Modes**: Supports `display_mode: full | summary`, `detail_mode: expand | popup`, and `alert_layout: auto | strip | compact | badge` for seamless parity across phones and fixed-height wall panels.
- **Passable Family Parity**: Local Lit extraction (zero CDN imports), `--md-sys-color-surface-container*` & `--md-sys-motion-expressive*` tokens, Nerwyn Material You v5 Light/Dark theme safety, `getGridOptions()`, `prefers-reduced-motion`, and Visual UI Editor.

---

## Installation (HACS)

1. Open **HACS → Frontend → Custom repositories**.
2. Add `https://github.com/GBear09/passable-controls-card` with category **Dashboard**.
3. Install **Passable Controls Card** and reload your browser.

---

## Configuration Examples

### 1. Home Modes, Overrides & Timers

```yaml
type: custom:passable-controls-card
title: Home Modes & Overrides
icon: mdi:tune-variant
accent: primary
status_summary:
  - mode: count_on
    entities:
      - switch.simulate_presence_away_mode
      - input_boolean.away_mode_all_lights_bypass
      - input_boolean.living_room_auto_light_bypass
      - input_boolean.kitchen_auto_light_bypass
    active_label: "{count} Override"
    active_label_plural: "{count} Overrides"
    idle_label: All Normal
    active_tone: warning
tabs:
  - id: overrides
    label: Modes & Bypasses
    sections:
      - type: toggle_row
        title: Home Modes
        items:
          - entity: input_boolean.guest_mode
            name: Guest Mode
            subtitle: Pauses away locks & alarms
            subtitle_entity: input_number.guest_mode_reminder_hours
            subtitle_template: "Pauses away locks · {value} reminder"
      - type: toggle_grid
        title: Auto-Light Bypasses
        variant: dot
        tone: warning
        header_action:
          type: turn_off_all
          label: Reset All
          idle_text: All automated
        items:
          - entity: input_boolean.living_room_auto_light_bypass
            name: Living Room
          - entity: input_boolean.kitchen_auto_light_bypass
            name: Kitchen
      - type: toggle_grid
        title: HVAC Eco Mode
        tone: success
        items:
          - entity: input_boolean.eco_mode_upstairs
            name: Upstairs
            on_text: Eco On
            off_text: Normal
          - entity: input_boolean.eco_mode_downstairs
            name: Downstairs
            on_text: Eco On
            off_text: Normal
  - id: timers
    label: Timers & Rates
    sections:
      - type: stepper_list
        title: Timers & Delays
        items:
          - entity: input_number.away_mode_delay
          - entity: input_number.open_door_timer
      - type: telemetry_strip
        title: Utility Rates
        columns: 3
        items:
          - entity: sensor.national_grid_electric_import_rate
            name: Import
            prefix: "$"
            decimals: 3
            unit: /kWh
```

### 2. Family Sleep & Day Phases

```yaml
type: custom:passable-controls-card
title: Sleep & Schedules
icon: mdi:bed-clock
accent: purple
tabs:
  - id: family
    label: Family Sleep
    sections:
      - type: paired_time_rows
        title: Family Bedtimes
        tone: purple
        header_action:
          type: turn_off_all
          label: Wake All
          tone: purple
        items:
          - entity: input_boolean.bedtime_madeleine
            time_entity: input_datetime.madeleine_s_bedtime
            name: Madeleine
            active_badge: Bedtime
          - entity: input_boolean.bedtime_max
            secondary_entity: input_boolean.naptime_max
            secondary_label: Nap
            time_entity: input_datetime.max_s_bedtime
            name: Max
            active_badge: Bedtime
  - id: phases
    label: Day Phases
    sections:
      - type: day_phase_timeline
        title: 24-Hour House Schedule
        morning_start_entity: input_datetime.morning_start_weekdays
        morning_stop_entity: input_datetime.morning_stop
        late_night_entity: input_datetime.late_night_start
        items:
          - entity: input_datetime.morning_start_weekdays
            name: Morning (Weekdays)
          - entity: input_datetime.morning_start_weekends
            name: Morning (Weekends)
          - entity: input_datetime.morning_stop
            name: Morning Stop
          - entity: input_datetime.late_night_start
            name: Late Night Start
```

### 3. Wall Panel Display, Slideshow & Kiosk

```yaml
type: custom:passable-controls-card
title: Kitchen Wall Panel
icon: mdi:tablet-dashboard
subtitle_entities:
  - entity: input_boolean.kitchen_wall_panel_auto_control
    on_text: Auto
    off_text: Manual
  - entity: light.touchkio_ha_wall_panel_display
    attribute: brightness_pct
    suffix: "%"
    off_text: "Off"
  - entity: sensor.kitchen_wall_panel_smoothed_lux
    suffix: " lx"
quick_actions:
  - entity: light.touchkio_ha_wall_panel_display
    action: toggle
    icon: mdi:power
    tooltip: Display Power
  - entity: button.touchkio_ha_wall_panel_refresh
    action: press
    icon: mdi:refresh
    tooltip: Reload Dashboard
tabs:
  - id: display
    label: Display
    sections:
      - type: slider
        entity: light.touchkio_ha_wall_panel_display
        name: Display Brightness
        marker_entity: sensor.kitchen_wall_panel_target_brightness
        marker_label: Target
        badge_entity: sensor.kitchen_wall_panel_smoothed_lux
      - type: toggle_grid
        items:
          - entity: input_boolean.kitchen_wall_panel_auto_control
            name: Auto Control
            on_text: Lux Adaptive
            off_text: Manual
          - entity: input_boolean.kitchen_wall_panel_screensaver
            name: Screensaver
            tone: warning
            on_text: Photos On
            off_text: "Off"
      - type: stepper_grid
        title: Auto-Brightness Range
        items:
          - entity: input_number.kitchen_wall_panel_min_brightness
            name: Min
          - entity: input_number.kitchen_wall_panel_max_brightness
            name: Max
  - id: slideshow
    label: Slideshow
    sections:
      - type: action_bar
        style: transport
        banner_title: Horst Family Album
        status_entity: switch.kitchen_album_slideshow_horst_family_pause_slideshow
        status_on_text: Paused
        status_off_text: Playing
        items:
          - entity: button.kitchen_album_slideshow_horst_family_previous_slide
            icon: mdi:skip-previous
            name: Previous
          - entity: switch.kitchen_album_slideshow_horst_family_pause_slideshow
            primary: true
            on_label: Resume
            off_label: Pause
            on_icon: mdi:play
            off_icon: mdi:pause
          - entity: button.kitchen_album_slideshow_horst_family_next_slide
            icon: mdi:skip-next
            name: Next
        secondary_items:
          - entity: button.kitchen_album_slideshow_horst_family_refresh_album
            name: Refresh Album
            icon: mdi:cloud-refresh
          - entity: button.kitchen_album_slideshow_horst_family_hide_current_photo
            name: Hide Photo
            icon: mdi:eye-off
            confirm_mode: two_tap
            confirm_label: Tap to Hide!
      - type: segmented
        items:
          - entity: select.kitchen_album_slideshow_horst_family_orientation_mismatch_mode
            name: Portrait Mode
          - entity: select.kitchen_album_slideshow_horst_family_fill_mode
            name: Fill Mode
```

---

## Top-Level Options

| Option | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `title` | string | `"Controls"` | Card header title. |
| `subtitle` | string | `""` | Static subtitle (overridden if `subtitle_entities` is set). |
| `subtitle_entities` | list | `[]` | Live entity/attribute snippets joined with `·` in the header. |
| `icon` | string | `"mdi:tune-variant"` | Leading header icon inside the tonal M3 icon well. |
| `accent` | string | `"primary"` | Accent role: `primary`, `warning`, `success`, `purple`, `info`, `danger`. |
| `display_mode` | string | `"full"` | `full` (inline card) or `summary` (single-line strip + expand/popup). |
| `detail_mode` | string | `"expand"` | When `summary`: `expand` (inline drawer) or `popup` (M3 dialog). |
| `alert_layout` | string | `"auto"` | `auto`, `strip`, `compact`, or `badge` for status chips in summary mode. |
| `show_header` | boolean | `true` | Toggle card header visibility in `full` mode. |
| `status_summary` | object/list | — | Live status/alert pill rules (`count_on`, `list_on`, `entity_state`). |
| `quick_actions` | list | `[]` | Right-pinned circular `.icon-circle-btn` header controls. |
| `tabs` | list | `[]` | Connected M3 tab definitions (`id`, `label`, `icon`, `sections`). |
| `sections` | list | `[]` | Control sections when not using `tabs`. |

---

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.
