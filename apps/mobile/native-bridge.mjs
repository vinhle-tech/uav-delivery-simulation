import { Capacitor, registerPlugin } from "@capacitor/core";
import { App } from "@capacitor/app";

if (Capacitor.getPlatform() === "android") {
  const vault = registerPlugin("UavSessionVault");
  window.uavNativeSession = Object.freeze({
    read: async () => (await vault.read()).value ?? null,
    write: async value => { await vault.write({ value }); },
    clear: async () => { await vault.clear(); },
  });
  void App.addListener("appStateChange", ({ isActive }) => {
    window.dispatchEvent(new CustomEvent("uav:app-active", { detail: isActive }));
  });
  void App.addListener("backButton", ({ canGoBack }) => {
    if (canGoBack) window.history.back();
    else void App.minimizeApp();
  });
}
