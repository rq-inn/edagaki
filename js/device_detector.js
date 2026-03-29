export function isSmartphoneDevice(userAgent = navigator.userAgent || "", maxTouchPoints = navigator.maxTouchPoints || 0) {
  const normalizedAgent = String(userAgent).toLowerCase();
  const matchesPhoneAgent =
    /iphone|ipod|android.+mobile|windows phone|mobile safari|blackberry|opera mini/.test(normalizedAgent);
  const isSmallTouchDevice = window.innerWidth < 900 && maxTouchPoints > 0;
  return matchesPhoneAgent || isSmallTouchDevice;
}

export function detectDevice() {
  return isSmartphoneDevice() ? "mobile" : "pc";
}
