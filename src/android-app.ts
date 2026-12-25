/**
 * Android app update manifest, served publicly at
 * GET /api/app/version so the installed app can check for a
 * newer build and update in-app.
 *
 * To publish a release: upload the APK, set `apkUrl` below to
 * its download link (the ONLY place that needs editing), bump
 * versionCode/versionName/updatedAt, then deploy the Worker.
 * An empty apkUrl means "no downloadable update published yet";
 * the app must treat that as up-to-date / not downloadable.
 */
export const ANDROID_APP_VERSION = {
  ok: true,
  versionCode: 7,
  versionName: "0.2.4",
  apkUrl:
    "https://drive.google.com/uc?id=17zAoArCKUIPp3oXN3lv73t5EEKtI042T&export=download",
  notes: "Sidebar trái, lịch sử gọi, cập nhật ngay trong app, nhật ký lỗi.",
  updatedAt: "2026-12-24",
} as const;
