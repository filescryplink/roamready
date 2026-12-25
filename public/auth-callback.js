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
  function fail(message, code) {
    if (status) status.textContent = message;
    setTimeout(function () {
      location.replace("/dashboard?login_error=" + (code || "1"));
    }, 1200);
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
    // Android app handoff: the Worker only ever returns the fixed
    // cv.roamready.app://auth deep link (success carries the
    // session token + the app's state; failure carries error).
    var androidLink = result.data && typeof result.data.androidDeepLink === "string" &&
      result.data.androidDeepLink.indexOf("cv.roamready.app://auth?") === 0
      ? result.data.androidDeepLink : "";
    if (androidLink) {
      if (status) status.textContent = "Login succeeded. Returning to the app…";
      location.replace(androidLink);
      return;
    }
    if (result.status === 200 && result.data && result.data.ok && result.data.token) {
      // Secondary copy only: the Worker also set an HttpOnly session
      // cookie, so a blocked/full sessionStorage cannot bounce this
      // successful login back to the Login gate.
      try { sessionStorage.setItem("roamreadyUserToken", result.data.token); } catch (err) {}
      if (status) status.textContent = "Login succeeded. Opening dashboard…";
      // Verify the new session before leaving this page. The real log
      // showed POST 200 followed by no dashboard/bootstrap request and
      // a silent return to Login (stale/bfcache dashboard). Bootstrap
      // here proves the cookie/Bearer session works, and ?login=ok
      // gives the dashboard a fresh URL + explicit success marker so
      // it cannot quietly reuse the pre-login guest page.
      return fetch("/api/bootstrap", {
        credentials: "same-origin",
        headers: { Authorization: "Bearer " + result.data.token },
      }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (res.status === 200 && data && data.signedIn) {
            location.replace("/dashboard?login=ok&v=20261214ag");
          } else {
            fail("Login succeeded, but the session was not saved. Please click Login again.", "session_not_saved");
          }
        });
      }).catch(function () {
        fail("Login succeeded, but the session could not be verified. Please click Login again.", "session_not_saved");
      });
    } else if (result.status === 403) {
      fail("This account has been disabled by the admin.", "disabled");
    } else {
      fail((result.data && result.data.error) || "Google sign-in failed. Returning to Login…");
    }
  }).catch(function () {
    fail("Google sign-in failed. Returning to Login…");
  });
})();
