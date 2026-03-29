export class PcInteraction {
  constructor({ treeModel, editor, confirmation, localization }) {
    this.treeModel = treeModel;
    this.editor = editor;
    this.confirmation = confirmation;
    this.localization = localization;
    this.skipBlurNodeId = null;
    this.blurRenderHandle = null;
    this.inputRenderHandle = null;
    this.pendingInputFocus = null;
    this.openColorPaletteNodeId = null;
    this.openReturnPickerNodeId = null;
    this.stoppedProblemAnimationNodeIds = new Set();
  }

  resolveNodeCaption(node) {
    const label = this.treeModel.resolveNodeDisplayLabel(node.id);
    const text = String(node.text || "").trim();
    return text.length > 0 ? `${label}: ${text}` : label;
  }

  render(focusNodeId = null, focusSelectionStart = null, focusSelectionEnd = null) {
    this.editor.render({
      focusNodeId,
      focusSelectionStart,
      focusSelectionEnd,
      onNodeSubmit: (nodeId) => this.handleNodeSubmit(nodeId),
      onNodeBlur: (nodeId) => this.handleNodeBlur(nodeId),
      onProblemInput: (nodeId) => this.handleProblemInput(nodeId),
      onNodeLayoutChange: ({ nodeId, selectionStart, selectionEnd }) =>
        this.handleNodeLayoutChange(nodeId, selectionStart, selectionEnd),
      onNextCreate: (nodeId) => this.handleNextCreate(nodeId),
      onBranchCreate: (nodeId) => this.handleBranchCreate(nodeId),
      onDeleteRequest: (nodeId) => this.handleDeleteRequest(nodeId),
      onFinalizeRequest: (nodeId) => this.handleFinalizeRequest(nodeId),
      onReturnToggle: (nodeId) => this.handleReturnToggle(nodeId),
      onReturnTargetPick: (sourceNodeId, targetNodeId) => this.handleReturnTargetPick(sourceNodeId, targetNodeId),
      onColorPaletteToggle: (nodeId) => this.handleColorPaletteToggle(nodeId),
      onColorSelect: (nodeId, color) => this.handleColorSelect(nodeId, color),
      openColorPaletteNodeId: this.openColorPaletteNodeId,
      openReturnPickerNodeId: this.openReturnPickerNodeId,
      shouldAnimateProblemNode: (nodeId) => !this.stoppedProblemAnimationNodeIds.has(nodeId)
    });
  }

  handleProblemInput(nodeId) {
    this.stoppedProblemAnimationNodeIds.add(nodeId);
  }

  handleNodeSubmit(nodeId) {
    this.skipBlurNodeId = nodeId;
    const nextNode = this.treeModel.createNextNode(nodeId);
    if (nextNode) {
      this.openColorPaletteNodeId = null;
      this.openReturnPickerNodeId = null;
      this.render(nextNode.id);
      window.setTimeout(() => {
        if (this.skipBlurNodeId === nodeId) {
          this.skipBlurNodeId = null;
        }
      }, 0);
    }
  }

  handleNextCreate(nodeId) {
    const node = this.treeModel.getNodeSnapshot(nodeId);
    if (node?.endBehavior?.mode === "end" || node?.endBehavior?.mode === "return") {
      return;
    }
    this.handleNodeSubmit(nodeId);
  }

  handleNodeBlur(nodeId) {
    if (this.skipBlurNodeId === nodeId) {
      this.skipBlurNodeId = null;
      return;
    }

    if (this.openReturnPickerNodeId) {
      return;
    }

    if (this.blurRenderHandle) {
      window.clearTimeout(this.blurRenderHandle);
    }

    this.blurRenderHandle = window.setTimeout(() => {
      this.blurRenderHandle = null;
      const activeElement = document.activeElement;
      if (activeElement?.closest?.(".why-node, .node-action-button, .node-delete-button, .node-return-panel, .node-color-palette, .node-color-swatch")) {
        return;
      }
      this.render(nodeId);
    }, 0);
  }

  handleNodeLayoutChange(nodeId, selectionStart, selectionEnd) {
    this.pendingInputFocus = { nodeId, selectionStart, selectionEnd };
    if (this.inputRenderHandle) {
      return;
    }

    this.inputRenderHandle = window.requestAnimationFrame(() => {
      this.inputRenderHandle = null;
      const focus = this.pendingInputFocus;
      this.pendingInputFocus = null;
      if (!focus) {
        return;
      }
      this.render(focus.nodeId, focus.selectionStart, focus.selectionEnd);
    });
  }

  handleBranchCreate(nodeId) {
    const branchNode = this.treeModel.createBranchNode(nodeId);
    if (branchNode) {
      this.openColorPaletteNodeId = null;
      this.openReturnPickerNodeId = null;
      this.render(branchNode.id);
    }
  }

  handleDeleteRequest(nodeId) {
    const node = this.treeModel.getNodeSnapshot(nodeId);
    if (!node || !this.treeModel.isTerminalNode(nodeId) || node.id === this.treeModel.rootId) {
      return;
    }

    const confirmed = this.confirmation(
      this.localization.t("confirm_delete_node", { name: node.text.trim() || this.resolveNodeCaption(node) })
    );
    if (!confirmed) {
      return;
    }

    if (this.treeModel.deleteNode(nodeId)) {
      this.openColorPaletteNodeId = null;
      this.openReturnPickerNodeId = null;
      this.render(this.treeModel.rootId);
    }
  }

  handleFinalizeRequest(nodeId) {
    if (this.treeModel.toggleEndBehaviorEnd(nodeId)) {
      this.openColorPaletteNodeId = null;
      this.openReturnPickerNodeId = null;
      this.render(nodeId);
    }
  }

  handleReturnToggle(nodeId) {
    if (this.openReturnPickerNodeId === nodeId) {
      this.openReturnPickerNodeId = null;
      this.render(nodeId);
      return;
    }
    this.openColorPaletteNodeId = null;
    this.openReturnPickerNodeId = nodeId;
    this.render(nodeId);
  }

  handleReturnTargetPick(sourceNodeId, targetNodeId) {
    if (this.openReturnPickerNodeId !== sourceNodeId) {
      return;
    }
    const label = this.treeModel.resolveNodeDisplayLabel(targetNodeId);
    if (this.treeModel.setEndBehaviorReturn(sourceNodeId, targetNodeId, label)) {
      this.openReturnPickerNodeId = null;
      this.render(sourceNodeId);
    }
  }

  handleColorPaletteToggle(nodeId) {
    this.openReturnPickerNodeId = null;
    this.openColorPaletteNodeId = this.openColorPaletteNodeId === nodeId ? null : nodeId;
    this.render(nodeId);
  }

  handleColorSelect(nodeId, color) {
    if (this.treeModel.updateNodeColor(nodeId, color)) {
      this.openColorPaletteNodeId = null;
      this.render(nodeId);
    }
  }
}
