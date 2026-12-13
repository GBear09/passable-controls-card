/**
 * Passable Controls Card
 * Version: 1.0.0
 * GitHub: https://github.com/GBear09/passable-controls-card
 *
 * Material 3 Expressive (M3E) general-purpose settings & controls hub for Home Assistant.
 * Consolidates scattered toggles, sliders, numeric steppers, schedules, segmented mode
 * selectors, transport/action bars, and read-only telemetry into cohesive Passable cards
 * with connected M3 tabs, optional single-line summary strip + inline expand / M3 popup,
 * inline 2-tap confirmation, and full Visual UI Editor.
 */

const CARD_VERSION = "1.0.0";

const LitElement = Object.getPrototypeOf(
  customElements.get("ha-panel-lovelace") ||
    customElements.get("hui-entities-card") ||
    customElements.get("hui-masonry-view") ||
    customElements.get("hc-main")
);
const html = LitElement.prototype.html;
const css = LitElement.prototype.css;

console.info(
  `%c PASSABLE-CONTROLS-CARD %c v${CARD_VERSION} IS LOADED `,
  "color: white; background: #0284c7; font-weight: bold; padding: 2px 6px; border-radius: 4px 0 0 4px;",
  "color: #0284c7; background: #e0f2fe; font-weight: bold; padding: 2px 6px; border-radius: 0 4px 4px 0;"
);

const VALID_TONES = ["primary", "warning", "success", "purple", "info", "danger", "neutral"];

function normalizeTone(tone, fallback = "primary") {
  const t = String(tone || fallback).toLowerCase();
  return VALID_TONES.includes(t) ? t : fallback;
}

function getDomain(entityId) {
  if (!entityId || typeof entityId !== "string") return "";
  const idx = entityId.indexOf(".");
  return idx > 0 ? entityId.slice(0, idx) : "";
}

