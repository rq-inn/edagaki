import { TreeModel, setTreeModelMessageResolver } from "../core/tree_model.js";
import { downloadJsonFile, parseJsonFileContent, promptJsonFile } from "../core/file_io.js";
import { layoutTree } from "../core/layout_engine.js";
import { PcEditor } from "./pc_editor.js";
import { PcInteraction } from "./pc_interaction.js";

function mapErrorMessage(error, localization) {
  if (error?.message === "JSON_READ_FAILED") {
    return localization.t("error_json_read_failed");
  }
  if (error?.message === "JSON_INVALID") {
    return localization.t("error_json_invalid");
  }
  return error?.message || localization.t("error_json_invalid");
}

export function createPcApp(rootElement, localization) {
  setTreeModelMessageResolver((key, params) => localization.t(key, params));

  rootElement.innerHTML = `
    <main class="app-shell pc-shell">
      <header class="pc-topbar">
        <div class="pc-heading">
          <img class="pc-heading-icon" src="./image/icon64.png" alt="" aria-hidden="true">
          <h1><span data-i18n="app-title"></span> <span class="app-title-suffix" data-i18n="app-title-suffix"></span></h1>
        </div>
        <div class="pc-topbar-actions">
          <label class="pc-language-picker">
            <select data-language-select></select>
          </label>
          <div class="pc-toolbar" data-toolbar aria-label="">
            <button class="action-button action-button-blink" type="button" data-action="load"></button>
            <button class="action-button" type="button" data-action="save"></button>
          </div>
        </div>
      </header>
      <section class="pc-workspace" data-panning="false">
        <div class="pc-drop-hint" data-drop-hint hidden></div>
        <aside class="pc-usage-hint">
          <button class="pc-usage-hint-close" type="button" data-usage-hint-close>
            <span aria-hidden="true">x</span>
            <span class="pc-usage-hint-close-note" aria-hidden="true" data-i18n="usage-hint-close-note"></span>
          </button>
          <div class="pc-usage-hint-title" data-i18n="usage-hint-title"></div>
          <p data-i18n="hint-enter"></p>
          <p data-i18n="hint-branch"></p>
          <p data-i18n="hint-return"></p>
          <p data-i18n="hint-zoom"></p>
        </aside>
        <div class="pc-stage">
          <div class="pc-canvas">
            <svg class="connection-layer" aria-hidden="true"></svg>
            <div class="branch-layer"></div>
            <div class="node-layer"></div>
          </div>
        </div>
        <a class="pc-logo-link" href="https://www.rq-inn.com/" target="_blank" rel="noreferrer">
          <img src="./image/rq-inn-logo.png" alt="">
        </a>
      </section>
    </main>
  `;

  const treeModel = new TreeModel();
  const workspaceElement = rootElement.querySelector(".pc-workspace");
  const stageElement = rootElement.querySelector(".pc-stage");
  const canvasElement = rootElement.querySelector(".pc-canvas");
  const dropHintElement = rootElement.querySelector("[data-drop-hint]");
  const usageHintElement = rootElement.querySelector(".pc-usage-hint");
  const usageHintCloseButton = rootElement.querySelector("[data-usage-hint-close]");
  const languageSelect = rootElement.querySelector("[data-language-select]");
  const toolbarElement = rootElement.querySelector("[data-toolbar]");
  const logoImage = rootElement.querySelector(".pc-logo-link img");
  const viewState = {
    scale: 1,
    minScale: 0.2,
    maxScale: 2.4
  };
  const panState = {
    active: false,
    startClientX: 0,
    startClientY: 0,
    startScrollLeft: 0,
    startScrollTop: 0
  };
  let loadMode = false;
  let dragDepth = 0;
  let unsubscribeLocalization = null;

  function populateLanguageSelect() {
    languageSelect.innerHTML = "";
    for (const language of localization.getLanguages()) {
      const option = document.createElement("option");
      option.value = language.number;
      option.textContent = language.label;
      languageSelect.appendChild(option);
    }
    languageSelect.value = localization.getLanguageNumber();
  }

  function applyStaticText() {
    document.title = localization.t("browser_title_pc");
    rootElement.querySelector('[data-i18n="app-title"]').textContent = localization.t("app_title");
    rootElement.querySelector('[data-i18n="app-title-suffix"]').textContent = localization.t("app_title_suffix_pc");
    rootElement.querySelector('[data-action="load"]').textContent = localization.t("button_load");
    rootElement.querySelector('[data-action="save"]').textContent = localization.t("button_save");
    toolbarElement.setAttribute("aria-label", localization.t("toolbar_label"));
    workspaceElement.setAttribute("aria-label", localization.t("workspace_label"));
    dropHintElement.textContent = localization.t("drop_hint");
    usageHintElement.setAttribute("aria-label", localization.t("usage_hint_label"));
    usageHintCloseButton.setAttribute("aria-label", localization.t("usage_hint_close"));
    rootElement.querySelector('[data-i18n="usage-hint-close-note"]').textContent = localization.t("usage_hint_close_note");
    rootElement.querySelector('[data-i18n="usage-hint-title"]').textContent = localization.t("usage_hint_title");
    rootElement.querySelector('[data-i18n="hint-enter"]').textContent = localization.t("hint_enter_add");
    rootElement.querySelector('[data-i18n="hint-branch"]').textContent = localization.t("hint_branch_add");
    rootElement.querySelector('[data-i18n="hint-return"]').textContent = localization.t("hint_return_add");
    rootElement.querySelector('[data-i18n="hint-zoom"]').textContent = localization.t("hint_zoom");
    logoImage.alt = localization.t("logo_alt");
  }

  function clampScale(scale) {
    return Math.min(viewState.maxScale, Math.max(viewState.minScale, scale));
  }

  function getCanvasSize() {
    return {
      width: Number.parseFloat(canvasElement.style.width) || canvasElement.offsetWidth || 0,
      height: Number.parseFloat(canvasElement.style.height) || canvasElement.offsetHeight || 0
    };
  }

  function updateMinScale() {
    const { width, height } = getCanvasSize();
    if (width <= 0 || height <= 0) {
      viewState.minScale = 0.2;
      return;
    }

    const fitWidth = Math.max(workspaceElement.clientWidth - 32, 160) / width;
    const fitHeight = Math.max(workspaceElement.clientHeight - 32, 160) / height;
    const fitScale = Math.min(1, fitWidth, fitHeight);
    viewState.minScale = Math.max(0.08, fitScale);
  }

  function syncViewport() {
    updateMinScale();
    viewState.scale = clampScale(viewState.scale);
    const { width, height } = getCanvasSize();
    stageElement.style.width = `${Math.max(width * viewState.scale, workspaceElement.clientWidth)}px`;
    stageElement.style.height = `${Math.max(height * viewState.scale, workspaceElement.clientHeight)}px`;
    canvasElement.style.transform = `scale(${viewState.scale})`;
    workspaceElement.dataset.panning = panState.active ? "true" : "false";
  }

  function setUsageHintVisible(visible) {
    usageHintElement.hidden = !visible;
  }

  const editor = new PcEditor({
    treeModel,
    canvasElement,
    branchLayerElement: rootElement.querySelector(".branch-layer"),
    nodeLayerElement: rootElement.querySelector(".node-layer"),
    connectionLayerElement: rootElement.querySelector(".connection-layer"),
    onRenderComplete: syncViewport,
    localization
  });
  const interaction = new PcInteraction({
    treeModel,
    editor,
    confirmation: (message) => window.confirm(message),
    localization
  });

  function setLoadMode(active) {
    loadMode = active;
    dragDepth = active ? dragDepth : 0;
    workspaceElement.dataset.loadMode = active ? "true" : "false";
    workspaceElement.dataset.dragActive = active && dragDepth > 0 ? "true" : "false";
    dropHintElement.hidden = !active;
  }

  function zoomAt(clientX, clientY, nextScale) {
    const scale = clampScale(nextScale);
    if (Math.abs(scale - viewState.scale) < 0.001) {
      return;
    }

    const workspaceRect = workspaceElement.getBoundingClientRect();
    const stageRect = stageElement.getBoundingClientRect();
    const relativeX = clientX - workspaceRect.left;
    const relativeY = clientY - workspaceRect.top;
    const insetX = stageRect.left - workspaceRect.left + workspaceElement.scrollLeft;
    const insetY = stageRect.top - workspaceRect.top + workspaceElement.scrollTop;
    const contentX = (workspaceElement.scrollLeft + relativeX - insetX) / viewState.scale;
    const contentY = (workspaceElement.scrollTop + relativeY - insetY) / viewState.scale;

    viewState.scale = scale;
    syncViewport();
    workspaceElement.scrollLeft = contentX * scale - relativeX + insetX;
    workspaceElement.scrollTop = contentY * scale - relativeY + insetY;
  }

  function canStartPan(target) {
    const element =
      target instanceof Element ? target : target && target.parentElement instanceof Element ? target.parentElement : null;
    if (!element) {
      return true;
    }

    return !element.closest(".why-node-card, .why-node, .node-action-button, .node-delete-button, .node-return-panel, .node-color-palette, .branch-slot-button");
  }

  function stopPan() {
    panState.active = false;
    workspaceElement.dataset.panning = "false";
  }

  function applyFileContent(fileText) {
    const payload = parseJsonFileContent(fileText);
    treeModel.replaceFromSerializedTree(payload);
    interaction.render(treeModel.rootId);
    window.requestAnimationFrame(() => {
      interaction.render(treeModel.rootId);
    });
    setLoadMode(false);
  }

  function syncLayoutToModel() {
    const layout = layoutTree(treeModel.getNodes(), treeModel.getEdges(), treeModel.rootId);
    treeModel.applyNodePositions(layout.nodes);
    return layout;
  }

  const handleSave = () => {
    syncLayoutToModel();
    downloadJsonFile(treeModel.serialize());
  };

  const handleLoad = async (event) => {
    event.currentTarget.classList.remove("action-button-blink");
    setLoadMode(true);
    try {
      const selectedFile = await promptJsonFile();
      if (!selectedFile) {
        return;
      }

      applyFileContent(selectedFile.text);
    } catch (error) {
      window.alert(mapErrorMessage(error, localization));
    } finally {
      if (loadMode) {
        setLoadMode(false);
      }
    }
  };

  const handleLanguageChange = (event) => {
    localization.setLanguageNumber(event.currentTarget.value);
  };

  const handleWheel = (event) => {
    if (loadMode) {
      return;
    }

    event.preventDefault();
    zoomAt(event.clientX, event.clientY, viewState.scale * Math.exp(-event.deltaY * 0.0015));
  };

  const handleMouseDown = (event) => {
    if (loadMode || event.button !== 0 || !canStartPan(event.target)) {
      return;
    }

    panState.active = true;
    panState.startClientX = event.clientX;
    panState.startClientY = event.clientY;
    panState.startScrollLeft = workspaceElement.scrollLeft;
    panState.startScrollTop = workspaceElement.scrollTop;
    workspaceElement.dataset.panning = "true";
    event.preventDefault();
  };

  const handleMouseMove = (event) => {
    if (!panState.active) {
      return;
    }

    workspaceElement.scrollLeft = panState.startScrollLeft - (event.clientX - panState.startClientX);
    workspaceElement.scrollTop = panState.startScrollTop - (event.clientY - panState.startClientY);
  };

  const handleMouseUp = () => {
    stopPan();
  };

  const handleUsageHintClose = () => {
    setUsageHintVisible(false);
  };

  workspaceElement.addEventListener("dragenter", (event) => {
    if (!loadMode || !Array.from(event.dataTransfer?.types || []).includes("Files")) {
      return;
    }

    event.preventDefault();
    dragDepth += 1;
    workspaceElement.dataset.dragActive = "true";
  });

  workspaceElement.addEventListener("dragover", (event) => {
    if (!loadMode || !Array.from(event.dataTransfer?.types || []).includes("Files")) {
      return;
    }

    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = "copy";
    }
    workspaceElement.dataset.dragActive = "true";
  });

  workspaceElement.addEventListener("dragleave", (event) => {
    if (!loadMode || !Array.from(event.dataTransfer?.types || []).includes("Files")) {
      return;
    }

    event.preventDefault();
    dragDepth = Math.max(0, dragDepth - 1);
    workspaceElement.dataset.dragActive = dragDepth > 0 ? "true" : "false";
  });

  workspaceElement.addEventListener("drop", async (event) => {
    if (!loadMode || !Array.from(event.dataTransfer?.types || []).includes("Files")) {
      return;
    }

    event.preventDefault();
    dragDepth = 0;
    workspaceElement.dataset.dragActive = "false";

    try {
      const [file] = Array.from(event.dataTransfer?.files || []);
      if (!file) {
        setLoadMode(false);
        return;
      }

      const text = await file.text();
      applyFileContent(text);
    } catch (error) {
      setLoadMode(false);
      window.alert(mapErrorMessage(error, localization));
    }
  });

  rootElement.querySelector('[data-action="save"]').addEventListener("click", handleSave);
  rootElement.querySelector('[data-action="load"]').addEventListener("click", handleLoad);
  languageSelect.addEventListener("change", handleLanguageChange);
  workspaceElement.addEventListener("wheel", handleWheel, { passive: false });
  workspaceElement.addEventListener("mousedown", handleMouseDown);
  window.addEventListener("mousemove", handleMouseMove);
  window.addEventListener("mouseup", handleMouseUp);
  window.addEventListener("resize", syncViewport);
  usageHintCloseButton.addEventListener("click", handleUsageHintClose);

  populateLanguageSelect();
  applyStaticText();
  setUsageHintVisible(true);
  interaction.render();
  syncViewport();

  unsubscribeLocalization = localization.subscribe(() => {
    populateLanguageSelect();
    applyStaticText();
    interaction.render();
  });

  return {
    destroy() {
      unsubscribeLocalization?.();
      rootElement.querySelector('[data-action="save"]')?.removeEventListener("click", handleSave);
      rootElement.querySelector('[data-action="load"]')?.removeEventListener("click", handleLoad);
      languageSelect.removeEventListener("change", handleLanguageChange);
      workspaceElement.removeEventListener("wheel", handleWheel);
      workspaceElement.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
      window.removeEventListener("resize", syncViewport);
      usageHintCloseButton.removeEventListener("click", handleUsageHintClose);
      editor.destroy();
    }
  };
}
