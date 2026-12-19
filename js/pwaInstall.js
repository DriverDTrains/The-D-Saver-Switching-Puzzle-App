window.DSaver = window.DSaver || {};

(function (ns) {
  "use strict";

  const { icon } = ns;

  ns.initPWA = function () {
    // Only register Service Worker on http/https (browsers block SW on file://)
    if (
      "serviceWorker" in navigator &&
      (window.location.protocol === "https:" ||
        window.location.hostname === "localhost" ||
        window.location.hostname === "127.0.0.1")
    ) {
      window.addEventListener("load", function () {
        navigator.serviceWorker.register("./sw.js").catch(function () {
          // Safe to ignore in environments without SW support
        });
      });
    }

    const mount = document.getElementById("pwa-prompt-root");
    if (!mount) return;

    const isStandalone =
      (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
      window.navigator.standalone === true;
    if (isStandalone) return;

    const isIOS = /iphone|ipad|ipod/.test(window.navigator.userAgent.toLowerCase());
    let deferredPrompt = null;
    let dismissed = false;

    function renderPrompt() {
      if (dismissed || (!deferredPrompt && !isIOS)) {
        mount.innerHTML = "";
        return;
      }
      mount.innerHTML =
        `<div class="modal-backdrop" style="z-index:60; background:rgba(15,23,42,0.55);" id="pwa-backdrop">` +
        `  <div class="card modal-card" style="max-width:380px;" id="pwa-card">` +
        `    <div class="section-header" style="margin-bottom:0.55rem;">` +
        `      <h3 class="section-title" style="margin:0;"><img src="./assets/loco-icon.png" alt="" style="height:18px;" /> To Save D-Saver as a Web App</h3>` +
        `    </div>` +
        (deferredPrompt
          ? `<p style="margin:0 0 0.85rem; font-size:0.86rem; line-height:1.5; color:var(--text-muted);">Install <strong>The D-Saver</strong> to your device for quick launch and offline play.</p>` +
            `<div style="display:flex; gap:0.5rem;">` +
            `  <button type="button" class="btn btn-primary" style="flex:1;" id="pwa-install-btn">${icon("download", 15)} Install App</button>` +
            `  <button type="button" class="btn" id="pwa-close-btn">Close</button>` +
            `</div>`
          : `<p style="margin:0 0 0.85rem; font-size:0.86rem; line-height:1.5; color:var(--text-muted);">1. Tap the <strong>Share</strong> button in Safari.<br />2. Scroll down and tap <strong>Add to Home Screen</strong>.</p>` +
            `<button type="button" class="btn btn-primary" style="width:100%;" id="pwa-close-btn">Close</button>`) +
        `  </div>` +
        `</div>`;

      mount.querySelector("#pwa-backdrop").addEventListener("click", function () { dismissed = true; renderPrompt(); });
      mount.querySelector("#pwa-card").addEventListener("click", function (e) { e.stopPropagation(); });
      mount.querySelector("#pwa-close-btn").addEventListener("click", function () { dismissed = true; renderPrompt(); });
      const installBtn = mount.querySelector("#pwa-install-btn");
      if (installBtn) {
        installBtn.addEventListener("click", async function () {
          if (deferredPrompt) {
            await deferredPrompt.prompt();
            await deferredPrompt.userChoice;
            deferredPrompt = null;
          }
          dismissed = true;
          renderPrompt();
        });
      }
    }

    window.addEventListener("beforeinstallprompt", function (e) {
      e.preventDefault();
      deferredPrompt = e;
      renderPrompt();
    });

    window.addEventListener("appinstalled", function () {
      deferredPrompt = null;
      dismissed = true;
      renderPrompt();
    });

    // Render iOS instructions immediately if on iOS browser (skip on file://)
    if (isIOS && window.location.protocol !== "file:") {
      renderPrompt();
    }
  };
})(window.DSaver);
