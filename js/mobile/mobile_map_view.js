import { renderConnections } from "../core/renderer_svg.js";

const NODE_TEXT_ANCHOR_OFFSET = 70;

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

function getMapNodeLabel(node, localization, treeModel, labelMap) {
  if (node.endBehavior?.mode === "end") {
    return localization.t("button_terminal");
  }

  if (node.id === treeModel.rootId) {
    return localization.t("node_label_root");
  }

  return localization.t("node_label_step", { depth: labelMap.get(node.id) ?? String(node.depth) });
}

function getMapNodeStatus(node, localization) {
  if (node.endBehavior?.mode === "return") {
    return localization.t("status_return", { label: node.endBehavior.label });
  }

  return "";
}

function getMobileNodeFontSize(nodeWidth, nodeHeight) {
  const widthBasedSize = nodeWidth * 0.145;
  const heightBasedSize = nodeHeight * 0.3;
  return Math.max(10, Math.min(17, widthBasedSize, heightBasedSize));
}

function clampZoom(nextZoom) {
  return Math.min(3, Math.max(1, nextZoom));
}

function getTouchDistance(firstTouch, secondTouch) {
  return Math.hypot(secondTouch.clientX - firstTouch.clientX, secondTouch.clientY - firstTouch.clientY);
}

function getTouchCenter(firstTouch, secondTouch) {
  return {
    x: (firstTouch.clientX + secondTouch.clientX) / 2,
    y: (firstTouch.clientY + secondTouch.clientY) / 2
  };
}

function getNodeAnchorY(node, metrics) {
  if (typeof node.anchorY === "number" && Number.isFinite(node.anchorY)) {
    return node.anchorY;
  }

  const nodeHeight = typeof node.height === "number" && Number.isFinite(node.height)
    ? node.height
    : metrics.nodeHeight;
  return node.y + Math.min(nodeHeight - 24, NODE_TEXT_ANCHOR_OFFSET);
}

