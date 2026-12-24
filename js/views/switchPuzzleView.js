window.DSaver = window.DSaver || {};

(function (ns) {
  "use strict";

  const {
    COLOR_PALETTE,
    COUPLE_TO_FINISH_MESSAGE,
    NULL_FREIGHT_CARS,
    NULL_LOCOMOTIVE,
    canToggleTurnout,
    checkPuzzleSolved,
    createInitialPuzzleState,
    escapeHtml,
    getCarColorCode,
    getConsistCarsWithLocations,
    getCoupledConsist,
    getNullCarForColor,
    icon,
    isCarValue,
    isLocoValue,
    moveConsist,
    normalizeAssetUrl,
    renderTrackBoard,
    spotsToOccupants,
    toggleCoupler,
    toggleLocoCouplers,
    toggleTurnout,
  } = ns;

  const TURNOUT_BUTTONS = [
    ["westMain", "1: West Main"],
    ["warehouseSpur", "2: Warehouse"],
    ["eastMain", "3: East Main"],
    ["westYard", "4: West Yard"],
    ["eastYard", "5: East Yard"],
  ];

  ns.createSwitchPuzzleView = function (callbacks) {
    let mode = "play";
    let showSpotGuides = true;
    let puzzleAboveGoal = false;
    let currentSessionId = null;
    let gameState = null;
    let undoStack = [];
    let isEditingConsist = false;
    let draftLocoId = "";
    let draftCarsByColor = {};
    let openMenuTarget = null;
    let departurePhase = "idle"; // idle | green | departed
    let instantRestore = false;
    let prevSolved = false;
    let greenTimer = null;
    let restoreArmTimer = null;
    let restoreArmed = false;
    let lastCtx = null;
    let lastRoot = null;
    let interactiveBoardContainer = null;

    function clearTimers() {
      if (greenTimer) { window.clearTimeout(greenTimer); greenTimer = null; }
      if (restoreArmTimer) { window.clearTimeout(restoreArmTimer); restoreArmTimer = null; }
    }

    function syncSession(session) {
      if (!session) return;
      if (currentSessionId !== session.id || !gameState) {
        clearTimers();
        currentSessionId = session.id;
        gameState = createInitialPuzzleState(session);
        undoStack = [];
        isEditingConsist = false;
        openMenuTarget = null;
        departurePhase = "idle";
        instantRestore = false;
        prevSolved = gameState.solved;
        restoreArmed = false;
        interactiveBoardContainer = null;
      }
    }

    function updateSolvedTransition() {
      if (!prevSolved && gameState.solved) {
        departurePhase = "green";
        clearTimers();
        restoreArmed = false;
        restoreArmTimer = window.setTimeout(function () { restoreArmed = true; }, 80);
        greenTimer = window.setTimeout(function () {
          departurePhase = "departed";
          updateInteractiveBoardOnly();
        }, 650);
      } else if (prevSolved && !gameState.solved) {
        clearTimers();
        departurePhase = "idle";
        restoreArmed = false;
      }
      prevSolved = gameState.solved;
    }

    function pushAndSet(next) {
      undoStack = undoStack.slice(-49).concat([gameState]);
      gameState = next;
      updateSolvedTransition();
      renderInteractiveSectionOnly();
    }

    function handleMove(dir) {
      if (!lastCtx || !lastCtx.session || departurePhase !== "idle") return;
      const next = moveConsist(gameState, dir, lastCtx.session.outbound.spots);
      if (next.moveCount > gameState.moveCount) {
        pushAndSet(next);
      } else {
        gameState = next;
        renderInteractiveSectionOnly();
      }
    }

    function handleTurnout(id) {
      if (!lastCtx || !lastCtx.session || departurePhase !== "idle") return;
      const next = toggleTurnout(gameState, id);
      if (next.turnouts[id] !== gameState.turnouts[id]) {
        pushAndSet(next);
      } else {
        gameState = next;
        renderInteractiveSectionOnly();
      }
    }

    function handleCoupler(left, right) {
      if (!lastCtx || !lastCtx.session || departurePhase !== "idle") return;
      pushAndSet(toggleCoupler(gameState, left, right, lastCtx.session.outbound.spots));
    }

    function handleLocoCouplers(target) {
      if (!lastCtx || !lastCtx.session || departurePhase !== "idle") return;
      const res = toggleLocoCouplers(gameState, target, lastCtx.session.outbound.spots);
      if (res.changed) {
        pushAndSet(res.next);
      } else {
        gameState = res.next;
        renderInteractiveSectionOnly();
      }
    }

    function handleUndo() {
      if (undoStack.length === 0) return;
      clearTimers();
      gameState = undoStack.pop();
      departurePhase = "idle";
      instantRestore = false;
      prevSolved = gameState.solved;
      renderInteractiveSectionOnly();
    }

    function handleReset() {
      if (!lastCtx || !lastCtx.session) return;
      clearTimers();
      gameState = createInitialPuzzleState(lastCtx.session);
      undoStack = [];
      departurePhase = "idle";
      instantRestore = false;
      prevSolved = gameState.solved;
      renderInteractiveSectionOnly();
    }

    function updateInteractiveBoardOnly() {
      if (!lastRoot || !lastCtx || !interactiveBoardContainer || mode !== "play") return;
      renderTrackBoard(interactiveBoardContainer, {
        occupants: gameState.occupants,
        locomotives: lastCtx.locomotives,
        freightCars: lastCtx.freightCars,
        showSpotGuides: showSpotGuides,
        interactiveState: gameState,
        leftSignalGo: departurePhase !== "idle",
        trainDeparted: departurePhase === "departed",
        instantRestore: instantRestore,
        onToggleTurnout: handleTurnout,
        onToggleCoupler: handleCoupler,
      });
    }

    function renderInteractiveSectionOnly() {
      if (!lastRoot || !lastCtx || mode !== "play") return;
      const headerBadges = lastRoot.querySelector("#puzzle-badges");
      if (headerBadges) {
        const consistCount = getCoupledConsist(gameState).length;
        headerBadges.innerHTML =
          `<span class="badge mono" style="background:#f1f5f9; color:#334155;">Moves: ${gameState.moveCount}</span>` +
          `<span class="badge mono" style="background:#eff6ff; color:#1d4ed8;">Consist: ${consistCount} unit${consistCount === 1 ? "" : "s"}</span>`;
      }
      const undoBtn = lastRoot.querySelector("#puzzle-undo-btn");
      if (undoBtn) undoBtn.disabled = undoStack.length === 0;

      const turnoutRow = lastRoot.querySelector("#puzzle-turnout-buttons");
      if (turnoutRow) {
        turnoutRow.innerHTML = TURNOUT_BUTTONS.map(function (entry) {
          const tid = entry[0];
          const label = entry[1];
          const pos = gameState.turnouts[tid];
          const check = canToggleTurnout(gameState, tid);
          const style =
            pos === "diverging"
              ? "border-color:#d97706; background:#fffbeb; color:#92400e;"
              : "border-color:#16a34a; background:#f0fdf4; color:#166534;";
          return (
            `<button type="button" class="btn btn-sm" data-panel-turnout="${tid}" ${check.ok ? "" : "disabled"} ` +
            `title="${escapeHtml(check.ok ? "Click to throw turnout" : check.reason || "")}" style="${style}">` +
            `${escapeHtml(label)}: ${pos === "straight" ? "MAIN" : "DIV"}</button>`
          );
        }).join("");
        turnoutRow.querySelectorAll("button[data-panel-turnout]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            handleTurnout(btn.dataset.panelTurnout);
          });
        });
      }

      const statusBanner = lastRoot.querySelector("#puzzle-status-banner");
      if (statusBanner) {
        const cls = gameState.solved
          ? "solved"
          : gameState.lastMessage === COUPLE_TO_FINISH_MESSAGE
            ? "needs-coupling"
            : "";
        statusBanner.className = "status-banner" + (cls ? " " + cls : "");
        statusBanner.innerHTML =
          (gameState.solved ? icon("checkCircle", 18) : "") +
          `<span style="flex:1;">${escapeHtml(gameState.lastMessage)}` +
          (departurePhase !== "idle"
            ? " Signal is green — click anywhere to put the train back in its completed position."
            : "") +
          `</span>` +
          (gameState.solved
            ? `<button type="button" class="btn btn-success btn-sm" data-no-restore="true" id="puzzle-quick-next-btn">${icon("sparkles", 14)} Generate Next Session</button>`
            : "");
        const nextBtn = statusBanner.querySelector("#puzzle-quick-next-btn");
        if (nextBtn) {
          nextBtn.addEventListener("click", function () {
            callbacks.onQuickGenerateNext();
          });
        }
      }

      updateInteractiveBoardOnly();
    }

    // Global keyboard & click handlers attached once
    function onKeyDown(e) {
      if (!lastCtx || ns.getActiveTab() !== "puzzle" || mode !== "play") return;
      const tag = e.target && e.target.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      if (e.key === "Escape" && openMenuTarget) {
        openMenuTarget = null;
        render(lastRoot, lastCtx);
        return;
      }
      if (e.key === "ArrowLeft") { e.preventDefault(); handleMove("left"); }
      else if (e.key === "ArrowRight") { e.preventDefault(); handleMove("right"); }
      else if (e.key === "1") handleTurnout("westMain");
      else if (e.key === "2") handleTurnout("warehouseSpur");
      else if (e.key === "3") handleTurnout("eastMain");
      else if (e.key === "4") handleTurnout("westYard");
      else if (e.key === "5") handleTurnout("eastYard");
      else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") { e.preventDefault(); handleUndo(); }
      else if (!e.metaKey && !e.ctrlKey && (e.key.toLowerCase() === "z" || (e.altKey && e.code === "KeyZ"))) {
        e.preventDefault();
        if (e.altKey) {
          handleLocoCouplers(e.shiftKey ? "thirdCar" : "secondCar");
        } else {
          handleLocoCouplers(e.shiftKey ? "adjacentCar" : "loco");
        }
      }
    }

    function onMouseDown(e) {
      if (!lastCtx || ns.getActiveTab() !== "puzzle") return;
      if (departurePhase !== "idle" && restoreArmed) {
        if (e.target && e.target.closest && e.target.closest('[data-no-restore="true"], .top-bar')) {
          return;
        }
        clearTimers();
        instantRestore = true;
        departurePhase = "idle";
        restoreArmed = false;
        renderInteractiveSectionOnly();
        window.setTimeout(function () {
          instantRestore = false;
          updateInteractiveBoardOnly();
        }, 60);
      }
      if (openMenuTarget) {
        const strip = lastRoot && lastRoot.querySelector("#consist-strip");
        if (strip && !strip.contains(e.target)) {
          openMenuTarget = null;
          render(lastRoot, lastCtx);
        }
      }
    }

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onMouseDown);

    function render(root, ctx) {
      lastRoot = root;
      lastCtx = ctx;
      const session = ctx.session;
      const allSessions = ctx.allSessions;
      const locomotives = ctx.locomotives;
      const freightCars = ctx.freightCars;
      const spottingLocations = ctx.spottingLocations;

      if (!session) {
        root.innerHTML =
          `<div class="card" style="text-align:center; padding:2rem 1.25rem;">` +
          `  <h2 class="section-title" style="justify-content:center; margin-bottom:0.5rem;">No Operating Sessions Loaded</h2>` +
          `  <p style="margin:0 0 1rem; font-size:0.88rem; color:var(--text-muted);">` +
          `    Generate a fresh Session #1 in the <strong>Consist Generator</strong>, or go to ` +
          `    <strong>Operating Sessions → Edit Sessions</strong> to import a JSON file or reset to seed data.` +
          `  </p>` +
          `  <div style="display:flex; gap:0.5rem; justify-content:center; flex-wrap:wrap;">` +
          `    <button type="button" class="btn btn-primary" id="empty-open-gen">Open Consist Generator</button>` +
          `    <button type="button" class="btn" id="empty-open-sessions">Open Operating Sessions</button>` +
          `  </div>` +
          `</div>`;
        root.querySelector("#empty-open-gen").addEventListener("click", function () { callbacks.onSwitchTab("generator"); });
        root.querySelector("#empty-open-sessions").addEventListener("click", function () { callbacks.onSwitchTab("sessions"); });
        return;
      }

      syncSession(session);

      const locoMap = new Map([[NULL_LOCOMOTIVE.id, NULL_LOCOMOTIVE]]);
      locomotives.forEach(function (l) { locoMap.set(l.id, l); });
      const carMap = new Map(NULL_FREIGHT_CARS.map(function (c) { return [c.code, c]; }));
      freightCars.forEach(function (c) { carMap.set(c.code, c); });
      const locMap = new Map(spottingLocations.map(function (s) { return [s.spot, s]; }));

      const currentIdx = allSessions.findIndex(function (s) { return s.id === session.id; });
      const prevSession = currentIdx > 0 ? allSessions[currentIdx - 1] : null;
      const nextSession = currentIdx >= 0 && currentIdx < allSessions.length - 1 ? allSessions[currentIdx + 1] : null;
      const latestSession = allSessions[allSessions.length - 1];

      const inbLocoSpotIdx = session.inbound.spots.findIndex(function (x) { return typeof x === "string" && x.startsWith("L"); });
      const outbLocoSpotIdx = session.outbound.spots.findIndex(function (x) { return typeof x === "string" && x.startsWith("L"); });
      const activeLocoId =
        (outbLocoSpotIdx >= 0 ? String(session.outbound.spots[outbLocoSpotIdx]) : null) ||
        (inbLocoSpotIdx >= 0 ? String(session.inbound.spots[inbLocoSpotIdx]) : null) ||
        session.outbound.locoId;
      const consistCars = getConsistCarsWithLocations(session.inbound.spots, session.outbound.spots);
      const todayIso = new Date().toISOString().slice(0, 10);

      // Build consist strip HTML
      const shownLocoId = isEditingConsist ? draftLocoId : activeLocoId;
      const shownLoco = locoMap.get(shownLocoId);
      const isLocoMenuOpen = isEditingConsist && openMenuTarget && openMenuTarget.kind === "loco";

      let locoMenuHtml = "";
      if (isLocoMenuOpen) {
        const list = locomotives.length > 0 ? locomotives : [NULL_LOCOMOTIVE];
        locoMenuHtml =
          `<div class="picker-menu" role="menu" style="position:absolute; top:56px; left:0; z-index:50; min-width:230px; max-height:280px;">` +
          `  <div class="picker-menu-header">Select Locomotive</div>` +
          list.map(function (l) {
            const sel = l.id === shownLocoId;
            return (
              `<button type="button" class="picker-menu-item" role="menuitem" data-pick-loco="${escapeHtml(l.id)}" ` +
              `style="background:${sel ? "#eff6ff" : "transparent"}; color:${sel ? "#1d4ed8" : "var(--text-main)"}; font-weight:${sel ? 700 : 500};">` +
              `<img src="${escapeHtml(normalizeAssetUrl(l.imageUrl))}" alt="" />` +
              `<span style="flex:1;">${escapeHtml(l.id)} · ${escapeHtml(l.name)}</span>` +
              (sel ? icon("check", 14) : "") +
              `</button>`
            );
          }).join("") +
          `</div>`;
      }

      const locoUnitHtml =
        `<div class="consist-unit" style="background:#eef2f7;">` +
        (isEditingConsist
          ? `<button type="button" id="edit-loco-trigger" title="Click to select another locomotive" style="width:100%; max-width:155px; padding:2px 4px; border:${isLocoMenuOpen ? "2px solid #1d4ed8" : "1.5px dashed #64748b"}; border-radius:8px; background:#fff; cursor:pointer; display:flex; align-items:center; justify-content:center;">` +
            `<img src="${escapeHtml(shownLoco ? normalizeAssetUrl(shownLoco.imageUrl) : "")}" alt="${escapeHtml(shownLoco ? shownLoco.name : shownLocoId)}" />` +
            `</button>`
          : `<img src="${escapeHtml(shownLoco ? normalizeAssetUrl(shownLoco.imageUrl) : "")}" alt="${escapeHtml(shownLoco ? shownLoco.name : shownLocoId)}" />`) +
        locoMenuHtml +
        `<div class="consist-unit-name">${escapeHtml(shownLocoId)} · ${escapeHtml((shownLoco && shownLoco.name) || "Locomotive")}</div>` +
        `<div class="dest-row">` +
        `  <span class="badge" style="background:#1e293b; color:#fff;">Inb Spot ${inbLocoSpotIdx >= 0 ? inbLocoSpotIdx : "—"}</span>` +
        `  <span class="badge" style="background:#0f766e; color:#fff;">Outb Spot ${outbLocoSpotIdx >= 0 ? outbLocoSpotIdx : "—"}</span>` +
        `</div>` +
        `</div>`;

      const carUnitsHtml = consistCars.map(function (item, idx) {
        const shownCarCode = isEditingConsist ? (draftCarsByColor[item.colorCode] || item.carCode) : item.carCode;
        const car = carMap.get(shownCarCode);
        const pal = COLOR_PALETTE[item.colorCode];
        const inLoc = locMap.get(item.inboundSpot);
        const outLoc = locMap.get(item.outboundSpot);
        const rawSame = freightCars.filter(function (c) { return c.colorCode === item.colorCode; });
        const fallbackNull = getNullCarForColor(item.colorCode);
        const sameCars = rawSame.length > 0 ? rawSame : fallbackNull ? [fallbackNull] : [];
        const isCarMenuOpen =
          isEditingConsist && openMenuTarget && openMenuTarget.kind === "car" && openMenuTarget.colorCode === item.colorCode;
        const alignRight = idx >= consistCars.length - 2;

        let carMenuHtml = "";
        if (isCarMenuOpen) {
          carMenuHtml =
            `<div class="picker-menu" role="menu" style="position:absolute; top:56px; ${alignRight ? "right:0;" : "left:0;"} z-index:50; min-width:245px; max-height:280px; border-color:${(pal && pal.border) || "#cbd5e1"};">` +
            `  <div class="picker-menu-header" style="color:${(pal && pal.text) || "var(--text-muted)"};">Select ${escapeHtml((pal && pal.name) || "")} Car</div>` +
            sameCars.map(function (c) {
              const sel = c.code === shownCarCode;
              return (
                `<button type="button" class="picker-menu-item" role="menuitem" data-pick-car-color="${item.colorCode}" data-pick-car-code="${c.code}" ` +
                `style="background:${sel ? ((pal && pal.bg) || "#eff6ff") : "transparent"}; color:${sel ? ((pal && pal.text) || "#1d4ed8") : "var(--text-main)"}; font-weight:${sel ? 700 : 500};">` +
                `<img src="${escapeHtml(normalizeAssetUrl(c.imageUrl))}" alt="" />` +
                `<span style="flex:1;">#${c.code} · ${escapeHtml(c.name)}</span>` +
                (sel ? icon("check", 14) : "") +
                `</button>`
              );
            }).join("") +
            `</div>`;
        }

        return (
          `<div class="consist-unit" style="border-top:3px solid ${(pal && pal.border) || "#64748b"};">` +
          (isEditingConsist
            ? `<button type="button" data-edit-car-color="${item.colorCode}" title="Click to select another ${escapeHtml((pal && pal.name) || "")} freight car" style="width:100%; max-width:155px; padding:2px 4px; border:${isCarMenuOpen ? "2px" : "1.5px dashed"} ${(pal && pal.border) || "#94a3b8"}; border-radius:8px; background:#fff; cursor:pointer; display:flex; align-items:center; justify-content:center;">` +
              `<img src="${escapeHtml(car ? normalizeAssetUrl(car.imageUrl) : "")}" alt="${escapeHtml(car ? car.name : String(shownCarCode))}" />` +
              `</button>`
            : `<img src="${escapeHtml(car ? normalizeAssetUrl(car.imageUrl) : "")}" alt="${escapeHtml(car ? car.name : String(shownCarCode))}" />`) +
          carMenuHtml +
          `<div class="consist-unit-name" title="${escapeHtml((car && car.name) || "")}">${escapeHtml((car && car.name) || "#" + shownCarCode)}</div>` +
          `<div class="dest-row">` +
          `  <span class="badge" style="background:#f1f5f9; color:#334155; border-color:#cbd5e1; flex-direction:column; gap:0; line-height:1.25; padding:0.22rem 0.5rem; border-radius:10px; text-align:center;" title="Inbound: ${escapeHtml((inLoc && inLoc.name) || item.inboundSpot)}">` +
          `    <span>In: ${item.inboundSpot}</span><span>(${escapeHtml((inLoc && inLoc.name) || "")})</span>` +
          `  </span>` +
          `  <span class="badge" style="background:${(pal && pal.bg) || "#f8fafc"}; color:${(pal && pal.text) || "#1e293b"}; border-color:${(pal && pal.border) || "#94a3b8"}; flex-direction:column; gap:0; line-height:1.25; padding:0.22rem 0.5rem; border-radius:10px; text-align:center;" title="Outbound Goal: ${escapeHtml((outLoc && outLoc.name) || item.outboundSpot)}">` +
          `    <span>Goal: ${item.outboundSpot}</span><span>(${escapeHtml((outLoc && outLoc.name) || "")})</span>` +
          `  </span>` +
          `</div>` +
          `</div>`
        );
      }).join("");

      const interactiveHtml =
        `<div class="section-header">` +
        `  <h2 class="section-title">${icon("gamepad", 18)} Interactive Switching Layout (Playable)</h2>` +
        `  <div style="display:flex; align-items:center; gap:0.5rem; flex-wrap:wrap;">` +
        `    <span id="puzzle-badges" style="display:inline-flex; gap:0.5rem; align-items:center;"></span>` +
        `    <button type="button" class="btn btn-sm ${puzzleAboveGoal ? "btn-primary" : ""}" id="puzzle-dock-btn" data-no-restore="true" ` +
        `      title="${puzzleAboveGoal ? "Move the playable puzzle back above and show Inbound Freight (Starting Positions)" : "Hide Inbound Freight (Starting Positions) and show the playable puzzle right above Outbound Freight (Goal Positions)"}">` +
        `      ${icon(puzzleAboveGoal ? "arrowUp" : "arrowDown", 14)} ${puzzleAboveGoal ? "Show Inbound" : "Show With Goal"}` +
        `    </button>` +
        `    <button type="button" class="btn btn-sm" id="puzzle-undo-btn" data-no-restore="true">${icon("undo", 14)} Undo</button>` +
        `    <button type="button" class="btn btn-sm" id="puzzle-reset-btn" data-no-restore="true">${icon("rotateCcw", 14)} Reset</button>` +
        `  </div>` +
        `</div>` +
        `<div id="puzzle-interactive-board"></div>` +
        `<div class="play-controls">` +
        `  <div style="display:flex; gap:0.5rem; align-items:center;">` +
        `    <button type="button" class="btn btn-primary" id="puzzle-left-btn" title="Move locomotive & coupled cars left (ArrowLeft)">${icon("arrowLeft", 16)} Move Left</button>` +
        `    <button type="button" class="btn btn-primary" id="puzzle-right-btn" title="Move locomotive & coupled cars right (ArrowRight)">Move Right ${icon("arrowRight", 16)}</button>` +
        `  </div>` +
        `  <div style="display:flex; gap:0.45rem; flex-wrap:wrap; align-items:center;">` +
        `    <span style="font-size:0.78rem; font-weight:700; color:var(--text-muted);">Turnouts (Keys 1–5):</span>` +
        `    <span id="puzzle-turnout-buttons" style="display:inline-flex; gap:0.45rem; flex-wrap:wrap;"></span>` +
        `  </div>` +
        `</div>` +
        `<div id="puzzle-status-banner" class="status-banner"></div>`;

      const isDockedAboveGoal = mode === "play" && puzzleAboveGoal;
      const diagramsTitle =
        mode === "play"
          ? isDockedAboveGoal
            ? "Playable Puzzle & Outbound Goal"
            : "Goal & Starting Reference Diagrams"
          : "Inbound (Start) & Outbound (Goal) Layout";

      const sessionOptions = allSessions.slice().reverse().map(function (s) {
        return `<option value="${s.id}" ${s.id === session.id ? "selected" : ""}>#${s.id} ${s.inbound.date ? `(${s.inbound.date})` : "(Unlogged)"} — ${escapeHtml(s.inbound.locoId)}</option>`;
      }).join("");

      root.innerHTML =
        `<div class="hero-strip">` +
        `  <img class="hero-strip-img" src="./assets/hero-yard.jpg" alt="Rail Yard" />` +
        `  <div class="hero-strip-body">` +
        `    <h1>The D-Saver — Locomotive 6-Car Switching Puzzle</h1>` +
        `    <p>Rearrange the six freight cars from Inbound Start to Outbound Goal within the puzzle borders. Click turnouts and couplers on the track, or use ← / →, 1–5 (turnouts), and Z / Shift+Z / Alt(Opt)+Z / Alt(Opt)+Shift+Z (couplers).</p>` +
        `  </div>` +
        `</div>` +

        `<div class="card">` +
        `  <div class="section-header" style="margin-bottom:0.5rem;">` +
        `    <div style="display:flex; align-items:center; gap:0.5rem; flex-wrap:wrap;">` +
        `      <button type="button" class="btn btn-sm" id="nav-prev-session" ${prevSession ? "" : "disabled"}>${icon("chevronLeft", 16)} Prev</button>` +
        `      <label style="display:inline-flex; align-items:center; gap:0.4rem; font-size:0.86rem; font-weight:700;">` +
        `        Session #<select class="select mono" id="nav-session-select">${sessionOptions}</select>` +
        `      </label>` +
        `      <button type="button" class="btn btn-sm" id="nav-next-session" ${nextSession ? "" : "disabled"}>Next ${icon("chevronRight", 16)}</button>` +
        (latestSession && session.id !== latestSession.id
          ? `<button type="button" class="btn btn-sm" id="nav-latest-session">Latest (#${latestSession.id})</button>`
          : "") +
        `    </div>` +
        `    <div style="display:flex; align-items:center; gap:0.5rem; flex-wrap:wrap;">` +
        `      <button type="button" class="btn btn-sm ${mode === "play" ? "btn-primary" : ""}" id="mode-play-btn" title="Show the playable switching layout to move cars, throw turnouts, and toggle couplers">${icon("gamepad", 15)} Interactive Play</button>` +
        `      <button type="button" class="btn btn-sm ${mode === "reference" ? "btn-primary" : ""}" id="mode-ref-btn" title="Hide the playable layout and show only the Inbound (Start) and Outbound (Goal) diagrams">${icon("eye", 15)} Reference View</button>` +
        `      <label style="display:inline-flex; align-items:center; gap:0.35rem; font-size:0.8rem; cursor:pointer;">` +
        `        <input type="checkbox" id="toggle-spot-guides" ${showSpotGuides ? "checked" : ""} /> Spot labels` +
        `      </label>` +
        `    </div>` +
        `  </div>` +
        `  <div style="display:flex; flex-wrap:wrap; gap:1rem; padding-top:0.65rem; border-top:1px solid var(--border-subtle); font-size:0.82rem;">` +
        `    <div style="display:flex; align-items:center; gap:0.45rem; flex-wrap:wrap;">` +
        `      ${icon("calendar", 14)} <strong>Inbound Date:</strong>` +
        `      <input type="date" class="input mono" id="inb-date-input" value="${escapeHtml(session.inbound.date || "")}" />` +
        `      <button type="button" class="btn btn-sm" id="inb-date-today">Today</button>` +
        `      <button type="button" class="btn btn-sm" id="inb-date-clr">Clr</button>` +
        `    </div>` +
        `    <div style="display:flex; align-items:center; gap:0.45rem; flex-wrap:wrap;">` +
        `      ${icon("calendar", 14)} <strong>Outbound Date:</strong>` +
        `      <input type="date" class="input mono" id="outb-date-input" value="${escapeHtml(session.outbound.date || "")}" />` +
        `      <button type="button" class="btn btn-sm" id="outb-date-today">Today</button>` +
        `      <button type="button" class="btn btn-sm" id="outb-date-clr">Clr</button>` +
        `    </div>` +
        `  </div>` +
        `</div>` +

        `<div class="card">` +
        `  <div class="section-header">` +
        `    <h2 class="section-title"><img src="./assets/loco-icon.png" alt="" style="height:18px;" /> Assembled Freight Consist &amp; Destinations</h2>` +
        (isEditingConsist
          ? `<div style="display:flex; align-items:center; gap:0.5rem; flex-wrap:wrap;">` +
            `  <span style="font-size:0.78rem; color:#1d4ed8; font-weight:600;">Click a locomotive or car image to replace it</span>` +
            `  <button type="button" class="btn btn-primary btn-sm" id="save-consist-btn">${icon("check", 14)} Save</button>` +
            `  <button type="button" class="btn btn-sm" id="cancel-consist-btn">${icon("x", 14)} Cancel</button>` +
            `</div>`
          : `<div style="display:flex; align-items:center; gap:0.75rem; flex-wrap:wrap;">` +
            `  <span style="font-size:0.78rem; color:var(--text-muted);">Ordered by Outbound position · Hover cars on track for full names</span>` +
            `  <button type="button" class="btn btn-sm" id="edit-consist-btn" title="Replace the locomotive or freight cars assigned to this session">${icon("pencil", 14)} Edit Consist</button>` +
            `</div>`) +
        `  </div>` +
        `  <div class="consist-strip" id="consist-strip">${locoUnitHtml}${carUnitsHtml}</div>` +
        `</div>` +

        (mode === "play" && !puzzleAboveGoal ? `<div class="card">${interactiveHtml}</div>` : "") +

        `<div class="card">` +
        `  <div class="section-header">` +
        `    <h2 class="section-title">${escapeHtml(diagramsTitle)}</h2>` +
        `    <span style="font-size:0.78rem; color:var(--text-muted);">Spots 5–6: Warehouse Doors 1 &amp; 2 · Spots 7–8: Yard 1 &amp; 2 · Spot 9: Loading Dock</span>` +
        `  </div>` +
        `  <div style="display:flex; flex-direction:column; gap:0.85rem;">` +
        (isDockedAboveGoal
          ? `<div style="border:1px solid var(--border-subtle); border-radius:12px; padding:1rem 1.1rem; background:#fff;">${interactiveHtml}</div>`
          : `<div id="ref-inbound-board"></div>`) +
        `    <div id="ref-outbound-board"></div>` +
        `  </div>` +
        `</div>`;

      // Bind navigation & dates
      if (prevSession) {
        root.querySelector("#nav-prev-session").addEventListener("click", function () { callbacks.onSelectSession(prevSession.id); });
      }
      if (nextSession) {
        root.querySelector("#nav-next-session").addEventListener("click", function () { callbacks.onSelectSession(nextSession.id); });
      }
      const latestBtn = root.querySelector("#nav-latest-session");
      if (latestBtn) latestBtn.addEventListener("click", function () { callbacks.onSelectSession(latestSession.id); });
      root.querySelector("#nav-session-select").addEventListener("change", function (e) {
        callbacks.onSelectSession(Number(e.target.value));
      });

      root.querySelector("#mode-play-btn").addEventListener("click", function () { mode = "play"; render(root, ctx); });
      root.querySelector("#mode-ref-btn").addEventListener("click", function () { mode = "reference"; render(root, ctx); });
      root.querySelector("#toggle-spot-guides").addEventListener("change", function (e) {
        showSpotGuides = !!e.target.checked;
        render(root, ctx);
      });

      root.querySelector("#inb-date-input").addEventListener("change", function (e) {
        callbacks.onUpdateSessionDate(session.id, "inbound", e.target.value || null);
      });
      root.querySelector("#inb-date-today").addEventListener("click", function () {
        callbacks.onUpdateSessionDate(session.id, "inbound", todayIso);
      });
      root.querySelector("#inb-date-clr").addEventListener("click", function () {
        callbacks.onUpdateSessionDate(session.id, "inbound", null);
      });
      root.querySelector("#outb-date-input").addEventListener("change", function (e) {
        callbacks.onUpdateSessionDate(session.id, "outbound", e.target.value || null);
      });
      root.querySelector("#outb-date-today").addEventListener("click", function () {
        callbacks.onUpdateSessionDate(session.id, "outbound", todayIso);
      });
      root.querySelector("#outb-date-clr").addEventListener("click", function () {
        callbacks.onUpdateSessionDate(session.id, "outbound", null);
      });

      // Bind consist editing
      const editConsistBtn = root.querySelector("#edit-consist-btn");
      if (editConsistBtn) {
        editConsistBtn.addEventListener("click", function () {
          draftLocoId = activeLocoId;
          draftCarsByColor = {};
          consistCars.forEach(function (item) { draftCarsByColor[item.colorCode] = item.carCode; });
          openMenuTarget = null;
          isEditingConsist = true;
          render(root, ctx);
        });
      }
      const cancelConsistBtn = root.querySelector("#cancel-consist-btn");
      if (cancelConsistBtn) {
        cancelConsistBtn.addEventListener("click", function () {
          isEditingConsist = false;
          openMenuTarget = null;
          render(root, ctx);
        });
      }
      const saveConsistBtn = root.querySelector("#save-consist-btn");
      if (saveConsistBtn) {
        saveConsistBtn.addEventListener("click", function () {
          const remapOccupants = function (occ) {
            const nextOcc = {};
            Object.keys(occ).forEach(function (nodeId) {
              const unitId = occ[nodeId];
              if (!unitId) return;
              if (isLocoValue(unitId)) nextOcc[nodeId] = draftLocoId;
              else {
                const code = Number(unitId);
                if (isCarValue(code)) {
                  const cc = getCarColorCode(code);
                  nextOcc[nodeId] = String(draftCarsByColor[cc] || code);
                } else nextOcc[nodeId] = unitId;
              }
            });
            return nextOcc;
          };
          const remappedOutboundSpots = session.outbound.spots.map(function (occ) {
            if (isLocoValue(occ)) return draftLocoId;
            if (isCarValue(occ)) return draftCarsByColor[getCarColorCode(occ)] || occ;
            return occ;
          });
          undoStack = undoStack.map(function (st) {
            const nextOcc = remapOccupants(st.occupants);
            return Object.assign({}, st, {
              occupants: nextOcc,
              solved: checkPuzzleSolved(nextOcc, remappedOutboundSpots, st.coupledPairs),
            });
          });
          const nextOcc = remapOccupants(gameState.occupants);
          gameState = Object.assign({}, gameState, {
            occupants: nextOcc,
            solved: checkPuzzleSolved(nextOcc, remappedOutboundSpots, gameState.coupledPairs),
            lastMessage: "Updated locomotive and freight cars for this session.",
          });
          prevSolved = gameState.solved;
          isEditingConsist = false;
          openMenuTarget = null;
          callbacks.onUpdateSessionConsist(session.id, draftLocoId, draftCarsByColor);
        });
      }

      const editLocoTrigger = root.querySelector("#edit-loco-trigger");
      if (editLocoTrigger) {
        editLocoTrigger.addEventListener("click", function () {
          openMenuTarget = openMenuTarget && openMenuTarget.kind === "loco" ? null : { kind: "loco" };
          render(root, ctx);
        });
      }
      root.querySelectorAll("button[data-edit-car-color]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          const cc = Number(btn.dataset.editCarColor);
          openMenuTarget =
            openMenuTarget && openMenuTarget.kind === "car" && openMenuTarget.colorCode === cc
              ? null
              : { kind: "car", colorCode: cc };
          render(root, ctx);
        });
      });
      root.querySelectorAll("button[data-pick-loco]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          draftLocoId = btn.dataset.pickLoco;
          openMenuTarget = null;
          render(root, ctx);
        });
      });
      root.querySelectorAll("button[data-pick-car-code]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          draftCarsByColor[Number(btn.dataset.pickCarColor)] = Number(btn.dataset.pickCarCode);
          openMenuTarget = null;
          render(root, ctx);
        });
      });

      // Bind interactive puzzle controls & boards
      interactiveBoardContainer = root.querySelector("#puzzle-interactive-board");
      if (mode === "play") {
        root.querySelector("#puzzle-dock-btn").addEventListener("click", function () {
          puzzleAboveGoal = !puzzleAboveGoal;
          render(root, ctx);
        });
        root.querySelector("#puzzle-undo-btn").addEventListener("click", handleUndo);
        root.querySelector("#puzzle-reset-btn").addEventListener("click", handleReset);
        root.querySelector("#puzzle-left-btn").addEventListener("click", function () { handleMove("left"); });
        root.querySelector("#puzzle-right-btn").addEventListener("click", function () { handleMove("right"); });
        renderInteractiveSectionOnly();
      }

      const refInb = root.querySelector("#ref-inbound-board");
      if (refInb) {
        renderTrackBoard(refInb, {
          title: "Inbound Freight (Starting Positions)",
          occupants: spotsToOccupants(session.inbound.spots),
          locomotives: locomotives,
          freightCars: freightCars,
          showSpotGuides: showSpotGuides,
        });
      }
      renderTrackBoard(root.querySelector("#ref-outbound-board"), {
        title: "Outbound Freight (Goal Positions)",
        occupants: spotsToOccupants(session.outbound.spots),
        locomotives: locomotives,
        freightCars: freightCars,
        showSpotGuides: showSpotGuides,
      });
    }

    return { render: render };
  };
})(window.DSaver);
