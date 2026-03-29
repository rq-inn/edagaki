import { layoutTree } from "../core/layout_engine.js";
import { renderConnections } from "../core/renderer_svg.js";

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

function createButton(className, label, nodeId, handler, extra = {}) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.dataset.nodeId = nodeId;
  button.textContent = label;
  if (extra.disabled) {
    button.disabled = true;
  }
  if (extra.ariaLabel) {
    button.setAttribute("aria-label", extra.ariaLabel);
  }
  button.addEventListener("click", handler);
  return button;
}

export class PcEditor {
  constructor({
    treeModel,
    canvasElement,
    branchLayerElement,
    nodeLayerElement,
    connectionLayerElement,
    onRenderComplete = null,
    localization
  }) {
    this.treeModel = treeModel;
    this.canvasElement = canvasElement;
    this.branchLayerElement = branchLayerElement;
    this.nodeLayerElement = nodeLayerElement;
    this.connectionLayerElement = connectionLayerElement;
    this.onRenderComplete = onRenderComplete;
    this.localization = localization;
    this.openReturnPickerNodeId = null;
    this.openColorPaletteNodeId = null;
    this.onNodeSubmit = null;
    this.onNodeBlur = null;
    this.onDeleteRequest = null;
    this.onFinalizeRequest = null;
    this.onReturnToggle = null;
    this.onReturnTargetPick = null;
    this.onNodeLayoutChange = null;
    this.onProblemInput = null;
    this.onNextCreate = null;
    this.onBranchCreate = null;
    this.onColorPaletteToggle = null;
    this.onColorSelect = null;
    this.shouldAnimateProblemNode = null;
    this.handleKeyDown = this.handleKeyDown.bind(this);
    this.handleInput = this.handleInput.bind(this);
    this.handleBlur = this.handleBlur.bind(this);
    this.handleFocus = this.handleFocus.bind(this);
    this.handleCompositionStart = this.handleCompositionStart.bind(this);
    this.handleCompositionEnd = this.handleCompositionEnd.bind(this);
    this.handleDeleteClick = this.handleDeleteClick.bind(this);
    this.handleFinalizeClick = this.handleFinalizeClick.bind(this);
    this.handleNextClick = this.handleNextClick.bind(this);
    this.handleBranchButtonClick = this.handleBranchButtonClick.bind(this);
    this.handleReturnToggleClick = this.handleReturnToggleClick.bind(this);
    this.handleColorPaletteToggleClick = this.handleColorPaletteToggleClick.bind(this);
    this.handleColorSelectClick = this.handleColorSelectClick.bind(this);
    this.handleCardClick = this.handleCardClick.bind(this);
  }

