const COLOR_SWATCHES = {
  red: "#de5d5d",
  orange: "#e68a3f",
  yellow: "#d4b13d",
  green: "#4aa56d",
  teal: "#2f9d97",
  blue: "#4e7dd8",
  indigo: "#5e6ad6",
  purple: "#8a63d2",
  pink: "#d46aa8",
  brown: "#8a6142",
  gray: "#7a7f88",
  black: "#2c2f33"
};

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function getGradientStep(node, treeModel) {
  if (node.id === treeModel.rootId) {
    return 1;
  }

  return Math.max(1, Math.min(7, Number(node.depth || 0) + 1));
}

function buildLabelMap(treeModel) {
  const labelMap = new Map();
  const childrenMap = new Map(treeModel.getNodes().map((node) => [node.id, treeModel.getChildren(node.id)]));

  const visit = (nodeId, mainIndex, branchIndex) => {
    if (nodeId !== treeModel.rootId) {
      labelMap.set(nodeId, `${branchIndex}-${mainIndex}`);
    }

    const children = childrenMap.get(nodeId) ?? [];
    if (children.length === 0) {
      return;
    }

    const [primaryChild, ...branchChildren] = children;
    if (primaryChild) {
      visit(primaryChild.id, mainIndex + 1, 1);
    }

    branchChildren.forEach((child, index) => {
      visit(child.id, mainIndex, index + 2);
    });
  };

  const rootChildren = treeModel.getChildren(treeModel.rootId);
  if (rootChildren[0]) {
    visit(rootChildren[0].id, 1, 1);
    rootChildren.slice(1).forEach((child, index) => {
      visit(child.id, 1, index + 2);
    });
  }

  return labelMap;
}

