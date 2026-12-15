"use strict";
/**
 * Google Sheets append for homepage popup chat email leads.
 *
 * Credentials live only in this Vercel project's env:
 *   GOOGLE_SHEETS_SPREADSHEET_ID     — the "RoamReady - Email khách
 *                                      chat" spreadsheet id
 *   GOOGLE_SERVICE_ACCOUNT_EMAIL     — service account shared as
 *                                      Editor on that spreadsheet
 *   GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY — its PEM private key
 * The Worker calls POST /api/chat-lead-sheet (shared-secret auth)
 * after storing a new lead; we mint a short-lived Google access
 * token from the service account (JWT bearer, RS256) and append one
 * row. Upstream error bodies are never relayed.
 */
const crypto = require("node:crypto");

const SHEET_RANGE = "'Email khách'!A:F";
const USERS_RANGE = "'Users'!A:G";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SHEETS_SCOPE = "https://www.googleapis.com/auth/spreadsheets";

function sheetConfigured(env) {
  return Boolean(
    env.GOOGLE_SHEETS_SPREADSHEET_ID &&
      env.GOOGLE_SERVICE_ACCOUNT_EMAIL &&
      env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY,
  );
}

function normalizePrivateKey(raw) {
  return String(raw || "").replace(/\\n/g, "\n").trim();
}

function base64url(input) {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function buildServiceAccountJwt(env, nowSec) {
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64url(
    JSON.stringify({
      iss: env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
      scope: SHEETS_SCOPE,
      aud: TOKEN_URL,
      iat: nowSec,
      exp: nowSec + 3600,
    }),
  );
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  const signature = signer
    .sign(normalizePrivateKey(env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY))
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return `${header}.${claims}.${signature}`;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Validate a lead payload and build the spreadsheet row. */
function sanitizeLeadRow(input) {
  if (!input || typeof input !== "object") return { ok: false };
  const email = typeof input.email === "string"
    ? input.email.trim().toLowerCase()
    : "";
  if (!EMAIL_RE.test(email) || email.length > 254) return { ok: false };
  const language = typeof input.language === "string"
    ? input.language.slice(0, 10)
    : "";
  const questions = Array.isArray(input.questions)
    ? input.questions
        .filter((q) => typeof q === "string")
        .map((q) => q.trim().slice(0, 300))
        .filter(Boolean)
        .slice(0, 3)
    : [];
  const createdAt =
    typeof input.createdAt === "number" && Number.isFinite(input.createdAt)
      ? input.createdAt
      : Date.now();
  const vnTime = new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date(createdAt));
  return {
    ok: true,
    row: [email, vnTime, language, questions[0] || "", questions[1] || "", questions[2] || ""],
  };
}

function vnTime(ms) {
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  }).format(new Date(ms));
}

/** Validate a dashboard user payload and build the Users sheet row. */
function sanitizeUserRow(input) {
  if (!input || typeof input !== "object") return { ok: false };
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  if (!EMAIL_RE.test(email) || email.length > 254) return { ok: false };
  const name = typeof input.name === "string" ? input.name.trim().slice(0, 120) : "";
  const createdAt = Number.isFinite(input.createdAt) ? input.createdAt : Date.now();
  const lastLoginAt = Number.isFinite(input.lastLoginAt) ? input.lastLoginAt : createdAt;
  const loginCount = Math.max(1, Math.min(100000, Math.floor(Number(input.loginCount) || 1)));
  return {
    ok: true,
    row: [email, name, vnTime(createdAt), vnTime(lastLoginAt), loginCount,
      input.isAdmin === true ? "Admin" : "", input.disabled === true ? "Disabled" : "Active"],
  };
}

async function appendRowToSheet(env, row, sheetRange, fetchImpl = fetch) {
  const jwt = buildServiceAccountJwt(env, Math.floor(Date.now() / 1000));
  const tokenRes = await fetchImpl(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }).toString(),
    signal: AbortSignal.timeout(10000),
  });
  if (!tokenRes.ok) throw new Error("google token exchange failed");
  const tokenData = await tokenRes.json().catch(() => null);
  const accessToken = tokenData && tokenData.access_token;
  if (!accessToken) throw new Error("google token exchange failed");

  const spreadsheetId = encodeURIComponent(env.GOOGLE_SHEETS_SPREADSHEET_ID);
  const range = encodeURIComponent(sheetRange);
  const appendRes = await fetchImpl(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ values: [row] }),
      signal: AbortSignal.timeout(10000),
    },
  );
  if (!appendRes.ok) throw new Error("google sheets append failed");
  return true;
}

async function appendLeadToSheet(env, row, fetchImpl = fetch) {
  return appendRowToSheet(env, row, SHEET_RANGE, fetchImpl);
}

async function appendUserToSheet(env, row, fetchImpl = fetch) {
  return appendRowToSheet(env, row, USERS_RANGE, fetchImpl);
}

module.exports = {
  SHEET_RANGE,
  USERS_RANGE,
  sheetConfigured,
  normalizePrivateKey,
  buildServiceAccountJwt,
  sanitizeLeadRow,
  sanitizeUserRow,
  appendLeadToSheet,
  appendUserToSheet,
};
