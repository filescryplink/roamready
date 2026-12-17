import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import { test } from "node:test";

function pngSize(buf: Buffer): [number, number] {
  assert.equal(buf.subarray(1, 4).toString(), "PNG");
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
}

test("PWA manifest: standard light icons for Android + iPhone", async () => {
  const manifest = JSON.parse(await readFile("public/manifest.webmanifest", "utf8"));
  assert.equal(manifest.short_name, "RoamReady");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.start_url, "/dashboard");
  assert.equal(manifest.theme_color, "#081120");
  // No orientation lock / navigation extras (Lee, 16/12/2026).
  assert.equal(manifest.orientation, undefined);
  assert.equal(manifest.shortcuts, undefined);
  const byPurpose = Object.fromEntries(
    manifest.icons.map((i: any) => [i.sizes + ":" + i.purpose, i.src.split("?")[0]]));
  assert.equal(byPurpose["192x192:any"], "/icons/icon-192.png");
  assert.equal(byPurpose["512x512:any"], "/icons/icon-512.png");
  assert.equal(byPurpose["512x512:maskable"], "/icons/maskable-512.png");
  const expected: Array<[string, number]> = [
    ["public/icons/icon-192.png", 192],
    ["public/icons/icon-512.png", 512],
    ["public/icons/maskable-512.png", 512],
    ["public/icons/apple-touch-icon.png", 180],
  ];
  let total = 0;
  for (const [path, size] of expected) {
    const buf = await readFile(path);
    assert.deepEqual(pngSize(buf), [size, size], path);
    total += (await stat(path)).size;
    assert.ok(buf.length < 16_384, path + " stays light");
  }
  assert.ok(total < 32_768, "all mobile icons together under 32 KB");
  for (const page of ["public/index.html", "public/dashboard.html"]) {
    const html = await readFile(page, "utf8");
    assert.match(html, /rel="manifest" href="\/manifest\.webmanifest"/, page);
    assert.match(html, /name="theme-color" content="#081120"/, page);
    assert.match(html, /rel="apple-touch-icon" sizes="180x180" href="\/icons\/apple-touch-icon\.png/, page);
    assert.match(html, /name="apple-mobile-web-app-title" content="RoamReady"/, page);
  }
});
