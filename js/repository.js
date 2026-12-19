window.DSaver = window.DSaver || {};

(function (ns) {
  "use strict";

  const STORAGE_KEY = "d-saver-switch-puzzle:v1";

  function cloneData(val) {
    return JSON.parse(JSON.stringify(val));
  }

  function normalizeUnits(list) {
    return list.map(function (item) {
      return Object.assign({}, item, {
        imageUrl: ns.normalizeAssetUrl(item.imageUrl),
      });
    });
  }

  ns.getSeedState = function () {
    const seed = cloneData(ns.SEED_DATA);
    return {
      locomotives: normalizeUnits(seed.locomotives),
      freightCars: normalizeUnits(seed.freightCars),
      spottingLocations: seed.spottingLocations,
      sessions: seed.sessions,
      selectedSessionId: seed.defaultSessionId,
    };
  };

  ns.repository = {
    load: function () {
      const seed = ns.getSeedState();
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (!raw) return seed;
        const parsed = JSON.parse(raw);
        return {
          locomotives: Array.isArray(parsed.locomotives)
            ? normalizeUnits(parsed.locomotives)
            : seed.locomotives,
          freightCars: Array.isArray(parsed.freightCars)
            ? normalizeUnits(parsed.freightCars)
            : seed.freightCars,
          spottingLocations: seed.spottingLocations,
          sessions: Array.isArray(parsed.sessions) ? parsed.sessions : seed.sessions,
          selectedSessionId:
            typeof parsed.selectedSessionId === "number"
              ? parsed.selectedSessionId
              : seed.selectedSessionId,
        };
      } catch (e) {
        return seed;
      }
    },

    save: function (state) {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch (e) {
        // Ignore quota or private-mode errors
      }
    },

    resetToSeed: function () {
      try {
        window.localStorage.removeItem(STORAGE_KEY);
      } catch (e) {
        // Ignore
      }
      return ns.getSeedState();
    },
  };
})(window.DSaver);
