import { TreeModel, setTreeModelMessageResolver } from "../core/tree_model.js";
import { downloadJsonFile, parseJsonFileContent, promptJsonFile } from "../core/file_io.js";
import { layoutTree } from "../core/layout_engine.js";
import { renderMobileMapView } from "./mobile_map_view.js";
import { renderMobileNodeEditor } from "./mobile_node_editor.js";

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

function getNodeDisplayLabel(treeModel, localization, nodeId) {
  const node = treeModel.getNodeSnapshot(nodeId);
  if (!node) {
    return localization.t("node_label_root");
  }

  if (node.endBehavior?.mode === "end") {
    return localization.t("button_terminal");
  }

  if (node.id === treeModel.rootId) {
    return localization.t("node_label_root");
  }

  const labelMap = buildLabelMap(treeModel);
  return localization.t("node_label_step", { depth: labelMap.get(node.id) ?? String(node.depth) });
}

function mapErrorMessage(error, localization) {
  if (error?.message === "JSON_READ_FAILED") {
    return localization.t("error_json_read_failed");
  }
  if (error?.message === "JSON_INVALID") {
    return localization.t("error_json_invalid");
  }
  return error?.message || localization.t("error_json_invalid");
}

function getMobileHelpItems() {
  return [
    {
      title: "ヒント1",
      body: "起点や手順をタップすると、その内容が上部の表示欄に出ます。ノード編集へ進むときは右側の「ノード編集」を押してください。"
    },
    {
      title: "ヒント2",
      body: "読み込み直後だけは、起点を1回タップするとそのまま起点のノード編集へ進みます。"
    },
    {
      title: "ヒント3",
      body: "終端ノードでは「リンク」からリンク先を選べます。リンク選択中はMap画面に「リンク先を選択」と表示されます。"
    },
    {
      title: "ヒント4",
      body: "リンク登録後のボタンは「リンク（起点）」「リンク（手順3-1）」のように、リンク先ノード名で表示されます。"
    },
    {
      title: "ヒント5",
      body: "分岐は、先に「次→」で次ノードを作成したあとに追加できます。"
    },
    {
      title: "ヒント6",
      body: "Map画面はピンチ操作で拡大縮小できます。"
    }
  ];
}