export function renderMobileMapView(
  rootElement,
  { localization, treeModel, layout, selectedNodeId, pendingLinkSourceNodeId, onLoad, onSave, onOpenHelp, animateTitleIcon, onNodePreview, onNodeEdit, onBranchAction, onConfirmLinkTarget, canBranchFromNode }
) {
  const { nodes, metrics } = layout;
  const labelMap = buildLabelMap(treeModel);
  const selectedNode = selectedNodeId ? treeModel.getNodeSnapshot(selectedNodeId) : null;
  const viewportWidth = Math.max(320, window.innerWidth || document.documentElement.clientWidth || 320);
  const viewportHeight = Math.max(480, window.innerHeight || document.documentElement.clientHeight || 480);
  const shellPadding = Math.min(24, Math.max(14, viewportWidth * 0.04));
  const previewTopInset = 18;
  const headerReserveHeight = Math.round(viewportHeight * 0.24);
  const footerReserveHeight = 56;
  const availableStageHeight = Math.max(220, viewportHeight - shellPadding * 2 - headerReserveHeight - footerReserveHeight);
  const baseScale = 0.38;
  const previewWidth = Math.max(220, Math.round(metrics.width * baseScale));
  const previewHeight = Math.max(240, Math.round(metrics.height * baseScale));
  const previewFrameHeight = previewHeight + previewTopInset;
  const stageViewportHeight = Math.max(260, Math.min(availableStageHeight, Math.round(window.innerHeight * 0.42)));
  document.title = localization.t("browser_title_sp");

  rootElement.innerHTML = `
    <main class="app-shell mobile-flow mobile-map-screen">
      <header class="mobile-header">
        <div class="mobile-title-group">
          <button class="mobile-title-icon-button" type="button" data-action="open-help" aria-label="${localization.t("usage_hint_label")}">
            <img class="mobile-title-icon ${animateTitleIcon ? "is-bouncing" : ""}" src="./image/icon64.png" alt="" aria-hidden="true">
          </button>
          <h1>${localization.t("app_title")}<span class="app-title-suffix"> ${localization.t("app_title_suffix_sp")}</span></h1>
          <a class="mobile-logo-link mobile-logo-link-inline" href="https://www.rq-inn.com/" target="_blank" rel="noreferrer">
            <img src="./image/rq-inn-logo.png" alt="${localization.t("logo_alt")}">
          </a>
        </div>
        <div class="mobile-toolbar">
          <button class="action-button" type="button" data-action="load">${localization.t("button_load")}</button>
          <button class="action-button" type="button" data-action="save">${localization.t("button_save")}</button>
        </div>
      </header>
      <section class="mobile-node-list mobile-node-list-plain">
        <div class="mobile-node-list-body"></div>
      </section>
      <section class="mobile-map-panel">
        <p class="mobile-eyebrow">${localization.t("workspace_label")}</p>
        <div class="mobile-map-stage" style="height:${stageViewportHeight}px;">
          <div class="mobile-map-scaler" style="width:${previewWidth}px;height:${previewFrameHeight}px;">
            <div class="mobile-map-preview" style="width:${previewWidth}px;height:${previewHeight}px; margin-top:${previewTopInset}px;">
              <svg class="mobile-map-lines" aria-hidden="true"></svg>
              <div class="mobile-map-nodes"></div>
            </div>
          </div>
        </div>
      </section>
    </main>
  `;

  const listBody = rootElement.querySelector(".mobile-node-list-body");
  const stage = rootElement.querySelector(".mobile-map-stage");
  const scaler = rootElement.querySelector(".mobile-map-scaler");
  const preview = rootElement.querySelector(".mobile-map-preview");
  const lineLayer = rootElement.querySelector(".mobile-map-lines");
  const nodeLayer = rootElement.querySelector(".mobile-map-nodes");
  let zoomScale = 1;
  let pinchState = null;

  rootElement.querySelector('[data-action="load"]').addEventListener("click", onLoad);
  rootElement.querySelector('[data-action="save"]').addEventListener("click", onSave);
  rootElement.querySelector('[data-action="open-help"]').addEventListener("click", onOpenHelp);

  function applyZoom(nextZoom) {
    zoomScale = clampZoom(nextZoom);
    scaler.style.width = `${previewWidth * zoomScale}px`;
    scaler.style.height = `${previewFrameHeight * zoomScale}px`;
    preview.style.transform = `scale(${zoomScale})`;
  }

  function startPinch(firstTouch, secondTouch) {
    const stageBounds = stage.getBoundingClientRect();
    const center = getTouchCenter(firstTouch, secondTouch);
    pinchState = {
      distance: getTouchDistance(firstTouch, secondTouch),
      zoomScale,
      anchorX: (stage.scrollLeft + center.x - stageBounds.left) / zoomScale,
      anchorY: (stage.scrollTop + center.y - stageBounds.top) / zoomScale
    };
  }

  function updatePinch(firstTouch, secondTouch) {
    if (!pinchState) {
      startPinch(firstTouch, secondTouch);
      return;
    }

    const nextDistance = getTouchDistance(firstTouch, secondTouch);
    if (nextDistance <= 0) {
      return;
    }

    const center = getTouchCenter(firstTouch, secondTouch);
    const stageBounds = stage.getBoundingClientRect();
    const nextZoom = clampZoom(pinchState.zoomScale * (nextDistance / pinchState.distance));
    applyZoom(nextZoom);
    stage.scrollLeft = pinchState.anchorX * nextZoom - (center.x - stageBounds.left);
    stage.scrollTop = pinchState.anchorY * nextZoom - (center.y - stageBounds.top);
  }

  stage.addEventListener(
    "touchstart",
    (event) => {
      if (event.touches.length === 2) {
        startPinch(event.touches[0], event.touches[1]);
      }
    },
    { passive: true }
  );

  stage.addEventListener(
    "touchmove",
    (event) => {
      if (event.touches.length !== 2) {
        return;
      }

      event.preventDefault();
      updatePinch(event.touches[0], event.touches[1]);
    },
    { passive: false }
  );

  stage.addEventListener("touchend", (event) => {
    if (event.touches.length < 2) {
      pinchState = null;
    }
  });

  stage.addEventListener("touchcancel", () => {
    pinchState = null;
  });

  if (selectedNode || pendingLinkSourceNodeId) {
    const summaryLabel = selectedNode ? getMapNodeLabel(selectedNode, localization, treeModel, labelMap) : "";
    const summaryText = selectedNode ? String(selectedNode.text || "").trim() : "";
    const canConfirmLink = Boolean(
      pendingLinkSourceNodeId &&
      selectedNode &&
      selectedNode.id !== pendingLinkSourceNodeId
    );
    const listItem = document.createElement("div");
    listItem.className = "mobile-node-summary-card";
    listItem.innerHTML = `
      <div class="mobile-node-summary-header">
        <div class="mobile-node-summary-main">
          ${pendingLinkSourceNodeId ? `<span class="mobile-node-summary-prompt">リンク先を選択</span>` : ""}
          ${summaryLabel ? `<span class="mobile-node-summary-label">${summaryLabel}</span>` : ""}
          ${summaryText ? `<span class="mobile-node-summary-text">${summaryText}</span>` : ""}
        </div>
        <div class="mobile-node-summary-actions">
          ${pendingLinkSourceNodeId ? `<button class="action-button mobile-link-confirm-button" type="button" data-action="confirm-link" ${canConfirmLink ? "" : "disabled"}>${localization.t("button_confirm_link")}</button>` : ""}
          ${pendingLinkSourceNodeId ? "" : `<button class="action-button" type="button" data-action="edit-node">${localization.t("button_edit_node")}</button>`}
        </div>
      </div>
    `;
    listItem.querySelector('[data-action="confirm-link"]')?.addEventListener("click", () => {
      if (canConfirmLink) {
        onConfirmLinkTarget(selectedNode.id);
      }
    });
    listItem.querySelector('[data-action="edit-node"]')?.addEventListener("click", () => {
      if (selectedNode) {
        onNodeEdit(selectedNode.id);
      }
    });
    listBody.appendChild(listItem);
    const summaryMain = listItem.querySelector(".mobile-node-summary-main");
    const summaryTextElement = listItem.querySelector(".mobile-node-summary-text");
    if (summaryMain && summaryTextElement) {
      const availableWidth = summaryMain.clientWidth;
      const labelWidth = listItem.querySelector(".mobile-node-summary-label")?.offsetWidth ?? 0;
      const textWidth = summaryTextElement.scrollWidth;
      if (!summaryText || textWidth > Math.max(0, availableWidth - labelWidth - 12)) {
        summaryTextElement.hidden = true;
      }
    }
  }

  renderConnections(lineLayer, nodes, treeModel.getEdges(), metrics);
  lineLayer.style.transform = `scale(${baseScale})`;
  lineLayer.style.transformOrigin = "top left";
  applyZoom(1);

  for (const node of nodes) {
    const nodeButton = document.createElement("button");
    nodeButton.className = "mobile-map-node";
    nodeButton.type = "button";
    nodeButton.dataset.type = node.type;
    if (pendingLinkSourceNodeId === node.id) {
      nodeButton.dataset.linkSource = "true";
    }
    if (selectedNode?.id === node.id) {
      nodeButton.dataset.selected = "true";
    }
    nodeButton.style.setProperty("--node-accent", `var(--node-color-${node.color}, #4e7dd8)`);
    nodeButton.style.left = `${node.x * baseScale}px`;
    nodeButton.style.top = `${node.y * baseScale}px`;
    nodeButton.style.width = `${metrics.nodeWidth * baseScale}px`;
    nodeButton.style.height = `${metrics.nodeHeight * baseScale}px`;
    nodeButton.style.fontSize = `${getMobileNodeFontSize(metrics.nodeWidth * baseScale, metrics.nodeHeight * baseScale)}px`;
    nodeButton.innerHTML = `
      <span class="mobile-map-node-label">${getMapNodeLabel(node, localization, treeModel, labelMap)}</span>
      ${getMapNodeStatus(node, localization) ? `<span class="mobile-map-node-status">${getMapNodeStatus(node, localization)}</span>` : ""}
    `;
    nodeButton.addEventListener("click", () => onNodePreview(node.id));
    nodeLayer.appendChild(nodeButton);

  }
}
