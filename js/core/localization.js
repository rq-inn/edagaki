import { parseCsv } from "./csv.js";

const LANGUAGE_FILE = "./data/language.csv";
const MESSAGE_FILE = "./data/message.csv";
const DEFAULT_LANGUAGE_NUMBER = "1";

function resolveInitialLanguageNumber(languageRows) {
  const browserLanguage = String(navigator.language || navigator.userLanguage || "").toLowerCase();
  const hasNumber = (number) => languageRows.some((row) => row.Number === number);
  if (browserLanguage.startsWith("ja")) {
    return hasNumber("2") ? "2" : DEFAULT_LANGUAGE_NUMBER;
  }

  if (browserLanguage.startsWith("zh-tw") || browserLanguage.startsWith("zh-hk")) {
    return hasNumber("3") ? "3" : DEFAULT_LANGUAGE_NUMBER;
  }

  if (browserLanguage.startsWith("zh-cn") || browserLanguage.startsWith("zh-sg")) {
    return hasNumber("3") ? "3" : DEFAULT_LANGUAGE_NUMBER;
  }

  return hasNumber("1") ? "1" : DEFAULT_LANGUAGE_NUMBER;
}

function formatTemplate(template, params = {}) {
  return String(template ?? "").replace(/\{(\w+)\}/g, (_, key) => params[key] ?? "");
}

export async function createLocalization() {
  const [languageResponse, messageResponse] = await Promise.all([fetch(LANGUAGE_FILE), fetch(MESSAGE_FILE)]);
  const [languageCsv, messageCsv] = await Promise.all([languageResponse.text(), messageResponse.text()]);
  const languages = parseCsv(languageCsv);
  const messages = parseCsv(messageCsv);
  const messageMap = new Map(messages.map((row) => [row.key, row]));
  let currentLanguageNumber = resolveInitialLanguageNumber(languages);
  const listeners = new Set();

  function getLanguageColumn() {
    return `name_L${currentLanguageNumber}`;
  }

  function notify() {
    for (const listener of listeners) {
      listener(currentLanguageNumber);
    }
  }

  return {
    getLanguages() {
      return languages.map((row) => ({ number: row.Number, label: row.language }));
    },
    getLanguageNumber() {
      return currentLanguageNumber;
    },
    setLanguageNumber(nextLanguageNumber) {
      const exists = languages.some((row) => row.Number === String(nextLanguageNumber));
      if (!exists) {
        return;
      }
      currentLanguageNumber = String(nextLanguageNumber);
      notify();
    },
    getMessage(key) {
      const row = messageMap.get(key);
      if (!row) {
        return key;
      }
      return row[getLanguageColumn()] || row.name_L1 || key;
    },
    t(key, params = {}) {
      return formatTemplate(this.getMessage(key), params);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  };
}
