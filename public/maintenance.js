"use strict";
fetch("/api/bootstrap").then(function (r) { return r.json(); }).then(function (data) {
  if (data && data.maintenance && data.maintenance.message) {
    document.getElementById("maintenance-message").textContent = data.maintenance.message;
  }
  if (data && ((data.maintenance && !data.maintenance.enabled) || data.isAdmin)) {
    location.replace("/dashboard");
  }
}).catch(function () {});
