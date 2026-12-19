window.DSaver = window.DSaver || {};

(function (ns) {
  "use strict";

  ns.COLOR_PALETTE = {
    1: { id: "red", name: "Red", bg: "#fef2f2", border: "#ef4444", text: "#b91c1c" },
    2: { id: "yellow", name: "Yellow", bg: "#fefce8", border: "#eab308", text: "#a16207" },
    3: { id: "green", name: "Green", bg: "#f0fdf4", border: "#22c55e", text: "#15803d" },
    4: { id: "blue", name: "Blue", bg: "#eff6ff", border: "#3b82f6", text: "#1d4ed8" },
    5: { id: "brown", name: "Brown", bg: "#efe0cf", border: "#9a5b25", text: "#6b3410" },
    6: { id: "black_white", name: "Black/White", bg: "#f1f5f9", border: "#475569", text: "#1e293b" },
  };

  ns.isLocoValue = function (val) {
    return typeof val === "string" && val.startsWith("L");
  };

  ns.isCarValue = function (val) {
    return typeof val === "number" && val > 0;
  };

  ns.getCarColorCode = function (carCode) {
    return Math.floor(carCode / 100);
  };

  ns.normalizeAssetUrl = function (url) {
    if (!url || typeof url !== "string") return "";
    if (url.startsWith("/assets/")) return "." + url;
    return url;
  };

  ns.NULL_LOCOMOTIVE = {
    id: "L0",
    number: 0,
    name: "Null L0",
    imageUrl: "./assets/rolling-stock/l0.png",
  };

  ns.NULL_FREIGHT_CARS = [
    { code: 100, colorCode: 1, colorId: "red", colorName: "Red", indexInColor: 0, name: "Null 100", imageUrl: "./assets/rolling-stock/car-100.png" },
    { code: 200, colorCode: 2, colorId: "yellow", colorName: "Yellow", indexInColor: 0, name: "Null 200", imageUrl: "./assets/rolling-stock/car-200.png" },
    { code: 300, colorCode: 3, colorId: "green", colorName: "Green", indexInColor: 0, name: "Null 300", imageUrl: "./assets/rolling-stock/car-300.png" },
    { code: 400, colorCode: 4, colorId: "blue", colorName: "Blue", indexInColor: 0, name: "Null 400", imageUrl: "./assets/rolling-stock/car-400.png" },
    { code: 500, colorCode: 5, colorId: "brown", colorName: "Brown", indexInColor: 0, name: "Null 500", imageUrl: "./assets/rolling-stock/car-500.png" },
    { code: 600, colorCode: 6, colorId: "black_white", colorName: "Black/White", indexInColor: 0, name: "Null 600", imageUrl: "./assets/rolling-stock/car-600.png" },
  ];

  ns.getNullCarForColor = function (colorCode) {
    return ns.NULL_FREIGHT_CARS.find(function (c) {
      return c.colorCode === colorCode;
    });
  };

  ns.isNullCarCode = function (carCode) {
    return ns.NULL_FREIGHT_CARS.some(function (c) {
      return c.code === carCode;
    });
  };

  ns.escapeHtml = function (str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  };
})(window.DSaver);