export function createMobileApp(rootElement, localization) {
  setTreeModelMessageResolver((key, params) => localization.t(key, params));

  const treeModel = new TreeModel();
  let selectedNodeId = treeModel.rootId;
  let activeScreen = "map";
  let openColorPaletteNodeId = null;
  let pendingLinkSourceNodeId = null;
  let allowInitialRootTapToEdit = true;
  let animateTitleIcon = true;

  function syncLayoutToModel() {
    const layout = layoutTree(treeModel.getNodes(), treeModel.getEdges(), treeModel.rootId);
    treeModel.applyNodePositions(layout.nodes);
    return layout;
  }

  async function handleLoad(event) {
    event?.currentTarget?.classList?.remove("action-button-blink");
    try {
      const selectedFile = await promptJsonFile();
      if (!selectedFile) {
        return;
      }

      const payload = parseJsonFileContent(selectedFile.text);
      treeModel.replaceFromSerializedTree(payload);
      selectedNodeId = treeModel.rootId;
      activeScreen = "map";
      openColorPaletteNodeId = null;
      pendingLinkSourceNodeId = null;
      allowInitialRootTapToEdit = true;
      render();
    } catch (error) {
      window.alert(mapErrorMessage(error, localization));
    }
  }

  function handleSave() {
    syncLayoutToModel();
    downloadJsonFile(treeModel.serialize());
  }

  function handleOpenHelp() {
    animateTitleIcon = false;
    activeScreen = "help";
    openColorPaletteNodeId = null;
    pendingLinkSourceNodeId = null;
    render();
  }

  function renderHelpScreen() {
    const helpItems = getMobileHelpItems();
    document.title = localization.t("browser_title_sp");
    rootElement.innerHTML = `
      <main class="app-shell mobile-flow mobile-help-screen">
        <section class="mobile-help-card" aria-label="${localization.t("usage_hint_label")}">
          <div class="mobile-help-header">
            <button class="mobile-title-icon-button" type="button" data-action="back-to-top" aria-label="${localization.t("button_back")}">
              <img class="mobile-title-icon" src="./image/icon64.png" alt="" aria-hidden="true">
            </button>
            <h1>${localization.t("usage_hint_label")}</h1>
          </div>
          <div class="mobile-help-body">
            ${helpItems
              .map(
                (item) => `
                  <section class="mobile-help-item">
                    <h2>${item.title}</h2>
                    <p>${item.body}</p>
                  </section>
                `
              )
              .join("")}
          </div>
          <div class="mobile-help-footer">
            <button class="action-button action-button-accent" type="button" data-action="back-to-top">${localization.t("button_back")}</button>
          </div>
        </section>
      </main>
    `;

    rootElement.querySelectorAll('[data-action="back-to-top"]').forEach((element) => {
      element.addEventListener("click", () => {
        activeScreen = "map";
        selectedNodeId = treeModel.rootId;
        openColorPaletteNodeId = null;
        pendingLinkSourceNodeId = null;
        animateTitleIcon = false;
        render();
      });
    });
  }

  function render() {
    if (activeScreen === "help") {
      renderHelpScreen();
      return;
    }

    if (activeScreen === "map") {
      const currentLayout = syncLayoutToModel();
      renderMobileMapView(rootElement, {
        localization,
        treeModel,
        layout: currentLayout,
        selectedNodeId,
        pendingLinkSourceNodeId,
        onLoad: handleLoad,
        onSave: handleSave,
        onOpenHelp: handleOpenHelp,
        animateTitleIcon,
        onNodePreview: (nodeId) => {
          if (allowInitialRootTapToEdit && !pendingLinkSourceNodeId && nodeId === treeModel.rootId) {
            selectedNodeId = nodeId;
            activeScreen = "editor";
            openColorPaletteNodeId = null;
            pendingLinkSourceNodeId = null;
            allowInitialRootTapToEdit = false;
            render();
            return;
          }
          allowInitialRootTapToEdit = false;
          selectedNodeId = nodeId;
          render();
        },
        onNodeEdit: (nodeId) => {
          selectedNodeId = nodeId;
          activeScreen = "editor";
          openColorPaletteNodeId = null;
          pendingLinkSourceNodeId = null;
          allowInitialRootTapToEdit = false;
          render();
        },
        onBranchAction: (nodeId) => {
          const branchNode = treeModel.createBranchNode(nodeId);
          if (branchNode) {
            selectedNodeId = branchNode.id;
            render();
          }
        },
        onConfirmLinkTarget: (targetNodeId) => {
          if (!pendingLinkSourceNodeId) {
            return;
          }
          const label = getNodeDisplayLabel(treeModel, localization, targetNodeId);
          if (treeModel.setEndBehaviorReturn(pendingLinkSourceNodeId, targetNodeId, label)) {
            selectedNodeId = pendingLinkSourceNodeId;
            activeScreen = "editor";
            pendingLinkSourceNodeId = null;
            allowInitialRootTapToEdit = false;
            render();
          }
        },
        canBranchFromNode: (node) => treeModel.canCreateBranchFromNode(node.id)
      });
      animateTitleIcon = false;
      return;
    }

    renderMobileNodeEditor(rootElement, {
      localization,
      treeModel,
      nodeId: selectedNodeId,
      openColorPaletteNodeId,
      onLoad: handleLoad,
      onSave: handleSave,
      onOpenHelp: handleOpenHelp,
      animateTitleIcon,
      onBack: () => {
        activeScreen = "map";
        openColorPaletteNodeId = null;
        pendingLinkSourceNodeId = null;
        allowInitialRootTapToEdit = false;
        render();
      },
      onCreateNext: () => {
        const node = treeModel.getNodeSnapshot(selectedNodeId);
        if (node?.endBehavior?.mode === "end" || node?.endBehavior?.mode === "return") {
          return;
        }
        const nextNode = treeModel.createNextNode(selectedNodeId);
        if (nextNode) {
          selectedNodeId = nextNode.id;
          render();
        }
      },
      onCreateBranch: () => {
        const node = treeModel.getNodeSnapshot(selectedNodeId);
        if (node?.endBehavior?.mode === "end") {
          return;
        }
        const branchNode = treeModel.createBranchNode(selectedNodeId);
        if (branchNode) {
          selectedNodeId = branchNode.id;
          render();
        }
      },
      onToggleEnd: () => {
        const node = treeModel.getNodeSnapshot(selectedNodeId);
        if (!node || node.endBehavior?.mode === "return") {
          return;
        }
        if (treeModel.toggleEndBehaviorEnd(selectedNodeId)) {
          pendingLinkSourceNodeId = null;
          allowInitialRootTapToEdit = false;
          render();
        }
      },
      onToggleReturn: () => {
        const node = treeModel.getNodeSnapshot(selectedNodeId);
        if (!node) {
          return;
        }
        if (node.endBehavior?.mode === "return") {
          if (window.confirm(localization.t("confirm_delete_link"))) {
            treeModel.clearReturnBehavior(selectedNodeId);
          }
          allowInitialRootTapToEdit = false;
          render();
          return;
        }
        pendingLinkSourceNodeId = selectedNodeId;
        selectedNodeId = null;
        activeScreen = "map";
        openColorPaletteNodeId = null;
        allowInitialRootTapToEdit = false;
        render();
      },
      onToggleColorPalette: () => {
        pendingLinkSourceNodeId = null;
        openColorPaletteNodeId = openColorPaletteNodeId === selectedNodeId ? null : selectedNodeId;
        allowInitialRootTapToEdit = false;
        render();
      },
      onSelectColor: (color) => {
        if (treeModel.updateNodeColor(selectedNodeId, color)) {
          openColorPaletteNodeId = null;
          allowInitialRootTapToEdit = false;
          render();
        }
      },
      onDelete: () => {
        const node = treeModel.getNodeSnapshot(selectedNodeId);
        if (!node || !treeModel.isTerminalNode(selectedNodeId) || node.id === treeModel.rootId) {
          return;
        }

        const deleteTargetName = node.text.trim() || getNodeDisplayLabel(treeModel, localization, selectedNodeId);
        if (window.confirm(localization.t("confirm_delete_node", { name: deleteTargetName }))) {
          if (treeModel.deleteNode(selectedNodeId)) {
            selectedNodeId = treeModel.rootId;
            activeScreen = "map";
            openColorPaletteNodeId = null;
            pendingLinkSourceNodeId = null;
            allowInitialRootTapToEdit = false;
            render();
          }
        }
      }
    });
    animateTitleIcon = false;
  }

  render();

  return {
    destroy() {
      rootElement.innerHTML = "";
    }
  };
}
