"use strict";
/* Google OAuth redirect callback. The id_token arrives in the URL
   fragment; read it, clear the fragment from the address bar and
   history immediately, then POST it once for server verification
   (state + nonce cookies are checked by the Worker). */
(function () {
  var status = document.getElementById("callback-status");
  var params = new URLSearchParams(location.hash.replace(/^#/, ""));
  var credential = params.get("id_token") || "";
  var state = params.get("state") || "";
  var error = params.get("error") || "";
  history.replaceState(null, "", "/auth/google/callback");
  function fail(message) {
    if (status) status.textContent = message;
    setTimeout(function () { location.replace("/dashboard?login_error=1"); }, 1200);
  }
  if (error || !credential || !state) {
    fail("Google sign-in was cancelled. Returning to Login…");
    return;
  }
  fetch("/api/auth/google/redirect", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({ credential: credential, state: state }),
  }).then(function (res) {
    return res.json().then(function (data) { return { status: res.status, data: data }; });
  }).then(function (result) {
    if (result.status === 200 && result.data && result.data.ok && result.data.token) {
      try { sessionStorage.setItem("roamreadyUserToken", result.data.token); } catch (err) {}
      location.replace("/dashboard");
    } else if (result.status === 403) {
      fail("This account has been disabled by the admin.");
    } else {
      fail((result.data && result.data.error) || "Google sign-in failed. Returning to Login…");
    }
  }).catch(function () {
    fail("Google sign-in failed. Returning to Login…");
  });
})();
