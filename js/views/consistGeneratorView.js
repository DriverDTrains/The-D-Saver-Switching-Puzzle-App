window.DSaver = window.DSaver || {};

(function (ns) {
  "use strict";

  const {
    COLOR_PALETTE,
    NULL_FREIGHT_CARS,
    NULL_LOCOMOTIVE,
    escapeHtml,
    getCarColorCode,
    icon,
    isCarValue,
    isLocoValue,
    renderTrackBoard,
    spotsToOccupants,
  } = ns;

  ns.createConsistGeneratorView = function (callbacks) {
    return {
      render: function (root, ctx) {
        const latestSession = ctx.latestSession;
        const candidateSession = ctx.candidateSession;
        const locomotives = ctx.locomotives;
        const freightCars = ctx.freightCars;
        const spottingLocations = ctx.spottingLocations;

        if (!candidateSession) {
          root.innerHTML = '<div class="card">No candidate session ready.</div>';
          return;
        }

        const locoMap = new Map([[NULL_LOCOMOTIVE.id, NULL_LOCOMOTIVE]]);
        locomotives.forEach(function (l) { locoMap.set(l.id, l); });
        const carMap = new Map(NULL_FREIGHT_CARS.map(function (c) { return [c.code, c]; }));
        freightCars.forEach(function (c) { carMap.set(c.code, c); });
        const locMap = new Map(spottingLocations.map(function (s) { return [s.spot, s]; }));

        const slotCardsHtml = Array.from({ length: 10 }, function (_, spot) {
          const locName = (locMap.get(spot) && locMap.get(spot).name) || `Spot ${spot}`;
          const prevOcc = latestSession ? latestSession.outbound.spots[spot] : undefined;
          const nextOcc = candidateSession.inbound.spots[spot];
          const hasPrev = prevOcc !== undefined;
          const stayed = hasPrev && spot >= 5 && prevOcc === nextOcc && prevOcc !== null;

          let label = "Empty";
          let sub = "";
          let border = "#cbd5e1";
          let bg = "#f8fafc";

          if (isLocoValue(nextOcc)) {
            const loco = locoMap.get(nextOcc);
            label = `${nextOcc} · ${(loco && loco.name) || ""}`;
            sub = hasPrev ? "New Random Loco" : "Random Locomotive";
            border = "#1e293b";
            bg = "#eef2f7";
          } else if (isCarValue(nextOcc)) {
            const car = carMap.get(nextOcc);
            const pal = COLOR_PALETTE[getCarColorCode(nextOcc)];
            label = `#${nextOcc} · ${(car && car.name) || ""}`;
            sub = hasPrev ? (stayed ? "Stays on layout" : "Replaced (same color)") : "Random Car";
            border = (pal && pal.border) || "#64748b";
            bg = (pal && pal.bg) || "#f8fafc";
          }

          return (
            `<div style="border:1px solid ${border}; background:${bg}; border-radius:8px; padding:0.45rem 0.55rem; font-size:0.75rem;">` +
            `  <div style="display:flex; justify-content:space-between; font-weight:700; margin-bottom:2px;">` +
            `    <span>Spot ${spot} (${escapeHtml(locName)})</span>` +
            `    ${stayed ? icon("lock", 12, "color:#64748b;") : ""}` +
            `  </div>` +
            `  <div style="font-weight:600;">${escapeHtml(label)}</div>` +
            (sub ? `  <div style="font-size:0.7rem; color:var(--text-muted);">${escapeHtml(sub)}</div>` : "") +
            `</div>`
          );
        }).join("");

        root.innerHTML =
          `<div class="card">` +
          `  <div class="section-header">` +
          `    <div>` +
          `      <h2 class="section-title">${icon("dices", 18)} The Great Randomizer — 6-Car Switch List Generator</h2>` +
          `      <p style="margin:0.25rem 0 0; font-size:0.82rem; color:var(--text-muted);">` +
          (latestSession
            ? `Based on the Outbound end of Session #${latestSession.id}: cars spotted on layout spots 5–9 remain in place, while the locomotive and cars from spots 1–4 are replaced with different units of the same color family.`
            : `No historical operating sessions yet: generated a random consist with one locomotive and one freight car of each color placed randomly in allowable spotting locations.`) +
          `      </p>` +
          `    </div>` +
          `    <div style="display:flex; gap:0.5rem; flex-wrap:wrap;">` +
          `      <button type="button" class="btn" id="gen-reroll-btn">${icon("refresh", 15)} Roll New Puzzle</button>` +
          `      <button type="button" class="btn btn-success" id="gen-accept-btn">${icon("plusCircle", 15)} Add as Session #${candidateSession.id} &amp; Play</button>` +
          `    </div>` +
          `  </div>` +
          `  <h3 style="font-size:0.86rem; margin:0.5rem 0;">` +
          (latestSession
            ? `Inbound Transition (Session #${latestSession.id} Outbound ${icon("arrowRight", 13)} Session #${candidateSession.id} Inbound)`
            : `Initial Inbound Layout — Session #${candidateSession.id}`) +
          `  </h3>` +
          `  <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(185px, 1fr)); gap:0.5rem;">${slotCardsHtml}</div>` +
          `</div>` +
          `<div class="card">` +
          `  <div class="section-header">` +
          `    <h2 class="section-title">Generated Puzzle Preview — Session #${candidateSession.id}</h2>` +
          `    <div style="font-size:0.8rem; color:var(--text-muted);">` +
          `      Inbound Dests: <span class="mono">${candidateSession.inbound.destinations.join(" · ")}</span> &nbsp;|&nbsp; ` +
          `      Outbound Dests: <span class="mono">${candidateSession.outbound.destinations.join(" · ")}</span>` +
          `    </div>` +
          `  </div>` +
          `  <div style="display:flex; flex-direction:column; gap:0.85rem;">` +
          `    <div id="gen-inbound-board"></div>` +
          `    <div id="gen-outbound-board"></div>` +
          `  </div>` +
          `</div>`;

        renderTrackBoard(root.querySelector("#gen-inbound-board"), {
          title: `Session #${candidateSession.id} — Inbound (Start)`,
          occupants: spotsToOccupants(candidateSession.inbound.spots),
          locomotives: locomotives,
          freightCars: freightCars,
        });

        renderTrackBoard(root.querySelector("#gen-outbound-board"), {
          title: `Session #${candidateSession.id} — Outbound (Goal)`,
          occupants: spotsToOccupants(candidateSession.outbound.spots),
          locomotives: locomotives,
          freightCars: freightCars,
        });

        root.querySelector("#gen-reroll-btn").addEventListener("click", function () {
          callbacks.onReroll();
        });
        root.querySelector("#gen-accept-btn").addEventListener("click", function () {
          callbacks.onAcceptAndPlay(candidateSession);
        });
      },
    };
  };
})(window.DSaver);
