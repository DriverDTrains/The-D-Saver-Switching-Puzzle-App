window.DSaver = window.DSaver || {};

(function (ns) {
  "use strict";

  const {
    COLOR_PALETTE,
    NULL_LOCOMOTIVE,
    cloneList,
    escapeHtml,
    exportCombinedJson,
    getNullCarForColor,
    icon,
    isCarValue,
    normalizeAssetUrl,
    parseBackupJson,
  } = ns;

  ns.createRollingStockView = function (callbacks) {
    let showAddForm = false;
    let addKind = "car";
    let addName = "";
    let addColorCode = 1;
    let addImageUrl = "";
    let addImageName = "";

    let isEditing = false;
    let draftLocos = [];
    let draftCars = [];
    let draftImportedSessions = null;
    let undoStack = [];
    let editingName = null; // { kind: 'loco'|'car', id/code }
    let nameDraft = "";
    let deleteAllStep = null; // null | 'confirm' | 'export'
    let importStep = null; // null | 'confirm' | 'export'
    let imagePrompt = null; // null | { kind: 'add' } | { kind: 'replace', target }
    let pendingImport = null; // { parsed, fileName, scope }
    let feedback = null;
    let imageTarget = null;
    let lastRoot = null;
    let lastCtx = null;

    function onKeyDown(e) {
      if (!lastCtx || ns.getActiveTab() !== "stock") return;
      if (e.key === "Escape") {
        if (deleteAllStep) { deleteAllStep = null; render(lastRoot, lastCtx); }
        else if (importStep) { importStep = null; pendingImport = null; render(lastRoot, lastCtx); }
        else if (imagePrompt) { imagePrompt = null; render(lastRoot, lastCtx); }
      }
    }
    window.addEventListener("keydown", onKeyDown);

    function pushDraft(nextLocos, nextCars, message, nextSessions) {
      undoStack = undoStack.slice(-49).concat([{ locos: cloneList(draftLocos), cars: cloneList(draftCars), importedSessions: draftImportedSessions }]);
      draftLocos = nextLocos;
      draftCars = nextCars;
      if (nextSessions !== undefined) draftImportedSessions = nextSessions;
      if (message) feedback = { kind: "info", text: message };
    }

    function commitNameEdit(target, rawVal) {
      if (!target) return false;
      const trimmed = String(rawVal || "").trim();
      editingName = null;
      nameDraft = "";
      if (!trimmed) return false;
      if (target.kind === "loco") {
        const cur = draftLocos.find(function (l) { return l.id === target.id; });
        if (cur && cur.name !== trimmed) {
          pushDraft(
            draftLocos.map(function (l) { return l.id === target.id ? Object.assign({}, l, { name: trimmed }) : l; }),
            draftCars,
            `Renamed ${target.id} to "${trimmed}". Click Save to apply.`
          );
          return true;
        }
      } else {
        const cur = draftCars.find(function (c) { return c.code === target.code; });
        if (cur && cur.name !== trimmed) {
          pushDraft(
            draftLocos,
            draftCars.map(function (c) { return c.code === target.code ? Object.assign({}, c, { name: trimmed }) : c; }),
            `Renamed #${target.code} to "${trimmed}". Click Save to apply.`
          );
          return true;
        }
      }
      return false;
    }

    function render(root, ctx) {
      lastRoot = root;
      lastCtx = ctx;
      const locomotives = ctx.locomotives;
      const freightCars = ctx.freightCars;
      const sessions = isEditing && draftImportedSessions ? draftImportedSessions : ctx.sessions;

      const displayedLocos = isEditing ? draftLocos : locomotives;
      const displayedCars = isEditing ? draftCars : freightCars;
      const rosterLocos = displayedLocos.filter(function (l) { return !l.retired; });
      const rosterCars = displayedCars.filter(function (c) { return !c.retired; });
      const retiredLocos = displayedLocos.filter(function (l) { return l.retired; });
      const retiredCars = displayedCars.filter(function (c) { return c.retired; });
      const totalRetired = retiredLocos.length + retiredCars.length;
      const storedLocoCount = rosterLocos.filter(function (l) { return l.inStorage; }).length;
      const storedCarCount = rosterCars.filter(function (c) { return c.inStorage; }).length;
      const totalStored = storedLocoCount + storedCarCount;

      const locoCounts = new Map();
      const carCounts = new Map();
      sessions.forEach(function (s) {
        locoCounts.set(s.inbound.locoId, (locoCounts.get(s.inbound.locoId) || 0) + 1);
        s.inbound.spots.forEach(function (occ) {
          if (isCarValue(occ)) carCounts.set(occ, (carCounts.get(occ) || 0) + 1);
        });
      });

      function renderNameHtml(kind, key, unitName, fontSize) {
        const isRenaming =
          editingName &&
          editingName.kind === kind &&
          (kind === "loco" ? editingName.id === key : editingName.code === key);
        if (isRenaming) {
          return `<input type="text" id="stock-rename-input" class="input" value="${escapeHtml(nameDraft)}" style="width:100%; text-align:center; font-weight:700; font-size:${fontSize}; padding:0.2rem 0.45rem;" />`;
        }
        if (isEditing) {
          return `<button type="button" class="stock-name-btn" data-rename-kind="${kind}" data-rename-key="${escapeHtml(key)}" style="font-size:${fontSize};" title="Click to rename">${escapeHtml(unitName)}</button>`;
        }
        return `<div style="font-weight:700; font-size:${fontSize}; text-align:center;">${escapeHtml(unitName)}</div>`;
      }

      const locoCardsHtml = rosterLocos.map(function (loco) {
        return (
          `<div class="stock-card ${loco.inStorage ? "stored" : ""}">` +
          `  <div style="display:flex; justify-content:space-between; align-items:center;">` +
          `    <span class="badge mono" style="background:${loco.inStorage ? "#64748b" : "#1e293b"}; color:#fff;">${escapeHtml(loco.id)}</span>` +
          `    <span style="font-size:0.74rem; color:var(--text-muted);">${locoCounts.get(loco.id) || 0} sessions</span>` +
          `  </div>` +
          `  <div class="stock-image-wrap ${isEditing ? "editable" : ""}" data-img-kind="loco" data-img-key="${escapeHtml(loco.id)}" title="${isEditing ? "Click to replace image" : ""}">` +
          `    <img src="${escapeHtml(normalizeAssetUrl(loco.imageUrl))}" alt="${escapeHtml(loco.name)}" />` +
          (loco.inStorage ? `<div class="stock-storage-overlay"><span>In Storage</span></div>` : "") +
          `  </div>` +
          renderNameHtml("loco", loco.id, loco.name, "0.88rem") +
          (isEditing
            ? `<div style="display:flex; gap:0.4rem; margin-top:0.15rem;">` +
              `  <button type="button" class="btn btn-sm" data-store-loco="${escapeHtml(loco.id)}" style="flex:1; ${loco.inStorage ? "background:#f0fdf4; border-color:#86efac; color:#15803d;" : "background:#f1f5f9; border-color:#94a3b8; color:#334155;"}">${loco.inStorage ? `${icon("archiveRestore", 13)} Restore` : `${icon("archive", 13)} Store`}</button>` +
              `  <button type="button" class="btn btn-sm btn-danger-outline" data-retire-loco="${escapeHtml(loco.id)}" style="flex:1;">${icon("ban", 13)} Retire</button>` +
              `</div>`
            : "") +
          `</div>`
        );
      }).join("");

      const colorSectionsHtml = Object.keys(COLOR_PALETTE).map(function (codeStr) {
        const cc = Number(codeStr);
        const pal = COLOR_PALETTE[cc];
        const cars = rosterCars.filter(function (c) { return c.colorCode === cc; });
        const storedInColor = cars.filter(function (c) { return c.inStorage; }).length;
        return (
          `<div class="card" style="border-left:5px solid ${pal.border};">` +
          `  <div class="section-header"><h2 class="section-title" style="color:${pal.text};">${escapeHtml(pal.name)} Freight Cars (${cars.length}${storedInColor > 0 ? ` · ${storedInColor} in storage` : ""})</h2></div>` +
          `  <div class="stock-grid">` +
          cars.map(function (car) {
            return (
              `<div class="stock-card ${car.inStorage ? "stored" : ""}" style="${car.inStorage ? "" : `background:${pal.bg};`}">` +
              `  <div style="display:flex; justify-content:space-between; align-items:center;">` +
              `    <span class="badge mono" style="background:${car.inStorage ? "#f1f5f9" : "#fff"}; color:${car.inStorage ? "#475569" : pal.text}; border-color:${car.inStorage ? "#94a3b8" : pal.border};">#${car.code}</span>` +
              `    <span style="font-size:0.74rem; color:var(--text-muted);">${carCounts.get(car.code) || 0} sessions</span>` +
              `  </div>` +
              `  <div class="stock-image-wrap ${isEditing ? "editable" : ""}" data-img-kind="car" data-img-key="${car.code}" title="${isEditing ? "Click to replace image" : ""}">` +
              `    <img src="${escapeHtml(normalizeAssetUrl(car.imageUrl))}" alt="${escapeHtml(car.name)}" />` +
              (car.inStorage ? `<div class="stock-storage-overlay"><span>In Storage</span></div>` : "") +
              `  </div>` +
              renderNameHtml("car", car.code, car.name, "0.86rem") +
              (isEditing
                ? `<div style="display:flex; gap:0.4rem; margin-top:0.15rem;">` +
                  `  <button type="button" class="btn btn-sm" data-store-car="${car.code}" style="flex:1; ${car.inStorage ? "background:#f0fdf4; border-color:#86efac; color:#15803d;" : "background:#f1f5f9; border-color:#94a3b8; color:#334155;"}">${car.inStorage ? `${icon("archiveRestore", 13)} Restore` : `${icon("archive", 13)} Store`}</button>` +
                  `  <button type="button" class="btn btn-sm btn-danger-outline" data-retire-car="${car.code}" style="flex:1;">${icon("ban", 13)} Retire</button>` +
                  `</div>`
                : "") +
              `</div>`
            );
          }).join("") +
          `  </div>` +
          `</div>`
        );
      }).join("");

      let retiredSectionHtml = "";
      if (isEditing) {
        retiredSectionHtml =
          `<div class="card" style="border-left:5px solid #64748b;">` +
          `  <div class="section-header"><h2 class="section-title" style="color:#334155;">${icon("ban", 18)} Retired Rolling Stock (${totalRetired})</h2></div>` +
          (totalRetired === 0
            ? `<p style="margin:0; font-size:0.82rem; color:var(--text-muted);">No retired rolling stock. Click <strong>Retire</strong> on any locomotive or freight car above to move it here.</p>`
            : `<div class="stock-grid">` +
              retiredLocos.map(function (loco) {
                return (
                  `<div class="stock-card stored">` +
                  `  <div style="display:flex; justify-content:space-between; align-items:center;"><span class="badge mono" style="background:#64748b; color:#fff;">${escapeHtml(loco.id)}</span><span style="font-size:0.74rem; color:var(--text-muted);">${locoCounts.get(loco.id) || 0} sessions</span></div>` +
                  `  <div class="stock-image-wrap editable" data-img-kind="loco" data-img-key="${escapeHtml(loco.id)}" title="Click to replace image"><img src="${escapeHtml(normalizeAssetUrl(loco.imageUrl))}" alt="${escapeHtml(loco.name)}" /><div class="stock-storage-overlay"><span>Retired</span></div></div>` +
                  renderNameHtml("loco", loco.id, loco.name, "0.88rem") +
                  `  <button type="button" class="btn btn-sm" data-rehire-loco="${escapeHtml(loco.id)}" style="margin-top:0.15rem; background:#f0fdf4; border-color:#86efac; color:#15803d;">${icon("rotateCcw", 13)} Rehire</button>` +
                  `</div>`
                );
              }).join("") +
              retiredCars.map(function (car) {
                return (
                  `<div class="stock-card stored">` +
                  `  <div style="display:flex; justify-content:space-between; align-items:center;"><span class="badge mono" style="background:#f1f5f9; color:#475569; border-color:#94a3b8;">#${car.code}</span><span style="font-size:0.74rem; color:var(--text-muted);">${carCounts.get(car.code) || 0} sessions</span></div>` +
                  `  <div class="stock-image-wrap editable" data-img-kind="car" data-img-key="${car.code}" title="Click to replace image"><img src="${escapeHtml(normalizeAssetUrl(car.imageUrl))}" alt="${escapeHtml(car.name)}" /><div class="stock-storage-overlay"><span>Retired</span></div></div>` +
                  renderNameHtml("car", car.code, car.name, "0.86rem") +
                  `  <button type="button" class="btn btn-sm" data-rehire-car="${car.code}" style="margin-top:0.15rem; background:#f0fdf4; border-color:#86efac; color:#15803d;">${icon("rotateCcw", 13)} Rehire</button>` +
                  `</div>`
                );
              }).join("") +
              `</div>`) +
          `</div>`;
      }

      let deleteModalHtml = "";
      if (deleteAllStep === "confirm") {
        const total = draftLocos.length + draftCars.length;
        deleteModalHtml =
          `<div class="modal-backdrop" id="stock-modal-backdrop">` +
          `  <div class="card modal-card" id="stock-modal-card" style="max-width:460px;">` +
          `    <h3 class="section-title" style="margin-bottom:0.5rem; color:#b91c1c;">${icon("trash", 18)} Delete All Rolling Stock?</h3>` +
          `    <p style="margin:0 0 0.7rem; font-size:0.86rem; line-height:1.5;">This will <strong>permanently remove all ${total} rolling stock unit${total === 1 ? "" : "s"}</strong> (${draftLocos.length} locomotive${draftLocos.length === 1 ? "" : "s"} and ${draftCars.length} freight car${draftCars.length === 1 ? "" : "s"}) from the app, and will <strong>also delete all ${sessions.length} historical operating session${sessions.length === 1 ? "" : "s"}</strong>.</p>` +
          `    <p style="margin:0 0 1rem; font-size:0.84rem; color:var(--text-muted); line-height:1.5;">If you want to keep your historical operating sessions, click <strong>Cancel</strong> and use <strong>Store</strong> or <strong>Retire</strong> on individual rolling stock instead.</p>` +
          `    <div style="display:flex; gap:0.5rem; justify-content:flex-end; flex-wrap:wrap;">` +
          `      <button type="button" class="btn btn-sm" id="stock-modal-cancel">Cancel</button>` +
          `      <button type="button" class="btn btn-sm btn-danger" id="stock-modal-continue">Continue</button>` +
          `    </div>` +
          `  </div>` +
          `</div>`;
      } else if (deleteAllStep === "export") {
        deleteModalHtml =
          `<div class="modal-backdrop" id="stock-modal-backdrop">` +
          `  <div class="card modal-card" id="stock-modal-card" style="max-width:460px;">` +
          `    <h3 class="section-title" style="margin-bottom:0.5rem;">${icon("download", 18)} Save Rolling Stock &amp; Sessions JSON First?</h3>` +
          `    <p style="margin:0 0 1rem; font-size:0.86rem; color:var(--text-muted); line-height:1.5;">Would you like to save a JSON backup containing your rolling stock and operating sessions before permanently deleting them?</p>` +
          `    <div style="display:flex; gap:0.5rem; justify-content:flex-end; flex-wrap:wrap;">` +
          `      <button type="button" class="btn btn-sm" id="stock-modal-cancel">Cancel</button>` +
          `      <button type="button" class="btn btn-sm btn-danger" id="stock-modal-without">Delete Without Saving</button>` +
          `      <button type="button" class="btn btn-primary btn-sm" id="stock-modal-with">${icon("download", 14)} Save JSON &amp; Delete All</button>` +
          `    </div>` +
          `  </div>` +
          `</div>`;
      }

      let importModalHtml = "";
      if (importStep && pendingImport) {
        const p = pendingImport.parsed;
        if (importStep === "confirm") {
          let descHtml = "";
          if (p.hasStock && p.hasSessions) {
            descHtml =
              `<strong>Warning:</strong> Importing from <strong>${escapeHtml(pendingImport.fileName)}</strong> will replace existing information. This file contains both ` +
              `<strong>${p.locomotives.length + p.freightCars.length} rolling stock units</strong> (${p.locomotives.length} locos, ${p.freightCars.length} cars) and ` +
              `<strong>${p.sessions.length} operating session${p.sessions.length === 1 ? "" : "s"}</strong>.<br /><br />` +
              `Would you like to import <strong>only Rolling Stock</strong> or <strong>both Rolling Stock and Operating Sessions</strong>?`;
          } else if (p.hasStock) {
            descHtml = `<strong>Warning:</strong> Importing <strong>${escapeHtml(pendingImport.fileName)}</strong> (<strong>${p.locomotives.length}</strong> locomotives, <strong>${p.freightCars.length}</strong> freight cars) will replace all <strong>${draftLocos.length + draftCars.length}</strong> existing rolling stock units. Are you sure you want to continue?`;
          } else {
            descHtml = `<strong>Warning:</strong> <strong>${escapeHtml(pendingImport.fileName)}</strong> contains operating sessions only (<strong>${p.sessions.length}</strong> session${p.sessions.length === 1 ? "" : "s"}) and no rolling stock. Importing will replace all existing operating sessions. Continue?`;
          }
          const isBoth = p.hasStock && p.hasSessions;
          importModalHtml =
            `<div class="modal-backdrop" id="stock-import-backdrop">` +
            `  <div class="card modal-card" id="stock-import-card" style="max-width:460px;">` +
            `    <h3 class="section-title" style="margin-bottom:0.5rem; color:#b91c1c;">${icon("upload", 18)} Import JSON Data?</h3>` +
            `    <p style="margin:0 0 1rem; font-size:0.86rem; color:var(--text-muted); line-height:1.5;">${descHtml}</p>` +
            `    <div style="display:flex; gap:0.5rem; justify-content:flex-end; flex-wrap:wrap;">` +
            `      <button type="button" class="btn btn-sm" id="stock-import-cancel">Cancel</button>` +
            (isBoth
              ? `<button type="button" class="btn btn-sm btn-danger" id="stock-import-page-only">Rolling Stock Only</button>` +
                `<button type="button" class="btn btn-sm btn-primary" id="stock-import-both">Both (Rolling Stock &amp; Sessions)</button>`
              : `<button type="button" class="btn btn-sm btn-danger" id="stock-import-continue">Continue</button>`) +
            `    </div>` +
            `  </div>` +
            `</div>`;
        } else {
          importModalHtml =
            `<div class="modal-backdrop" id="stock-import-backdrop">` +
            `  <div class="card modal-card" id="stock-import-card" style="max-width:460px;">` +
            `    <h3 class="section-title" style="margin-bottom:0.5rem;">${icon("download", 18)} Export Existing Data First?</h3>` +
            `    <p style="margin:0 0 1rem; font-size:0.86rem; color:var(--text-muted); line-height:1.5;">Would you like to export your existing rolling stock and operating sessions as a JSON file before replacing data with the imported file?</p>` +
            `    <div style="display:flex; gap:0.5rem; justify-content:flex-end; flex-wrap:wrap;">` +
            `      <button type="button" class="btn btn-sm" id="stock-import-cancel">Cancel</button>` +
            `      <button type="button" class="btn btn-sm btn-danger" id="stock-import-without">Import Without Exporting</button>` +
            `      <button type="button" class="btn btn-primary btn-sm" id="stock-import-with">${icon("download", 14)} Export JSON &amp; Import</button>` +
            `    </div>` +
            `  </div>` +
            `</div>`;
        }
      }

      let imagePromptModalHtml = "";
      if (imagePrompt) {
        imagePromptModalHtml =
          `<div class="modal-backdrop" id="stock-img-prompt-backdrop">` +
          `  <div class="card modal-card" id="stock-img-prompt-card" style="max-width:440px;">` +
          `    <h3 class="section-title" style="margin-bottom:0.5rem;">${icon("image", 18)} Image Format Guidelines</h3>` +
          `    <p style="margin:0 0 1rem; font-size:0.86rem; color:var(--text-muted); line-height:1.5;">For best results use an 11x3 format PNG image (for example 330x90 or 198x54) with a transparent background.</p>` +
          `    <div style="display:flex; gap:0.5rem; justify-content:flex-end; flex-wrap:wrap;">` +
          `      <button type="button" class="btn btn-sm" id="stock-img-prompt-cancel">Cancel</button>` +
          `      <button type="button" class="btn btn-primary btn-sm" id="stock-img-prompt-continue">Continue</button>` +
          `    </div>` +
          `  </div>` +
          `</div>`;
      }

      root.innerHTML =
        `<input type="file" id="stock-replace-img-file" accept="image/*" style="display:none;" />` +
        `<input type="file" id="stock-import-json-file" accept=".json,application/json" style="display:none;" />` +
        `<div class="card">` +
        `  <div class="section-header">` +
        `    <div>` +
        `      <h2 class="section-title">${icon("trainFront", 18)} Rolling Stock Roster (${rosterLocos.length} Locomotives · ${rosterCars.length} Freight Cars)</h2>` +
        `      <p style="margin:0.25rem 0 0; font-size:0.82rem; color:var(--text-muted);">In-service units are randomly eligible in the Consist Generator. Freight cars are always swapped within their color family.` +
        (totalStored > 0 ? ` <strong>${totalStored}</strong> unit${totalStored === 1 ? "" : "s"} in storage.` : "") +
        (totalRetired > 0 ? ` <strong>${totalRetired}</strong> retired.` : "") +
        `      </p>` +
        `    </div>` +
        `    <div style="display:flex; gap:0.45rem; flex-wrap:wrap; align-items:center;">` +
        (!isEditing
          ? `<button type="button" class="btn btn-primary btn-sm" id="stock-toggle-add" title="${showAddForm ? "Close the Add Rolling Stock form" : "Add a new locomotive or freight car to the roster"}">${icon("plus", 15)} ${showAddForm ? "Close" : "Add Rolling Stock"}</button>` +
            `<button type="button" class="btn btn-sm" id="stock-edit-btn" title="Rename units, replace images, move units to storage, retire/rehire, or import/export rolling stock">${icon("pencil", 14)} Edit Rolling Stock</button>`
          : `<button type="button" class="btn btn-sm" id="stock-export-btn" title="Download a JSON backup of all rolling stock and operating sessions">${icon("download", 14)} Export JSON</button>` +
            `<button type="button" class="btn btn-sm" id="stock-import-btn" title="Load rolling stock and/or operating sessions from a JSON backup file">${icon("upload", 14)} Import JSON</button>` +
            `<button type="button" class="btn btn-sm btn-danger-outline" id="stock-delete-all-btn" ${draftLocos.length === 0 && draftCars.length === 0 && sessions.length === 0 ? "disabled" : ""}>${icon("trash", 14)} Delete all Rolling Stock</button>` +
            `<button type="button" class="btn btn-sm" id="stock-undo-btn" ${undoStack.length === 0 ? "disabled" : ""}>${icon("undo", 14)} Undo${undoStack.length > 0 ? ` (${undoStack.length})` : ""}</button>` +
            `<button type="button" class="btn btn-success btn-sm" id="stock-save-btn">${icon("check", 14)} Save</button>` +
            `<button type="button" class="btn btn-sm" id="stock-cancel-btn">${icon("x", 14)} Cancel</button>`) +
        `    </div>` +
        `  </div>` +
        (isEditing
          ? `<div class="status-banner editing" style="margin-top:0.65rem; margin-bottom:${feedback ? "0.5rem" : "0"};"><strong>Editing Rolling Stock:</strong> Click a name to rename it, click an image to replace it, use <strong>Store / Restore</strong> for storage, or <strong>Retire / Rehire</strong> to move units to and from <strong>Retired Rolling Stock</strong> below. Existing sessions are unchanged. Click Save when finished.</div>`
          : "") +
        (feedback
          ? `<div class="status-banner ${feedback.kind}" style="margin-top:${isEditing ? "0" : "0.65rem"}; margin-bottom:0;">${escapeHtml(feedback.text)}</div>`
          : "") +
        (showAddForm && !isEditing
          ? `<form id="stock-add-form" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(180px, 1fr)); gap:0.65rem; padding-top:0.75rem; margin-top:0.65rem; border-top:1px solid var(--border-subtle); align-items:end;">` +
            `  <label style="display:grid; gap:0.25rem; font-size:0.8rem; font-weight:600;">Type<select class="select" id="add-kind"><option value="car" ${addKind === "car" ? "selected" : ""}>Freight Car</option><option value="loco" ${addKind === "loco" ? "selected" : ""}>Locomotive</option></select></label>` +
            (addKind === "car"
              ? `<label style="display:grid; gap:0.25rem; font-size:0.8rem; font-weight:600;">Color Family<select class="select" id="add-color">${Object.keys(COLOR_PALETTE).map(function (c) { return `<option value="${c}" ${Number(c) === addColorCode ? "selected" : ""}>${COLOR_PALETTE[c].name}</option>`; }).join("")}</select></label>`
              : "") +
            `  <label style="display:grid; gap:0.25rem; font-size:0.8rem; font-weight:600;">Road / Car Name<input type="text" class="input" id="add-name" placeholder="${addKind === "loco" ? "e.g. UP 4014" : "e.g. BNSF Boxcar"}" value="${escapeHtml(addName)}" required /></label>` +
            `  <div style="display:grid; gap:0.25rem; font-size:0.8rem; font-weight:600;">` +
            `    <span>Side-View PNG (optional)</span>` +
            `    <div style="display:flex; align-items:center; gap:0.45rem; min-height:34px;">` +
            `      <button type="button" class="btn btn-sm" id="add-image-choose-btn">Choose File</button>` +
            `      <span style="font-size:0.75rem; font-weight:400; color:var(--text-muted); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:160px;" title="${escapeHtml(addImageName || "")}">${escapeHtml(addImageName || "No file chosen")}</span>` +
            `    </div>` +
            `    <input type="file" id="add-image-file" accept="image/*" style="display:none;" />` +
            `  </div>` +
            `  <button type="submit" class="btn btn-success">Save Unit</button>` +
            `</form>`
          : "") +
        `</div>` +
        `<div class="card"><div class="section-header"><h2 class="section-title">Locomotives (${rosterLocos.length}${storedLocoCount > 0 ? ` · ${storedLocoCount} in storage` : ""})</h2></div><div class="stock-grid">${locoCardsHtml}</div></div>` +
        colorSectionsHtml +
        retiredSectionHtml +
        deleteModalHtml +
        importModalHtml +
        imagePromptModalHtml;

      // Focus inline rename input if open
      const renameInput = root.querySelector("#stock-rename-input");
      if (renameInput) {
        renameInput.focus();
        renameInput.select();
        renameInput.addEventListener("input", function (e) { nameDraft = e.target.value; });
        renameInput.addEventListener("blur", function () {
          commitNameEdit(editingName, nameDraft);
          render(root, ctx);
        });
        renameInput.addEventListener("keydown", function (e) {
          if (e.key === "Enter") { e.preventDefault(); renameInput.blur(); }
          else if (e.key === "Escape") { e.preventDefault(); editingName = null; nameDraft = ""; render(root, ctx); }
        });
      }

      // Header buttons
      if (!isEditing) {
        root.querySelector("#stock-toggle-add").addEventListener("click", function () { showAddForm = !showAddForm; render(root, ctx); });
        root.querySelector("#stock-edit-btn").addEventListener("click", function () {
          showAddForm = false; draftLocos = cloneList(locomotives); draftCars = cloneList(freightCars); draftImportedSessions = null;
          undoStack = []; editingName = null; nameDraft = ""; deleteAllStep = null; importStep = null; pendingImport = null; feedback = null; isEditing = true;
          render(root, ctx);
        });
      } else {
        root.querySelector("#stock-export-btn").addEventListener("click", function () {
          exportCombinedJson(draftLocos, draftCars, sessions);
        });
        const importInput = root.querySelector("#stock-import-json-file");
        root.querySelector("#stock-import-btn").addEventListener("click", function () { importInput.click(); });
        importInput.addEventListener("change", function (e) {
          const file = e.target.files && e.target.files[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = function () {
            try {
              const parsed = parseBackupJson(String(reader.result));
              if (!parsed) {
                feedback = { kind: "error", text: "Invalid JSON file. Expected rolling stock and/or operating sessions data." };
              } else {
                feedback = null;
                pendingImport = { parsed: parsed, fileName: file.name, scope: parsed.hasStock ? "page" : "other" };
                importStep = "confirm";
              }
            } catch (err) {
              feedback = { kind: "error", text: "Could not parse JSON file." };
            }
            render(root, ctx);
          };
          reader.readAsText(file);
        });
        root.querySelector("#stock-delete-all-btn").addEventListener("click", function () { feedback = null; deleteAllStep = "confirm"; render(root, ctx); });
        root.querySelector("#stock-undo-btn").addEventListener("click", function () {
          if (undoStack.length === 0) return;
          const prev = undoStack.pop();
          draftLocos = prev.locos; draftCars = prev.cars; draftImportedSessions = prev.importedSessions; editingName = null; nameDraft = "";
          feedback = { kind: "info", text: "Undid last rolling stock change." };
          render(root, ctx);
        });
        root.querySelector("#stock-save-btn").addEventListener("click", function () {
          if (editingName) commitNameEdit(editingName, nameDraft);
          const finalLocos = cloneList(draftLocos);
          const finalCars = cloneList(draftCars);
          const finalSessions = draftImportedSessions || undefined;
          isEditing = false; draftLocos = []; draftCars = []; draftImportedSessions = null; undoStack = []; editingName = null; nameDraft = ""; deleteAllStep = null; importStep = null; pendingImport = null;
          feedback = {
            kind: "info",
            text: finalSessions
              ? `Saved changes (${finalLocos.length} locomotives, ${finalCars.length} freight cars, ${finalSessions.length} operating session${finalSessions.length === 1 ? "" : "s"}).`
              : "Saved rolling stock changes.",
          };
          callbacks.onSaveRollingStock(finalLocos, finalCars, finalSessions);
        });
        root.querySelector("#stock-cancel-btn").addEventListener("click", function () {
          isEditing = false; draftLocos = []; draftCars = []; draftImportedSessions = null; undoStack = []; editingName = null; nameDraft = ""; deleteAllStep = null; importStep = null; pendingImport = null; feedback = null;
          render(root, ctx);
        });
      }

      // Add form
      const addForm = root.querySelector("#stock-add-form");
      if (addForm) {
        root.querySelector("#add-kind").addEventListener("change", function (e) { addKind = e.target.value; render(root, ctx); });
        const addColorEl = root.querySelector("#add-color");
        if (addColorEl) addColorEl.addEventListener("change", function (e) { addColorCode = Number(e.target.value); });
        root.querySelector("#add-name").addEventListener("input", function (e) { addName = e.target.value; });
        root.querySelector("#add-image-choose-btn").addEventListener("click", function () {
          imagePrompt = { kind: "add" };
          render(root, ctx);
        });
        root.querySelector("#add-image-file").addEventListener("change", function (e) {
          const file = e.target.files && e.target.files[0];
          e.target.value = "";
          if (!file) return;
          addImageName = file.name;
          const reader = new FileReader();
          reader.onload = function () {
            if (typeof reader.result === "string") {
              addImageUrl = reader.result;
              render(root, ctx);
            }
          };
          reader.readAsDataURL(file);
        });
        addForm.addEventListener("submit", function (e) {
          e.preventDefault();
          const trimmed = addName.trim();
          if (!trimmed) return;
          if (addKind === "loco") {
            const fallback = (locomotives[0] && locomotives[0].imageUrl) || NULL_LOCOMOTIVE.imageUrl;
            const nextNum = Math.max(0, ...locomotives.map(function (l) { return l.number; })) + 1;
            const finalImg = addImageUrl || fallback;
            addName = ""; addImageUrl = ""; addImageName = ""; showAddForm = false;
            callbacks.onAddLocomotive({ id: `L${nextNum}`, number: nextNum, name: trimmed, imageUrl: finalImg });
          } else {
            const same = freightCars.filter(function (c) { return c.colorCode === addColorCode; });
            const nullCar = getNullCarForColor(addColorCode);
            const fallback = (same[0] && same[0].imageUrl) || (nullCar && nullCar.imageUrl) || (freightCars[0] && freightCars[0].imageUrl) || "";
            const nextIdx = Math.max(0, ...same.map(function (c) { return c.indexInColor; })) + 1;
            const pal = COLOR_PALETTE[addColorCode];
            const finalImg = addImageUrl || fallback;
            addName = ""; addImageUrl = ""; addImageName = ""; showAddForm = false;
            callbacks.onAddFreightCar({ code: addColorCode * 100 + nextIdx, colorCode: addColorCode, colorId: pal.id, colorName: pal.name, indexInColor: nextIdx, name: trimmed, imageUrl: finalImg });
          }
        });
      }

      // Image replace handler
      const replaceInput = root.querySelector("#stock-replace-img-file");
      replaceInput.addEventListener("change", function (e) {
        const file = e.target.files && e.target.files[0];
        const target = imageTarget;
        imageTarget = null;
        if (!file || !target) return;
        const reader = new FileReader();
        reader.onload = function () {
          if (typeof reader.result !== "string") return;
          if (target.kind === "loco") {
            pushDraft(draftLocos.map(function (l) { return l.id === target.id ? Object.assign({}, l, { imageUrl: reader.result }) : l; }), draftCars, `Updated image for ${target.id}. Click Save to apply.`);
          } else {
            pushDraft(draftLocos, draftCars.map(function (c) { return c.code === target.code ? Object.assign({}, c, { imageUrl: reader.result }) : c; }), `Updated image for #${target.code}. Click Save to apply.`);
          }
          render(root, ctx);
        };
        reader.readAsDataURL(file);
      });

      if (isEditing) {
        root.querySelectorAll(".stock-image-wrap.editable").forEach(function (el) {
          el.addEventListener("click", function () {
            const target = el.dataset.imgKind === "loco" ? { kind: "loco", id: el.dataset.imgKey } : { kind: "car", code: Number(el.dataset.imgKey) };
            imagePrompt = { kind: "replace", target: target };
            render(root, ctx);
          });
        });
        root.querySelectorAll("button[data-rename-kind]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            const k = btn.dataset.renameKind;
            const key = btn.dataset.renameKey;
            if (k === "loco") {
              const l = draftLocos.find(function (x) { return x.id === key; });
              editingName = { kind: "loco", id: key }; nameDraft = l ? l.name : "";
            } else {
              const c = draftCars.find(function (x) { return x.code === Number(key); });
              editingName = { kind: "car", code: Number(key) }; nameDraft = c ? c.name : "";
            }
            render(root, ctx);
          });
        });
        root.querySelectorAll("button[data-store-loco]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            const loco = draftLocos.find(function (l) { return l.id === btn.dataset.storeLoco; });
            const willStore = !loco.inStorage;
            if (willStore && draftLocos.filter(function (l) { return !l.inStorage && !l.retired && l.id !== loco.id; }).length === 0) {
              feedback = { kind: "error", text: "At least one locomotive must remain in service." };
            } else {
              pushDraft(draftLocos.map(function (l) { return l.id === loco.id ? Object.assign({}, l, { inStorage: willStore }) : l; }), draftCars, willStore ? `Moved ${loco.id} (${loco.name}) to storage. Click Save to apply.` : `Returned ${loco.id} (${loco.name}) to service. Click Save to apply.`);
            }
            render(root, ctx);
          });
        });
        root.querySelectorAll("button[data-store-car]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            const car = draftCars.find(function (c) { return c.code === Number(btn.dataset.storeCar); });
            const willStore = !car.inStorage;
            if (willStore && draftCars.filter(function (c) { return c.colorCode === car.colorCode && !c.inStorage && !c.retired && c.code !== car.code; }).length === 0) {
              feedback = { kind: "error", text: `At least one ${COLOR_PALETTE[car.colorCode].name} freight car must remain in service.` };
            } else {
              pushDraft(draftLocos, draftCars.map(function (c) { return c.code === car.code ? Object.assign({}, c, { inStorage: willStore }) : c; }), willStore ? `Moved #${car.code} (${car.name}) to storage. Click Save to apply.` : `Returned #${car.code} (${car.name}) to service. Click Save to apply.`);
            }
            render(root, ctx);
          });
        });
        root.querySelectorAll("button[data-retire-loco]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            const loco = draftLocos.find(function (l) { return l.id === btn.dataset.retireLoco; });
            if (draftLocos.filter(function (l) { return !l.inStorage && !l.retired && l.id !== loco.id; }).length === 0) {
              feedback = { kind: "error", text: "At least one locomotive must remain in service." };
            } else {
              pushDraft(draftLocos.map(function (l) { return l.id === loco.id ? Object.assign({}, l, { retired: true, inStorage: false }) : l; }), draftCars, `Retired ${loco.id} (${loco.name}). Click Save to apply.`);
            }
            render(root, ctx);
          });
        });
        root.querySelectorAll("button[data-rehire-loco]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            const loco = draftLocos.find(function (l) { return l.id === btn.dataset.rehireLoco; });
            pushDraft(draftLocos.map(function (l) { return l.id === loco.id ? Object.assign({}, l, { retired: false, inStorage: false }) : l; }), draftCars, `Rehired ${loco.id} (${loco.name}) back into service. Click Save to apply.`);
            render(root, ctx);
          });
        });
        root.querySelectorAll("button[data-retire-car]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            const car = draftCars.find(function (c) { return c.code === Number(btn.dataset.retireCar); });
            if (draftCars.filter(function (c) { return c.colorCode === car.colorCode && !c.inStorage && !c.retired && c.code !== car.code; }).length === 0) {
              feedback = { kind: "error", text: `At least one ${COLOR_PALETTE[car.colorCode].name} freight car must remain in service.` };
            } else {
              pushDraft(draftLocos, draftCars.map(function (c) { return c.code === car.code ? Object.assign({}, c, { retired: true, inStorage: false }) : c; }), `Retired #${car.code} (${car.name}). Click Save to apply.`);
            }
            render(root, ctx);
          });
        });
        root.querySelectorAll("button[data-rehire-car]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            const car = draftCars.find(function (c) { return c.code === Number(btn.dataset.rehireCar); });
            pushDraft(draftLocos, draftCars.map(function (c) { return c.code === car.code ? Object.assign({}, c, { retired: false, inStorage: false }) : c; }), `Rehired #${car.code} (${car.name}) back into service. Click Save to apply.`);
            render(root, ctx);
          });
        });
      }

      // Delete All Modal
      const backdrop = root.querySelector("#stock-modal-backdrop");
      if (backdrop) {
        const closeModal = function () { deleteAllStep = null; render(root, ctx); };
        backdrop.addEventListener("click", closeModal);
        root.querySelector("#stock-modal-card").addEventListener("click", function (e) { e.stopPropagation(); });
        root.querySelector("#stock-modal-cancel").addEventListener("click", closeModal);
        const contBtn = root.querySelector("#stock-modal-continue");
        if (contBtn) contBtn.addEventListener("click", function () { deleteAllStep = "export"; render(root, ctx); });
        const execDelete = function (saveFirst) {
          if (saveFirst) {
            const blob = new Blob([JSON.stringify({ locomotives: draftLocos, freightCars: draftCars, sessions: sessions }, null, 2)], { type: "application/json" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `d-saver-rolling-stock-and-sessions-${new Date().toISOString().slice(0, 10)}.json`;
            a.click();
            URL.revokeObjectURL(url);
          }
          deleteAllStep = null; isEditing = false; draftLocos = []; draftCars = []; undoStack = []; editingName = null; nameDraft = "";
          feedback = { kind: "info", text: (saveFirst ? "Saved backup JSON and permanently " : "Permanently ") + "deleted all rolling stock and operating sessions. The consist generator will use L0 and Null 100–600 until you add new rolling stock." };
          callbacks.onDeleteAllRollingStock();
        };
        const wo = root.querySelector("#stock-modal-without");
        const wi = root.querySelector("#stock-modal-with");
        if (wo) wo.addEventListener("click", function () { execDelete(false); });
        if (wi) wi.addEventListener("click", function () { execDelete(true); });
      }

      // Import JSON Modal
      const impBackdrop = root.querySelector("#stock-import-backdrop");
      if (impBackdrop) {
        const closeImp = function () { importStep = null; pendingImport = null; render(root, ctx); };
        impBackdrop.addEventListener("click", closeImp);
        root.querySelector("#stock-import-card").addEventListener("click", function (e) { e.stopPropagation(); });
        root.querySelector("#stock-import-cancel").addEventListener("click", closeImp);
        const pageOnlyBtn = root.querySelector("#stock-import-page-only");
        const bothBtn = root.querySelector("#stock-import-both");
        const contBtn = root.querySelector("#stock-import-continue");
        if (pageOnlyBtn) {
          pageOnlyBtn.addEventListener("click", function () { pendingImport.scope = "page"; importStep = "export"; render(root, ctx); });
        }
        if (bothBtn) {
          bothBtn.addEventListener("click", function () { pendingImport.scope = "both"; importStep = "export"; render(root, ctx); });
        }
        if (contBtn) {
          contBtn.addEventListener("click", function () { importStep = "export"; render(root, ctx); });
        }
        const execImport = function (shouldExport) {
          if (shouldExport) exportCombinedJson(draftLocos, draftCars, sessions);
          const p = pendingImport.parsed;
          const sc = pendingImport.scope;
          const impStock = sc === "page" || sc === "both";
          const impSessions = sc === "both" || sc === "other";
          const nextLocos = impStock && p.locomotives ? p.locomotives : draftLocos;
          const nextCars = impStock && p.freightCars ? p.freightCars : draftCars;
          const nextSessions = impSessions && p.sessions ? p.sessions : draftImportedSessions;
          pendingImport = null; importStep = null;
          const parts = [];
          if (impStock && p.locomotives && p.freightCars) parts.push(`${p.locomotives.length} locomotive${p.locomotives.length === 1 ? "" : "s"} and ${p.freightCars.length} freight car${p.freightCars.length === 1 ? "" : "s"}`);
          if (impSessions && p.sessions) parts.push(`${p.sessions.length} operating session${p.sessions.length === 1 ? "" : "s"}`);
          pushDraft(nextLocos, nextCars, `${shouldExport ? "Exported backup JSON and imported " : "Imported "}${parts.join(" plus ")}. Click Save to apply, or Undo to restore.`, nextSessions);
          render(root, ctx);
        };
        const impWo = root.querySelector("#stock-import-without");
        const impWi = root.querySelector("#stock-import-with");
        if (impWo) impWo.addEventListener("click", function () { execImport(false); });
        if (impWi) impWi.addEventListener("click", function () { execImport(true); });
      }

      // Image Format Guidelines Modal
      const imgPromptBackdrop = root.querySelector("#stock-img-prompt-backdrop");
      if (imgPromptBackdrop) {
        const closeImgPrompt = function () { imagePrompt = null; render(root, ctx); };
        imgPromptBackdrop.addEventListener("click", closeImgPrompt);
        root.querySelector("#stock-img-prompt-card").addEventListener("click", function (e) { e.stopPropagation(); });
        root.querySelector("#stock-img-prompt-cancel").addEventListener("click", closeImgPrompt);
        root.querySelector("#stock-img-prompt-continue").addEventListener("click", function () {
          const prompt = imagePrompt;
          imagePrompt = null;
          imgPromptBackdrop.remove();
          if (!prompt) return;
          if (prompt.kind === "add") {
            const addInput = root.querySelector("#add-image-file");
            if (addInput) addInput.click();
          } else {
            imageTarget = prompt.target;
            replaceInput.click();
          }
        });
      }
    }

    return { render: render };
  };
})(window.DSaver);
