window.DSaver = window.DSaver || {};

(function (ns) {
  "use strict";

  const {
    COLOR_PALETTE,
    NULL_LOCOMOTIVE,
    NULL_FREIGHT_CARS,
    TRACK_NODES,
    canToggleTurnout,
    getAdjacentUnitPairs,
    getCarColorCode,
    getCoupledConsist,
    normalizeAssetUrl,
    splitUnitId,
    escapeHtml,
  } = ns;

  const TURNOUT_ANCHORS = [
    { id: "westMain", label: "W. Main", xPct: 33.0, yPct: 2.0 },
    { id: "warehouseSpur", label: "Warehouse", xPct: 45.0, yPct: 2.0 },
    { id: "eastMain", label: "E. Main", xPct: 58.0, yPct: 2.0 },
    { id: "westYard", label: "W. Yard", xPct: 45.0, yPct: 105.0 },
    { id: "eastYard", label: "E. Yard", xPct: 75.0, yPct: 105.0 },
  ];

  function buildUnitMaps(locomotives, freightCars) {
    const locoMap = new Map([[NULL_LOCOMOTIVE.id, NULL_LOCOMOTIVE]]);
    locomotives.forEach(function (l) { locoMap.set(l.id, l); });
    const carMap = new Map(NULL_FREIGHT_CARS.map(function (c) { return [c.code, c]; }));
    freightCars.forEach(function (c) { carMap.set(c.code, c); });
    return { locoMap: locoMap, carMap: carMap };
  }

  /**
   * Renders a TrackBoard into a container element, preserving unit sprite DOM nodes
   * keyed by unitId so CSS transitions animate smoothly on move and departure.
   */
  ns.renderTrackBoard = function (container, opts) {
    const title = opts.title || "";
    const occupants = opts.occupants || {};
    const locomotives = opts.locomotives || [];
    const freightCars = opts.freightCars || [];
    const showSpotGuides = opts.showSpotGuides !== false;
    const interactiveState = opts.interactiveState || null;
    const leftSignalGo = !!opts.leftSignalGo;
    const trainDeparted = !!opts.trainDeparted;
    const instantRestore = !!opts.instantRestore;
    const onToggleTurnout = opts.onToggleTurnout || null;
    const onToggleCoupler = opts.onToggleCoupler || null;

    let wrap = container.querySelector(":scope > .track-board-wrap");
    if (!wrap) {
      wrap = document.createElement("div");
      wrap.className = "track-board-wrap";
      wrap.innerHTML =
        '<div class="track-board-title" style="display:none;"></div>' +
        '<div class="track-canvas">' +
        '  <img class="track-bg-img" src="./assets/track-layout.png" alt="D-Saver Track Layout" />' +
        '  <div class="border-line" style="left: 14.2%"></div>' +
        '  <img class="signal-marker js-left-signal" src="./assets/signal-stop.png" alt="Left Puzzle Border Signal" style="left: 13.4%; top: 6%" />' +
        '  <div class="border-line" style="left: 92.2%"></div>' +
        '  <img class="signal-marker" src="./assets/signal-stop.png" alt="Right Puzzle Border Signal" style="left: 91.8%; top: 14%" />' +
        '  <div class="js-guides"></div>' +
        '  <div class="js-units"></div>' +
        '  <div class="js-turnouts"></div>' +
        '  <div class="js-couplers"></div>' +
        '</div>';
      container.innerHTML = "";
      container.appendChild(wrap);
    }

    const titleEl = wrap.querySelector(".track-board-title");
    if (title) {
      titleEl.textContent = title;
      titleEl.style.display = "";
    } else {
      titleEl.style.display = "none";
    }

    const leftSignal = wrap.querySelector(".js-left-signal");
    const desiredSig = leftSignalGo ? "./assets/signal-go.png" : "./assets/signal-stop.png";
    if (leftSignal.getAttribute("src") !== desiredSig) {
      leftSignal.setAttribute("src", desiredSig);
    }
    leftSignal.alt = leftSignalGo
      ? "Left Puzzle Border Signal (Go)"
      : "Left Puzzle Border Signal (Stop)";

    // Spot guides
    const guidesEl = wrap.querySelector(".js-guides");
    const guideDesired = showSpotGuides ? "1" : "0";
    if (guidesEl.dataset.shown !== guideDesired) {
      guidesEl.dataset.shown = guideDesired;
      if (showSpotGuides) {
        let html = "";
        Object.keys(TRACK_NODES).forEach(function (nodeId) {
          const meta = TRACK_NODES[nodeId];
          if (meta.row === "x-diag-upper" || meta.row === "x-diag-lower" || nodeId === "WH1") return;
          const isTemp = meta.goalSpot === null;
          const label = meta.goalSpot === 0 ? "0 (L)" : meta.goalSpot !== null ? String(meta.goalSpot) : nodeId;
          html += `<div class="spot-guide ${isTemp ? "temp" : ""}" style="left:${meta.xPct}%; top:${meta.yPct + 1}%" title="${escapeHtml(meta.label)}">${escapeHtml(label)}</div>`;
        });
        guidesEl.innerHTML = html;
      } else {
        guidesEl.innerHTML = "";
      }
    }

    // Units (reconciled by unitId for smooth CSS movement & departure transitions)
    const maps = buildUnitMaps(locomotives, freightCars);
    const consistNodes = interactiveState ? new Set(getCoupledConsist(interactiveState)) : new Set();
    const unitsLayer = wrap.querySelector(".js-units");
    const existingByUnit = new Map();
    Array.from(unitsLayer.children).forEach(function (el) {
      existingByUnit.set(el.dataset.unitId, el);
    });

    const activeUnitIds = new Set();
    Object.keys(occupants).forEach(function (nodeId) {
      const unitId = occupants[nodeId];
      if (!unitId) return;
      activeUnitIds.add(unitId);

      const meta = TRACK_NODES[nodeId];
      const parsed = splitUnitId(unitId);
      let imgSrc = "";
      let tooltip = unitId;
      let badgeColor = "#334155";

      if (parsed.kind === "loco") {
        const loco = maps.locoMap.get(parsed.id);
        imgSrc = loco ? normalizeAssetUrl(loco.imageUrl) : "";
        tooltip = loco ? `${loco.id} — ${loco.name}` : parsed.id;
      } else {
        const car = maps.carMap.get(parsed.code);
        imgSrc = car ? normalizeAssetUrl(car.imageUrl) : "";
        const pal = COLOR_PALETTE[getCarColorCode(parsed.code)];
        badgeColor = pal ? pal.border : "#334155";
        tooltip = car ? `#${car.code} ${car.name}` : String(parsed.code);
      }

      const inConsist = consistNodes.has(nodeId);
      const isDeparting = trainDeparted && inConsist;
      const unitLeftPct = isDeparting ? meta.xPct - 105 : meta.xPct;

      let el = existingByUnit.get(unitId);
      if (!el) {
        el = document.createElement("div");
        el.dataset.unitId = unitId;
        unitsLayer.appendChild(el);
      }

      el.className =
        "unit-sprite" +
        (inConsist ? " in-consist" : "") +
        (isDeparting ? " departing" : "") +
        (instantRestore ? " instant-restore" : "");
      el.style.left = `${unitLeftPct}%`;
      el.style.top = `${meta.yPct}%`;
      el.style.transform = meta.angleDeg ? `rotate(${meta.angleDeg}deg)` : "";

      const contentKey = `${imgSrc}|${tooltip}|${badgeColor}`;
      if (el.dataset.contentKey !== contentKey) {
        el.dataset.contentKey = contentKey;
        el.innerHTML =
          `<span class="unit-tooltip-pill" style="border-bottom:2px solid ${badgeColor}">${escapeHtml(tooltip)}</span>` +
          (imgSrc
            ? `<img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(tooltip)}" draggable="false" />`
            : `<div class="badge">${escapeHtml(unitId)}</div>`);
      }
    });

    existingByUnit.forEach(function (el, unitId) {
      if (!activeUnitIds.has(unitId)) el.remove();
    });

    // Turnouts
    const turnoutsEl = wrap.querySelector(".js-turnouts");
    if (interactiveState && onToggleTurnout) {
      turnoutsEl.innerHTML = TURNOUT_ANCHORS.map(function (ta) {
        const pos = interactiveState.turnouts[ta.id];
        const check = canToggleTurnout(interactiveState, ta.id);
        const titleText = check.ok ? `Toggle ${ta.label}` : check.reason || "";
        return (
          `<button type="button" class="turnout-btn ${pos}" data-turnout-id="${ta.id}" ` +
          `style="left:${ta.xPct}%; top:${ta.yPct}%;" ${check.ok ? "" : "disabled"} ` +
          `title="${escapeHtml(titleText)}">` +
          `<span>${escapeHtml(ta.label)}:</span>` +
          `<span>${pos === "straight" ? "MAIN" : "DIV"}</span>` +
          `</button>`
        );
      }).join("");
      turnoutsEl.querySelectorAll("button[data-turnout-id]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          onToggleTurnout(btn.dataset.turnoutId);
        });
      });
    } else {
      turnoutsEl.innerHTML = "";
    }

    // Couplers
    const couplersEl = wrap.querySelector(".js-couplers");
    if (interactiveState && onToggleCoupler && !leftSignalGo) {
      const pairs = getAdjacentUnitPairs(interactiveState);
      couplersEl.innerHTML = pairs.map(function (pair) {
        const a = TRACK_NODES[pair.left];
        const b = TRACK_NODES[pair.right];
        const midX = (a.xPct + b.xPct) / 2 + 6.4;
        const midY = (a.yPct + b.yPct) / 2 + 13;
        const uLeft = interactiveState.occupants[pair.left];
        const uRight = interactiveState.occupants[pair.right];
        const t = pair.coupled
          ? `Click to uncouple ${uLeft} and ${uRight}`
          : `Click to couple ${uLeft} and ${uRight}`;
        return (
          `<button type="button" class="coupler-btn ${pair.coupled ? "coupled" : "uncoupled"}" ` +
          `data-left="${pair.left}" data-right="${pair.right}" ` +
          `style="left:${midX}%; top:${midY}%;" title="${escapeHtml(t)}">` +
          `${pair.coupled ? "⛓" : "✕"}</button>`
        );
      }).join("");
      couplersEl.querySelectorAll("button[data-left]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          onToggleCoupler(btn.dataset.left, btn.dataset.right);
        });
      });
    } else {
      couplersEl.innerHTML = "";
    }
  };
})(window.DSaver);
