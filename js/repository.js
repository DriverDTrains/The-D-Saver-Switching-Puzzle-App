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

  const DEFAULT_SPOTTING_LOCATIONS = [
    { spot: 0, code: "L1", name: "Locomotive", area: "Mainline" },
    { spot: 1, code: "1", name: "Car 1", area: "Mainline" },
    { spot: 2, code: "2", name: "Car 2", area: "Mainline" },
    { spot: 3, code: "3", name: "Car 3", area: "Mainline" },
    { spot: 4, code: "4", name: "Car 4", area: "Mainline" },
    { spot: 5, code: "5", name: "Warehouse Door 1", area: "Warehouse Spur" },
    { spot: 6, code: "6", name: "Warehouse Door 2", area: "Warehouse Spur" },
    { spot: 7, code: "7", name: "Yard Spot 1", area: "Yard Siding" },
    { spot: 8, code: "8", name: "Yard Spot 2", area: "Yard Siding" },
    { spot: 9, code: "9", name: "Loading Dock", area: "Loading Dock" },
  ];

  ns.DEFAULT_SPOTTING_LOCATIONS = DEFAULT_SPOTTING_LOCATIONS;

  ns.getSeedState = function (variant) {
    const source = variant === "driverD" && ns.SEED_DATA_DRIVER_D
      ? ns.SEED_DATA_DRIVER_D
      : ns.SEED_DATA;
    const seed = cloneData(source);
    const spottingLocations = Array.isArray(seed.spottingLocations) && seed.spottingLocations.length > 0
      ? seed.spottingLocations
      : cloneData(DEFAULT_SPOTTING_LOCATIONS);
    return {
      locomotives: normalizeUnits(seed.locomotives),
      freightCars: normalizeUnits(seed.freightCars),
      spottingLocations: spottingLocations,
      sessions: seed.sessions,
      selectedSessionId: seed.defaultSessionId,
    };
  };

  ns.repository = {
    load: function () {
      const seed = ns.getSeedState("default");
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

    resetToSeed: function (variant) {
      try {
        window.localStorage.removeItem(STORAGE_KEY);
      } catch (e) {
        // Ignore
      }
      return ns.getSeedState(variant || "default");
    },
  };
})(window.DSaver);