export function renderMobileNodeEditor(
  rootElement,
  {
    treeModel,
    localization,
    nodeId,
    openColorPaletteNodeId,
    onBack,
    onLoad,
    onSave,
    onCreateNext,
    onCreateBranch,
    onToggleEnd,
    onToggleReturn,
    onToggleColorPalette,
    onSelectColor,
    onDelete,
    onOpenHelp,
    animateTitleIcon
  }
) {
  rootElement.__mobileEditorCleanup?.();

  const node = treeModel.getNodeSnapshot(nodeId);
  if (!node) {
    onBack();
    return;
  }

  const labelMap = buildLabelMap(treeModel);
  const isEndSelected = node.endBehavior?.mode === "end";
  const isReturnSelected = node.endBehavior?.mode === "return";
  const canCreateNext = !isEndSelected;
  const canBranch = treeModel.canCreateBranchFromNode(node.id);
  const canTerminalActions = treeModel.isTerminalNode(node.id) && node.id !== treeModel.rootId;
  const canToggleEnd = canTerminalActions && !isReturnSelected;
  const canToggleReturn = canTerminalActions && !isEndSelected;
  const gradientStep = getGradientStep(node, treeModel);
  const nodeLabel =
    node.id === treeModel.rootId
      ? localization.t("node_label_root")
      : localization.t("node_label_step", { depth: labelMap.get(node.id) ?? String(node.depth) });
  const statusLabel =
    node.endBehavior?.mode === "return"
      ? localization.t("status_return", { label: node.endBehavior.label })
      : node.endBehavior?.mode === "end"
        ? localization.t("button_terminal")
        : "";
  const returnButtonLabel =
    node.endBehavior?.mode === "return"
      ? `${localization.t("button_link")}（${node.endBehavior.label}）`
      : localization.t("button_link");
  const linkTargetLabel =
    node.endBehavior?.mode === "return"
      ? `${localization.t("link_target_label")} ${node.endBehavior.label}`
      : "";
  document.title = localization.t("browser_title_sp");

  rootElement.innerHTML = `
    <main class="app-shell mobile-flow mobile-editor-screen" data-gradient-step="${gradientStep}">
      <header class="mobile-header mobile-editor-header">
        <div class="mobile-editor-heading">
          <button class="mobile-title-icon-button" type="button" data-action="open-help" aria-label="${escapeHtml(localization.t("usage_hint_label"))}">
            <img class="mobile-title-icon ${animateTitleIcon ? "is-bouncing" : ""}" src="./image/icon64.png" alt="" aria-hidden="true">
          </button>
          <div class="mobile-editor-title-wrap">
            <h1>${localization.t("app_title")}<span class="app-title-suffix"> ${localization.t("app_title_suffix_sp")}</span></h1>
          </div>
          <a class="mobile-logo-link mobile-logo-link-inline" href="https://www.rq-inn.com/" target="_blank" rel="noreferrer">
            <img src="./image/rq-inn-logo.png" alt="${escapeHtml(localization.t("logo_alt"))}">
          </a>
        </div>
        <div class="mobile-toolbar">
          <button class="action-button action-button-accent" type="button" data-action="back">${localization.t("button_back")}</button>
          <button class="action-button" type="button" data-action="load">${localization.t("button_load")}</button>
          <button class="action-button" type="button" data-action="save">${localization.t("button_save")}</button>
        </div>
      </header>
      <section class="mobile-editor-card" data-type="${node.type}" style="--node-accent:${COLOR_SWATCHES[node.color] || COLOR_SWATCHES.blue}">
        <div class="mobile-editor-label-row">
          <div class="mobile-editor-label-meta">${escapeHtml(nodeLabel)}</div>
        </div>
        <textarea
          id="mobile-node-text"
          class="mobile-editor-textarea"
          rows="1"
          aria-label="${escapeHtml(localization.t("node_input_aria", { label: nodeLabel }))}"
          title="${escapeHtml(localization.t("node_input_title"))}"
        >${escapeHtml(node.text)}</textarea>
        <div class="mobile-editor-actions">
          <button class="action-button" type="button" data-action="next" ${canCreateNext ? "" : "disabled"}>${localization.t("button_next_arrow")}</button>
          <button class="action-button" type="button" data-action="branch" ${canBranch ? "" : "disabled"}>${localization.t("button_add_branch_down")}</button>
          <button class="action-button" type="button" data-action="end" ${canToggleEnd ? "" : "disabled"}>${localization.t("button_terminal")}</button>
          <button class="action-button" type="button" data-action="return" ${canToggleReturn ? "" : "disabled"}>${escapeHtml(returnButtonLabel)}</button>
          <button class="action-button" type="button" data-action="color">${localization.t("button_color")}</button>
          <button class="action-button" type="button" data-action="delete" ${canTerminalActions ? "" : "disabled"}>${localization.t("button_delete")}</button>
        </div>
        ${statusLabel ? `<p class="mobile-inline-hint">${escapeHtml(statusLabel)}</p>` : ""}
        ${linkTargetLabel ? `<p class="mobile-inline-hint">${escapeHtml(linkTargetLabel)}</p>` : ""}
        ${!canBranch ? `<p class="mobile-inline-hint">${escapeHtml(localization.t("hint_branch_add"))}</p>` : ""}
        ${openColorPaletteNodeId === node.id
          ? `<div class="node-color-palette">${Object.entries(COLOR_SWATCHES)
              .map(
                ([key, value]) =>
                  `<button class="node-color-swatch" type="button" data-color="${key}" style="--swatch-color:${value}"></button>`
              )
              .join("")}</div>`
          : ""}
      </section>
    </main>
  `;

  const textarea = rootElement.querySelector("#mobile-node-text");
  const titleWrap = rootElement.querySelector(".mobile-editor-title-wrap");

  const autosizeTextarea = () => {
    textarea.style.height = "auto";
    const computedStyle = window.getComputedStyle(textarea);
    const lineHeight = Number.parseFloat(computedStyle.lineHeight) || 24;
    const paddingTop = Number.parseFloat(computedStyle.paddingTop) || 0;
    const paddingBottom = Number.parseFloat(computedStyle.paddingBottom) || 0;
    const borderTop = Number.parseFloat(computedStyle.borderTopWidth) || 0;
    const borderBottom = Number.parseFloat(computedStyle.borderBottomWidth) || 0;
    const maxHeight = (lineHeight * 4) + paddingTop + paddingBottom + borderTop + borderBottom;
    const nextHeight = Math.min(textarea.scrollHeight, maxHeight);
    textarea.style.height = `${Math.max(nextHeight, lineHeight + paddingTop + paddingBottom + borderTop + borderBottom)}px`;
    textarea.style.overflowY = textarea.scrollHeight > maxHeight ? "auto" : "hidden";
  };

  const syncEditorTitleOffset = () => {
    const toolbarWidth = rootElement.querySelector(".mobile-toolbar")?.getBoundingClientRect().width ?? 0;
    const titleShift = toolbarWidth > 0 ? Math.max(8, Math.round(toolbarWidth * 0.02)) : 0;
    titleWrap.style.setProperty("--mobile-editor-title-shift", `${titleShift}px`);
  };

  textarea.addEventListener("input", (event) => {
    treeModel.updateNodeText(node.id, event.currentTarget.value);
    autosizeTextarea();
  });

  const handleHeaderResize = () => syncEditorTitleOffset();
  window.addEventListener("resize", handleHeaderResize);
  window.visualViewport?.addEventListener("resize", handleHeaderResize);

  rootElement.__mobileEditorCleanup = () => {
    window.removeEventListener("resize", handleHeaderResize);
    window.visualViewport?.removeEventListener("resize", handleHeaderResize);
    delete rootElement.__mobileEditorCleanup;
  };

  syncEditorTitleOffset();
  autosizeTextarea();
  textarea.focus();
  textarea.setSelectionRange(textarea.value.length, textarea.value.length);

  rootElement.querySelector('[data-action="back"]').addEventListener("click", onBack);
  rootElement.querySelector('[data-action="load"]').addEventListener("click", onLoad);
  rootElement.querySelector('[data-action="save"]').addEventListener("click", onSave);
  rootElement.querySelector('[data-action="open-help"]').addEventListener("click", onOpenHelp);
  rootElement.querySelector('[data-action="next"]').addEventListener("click", onCreateNext);
  rootElement.querySelector('[data-action="branch"]').addEventListener("click", onCreateBranch);
  rootElement.querySelector('[data-action="end"]').addEventListener("click", onToggleEnd);
  rootElement.querySelector('[data-action="return"]').addEventListener("click", onToggleReturn);
  rootElement.querySelector('[data-action="color"]').addEventListener("click", onToggleColorPalette);
  rootElement.querySelector('[data-action="delete"]').addEventListener("click", onDelete);

  rootElement.querySelectorAll("[data-color]").forEach((element) => {
    element.addEventListener("click", () => onSelectColor(element.dataset.color));
  });
}
