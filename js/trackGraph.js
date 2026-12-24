window.DSaver = window.DSaver || {};

(function (ns) {
  "use strict";

  const { isLocoValue, isCarValue } = ns;

  ns.TRACK_NODES = {
    ML1: { id: "ML1", label: "West Lead", goalSpot: null, col: 0, row: "main", xPct: 14.2, yPct: 33.5 },
    M1: { id: "M1", label: "Main Spot 0", goalSpot: 0, col: 1, row: "main", xPct: 27.2, yPct: 33.5 },
    M2: { id: "M2", label: "Main Car 1", goalSpot: 1, col: 2, row: "main", xPct: 40.2, yPct: 33.5 },
    M3: { id: "M3", label: "Main Car 2", goalSpot: 2, col: 3, row: "main", xPct: 53.2, yPct: 33.5 },
    M4: { id: "M4", label: "Main Car 3", goalSpot: 3, col: 4, row: "main", xPct: 66.2, yPct: 33.5 },
    M5: { id: "M5", label: "Main Car 4", goalSpot: 4, col: 5, row: "main", xPct: 79.2, yPct: 33.5 },

    WX1: { id: "WX1", label: "West X-Over (Upper)", goalSpot: null, col: 1, row: "x-diag-upper", xPct: 27.2, yPct: 44.5, angleDeg: 11 },
    WX2: { id: "WX2", label: "West X-Over (Lower)", goalSpot: null, col: 2, row: "x-diag-lower", xPct: 40.2, yPct: 63.0, angleDeg: 11 },

    WH1: { id: "WH1", label: "Warehouse Approach", goalSpot: null, col: 2, row: "top-diag", xPct: 40.2, yPct: 23.0, angleDeg: -10 },
    T3: { id: "T3", label: "Warehouse Lead", goalSpot: null, col: 3, row: "top-diag", xPct: 53.2, yPct: 7.0, angleDeg: -9 },
    T4: { id: "T4", label: "Warehouse Door 1", goalSpot: 5, col: 4, row: "top", xPct: 66.2, yPct: -4.0 },
    T5: { id: "T5", label: "Warehouse Door 2", goalSpot: 6, col: 5, row: "top", xPct: 79.2, yPct: -4.0 },

    EX1: { id: "EX1", label: "East X-Over (Upper)", goalSpot: null, col: 3, row: "x-diag-upper", xPct: 53.2, yPct: 44.5, angleDeg: 11 },
    EX2: { id: "EX2", label: "East X-Over (Lower)", goalSpot: null, col: 4, row: "x-diag-lower", xPct: 66.2, yPct: 63.0, angleDeg: 11 },

    B0: { id: "B0", label: "Yard Spot 1", goalSpot: 7, col: 0, row: "bottom", xPct: 14.2, yPct: 73.0 },
    B1: { id: "B1", label: "Yard Spot 2", goalSpot: 8, col: 1, row: "bottom", xPct: 27.2, yPct: 73.0 },
    B2: { id: "B2", label: "Yard Lead West", goalSpot: null, col: 2, row: "bottom", xPct: 40.2, yPct: 73.0 },
    B3: { id: "B3", label: "Yard Mid", goalSpot: null, col: 3, row: "bottom", xPct: 53.2, yPct: 73.0 },
    B4: { id: "B4", label: "Yard Lead East", goalSpot: null, col: 4, row: "bottom", xPct: 66.2, yPct: 73.0 },
    B5: { id: "B5", label: "Loading Dock", goalSpot: 9, col: 5, row: "bottom", xPct: 79.2, yPct: 73.0 },
  };

  ns.GOAL_SPOT_TO_NODE = {
    0: "M1",
    1: "M2",
    2: "M3",
    3: "M4",
    4: "M5",
    5: "T4",
    6: "T5",
    7: "B0",
    8: "B1",
    9: "B5",
  };

  ns.CONFLICT_PAIRS = [
    ["M1", "WX1"],
    ["B2", "WX2"],
    ["M2", "WH1"],
    ["M3", "EX1"],
    ["B4", "EX2"],
  ];

  ns.TURNOUT_FOUL_NODES = {
    westMain: ["M1", "WX1"],
    westYard: ["B2", "WX2"],
    warehouseSpur: ["M2", "WH1"],
    eastMain: ["M3", "EX1"],
    eastYard: ["B4", "EX2"],
  };

  ns.COUPLE_TO_FINISH_MESSAGE =
    "All cars are in place! Couple the freight cars behind the locomotive to finish the puzzle.";

  function pairKey(a, b) {
    return ns.TRACK_NODES[a].col <= ns.TRACK_NODES[b].col ? `${a}|${b}` : `${b}|${a}`;
  }
  ns.pairKey = pairKey;

  function getNeighbor(node, dir, turnouts) {
    if (dir === "right") {
      switch (node) {
        case "ML1": return turnouts.westMain === "straight" ? "M1" : "WX1";
        case "M1": return turnouts.warehouseSpur === "straight" ? "M2" : "WH1";
        case "WX1": return "WX2";
        case "WX2": return turnouts.westYard === "diverging" ? "B3" : null;
        case "WH1": return "T3";
        case "T3": return "T4";
        case "T4": return "T5";
        case "T5": return null;
        case "M2": return turnouts.eastMain === "straight" ? "M3" : "EX1";
        case "M3": return "M4";
        case "M4": return "M5";
        case "M5": return null;
        case "EX1": return "EX2";
        case "EX2": return turnouts.eastYard === "diverging" ? "B5" : null;
        case "B0": return "B1";
        case "B1": return turnouts.westYard === "straight" ? "B2" : null;
        case "B2": return "B3";
        case "B3": return turnouts.eastYard === "straight" ? "B4" : null;
        case "B4": return "B5";
        case "B5": return null;
      }
    } else {
      switch (node) {
        case "ML1": return null;
        case "M1": return turnouts.westMain === "straight" ? "ML1" : null;
        case "WX1": return turnouts.westMain === "diverging" ? "ML1" : null;
        case "WX2": return "WX1";
        case "WH1": return turnouts.warehouseSpur === "diverging" ? "M1" : null;
        case "T3": return "WH1";
        case "T4": return "T3";
        case "T5": return "T4";
        case "M2": return turnouts.warehouseSpur === "straight" ? "M1" : null;
        case "M3": return turnouts.eastMain === "straight" ? "M2" : null;
        case "M4": return "M3";
        case "M5": return "M4";
        case "EX1": return turnouts.eastMain === "diverging" ? "M2" : null;
        case "EX2": return "EX1";
        case "B0": return null;
        case "B1": return "B0";
        case "B2": return turnouts.westYard === "straight" ? "B1" : null;
        case "B3": return turnouts.westYard === "straight" ? "B2" : "WX2";
        case "B4": return turnouts.eastYard === "straight" ? "B3" : null;
        case "B5": return turnouts.eastYard === "straight" ? "B4" : "EX2";
      }
    }
    return null;
  }
  ns.getNeighbor = getNeighbor;

  function isConflicting(node, occupants) {
    for (let i = 0; i < ns.CONFLICT_PAIRS.length; i++) {
      const a = ns.CONFLICT_PAIRS[i][0];
      const b = ns.CONFLICT_PAIRS[i][1];
      if (a === node && occupants[b]) return true;
      if (b === node && occupants[a]) return true;
    }
    return false;
  }
  ns.isConflicting = isConflicting;

  function checkSpotsMatch(occupants, targetSpots) {
    for (let spotIdx = 0; spotIdx <= 9; spotIdx++) {
      const target = targetSpots[spotIdx];
      const node = ns.GOAL_SPOT_TO_NODE[spotIdx];
      const actual = occupants[node];
      if (target === null || target === 0) {
        if (actual) return false;
      } else {
        if (actual !== String(target)) return false;
      }
    }
    const keys = Object.keys(occupants);
    for (let i = 0; i < keys.length; i++) {
      const nodeId = keys[i];
      if (occupants[nodeId] && ns.TRACK_NODES[nodeId].goalSpot === null) {
        return false;
      }
    }
    return true;
  }
  ns.checkSpotsMatch = checkSpotsMatch;

  function areMainlineCarsCoupled(occupants, coupledPairs) {
    const mainNodes = ["M1", "M2", "M3", "M4", "M5"];
    const locoIdx = mainNodes.findIndex(function (n) {
      return isLocoValue(occupants[n] || null);
    });
    if (locoIdx < 0) return false;
    const coupleSet = new Set(coupledPairs);
    for (let i = locoIdx; i < mainNodes.length - 1; i++) {
      const a = mainNodes[i];
      const b = mainNodes[i + 1];
      if (occupants[b]) {
        if (!occupants[a] || !coupleSet.has(pairKey(a, b))) {
          return false;
        }
      }
    }
    return true;
  }
  ns.areMainlineCarsCoupled = areMainlineCarsCoupled;

  function checkPuzzleSolved(occupants, targetSpots, coupledPairs) {
    if (!checkSpotsMatch(occupants, targetSpots)) return false;
    if (coupledPairs && !areMainlineCarsCoupled(occupants, coupledPairs)) return false;
    return true;
  }
  ns.checkPuzzleSolved = checkPuzzleSolved;

  function evaluateCompletion(occupants, coupledPairs, targetSpots, moveCount, fallbackMessage) {
    if (!checkSpotsMatch(occupants, targetSpots)) {
      return { solved: false, lastMessage: fallbackMessage };
    }
    if (!areMainlineCarsCoupled(occupants, coupledPairs)) {
      return { solved: false, lastMessage: ns.COUPLE_TO_FINISH_MESSAGE };
    }
    return {
      solved: true,
      lastMessage: `Puzzle solved in ${moveCount} moves!`,
    };
  }

  ns.createInitialPuzzleState = function (session) {
    const occupants = {};
    const turnouts = {
      westMain: "straight",
      westYard: "straight",
      warehouseSpur: "straight",
      eastMain: "straight",
      eastYard: "straight",
    };

    session.inbound.spots.forEach(function (occ, spotIdx) {
      if (occ === null || occ === 0) return;
      const node = ns.GOAL_SPOT_TO_NODE[spotIdx];
      if (node) occupants[node] = String(occ);
    });

    const coupledPairs = [];
    const mainNodes = ["M1", "M2", "M3", "M4", "M5"];
    const locoNode = mainNodes.find(function (n) {
      return isLocoValue(occupants[n] || null);
    });
    const locoIdx = locoNode ? mainNodes.indexOf(locoNode) : -1;
    for (let i = 0; i < mainNodes.length - 1; i++) {
      const a = mainNodes[i];
      const b = mainNodes[i + 1];
      if (occupants[a] && occupants[b] && locoIdx >= 0 && locoIdx <= i) {
        coupledPairs.push(pairKey(a, b));
      }
    }

    return {
      sessionId: session.id,
      occupants: occupants,
      coupledPairs: coupledPairs,
      turnouts: turnouts,
      moveCount: 0,
      lastMessage: "Ready to switch. Use turnouts, couplers, and Left/Right controls.",
      solved: checkPuzzleSolved(occupants, session.outbound.spots, coupledPairs),
    };
  };

  ns.findLocoNode = function (occupants) {
    const entries = Object.entries(occupants);
    for (let i = 0; i < entries.length; i++) {
      if (entries[i][1] && isLocoValue(entries[i][1])) return entries[i][0];
    }
    return null;
  };

  ns.getCoupledConsist = function (state) {
    const locoNode = ns.findLocoNode(state.occupants);
    if (!locoNode) return [];

    const coupleSet = new Set(state.coupledPairs);
    const visited = new Set([locoNode]);
    const queue = [locoNode];

    while (queue.length > 0) {
      const cur = queue.shift();
      const dirs = ["left", "right"];
      for (let i = 0; i < dirs.length; i++) {
        const nb = getNeighbor(cur, dirs[i], state.turnouts);
        if (nb && state.occupants[nb] && !visited.has(nb) && coupleSet.has(pairKey(cur, nb))) {
          visited.add(nb);
          queue.push(nb);
        }
      }
    }

    return Array.from(visited).sort(function (a, b) {
      return ns.TRACK_NODES[a].col - ns.TRACK_NODES[b].col;
    });
  };

  function turnoutLabel(id) {
    switch (id) {
      case "westMain": return "West Main Switch";
      case "westYard": return "West Yard Switch";
      case "warehouseSpur": return "Warehouse Spur Switch";
      case "eastMain": return "East Main Switch";
      case "eastYard": return "East Yard Switch";
    }
    return id;
  }

  ns.canToggleTurnout = function (state, turnoutId) {
    const foulNodes = ns.TURNOUT_FOUL_NODES[turnoutId] || [];
    for (let i = 0; i < foulNodes.length; i++) {
      const n = foulNodes[i];
      if (state.occupants[n]) {
        return {
          ok: false,
          reason: `Clear ${ns.TRACK_NODES[n].label} before throwing this turnout.`,
        };
      }
    }
    return { ok: true };
  };

  ns.toggleTurnout = function (state, turnoutId) {
    const check = ns.canToggleTurnout(state, turnoutId);
    if (!check.ok) {
      return Object.assign({}, state, { lastMessage: check.reason || "Turnout is fouled." });
    }
    const nextVal = state.turnouts[turnoutId] === "straight" ? "diverging" : "straight";
    const nextTurnouts = Object.assign({}, state.turnouts);
    nextTurnouts[turnoutId] = nextVal;
    return Object.assign({}, state, {
      turnouts: nextTurnouts,
      lastMessage: `${turnoutLabel(turnoutId)} lined ${nextVal === "straight" ? "Main (Straight)" : "Diverging"}.`,
    });
  };

  ns.toggleCoupler = function (state, leftNode, rightNode, targetOutboundSpots) {
    const key = pairKey(leftNode, rightNode);
    const exists = state.coupledPairs.includes(key);
    const nextCouples = exists
      ? state.coupledPairs.filter(function (p) { return p !== key; })
      : state.coupledPairs.concat([key]);

    const unitA = state.occupants[leftNode];
    const unitB = state.occupants[rightNode];
    const baseMessage = exists
      ? `Uncoupled ${unitA || leftNode} from ${unitB || rightNode}.`
      : `Coupled ${unitA || leftNode} to ${unitB || rightNode}.`;

    if (targetOutboundSpots) {
      const completion = evaluateCompletion(
        state.occupants,
        nextCouples,
        targetOutboundSpots,
        state.moveCount,
        baseMessage
      );
      return Object.assign({}, state, {
        coupledPairs: nextCouples,
        solved: completion.solved,
        lastMessage: completion.lastMessage,
      });
    }

    return Object.assign({}, state, {
      coupledPairs: nextCouples,
      lastMessage: baseMessage,
    });
  };

  const LOCO_COUPLER_OFFSET = {
    loco: 0,
    adjacentCar: 1,
    secondCar: 2,
    thirdCar: 3,
  };

  const LOCO_COUPLER_EMPTY_MESSAGE = {
    loco: "No adjacent car coupler at the locomotive to toggle.",
    adjacentCar: "No outer coupler on a car next to the locomotive to toggle.",
    secondCar: "No coupler between the 2nd and 3rd car from the locomotive to toggle.",
    thirdCar: "No coupler between the 3rd and 4th car from the locomotive to toggle.",
  };

  ns.toggleLocoCouplers = function (state, target, targetOutboundSpots) {
    const locoNode = ns.findLocoNode(state.occupants);
    if (!locoNode) {
      return {
        next: Object.assign({}, state, { lastMessage: "No locomotive found on layout." }),
        changed: false,
      };
    }

    const offset = LOCO_COUPLER_OFFSET[target] || 0;
    const findPairAtOffset = function (dir) {
      let inner = locoNode;
      for (let step = 0; step < offset; step++) {
        const nextNode = getNeighbor(inner, dir, state.turnouts);
        if (!nextNode || !state.occupants[nextNode]) return null;
        inner = nextNode;
      }
      const outer = getNeighbor(inner, dir, state.turnouts);
      if (!outer || !state.occupants[outer]) return null;
      return dir === "left" ? [outer, inner] : [inner, outer];
    };

    const pairsToToggle = [];
    const leftPair = findPairAtOffset("left");
    const rightPair = findPairAtOffset("right");
    if (leftPair) pairsToToggle.push(leftPair);
    if (rightPair) pairsToToggle.push(rightPair);

    if (pairsToToggle.length === 0) {
      return {
        next: Object.assign({}, state, {
          lastMessage: LOCO_COUPLER_EMPTY_MESSAGE[target] || LOCO_COUPLER_EMPTY_MESSAGE.loco,
        }),
        changed: false,
      };
    }

    let next = state;
    const messages = [];
    for (let i = 0; i < pairsToToggle.length; i++) {
      next = ns.toggleCoupler(next, pairsToToggle[i][0], pairsToToggle[i][1]);
      if (next.lastMessage) messages.push(next.lastMessage);
    }

    const combinedMessage = messages.join(" ");
    if (targetOutboundSpots) {
      const completion = evaluateCompletion(
        next.occupants,
        next.coupledPairs,
        targetOutboundSpots,
        next.moveCount,
        combinedMessage
      );
      return {
        next: Object.assign({}, next, {
          solved: completion.solved,
          lastMessage: completion.lastMessage,
        }),
        changed: true,
      };
    }

    return {
      next: Object.assign({}, next, { lastMessage: combinedMessage }),
      changed: true,
    };
  };

  ns.getAdjacentUnitPairs = function (state) {
    const pairs = [];
    const coupleSet = new Set(state.coupledPairs);
    const nodes = Object.keys(state.occupants);
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      if (!state.occupants[node]) continue;
      const right = getNeighbor(node, "right", state.turnouts);
      if (right && state.occupants[right]) {
        pairs.push({
          left: node,
          right: right,
          coupled: coupleSet.has(pairKey(node, right)),
        });
      }
    }
    return pairs;
  };

  ns.moveConsist = function (state, dir, targetOutboundSpots) {
    const consist = ns.getCoupledConsist(state);
    if (consist.length === 0) {
      return Object.assign({}, state, { lastMessage: "No locomotive found on layout." });
    }

    const ordered = dir === "right" ? consist.slice().reverse() : consist.slice();
    const consistSet = new Set(consist);
    const nextPos = new Map();

    for (let i = 0; i < ordered.length; i++) {
      const node = ordered[i];
      const dest = getNeighbor(node, dir, state.turnouts);
      if (!dest) {
        return Object.assign({}, state, {
          lastMessage:
            dir === "left"
              ? `Blocked on the left at ${ns.TRACK_NODES[node].label} (border, bumper, or switch against you).`
              : `Blocked on the right at ${ns.TRACK_NODES[node].label} (border, bumper, or switch against you).`,
        });
      }
      if (state.occupants[dest] && !consistSet.has(dest)) {
        return Object.assign({}, state, {
          lastMessage: `Path blocked by ${state.occupants[dest]} at ${ns.TRACK_NODES[dest].label}. Couple to it first or clear the track.`,
        });
      }
      const occupantsWithoutConsist = Object.assign({}, state.occupants);
      for (let j = 0; j < consist.length; j++) delete occupantsWithoutConsist[consist[j]];
      if (isConflicting(dest, occupantsWithoutConsist)) {
        return Object.assign({}, state, {
          lastMessage: `Turnout clearance fouled near ${ns.TRACK_NODES[dest].label}.`,
        });
      }
      nextPos.set(node, dest);
    }

    const nextOccupants = Object.assign({}, state.occupants);
    for (let i = 0; i < consist.length; i++) delete nextOccupants[consist[i]];
    for (let i = 0; i < consist.length; i++) {
      const c = consist[i];
      nextOccupants[nextPos.get(c)] = state.occupants[c];
    }

    const consistCoupleKeys = new Set();
    for (let i = 0; i < consist.length - 1; i++) {
      consistCoupleKeys.add(pairKey(consist[i], consist[i + 1]));
    }
    const nextCoupledPairs = state.coupledPairs.filter(function (k) {
      return !consistCoupleKeys.has(k);
    });
    for (let i = 0; i < consist.length - 1; i++) {
      nextCoupledPairs.push(pairKey(nextPos.get(consist[i]), nextPos.get(consist[i + 1])));
    }

    const nextMoveCount = state.moveCount + 1;
    const completion = evaluateCompletion(
      nextOccupants,
      nextCoupledPairs,
      targetOutboundSpots,
      nextMoveCount,
      `Moved ${consist.length} unit${consist.length > 1 ? "s" : ""} ${dir}.`
    );

    return Object.assign({}, state, {
      occupants: nextOccupants,
      coupledPairs: nextCoupledPairs,
      moveCount: nextMoveCount,
      solved: completion.solved,
      lastMessage: completion.lastMessage,
    });
  };

  ns.splitUnitId = function (unitId) {
    if (isLocoValue(unitId)) return { kind: "loco", id: unitId };
    const n = Number(unitId);
    if (isCarValue(n)) return { kind: "car", code: n };
    return { kind: "loco", id: unitId };
  };

  ns.spotsToOccupants = function (spots) {
    const map = {};
    spots.forEach(function (occ, idx) {
      if (occ !== null && occ !== 0) {
        const node = ns.GOAL_SPOT_TO_NODE[idx];
        if (node) map[node] = String(occ);
      }
    });
    return map;
  };
})(window.DSaver);
