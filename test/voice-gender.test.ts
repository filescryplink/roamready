import assert from "node:assert/strict";
import { test } from "node:test";
import { mulawEncode, VoiceGenderDetector } from "../src/voice-gender";
import { buildTwiml } from "../src/twiml";
import { buildKnowledgePrompt, defaultKnowledgeState } from "../src/knowledge";

/** Base64 mu-law of a harmonic voiced tone at `hz` for `seconds`. */
function voicedTone(hz: number, seconds: number): string {
  const n = Math.floor(8000 * seconds);
  const bytes = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / 8000;
    const sample = 0.5 * Math.sin(2 * Math.PI * hz * t) +
      0.25 * Math.sin(2 * Math.PI * hz * 2 * t) +
      0.12 * Math.sin(2 * Math.PI * hz * 3 * t);
    bytes[i] = mulawEncode(sample);
  }
  return Buffer.from(bytes).toString("base64");
}

test("voice gender: male pitch detected as male, female as female", () => {
  const male = new VoiceGenderDetector();
  male.addBase64(voicedTone(110, 1));
  assert.equal(male.gender(), "male");
  assert.ok(male.decided);

  const female = new VoiceGenderDetector();
  female.addBase64(voicedTone(220, 1));
  assert.equal(female.gender(), "female");
  assert.ok(female.decided);
});

test("voice gender: silence and short audio stay unknown", () => {
  const silent = new VoiceGenderDetector();
  silent.addBase64(Buffer.alloc(8000, mulawEncode(0)).toString("base64"));
  assert.equal(silent.gender(), "unknown");

  const short = new VoiceGenderDetector();
  short.addBase64(voicedTone(110, 0.1));
  assert.equal(short.gender(), "unknown");
});

test("twiml forks caller audio for gender detection", () => {
  const twiml = buildTwiml(
    {
      publicWsUrl: "wss://roamready.example/relay",
      relayLanguage: "vi-VN",
      relayTtsProvider: "ElevenLabs",
      relayTranscriptionProvider: "Deepgram",
      welcomeGreeting: "Xin chào",
      relayVoice: "pNInz6obpgDQGcFmaJgB-v4",
    } as never,
    "wss://roamready.example/relay?call=CA1",
    "https://roamready.example/twiml/handoff",
    "wss://roamready.example/media-stream?call=CA1",
  );
  assert.match(twiml, /<Start><Stream url="wss:\/\/roamready\.example\/media-stream\?call=CA1" track="inbound_track" \/><\/Start>/);
  assert.match(twiml, /<Connect/);
});

test("prompt: detected caller gender drives anh/chị, never asks", () => {
  const state = defaultKnowledgeState();
  const male = buildKnowledgePrompt(state, "", "pNInz6obpgDQGcFmaJgB-v4", "male");
  assert.match(male, /detected as MALE: address the caller as "anh"/);
  assert.match(male, /NEVER ask the caller whether they are anh or chị/);
  const female = buildKnowledgePrompt(state, "", "cgSgspJ2msm6clMCkdW9-v4", "female");
  assert.match(female, /detected as FEMALE: address the caller as "chị"/);
});

test("english caller culture by dialing code", async () => {
  const { englishCallerCulture } = await import("../src/knowledge");
  assert.match(englishCallerCulture("+17473468686"), /United States/);
  assert.match(englishCallerCulture("+17822976262"), /Canada/);
  assert.match(englishCallerCulture("+442071234567"), /United Kingdom/);
  assert.match(englishCallerCulture("+61412345678"), /Australia/);
  assert.match(englishCallerCulture("+919876543210"), /India/);
});
