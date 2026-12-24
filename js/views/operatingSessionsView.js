window.DSaver = window.DSaver || {};

(function (ns) {
  "use strict";

  const {
    COLOR_PALETTE,
    NULL_FREIGHT_CARS,
    NULL_LOCOMOTIVE,
    cloneList,
    cloneSessions,
    escapeHtml,
    exportCombinedJson,
    getCarColorCode,
    icon,
    isCarValue,
    isLocoValue,
    normalizeAssetUrl,
    parseBackupJson,
  } = ns;

  ns.createOperatingSessionsView = function (callbacks) {
    let query = "";
    let newestFirst = true;
    let page = 0;
    let isEditing = false;
    let draftSessions = [];
    let draftImportedStock = null; // { locomotives, freightCars } | null
    let undoStack = []; // [{ sessions, importedStock }]
    let confirmAction = null; // { kind: 'clear'|'reset'|'import', step: 'confirm'|'export', seedVariant?: 'default'|'driverD' }
    let pendingImport = null; // { parsed, fileName, scope: 'page'|'both'|'other' }
    let picker = null; // { kind, sessionId, currentId/colorCode/currentCode, anchorRect }
    let feedback = null; // { kind: 'info'|'error', text }
    const pageSize = 25;
    let isAltPressed = false;
    let lastRoot = null;
    let lastCtx = null;

    const RESET_TITLE_DEFAULT =
      "Restore all operating sessions and rolling stock to the default seed data";
    const RESET_TITLE_DRIVER_D =
      "Restore all operating sessions and rolling stock to the Driver-D seed data";

    function syncResetSeedTooltip() {
      if (!lastRoot) return;
      const btn = lastRoot.querySelector("#sessions-reset-btn");
      if (btn) {
        btn.title = isAltPressed ? RESET_TITLE_DRIVER_D : RESET_TITLE_DEFAULT;
      }
    }

    function onDocMouseDown(e) {
      if (!lastCtx || ns.getActiveTab() !== "sessions" || !picker) return;
      const menuEl = document.getElementById("session-picker-menu");
      if (menuEl && !menuEl.contains(e.target)) {
        if (!e.target.closest || !e.target.closest("[data-session-picker-trigger='true']")) {
          picker = null;
          render(lastRoot, lastCtx);
        }
      }
    }

    function onKeyDown(e) {
      if (!lastCtx || ns.getActiveTab() !== "sessions") return;
      if (isEditing && (e.key === "Alt" || e.altKey) && !isAltPressed) {
        isAltPressed = true;
        syncResetSeedTooltip();
      }
      if (e.key === "Escape") {
        if (picker) { picker = null; render(lastRoot, lastCtx); }
        else if (confirmAction) { confirmAction = null; pendingImport = null; render(lastRoot, lastCtx); }
      }
    }

    function onKeyUp(e) {
      if (isAltPressed && (e.key === "Alt" || !e.altKey)) {
        isAltPressed = false;
        syncResetSeedTooltip();
      }
    }

    function onWindowBlur() {
      if (isAltPressed) {
        isAltPressed = false;
        syncResetSeedTooltip();
      }
    }

    document.addEventListener("mousedown", onDocMouseDown);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onWindowBlur);

    function pushDraft(next, message, nextStock) {
      undoStack = undoStack.slice(-49).concat([{ sessions: draftSessions, importedStock: draftImportedStock }]);
      draftSessions = next;
      if (nextStock !== undefined) draftImportedStock = nextStock;
      if (message) feedback = { kind: "info", text: message };
    }

    function getFiltered(activeSessions, locoMap, carMap) {
      const q = query.trim().toLowerCase();
      const list = newestFirst ? activeSessions.slice().reverse() : activeSessions;
      if (!q) return list;
      return list.filter(function (s) {
        if (String(s.id).includes(q)) return true;
        if ((s.inbound.date && s.inbound.date.includes(q)) || (s.outbound.date && s.outbound.date.includes(q))) return true;
        const loco = locoMap.get(s.inbound.locoId);
        if (s.inbound.locoId.toLowerCase().includes(q) || (loco && loco.name.toLowerCase().includes(q))) return true;
        const allSpots = s.inbound.spots.concat(s.outbound.spots);
        for (let i = 0; i < allSpots.length; i++) {
          const occ = allSpots[i];
          if (isCarValue(occ)) {
            const car = carMap.get(occ);
            if (String(occ).includes(q) || (car && car.name.toLowerCase().includes(q))) return true;
          }
        }
        return false;
      });
    }

    function render(root, ctx) {
      lastRoot = root;
      lastCtx = ctx;
      const sessions = ctx.sessions;
      const selectedSessionId = ctx.selectedSessionId;
      const pendingNextSession = ctx.pendingNextSession;
      const locomotives = isEditing && draftImportedStock ? draftImportedStock.locomotives : ctx.locomotives;
      const freightCars = isEditing && draftImportedStock ? draftImportedStock.freightCars : ctx.freightCars;

      const locoMap = new Map([[NULL_LOCOMOTIVE.id, NULL_LOCOMOTIVE]]);
      locomotives.forEach(function (l) { locoMap.set(l.id, l); });
      const carMap = new Map(NULL_FREIGHT_CARS.map(function (c) { return [c.code, c]; }));
      freightCars.forEach(function (c) { carMap.set(c.code, c); });

      const activeSessions = isEditing ? draftSessions : sessions;
      const selectedSession =
        activeSessions.find(function (s) { return s.id === selectedSessionId; }) ||
        activeSessions[activeSessions.length - 1];

      const filtered = getFiltered(activeSessions, locoMap, carMap);
      const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
      const safePage = Math.min(page, totalPages - 1);
      const pageRows = filtered.slice(safePage * pageSize, (safePage + 1) * pageSize);

      function renderLocoPill(sessionId, locoId) {
        const loco = locoMap.get(locoId);
        const title = isEditing ? `Click to change locomotive in session #${sessionId}` : (loco && loco.name) || locoId;
        if (isEditing) {
          return `<button type="button" data-session-picker-trigger="true" data-pick-type="loco" data-session-id="${sessionId}" data-current-id="${escapeHtml(locoId)}" class="badge mono" title="${escapeHtml(title)}" style="background:#1e293b; color:#fff; border-color:#475569;">${escapeHtml(locoId)}</button>`;
        }
        return `<span class="badge mono" title="${escapeHtml(title)}" style="background:#1e293b; color:#fff;">${escapeHtml(locoId)}</span>`;
      }

      function renderSpotPill(sessionId, occ) {
        if (occ === null || occ === 0) return '<span style="color:#cbd5e1;">—</span>';
        if (isLocoValue(occ)) return renderLocoPill(sessionId, occ);
        if (isCarValue(occ)) {
          const cc = getCarColorCode(occ);
          const pal = COLOR_PALETTE[cc];
          const car = carMap.get(occ);
          const title = isEditing
            ? `Click to change ${(pal && pal.name) || ""} car in session #${sessionId}`
            : (car && car.name) || String(occ);
          const st = `background:${(pal && pal.bg) || "#f8fafc"}; color:${(pal && pal.text) || "#1e293b"}; border-color:${(pal && pal.border) || "#cbd5e1"};`;
          if (isEditing) {
            return `<button type="button" data-session-picker-trigger="true" data-pick-type="car" data-session-id="${sessionId}" data-color-code="${cc}" data-current-code="${occ}" class="badge mono" title="${escapeHtml(title)}" style="${st}">${occ}</button>`;
          }
          return `<span class="badge mono" title="${escapeHtml(title)}" style="${st}">${occ}</span>`;
        }
        return `<span>${escapeHtml(occ)}</span>`;
      }

      const tableBodyHtml =
        pageRows.length === 0
          ? `<tr><td colspan="15" style="text-align:center; padding:1.5rem; color:var(--text-muted);">` +
            (activeSessions.length === 0
              ? "No operating sessions found. Use Edit Sessions to import a JSON file or reset to seed data."
              : "No operating sessions match your search.") +
            `</td></tr>`
          : pageRows.map(function (s) {
              const isSelected = s.id === selectedSessionId;
              const rowCls = `${isEditing ? "" : "clickable"} ${isSelected ? "selected-row" : ""}`;
              return (
                `<tr class="${rowCls}" data-open-session="${s.id}">` +
                `  <td rowspan="2" class="mono" style="font-weight:700; border-right:1px solid var(--border-subtle); white-space:nowrap;">` +
                `    <div style="display:flex; flex-direction:column; align-items:flex-start; gap:0.3rem;">` +
                `      <span>#${s.id}</span>` +
                (isEditing
                  ? `<button type="button" class="btn btn-sm btn-danger-outline" data-delete-session="${s.id}" style="padding:0.18rem 0.42rem; font-size:0.7rem;" title="Delete session #${s.id} and renumber remaining sessions">${icon("trash", 11)} Delete</button>`
                  : "") +
                `    </div>` +
                `  </td>` +
                `  <td><span class="badge" style="background:#eff6ff; color:#1d4ed8;">Inbound</span></td>` +
                `  <td class="mono">${escapeHtml(s.inbound.date || "—")}</td>` +
                `  <td class="mono">${renderLocoPill(s.id, s.inbound.locoId)}</td>` +
                `  <td class="mono">${s.inbound.destinations.join(" · ")}</td>` +
                s.inbound.spots.map(function (occ) { return `<td>${renderSpotPill(s.id, occ)}</td>`; }).join("") +
                `</tr>` +
                `<tr class="${rowCls}" data-open-session="${s.id}">` +
                `  <td><span class="badge" style="background:#f0fdf4; color:#15803d;">Outbound</span></td>` +
                `  <td class="mono">${escapeHtml(s.outbound.date || "—")}</td>` +
                `  <td class="mono">${renderLocoPill(s.id, s.outbound.locoId)}</td>` +
                `  <td class="mono">${s.outbound.destinations.join(" · ")}</td>` +
                s.outbound.spots.map(function (occ) { return `<td>${renderSpotPill(s.id, occ)}</td>`; }).join("") +
                `</tr>`
              );
            }).join("");

      let modalHtml = "";
      if (confirmAction) {
        if (confirmAction.step === "confirm") {
          const isDriverDReset = confirmAction.kind === "reset" && confirmAction.seedVariant === "driverD";
          const titleHtml =
            confirmAction.kind === "clear"
              ? `${icon("trash", 18)} Clear All Sessions?`
              : confirmAction.kind === "reset"
                ? `${icon("rotateCcw", 18)} ${isDriverDReset ? "Reset to Driver-D Seed Data?" : "Reset to Seed Data?"}`
                : `${icon("upload", 18)} Import JSON Data?`;
          let descHtml = "";
          if (confirmAction.kind === "clear") {
            descHtml = `This will remove all <strong>${draftSessions.length}</strong> operating session${draftSessions.length === 1 ? "" : "s"} from the list. Are you sure you want to continue?`;
          } else if (confirmAction.kind === "reset") {
            descHtml = isDriverDReset
              ? "This will replace all current operating sessions and rolling stock with the Driver-D seed data (seedData_DriverD.json). Are you sure you want to continue?"
              : "This will replace all current operating sessions and rolling stock with the default seed data. Are you sure you want to continue?";
          } else if (pendingImport && pendingImport.parsed.hasSessions && pendingImport.parsed.hasStock) {
            const p = pendingImport.parsed;
            descHtml =
              `<strong>Warning:</strong> Importing from <strong>${escapeHtml(pendingImport.fileName)}</strong> will replace existing information. This file contains both ` +
              `<strong>${p.sessions.length} operating session${p.sessions.length === 1 ? "" : "s"}</strong> and ` +
              `<strong>${p.locomotives.length + p.freightCars.length} rolling stock units</strong> (${p.locomotives.length} locos, ${p.freightCars.length} cars).<br /><br />` +
              `Would you like to import <strong>only Operating Sessions</strong> or <strong>both Operating Sessions and Rolling Stock</strong>?`;
          } else if (pendingImport && pendingImport.parsed.hasSessions) {
            const p = pendingImport.parsed;
            descHtml = `<strong>Warning:</strong> Importing <strong>${escapeHtml(pendingImport.fileName)}</strong> (<strong>${p.sessions.length}</strong> session${p.sessions.length === 1 ? "" : "s"}) will replace all <strong>${draftSessions.length}</strong> existing operating session${draftSessions.length === 1 ? "" : "s"}. Are you sure you want to continue?`;
          } else if (pendingImport) {
            const p = pendingImport.parsed;
            descHtml = `<strong>Warning:</strong> <strong>${escapeHtml(pendingImport.fileName)}</strong> contains rolling stock only (<strong>${p.locomotives.length}</strong> locomotives, <strong>${p.freightCars.length}</strong> freight cars) and no operating sessions. Importing will replace all existing rolling stock. Continue?`;
          }
          const isBothImport = confirmAction.kind === "import" && pendingImport && pendingImport.parsed.hasSessions && pendingImport.parsed.hasStock;
          modalHtml =
            `<div class="modal-backdrop" id="sess-modal-backdrop">` +
            `  <div class="card modal-card" id="sess-modal-card" style="max-width:460px;">` +
            `    <h3 class="section-title" style="margin-bottom:0.5rem; color:#b91c1c;">${titleHtml}</h3>` +
            `    <p style="margin:0 0 1rem; font-size:0.86rem; color:var(--text-muted); line-height:1.5;">${descHtml}</p>` +
            `    <div style="display:flex; gap:0.5rem; justify-content:flex-end; flex-wrap:wrap;">` +
            `      <button type="button" class="btn btn-sm" id="sess-modal-cancel">Cancel</button>` +
            (isBothImport
              ? `<button type="button" class="btn btn-sm btn-danger" id="sess-modal-page-only">Sessions Only</button>` +
                `<button type="button" class="btn btn-sm btn-primary" id="sess-modal-both">Both (Sessions &amp; Rolling Stock)</button>`
              : `<button type="button" class="btn btn-sm btn-danger" id="sess-modal-continue">Continue</button>`) +
            `    </div>` +
            `  </div>` +
            `</div>`;
        } else {
          const isDriverDReset = confirmAction.kind === "reset" && confirmAction.seedVariant === "driverD";
          const desc =
            confirmAction.kind === "clear"
              ? "Would you like to export your existing rolling stock and operating sessions as a JSON file before clearing all sessions?"
              : confirmAction.kind === "reset"
                ? isDriverDReset
                  ? "Would you like to export your existing rolling stock and operating sessions as a JSON file before resetting to Driver-D seed data (seedData_DriverD.json)?"
                  : "Would you like to export your existing rolling stock and operating sessions as a JSON file before resetting to seed data?"
                : "Would you like to export your existing rolling stock and operating sessions as a JSON file before replacing data with the imported file?";
          const withoutLabel =
            confirmAction.kind === "clear"
              ? "Clear Without Exporting"
              : confirmAction.kind === "reset"
                ? "Reset Without Exporting"
                : "Import Without Exporting";
          const withLabel =
            confirmAction.kind === "clear"
              ? "Export JSON & Clear"
              : confirmAction.kind === "reset"
                ? "Export JSON & Reset"
                : "Export JSON & Import";
          modalHtml =
            `<div class="modal-backdrop" id="sess-modal-backdrop">` +
            `  <div class="card modal-card" id="sess-modal-card" style="max-width:460px;">` +
            `    <h3 class="section-title" style="margin-bottom:0.5rem;">${icon("download", 18)} Export Existing Data First?</h3>` +
            `    <p style="margin:0 0 1rem; font-size:0.86rem; color:var(--text-muted); line-height:1.5;">${desc}</p>` +
            `    <div style="display:flex; gap:0.5rem; justify-content:flex-end; flex-wrap:wrap;">` +
            `      <button type="button" class="btn btn-sm" id="sess-modal-cancel">Cancel</button>` +
            `      <button type="button" class="btn btn-sm btn-danger" id="sess-modal-without">${withoutLabel}</button>` +
            `      <button type="button" class="btn btn-primary btn-sm" id="sess-modal-with">${icon("download", 14)} ${withLabel}</button>` +
            `    </div>` +
            `  </div>` +
            `</div>`;
        }
      }

      let pickerHtml = "";
      if (isEditing && picker) {
        const menuWidth = picker.kind === "loco" ? 235 : 250;
        const menuHeight = 290;
        const margin = 8;
        let left = picker.anchorRect.left;
        if (left + menuWidth > window.innerWidth - margin) left = Math.max(margin, window.innerWidth - menuWidth - margin);
        let top = picker.anchorRect.bottom + 4;
        if (top + menuHeight > window.innerHeight - margin) top = Math.max(margin, picker.anchorRect.top - menuHeight - 4);

        if (picker.kind === "loco") {
          pickerHtml =
            `<div id="session-picker-menu" class="picker-menu" role="menu" style="position:fixed; top:${top}px; left:${left}px; z-index:80; width:${menuWidth}px; max-height:${menuHeight}px;">` +
            `  <div class="picker-menu-header">Session #${picker.sessionId} — Select Locomotive</div>` +
            locomotives.map(function (l) {
              const sel = l.id === picker.currentId;
              return `<button type="button" class="picker-menu-item" role="menuitem" data-replace-loco="${escapeHtml(l.id)}" style="background:${sel ? "#eff6ff" : "transparent"}; color:${sel ? "#1d4ed8" : "var(--text-main)"}; font-weight:${sel ? 700 : 500};"><img src="${escapeHtml(normalizeAssetUrl(l.imageUrl))}" alt="" /><span style="flex:1;">${escapeHtml(l.id)} · ${escapeHtml(l.name)}</span>${sel ? icon("check", 14) : ""}</button>`;
            }).join("") +
            `</div>`;
        } else {
          const pal = COLOR_PALETTE[picker.colorCode];
          const sameCars = freightCars.filter(function (c) { return c.colorCode === picker.colorCode; });
          pickerHtml =
            `<div id="session-picker-menu" class="picker-menu" role="menu" style="position:fixed; top:${top}px; left:${left}px; z-index:80; width:${menuWidth}px; max-height:${menuHeight}px; border-color:${(pal && pal.border) || "#cbd5e1"};">` +
            `  <div class="picker-menu-header" style="color:${(pal && pal.text) || "var(--text-muted)"};">Session #${picker.sessionId} — Select ${escapeHtml((pal && pal.name) || "")} Car</div>` +
            sameCars.map(function (c) {
              const sel = c.code === picker.currentCode;
              return `<button type="button" class="picker-menu-item" role="menuitem" data-replace-car="${c.code}" style="background:${sel ? ((pal && pal.bg) || "#eff6ff") : "transparent"}; color:${sel ? ((pal && pal.text) || "#1d4ed8") : "var(--text-main)"}; font-weight:${sel ? 700 : 500};"><img src="${escapeHtml(normalizeAssetUrl(c.imageUrl))}" alt="" /><span style="flex:1;">#${c.code} · ${escapeHtml(c.name)}</span>${sel ? icon("check", 14) : ""}</button>`;
            }).join("") +
            `</div>`;
        }
      }

      const prevFocus = document.activeElement && document.activeElement.id === "sessions-search-input";
      const selStart = prevFocus ? document.activeElement.selectionStart : null;

      root.innerHTML =
        `<div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(340px, 1fr)); gap:1rem; margin-bottom:1rem;">` +
        (selectedSession
          ? `<div class="card" style="margin:0;">` +
            `  <div class="section-header">` +
            `    <h2 class="section-title">Selected Session (#${selectedSession.id})</h2>` +
            `    <button type="button" class="btn btn-primary btn-sm" id="sess-open-selected" ${isEditing ? "disabled" : ""} title="${isEditing ? "Save or cancel edits first" : "Open this session on the Switch Puzzle"}">Open on Puzzle</button>` +
            `  </div>` +
            `  <div style="font-size:0.82rem; display:grid; gap:0.45rem;">` +
            `    <div><strong>Locomotive:</strong> ${escapeHtml(selectedSession.inbound.locoId)} (${escapeHtml((locoMap.get(selectedSession.inbound.locoId) && locoMap.get(selectedSession.inbound.locoId).name) || "")})</div>` +
            `    <div><strong>Inbound (${escapeHtml(selectedSession.inbound.date || "Undated")}):</strong> <span class="mono">${selectedSession.inbound.destinations.join(" · ")}</span></div>` +
            `    <div><strong>Outbound (${escapeHtml(selectedSession.outbound.date || "Undated")}):</strong> <span class="mono">${selectedSession.outbound.destinations.join(" · ")}</span></div>` +
            `  </div>` +
            `</div>`
          : "") +
        `  <div class="card" style="margin:0;">` +
        `    <div class="section-header">` +
        `      <h2 class="section-title"><img src="./assets/telegraph.gif" alt="" style="height:22px; border-radius:4px;" /> Traffic From the Telegraph</h2>` +
        `      <span class="badge" style="background:#fef3c7; color:#92400e; border-color:#f59e0b;">${pendingNextSession ? `Queued #${pendingNextSession.id}` : "Ready in Generator"}</span>` +
        `    </div>` +
        (pendingNextSession
          ? `<div style="font-size:0.82rem; display:grid; gap:0.45rem;">` +
            `  <div><strong>Next Locomotive:</strong> ${escapeHtml(pendingNextSession.inbound.locoId)} (${escapeHtml((locoMap.get(pendingNextSession.inbound.locoId) && locoMap.get(pendingNextSession.inbound.locoId).name) || "")})</div>` +
            `  <div><strong>Inbound Dests:</strong> <span class="mono">${pendingNextSession.inbound.destinations.join(" · ")}</span></div>` +
            `  <div><strong>Outbound Dests:</strong> <span class="mono">${pendingNextSession.outbound.destinations.join(" · ")}</span></div>` +
            `</div>`
          : `<p style="margin:0; font-size:0.82rem; color:var(--text-muted);">${activeSessions.length === 0 ? "No operating sessions available. Use Edit Sessions to import a JSON file or reset to seed data." : "Open the <strong>Consist Generator</strong> tab to roll a new random switch list and queue it here."}</p>`) +
        `  </div>` +
        `</div>` +

        `<div class="card">` +
        `  <div class="section-header">` +
        `    <h2 class="section-title">Historical Operating Session Switch Lists (${filtered.length})</h2>` +
        `    <div style="display:flex; gap:0.45rem; flex-wrap:wrap; align-items:center;">` +
        `      <div style="position:relative;">` +
        `        <span style="position:absolute; left:9px; top:9px; color:#64748b; pointer-events:none;">${icon("search", 14)}</span>` +
        `        <input type="text" class="input" id="sessions-search-input" placeholder="Search ID, date, loco, car..." value="${escapeHtml(query)}" style="padding-left:1.8rem; width:210px;" />` +
        `      </div>` +
        `      <button type="button" class="btn btn-sm" id="sessions-order-btn">Order: ${newestFirst ? "Newest First" : "Oldest First"}</button>` +
        (!isEditing
          ? `<button type="button" class="btn btn-primary btn-sm" id="sessions-edit-btn" title="Swap locomotives or freight cars, delete sessions, or import/export/reset session data">${icon("pencil", 14)} Edit Sessions</button>`
          : `<button type="button" class="btn btn-sm" id="sessions-export-btn" title="Download a JSON backup of all operating sessions and rolling stock">${icon("download", 14)} Export JSON</button>` +
            `<button type="button" class="btn btn-sm" id="sessions-import-btn" title="Load operating sessions and/or rolling stock from a JSON backup file">${icon("upload", 14)} Import JSON</button>` +
            `<input type="file" id="sessions-import-file" accept=".json,application/json" style="display:none;" />` +
            `<button type="button" class="btn btn-sm" id="sessions-reset-btn" title="${isAltPressed ? RESET_TITLE_DRIVER_D : RESET_TITLE_DEFAULT}">${icon("rotateCcw", 14)} Reset Seed</button>` +
            `<button type="button" class="btn btn-sm btn-danger-outline" id="sessions-clear-btn" ${draftSessions.length === 0 ? "disabled" : ""}>${icon("trash", 14)} Clear All Sessions</button>` +
            `<button type="button" class="btn btn-sm" id="sessions-undo-btn" ${undoStack.length === 0 ? "disabled" : ""}>${icon("undo", 14)} Undo${undoStack.length > 0 ? ` (${undoStack.length})` : ""}</button>` +
            `<button type="button" class="btn btn-success btn-sm" id="sessions-save-btn">${icon("check", 14)} Save</button>` +
            `<button type="button" class="btn btn-sm" id="sessions-cancel-btn">${icon("x", 14)} Cancel</button>`) +
        `    </div>` +
        `  </div>` +
        (isEditing
          ? `<div class="status-banner editing" style="margin-top:0; margin-bottom:0.75rem;">Editing sessions: click any locomotive or freight car bubble to swap it (updates both inbound and outbound for that session only), or delete individual sessions. Click <strong>Save</strong> when finished.</div>`
          : "") +
        (feedback
          ? `<div class="status-banner ${feedback.kind}" style="margin-top:0; margin-bottom:0.75rem;">${escapeHtml(feedback.text)}</div>`
          : "") +
        `  <div class="table-wrap">` +
        `    <table class="data-table">` +
        `      <thead><tr><th>ID</th><th>Phase</th><th>Date</th><th>Loco</th><th>Car 1–6 Dests</th><th>S0</th><th>S1</th><th>S2</th><th>S3</th><th>S4</th><th>S5 (WH1)</th><th>S6 (WH2)</th><th>S7 (Yd1)</th><th>S8 (Yd2)</th><th>S9 (Dock)</th></tr></thead>` +
        `      <tbody>${tableBodyHtml}</tbody>` +
        `    </table>` +
        `  </div>` +
        `  <div style="display:flex; justify-content:space-between; align-items:center; margin-top:0.75rem; font-size:0.82rem;">` +
        `    <span>Page ${safePage + 1} of ${totalPages}</span>` +
        `    <div style="display:flex; gap:0.4rem; flex-wrap:wrap;">` +
        `      <button type="button" class="btn btn-sm" id="pg-first" ${safePage === 0 ? "disabled" : ""}>First Page</button>` +
        `      <button type="button" class="btn btn-sm" id="pg-prev" ${safePage === 0 ? "disabled" : ""}>Prev Page</button>` +
        `      <button type="button" class="btn btn-sm" id="pg-next" ${safePage >= totalPages - 1 ? "disabled" : ""}>Next Page</button>` +
        `      <button type="button" class="btn btn-sm" id="pg-last" ${safePage >= totalPages - 1 ? "disabled" : ""}>Last Page</button>` +
        `    </div>` +
        `  </div>` +
        `</div>` +
        modalHtml +
        pickerHtml;

      const searchInput = root.querySelector("#sessions-search-input");
      if (prevFocus && searchInput) {
        searchInput.focus();
        if (selStart !== null) searchInput.setSelectionRange(selStart, selStart);
      }
      searchInput.addEventListener("input", function (e) {
        query = e.target.value;
        page = 0;
        render(root, ctx);
      });

      const openSelBtn = root.querySelector("#sess-open-selected");
      if (openSelBtn && selectedSession) {
        openSelBtn.addEventListener("click", function () { callbacks.onSelectAndOpenSession(selectedSession.id); });
      }
      root.querySelector("#sessions-order-btn").addEventListener("click", function () {
        newestFirst = !newestFirst;
        page = 0;
        render(root, ctx);
      });

      if (!isEditing) {
        root.querySelector("#sessions-edit-btn").addEventListener("click", function () {
          draftSessions = cloneSessions(sessions);
          draftImportedStock = null;
          undoStack = [];
          confirmAction = null;
          pendingImport = null;
          picker = null;
          feedback = null;
          isEditing = true;
          render(root, ctx);
        });
      } else {
        root.querySelector("#sessions-export-btn").addEventListener("click", function () {
          exportCombinedJson(locomotives, freightCars, draftSessions);
        });
        const fileInput = root.querySelector("#sessions-import-file");
        root.querySelector("#sessions-import-btn").addEventListener("click", function () { fileInput.click(); });
        fileInput.addEventListener("change", function (e) {
          const file = e.target.files && e.target.files[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = function () {
            try {
              const parsed = parseBackupJson(String(reader.result));
              if (!parsed) {
                feedback = { kind: "error", text: "Invalid JSON file. Expected operating sessions and/or rolling stock data." };
              } else {
                picker = null;
                feedback = null;
                pendingImport = { parsed: parsed, fileName: file.name, scope: parsed.hasSessions ? "page" : "other" };
                confirmAction = { kind: "import", step: "confirm" };
              }
            } catch (err) {
              feedback = { kind: "error", text: "Could not parse JSON file." };
            }
            render(root, ctx);
          };
          reader.readAsText(file);
        });
        const resetBtn = root.querySelector("#sessions-reset-btn");
        const syncAltFromPointer = function (e) {
          if (e.altKey !== isAltPressed) {
            isAltPressed = e.altKey;
            syncResetSeedTooltip();
          }
        };
        resetBtn.addEventListener("mouseenter", syncAltFromPointer);
        resetBtn.addEventListener("mousemove", syncAltFromPointer);
        resetBtn.addEventListener("click", function (e) {
          const seedVariant = e.altKey ? "driverD" : "default";
          feedback = null; picker = null; confirmAction = { kind: "reset", step: "confirm", seedVariant: seedVariant }; render(root, ctx);
        });
        root.querySelector("#sessions-clear-btn").addEventListener("click", function () {
          picker = null; confirmAction = { kind: "clear", step: "confirm" }; render(root, ctx);
        });
        root.querySelector("#sessions-undo-btn").addEventListener("click", function () {
          if (undoStack.length === 0) return;
          const prev = undoStack.pop();
          draftSessions = prev.sessions;
          draftImportedStock = prev.importedStock;
          picker = null; confirmAction = null; pendingImport = null;
          feedback = { kind: "info", text: "Undid last session edit." };
          render(root, ctx);
        });
        root.querySelector("#sessions-save-btn").addEventListener("click", function () {
          const saved = cloneSessions(draftSessions);
          const savedStock = draftImportedStock
            ? { locomotives: cloneList(draftImportedStock.locomotives), freightCars: cloneList(draftImportedStock.freightCars) }
            : undefined;
          isEditing = false; draftSessions = []; draftImportedStock = null; undoStack = []; confirmAction = null; pendingImport = null; picker = null;
          feedback = {
            kind: "info",
            text: savedStock
              ? `Saved changes (${saved.length} operating session${saved.length === 1 ? "" : "s"}, ${savedStock.locomotives.length} locomotives, ${savedStock.freightCars.length} freight cars).`
              : `Saved changes (${saved.length} operating session${saved.length === 1 ? "" : "s"}).`,
          };
          callbacks.onSaveSessions(saved, savedStock);
        });
        root.querySelector("#sessions-cancel-btn").addEventListener("click", function () {
          isEditing = false; draftSessions = []; draftImportedStock = null; undoStack = []; confirmAction = null; pendingImport = null; picker = null; feedback = null;
          render(root, ctx);
        });
      }

      // Row clicks & delete buttons
      if (!isEditing) {
        root.querySelectorAll("tr[data-open-session]").forEach(function (tr) {
          tr.addEventListener("click", function () {
            callbacks.onSelectAndOpenSession(Number(tr.dataset.openSession));
          });
        });
      } else {
        root.querySelectorAll("button[data-delete-session]").forEach(function (btn) {
          btn.addEventListener("click", function (e) {
            e.stopPropagation();
            const sid = Number(btn.dataset.deleteSession);
            const renumbered = draftSessions.filter(function (s) { return s.id !== sid; }).map(function (s, idx) {
              return Object.assign({}, s, { id: idx + 1 });
            });
            picker = null;
            pushDraft(renumbered, `Deleted session #${sid} and renumbered remaining ${renumbered.length} session${renumbered.length === 1 ? "" : "s"}. Click Save to apply.`);
            render(root, ctx);
          });
        });
        root.querySelectorAll("button[data-session-picker-trigger='true']").forEach(function (btn) {
          btn.addEventListener("click", function (e) {
            e.stopPropagation();
            const rect = btn.getBoundingClientRect();
            const sid = Number(btn.dataset.sessionId);
            if (btn.dataset.pickType === "loco") {
              const curId = btn.dataset.currentId;
              picker = picker && picker.kind === "loco" && picker.sessionId === sid && picker.currentId === curId
                ? null
                : { kind: "loco", sessionId: sid, currentId: curId, anchorRect: rect };
            } else {
              const cc = Number(btn.dataset.colorCode);
              const curCode = Number(btn.dataset.currentCode);
              picker = picker && picker.kind === "car" && picker.sessionId === sid && picker.colorCode === cc
                ? null
                : { kind: "car", sessionId: sid, colorCode: cc, currentCode: curCode, anchorRect: rect };
            }
            render(root, ctx);
          });
        });
      }

      // Picker replacement actions
      root.querySelectorAll("button[data-replace-loco]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          const nextId = btn.dataset.replaceLoco;
          const sid = picker.sessionId;
          const next = draftSessions.map(function (s) {
            if (s.id !== sid) return s;
            return {
              id: s.id,
              inbound: Object.assign({}, s.inbound, {
                locoId: nextId,
                spots: s.inbound.spots.map(function (occ) { return isLocoValue(occ) ? nextId : occ; }),
              }),
              outbound: Object.assign({}, s.outbound, {
                locoId: nextId,
                spots: s.outbound.spots.map(function (occ) { return isLocoValue(occ) ? nextId : occ; }),
              }),
            };
          });
          picker = null;
          pushDraft(next, `Updated session #${sid} locomotive to ${nextId} (${(locoMap.get(nextId) && locoMap.get(nextId).name) || ""}) for both inbound and outbound.`);
          render(root, ctx);
        });
      });

      root.querySelectorAll("button[data-replace-car]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          const nextCode = Number(btn.dataset.replaceCar);
          const sid = picker.sessionId;
          const cc = picker.colorCode;
          const remap = function (spots) {
            return spots.map(function (occ) { return isCarValue(occ) && getCarColorCode(occ) === cc ? nextCode : occ; });
          };
          const next = draftSessions.map(function (s) {
            if (s.id !== sid) return s;
            return {
              id: s.id,
              inbound: Object.assign({}, s.inbound, { spots: remap(s.inbound.spots) }),
              outbound: Object.assign({}, s.outbound, { spots: remap(s.outbound.spots) }),
            };
          });
          picker = null;
          pushDraft(next, `Updated session #${sid} car to #${nextCode} (${(carMap.get(nextCode) && carMap.get(nextCode).name) || ""}) for both inbound and outbound.`);
          render(root, ctx);
        });
      });

      // Modal actions
      const backdrop = root.querySelector("#sess-modal-backdrop");
      if (backdrop) {
        const closeModal = function () { confirmAction = null; pendingImport = null; render(root, ctx); };
        backdrop.addEventListener("click", closeModal);
        root.querySelector("#sess-modal-card").addEventListener("click", function (e) { e.stopPropagation(); });
        root.querySelector("#sess-modal-cancel").addEventListener("click", closeModal);
        const pageOnlyBtn = root.querySelector("#sess-modal-page-only");
        const bothBtn = root.querySelector("#sess-modal-both");
        if (pageOnlyBtn) {
          pageOnlyBtn.addEventListener("click", function () {
            pendingImport.scope = "page";
            confirmAction = { kind: "import", step: "export" };
            render(root, ctx);
          });
        }
        if (bothBtn) {
          bothBtn.addEventListener("click", function () {
            pendingImport.scope = "both";
            confirmAction = { kind: "import", step: "export" };
            render(root, ctx);
          });
        }
        const contBtn = root.querySelector("#sess-modal-continue");
        if (contBtn) {
          contBtn.addEventListener("click", function () {
            if (confirmAction.kind === "reset" && draftSessions.length === 0) {
              const variant = confirmAction.seedVariant || "default";
              const seedLabel = variant === "driverD" ? "Driver-D seed data" : "seed data";
              confirmAction = null; isEditing = false; draftSessions = []; draftImportedStock = null; undoStack = []; picker = null; page = 0;
              feedback = { kind: "info", text: `All sessions and rolling stock reset to ${seedLabel}.` };
              callbacks.onResetAll(variant);
            } else {
              confirmAction = { kind: confirmAction.kind, step: "export", seedVariant: confirmAction.seedVariant };
              render(root, ctx);
            }
          });
        }
        const execStep = function (shouldExport) {
          if (shouldExport) {
            exportCombinedJson(locomotives, freightCars, draftSessions);
          }
          const k = confirmAction.kind;
          if (k === "clear") {
            picker = null; confirmAction = null; page = 0;
            pushDraft([], shouldExport ? "Exported backup JSON and cleared all sessions. Click Save to apply, or Undo to restore." : "Cleared all sessions. Click Save to apply, or Undo to restore.");
            render(root, ctx);
          } else if (k === "reset") {
            const variant = confirmAction.seedVariant || "default";
            const seedLabel = variant === "driverD" ? "Driver-D seed data" : "seed data";
            confirmAction = null; isEditing = false; draftSessions = []; draftImportedStock = null; undoStack = []; picker = null; page = 0;
            feedback = { kind: "info", text: shouldExport ? `Exported backup JSON and reset all sessions and rolling stock to ${seedLabel}.` : `All sessions and rolling stock reset to ${seedLabel}.` };
            callbacks.onResetAll(variant);
          } else if (k === "import" && pendingImport) {
            const p = pendingImport.parsed;
            const sc = pendingImport.scope;
            const impSessions = sc === "page" || sc === "both";
            const impStock = sc === "both" || sc === "other";
            const nextSessions = impSessions && p.sessions ? p.sessions : draftSessions;
            const nextStock = impStock && p.locomotives && p.freightCars
              ? { locomotives: p.locomotives, freightCars: p.freightCars }
              : draftImportedStock;
            pendingImport = null; confirmAction = null; picker = null; page = 0;
            const parts = [];
            if (impSessions && p.sessions) parts.push(`${p.sessions.length} operating session${p.sessions.length === 1 ? "" : "s"}`);
            if (impStock && p.locomotives && p.freightCars) parts.push(`${p.locomotives.length} locomotive${p.locomotives.length === 1 ? "" : "s"} and ${p.freightCars.length} freight car${p.freightCars.length === 1 ? "" : "s"}`);
            pushDraft(nextSessions, `${shouldExport ? "Exported backup JSON and imported " : "Imported "}${parts.join(" plus ")}. Click Save to apply, or Undo to restore.`, nextStock);
            render(root, ctx);
          }
        };
        const withoutBtn = root.querySelector("#sess-modal-without");
        const withBtn = root.querySelector("#sess-modal-with");
        if (withoutBtn) withoutBtn.addEventListener("click", function () { execStep(false); });
        if (withBtn) withBtn.addEventListener("click", function () { execStep(true); });
      }

      // Pagination
      root.querySelector("#pg-first").addEventListener("click", function () { page = 0; render(root, ctx); });
      root.querySelector("#pg-prev").addEventListener("click", function () { page = Math.max(0, safePage - 1); render(root, ctx); });
      root.querySelector("#pg-next").addEventListener("click", function () { page = Math.min(totalPages - 1, safePage + 1); render(root, ctx); });
      root.querySelector("#pg-last").addEventListener("click", function () { page = totalPages - 1; render(root, ctx); });
    }

    return { render: render };
  };
})(window.DSaver);