function formatOptionLabel(raw) {
  if (raw === null || raw === undefined) return "";
  return String(raw)
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function parseNum(val, fallback = null) {
  if (val === null || val === undefined || val === "") return fallback;
  const n = typeof val === "number" ? val : parseFloat(val);
  return Number.isFinite(n) ? n : fallback;
}

function countDecimals(step) {
  const s = String(step ?? 1);
  if (!s.includes(".")) return 0;
  return s.split(".")[1].length;
}

function formatTime12h(raw) {
  if (!raw || raw === "unavailable" || raw === "unknown") return "--:--";
  const match = String(raw).match(/(\d{1,2}):(\d{2})/);
  if (!match) return String(raw);
  let h = parseInt(match[1], 10);
  const m = match[2];
  const ampm = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return `${h}:${m} ${ampm}`;
}

function extractTimeHHMM(raw) {
  if (!raw || raw === "unavailable" || raw === "unknown") return "00:00";
  const match = String(raw).match(/(\d{1,2}):(\d{2})/);
  if (!match) return "00:00";
  return `${match[1].padStart(2, "0")}:${match[2]}`;
}

function timeToPercent(raw) {
  const hhmm = extractTimeHHMM(raw);
  const [h, m] = hhmm.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return Math.min(100, Math.max(0, ((h * 60 + m) / 1440) * 100));
}

function formatDateTimeFriendly(raw) {
  if (!raw || raw === "unavailable" || raw === "unknown") return "Unavailable";
  const parsed = new Date(String(raw).replace(" ", "T"));
  if (isNaN(parsed.getTime())) return String(raw);
  return parsed.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function getRelativeCountdown(raw) {
  if (!raw || raw === "unavailable" || raw === "unknown") {
    return { active: false, label: "Inactive", detail: "Not set" };
  }
  const parsed = new Date(String(raw).replace(" ", "T"));
  if (isNaN(parsed.getTime())) {
    return { active: false, label: "Inactive", detail: String(raw) };
  }
  const diffMs = parsed.getTime() - Date.now();
  if (diffMs > 0) {
    const mins = Math.ceil(diffMs / 60000);
    const label = mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m left` : `${mins}m left`;
    return {
      active: true,
      label,
      detail: `Ends ${formatDateTimeFriendly(raw)}`,
    };
  }
  return {
    active: false,
    label: "Inactive",
    detail: `Last ended ${formatDateTimeFriendly(raw)}`,
  };
}

function isEntityActive(stateObj, activeStates = null) {
  if (!stateObj) return false;
  const st = String(stateObj.state ?? "").toLowerCase();
  if (Array.isArray(activeStates) && activeStates.length > 0) {
    return activeStates.map((s) => String(s).toLowerCase()).includes(st);
  }
  return ["on", "open", "playing", "active", "home", "locked", "true"].includes(st);
}

function getLightBrightnessPct(stateObj) {
  if (!stateObj || stateObj.state !== "on") return 0;
  const raw = parseNum(stateObj.attributes?.brightness, null);
  if (raw === null) return 100;
  return Math.round((raw / 255) * 100);
}

class PassableControlsCard extends LitElement {
  static get properties() {
    return {
      hass: { type: Object },
      config: { type: Object },
      _activeTab: { state: true },
      _expanded: { state: true },
      _modalOpen: { state: true },
      _modalClosing: { state: true },
      _collapsedSections: { state: true },
      _armedActions: { state: true },
      _dragValues: { state: true },
      _busyEntities: { state: true },
      _toastMessage: { state: true },
      _toastVisible: { state: true },
    };
  }

  static getConfigElement() {
    return document.createElement("passable-controls-card-editor");
  }

  static getStubConfig(hass) {
    const booleans = hass?.states
      ? Object.keys(hass.states)
          .filter((id) => id.startsWith("input_boolean.") || id.startsWith("switch."))
          .slice(0, 4)
      : ["input_boolean.guest_mode"];
    return {
      type: "custom:passable-controls-card",
      title: "Home Controls",
      subtitle: "Quick Settings & Overrides",
      icon: "mdi:tune-variant",
      accent: "primary",
      display_mode: "full",
      detail_mode: "expand",
      alert_layout: "auto",
      show_header: true,
      sections: [
        {
          type: "toggle_grid",
          title: "Quick Toggles",
          columns: 2,
          items: booleans.map((entity) => ({ entity })),
        },
      ],
    };
  }

  constructor() {
    super();
    this._activeTab = "";
    this._expanded = false;
    this._modalOpen = false;
    this._modalClosing = false;
    this._collapsedSections = {};
    this._armedActions = {};
    this._armTimers = new Map();
    this._dragValues = {};
    this._busyEntities = {};
    this._toastMessage = "";
    this._toastVisible = false;
    this._toastTimer = null;
    this._closeModalTimer = null;
    this._holdTimeout = null;
    this._holdInterval = null;
    this._popupTouchStartY = undefined;
    this._popupTouchStartX = undefined;
    this._popupTouchCurrentY = undefined;
    this._popupTouchTarget = null;
    this._popupTouchDragging = false;
    this._popupTouchLockedHorizontal = false;
    this._scrollLockedElements = null;
    this._scrollGuardOverlay = null;
    this._guardTouchY = 0;
    this._guardTouchX = 0;

    this._onOverlayWheel = this._onOverlayWheel.bind(this);
    this._onOverlayTouchStart = this._onOverlayTouchStart.bind(this);
    this._onOverlayTouchMove = this._onOverlayTouchMove.bind(this);
    this._handlePopupTouchStart = this._handlePopupTouchStart.bind(this);
    this._handlePopupTouchMove = this._handlePopupTouchMove.bind(this);
    this._handlePopupTouchEnd = this._handlePopupTouchEnd.bind(this);
    this._onKeyDown = (ev) => {
      if (ev.key === "Escape" && this._modalOpen) {
        this._closeModal();
      }
    };
  }

  setConfig(config) {
    if (!config) {
      throw new Error("Invalid Passable Controls Card configuration");
    }
    const rawDisplay = String(config.display_mode || "full").toLowerCase();
    const displayMode = rawDisplay === "summary" ? "summary" : "full";
    const detailMode = String(config.detail_mode || "expand").toLowerCase() === "popup" ? "popup" : "expand";
    const rawAlertLayout = String(config.alert_layout || "auto").toLowerCase();
    const alertLayout = ["auto", "strip", "compact", "badge"].includes(rawAlertLayout)
      ? rawAlertLayout
      : "auto";
    const tabs = Array.isArray(config.tabs) ? config.tabs : [];
    const sections = Array.isArray(config.sections) ? config.sections : [];

    this.config = {
      title: "Controls",
      subtitle: "",
      icon: "mdi:tune-variant",
      accent: "primary",
      show_header: true,
      quick_actions: [],
      subtitle_entities: [],
      ...config,
      display_mode: displayMode,
      detail_mode: detailMode,
      alert_layout: alertLayout,
      accent: normalizeTone(config.accent, "primary"),
      tabs,
      sections,
    };

    if (tabs.length > 0) {
      const tabIds = tabs.map((t, idx) => String(t.id || `tab_${idx}`));
      if (!this._activeTab || !tabIds.includes(this._activeTab)) {
        const defaultId = config.default_tab ? String(config.default_tab) : "";
        this._activeTab = tabIds.includes(defaultId) ? defaultId : tabIds[0];
      }
    } else {
      this._activeTab = "";
    }

    if (detailMode === "popup") {
      this._expanded = false;
    }

    // Seed default collapsed states for collapsible sections
    const collapsed = { ...this._collapsedSections };
    const allSections = [
      ...sections,
      ...tabs.flatMap((t) => (Array.isArray(t.sections) ? t.sections : [])),
    ];
    allSections.forEach((sec, idx) => {
      const key = sec.id || `${sec.type || "sec"}_${sec.title || idx}`;
      if (sec.collapsible && collapsed[key] === undefined) {
        collapsed[key] = sec.default_collapsed === true;
      }
    });
    this._collapsedSections = collapsed;
  }

  getCardSize() {
    if (this.config?.display_mode === "summary") {
      return this._expanded ? 6 : 2;
    }
    const activeSections = this._getActiveSections();
    return Math.max(3, Math.min(10, 2 + activeSections.length * 2));
  }

  getGridOptions() {
    if (this.config?.display_mode === "summary") {
      return {
        columns: 12,
        min_columns: 4,
        rows: this.config.detail_mode === "popup" ? 2 : "auto",
        min_rows: 1,
      };
    }
    return {
      columns: 12,
      min_columns: 6,
      rows: "auto",
      min_rows: 3,
    };
  }

  connectedCallback() {
    super.connectedCallback();
    window.addEventListener("keydown", this._onKeyDown);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener("keydown", this._onKeyDown);
    if (this._toastTimer) clearTimeout(this._toastTimer);
    if (this._closeModalTimer) clearTimeout(this._closeModalTimer);
    this._stopHold();
    for (const timer of this._armTimers.values()) {
      clearTimeout(timer);
    }
    this._armTimers.clear();
    this._detachOverlayScrollGuard();
    this._unlockBackgroundScroll();
  }

  updated() {
    if (this._modalOpen) {
      this._attachOverlayScrollGuard();
    } else {
      this._detachOverlayScrollGuard();
    }
  }

  // --- SCROLL GUARD & POPUP LIFECYCLE (Passable Parity) ---
  _openModal() {
    if (this._closeModalTimer) {
      clearTimeout(this._closeModalTimer);
      this._closeModalTimer = null;
    }
    this._modalClosing = false;
    this._modalOpen = true;
    this._lockBackgroundScroll();
  }

  _closeModal() {
    if (!this._modalOpen || this._modalClosing) return;
    this._modalClosing = true;
    this._closeModalTimer = setTimeout(() => {
      this._modalOpen = false;
      this._modalClosing = false;
      this._detachOverlayScrollGuard();
      this._unlockBackgroundScroll();
    }, 180);
  }

  _lockBackgroundScroll() {
    if (this._scrollLockedElements) return;
    const locked = [];
    let el = this;
    while (el) {
      if (el instanceof HTMLElement) {
        const style = window.getComputedStyle(el);
        if (/(auto|scroll)/.test(style.overflowY || "")) {
          locked.push({ el, prev: el.style.overflowY });
          el.style.overflowY = "hidden";
        }
      }
      el = el.parentElement || el.getRootNode?.()?.host || null;
    }
    if (document.body) {
      locked.push({ el: document.body, prev: document.body.style.overflow });
      document.body.style.overflow = "hidden";
    }
    this._scrollLockedElements = locked;
  }

  _unlockBackgroundScroll() {
    if (!this._scrollLockedElements) return;
    for (const item of this._scrollLockedElements) {
      if (item.el === document.body) {
        item.el.style.overflow = item.prev;
      } else {
        item.el.style.overflowY = item.prev;
      }
    }
    this._scrollLockedElements = null;
  }

  _attachOverlayScrollGuard() {
    const overlay = this.shadowRoot?.querySelector(".popup-overlay");
    if (!overlay || this._scrollGuardOverlay === overlay) return;
    this._detachOverlayScrollGuard();
    overlay.addEventListener("wheel", this._onOverlayWheel, { passive: false });
    overlay.addEventListener("touchstart", this._onOverlayTouchStart, { passive: true });
    overlay.addEventListener("touchmove", this._onOverlayTouchMove, { passive: false });
    this._scrollGuardOverlay = overlay;
  }

  _detachOverlayScrollGuard() {
    if (!this._scrollGuardOverlay) return;
    this._scrollGuardOverlay.removeEventListener("wheel", this._onOverlayWheel);
    this._scrollGuardOverlay.removeEventListener("touchstart", this._onOverlayTouchStart);
    this._scrollGuardOverlay.removeEventListener("touchmove", this._onOverlayTouchMove);
    this._scrollGuardOverlay = null;
  }

  _findScrollablePopupContainer(ev) {
    const path = ev.composedPath ? ev.composedPath() : [];
    for (const node of path) {
      if (node instanceof HTMLElement && node.classList?.contains("popup-body")) {
        return node;
      }
    }
    return null;
  }

  _onOverlayWheel(ev) {
    const body = this._findScrollablePopupContainer(ev);
    if (!body) {
      ev.preventDefault();
      return;
    }
    const atTop = body.scrollTop <= 0;
    const atBottom = body.scrollTop + body.clientHeight >= body.scrollHeight - 1;
    if ((ev.deltaY < 0 && atTop) || (ev.deltaY > 0 && atBottom)) {
      ev.preventDefault();
    }
  }

  _onOverlayTouchStart(ev) {
    if (!ev.touches || ev.touches.length !== 1) return;
    this._guardTouchY = ev.touches[0].clientY;
    this._guardTouchX = ev.touches[0].clientX;
  }

  _onOverlayTouchMove(ev) {
    if (!ev.touches || ev.touches.length !== 1) return;
    const body = this._findScrollablePopupContainer(ev);
    if (!body) {
      if (ev.cancelable) ev.preventDefault();
      return;
    }
    const dy = ev.touches[0].clientY - this._guardTouchY;
    const atTop = body.scrollTop <= 0;
    const atBottom = body.scrollTop + body.clientHeight >= body.scrollHeight - 1;
    if ((dy > 0 && atTop) || (dy < 0 && atBottom)) {
      if (ev.cancelable) ev.preventDefault();
    }
  }

  _handlePopupTouchStart(ev) {
    if (!ev.touches || ev.touches.length !== 1) return;
    const content = this.shadowRoot?.querySelector(".popup-content");
    const body = this.shadowRoot?.querySelector(".popup-body");
    if (!content) return;
    if (body && body.scrollTop > 2) return;
    const target = ev.composedPath ? ev.composedPath()[0] : ev.target;
    if (target && ["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName)) return;
    this._popupTouchStartY = ev.touches[0].clientY;
    this._popupTouchStartX = ev.touches[0].clientX;
    this._popupTouchCurrentY = this._popupTouchStartY;
    this._popupTouchTarget = content;
    this._popupTouchDragging = false;
    this._popupTouchLockedHorizontal = false;
  }

  _handlePopupTouchMove(ev) {
    if (this._popupTouchStartY === undefined || !ev.touches || ev.touches.length !== 1) return;
    const dy = ev.touches[0].clientY - this._popupTouchStartY;
    const dx = Math.abs(ev.touches[0].clientX - this._popupTouchStartX);
    if (!this._popupTouchDragging && dx > Math.abs(dy) && dx > 10) {
      this._popupTouchLockedHorizontal = true;
      return;
    }
    if (this._popupTouchLockedHorizontal || dy <= 0) return;
    this._popupTouchDragging = true;
    this._popupTouchCurrentY = ev.touches[0].clientY;
    if (this._popupTouchTarget) {
      this._popupTouchTarget.style.transition = "none";
      this._popupTouchTarget.style.transform = `translateY(${Math.min(dy, 260)}px)`;
    }
  }

  _handlePopupTouchEnd() {
    if (this._popupTouchStartY === undefined) return;
    const dy = (this._popupTouchCurrentY || this._popupTouchStartY) - this._popupTouchStartY;
    const target = this._popupTouchTarget;
    this._popupTouchStartY = undefined;
    this._popupTouchStartX = undefined;
    this._popupTouchCurrentY = undefined;
    this._popupTouchTarget = null;
    if (target) {
      target.style.transition = "";
      target.style.transform = "";
    }
    if (this._popupTouchDragging && dy > 90) {
      this._closeModal();
    }
    this._popupTouchDragging = false;
    this._popupTouchLockedHorizontal = false;
  }

  // --- ENTITY & SERVICE HELPERS ---
  _stateObj(entityId) {
    return entityId && this.hass?.states ? this.hass.states[entityId] : null;
  }

  _friendlyName(entityId, overrideName) {
    if (overrideName) return overrideName;
    const st = this._stateObj(entityId);
    if (st?.attributes?.friendly_name) return st.attributes.friendly_name.trim();
    return formatOptionLabel(String(entityId || "").split(".").pop());
  }

  _entityIcon(entityId, overrideIcon, fallback = "mdi:toggle-switch-outline") {
    if (overrideIcon) return overrideIcon;
    const st = this._stateObj(entityId);
    if (st?.attributes?.icon) return st.attributes.icon;
    const domain = getDomain(entityId);
    if (domain === "light") return "mdi:lightbulb-outline";
    if (domain === "switch") return "mdi:toggle-switch-outline";
    if (domain === "input_boolean") return "mdi:toggle-switch-outline";
    if (domain === "input_datetime") return "mdi:clock-outline";
    if (domain === "input_number" || domain === "number") return "mdi:numeric";
    if (domain === "select" || domain === "input_select") return "mdi:format-list-bulleted";
    if (domain === "button") return "mdi:gesture-tap-button";
    if (domain === "sensor") return "mdi:gauge";
    return fallback;
  }

  _showToast(msg) {
    if (!msg) return;
    this._toastMessage = msg;
    this._toastVisible = true;
    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      this._toastVisible = false;
    }, 2200);
  }

  _openMoreInfo(entityId, ev) {
    if (ev) ev.stopPropagation();
    if (!entityId) return;
    this.dispatchEvent(
      new CustomEvent("hass-more-info", {
        bubbles: true,
        composed: true,
        detail: { entityId },
      })
    );
  }

  async _callService(domain, service, data = {}, toastMsg = null) {
    if (!this.hass) return;
    try {
      await this.hass.callService(domain, service, data);
      if (toastMsg) this._showToast(toastMsg);
    } catch (err) {
      console.error("[passable-controls-card] Service call failed:", domain, service, err);
      this._showToast(`Action failed: ${domain}.${service}`);
    }
  }

  async _toggleEntity(entityId, ev, label = null) {
    if (ev) ev.stopPropagation();
    if (!entityId || !this.hass) return;
    const domain = getDomain(entityId);
    const st = this._stateObj(entityId);
    const currentlyOn = isEntityActive(st);
    const targetDomain = ["input_boolean", "switch", "light", "fan", "automation", "script"].includes(domain)
      ? domain
      : "homeassistant";
    const service = currentlyOn ? "turn_off" : "turn_on";
    await this._callService(targetDomain, service, { entity_id: entityId });
    if (label) {
      this._showToast(`${label}: ${currentlyOn ? "Off" : "On"}`);
    }
  }

  async _turnOffEntities(entityIds, label = "Reset") {
    if (!Array.isArray(entityIds) || entityIds.length === 0 || !this.hass) return;
    const activeIds = entityIds.filter((eid) => isEntityActive(this._stateObj(eid)));
    if (activeIds.length === 0) return;

    const byDomain = new Map();
    for (const eid of activeIds) {
      const dom = getDomain(eid);
      const target = ["input_boolean", "switch", "light", "fan"].includes(dom) ? dom : "homeassistant";
      if (!byDomain.has(target)) byDomain.set(target, []);
      byDomain.get(target).push(eid);
    }
    for (const [dom, ids] of byDomain.entries()) {
      await this._callService(dom, "turn_off", { entity_id: ids });
    }
    this._showToast(`${label}: turned off ${activeIds.length}`);
  }

  async _setNumberValue(entityId, nextValue) {
    if (!entityId || !this.hass) return;
    const domain = getDomain(entityId);
    const serviceDomain = domain === "number" ? "number" : "input_number";
    await this._callService(serviceDomain, "set_value", {
      entity_id: entityId,
      value: nextValue,
    });
  }

  async _stepNumber(entityId, delta, itemCfg = {}) {
    const st = this._stateObj(entityId);
    if (!st) return;
    const cur = parseNum(st.state, 0);
    const min = parseNum(itemCfg.min, parseNum(st.attributes?.min, 0));
    const max = parseNum(itemCfg.max, parseNum(st.attributes?.max, 100));
    const step = parseNum(itemCfg.step, parseNum(st.attributes?.step, 1));
    const decimals = countDecimals(step);
    const clamped = Math.min(max, Math.max(min, Number((cur + delta * step).toFixed(decimals))));
    if (clamped === cur) return;
    await this._setNumberValue(entityId, clamped);
  }

  _startHold(fn) {
    this._stopHold();
    fn();
    this._holdTimeout = setTimeout(() => {
      this._holdInterval = setInterval(fn, 130);
    }, 420);
  }

  _stopHold() {
    if (this._holdTimeout) {
      clearTimeout(this._holdTimeout);
      this._holdTimeout = null;
    }
    if (this._holdInterval) {
      clearInterval(this._holdInterval);
      this._holdInterval = null;
    }
  }

  async _setTimeValue(entityId, hhmm, label = null) {
    if (!entityId || !hhmm || !this.hass) return;
    const timeStr = hhmm.length === 5 ? `${hhmm}:00` : hhmm;
    await this._callService(
      "input_datetime",
      "set_datetime",
      { entity_id: entityId, time: timeStr },
      label ? `${label} set to ${formatTime12h(hhmm)}` : null
    );
  }

  async _selectOption(entityId, option, label = null) {
    if (!entityId || !option || !this.hass) return;
    const domain = getDomain(entityId);
    const serviceDomain = domain === "input_select" ? "input_select" : "select";
    await this._callService(
      serviceDomain,
      "select_option",
      { entity_id: entityId, option },
      label ? `${label}: ${formatOptionLabel(option)}` : null
    );
  }

  async _commitSlider(entityId, value, itemCfg = {}) {
    if (!entityId || !this.hass) return;
    const domain = getDomain(entityId);
    if (domain === "light") {
      const pct = Math.round(Math.min(100, Math.max(0, Number(value))));
      if (pct <= 0) {
        await this._callService("light", "turn_off", { entity_id: entityId });
      } else {
        await this._callService("light", "turn_on", {
          entity_id: entityId,
          brightness_pct: pct,
        });
      }
      return;
    }
    const step = parseNum(itemCfg.step, parseNum(this._stateObj(entityId)?.attributes?.step, 1));
    const decimals = countDecimals(step);
    await this._setNumberValue(entityId, Number(Number(value).toFixed(decimals)));
  }

  async _triggerActionItem(actionCfg, key, ev) {
    if (ev) ev.stopPropagation();
    if (!actionCfg) return;

    const needsTwoTap =
      actionCfg.confirm_mode === "two_tap" ||
      actionCfg.two_tap === true ||
      actionCfg.armed_confirm === true;

    if (needsTwoTap && !this._armedActions[key]) {
      this._armedActions = { ...this._armedActions, [key]: true };
      if (this._armTimers.has(key)) clearTimeout(this._armTimers.get(key));
      const timer = setTimeout(() => {
        const next = { ...this._armedActions };
        delete next[key];
        this._armedActions = next;
        this._armTimers.delete(key);
      }, 4000);
      this._armTimers.set(key, timer);
      return;
    }

    if (this._armedActions[key]) {
      const next = { ...this._armedActions };
      delete next[key];
      this._armedActions = next;
      if (this._armTimers.has(key)) {
        clearTimeout(this._armTimers.get(key));
        this._armTimers.delete(key);
      }
    }

    const actionType = String(actionCfg.action || "").toLowerCase();
    const entityId = actionCfg.entity;
    const domain = getDomain(entityId);
    const label = actionCfg.name || actionCfg.label || this._friendlyName(entityId);

    if (actionType === "turn_off_all" || actionType === "reset_all") {
      await this._turnOffEntities(actionCfg.entities || [], label);
      return;
    }

    if (actionType === "call_service" && actionCfg.service) {
      const [sDom, sName] = String(actionCfg.service).split(".");
      if (sDom && sName) {
        await this._callService(
          sDom,
          sName,
          actionCfg.service_data || (entityId ? { entity_id: entityId } : {}),
          actionCfg.toast || `${label} triggered`
        );
      }
      return;
    }

    if (actionType === "more_info" && entityId) {
      this._openMoreInfo(entityId);
      return;
    }

    if (actionType === "toggle" || ["switch", "input_boolean", "light", "fan"].includes(domain)) {
      await this._toggleEntity(entityId, null, actionCfg.toast || label);
      return;
    }

    if (domain === "script") {
      await this._callService("script", "turn_on", { entity_id: entityId }, actionCfg.toast || label);
      return;
    }

    if (domain === "button" || actionType === "press") {
      await this._callService(
        "button",
        "press",
        { entity_id: entityId },
        actionCfg.toast || `${label} triggered`
      );
    }
  }

  // --- ALERT / STATUS EVALUATION (Passable Alert Parity) ---
  _resolveAlertLayout() {
    const mode = String(this.config?.alert_layout || "auto").toLowerCase();
    if (mode === "strip" || mode === "compact" || mode === "badge") return mode;
    return this.config?.detail_mode === "popup" ? "compact" : "strip";
  }

  _computeStatusChips() {
    const chips = [];
    const summary = this.config?.status_summary;
    const summaryList = Array.isArray(summary) ? summary : summary ? [summary] : [];

    for (const rule of summaryList) {
      if (!rule || typeof rule !== "object") continue;
      const mode = String(rule.mode || "count_on").toLowerCase();
      const entities = Array.isArray(rule.entities)
        ? rule.entities
        : rule.entity
        ? [rule.entity]
        : [];
      const activeItems = entities.filter((entry) => {
        const eid = typeof entry === "string" ? entry : entry?.entity;
        return isEntityActive(this._stateObj(eid), rule.active_states);
      });

      if (mode === "count_on" || mode === "list_on") {
        if (activeItems.length > 0) {
          const names = activeItems.map((entry) => {
            if (typeof entry === "object" && entry?.name) return entry.name;
            const eid = typeof entry === "string" ? entry : entry?.entity;
            return this._friendlyName(eid);
          });
          let label = "";
          if (mode === "list_on") {
            label =
              names.length <= 2
                ? names.join(", ")
                : `${names[0]} +${names.length - 1}`;
          } else {
            const tpl =
              activeItems.length === 1
                ? rule.active_label || "{count} Active"
                : rule.active_label_plural || rule.active_label || "{count} Active";
            label = tpl.replace("{count}", String(activeItems.length));
          }
          chips.push({
            label,
            shortLabel: rule.short_label
              ? rule.short_label.replace("{count}", String(activeItems.length))
              : label,
            cls: normalizeTone(rule.active_tone || rule.tone, "warning"),
            severity: parseNum(rule.severity, 2),
          });
        } else if (rule.idle_label) {
          chips.push({
            label: rule.idle_label,
            shortLabel: rule.idle_label,
            cls: normalizeTone(rule.idle_tone, "neutral"),
            severity: 0,
          });
        }
      } else if (mode === "entity_state" && entities[0]) {
        const entry = entities[0];
        const eid = typeof entry === "string" ? entry : entry?.entity;
        const st = this._stateObj(eid);
        if (st && st.state !== "unavailable" && st.state !== "unknown") {
          const active = isEntityActive(st, rule.active_states);
          const text = active
            ? rule.active_label || formatOptionLabel(st.state)
            : rule.idle_label || formatOptionLabel(st.state);
          chips.push({
            label: text,
            shortLabel: text,
            cls: active
              ? normalizeTone(rule.active_tone, "primary")
              : normalizeTone(rule.idle_tone, "neutral"),
            severity: active ? parseNum(rule.severity, 1) : 0,
          });
        }
      }
    }
    return chips;
  }

  _computeDynamicSubtitle() {
    const subEntities = this.config?.subtitle_entities;
    if (Array.isArray(subEntities) && subEntities.length > 0) {
      const parts = [];
      for (const item of subEntities) {
        const eid = typeof item === "string" ? item : item?.entity;
        const st = this._stateObj(eid);
        if (!st || st.state === "unavailable" || st.state === "unknown") continue;

        if (typeof item === "object" && item.attribute === "brightness_pct") {
          if (st.state !== "on") {
            parts.push(item.off_text || "Off");
          } else {
            parts.push(`${getLightBrightnessPct(st)}${item.suffix ?? "%"}`);
          }
          continue;
        }

        if (typeof item === "object" && (item.on_text || item.off_text)) {
          const on = isEntityActive(st);
          parts.push(on ? item.on_text || "On" : item.off_text || "Off");
          continue;
        }

        const val =
          typeof item === "object" && item.attribute
            ? st.attributes?.[item.attribute]
            : st.state;
        const prefix = typeof item === "object" ? item.prefix || "" : "";
        const suffix =
          typeof item === "object" && item.suffix !== undefined
            ? item.suffix
            : st.attributes?.unit_of_measurement
            ? ` ${st.attributes.unit_of_measurement}`
            : "";
        if (val !== undefined && val !== null) {
          parts.push(`${prefix}${val}${suffix}`);
        }
      }
      if (parts.length > 0) return parts.join(" · ");
    }
    return this.config?.subtitle || "";
  }

  _getActiveSections() {
    const tabs = this.config?.tabs || [];
    if (tabs.length === 0) return this.config?.sections || [];
    const active = tabs.find(
      (t, idx) => String(t.id || `tab_${idx}`) === this._activeTab
    );
    return Array.isArray(active?.sections) ? active.sections : [];
  }

  _renderUnitAlertUI(chips) {
    const sorted = [...(chips || [])].sort((a, b) => (b.severity || 0) - (a.severity || 0));
    const alertLayout = this._resolveAlertLayout();
    const topChip = sorted[0] || null;
    const alertOnly = sorted.filter((ch) => (ch.severity || 0) >= 2);
    const badgeTop = alertOnly[0] || null;
    const badgeCls = badgeTop
      ? badgeTop.cls === "danger"
        ? "danger"
        : badgeTop.cls === "warning"
        ? "warning"
        : "info"
      : "neutral";
    const badgeTitle = sorted.map((ch) => ch.label).join(" • ");
    const badgeText = alertOnly.length > 1 ? String(alertOnly.length) : "!";

    const iconBadge =
      badgeTop && alertLayout === "badge"
        ? html`<span class="icon-corner-badge ${badgeCls}" title="${badgeTitle}">${badgeText}</span>`
        : badgeTop && alertLayout === "compact"
        ? html`<span class="icon-corner-badge narrow-fallback ${badgeCls}" title="${badgeTitle}">${badgeText}</span>`
        : "";

    const titleChips =
      alertLayout === "compact" && topChip
        ? html`
            <span class="zone-inline-chip tone-${topChip.cls} compact-inline" title="${topChip.label}">
              ${topChip.shortLabel || topChip.label}
            </span>
            ${sorted.length > 1
              ? html`<span class="zone-inline-chip tone-neutral compact-inline" title="${badgeTitle}">+${sorted.length - 1}</span>`
              : ""}
          `
        : "";

    const alertStrip =
      alertLayout === "strip" && sorted.length > 0
        ? html`
            <div class="unit-alert-strip">
              ${sorted.map(
                (ch) =>
                  html`<span class="zone-inline-chip tone-${ch.cls}" title="${ch.label}">${ch.label}</span>`
              )}
            </div>
          `
        : "";

    return { iconBadge, titleChips, alertStrip, hasCompactAlert: alertLayout === "compact" && Boolean(topChip) };
  }

  // --- HEADER & TABS RENDERERS ---
  _renderQuickActionButtons(actions) {
    if (!Array.isArray(actions) || actions.length === 0) return "";
    return html`
      <div class="header-actions">
        ${actions.map((act, idx) => {
          const st = this._stateObj(act.entity);
          const isToggle =
            act.action === "toggle" ||
            ["light", "switch", "input_boolean", "fan"].includes(getDomain(act.entity));
          const active = isToggle && isEntityActive(st);
          const icon = this._entityIcon(act.entity, act.icon, "mdi:flash");
          const tip = act.tooltip || act.name || this._friendlyName(act.entity);
          const key = `qa_${idx}_${act.entity || "act"}`;
          return html`
            <button
              class="icon-circle-btn ${active ? "active" : ""}"
              title="${tip}"
              aria-label="${tip}"
              @click=${(ev) => this._triggerActionItem(act, key, ev)}
            >
              <ha-icon .icon=${icon}></ha-icon>
            </button>
          `;
        })}
      </div>
    `;
  }

  _renderFullHeader(chips) {
    if (this.config?.show_header === false) return "";
    const subtitle = this._computeDynamicSubtitle();
    const topAlert = chips.find((c) => (c.severity || 0) >= 2) || chips[0] || null;
    const headerTone =
      topAlert && (topAlert.severity || 0) >= 2
        ? topAlert.cls
        : this.config?.accent || "primary";
    const quickActions = this.config?.quick_actions || [];

    return html`
      <div class="card-header">
        <div class="header-leading">
          <div class="icon-well tone-${headerTone}">
            <ha-icon .icon=${this.config.icon || "mdi:tune-variant"}></ha-icon>
          </div>
          <div class="header-text">
            <div class="unit-title-row">
              <span class="card-title">${this.config.title}</span>
            </div>
            ${subtitle ? html`<div class="card-subtitle">${subtitle}</div>` : ""}
          </div>
        </div>
        <div class="header-trailing">
          ${quickActions.length > 0
            ? this._renderQuickActionButtons(quickActions)
            : topAlert
            ? html`<span class="status-pill tone-${topAlert.cls}">${topAlert.label}</span>`
            : ""}
        </div>
      </div>
    `;
  }

  _renderTabs() {
    const tabs = this.config?.tabs || [];
    if (tabs.length < 2) return "";
    const cols = Math.min(4, tabs.length);
    return html`
      <div class="popup-tabs" style="grid-template-columns: repeat(${cols}, minmax(0, 1fr));">
        ${tabs.map((tab, idx) => {
          const id = String(tab.id || `tab_${idx}`);
          const active = this._activeTab === id;
          return html`
            <button
              class="popup-tab ${active ? "active" : ""}"
              role="tab"
              aria-selected=${active ? "true" : "false"}
              @click=${() => {
                this._activeTab = id;
              }}
            >
              ${tab.icon ? html`<ha-icon .icon=${tab.icon}></ha-icon>` : ""}
              <span>${tab.label || `Tab ${idx + 1}`}</span>
            </button>
          `;
        })}
      </div>
    `;
  }

  // --- SECTION RENDERERS ---
  _renderSectionHeader(sec, secKey) {
    const hasTitle = Boolean(sec.title);
    const hasCollapsible = Boolean(sec.collapsible);
    const headerAct = sec.header_action;
    let actionEl = "";

    if (headerAct && typeof headerAct === "object") {
      const actType = String(headerAct.type || headerAct.action || "turn_off_all").toLowerCase();
      const targetEntities = Array.isArray(headerAct.entities)
        ? headerAct.entities
        : (sec.items || []).flatMap((it) =>
            [it.entity, it.secondary_entity].filter(Boolean)
          );
      const activeCount = targetEntities.filter((eid) => isEntityActive(this._stateObj(eid))).length;
      const showWhenAny = headerAct.show_when_any_on !== false;
      const tone = normalizeTone(headerAct.tone, "warning");

      if (actType === "turn_off_all" || actType === "reset_all") {
        if (!showWhenAny || activeCount > 0) {
          const baseLabel = headerAct.label || "Reset All";
          const displayLabel =
            headerAct.show_count !== false && activeCount > 0
              ? `${baseLabel} (${activeCount})`
              : baseLabel;
          actionEl = html`
            <button
              class="section-action-pill tone-${tone}"
              @click=${(ev) => {
                ev.stopPropagation();
                this._turnOffEntities(targetEntities, baseLabel);
              }}
            >
              ${displayLabel}
            </button>
          `;
        } else if (headerAct.idle_text) {
          actionEl = html`<span class="section-idle-text">${headerAct.idle_text}</span>`;
        }
      }
    } else if (sec.badge_text) {
      actionEl = html`<span class="section-idle-text">${sec.badge_text}</span>`;
    }

    if (!hasTitle && !actionEl && !hasCollapsible) return "";
    const isCollapsed = Boolean(this._collapsedSections[secKey]);

    return html`
      <div
        class="section-head ${hasCollapsible ? "collapsible" : ""}"
        @click=${hasCollapsible
          ? () => {
              this._collapsedSections = {
                ...this._collapsedSections,
                [secKey]: !isCollapsed,
              };
            }
          : null}
      >
        <div class="section-head-left">
          ${sec.icon ? html`<ha-icon class="section-head-icon" .icon=${sec.icon}></ha-icon>` : ""}
          <span class="section-label">${sec.title || ""}</span>
        </div>
        <div class="section-head-right">
          ${actionEl}
          ${hasCollapsible
            ? html`<ha-icon class="collapse-chevron ${isCollapsed ? "collapsed" : ""}" icon="mdi:chevron-down"></ha-icon>`
            : ""}
        </div>
      </div>
    `;
  }

  _renderToggleGrid(sec) {
    const items = Array.isArray(sec.items) ? sec.items : [];
    const cols = Math.min(3, Math.max(1, parseNum(sec.columns, 2)));
    const defaultTone = normalizeTone(sec.tone, this.config?.accent || "primary");
    const variant = sec.variant === "dot" ? "dot" : "icon";

    return html`
      <div class="control-grid cols-${cols}">
        ${items.map((raw) => {
          const item = typeof raw === "string" ? { entity: raw } : raw;
          const st = this._stateObj(item.entity);
          const on = isEntityActive(st);
          const name = this._friendlyName(item.entity, item.name);
          const tone = normalizeTone(item.tone, defaultTone);
          const showState = item.show_state !== undefined ? item.show_state : variant !== "dot";
          const stateText = on ? item.on_text || "On" : item.off_text || "Off";
          const icon = this._entityIcon(item.entity, item.icon, "mdi:toggle-switch-outline");

          return html`
            <button
              class="toggle-chip ${on ? `active tone-${tone}` : ""} ${variant === "dot" ? "compact-dot" : ""}"
              @click=${(ev) => this._toggleEntity(item.entity, ev)}
              @contextmenu=${(ev) => {
                ev.preventDefault();
                this._openMoreInfo(item.entity, ev);
              }}
            >
              ${variant === "dot"
                ? html`
                    <span class="status-dot ${on ? `tone-${tone}` : ""}"></span>
                    <span class="chip-label">${name}</span>
                  `
                : html`
                    <span class="chip-icon tone-${tone}">
                      <ha-icon .icon=${icon}></ha-icon>
                    </span>
                    <span class="chip-text">
                      <span class="chip-label">${name}</span>
                      ${showState ? html`<span class="chip-sub">${stateText}</span>` : ""}
                    </span>
                  `}
            </button>
          `;
        })}
      </div>
    `;
  }

  _renderToggleRows(sec) {
    const items = Array.isArray(sec.items) ? sec.items : [];
    const defaultTone = normalizeTone(sec.tone, this.config?.accent || "primary");

    return html`
      <div class="control-stack">
        ${items.map((raw) => {
          const item = typeof raw === "string" ? { entity: raw } : raw;
          const st = this._stateObj(item.entity);
          const on = isEntityActive(st);
          const name = this._friendlyName(item.entity, item.name);
          const tone = normalizeTone(item.tone, defaultTone);
          const icon = this._entityIcon(item.entity, item.icon, "mdi:toggle-switch-outline");

          let subtitle = item.subtitle || "";
          if (item.subtitle_entity) {
            const subSt = this._stateObj(item.subtitle_entity);
            if (subSt && subSt.state !== "unavailable" && subSt.state !== "unknown") {
              const unit = item.subtitle_unit ?? subSt.attributes?.unit_of_measurement ?? "";
              const valStr = `${subSt.state}${unit}`;
              subtitle = item.subtitle_template
                ? item.subtitle_template.replace("{value}", valStr)
                : subtitle
                ? `${subtitle} · ${valStr}`
                : valStr;
            }
          }

          return html`
            <div
              class="surface-row clickable ${on ? `active tone-${tone}` : ""}"
              @click=${(ev) => this._toggleEntity(item.entity, ev)}
            >
              <div class="row-leading">
                <span class="row-icon tone-${tone}">
                  <ha-icon .icon=${icon}></ha-icon>
                </span>
                <div class="row-text">
                  <div class="row-title-line">
                    <span class="row-title">${name}</span>
                  </div>
                  ${subtitle ? html`<div class="row-subtitle">${subtitle}</div>` : ""}
                </div>
              </div>
              <button
                class="m3-switch ${on ? `on tone-${tone}` : ""}"
                role="switch"
                aria-checked=${on ? "true" : "false"}
                aria-label="${name}"
                @click=${(ev) => this._toggleEntity(item.entity, ev)}
              ></button>
            </div>
          `;
        })}
      </div>
    `;
  }

  _renderPairedTimeRows(sec) {
    const items = Array.isArray(sec.items) ? sec.items : [];
    const defaultTone = normalizeTone(sec.tone, "purple");

    return html`
      <div class="control-stack">
        ${items.map((item) => {
          const st = this._stateObj(item.entity);
          const on = isEntityActive(st);
          const secSt = item.secondary_entity ? this._stateObj(item.secondary_entity) : null;
          const secOn = secSt ? isEntityActive(secSt) : false;
          const timeSt = item.time_entity ? this._stateObj(item.time_entity) : null;
          const hhmm = timeSt ? extractTimeHHMM(timeSt.state) : null;
          const name = this._friendlyName(item.entity, item.name);
          const tone = normalizeTone(item.tone, defaultTone);
          const secTone = normalizeTone(item.secondary_tone, "primary");
          const anyActive = on || secOn;

          return html`
            <div class="surface-row ${anyActive ? `active tone-${tone}` : ""}">
              <div class="row-leading clickable" @click=${(ev) => this._toggleEntity(item.entity, ev)}>
                <div class="row-text">
                  <div class="row-title-line">
                    <span class="row-title">${name}</span>
                    ${on
                      ? html`<span class="mini-pill tone-${tone}">${item.active_badge || "Active"}</span>`
                      : ""}
                    ${secOn
                      ? html`<span class="mini-pill tone-${secTone}">${item.secondary_label || "Alt"}</span>`
                      : ""}
                  </div>
                  ${timeSt
                    ? html`<div class="row-subtitle">Scheduled ${formatTime12h(timeSt.state)}</div>`
                    : item.subtitle
                    ? html`<div class="row-subtitle">${item.subtitle}</div>`
                    : ""}
                </div>
              </div>
              <div class="row-controls">
                ${item.secondary_entity
                  ? html`
                      <button
                        class="secondary-toggle-pill ${secOn ? `active tone-${secTone}` : ""}"
                        @click=${(ev) => this._toggleEntity(item.secondary_entity, ev)}
                      >
                        ${item.secondary_label || "Alt"}
                      </button>
                    `
                  : ""}
                ${item.time_entity
                  ? html`
                      <input
                        class="m3-time-input"
                        type="time"
                        .value=${hhmm || "19:00"}
                        aria-label="${name} time"
                        @click=${(ev) => ev.stopPropagation()}
                        @change=${(ev) => this._setTimeValue(item.time_entity, ev.target.value, name)}
                      />
                    `
                  : ""}
                <button
                  class="m3-switch ${on ? `on tone-${tone}` : ""}"
                  role="switch"
                  aria-checked=${on ? "true" : "false"}
                  aria-label="${name}"
                  @click=${(ev) => this._toggleEntity(item.entity, ev)}
                ></button>
              </div>
            </div>
          `;
        })}
      </div>
    `;
  }

  _renderDayPhaseTimeline(sec) {
    const items = Array.isArray(sec.items) ? sec.items : [];
    const mStartSt = this._stateObj(sec.morning_start_entity);
    const mStopSt = this._stateObj(sec.morning_stop_entity);
    const lateSt = this._stateObj(sec.late_night_entity);

    const mStart = mStartSt ? timeToPercent(mStartSt.state) : 18.75;
    const mStop = mStopSt ? timeToPercent(mStopSt.state) : 35.4;
    const lateStart = lateSt ? timeToPercent(lateSt.state) : 93.75;

    return html`
      <div class="control-stack">
        <div class="timeline-box">
          <div class="timeline-bar">
            <div class="timeline-seg seg-night" style="width: ${mStart}%;" title="Late Night"></div>
            <div class="timeline-seg seg-morning" style="width: ${Math.max(2, mStop - mStart)}%;" title="Morning"></div>
            <div class="timeline-seg seg-day" style="width: ${Math.max(2, lateStart - mStop)}%;" title="Daytime"></div>
            <div class="timeline-seg seg-night" style="width: ${Math.max(2, 100 - lateStart)}%;" title="Late Night"></div>
          </div>
          <div class="timeline-axis">
            <span>12a</span>
            <span>6a</span>
            <span>12p</span>
            <span>6p</span>
            <span>12a</span>
          </div>
          <div class="timeline-legend">
            <span><i class="legend-dot seg-morning"></i>Morning</span>
            <span><i class="legend-dot seg-day"></i>Daytime</span>
            <span><i class="legend-dot seg-night"></i>Late Night</span>
          </div>
        </div>
        ${items.length > 0 ? this._renderTimeGrid({ items, columns: sec.columns || 2 }) : ""}
      </div>
    `;
  }

  _renderTimeGrid(sec) {
    const items = Array.isArray(sec.items) ? sec.items : [];
    const cols = Math.min(3, Math.max(1, parseNum(sec.columns, 2)));

    return html`
      <div class="control-grid cols-${cols}">
        ${items.map((raw) => {
          const item = typeof raw === "string" ? { entity: raw } : raw;
          const st = this._stateObj(item.entity);
          const name = this._friendlyName(item.entity, item.name);
          const hhmm = st ? extractTimeHHMM(st.state) : "07:00";

          return html`
            <div class="surface-tile">
              <span class="tile-label">${name}</span>
              <input
                class="m3-time-input full"
                type="time"
                .value=${hhmm}
                aria-label="${name}"
                @change=${(ev) => this._setTimeValue(item.entity, ev.target.value, name)}
              />
            </div>
          `;
        })}
      </div>
    `;
  }

  _renderSteppers(sec, isGrid = false) {
    const items = Array.isArray(sec.items) ? sec.items : [];
    const cols = Math.min(3, Math.max(1, parseNum(sec.columns, 2)));

    const renderItem = (raw) => {
      const item = typeof raw === "string" ? { entity: raw } : raw;
      const st = this._stateObj(item.entity);
      const name = this._friendlyName(item.entity, item.name);
      const val = parseNum(st?.state, null);
      const step = parseNum(item.step, parseNum(st?.attributes?.step, 1));
      const dec = item.decimals !== undefined ? item.decimals : countDecimals(step);
      const unit = item.unit !== undefined ? item.unit : st?.attributes?.unit_of_measurement || "";
      const valStr = val !== null ? `${val.toFixed(dec)}${unit ? (unit.length === 1 && unit !== "s" && unit !== "h" ? unit : ` ${unit}`) : ""}` : "--";
      const compactVal = val !== null ? `${val.toFixed(dec)}${unit}` : "--";

      if (isGrid) {
        return html`
          <div class="surface-row compact-stepper">
            <div class="row-text">
              <div class="tile-label">${name}</div>
              <div class="stepper-big-val">${compactVal}</div>
            </div>
            <div class="stepper-btns">
              <button
                class="stepper-btn"
                aria-label="Decrease ${name}"
                @pointerdown=${() => this._startHold(() => this._stepNumber(item.entity, -1, item))}
                @pointerup=${() => this._stopHold()}
                @pointerleave=${() => this._stopHold()}
                @pointercancel=${() => this._stopHold()}
              >−</button>
              <button
                class="stepper-btn"
                aria-label="Increase ${name}"
                @pointerdown=${() => this._startHold(() => this._stepNumber(item.entity, 1, item))}
                @pointerup=${() => this._stopHold()}
                @pointerleave=${() => this._stopHold()}
                @pointercancel=${() => this._stopHold()}
              >+</button>
            </div>
          </div>
        `;
      }

      return html`
        <div class="surface-row">
          <span class="row-title">${name}</span>
          <div class="stepper-inline">
            <button
              class="stepper-btn"
              aria-label="Decrease ${name}"
              @pointerdown=${() => this._startHold(() => this._stepNumber(item.entity, -1, item))}
              @pointerup=${() => this._stopHold()}
              @pointerleave=${() => this._stopHold()}
              @pointercancel=${() => this._stopHold()}
            >−</button>
            <span class="stepper-val">${valStr}</span>
            <button
              class="stepper-btn"
              aria-label="Increase ${name}"
              @pointerdown=${() => this._startHold(() => this._stepNumber(item.entity, 1, item))}
              @pointerup=${() => this._stopHold()}
              @pointerleave=${() => this._stopHold()}
              @pointercancel=${() => this._stopHold()}
            >+</button>
          </div>
        </div>
      `;
    };

    return isGrid
      ? html`<div class="control-grid cols-${cols}">${items.map(renderItem)}</div>`
      : html`<div class="control-stack">${items.map(renderItem)}</div>`;
  }

  _renderSlider(sec) {
    const entityId = sec.entity;
    const st = this._stateObj(entityId);
    const domain = getDomain(entityId);
    const isLight = domain === "light";

    const min = parseNum(sec.min, isLight ? 0 : parseNum(st?.attributes?.min, 0));
    const max = parseNum(sec.max, isLight ? 100 : parseNum(st?.attributes?.max, 100));
    const step = parseNum(sec.step, isLight ? 1 : parseNum(st?.attributes?.step, 1));
    const unit = sec.unit !== undefined ? sec.unit : isLight ? "%" : st?.attributes?.unit_of_measurement || "";

    const liveVal = isLight ? getLightBrightnessPct(st) : parseNum(st?.state, min);
    const curVal = this._dragValues[entityId] !== undefined ? this._dragValues[entityId] : liveVal;
    const pct = max > min ? Math.min(100, Math.max(0, ((curVal - min) / (max - min)) * 100)) : 0;

    // Optional target marker & live telemetry badge
    const markerSt = sec.marker_entity ? this._stateObj(sec.marker_entity) : null;
    const markerVal = markerSt ? parseNum(markerSt.state, null) : null;
    const markerPct =
      markerVal !== null && max > min
        ? Math.min(100, Math.max(0, ((markerVal - min) / (max - min)) * 100))
        : null;

    const badgeSt = sec.badge_entity ? this._stateObj(sec.badge_entity) : null;
    const badgeVal =
      badgeSt && badgeSt.state !== "unavailable" && badgeSt.state !== "unknown"
        ? `${badgeSt.state}${sec.badge_unit !== undefined ? sec.badge_unit : badgeSt.attributes?.unit_of_measurement ? ` ${badgeSt.attributes.unit_of_measurement}` : ""}`
        : null;

    const name = this._friendlyName(entityId, sec.name);
    const icon = this._entityIcon(entityId, sec.icon, "mdi:brightness-6");

    return html`
      <div class="slider-card">
        <div class="slider-meta-row">
          <div class="slider-label-wrap">
            <ha-icon class="slider-icon" .icon=${icon}></ha-icon>
            <span class="row-title">${name}</span>
          </div>
          <div class="slider-badges">
            ${markerVal !== null
              ? html`<span class="mini-pill tone-warning">${sec.marker_label || "Target"} ${markerVal}${unit}</span>`
              : ""}
            ${badgeVal ? html`<span class="slider-telemetry">${badgeVal}</span>` : ""}
            <span class="slider-readout">${isLight && curVal <= 0 ? "Off" : `${curVal}${unit}`}</span>
          </div>
        </div>
        <div class="slider-track">
          <div class="slider-fill" style="width: ${pct}%;"></div>
          ${markerPct !== null
            ? html`<div class="slider-marker" style="left: ${markerPct}%;" title="${sec.marker_label || "Target"}: ${markerVal}${unit}"></div>`
            : ""}
          <input
            class="dimmer-range"
            type="range"
            min="${min}"
            max="${max}"
            step="${step}"
            .value=${String(curVal)}
            aria-label="${name}"
            @input=${(ev) => {
              this._dragValues = { ...this._dragValues, [entityId]: Number(ev.target.value) };
            }}
            @change=${(ev) => {
              const val = Number(ev.target.value);
              const next = { ...this._dragValues };
              delete next[entityId];
              this._dragValues = next;
              this._commitSlider(entityId, val, sec);
            }}
          />
        </div>
      </div>
    `;
  }

  _renderSegmented(sec) {
    const items = Array.isArray(sec.items) ? sec.items : sec.entity ? [sec] : [];

    return html`
      <div class="control-stack">
        ${items.map((raw) => {
          const item = typeof raw === "string" ? { entity: raw } : raw;
          const st = this._stateObj(item.entity);
          const name = this._friendlyName(item.entity, item.name);
          const options = Array.isArray(item.options)
            ? item.options
            : Array.isArray(st?.attributes?.options)
            ? st.attributes.options
            : [];
          const current = st?.state;

          return html`
            <div class="surface-row segmented-row">
              <span class="row-title">${name}</span>
              <div class="m3-seg-group" style="grid-template-columns: repeat(${Math.max(1, options.length)}, minmax(0, 1fr));">
                ${options.map((opt) => {
                  const val = typeof opt === "object" ? opt.value : opt;
                  const lbl = typeof opt === "object" ? opt.label : formatOptionLabel(opt);
                  const active = String(current) === String(val);
                  return html`
                    <button
                      class="m3-seg-btn ${active ? "active" : ""}"
                      aria-pressed=${active ? "true" : "false"}
                      @click=${() => this._selectOption(item.entity, val, name)}
                    >
                      ${lbl}
                    </button>
                  `;
                })}
              </div>
            </div>
          `;
        })}
      </div>
    `;
  }

  _renderSelects(sec) {
    const items = Array.isArray(sec.items) ? sec.items : sec.entity ? [sec] : [];
    const cols = Math.min(2, Math.max(1, parseNum(sec.columns, items.length > 1 ? 2 : 1)));

    return html`
      <div class="control-grid cols-${cols}">
        ${items.map((raw) => {
          const item = typeof raw === "string" ? { entity: raw } : raw;
          const st = this._stateObj(item.entity);
          const name = this._friendlyName(item.entity, item.name);
          const options = Array.isArray(item.options)
            ? item.options
            : Array.isArray(st?.attributes?.options)
            ? st.attributes.options
            : [];
          const current = st?.state || "";

          return html`
            <div class="surface-tile">
              <span class="tile-label">${name}</span>
              <select
                class="m3-select"
                aria-label="${name}"
                @change=${(ev) => this._selectOption(item.entity, ev.target.value, name)}
              >
                ${options.map((opt) => {
                  const val = typeof opt === "object" ? opt.value : opt;
                  const lbl = typeof opt === "object" ? opt.label : formatOptionLabel(opt);
                  return html`<option value="${val}" ?selected=${String(current) === String(val)}>${lbl}</option>`;
                })}
              </select>
            </div>
          `;
        })}
      </div>
    `;
  }

  _renderActionBar(sec) {
    const items = Array.isArray(sec.items) ? sec.items : [];
    const secondary = Array.isArray(sec.secondary_items) ? sec.secondary_items : [];
    const style = sec.style || "grid";

    const renderBtn = (item, idx, prefix, isTransport = false) => {
      const key = `${prefix}_${idx}_${item.entity || item.name || "btn"}`;
      const armed = Boolean(this._armedActions[key]);
      const st = this._stateObj(item.entity);
      const isToggle =
        item.action === "toggle" ||
        ["switch", "input_boolean", "light"].includes(getDomain(item.entity));
      const active = isToggle && isEntityActive(st);
      const label = armed
        ? item.confirm_label || "Tap Again"
        : active && item.on_label
        ? item.on_label
        : !active && item.off_label
        ? item.off_label
        : item.name || item.label || this._friendlyName(item.entity);
      const icon = armed
        ? "mdi:alert-outline"
        : active && item.on_icon
        ? item.on_icon
        : !active && item.off_icon
        ? item.off_icon
        : this._entityIcon(item.entity, item.icon, "mdi:gesture-tap-button");

      if (isTransport && !item.primary) {
        return html`
          <button
            class="icon-circle-btn transport-side ${armed ? "armed" : ""}"
            title="${label}"
            aria-label="${label}"
            @click=${(ev) => this._triggerActionItem(item, key, ev)}
          >
            <ha-icon .icon=${icon}></ha-icon>
          </button>
        `;
      }

      const tone = armed
        ? "danger"
        : active
        ? normalizeTone(item.active_tone, "warning")
        : item.primary
        ? normalizeTone(item.tone, "primary")
        : "neutral";

      return html`
        <button
          class="action-pill ${item.primary ? "primary" : "tonal"} ${armed ? "armed" : ""} tone-${tone}"
          @click=${(ev) => this._triggerActionItem(item, key, ev)}
        >
          <ha-icon .icon=${icon}></ha-icon>
          <span>${label}</span>
        </button>
      `;
    };

    if (style === "transport") {
      const statusSt = sec.status_entity ? this._stateObj(sec.status_entity) : null;
      const statusText = statusSt
        ? isEntityActive(statusSt)
          ? sec.status_on_text || "Paused"
          : sec.status_off_text || "Playing"
        : sec.status_text || "";

      return html`
        <div class="transport-shell">
          ${sec.banner_title || statusText
            ? html`
                <div class="transport-head">
                  <span class="row-title">${sec.banner_title || ""}</span>
                  ${statusText ? html`<span class="row-subtitle">${statusText}</span>` : ""}
                </div>
              `
            : ""}
          <div class="transport-row">
            ${items.map((it, idx) => renderBtn(it, idx, "tr", true))}
          </div>
          ${secondary.length > 0
            ? html`
                <div class="control-grid cols-${Math.min(2, secondary.length)}">
                  ${secondary.map((it, idx) => renderBtn(it, idx, "tr_sec", false))}
                </div>
              `
            : ""}
        </div>
      `;
    }

    const cols = Math.min(3, Math.max(1, parseNum(sec.columns, Math.min(2, items.length || 1))));
    return html`
      <div class="control-grid cols-${cols}">
        ${items.map((it, idx) => renderBtn(it, idx, "act", false))}
      </div>
    `;
  }

  _renderTelemetryStrip(sec) {
    const items = Array.isArray(sec.items) ? sec.items : [];
    const cols = Math.min(4, Math.max(1, parseNum(sec.columns, Math.min(3, items.length || 1))));

    return html`
      <div class="control-grid cols-${cols}">
        ${items.map((raw) => {
          const item = typeof raw === "string" ? { entity: raw } : raw;
          const st = this._stateObj(item.entity);
          const name = this._friendlyName(item.entity, item.name);
          const num = parseNum(st?.state, null);
          const dec = item.decimals !== undefined ? item.decimals : null;
          const formattedVal =
            num !== null && dec !== null
              ? `${item.prefix || ""}${num.toFixed(dec)}`
              : st && st.state !== "unavailable" && st.state !== "unknown"
              ? `${item.prefix || ""}${st.state}`
              : "--";
          const unit =
            item.unit !== undefined
              ? item.unit
              : st?.attributes?.unit_of_measurement || "";

          return html`
            <div class="telemetry-tile clickable" @click=${(ev) => this._openMoreInfo(item.entity, ev)}>
              <div class="tile-label">${name}</div>
              <div class="telemetry-val">${formattedVal}</div>
              ${unit ? html`<div class="telemetry-unit">${unit}</div>` : ""}
            </div>
          `;
        })}
      </div>
    `;
  }

  _renderStatusRows(sec) {
    const items = Array.isArray(sec.items) ? sec.items : [];
    return html`
      <div class="control-stack">
        ${items.map((raw) => {
          const item = typeof raw === "string" ? { entity: raw } : raw;
          const st = this._stateObj(item.entity);
          const name = this._friendlyName(item.entity, item.name);
          const isCountdown =
            item.mode === "countdown" || getDomain(item.entity) === "input_datetime";
          const info = isCountdown
            ? getRelativeCountdown(st?.state)
            : {
                active: isEntityActive(st),
                label: formatOptionLabel(st?.state || "Unknown"),
                detail: item.subtitle || "",
              };

          return html`
            <div class="surface-row clickable" @click=${(ev) => this._openMoreInfo(item.entity, ev)}>
              <div class="row-text">
                <div class="row-title">${name}</div>
                ${info.detail ? html`<div class="row-subtitle">${info.detail}</div>` : ""}
              </div>
              <span class="mini-pill ${info.active ? `tone-${normalizeTone(item.active_tone, "warning")}` : "tone-neutral"}">
                ${info.label}
              </span>
            </div>
          `;
        })}
      </div>
    `;
  }

  _renderSection(sec, idx) {
    if (!sec || typeof sec !== "object") return "";
    const secKey = sec.id || `${sec.type || "sec"}_${sec.title || idx}`;
    const isCollapsed = Boolean(sec.collapsible && this._collapsedSections[secKey]);
    const type = String(sec.type || "toggle_grid").toLowerCase();

    let body = "";
    if (!isCollapsed) {
      if (type === "toggle_grid") body = this._renderToggleGrid(sec);
      else if (type === "toggle_row" || type === "toggle_rows") body = this._renderToggleRows(sec);
      else if (type === "paired_time_rows") body = this._renderPairedTimeRows(sec);
      else if (type === "day_phase_timeline") body = this._renderDayPhaseTimeline(sec);
      else if (type === "time_grid") body = this._renderTimeGrid(sec);
      else if (type === "stepper_list") body = this._renderSteppers(sec, false);
      else if (type === "stepper_grid") body = this._renderSteppers(sec, true);
      else if (type === "slider") body = this._renderSlider(sec);
      else if (type === "segmented") body = this._renderSegmented(sec);
      else if (type === "select_row" || type === "select_grid") body = this._renderSelects(sec);
      else if (type === "action_bar") body = this._renderActionBar(sec);
      else if (type === "telemetry_strip") body = this._renderTelemetryStrip(sec);
      else if (type === "status_row" || type === "status_rows") body = this._renderStatusRows(sec);
    }

    return html`
      <div class="control-section">
        ${this._renderSectionHeader(sec, secKey)}
        ${body}
      </div>
    `;
  }

  _renderBodyContent() {
    const sections = this._getActiveSections();
    return html`
      ${this._renderTabs()}
      <div class="sections-container">
        ${sections.length > 0
          ? sections.map((sec, idx) => this._renderSection(sec, idx))
          : html`<div class="empty-state">Add sections or tabs in the card configuration.</div>`}
      </div>
    `;
  }

  // --- SUMMARY STRIP & POPUP RENDERER ---
  _renderSummaryView(chips) {
    const subtitle = this._computeDynamicSubtitle();
    const { iconBadge, titleChips, alertStrip, hasCompactAlert } = this._renderUnitAlertUI(chips);
    const topAlert = chips.find((c) => (c.severity || 0) >= 2) || null;
    const tone = topAlert ? topAlert.cls : this.config?.accent || "primary";
    const quickActions = this.config?.quick_actions || [];
    const isPopup = this.config?.detail_mode === "popup";

    const onTrigger = () => {
      if (isPopup) this._openModal();
      else this._expanded = !this._expanded;
    };

    return html`
      <ha-card class="controls-card summary-mode">
        <div class="summary-strip-main" @click=${onTrigger}>
          <div class="summary-leading">
            <div class="icon-well-wrap">
              <div class="icon-well tone-${tone}">
                <ha-icon .icon=${this.config.icon || "mdi:tune-variant"}></ha-icon>
              </div>
              ${iconBadge}
            </div>
            <div class="header-text">
              <div class="unit-title-row">
                <span class="card-title">${this.config.title}</span>
                ${titleChips}
              </div>
              ${subtitle
                ? html`<div class="card-subtitle ${hasCompactAlert ? "strip-secondary-metric" : ""}">${subtitle}</div>`
                : ""}
            </div>
          </div>
          <div class="summary-trailing">
            ${this._renderQuickActionButtons(quickActions)}
            <button
              class="icon-circle-btn expand-btn"
              title="${isPopup ? "Open controls" : this._expanded ? "Collapse" : "Expand"}"
              aria-label="${isPopup ? "Open controls" : this._expanded ? "Collapse" : "Expand"}"
              @click=${(ev) => {
                ev.stopPropagation();
                onTrigger();
              }}
            >
              <ha-icon
                .icon=${isPopup
                  ? "mdi:open-in-new"
                  : this._expanded
                  ? "mdi:chevron-up"
                  : "mdi:chevron-down"}
              ></ha-icon>
            </button>
          </div>
        </div>
        ${alertStrip}
        ${!isPopup && this._expanded
          ? html`<div class="inline-drawer">${this._renderBodyContent()}</div>`
          : ""}
        ${this._renderToast()}
      </ha-card>
      ${isPopup && this._modalOpen ? this._renderPopupModal(tone) : ""}
    `;
  }

  _renderPopupModal(tone) {
    const subtitle = this._computeDynamicSubtitle();
    return html`
      <div
        class="popup-overlay ${this._modalClosing ? "closing" : ""}"
        @click=${(ev) => {
          if (ev.target === ev.currentTarget) this._closeModal();
        }}
      >
        <div
          class="popup-content ${this._modalClosing ? "closing" : ""}"
          @touchstart=${this._handlePopupTouchStart}
          @touchmove=${this._handlePopupTouchMove}
          @touchend=${this._handlePopupTouchEnd}
        >
          <div class="drag-handle"></div>
          <div class="popup-header">
            <button
              class="close-button"
              aria-label="Close"
              @click=${() => this._closeModal()}
            >
              <ha-icon icon="mdi:close"></ha-icon>
            </button>
            <div class="popup-header-left">
              <div class="popup-badge-icon tone-${tone}">
                <ha-icon .icon=${this.config.icon || "mdi:tune-variant"}></ha-icon>
              </div>
              <div class="header-text">
                <div class="card-title">${this.config.title}</div>
                ${subtitle ? html`<div class="card-subtitle">${subtitle}</div>` : ""}
              </div>
            </div>
            ${this._renderQuickActionButtons(this.config?.quick_actions || [])}
          </div>
          <div class="popup-body">
            ${this._renderBodyContent()}
          </div>
        </div>
      </div>
    `;
  }

  _renderToast() {
    return html`
      <div class="toast-pill ${this._toastVisible ? "visible" : ""}" role="status" aria-live="polite">
        ${this._toastMessage}
      </div>
    `;
  }

  render() {
    if (!this.config || !this.hass) return html``;
    const chips = this._computeStatusChips();

    if (this.config.display_mode === "summary") {
      return this._renderSummaryView(chips);
    }

    return html`
      <ha-card class="controls-card">
        ${this._renderFullHeader(chips)}
        ${this._renderBodyContent()}
        ${this._renderToast()}
      </ha-card>
    `;
  }

  static get styles() {
    return css`
      :host {
        display: block;
        width: 100%;
        box-sizing: border-box;
        container-type: inline-size;
        font-family: var(--ha-font-family-body, var(--font-family, inherit));

        /* Material 3 Expressive Surface Hierarchy (Nerwyn Material You v5 + HA fallbacks) */
        --m3-surface-low: var(--md-sys-color-surface-container-low, rgba(128, 128, 128, 0.05));
        --m3-surface: var(--md-sys-color-surface-container, var(--ha-card-background, var(--card-background-color)));
        --m3-surface-high: var(--md-sys-color-surface-container-high, rgba(128, 128, 128, 0.1));
        --m3-surface-highest: var(--md-sys-color-surface-container-highest, rgba(128, 128, 128, 0.16));
        --m3-on-surface: var(--md-sys-color-on-surface, var(--primary-text-color));
        --m3-on-surface-variant: var(--md-sys-color-on-surface-variant, var(--secondary-text-color));
        --m3-outline-variant: var(--md-sys-color-outline-variant, var(--divider-color, rgba(128, 128, 128, 0.22)));

        /* Material 3 Accent & Semantic Roles */
        --m3-primary: var(--md-sys-color-primary, var(--primary-color, #0284c7));
        --m3-on-primary: var(--md-sys-color-on-primary, var(--text-primary-color, #ffffff));
        --m3-primary-container: var(--md-sys-color-primary-container, color-mix(in srgb, var(--m3-primary) 18%, transparent));
        --m3-on-primary-container: var(--md-sys-color-on-primary-container, var(--m3-primary));
        --m3-secondary-container: var(--md-sys-color-secondary-container, color-mix(in srgb, var(--m3-primary) 14%, var(--m3-surface-high)));
        --m3-on-secondary-container: var(--md-sys-color-on-secondary-container, var(--m3-on-surface));
        --m3-good: var(--success-color, #16a34a);
        --m3-warn: var(--warning-color, #ea580c);
        --m3-danger: var(--md-sys-color-error, var(--error-color, #dc2626));
        --m3-info: var(--info-color, #0284c7);
        --m3-purple: var(--md-sys-color-tertiary, #7c3aed);

        /* Material 3 Expressive Shape Scale */
        --m3-radius-card: var(--ha-card-border-radius, var(--md-sys-shape-corner-extra-large, 28px));
        --m3-radius-inner: clamp(14px, calc(var(--ha-card-border-radius, 28px) - 10px), 18px);
        --m3-radius-lg: var(--md-sys-shape-corner-large, 16px);
        --m3-radius-md: var(--md-sys-shape-corner-medium, 12px);
        --m3-radius-sm: var(--md-sys-shape-corner-small, 8px);
        --m3-radius-full: var(--md-sys-shape-corner-full, 9999px);

        /* Material 3 Expressive Spring Motion */
        --m3-spatial-fast: var(--md-sys-motion-expressive-spatial-fast, 350ms cubic-bezier(0.42, 1.67, 0.21, 0.90));
        --m3-spatial-default: var(--md-sys-motion-expressive-spatial-default, 500ms cubic-bezier(0.38, 1.21, 0.22, 1.00));
        --m3-effects-fast: var(--md-sys-motion-expressive-effects-fast, 150ms cubic-bezier(0.31, 0.94, 0.34, 1.00));
        --m3-effects-default: var(--md-sys-motion-expressive-effects-default, 200ms cubic-bezier(0.34, 0.80, 0.34, 1.00));
      }

      /* Tone Helper Variables */
      .tone-primary { --tone-accent: var(--m3-primary); }
      .tone-warning { --tone-accent: var(--m3-warn); }
      .tone-success { --tone-accent: var(--m3-good); }
      .tone-purple  { --tone-accent: var(--m3-purple); }
      .tone-info    { --tone-accent: var(--m3-info); }
      .tone-danger  { --tone-accent: var(--m3-danger); }
      .tone-neutral { --tone-accent: var(--m3-on-surface-variant); }

      ha-card.controls-card {
        position: relative;
        background: var(--m3-surface);
        color: var(--m3-on-surface);
        border-radius: var(--m3-radius-card);
        padding: 16px;
        box-sizing: border-box;
        display: flex;
        flex-direction: column;
        gap: 14px;
        overflow: hidden;
      }

      ha-card.controls-card.summary-mode {
        padding: 12px 14px;
        gap: 10px;
      }

      /* Header */
      .card-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
      }

      .header-leading,
      .summary-leading {
        display: flex;
        align-items: center;
        gap: 12px;
        min-width: 0;
        flex: 1;
      }

      .header-trailing,
      .summary-trailing {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
      }

      .header-actions {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
      }

      .icon-well-wrap {
        position: relative;
        flex-shrink: 0;
      }

      .icon-well {
        width: 42px;
        height: 42px;
        border-radius: 14px;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        background: color-mix(in srgb, var(--tone-accent, var(--m3-primary)) 16%, transparent);
        color: var(--tone-accent, var(--m3-primary));
        transition: transform var(--m3-spatial-fast), background-color var(--m3-effects-fast);
      }

      .header-text {
        min-width: 0;
        flex: 1;
      }

      .unit-title-row,
      .row-title-line {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: nowrap;
        min-width: 0;
        overflow: hidden;
      }

      .card-title {
        font-size: 1rem;
        font-weight: 700;
        line-height: 1.25;
        color: var(--m3-on-surface);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        min-width: 0;
      }

      .card-subtitle {
        font-size: 0.78rem;
        color: var(--m3-on-surface-variant);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        margin-top: 1px;
      }

      .status-pill,
      .zone-inline-chip,
      .mini-pill {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        border-radius: var(--m3-radius-full);
        font-weight: 700;
        white-space: nowrap;
        flex-shrink: 0;
        background: color-mix(in srgb, var(--tone-accent, var(--m3-primary)) 16%, transparent);
        color: var(--tone-accent, var(--m3-primary));
        border: 1px solid color-mix(in srgb, var(--tone-accent, var(--m3-primary)) 32%, transparent);
      }

      .status-pill {
        font-size: 0.75rem;
        padding: 4px 10px;
      }

      .zone-inline-chip {
        font-size: 0.7rem;
        padding: 2px 8px;
      }

      .mini-pill {
        font-size: 0.68rem;
        padding: 2px 7px;
      }

      .status-pill.tone-neutral,
      .zone-inline-chip.tone-neutral,
      .mini-pill.tone-neutral {
        background: var(--m3-surface-high);
        color: var(--m3-on-surface-variant);
        border-color: var(--m3-outline-variant);
      }

      /* Summary Strip Parity */
      .summary-strip-main {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        flex-wrap: nowrap;
        cursor: pointer;
        min-width: 0;
      }

      .unit-alert-strip {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
        padding-top: 8px;
        border-top: 1px solid color-mix(in srgb, var(--m3-outline-variant) 50%, transparent);
      }

      .icon-corner-badge {
        position: absolute;
        top: -4px;
        right: -4px;
        min-width: 17px;
        height: 17px;
        padding: 0 4px;
        border-radius: var(--m3-radius-full);
        font-size: 10px;
        font-weight: 800;
        line-height: 17px;
        text-align: center;
        color: #ffffff;
        background: var(--m3-warn);
        box-sizing: border-box;
      }

      .icon-corner-badge.danger { background: var(--m3-danger); }
      .icon-corner-badge.info { background: var(--m3-info); }
      .icon-corner-badge.narrow-fallback { display: none; }

      .inline-drawer {
        display: flex;
        flex-direction: column;
        gap: 14px;
        padding-top: 12px;
        border-top: 1px solid var(--m3-outline-variant);
      }

      @container (max-width: 420px) {
        .strip-secondary-metric {
          display: none;
        }
      }

      @container (max-width: 340px) {
        .zone-inline-chip.compact-inline {
          display: none;
        }
        .icon-corner-badge.narrow-fallback {
          display: inline-block;
        }
      }

      /* Circular M3 Icon Buttons */
      .icon-circle-btn {
        width: 36px;
        height: 36px;
        border-radius: var(--m3-radius-full);
        border: 1px solid color-mix(in srgb, var(--m3-outline-variant) 60%, transparent);
        background: var(--m3-surface-high);
        color: var(--m3-on-surface);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        flex-shrink: 0;
        padding: 0;
        transition: transform var(--m3-spatial-fast), background-color var(--m3-effects-fast), color var(--m3-effects-fast);
      }

      .icon-circle-btn ha-icon {
        --mdc-icon-size: 18px;
      }

      .icon-circle-btn:hover {
        background: var(--m3-primary-container);
        color: var(--m3-on-primary-container);
      }

      .icon-circle-btn:active {
        transform: scale(0.92);
      }

      .icon-circle-btn.active {
        background: var(--m3-primary);
        color: var(--m3-on-primary);
        border-color: var(--m3-primary);
      }

      /* Connected M3 Expressive Tabs (Passable Parity) */
      .popup-tabs {
        display: grid;
        gap: 2px;
        width: 100%;
        box-sizing: border-box;
        flex-shrink: 0;
      }

      .popup-tab {
        position: relative;
        overflow: hidden;
        min-width: 0;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        padding: 9px 8px;
        min-height: 38px;
        border-radius: var(--m3-radius-sm);
        background: var(--m3-surface-highest);
        border: 1px solid color-mix(in srgb, var(--m3-outline-variant) 45%, transparent);
        color: var(--m3-on-surface-variant);
        font-family: inherit;
        font-size: 0.78rem;
        font-weight: 600;
        cursor: pointer;
        user-select: none;
        transition: border-radius var(--m3-spatial-fast), transform var(--m3-spatial-fast), background var(--m3-effects-fast), color var(--m3-effects-fast);
      }

      .popup-tab ha-icon {
        --mdc-icon-size: 16px;
        flex-shrink: 0;
      }

      .popup-tab span {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .popup-tab:first-child {
        border-start-start-radius: var(--m3-radius-full);
        border-end-start-radius: var(--m3-radius-full);
      }

      .popup-tab:last-child {
        border-start-end-radius: var(--m3-radius-full);
        border-end-end-radius: var(--m3-radius-full);
      }

      .popup-tab.active {
        background: var(--m3-primary-container);
        color: var(--m3-on-primary-container);
        border-color: color-mix(in srgb, var(--m3-primary) 40%, transparent);
        border-radius: var(--m3-radius-full);
        font-weight: 700;
      }

      .popup-tab:active {
        transform: scale(0.97);
      }

      /* Sections Layout */
      .sections-container {
        display: flex;
        flex-direction: column;
        gap: 14px;
      }

      .control-section {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .section-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        min-height: 20px;
      }

      .section-head.collapsible {
        cursor: pointer;
        user-select: none;
      }

      .section-head-left,
      .section-head-right {
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
      }

      .section-head-icon {
        --mdc-icon-size: 15px;
        color: var(--m3-on-surface-variant);
      }

      .section-label {
        font-size: 0.72rem;
        font-weight: 700;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        color: var(--m3-on-surface-variant);
      }

      .section-idle-text {
        font-size: 0.74rem;
        color: var(--m3-on-surface-variant);
      }

      .section-action-pill {
        border: none;
        border-radius: var(--m3-radius-full);
        padding: 3px 10px;
        font-family: inherit;
        font-size: 0.72rem;
        font-weight: 700;
        cursor: pointer;
        background: color-mix(in srgb, var(--tone-accent, var(--m3-warn)) 18%, transparent);
        color: var(--tone-accent, var(--m3-warn));
        transition: transform var(--m3-spatial-fast), background-color var(--m3-effects-fast);
      }

      .section-action-pill:active {
        transform: scale(0.94);
      }

      .collapse-chevron {
        --mdc-icon-size: 18px;
        color: var(--m3-on-surface-variant);
        transition: transform var(--m3-effects-default);
      }

      .collapse-chevron.collapsed {
        transform: rotate(-90deg);
      }

      /* Grids & Stacks */
      .control-stack {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .control-grid {
        display: grid;
        gap: 8px;
      }

      .control-grid.cols-1 { grid-template-columns: 1fr; }
      .control-grid.cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .control-grid.cols-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
      .control-grid.cols-4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }

      @container (max-width: 280px) {
        .control-grid.cols-2,
        .control-grid.cols-3 {
          grid-template-columns: 1fr;
        }
      }

      /* Toggle Chips */
      .toggle-chip {
        width: 100%;
        border: 1px solid var(--m3-outline-variant);
        background: var(--m3-surface-low);
        color: var(--m3-on-surface);
        border-radius: var(--m3-radius-lg);
        padding: 9px 11px;
        display: flex;
        align-items: center;
        gap: 9px;
        cursor: pointer;
        text-align: left;
        font-family: inherit;
        box-sizing: border-box;
        transition: transform var(--m3-spatial-fast), background-color var(--m3-effects-fast), border-color var(--m3-effects-fast);
      }

      .toggle-chip:active {
        transform: scale(0.96);
      }

      .toggle-chip.active {
        background: color-mix(in srgb, var(--tone-accent, var(--m3-primary)) 15%, var(--m3-surface-low));
        border-color: color-mix(in srgb, var(--tone-accent, var(--m3-primary)) 52%, transparent);
      }

      .toggle-chip.compact-dot {
        padding: 10px 12px;
      }

      .status-dot {
        width: 9px;
        height: 9px;
        border-radius: 50%;
        flex-shrink: 0;
        background: color-mix(in srgb, var(--m3-on-surface-variant) 35%, transparent);
        transition: background-color var(--m3-effects-fast), transform var(--m3-spatial-fast);
      }

      .status-dot.tone-primary,
      .status-dot.tone-warning,
      .status-dot.tone-success,
      .status-dot.tone-purple,
      .status-dot.tone-info,
      .status-dot.tone-danger {
        background: var(--tone-accent);
        transform: scale(1.12);
      }

      .chip-icon,
      .row-icon {
        width: 32px;
        height: 32px;
        border-radius: 10px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        background: color-mix(in srgb, var(--tone-accent, var(--m3-primary)) 15%, transparent);
        color: var(--tone-accent, var(--m3-primary));
      }

      .chip-icon ha-icon,
      .row-icon ha-icon {
        --mdc-icon-size: 17px;
      }

      .chip-text,
      .row-text {
        min-width: 0;
        flex: 1;
        display: flex;
        flex-direction: column;
      }

      .chip-label,
      .row-title {
        font-size: 0.84rem;
        font-weight: 600;
        color: var(--m3-on-surface);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .chip-sub,
      .row-subtitle {
        font-size: 0.74rem;
        color: var(--m3-on-surface-variant);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      /* Surface Rows & Tiles */
      .surface-row {
        background: var(--m3-surface-low);
        border: 1px solid var(--m3-outline-variant);
        border-radius: var(--m3-radius-lg);
        padding: 9px 12px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        min-width: 0;
        transition: background-color var(--m3-effects-fast), border-color var(--m3-effects-fast);
      }

      .surface-row.active {
        background: color-mix(in srgb, var(--tone-accent, var(--m3-primary)) 13%, var(--m3-surface-low));
        border-color: color-mix(in srgb, var(--tone-accent, var(--m3-primary)) 45%, transparent);
      }

      .surface-row.clickable,
      .row-leading.clickable,
      .telemetry-tile.clickable {
        cursor: pointer;
      }

      .row-leading {
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 0;
        flex: 1;
      }

      .row-controls {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
      }

      .surface-tile {
        background: var(--m3-surface-low);
        border: 1px solid var(--m3-outline-variant);
        border-radius: var(--m3-radius-lg);
        padding: 10px 12px;
        display: flex;
        flex-direction: column;
        gap: 6px;
        min-width: 0;
      }

      .tile-label {
        font-size: 0.74rem;
        font-weight: 600;
        color: var(--m3-on-surface-variant);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      /* M3 Switch */
      .m3-switch {
        position: relative;
        width: 44px;
        height: 26px;
        border-radius: var(--m3-radius-full);
        background: var(--m3-surface-highest);
        border: 1.5px solid var(--m3-outline-variant);
        cursor: pointer;
        flex-shrink: 0;
        padding: 0;
        transition: background-color var(--m3-effects-fast), border-color var(--m3-effects-fast);
      }

      .m3-switch::after {
        content: "";
        position: absolute;
        top: 3px;
        left: 3px;
        width: 17px;
        height: 17px;
        border-radius: 50%;
        background: var(--m3-on-surface-variant);
        transition: transform var(--m3-spatial-fast), background-color var(--m3-effects-fast);
      }

      .m3-switch.on {
        background: var(--tone-accent, var(--m3-primary));
        border-color: var(--tone-accent, var(--m3-primary));
      }

      .m3-switch.on::after {
        transform: translateX(18px);
        background: var(--m3-on-primary);
      }

      .secondary-toggle-pill {
        border: 1px solid var(--m3-outline-variant);
        background: var(--m3-surface);
        color: var(--m3-on-surface-variant);
        border-radius: var(--m3-radius-full);
        padding: 4px 10px;
        font-family: inherit;
        font-size: 0.74rem;
        font-weight: 600;
        cursor: pointer;
        transition: all var(--m3-effects-fast);
      }

      .secondary-toggle-pill.active {
        background: color-mix(in srgb, var(--tone-accent, var(--m3-primary)) 18%, var(--m3-surface));
        border-color: var(--tone-accent, var(--m3-primary));
        color: var(--tone-accent, var(--m3-primary));
      }

      /* Time & Select Inputs */
      .m3-time-input,
      .m3-select {
        background: var(--m3-surface);
        color: var(--m3-on-surface);
        border: 1px solid var(--m3-outline-variant);
        border-radius: var(--m3-radius-md);
        padding: 5px 8px;
        font-family: inherit;
        font-size: 0.78rem;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        cursor: pointer;
        box-sizing: border-box;
      }

      .m3-time-input.full,
      .m3-select {
        width: 100%;
      }

      /* 24-Hour Day Phase Timeline */
      .timeline-box {
        background: var(--m3-surface-low);
        border: 1px solid var(--m3-outline-variant);
        border-radius: var(--m3-radius-lg);
        padding: 12px;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .timeline-bar {
        display: flex;
        height: 14px;
        border-radius: var(--m3-radius-full);
        overflow: hidden;
        background: var(--m3-surface-highest);
      }

      .timeline-seg { height: 100%; }
      .seg-morning { background: var(--m3-warn); }
      .seg-day { background: color-mix(in srgb, var(--m3-primary) 72%, transparent); }
      .seg-night { background: color-mix(in srgb, var(--m3-purple) 52%, transparent); }

      .timeline-axis {
        display: flex;
        justify-content: space-between;
        font-size: 0.72rem;
        color: var(--m3-on-surface-variant);
        font-variant-numeric: tabular-nums;
      }

      .timeline-legend {
        display: flex;
        flex-wrap: wrap;
        gap: 12px;
        font-size: 0.74rem;
        color: var(--m3-on-surface-variant);
      }

      .timeline-legend span {
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }

      .legend-dot {
        width: 9px;
        height: 9px;
        border-radius: 50%;
        display: inline-block;
      }

      /* Steppers */
      .stepper-inline,
      .stepper-btns {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
      }

      .stepper-btn {
        width: 30px;
        height: 30px;
        border-radius: 10px;
        border: 1px solid var(--m3-outline-variant);
        background: var(--m3-surface);
        color: var(--m3-on-surface);
        font-family: inherit;
        font-size: 1rem;
        font-weight: 700;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        user-select: none;
        padding: 0;
        transition: transform var(--m3-spatial-fast), background-color var(--m3-effects-fast);
      }

      .stepper-btn:hover {
        background: var(--m3-primary-container);
        color: var(--m3-on-primary-container);
      }

      .stepper-btn:active {
        transform: scale(0.9);
      }

      .stepper-val {
        min-width: 52px;
        text-align: center;
        font-size: 0.82rem;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
      }

      .stepper-big-val {
        font-size: 0.92rem;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
      }

      /* M3 Expressive Slider (Passable Parity: .slider-track + .dimmer-range) */
      .slider-card {
        background: var(--m3-surface-low);
        border: 1px solid var(--m3-outline-variant);
        border-radius: var(--m3-radius-lg);
        padding: 12px 14px 14px;
        display: flex;
        flex-direction: column;
        gap: 12px;
      }

      .slider-meta-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .slider-label-wrap {
        display: flex;
        align-items: center;
        gap: 7px;
        min-width: 0;
      }

      .slider-icon {
        --mdc-icon-size: 18px;
        color: var(--m3-primary);
        flex-shrink: 0;
      }

      .slider-badges {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
      }

      .slider-telemetry {
        font-size: 0.74rem;
        font-weight: 600;
        color: var(--m3-on-surface-variant);
        font-variant-numeric: tabular-nums;
      }

      .slider-readout {
        font-size: 0.88rem;
        font-weight: 800;
        font-variant-numeric: tabular-nums;
        min-width: 34px;
        text-align: right;
      }

      .slider-track {
        position: relative;
        width: 100%;
        height: 16px;
        border-radius: 8px;
        background: var(--m3-secondary-container);
        display: flex;
        align-items: center;
      }

      .slider-track::after {
        content: "";
        position: absolute;
        right: 6px;
        top: 50%;
        transform: translateY(-50%);
        width: 4px;
        height: 4px;
        border-radius: 50%;
        background: var(--m3-primary);
        pointer-events: none;
        z-index: 1;
      }

      .slider-fill {
        height: 100%;
        border-radius: 8px 2px 2px 8px;
        background: var(--m3-primary);
        pointer-events: none;
        z-index: 1;
      }

      .slider-marker {
        position: absolute;
        top: -3px;
        bottom: -3px;
        width: 3px;
        border-radius: var(--m3-radius-full);
        background: var(--m3-warn);
        pointer-events: none;
        z-index: 2;
      }

      .dimmer-range {
        position: absolute;
        inset: -8px 0;
        width: 100%;
        height: 32px;
        margin: 0;
        -webkit-appearance: none;
        appearance: none;
        background: transparent;
        cursor: pointer;
        z-index: 3;
      }

      .dimmer-range::-webkit-slider-thumb {
        -webkit-appearance: none;
        appearance: none;
        width: 4px;
        height: 26px;
        border-radius: var(--m3-radius-full);
        background: var(--m3-primary);
        box-shadow: 0 0 0 3px var(--m3-surface-low);
      }

      .dimmer-range::-moz-range-thumb {
        width: 4px;
        height: 26px;
        border: none;
        border-radius: var(--m3-radius-full);
        background: var(--m3-primary);
        box-shadow: 0 0 0 3px var(--m3-surface-low);
      }

      /* Connected M3 Segmented Controls */
      .segmented-row {
        flex-wrap: wrap;
        gap: 8px;
      }

      .m3-seg-group {
        display: grid;
        gap: 2px;
        min-width: 160px;
      }

      .m3-seg-btn {
        border: 1px solid color-mix(in srgb, var(--m3-outline-variant) 55%, transparent);
        background: var(--m3-surface);
        color: var(--m3-on-surface-variant);
        padding: 6px 10px;
        font-family: inherit;
        font-size: 0.74rem;
        font-weight: 600;
        cursor: pointer;
        border-radius: 6px;
        transition: all var(--m3-effects-fast), border-radius var(--m3-spatial-fast);
      }

      .m3-seg-btn:first-child {
        border-start-start-radius: var(--m3-radius-full);
        border-end-start-radius: var(--m3-radius-full);
      }

      .m3-seg-btn:last-child {
        border-start-end-radius: var(--m3-radius-full);
        border-end-end-radius: var(--m3-radius-full);
      }

      .m3-seg-btn.active {
        background: var(--m3-primary-container);
        color: var(--m3-on-primary-container);
        border-color: color-mix(in srgb, var(--m3-primary) 45%, transparent);
        border-radius: var(--m3-radius-full);
        font-weight: 700;
      }

      /* Action & Transport Bars */
      .transport-shell {
        background: var(--m3-surface-low);
        border: 1px solid var(--m3-outline-variant);
        border-radius: var(--m3-radius-lg);
        padding: 12px;
        display: flex;
        flex-direction: column;
        gap: 12px;
      }

      .transport-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .transport-row {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 10px;
      }

      .action-pill {
        border: 1px solid var(--m3-outline-variant);
        background: var(--m3-surface);
        color: var(--m3-on-surface);
        border-radius: var(--m3-radius-full);
        padding: 8px 14px;
        font-family: inherit;
        font-size: 0.78rem;
        font-weight: 700;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        cursor: pointer;
        transition: transform var(--m3-spatial-fast), background-color var(--m3-effects-fast), border-color var(--m3-effects-fast);
      }

      .action-pill ha-icon {
        --mdc-icon-size: 16px;
      }

      .action-pill.primary {
        background: var(--tone-accent, var(--m3-primary));
        color: var(--m3-on-primary);
        border-color: transparent;
        padding: 9px 20px;
      }

      .action-pill.armed {
        background: var(--m3-danger);
        color: #ffffff;
        border-color: var(--m3-danger);
      }

      .action-pill:active {
        transform: scale(0.95);
      }

      /* Telemetry Strip */
      .telemetry-tile {
        background: var(--m3-surface-low);
        border: 1px solid var(--m3-outline-variant);
        border-radius: var(--m3-radius-lg);
        padding: 10px 8px;
        text-align: center;
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
      }

      .telemetry-val {
        font-size: 0.94rem;
        font-weight: 800;
        font-variant-numeric: tabular-nums;
        color: var(--m3-on-surface);
      }

      .telemetry-unit {
        font-size: 0.7rem;
        color: var(--m3-on-surface-variant);
      }

      /* Toast */
      .toast-pill {
        position: absolute;
        left: 50%;
        bottom: 12px;
        transform: translateX(-50%) translateY(14px);
        background: var(--m3-on-surface);
        color: var(--m3-surface);
        padding: 6px 14px;
        border-radius: var(--m3-radius-full);
        font-size: 0.76rem;
        font-weight: 600;
        opacity: 0;
        pointer-events: none;
        white-space: nowrap;
        z-index: 10;
        transition: opacity var(--m3-effects-fast), transform var(--m3-spatial-fast);
      }

      .toast-pill.visible {
        opacity: 1;
        transform: translateX(-50%) translateY(0);
      }

      .empty-state {
        padding: 18px;
        text-align: center;
        font-size: 0.82rem;
        color: var(--m3-on-surface-variant);
        background: var(--m3-surface-low);
        border-radius: var(--m3-radius-lg);
      }

      /* M3 Popup Dialog (Passable Parity: leading-left .close-button) */
      .popup-overlay {
        position: fixed;
        inset: 0;
        background-color: var(--mdc-dialog-scrim-color, var(--dialog-backdrop-background, rgba(0, 0, 0, 0.36)));
        backdrop-filter: var(--ha-dialog-scrim-backdrop-filter, var(--dialog-backdrop-filter, none));
        -webkit-backdrop-filter: var(--ha-dialog-scrim-backdrop-filter, var(--dialog-backdrop-filter, none));
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        box-sizing: border-box;
        overscroll-behavior: contain;
        z-index: 9999;
        animation: pcc-fade-in var(--m3-effects-default) forwards;
      }

      .popup-overlay.closing {
        animation: pcc-fade-out var(--m3-effects-fast) forwards;
      }

      .popup-content {
        background: var(--ha-dialog-surface-background, var(--m3-surface));
        color: var(--m3-on-surface);
        border-radius: var(--ha-dialog-border-radius, var(--m3-radius-card));
        width: 100%;
        max-width: 560px;
        max-height: 90vh;
        padding: 16px 18px 20px;
        box-sizing: border-box;
        display: flex;
        flex-direction: column;
        gap: 12px;
        box-shadow: var(--md-sys-elevation-level3, 0 16px 40px rgba(0, 0, 0, 0.28));
        animation: pcc-scale-in var(--m3-spatial-fast) forwards;
      }

      .popup-content.closing {
        animation: pcc-scale-out var(--m3-effects-fast) forwards;
      }

      .drag-handle {
        display: none;
        width: 36px;
        height: 4px;
        border-radius: var(--m3-radius-full);
        background: var(--m3-outline-variant);
        margin: 0 auto 2px;
      }

      .popup-header {
        display: flex;
        align-items: center;
        justify-content: flex-start;
        gap: 10px;
        padding-bottom: 10px;
        border-bottom: 1px solid var(--m3-outline-variant);
        flex-shrink: 0;
      }

      .close-button {
        background: transparent;
        border: none;
        width: 40px;
        height: 40px;
        padding: 0;
        border-radius: var(--m3-radius-full);
        color: var(--m3-on-surface-variant);
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        transition: background-color var(--m3-effects-fast), transform var(--m3-spatial-fast);
      }

      .close-button:hover {
        background: var(--m3-surface-high);
        color: var(--m3-on-surface);
      }

      .popup-header-left {
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 0;
        flex: 1;
      }

      .popup-badge-icon {
        width: 36px;
        height: 36px;
        border-radius: var(--m3-radius-md);
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        background: color-mix(in srgb, var(--tone-accent, var(--m3-primary)) 16%, transparent);
        color: var(--tone-accent, var(--m3-primary));
      }

      .popup-body {
        display: flex;
        flex-direction: column;
        gap: 14px;
        overflow-y: auto;
        padding-right: 2px;
      }

      @media (max-width: 600px) {
        .popup-overlay {
          align-items: flex-end;
          padding: 0;
        }
        .popup-content {
          max-width: 100%;
          max-height: 92vh;
          border-radius: var(--m3-radius-card) var(--m3-radius-card) 0 0;
          padding-bottom: max(20px, env(safe-area-inset-bottom));
        }
        .drag-handle {
          display: block;
        }
      }

      @keyframes pcc-fade-in {
        from { opacity: 0; }
        to { opacity: 1; }
      }
      @keyframes pcc-fade-out {
        from { opacity: 1; }
        to { opacity: 0; }
      }
      @keyframes pcc-scale-in {
        from { opacity: 0; transform: translateY(16px) scale(0.97); }
        to { opacity: 1; transform: translateY(0) scale(1); }
      }
      @keyframes pcc-scale-out {
        from { opacity: 1; transform: translateY(0) scale(1); }
        to { opacity: 0; transform: translateY(14px) scale(0.97); }
      }

      @media (prefers-reduced-motion: reduce) {
        *,
        *::before,
        *::after {
          animation-duration: 0.01ms !important;
          animation-iteration-count: 1 !important;
          transition-duration: 0.01ms !important;
        }
      }
    `;
  }
}

// =============================================================================
// VISUAL UI EDITOR (Passable Parity: <ha-form> + Structured Layout Inspector)
// =============================================================================
const EDITOR_SCHEMA = [
  { name: "title", selector: { text: {} } },
  { name: "subtitle", selector: { text: {} } },
  { name: "icon", selector: { icon: {} } },
  {
    name: "accent",
    selector: {
      select: {
        mode: "dropdown",
        options: [
          { value: "primary", label: "Primary (Theme)" },
          { value: "warning", label: "Warning (Amber/Orange)" },
          { value: "success", label: "Success (Green)" },
          { value: "purple", label: "Tertiary (Purple)" },
          { value: "info", label: "Info (Blue)" },
          { value: "danger", label: "Error (Red)" },
        ],
      },
    },
  },
  {
    name: "display_mode",
    selector: {
      select: {
        mode: "dropdown",
        options: [
          { value: "full", label: "Full Card" },
          { value: "summary", label: "Compact Summary Strip" },
        ],
      },
    },
  },
  {
    name: "detail_mode",
    selector: {
      select: {
        mode: "dropdown",
        options: [
          { value: "expand", label: "Inline Expand Drawer (Phones)" },
          { value: "popup", label: "M3 Popup Dialog (Wall Panels)" },
        ],
      },
    },
  },
  {
    name: "alert_layout",
    selector: {
      select: {
        mode: "dropdown",
        options: [
          { value: "auto", label: "Auto (Strip on Expand, Compact on Popup)" },
          { value: "strip", label: "Wrapping Alert Strip" },
          { value: "compact", label: "Single-Line Compact Chip" },
          { value: "badge", label: "Icon Corner Badge Only" },
        ],
      },
    },
  },
  { name: "show_header", selector: { boolean: {} } },
];

class PassableControlsCardEditor extends LitElement {
  static get properties() {
    return {
      hass: { type: Object },
      config: { type: Object },
      _jsonError: { state: true },
    };
  }

  constructor() {
    super();
    this._jsonError = "";
  }

  setConfig(config) {
    this.config = { ...(config || {}) };
  }

  _fireChanged(nextConfig) {
    this.config = nextConfig;
    this.dispatchEvent(
      new CustomEvent("config-changed", {
        detail: { config: nextConfig },
        bubbles: true,
        composed: true,
      })
    );
  }

  _onFormChanged(ev) {
    const val = ev.detail?.value;
    if (!val) return;
    this._fireChanged({ ...this.config, ...val });
  }

  _onStructureBlur(ev) {
    const raw = ev.target.value.trim();
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw);
      this._jsonError = "";
      if (Array.isArray(parsed)) {
        const next = { ...this.config, sections: parsed };
        delete next.tabs;
        this._fireChanged(next);
      } else if (parsed && typeof parsed === "object") {
        const next = { ...this.config };
        if (Array.isArray(parsed.tabs)) {
          next.tabs = parsed.tabs;
          delete next.sections;
        }
        if (Array.isArray(parsed.sections)) {
          next.sections = parsed.sections;
          delete next.tabs;
        }
        if (Array.isArray(parsed.quick_actions)) next.quick_actions = parsed.quick_actions;
        if (parsed.status_summary !== undefined) next.status_summary = parsed.status_summary;
        if (Array.isArray(parsed.subtitle_entities)) next.subtitle_entities = parsed.subtitle_entities;
        this._fireChanged(next);
      }
    } catch (err) {
      this._jsonError = `Invalid JSON: ${err.message}`;
    }
  }

  render() {
    if (!this.hass || !this.config) return html``;
    const structurePayload = {};
    if (Array.isArray(this.config.tabs) && this.config.tabs.length > 0) {
      structurePayload.tabs = this.config.tabs;
    } else {
      structurePayload.sections = this.config.sections || [];
    }
    if (this.config.status_summary) structurePayload.status_summary = this.config.status_summary;
    if (this.config.quick_actions?.length) structurePayload.quick_actions = this.config.quick_actions;
    if (this.config.subtitle_entities?.length) structurePayload.subtitle_entities = this.config.subtitle_entities;

    return html`
      <div class="editor-wrap">
        <ha-form
          .hass=${this.hass}
          .data=${{
            title: this.config.title ?? "Controls",
            subtitle: this.config.subtitle ?? "",
            icon: this.config.icon ?? "mdi:tune-variant",
            accent: this.config.accent ?? "primary",
            display_mode: this.config.display_mode ?? "full",
            detail_mode: this.config.detail_mode ?? "expand",
            alert_layout: this.config.alert_layout ?? "auto",
            show_header: this.config.show_header !== false,
          }}
          .schema=${EDITOR_SCHEMA}
          .computeLabel=${(s) => formatOptionLabel(s.name)}
          @value-changed=${this._onFormChanged}
        ></ha-form>

        <div class="editor-section">
          <div class="editor-label">Tabs, Sections &amp; Header Rules (JSON — or switch to YAML Editor)</div>
          <textarea
            class="editor-json"
            rows="12"
            .value=${JSON.stringify(structurePayload, null, 2)}
            @blur=${this._onStructureBlur}
          ></textarea>
          ${this._jsonError ? html`<div class="editor-error">${this._jsonError}</div>` : ""}
        </div>
      </div>
    `;
  }

  static get styles() {
    return css`
      .editor-wrap {
        display: flex;
        flex-direction: column;
        gap: 16px;
      }
      .editor-section {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .editor-label {
        font-size: 0.8rem;
        font-weight: 600;
        color: var(--secondary-text-color);
      }
      .editor-json {
        width: 100%;
        box-sizing: border-box;
        font-family: var(--code-font-family, monospace);
        font-size: 0.78rem;
        padding: 10px;
        border-radius: 12px;
        border: 1px solid var(--divider-color);
        background: var(--secondary-background-color);
        color: var(--primary-text-color);
        resize: vertical;
      }
      .editor-error {
        font-size: 0.78rem;
        color: var(--error-color, #dc2626);
        font-weight: 600;
      }
    `;
  }
}

if (!customElements.get("passable-controls-card")) {
  customElements.define("passable-controls-card", PassableControlsCard);
}
if (!customElements.get("passable-controls-card-editor")) {
  customElements.define("passable-controls-card-editor", PassableControlsCardEditor);
}

window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === "passable-controls-card")) {
  window.customCards.push({
    type: "passable-controls-card",
    name: "Passable Controls Card",
    description:
      "Material 3 Expressive settings & controls hub with tabs, toggles, paired schedules, sliders, steppers, segmented modes, and summary/popup modes.",
    preview: true,
    documentationURL: "https://github.com/GBear09/passable-controls-card",
  });
}
