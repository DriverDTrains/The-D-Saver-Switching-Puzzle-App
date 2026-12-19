window.DSaver = window.DSaver || {};

(function (ns) {
  "use strict";

  const {
    NULL_LOCOMOTIVE,
    getCarColorCode,
    getNullCarForColor,
    isCarValue,
    isLocoValue,
    isNullCarCode,
  } = ns;

  function pickRandomDifferent(items, current, keyFn) {
    if (items.length <= 1) return items[0] || current;
    const currentKey = keyFn(current);
    const candidates = items.filter(function (item) {
      return keyFn(item) !== currentKey;
    });
    const pool = candidates.length > 0 ? candidates : items;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function shuffle(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  function isUnitInService(unit) {
    return !unit.inStorage && !unit.retired;
  }

  function computeDestinationsFromSpots(spots) {
    const destinations = [0, 0, 0, 0, 0, 0];
    for (let spotIdx = 1; spotIdx <= 9; spotIdx++) {
      const occ = spots[spotIdx];
      if (isCarValue(occ)) {
        const colorCode = getCarColorCode(occ);
        if (colorCode >= 1 && colorCode <= 6) {
          destinations[colorCode - 1] = spotIdx;
        }
      }
    }
    return destinations;
  }
  ns.computeDestinationsFromSpots = computeDestinationsFromSpots;

  ns.getSortedConsistCars = function (spots) {
    const cars = [];
    for (let spotIdx = 1; spotIdx <= 9; spotIdx++) {
      const occ = spots[spotIdx];
      if (isCarValue(occ)) cars.push(occ);
    }
    return cars;
  };

  ns.getConsistCarsWithLocations = function (inboundSpots, outboundSpots) {
    const result = [];
    for (let outSpot = 1; outSpot <= 9; outSpot++) {
      const occ = outboundSpots[outSpot];
      if (!isCarValue(occ)) continue;
      const colorCode = getCarColorCode(occ);
      let inSpot = 0;
      for (let s = 1; s <= 9; s++) {
        const inOcc = inboundSpots[s];
        if (isCarValue(inOcc) && getCarColorCode(inOcc) === colorCode) {
          inSpot = s;
          break;
        }
      }
      result.push({
        carCode: occ,
        colorCode: colorCode,
        inboundSpot: inSpot,
        outboundSpot: outSpot,
      });
    }
    return result;
  };

  function buildRandomSpotLayout(locoId, activeCarByColor, avoidDests) {
    let perm = [];
    for (let attempt = 0; attempt < 50; attempt++) {
      const candidate = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]).slice(0, 6);
      const pulledCount = candidate.filter(function (s) { return s <= 4; }).length;
      if (pulledCount >= 1 && pulledCount <= 4) {
        if (
          !avoidDests ||
          !candidate.every(function (s, idx) { return s === avoidDests[idx]; })
        ) {
          perm = candidate;
          break;
        }
      }
    }
    if (perm.length === 0) perm = [1, 2, 5, 6, 7, 9];

    const pulledRaw = perm
      .map(function (spot, idx) { return { colorCode: idx + 1, rawSpot: spot }; })
      .filter(function (item) { return item.rawSpot <= 4; })
      .sort(function (a, b) { return a.rawSpot - b.rawSpot; });

    const pulledCount = pulledRaw.length;
    const locoSpot = 4 - pulledCount;

    const spots = Array(10).fill(null);
    spots[locoSpot] = locoId;

    pulledRaw.forEach(function (item, rankIdx) {
      const finalSpot = locoSpot + 1 + rankIdx;
      const carCode = activeCarByColor.get(item.colorCode);
      if (carCode !== undefined) spots[finalSpot] = carCode;
    });

    perm.forEach(function (rawSpot, idx) {
      if (rawSpot > 4) {
        const carCode = activeCarByColor.get(idx + 1);
        if (carCode !== undefined) spots[rawSpot] = carCode;
      }
    });

    return spots;
  }

  function groupCars(freightCars) {
    const allCarsByColor = new Map();
    const activeCarsByColor = new Map();
    for (let i = 0; i < freightCars.length; i++) {
      const car = freightCars[i];
      const allList = allCarsByColor.get(car.colorCode) || [];
      allList.push(car);
      allCarsByColor.set(car.colorCode, allList);
      if (isUnitInService(car)) {
        const activeList = activeCarsByColor.get(car.colorCode) || [];
        activeList.push(car);
        activeCarsByColor.set(car.colorCode, activeList);
      }
    }
    return { allCarsByColor: allCarsByColor, activeCarsByColor: activeCarsByColor };
  }

  function getLocoPool(locomotives) {
    const activeLocos = locomotives.filter(isUnitInService);
    if (activeLocos.length > 0) return activeLocos;
    if (locomotives.length > 0) return locomotives;
    return [NULL_LOCOMOTIVE];
  }

  function generateInitialSession(locomotives, freightCars) {
    const locoPool = getLocoPool(locomotives);
    const chosenLoco = locoPool[Math.floor(Math.random() * locoPool.length)];
    const locoId = chosenLoco ? chosenLoco.id : NULL_LOCOMOTIVE.id;

    const grouped = groupCars(freightCars);
    const activeCarByColor = new Map();
    for (let colorCode = 1; colorCode <= 6; colorCode++) {
      const activePool = grouped.activeCarsByColor.get(colorCode) || [];
      const allPool = grouped.allCarsByColor.get(colorCode) || [];
      const nullCar = getNullCarForColor(colorCode);
      const pool =
        activePool.length > 0
          ? activePool
          : allPool.length > 0
            ? allPool
            : nullCar
              ? [nullCar]
              : [];
      if (pool.length > 0) {
        const chosenCar = pool[Math.floor(Math.random() * pool.length)];
        activeCarByColor.set(colorCode, chosenCar.code);
      }
    }

    const inboundSpots = buildRandomSpotLayout(locoId, activeCarByColor);
    const inboundDests = computeDestinationsFromSpots(inboundSpots);
    const outboundSpots = buildRandomSpotLayout(locoId, activeCarByColor, inboundDests);
    const outboundDests = computeDestinationsFromSpots(outboundSpots);

    return {
      id: 1,
      inbound: { date: null, locoId: locoId, destinations: inboundDests, spots: inboundSpots },
      outbound: { date: null, locoId: locoId, destinations: outboundDests, spots: outboundSpots },
    };
  }
  ns.generateInitialSession = generateInitialSession;

  ns.generateNextSession = function (previousSession, locomotives, freightCars) {
    if (!previousSession) return generateInitialSession(locomotives, freightCars);

    const prevOutSpots = previousSession.outbound.spots;
    const locoPool = getLocoPool(locomotives);
    const grouped = groupCars(freightCars);

    let nextLocoId = previousSession.outbound.locoId;
    const inboundSpots = Array(10).fill(null);

    for (let spot = 0; spot <= 9; spot++) {
      const prevOcc = prevOutSpots[spot];
      if (prevOcc === null || prevOcc === 0) {
        inboundSpots[spot] = null;
        continue;
      }

      if (spot <= 4) {
        if (isLocoValue(prevOcc)) {
          const currentLoco =
            locomotives.find(function (l) { return l.id === prevOcc; }) || locoPool[0];
          const chosenLoco = pickRandomDifferent(locoPool, currentLoco, function (l) { return l.id; });
          nextLocoId = chosenLoco.id;
          inboundSpots[spot] = chosenLoco.id;
        } else if (isCarValue(prevOcc)) {
          const colorCode = getCarColorCode(prevOcc);
          const allPool = grouped.allCarsByColor.get(colorCode) || [];
          const activePool = grouped.activeCarsByColor.get(colorCode) || [];
          const nullCar = getNullCarForColor(colorCode);
          const pool =
            activePool.length > 0
              ? activePool
              : allPool.length > 0
                ? allPool
                : nullCar
                  ? [nullCar]
                  : [];
          const currentCar = allPool.find(function (c) { return c.code === prevOcc; });
          const chosenCar = currentCar
            ? pickRandomDifferent(pool, currentCar, function (c) { return c.code; })
            : pool[Math.floor(Math.random() * pool.length)];
          inboundSpots[spot] = chosenCar ? chosenCar.code : prevOcc;
        }
      } else if (isCarValue(prevOcc)) {
        const colorCode = getCarColorCode(prevOcc);
        const prevCar = (grouped.allCarsByColor.get(colorCode) || []).find(function (c) {
          return c.code === prevOcc;
        });
        const activePool = grouped.activeCarsByColor.get(colorCode) || [];
        const shouldReplace =
          isNullCarCode(prevOcc) || (prevCar !== undefined && !isUnitInService(prevCar));
        if (shouldReplace && activePool.length > 0) {
          const replacement = activePool[Math.floor(Math.random() * activePool.length)];
          inboundSpots[spot] = replacement.code;
        } else {
          inboundSpots[spot] = prevOcc;
        }
      } else {
        inboundSpots[spot] = prevOcc;
      }
    }

    const activeCarByColor = new Map();
    for (let spot = 1; spot <= 9; spot++) {
      const occ = inboundSpots[spot];
      if (isCarValue(occ)) {
        activeCarByColor.set(getCarColorCode(occ), occ);
      }
    }

    const inboundDests = computeDestinationsFromSpots(inboundSpots);
    const outboundSpots = buildRandomSpotLayout(nextLocoId, activeCarByColor, inboundDests);

    return {
      id: previousSession.id + 1,
      inbound: {
        date: null,
        locoId: nextLocoId,
        destinations: inboundDests,
        spots: inboundSpots,
      },
      outbound: {
        date: null,
        locoId: nextLocoId,
        destinations: computeDestinationsFromSpots(outboundSpots),
        spots: outboundSpots,
      },
    };
  };
})(window.DSaver);
