import { spawn } from "node:child_process";
import { access, cp, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { packager } from "@electron/packager";
import { flipFuses, FuseVersion, FuseV1Options } from "@electron/fuses";
import config from "./config.cjs";

const desktop = import.meta.dirname;
const client = resolve(desktop, "../client");
const renderer = join(desktop, "renderer");
const require = createRequire(import.meta.url);
const clientRequire = createRequire(join(client, "package.json"));
const { build, createServer } = await import(pathToFileURL(clientRequire.resolve("vite")).href);
const { name, version, productName, devDependencies } = require("./package.json");

// Set an explicit Vite filesystem root and disable reading .env in Desktop builds.
process.chdir(client);
const viteOptions = { root: client, envDir: false, envPrefix: [], mode: "desktop" };
async function buildRenderer() {
  await build({ ...viteOptions, build: { outDir: relative(client, renderer), emptyOutDir: true } });
  await Promise.all(["Assets", "ThirdParty", "Widgets", "Workers"].map(directory =>
    access(join(renderer, "cesium", directory)),
  ));
}

async function launch(dev) {
  const { default: electron } = await import("electron");
  const allowed = /^(path|systemroot|systemdrive|windir|temp|tmp|appdata|localappdata|userprofile|homedrive|homepath|programdata|programfiles(?:\(x86\))?)$/i;
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => allowed.test(key)));
  env.UAV_DESKTOP_BACKEND_URL = config.backendOrigin();
  if (dev) env.UAV_DESKTOP_DEV = "1";
  const server = dev ? await createServer({
    ...viteOptions,
    server: { host: "127.0.0.1", headers: { "Content-Security-Policy": config.contentPolicy(env.UAV_DESKTOP_BACKEND_URL, true) } },
  }) : null;
  try {
    await server?.listen();
    await new Promise((ok, fail) => {
      const child = spawn(electron, [desktop], { env, stdio: "inherit" });
      child.once("error", fail);
      child.once("exit", code => code === 0 ? ok() : fail(new Error("Electron exited: " + code)));
      const interrupt = () => child.kill();
      process.on("SIGINT", interrupt);
      process.on("SIGTERM", interrupt);
      child.once("close", () => {
        process.off("SIGINT", interrupt);
        process.off("SIGTERM", interrupt);
      });
    });
  } finally {
    await server?.close();
  }
}

async function packageWindows(cloud = false) {
  if (process.platform !== "win32" || !["x64", "arm64"].includes(process.arch)) {
    throw new Error("Packaging yêu cầu Windows x64 hoặc arm64.");
  }
  const origin = cloud ? config.backendOrigin(undefined, { cloud: true }) : undefined;
  const cloudFolder = cloud ? process.env.UAV_DESKTOP_CLOUD_OUTPUT ?? "cloud" : "cloud";
  if (!/^cloud(?:-[a-z0-9]+)*$/.test(cloudFolder)) {
    throw new Error("UAV_DESKTOP_CLOUD_OUTPUT phải là tên thư mục dạng cloud hoặc cloud-<tên>.");
  }
  await buildRenderer();
  const out = cloud ? join(desktop, "out", cloudFolder) : join(desktop, "out");
  await mkdir(out, { recursive: true });
  const staging = await mkdtemp(join(out, ".package-"));
  try {
    for (const file of ["main.cjs", "config.cjs", "preload.cjs", "renderer"]) {
      await cp(join(desktop, file), join(staging, file), { recursive: true });
    }
    await writeFile(join(staging, "package.json"), JSON.stringify({ name, productName, version, main: "main.cjs" }));
    if (origin) await writeFile(join(staging, "deployment-origin.json"), JSON.stringify({ origin }));
    const outputs = await packager({
      dir: staging, out, name: productName, platform: "win32", arch: process.arch,
      electronVersion: devDependencies.electron, asar: true, overwrite: true,
    });
    for (const output of outputs) {
      await flipFuses(join(output, productName + ".exe"), {
        version: FuseVersion.V1,
        [FuseV1Options.RunAsNode]: false,
        [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
        [FuseV1Options.OnlyLoadAppFromAsar]: true,
      });
    }
    console.log(outputs.join("\n"));
  } finally {
    if (dirname(resolve(staging)) === out) {
      await rm(staging, { recursive: true, force: true });
    }
  }
}

switch (process.argv[2]) {
  case "dev": await launch(true); break;
  case "build": await buildRenderer(); break;
  case "start": await launch(false); break;
  case "package": await packageWindows(); break;
  case "package:cloud": await packageWindows(true); break;
  default: throw new Error("Expected dev, build, start, or package.");
}
