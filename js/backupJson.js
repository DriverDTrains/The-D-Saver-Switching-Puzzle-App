window.DSaver = window.DSaver || {};

(function (ns) {
  "use strict";

  ns.cloneSessions = function (list) {
    return list.map(function (s) {
      return {
        id: s.id,
        inbound: Object.assign({}, s.inbound, {
          destinations: s.inbound.destinations.slice(),
          spots: s.inbound.spots.slice(),
        }),
        outbound: Object.assign({}, s.outbound, {
          destinations: s.outbound.destinations.slice(),
          spots: s.outbound.spots.slice(),
        }),
      };
    });
  };

  ns.cloneList = function (list) {
    return list.map(function (item) { return Object.assign({}, item); });
  };

  ns.exportCombinedJson = function (locomotives, freightCars, sessions) {
    const payload = {
      locomotives: locomotives,
      freightCars: freightCars,
      sessions: sessions,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `d-saver-rolling-stock-and-sessions-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  ns.parseBackupJson = function (rawText) {
    const parsed = JSON.parse(rawText);
    if (Array.isArray(parsed)) {
      const valid = parsed.length === 0 || (parsed[0] && parsed[0].inbound && parsed[0].outbound);
      if (!valid) return null;
      return {
        sessions: ns.cloneSessions(parsed),
        locomotives: null,
        freightCars: null,
        hasSessions: true,
        hasStock: false,
      };
    }
    if (!parsed || typeof parsed !== "object") return null;

    const hasSessionsKey = Array.isArray(parsed.sessions);
    const hasLocosKey = Array.isArray(parsed.locomotives);
    const hasCarsKey = Array.isArray(parsed.freightCars);

    let sessions = null;
    if (hasSessionsKey) {
      const list = parsed.sessions;
      if (list.length === 0 || (list[0] && list[0].inbound && list[0].outbound)) {
        sessions = ns.cloneSessions(list);
      } else {
        return null;
      }
    }

    let locomotives = null;
    let freightCars = null;
    if (hasLocosKey || hasCarsKey) {
      if (!hasLocosKey || !hasCarsKey) return null;
      const validLocos =
        parsed.locomotives.length === 0 ||
        (typeof parsed.locomotives[0].id === "string" && typeof parsed.locomotives[0].name === "string");
      const validCars =
        parsed.freightCars.length === 0 ||
        (typeof parsed.freightCars[0].code === "number" && typeof parsed.freightCars[0].colorCode === "number");
      if (!validLocos || !validCars) return null;
      locomotives = ns.cloneList(parsed.locomotives);
      freightCars = ns.cloneList(parsed.freightCars);
    }

    if (sessions === null && locomotives === null) return null;

    return {
      sessions: sessions,
      locomotives: locomotives,
      freightCars: freightCars,
      hasSessions: sessions !== null,
      hasStock: locomotives !== null && freightCars !== null,
    };
  };
})(window.DSaver);
