import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";

if (Capacitor.getPlatform() === "android") {
  void App.addListener("appStateChange", ({ isActive }) => {
    window.dispatchEvent(new CustomEvent("uav:app-active", { detail: isActive }));
  });
  void App.addListener("backButton", ({ canGoBack }) => {
    if (canGoBack) window.history.back();
    else void App.minimizeApp();
  });
}
