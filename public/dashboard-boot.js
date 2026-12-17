"use strict";
/* Dashboard boot watchdog. If app.js is stale, blocked, or throws
   before bootstrap, do not leave a silent Login gate: show why. */
(function () {
  window.__roamreadyAppReady = false;
  function showBootError() {
    if (window.__roamreadyAppReady) return;
    document.body.classList.remove("auth-checking");
    document.body.classList.add("guest");
    var status = document.getElementById("gate-status");
    if (!status) return;
    status.hidden = false;
    status.textContent =
      "Dashboard could not load your session. Please reload this page or click Login again.";
  }
  window.addEventListener("error", function () {
    if (!window.__roamreadyAppReady) setTimeout(showBootError, 0);
  });
  setTimeout(showBootError, 8000);
})();
