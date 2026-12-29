import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { access, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const mobile = import.meta.dirname;
const android = join(mobile, "android");
const client = resolve(mobile, "../client");
const www = join(mobile, "www");
const command = process.argv[2];
const debug = command?.endsWith(":debug");

function backendOrigin(value) {
  const error = () => new Error("Đặt UAV_MOBILE_BACKEND_URL thành HTTPS origin. Debug cũng nhận http://127.0.0.1:3000 qua adb reverse.");
  let url;
  try {
    url = new URL(value ?? (debug ? "http://127.0.0.1:3000" : ""));
  } catch {
    throw error();
  }
  if ((!debug && ["localhost","127.0.0.1","[::1]"].includes(url.hostname)) ||
      url.username || url.password || url.pathname !== "/" || url.search || url.hash ||
      (url.protocol !== "https:" && !(debug && url.protocol === "http:" && url.hostname === "127.0.0.1"))) {
    throw error();
  }
  return url.origin;
}

function run(exe, args, cwd, env = process.env) {
  const result = spawnSync(exe, args, { cwd, env, stdio: "inherit", windowsHide: true });
  if (result.error || result.status !== 0) throw new Error("Lệnh công cụ Android không hoàn thành.");
}

function sdkRoot() {
  const fallback = process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, "Android", "Sdk");
  const sdk = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT ?? fallback;
  if (!sdk || !["android-37.0", "android-37"].some(platform =>
    existsSync(join(sdk, "platforms", platform, "android.jar")),
  )) {
    throw new Error("Thiếu Android SDK Platform 37.0. Cài qua SDK Manager và đặt ANDROID_HOME.");
  }
  return sdk;
}

async function buildRenderer(origin) {
  const clientRequire = createRequire(join(client, "package.json"));
  const { build } = await import(pathToFileURL(clientRequire.resolve("vite")).href);
  process.chdir(client);
  const policy = [
    "default-src 'none'", "script-src 'self' 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'", "font-src 'self' data:",
    "img-src 'self' data: blob: https://tile.openstreetmap.org",
    "connect-src 'self' " + origin + " " + origin.replace(/^http/, "ws") + " https://tile.openstreetmap.org",
    "worker-src 'self' blob:", "base-uri 'none'", "form-action 'none'",
  ].join("; ");
  await build({
    root: client, mode: "mobile", envDir: false, envPrefix: [],
    define: { __UAV_MOBILE_BACKEND__: JSON.stringify(origin) },
    plugins: [{
      name: "uav-mobile-shell",
      transformIndexHtml: {
        order: "pre",
        handler: () => [
          { tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: policy }, injectTo: "head-prepend" },
          { tag: "script", attrs: { src: "/@uav-mobile-bridge", type: "module" }, injectTo: "head" },
        ],
      },
      resolveId: id => id === "/@uav-mobile-bridge" ? join(mobile, "native-bridge.mjs") : null,
    }],
    build: { outDir: relative(client, www), emptyOutDir: true },
  });
  await Promise.all(["Assets", "ThirdParty", "Widgets", "Workers"].map(dir => access(join(www, "cesium", dir))));
  await writeFile(join(www, "mobile-build.json"), JSON.stringify({ backendOrigin: origin, debug }));
}

try {
  if (!["build", "build:debug", "sync", "sync:debug", "apk:debug"].includes(command)) {
    throw new Error("Lệnh Mobile không hợp lệ.");
  }
  const sdk = command === "apk:debug" ? sdkRoot() : undefined;
  await buildRenderer(backendOrigin(process.env.UAV_MOBILE_BACKEND_URL));
  if (!command.startsWith("build")) {
    run(process.execPath, [join(mobile, "node_modules", "@capacitor", "cli", "bin", "capacitor"), "sync", "android"], mobile);
  }
  if (sdk) {
    const env = { ...process.env, ANDROID_HOME: sdk };
    if (process.platform === "win32") {
      run("cmd.exe", ["/d", "/c", "gradlew.bat", "assembleDebug", "--max-workers=2", "--no-daemon"], android, env);
    } else {
      run("sh", ["./gradlew", "assembleDebug", "--max-workers=2", "--no-daemon"], android, env);
    }
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
