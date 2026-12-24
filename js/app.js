window.DSaver = window.DSaver || {};

(function (ns) {
  "use strict";

  const {
    generateNextSession,
    getCarColorCode,
    icon,
    isCarValue,
    isLocoValue,
    repository,
  } = ns;

  function boot() {
    let workspace = repository.load();
    let activeTab = "puzzle"; // puzzle | sessions | generator | stock
    const getLatest = function () {
      return workspace.sessions[workspace.sessions.length - 1] || null;
    };
    let candidateSession = generateNextSession(
      getLatest(),
      workspace.locomotives,
      workspace.freightCars
    );

    const navEl = document.getElementById("nav-tabs");
    const mainEl = document.getElementById("main-content");
    ns.getActiveTab = function () { return activeTab; };

    function persist() {
      repository.save(workspace);
    }

    function rerollCandidate() {
      candidateSession = generateNextSession(
        getLatest(),
        workspace.locomotives,
        workspace.freightCars
      );
    }

    function getSelectedSession() {
      return (
        workspace.sessions.find(function (s) { return s.id === workspace.selectedSessionId; }) ||
        getLatest() ||
        undefined
      );
    }

    const switchPuzzleView = ns.createSwitchPuzzleView({
      onSelectSession: function (id) {
        workspace = Object.assign({}, workspace, { selectedSessionId: id });
        persist();
        render();
      },
      onUpdateSessionDate: function (id, phase, date) {
        workspace = Object.assign({}, workspace, {
          sessions: workspace.sessions.map(function (s) {
            if (s.id !== id) return s;
            const next = Object.assign({}, s);
            next[phase] = Object.assign({}, s[phase], { date: date });
            return next;
          }),
        });
        persist();
        render();
      },
      onUpdateSessionConsist: function (id, nextLocoId, carsByColor) {
        const remapSpots = function (spots) {
          return spots.map(function (occ) {
            if (isLocoValue(occ)) return nextLocoId;
            if (isCarValue(occ)) {
              const cc = getCarColorCode(occ);
              return carsByColor[cc] !== undefined ? carsByColor[cc] : occ;
            }
            return occ;
          });
        };
        const nextSessions = workspace.sessions.map(function (s) {
          if (s.id !== id) return s;
          return {
            id: s.id,
            inbound: Object.assign({}, s.inbound, { locoId: nextLocoId, spots: remapSpots(s.inbound.spots) }),
            outbound: Object.assign({}, s.outbound, { locoId: nextLocoId, spots: remapSpots(s.outbound.spots) }),
          };
        });
        workspace = Object.assign({}, workspace, { sessions: nextSessions });
        const latest = getLatest();
        if (latest && latest.id === id) rerollCandidate();
        persist();
        render();
      },
      onQuickGenerateNext: function () {
        const generated = generateNextSession(getLatest(), workspace.locomotives, workspace.freightCars);
        acceptNewSession(generated);
      },
      onSwitchTab: function (tab) {
        activeTab = tab;
        render();
      },
    });

    function acceptNewSession(newSession) {
      workspace = Object.assign({}, workspace, {
        sessions: workspace.sessions.concat([newSession]),
        selectedSessionId: newSession.id,
      });
      candidateSession = generateNextSession(newSession, workspace.locomotives, workspace.freightCars);
      activeTab = "puzzle";
      persist();
      render();
    }

    const sessionsView = ns.createOperatingSessionsView({
      onSelectAndOpenSession: function (id) {
        workspace = Object.assign({}, workspace, { selectedSessionId: id });
        activeTab = "puzzle";
        persist();
        render();
      },
      onSaveSessions: function (nextSessions, nextStock) {
        const nextLocos = nextStock ? nextStock.locomotives : workspace.locomotives;
        const nextCars = nextStock ? nextStock.freightCars : workspace.freightCars;
        const stillExists = nextSessions.some(function (s) { return s.id === workspace.selectedSessionId; });
        const nextSelectedId = stillExists
          ? workspace.selectedSessionId
          : (nextSessions[nextSessions.length - 1] ? nextSessions[nextSessions.length - 1].id : 0);
        workspace = Object.assign({}, workspace, {
          locomotives: nextLocos,
          freightCars: nextCars,
          sessions: nextSessions,
          selectedSessionId: nextSelectedId,
        });
        rerollCandidate();
        persist();
        render();
      },
      onResetAll: function (variant) {
        workspace = repository.resetToSeed(variant);
        rerollCandidate();
        render();
      },
    });

    const generatorView = ns.createConsistGeneratorView({
      onReroll: function () {
        rerollCandidate();
        render();
      },
      onAcceptAndPlay: acceptNewSession,
    });

    const stockView = ns.createRollingStockView({
      onAddLocomotive: function (loco) {
        const hadLocos = workspace.locomotives.length > 0;
        workspace = Object.assign({}, workspace, { locomotives: workspace.locomotives.concat([loco]) });
        if (!hadLocos) rerollCandidate();
        persist();
        render();
      },
      onAddFreightCar: function (car) {
        const hadActiveColor = workspace.freightCars.some(function (c) {
          return c.colorCode === car.colorCode && !c.inStorage && !c.retired;
        });
        workspace = Object.assign({}, workspace, { freightCars: workspace.freightCars.concat([car]) });
        if (!hadActiveColor) rerollCandidate();
        persist();
        render();
      },
      onSaveRollingStock: function (nextLocos, nextCars, nextSessions) {
        const updatedSessions = nextSessions || workspace.sessions;
        const stillExists = updatedSessions.some(function (s) { return s.id === workspace.selectedSessionId; });
        const nextSelectedId = stillExists
          ? workspace.selectedSessionId
          : (updatedSessions[updatedSessions.length - 1] ? updatedSessions[updatedSessions.length - 1].id : 0);
        workspace = Object.assign({}, workspace, {
          locomotives: nextLocos,
          freightCars: nextCars,
          sessions: updatedSessions,
          selectedSessionId: nextSelectedId,
        });
        rerollCandidate();
        persist();
        render();
      },
      onDeleteAllRollingStock: function () {
        workspace = Object.assign({}, workspace, {
          locomotives: [],
          freightCars: [],
          sessions: [],
          selectedSessionId: 0,
        });
        candidateSession = generateNextSession(null, [], []);
        persist();
        render();
      },
    });

    function render() {
      const tabs = [
        { id: "puzzle", label: "Switch Puzzle", iconName: "layoutGrid" },
        { id: "sessions", label: `Operating Sessions (${workspace.sessions.length})`, iconName: "history" },
        { id: "generator", label: "Consist Generator", iconName: "dices" },
        { id: "stock", label: "Rolling Stock", iconName: "trainFront" },
      ];

      navEl.innerHTML = tabs.map(function (t) {
        return `<button type="button" class="nav-tab ${activeTab === t.id ? "active" : ""}" data-tab="${t.id}">${icon(t.iconName, 16)} ${t.label}</button>`;
      }).join("");
      navEl.querySelectorAll("button[data-tab]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          activeTab = btn.dataset.tab;
          render();
        });
      });

      if (activeTab === "puzzle") {
        switchPuzzleView.render(mainEl, {
          isActive: true,
          session: getSelectedSession(),
          allSessions: workspace.sessions,
          locomotives: workspace.locomotives,
          freightCars: workspace.freightCars,
          spottingLocations: workspace.spottingLocations,
        });
      } else if (activeTab === "sessions") {
        sessionsView.render(mainEl, {
          isActive: true,
          sessions: workspace.sessions,
          selectedSessionId: workspace.selectedSessionId,
          pendingNextSession: candidateSession,
          locomotives: workspace.locomotives,
          freightCars: workspace.freightCars,
        });
      } else if (activeTab === "generator") {
        generatorView.render(mainEl, {
          isActive: true,
          latestSession: getLatest(),
          candidateSession: candidateSession,
          locomotives: workspace.locomotives,
          freightCars: workspace.freightCars,
          spottingLocations: workspace.spottingLocations,
        });
      } else if (activeTab === "stock") {
        stockView.render(mainEl, {
          isActive: true,
          locomotives: workspace.locomotives,
          freightCars: workspace.freightCars,
          sessions: workspace.sessions,
        });
      }
    }

    ns.initPWA();
    render();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})(window.DSaver);
