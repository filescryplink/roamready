import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

test("voice preview: pre-generated clips exist for every voice option", () => {
  const root = join(__dirname, "../..");
  for (const name of ["default","jessica","rachel","bella","amelia","antoni","adam","josh","vietnamese"]) {
    const file = join(root, "public/voices", name + ".mp3");
    assert.ok(existsSync(file), name + ".mp3 exists");
    assert.ok(statSync(file).size > 10_000, name + ".mp3 has audio");
  }
  const app = readFileSync(join(root, "public/app.js"), "utf8");
  assert.match(app, /VOICE_PREVIEWS/);
  assert.match(app, /playVoicePreview/);
  const html = readFileSync(join(root, "public/dashboard.html"), "utf8");
  assert.match(html, /system-voice-preview/);
  assert.match(html, /user-voice-preview/);
});
