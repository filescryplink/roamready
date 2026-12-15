"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const {
  sheetConfigured,
  normalizePrivateKey,
  buildServiceAccountJwt,
  sanitizeLeadRow,
  appendLeadToSheet,
} = require("../lib/sheet");

test("sheet: configured only when all three env vars exist", () => {
  assert.equal(sheetConfigured({}), false);
  assert.equal(
    sheetConfigured({
      GOOGLE_SHEETS_SPREADSHEET_ID: "sheet-id",
      GOOGLE_SERVICE_ACCOUNT_EMAIL: "svc@project.iam.gserviceaccount.com",
    }),
    false,
  );
  assert.equal(
    sheetConfigured({
      GOOGLE_SHEETS_SPREADSHEET_ID: "sheet-id",
      GOOGLE_SERVICE_ACCOUNT_EMAIL: "svc@project.iam.gserviceaccount.com",
      GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: "-----BEGIN PRIVATE KEY-----",
    }),
    true,
  );
});

test("sheet: lead row sanitizes email/questions and formats VN time", () => {
  const ok = sanitizeLeadRow({
    email: " Visitor@Company.com ",
    language: "vi",
    questions: [" Giá sao? ", "", "Dùng thử?", "Câu 3", "Câu 4"],
    createdAt: Date.UTC(2026, 11, 15, 1, 30, 0),
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.row[0], "visitor@company.com");
  assert.match(ok.row[1], /15\/12\/2026/);
  assert.match(ok.row[1], /08:30/);
  assert.deepEqual(ok.row.slice(2), ["vi", "Giá sao?", "Dùng thử?", "Câu 3"]);
  assert.equal(sanitizeLeadRow({ email: "bad" }).ok, false);
  assert.equal(sanitizeLeadRow(null).ok, false);
});

test("sheet: service account JWT is RS256 with sheets scope", () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  const pem = privateKey.export({ type: "pkcs8", format: "pem" });
  const env = {
    GOOGLE_SERVICE_ACCOUNT_EMAIL: "svc@project.iam.gserviceaccount.com",
    GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: pem.replace(/\n/g, "\\n"),
  };
  assert.equal(normalizePrivateKey(env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY), pem.trim());
  const jwt = buildServiceAccountJwt(env, 1_700_000_000);
  const [header, claims, signature] = jwt.split(".");
  assert.deepEqual(JSON.parse(Buffer.from(header, "base64url")), {
    alg: "RS256",
    typ: "JWT",
  });
  const payload = JSON.parse(Buffer.from(claims, "base64url"));
  assert.equal(payload.iss, env.GOOGLE_SERVICE_ACCOUNT_EMAIL);
  assert.match(payload.scope, /auth\/spreadsheets$/);
  const verifier = crypto.createVerify("RSA-SHA256");
  verifier.update(`${header}.${claims}`);
  assert.equal(verifier.verify(publicKey, Buffer.from(signature, "base64url")), true);
});

test("sheet: append exchanges token then appends one RAW row", async () => {
  const { privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const env = {
    GOOGLE_SHEETS_SPREADSHEET_ID: "sheet id/with chars",
    GOOGLE_SERVICE_ACCOUNT_EMAIL: "svc@project.iam.gserviceaccount.com",
    GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: privateKey.export({ type: "pkcs8", format: "pem" }),
  };
  const calls = [];
  const fakeFetch = async (url, options) => {
    calls.push({ url, options });
    if (url.includes("oauth2.googleapis.com")) {
      return { ok: true, json: async () => ({ access_token: "token-123" }) };
    }
    return { ok: true, json: async () => ({ updates: { updatedRows: 1 } }) };
  };
  const row = ["a@company.com", "15/12/2026 08:30:00", "vi", "q1", "", ""];
  assert.equal(await appendLeadToSheet(env, row, fakeFetch), true);
  assert.equal(calls.length, 2);
  assert.match(calls[1].url, /spreadsheets\/sheet%20id%2Fwith%20chars\/values\//);
  assert.match(calls[1].url, /valueInputOption=RAW/);
  assert.equal(calls[1].options.headers.Authorization, "Bearer token-123");
  assert.deepEqual(JSON.parse(calls[1].options.body), { values: [row] });
});

const { sanitizeUserRow } = require("../lib/sheet");
test("sheet: user row sanitizes email/name and flags admin", () => {
  const v = sanitizeUserRow({
    email: "  Breaths.Bale@Gmail.com ", name: "Brian Lee",
    createdAt: 1797300000000, lastLoginAt: 1797303600000,
    loginCount: 3, isAdmin: true, disabled: false,
  });
  assert.equal(v.ok, true);
  assert.equal(v.row[0], "breaths.bale@gmail.com");
  assert.equal(v.row[1], "Brian Lee");
  assert.equal(v.row[4], 3);
  assert.equal(v.row[5], "Admin");
  assert.equal(v.row[6], "Active");
  assert.equal(sanitizeUserRow({ email: "not-an-email" }).ok, false);
});
