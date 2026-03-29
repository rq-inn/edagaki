import { createMobileApp } from "./mobile/mobile_app.js";
import { createPcApp } from "./pc/pc_app.js";
import { detectDevice } from "./device_detector.js";

export class AppRouter {
  constructor(rootElement, localization) {
    this.rootElement = rootElement;
    this.localization = localization;
    this.currentApp = null;
  }

  start() {
    if (this.currentApp && typeof this.currentApp.destroy === "function") {
      this.currentApp.destroy();
    }

    this.rootElement.innerHTML = "";
    const device = detectDevice();
    document.body.dataset.device = device;
    this.currentApp = device === "mobile"
      ? createMobileApp(this.rootElement, this.localization)
      : createPcApp(this.rootElement, this.localization);
  }
}
