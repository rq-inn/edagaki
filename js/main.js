import { AppRouter } from "./app_router.js";
import { createLocalization } from "./core/localization.js";

const appRoot = document.getElementById("app");
const mobileUnsupportedRoot = document.getElementById("mobile-unsupported");

if (mobileUnsupportedRoot) {
  mobileUnsupportedRoot.hidden = true;
}
if (appRoot) {
  appRoot.hidden = false;
}

const localization = await createLocalization();
const router = new AppRouter(appRoot, localization);
router.start();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js").catch((error) => {
      console.error("Service worker registration failed:", error);
    });
  });
}
