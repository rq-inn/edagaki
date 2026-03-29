const JSON_MIME_TYPE = "application/json";

function getCurrentDateStamp() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}${month}${day}`;
}

export function buildDatedGraphDataFilename() {
  return `${getCurrentDateStamp()}-branch-logic-sheet-data.json`;
}

function createHiddenFileInput() {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".json,application/json";
  input.className = "sr-only";
  return input;
}

export function downloadJsonFile(payload, filename = buildDatedGraphDataFilename()) {
  const jsonText = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonText], { type: JSON_MIME_TYPE });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function promptJsonFile() {
  return new Promise((resolve, reject) => {
    const input = createHiddenFileInput();
    let settled = false;
    let changeHandled = false;
    let focusTimerId = null;

    const cleanup = () => {
      window.removeEventListener("focus", handleWindowFocus);
      if (focusTimerId !== null) {
        window.clearTimeout(focusTimerId);
      }
      input.remove();
    };

    const finish = (callback) => {
      if (settled) {
        return;
      }

      settled = true;
      cleanup();
      callback();
    };

    const handleWindowFocus = () => {
      if (focusTimerId !== null) {
        window.clearTimeout(focusTimerId);
      }

      focusTimerId = window.setTimeout(() => {
        if (!settled && !changeHandled && (!input.files || input.files.length === 0)) {
          finish(() => resolve(null));
        }
      }, 300);
    };

    input.addEventListener("change", async () => {
      changeHandled = true;
      const [file] = Array.from(input.files ?? []);

      if (!file) {
        finish(() => resolve(null));
        return;
      }

      try {
        const text = await file.text();
        finish(() => resolve({ name: file.name, text }));
      } catch {
        finish(() => reject(new Error("JSON_READ_FAILED")));
      }
    });

    document.body.appendChild(input);
    window.addEventListener("focus", handleWindowFocus, { once: false });
    input.click();
  });
}

export function parseJsonFileContent(fileContent) {
  try {
    const normalizedContent = String(fileContent ?? "").replace(/^\uFEFF/, "");
    return JSON.parse(normalizedContent);
  } catch {
    throw new Error("JSON_INVALID");
  }
}