  buildLabelMap() {
    const labelMap = new Map();
    const childrenMap = new Map(this.treeModel.getNodes().map((node) => [node.id, this.treeModel.getChildren(node.id)]));

    const visit = (nodeId, mainIndex, branchIndex) => {
      if (nodeId !== this.treeModel.rootId) {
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

    const rootChildren = this.treeModel.getChildren(this.treeModel.rootId);
    if (rootChildren[0]) {
      visit(rootChildren[0].id, 1, 1);
      rootChildren.slice(1).forEach((child, index) => {
        visit(child.id, 1, index + 2);
      });
    }

    return labelMap;
  }

  resolveNodeLabel(node, labelMap) {
    if (node.id === this.treeModel.rootId) {
      return this.localization.t("node_label_root");
    }
    return this.localization.t("node_label_step", { depth: labelMap.get(node.id) ?? String(node.depth) });
  }

  resolveStatusLabel(node) {
    if (node.endBehavior?.mode === "end") {
      return this.localization.t("button_terminal");
    }
    if (node.endBehavior?.mode === "return") {
      return this.localization.t("status_return", { label: node.endBehavior.label });
    }
    return "";
  }

  autosizeTextarea(textarea) {
    textarea.style.height = "0px";
    void textarea.offsetHeight;
    textarea.style.height = `${Math.max(textarea.scrollHeight, 88)}px`;
  }

  syncMeasuredHeight(textarea) {
    const nodeId = textarea.dataset.nodeId;
    const card = textarea.closest(".why-node-card");
    const measuredHeight = card ? Math.ceil(card.getBoundingClientRect().height) : textarea.scrollHeight;
    return this.treeModel.updateNodeMeasuredHeight(nodeId, measuredHeight);
  }

  render({
    focusNodeId = null,
    focusSelectionStart = null,
    focusSelectionEnd = null,
    onNodeSubmit,
    onNodeBlur,
    onNodeLayoutChange,
    onProblemInput,
    onNextCreate,
    onBranchCreate,
    onDeleteRequest,
    onFinalizeRequest,
    onReturnToggle,
    onReturnTargetPick,
    onColorPaletteToggle,
    onColorSelect,
    openColorPaletteNodeId = null,
    openReturnPickerNodeId = null,
    shouldAnimateProblemNode
  }) {
    this.onNodeSubmit = onNodeSubmit;
    this.onNodeBlur = onNodeBlur;
    this.onNodeLayoutChange = onNodeLayoutChange;
    this.onProblemInput = onProblemInput;
    this.onNextCreate = onNextCreate;
    this.onDeleteRequest = onDeleteRequest;
    this.onFinalizeRequest = onFinalizeRequest;
    this.onBranchCreate = onBranchCreate;
    this.onReturnToggle = onReturnToggle;
    this.onReturnTargetPick = onReturnTargetPick;
    this.onColorPaletteToggle = onColorPaletteToggle;
    this.onColorSelect = onColorSelect;
    this.shouldAnimateProblemNode = shouldAnimateProblemNode;
    this.openReturnPickerNodeId = openReturnPickerNodeId;
    this.openColorPaletteNodeId = openColorPaletteNodeId;

    const labelMap = this.buildLabelMap();
    const { nodes, metrics } = layoutTree(this.treeModel.getNodes(), this.treeModel.getEdges(), this.treeModel.rootId);
    this.treeModel.applyNodePositions(nodes);

    this.canvasElement.style.width = `${metrics.width}px`;
    this.canvasElement.style.height = `${metrics.height}px`;
    this.branchLayerElement.innerHTML = "";
    this.nodeLayerElement.innerHTML = "";
    renderConnections(this.connectionLayerElement, nodes, this.treeModel.getEdges(), metrics);

    for (const node of nodes) {
      const terminalNode = this.treeModel.isTerminalNode(node.id);
      const isEndSelected = node.endBehavior?.mode === "end";
      const isReturnSelected = node.endBehavior?.mode === "return";
      const canCreateNext = !isEndSelected && !isReturnSelected;
      const canCreateBranch = this.treeModel.canCreateBranchFromNode(node.id);
      const canToggleEnd = terminalNode && node.id !== this.treeModel.rootId && !isReturnSelected;
      const canToggleReturn = terminalNode && node.id !== this.treeModel.rootId && !isEndSelected;
      const labelText = this.resolveNodeLabel(node, labelMap);

      const card = document.createElement("div");
      card.className = "why-node-card";
      card.dataset.type = node.type;
      card.dataset.nodeId = node.id;
      if (openReturnPickerNodeId) {
        card.dataset.returnMode = "true";
      }
      if (openReturnPickerNodeId && openReturnPickerNodeId !== node.id) {
        card.dataset.returnCandidate = "true";
      }
      card.style.left = `${node.x}px`;
      card.style.top = `${node.y}px`;
      card.style.setProperty("--node-accent", COLOR_SWATCHES[node.color] || COLOR_SWATCHES.blue);
      card.addEventListener("click", this.handleCardClick);

      const nodeLabel = document.createElement("div");
      nodeLabel.className = "why-node-label";
      nodeLabel.textContent = labelText;
      card.appendChild(nodeLabel);

      const contentArea = document.createElement("div");
      contentArea.className = "why-node-content";
      const textarea = document.createElement("textarea");
      textarea.className = "why-node";
      textarea.dataset.nodeId = node.id;
      textarea.dataset.type = node.type;
      textarea.wrap = "soft";
      textarea.value = node.text;
      textarea.style.height = `${Math.max(node.height ?? 118, 118)}px`;
      textarea.setAttribute("aria-label", this.localization.t("node_input_aria", { label: labelText }));
      textarea.setAttribute("title", this.localization.t("node_input_title"));
      if (openReturnPickerNodeId && openReturnPickerNodeId !== node.id) {
        textarea.readOnly = true;
        textarea.tabIndex = -1;
      }
      textarea.addEventListener("keydown", this.handleKeyDown);
      textarea.addEventListener("input", this.handleInput);
      textarea.addEventListener("blur", this.handleBlur);
      textarea.addEventListener("focus", this.handleFocus);
      textarea.addEventListener("compositionstart", this.handleCompositionStart);
      textarea.addEventListener("compositionend", this.handleCompositionEnd);
      contentArea.appendChild(textarea);
      card.appendChild(contentArea);

      const primaryActionRow = document.createElement("div");
      primaryActionRow.className = "node-action-row node-primary-action-row";
      primaryActionRow.appendChild(
        createButton("node-action-button", this.localization.t("button_next_arrow"), node.id, this.handleNextClick, { disabled: !canCreateNext })
      );
      primaryActionRow.appendChild(
        createButton("node-action-button", this.localization.t("button_add_branch_down"), node.id, this.handleBranchButtonClick, { disabled: !canCreateBranch })
      );
      primaryActionRow.appendChild(
        (() => {
          const button = createButton("node-action-button node-color-button", this.localization.t("button_color"), node.id, this.handleColorPaletteToggleClick);
          button.style.setProperty("--button-color", COLOR_SWATCHES[node.color] || COLOR_SWATCHES.blue);
          return button;
        })()
      );
      card.appendChild(primaryActionRow);

      if (terminalNode && node.id !== this.treeModel.rootId) {
        const terminalActionRow = document.createElement("div");
        terminalActionRow.className = "node-action-row";
        const finalizeButtonClass = isEndSelected
          ? "node-action-button node-finalize-button is-selected-end"
          : "node-action-button node-finalize-button";
        const returnButtonClass = isReturnSelected
          ? "node-action-button is-selected-return"
          : "node-action-button";
        terminalActionRow.appendChild(
          createButton(finalizeButtonClass, this.localization.t("button_terminal"), node.id, this.handleFinalizeClick, { disabled: !canToggleEnd })
        );
        terminalActionRow.appendChild(
          createButton(returnButtonClass, this.localization.t("button_link"), node.id, this.handleReturnToggleClick, { disabled: !canToggleReturn })
        );
        terminalActionRow.appendChild(
          createButton("node-delete-button", this.localization.t("button_delete"), node.id, this.handleDeleteClick)
        );
        card.appendChild(terminalActionRow);
      }

      if (node.endBehavior?.mode === "end" || node.endBehavior?.mode === "return") {
        const status = document.createElement("div");
        status.className = "node-end-status";
        status.textContent = this.resolveStatusLabel(node);
        card.appendChild(status);
      }

      if (openColorPaletteNodeId === node.id) {
        const palette = document.createElement("div");
        palette.className = "node-color-palette";
        for (const [colorKey, colorValue] of Object.entries(COLOR_SWATCHES)) {
          const swatch = document.createElement("button");
          swatch.type = "button";
          swatch.className = "node-color-swatch";
          swatch.dataset.nodeId = node.id;
          swatch.dataset.color = colorKey;
          swatch.style.setProperty("--swatch-color", colorValue);
          swatch.setAttribute("aria-label", this.localization.t(`color_${colorKey}`));
          if (node.color === colorKey) {
            swatch.dataset.active = "true";
          }
          swatch.addEventListener("click", this.handleColorSelectClick);
          palette.appendChild(swatch);
        }
        card.appendChild(palette);
      }

      if (openReturnPickerNodeId === node.id && terminalNode && node.id !== this.treeModel.rootId) {
        const panel = document.createElement("div");
        panel.className = "node-return-panel";
        panel.textContent = this.localization.t("return_pick_click");
        card.appendChild(panel);
      }

      this.nodeLayerElement.appendChild(card);
      this.autosizeTextarea(textarea);
      this.syncMeasuredHeight(textarea);
    }

    if (focusNodeId) {
      const nextField = this.nodeLayerElement.querySelector(`[data-node-id="${focusNodeId}"].why-node`);
      if (nextField) {
        nextField.focus();
        const selectionStart = Number.isInteger(focusSelectionStart) ? focusSelectionStart : nextField.value.length;
        const selectionEnd = Number.isInteger(focusSelectionEnd) ? focusSelectionEnd : selectionStart;
        nextField.setSelectionRange(selectionStart, selectionEnd);
      }
    }

    if (this.onRenderComplete) {
      this.onRenderComplete({ nodes, metrics });
    }
  }

  handleNextClick(event) {
    event.preventDefault();
    event.stopPropagation();
    this.onNextCreate?.(event.currentTarget.dataset.nodeId);
  }

  handleBranchButtonClick(event) {
    event.preventDefault();
    event.stopPropagation();
    this.onBranchCreate?.(event.currentTarget.dataset.nodeId);
  }

  handleReturnToggleClick(event) {
    event.preventDefault();
    event.stopPropagation();
    this.onReturnToggle?.(event.currentTarget.dataset.nodeId);
  }

  handleColorPaletteToggleClick(event) {
    event.preventDefault();
    event.stopPropagation();
    this.onColorPaletteToggle?.(event.currentTarget.dataset.nodeId);
  }

  handleColorSelectClick(event) {
    event.preventDefault();
    event.stopPropagation();
    this.onColorSelect?.(event.currentTarget.dataset.nodeId, event.currentTarget.dataset.color);
  }

  handleInput(event) {
    const textarea = event.currentTarget;
    const nodeId = textarea.dataset.nodeId;
    if (textarea.dataset.type === "problem") {
      this.onProblemInput?.(nodeId);
    }
    this.treeModel.updateNodeText(nodeId, textarea.value);
    this.autosizeTextarea(textarea);
    const layoutChanged = this.syncMeasuredHeight(textarea);
    if (layoutChanged && textarea.dataset.isComposing !== "true" && !event.isComposing) {
      this.onNodeLayoutChange?.({
        nodeId,
        selectionStart: textarea.selectionStart,
        selectionEnd: textarea.selectionEnd
      });
    }
  }

  handleBlur(event) {
    this.onNodeBlur?.(event.currentTarget.dataset.nodeId);
  }

  handleFocus(event) {
    void event;
  }

  handleCompositionStart(event) {
    event.currentTarget.dataset.isComposing = "true";
  }

  handleCompositionEnd(event) {
    const textarea = event.currentTarget;
    const nodeId = textarea.dataset.nodeId;
    textarea.dataset.isComposing = "false";
    this.treeModel.updateNodeText(nodeId, textarea.value);
    this.autosizeTextarea(textarea);
    const layoutChanged = this.syncMeasuredHeight(textarea);
    if (layoutChanged) {
      this.onNodeLayoutChange?.({
        nodeId,
        selectionStart: textarea.selectionStart,
        selectionEnd: textarea.selectionEnd
      });
    }
  }

  handleKeyDown(event) {
    if (event.key !== "Enter" || event.isComposing) {
      return;
    }
    void event;
  }

  handleDeleteClick(event) {
    event.stopPropagation();
    this.onDeleteRequest?.(event.currentTarget.dataset.nodeId);
  }

  handleFinalizeClick(event) {
    event.stopPropagation();
    this.onFinalizeRequest?.(event.currentTarget.dataset.nodeId);
  }

  handleCardClick(event) {
    if (!this.onReturnTargetPick) {
      return;
    }
    const card = event.currentTarget;
    if (card.dataset.returnCandidate === "true" && this.openReturnPickerNodeId) {
      event.preventDefault();
      event.stopPropagation();
      this.onReturnTargetPick(this.openReturnPickerNodeId, card.dataset.nodeId);
      return;
    }
    if (event.target.closest("button")) {
      return;
    }
  }

  destroy() {
    this.branchLayerElement.innerHTML = "";
    this.nodeLayerElement.innerHTML = "";
    this.connectionLayerElement.innerHTML = "";
  }
}
