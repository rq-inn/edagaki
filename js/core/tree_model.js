const APP_NAME = "branch-logic-sheet";
const APP_VERSION = "2.0.0";
const MAX_DEPTH = 256;
const COLOR_NAMES = new Set(["red", "orange", "yellow", "green", "teal", "blue", "indigo", "purple", "pink", "brown", "gray", "black"]);
const NODE_TYPES = new Set(["problem", "process"]);

let translate = (key, params = {}) => `${key}${Object.keys(params).length ? `:${JSON.stringify(params)}` : ""}`;

function t(key, params) {
  return translate(key, params);
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function cloneEndBehavior(endBehavior = { mode: "none" }) {
  return {
    mode: endBehavior.mode ?? "none",
    ...(typeof endBehavior.targetNodeId === "string" ? { targetNodeId: endBehavior.targetNodeId } : {}),
    ...(typeof endBehavior.label === "string" ? { label: endBehavior.label } : {})
  };
}

function cloneNode(node) {
  return {
    ...node,
    endBehavior: cloneEndBehavior(node.endBehavior)
  };
}

function cloneEdge(edge) {
  return { ...edge };
}

function buildNodeId(sequence) {
  return `node_${sequence}`;
}

function buildEdgeId(sequence) {
  return `edge_${sequence}`;
}

function parseNumericSuffix(id, prefix) {
  const match = new RegExp(`^${prefix}_(\\d+)$`).exec(String(id ?? ""));
  return match ? Number.parseInt(match[1], 10) : Number.MAX_SAFE_INTEGER;
}

function buildLabelMapForNodes(rootId, getChildren) {
  const labelMap = new Map();

  const visit = (nodeId, mainIndex, branchIndex) => {
    if (nodeId !== rootId) {
      labelMap.set(nodeId, `${branchIndex}-${mainIndex}`);
    }

    const children = getChildren(nodeId);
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

  const rootChildren = getChildren(rootId);
  if (rootChildren[0]) {
    visit(rootChildren[0].id, 1, 1);
    rootChildren.slice(1).forEach((child, index) => {
      visit(child.id, 1, index + 2);
    });
  }

  return labelMap;
}

export function setTreeModelMessageResolver(resolver) {
  if (typeof resolver === "function") {
    translate = resolver;
  }
}

export class TreeModel {
  constructor() {
    this.nodeSequence = 1;
    this.edgeSequence = 1;
    this.nodes = [];
    this.edges = [];
    this.title = "";
    this.view = {};
    this.rootId = null;
    this.createRootNode();
  }

  static validateSerializedTree(payload) {
    if (!isPlainObject(payload)) {
      throw new Error(t("error_payload_root_invalid"));
    }

    if (payload.app !== APP_NAME) {
      throw new Error(t("error_payload_app_mismatch"));
    }

    if (typeof payload.version !== "string" || payload.version.length === 0) {
      throw new Error(t("error_payload_version_invalid"));
    }

    if (!isPlainObject(payload.meta) || typeof payload.meta.rootNodeId !== "string" || payload.meta.rootNodeId.length === 0) {
      throw new Error(t("error_payload_meta_invalid"));
    }

    if (!Array.isArray(payload.nodes) || payload.nodes.length === 0) {
      throw new Error(t("error_payload_nodes_invalid"));
    }

    if (!Array.isArray(payload.edges)) {
      throw new Error(t("error_payload_edges_invalid"));
    }

    const nodeIds = new Set();
    for (const node of payload.nodes) {
      if (!isPlainObject(node)) {
        throw new Error(t("error_node_invalid"));
      }

      const requiredKeys = ["id", "type", "text", "x", "y", "depth", "color", "endBehavior"];
      for (const key of requiredKeys) {
        if (!(key in node)) {
          throw new Error(t("error_node_required", { key }));
        }
      }

      if (typeof node.id !== "string" || node.id.length === 0 || nodeIds.has(node.id)) {
        throw new Error(t("error_node_id_invalid"));
      }

      if (!NODE_TYPES.has(node.type)) {
        throw new Error(t("error_node_invalid"));
      }

      if (typeof node.text !== "string") {
        throw new Error(t("error_node_invalid"));
      }

      if (!isFiniteNumber(node.x) || !isFiniteNumber(node.y)) {
        throw new Error(t("error_node_invalid"));
      }

      if (!Number.isInteger(node.depth) || node.depth < 0 || node.depth > MAX_DEPTH) {
        throw new Error(t("error_depth_invalid"));
      }

      if (!COLOR_NAMES.has(node.color)) {
        throw new Error(t("error_color_invalid"));
      }

      if (!isPlainObject(node.endBehavior)) {
        throw new Error(t("error_end_behavior_invalid"));
      }

      const mode = node.endBehavior.mode ?? "none";
      if (!["none", "end", "return"].includes(mode)) {
        throw new Error(t("error_end_behavior_invalid"));
      }

      if (mode === "return") {
        if (typeof node.endBehavior.targetNodeId !== "string" || node.endBehavior.targetNodeId.length === 0) {
          throw new Error(t("error_return_target_invalid"));
        }
        if (typeof node.endBehavior.label !== "string") {
          throw new Error(t("error_end_behavior_invalid"));
        }
      }

      nodeIds.add(node.id);
    }

    if (!nodeIds.has(payload.meta.rootNodeId)) {
      throw new Error(t("error_payload_root_missing"));
    }

    const edgeIds = new Set();
    for (const edge of payload.edges) {
      if (!isPlainObject(edge)) {
        throw new Error(t("error_edge_invalid"));
      }

      const requiredKeys = ["id", "from", "to", "edgeType"];
      for (const key of requiredKeys) {
        if (!(key in edge)) {
          throw new Error(t("error_edge_required", { key }));
        }
      }

      if (typeof edge.id !== "string" || edge.id.length === 0 || edgeIds.has(edge.id)) {
        throw new Error(t("error_edge_id_invalid"));
      }

      if (typeof edge.from !== "string" || typeof edge.to !== "string" || edge.edgeType !== "normal") {
        throw new Error(t("error_edge_invalid"));
      }

      if (!nodeIds.has(edge.from) || !nodeIds.has(edge.to)) {
        throw new Error(t("error_edge_reference_invalid"));
      }

      edgeIds.add(edge.id);
    }

    for (const node of payload.nodes) {
      if (node.endBehavior.mode === "return" && !nodeIds.has(node.endBehavior.targetNodeId)) {
        throw new Error(t("error_return_target_invalid"));
      }
    }

    const rootNode = payload.nodes.find((node) => node.id === payload.meta.rootNodeId);
    if (!rootNode || rootNode.type !== "problem") {
      throw new Error(t("error_payload_root_missing"));
    }

    return true;
  }

  static createFromSerializedTree(payload) {
    TreeModel.validateSerializedTree(payload);

    const model = new TreeModel();
    model.rootId = payload.meta.rootNodeId;
    model.title = typeof payload.meta.title === "string" ? payload.meta.title : "";
    model.view = isPlainObject(payload.view) ? { ...payload.view } : {};
    model.nodes = payload.nodes.map((node) => cloneNode(node));
    model.edges = payload.edges.map((edge) => cloneEdge(edge));
    model.nodeSequence =
      model.nodes.reduce((maxValue, node) => {
        const match = /^node_(\d+)$/.exec(node.id);
        return Math.max(maxValue, match ? Number.parseInt(match[1], 10) : 0);
      }, 0) + 1;
    model.edgeSequence =
      model.edges.reduce((maxValue, edge) => {
        const match = /^edge_(\d+)$/.exec(edge.id);
        return Math.max(maxValue, match ? Number.parseInt(match[1], 10) : 0);
      }, 0) + 1;
    return model;
  }

  createRootNode() {
    const rootNode = {
      id: buildNodeId(this.nodeSequence++),
      type: "problem",
      text: "",
      x: 0,
      y: 0,
      depth: 0,
      color: "blue",
      endBehavior: { mode: "none" }
    };

    this.nodes.push(rootNode);
    this.rootId = rootNode.id;
  }

  replaceFromSerializedTree(payload) {
    const restoredModel = TreeModel.createFromSerializedTree(payload);
    this.nodeSequence = restoredModel.nodeSequence;
    this.edgeSequence = restoredModel.edgeSequence;
    this.nodes = restoredModel.nodes;
    this.edges = restoredModel.edges;
    this.title = restoredModel.title;
    this.view = restoredModel.view;
    this.rootId = restoredModel.rootId;
    this.refreshReturnBehaviorLabels();
  }

  serialize() {
    return {
      app: APP_NAME,
      version: APP_VERSION,
      meta: {
        title: this.title,
        rootNodeId: this.rootId
      },
      nodes: this.getNodes(),
      edges: this.getEdges(),
      view: { ...this.view }
    };
  }

  getNodes() {
    return this.nodes.map(cloneNode);
  }

  getEdges() {
    return this.edges.map(cloneEdge);
  }

  getNodeById(nodeId) {
    return this.nodes.find((node) => node.id === nodeId) ?? null;
  }

  getNodeSnapshot(nodeId) {
    const node = this.getNodeById(nodeId);
    return node ? cloneNode(node) : null;
  }

  getOutgoingEdges(nodeId) {
    return this.edges
      .filter((edge) => edge.from === nodeId)
      .sort((left, right) => parseNumericSuffix(left.id, "edge") - parseNumericSuffix(right.id, "edge"))
      .map(cloneEdge);
  }

  getIncomingEdges(nodeId) {
    return this.edges
      .filter((edge) => edge.to === nodeId)
      .sort((left, right) => parseNumericSuffix(left.id, "edge") - parseNumericSuffix(right.id, "edge"))
      .map(cloneEdge);
  }

  getParentNode(nodeId) {
    const incomingEdge = this.getIncomingEdges(nodeId)[0];
    return incomingEdge ? this.getNodeSnapshot(incomingEdge.from) : null;
  }

  getChildren(nodeId) {
    return this.getOutgoingEdges(nodeId)
      .map((edge) => this.getNodeById(edge.to))
      .filter(Boolean)
      .map(cloneNode);
  }

  getPrimaryChild(nodeId) {
    return this.getChildren(nodeId)[0] ?? null;
  }

  getBranchChildren(nodeId) {
    return this.getChildren(nodeId).slice(1);
  }

  buildLabelMap() {
    return buildLabelMapForNodes(this.rootId, (nodeId) =>
      this.getOutgoingEdges(nodeId)
        .map((edge) => this.getNodeById(edge.to))
        .filter(Boolean)
    );
  }

  resolveNodeDisplayLabel(nodeId) {
    const node = this.getNodeById(nodeId);
    if (!node) {
      return t("node_label_root");
    }

    if (node.endBehavior?.mode === "end") {
      return t("button_terminal");
    }

    if (node.id === this.rootId) {
      return t("node_label_root");
    }

    const labelMap = this.buildLabelMap();
    return t("node_label_step", { depth: labelMap.get(node.id) ?? String(node.depth) });
  }

  refreshReturnBehaviorLabels() {
    for (const node of this.nodes) {
      if (node.endBehavior?.mode === "return" && typeof node.endBehavior.targetNodeId === "string") {
        node.endBehavior.label = this.resolveNodeDisplayLabel(node.endBehavior.targetNodeId);
      }
    }
  }

  getReturnCandidates(nodeId) {
    return this.nodes.filter((node) => node.id !== nodeId).map(cloneNode);
  }

  hasOutgoingEdges(nodeId) {
    return this.edges.some((edge) => edge.from === nodeId);
  }

  isTerminalNode(nodeId) {
    return !this.hasOutgoingEdges(nodeId);
  }

  canCreateBranchFromNode(nodeId) {
    const node = this.getNodeById(nodeId);
    if (!node || node.id === this.rootId) {
      return false;
    }

    const parentNode = this.getParentNode(nodeId);
    return Boolean(parentNode) && parentNode.depth < MAX_DEPTH;
  }

  updateNodeText(nodeId, text) {
    const targetNode = this.getNodeById(nodeId);
    if (targetNode) {
      targetNode.text = text;
    }
  }

  updateNodeMeasuredHeight(nodeId, measuredHeight) {
    const targetNode = this.getNodeById(nodeId);
    if (!targetNode) {
      return false;
    }

    if (typeof measuredHeight === "number" && Number.isFinite(measuredHeight) && measuredHeight > 0) {
      if (targetNode.measuredHeight === measuredHeight) {
        return false;
      }
      targetNode.measuredHeight = measuredHeight;
      return true;
    }

    return false;
  }

  updateNodeColor(nodeId, color) {
    const targetNode = this.getNodeById(nodeId);
    if (!targetNode || !COLOR_NAMES.has(color)) {
      return false;
    }

    targetNode.color = color;
    return true;
  }

  cycleNodeColor(nodeId) {
    const palette = ["red", "orange", "yellow", "green", "teal", "blue", "indigo", "purple", "pink", "brown", "gray", "black"];
    const targetNode = this.getNodeById(nodeId);
    if (!targetNode) {
      return null;
    }

    const currentIndex = Math.max(0, palette.indexOf(targetNode.color));
    targetNode.color = palette[(currentIndex + 1) % palette.length];
    return targetNode.color;
  }

  createChildNode(parentNodeId) {
    const parentNode = this.getNodeById(parentNodeId);
    if (!parentNode || parentNode.depth >= MAX_DEPTH) {
      return null;
    }

    const childNode = {
      id: buildNodeId(this.nodeSequence++),
      type: "process",
      text: "",
      x: 0,
      y: 0,
      depth: Math.min(parentNode.depth + 1, MAX_DEPTH),
      color: "blue",
      endBehavior: { mode: "none" }
    };
    const edge = {
      id: buildEdgeId(this.edgeSequence++),
      from: parentNode.id,
      to: childNode.id,
      edgeType: "normal"
    };

    this.nodes.push(childNode);
    this.edges.push(edge);
    parentNode.endBehavior = { mode: "none" };
    this.refreshReturnBehaviorLabels();
    return cloneNode(childNode);
  }

  createNextNode(currentNodeId) {
    const primaryChild = this.getPrimaryChild(currentNodeId);
    if (primaryChild) {
      return primaryChild;
    }
    return this.createChildNode(currentNodeId);
  }

  createBranchNode(sourceNodeId) {
    if (!this.canCreateBranchFromNode(sourceNodeId)) {
      return null;
    }

    const parentNode = this.getParentNode(sourceNodeId);
    if (!parentNode) {
      return null;
    }

    return this.createChildNode(parentNode.id);
  }

  setEndBehaviorEnd(nodeId) {
    const node = this.getNodeById(nodeId);
    if (!node || node.id === this.rootId || !this.isTerminalNode(nodeId)) {
      return false;
    }

    node.endBehavior = { mode: "end" };
    node.color = "black";
    this.refreshReturnBehaviorLabels();
    return true;
  }

  toggleEndBehaviorEnd(nodeId) {
    const node = this.getNodeById(nodeId);
    if (!node || node.id === this.rootId || !this.isTerminalNode(nodeId)) {
      return false;
    }

    if (node.endBehavior?.mode === "end") {
      node.endBehavior = { mode: "none" };
      node.color = "blue";
      this.refreshReturnBehaviorLabels();
      return true;
    }

    node.endBehavior = { mode: "end" };
    node.color = "black";
    this.refreshReturnBehaviorLabels();
    return true;
  }

  setEndBehaviorReturn(nodeId, targetNodeId, label) {
    const node = this.getNodeById(nodeId);
    const targetNode = this.getNodeById(targetNodeId);
    if (!node || !targetNode || node.id === this.rootId || node.id === targetNode.id || !this.isTerminalNode(nodeId)) {
      return false;
    }

    node.endBehavior = {
      mode: "return",
      targetNodeId,
      label: this.resolveNodeDisplayLabel(targetNodeId) || String(label ?? "").trim()
    };
    node.color = "gray";
    this.refreshReturnBehaviorLabels();
    return true;
  }

  clearReturnBehavior(nodeId) {
    const node = this.getNodeById(nodeId);
    if (!node || node.id === this.rootId || !this.isTerminalNode(nodeId)) {
      return false;
    }

    node.endBehavior = { mode: "none" };
    node.color = "blue";
    this.refreshReturnBehaviorLabels();
    return true;
  }

  applyNodePositions(layoutNodes) {
    const positionMap = new Map(layoutNodes.map((node) => [node.id, node]));
    for (const node of this.nodes) {
      const layoutNode = positionMap.get(node.id);
      if (layoutNode) {
        node.x = layoutNode.x;
        node.y = layoutNode.y;
      }
    }
  }

  deleteNode(nodeId) {
    const node = this.getNodeById(nodeId);
    if (!node || node.id === this.rootId || !this.isTerminalNode(nodeId)) {
      return false;
    }

    this.edges = this.edges.filter((edge) => edge.to !== nodeId && edge.from !== nodeId);
    this.nodes = this.nodes.filter((item) => item.id !== nodeId);
    for (const item of this.nodes) {
      if (item.endBehavior?.mode === "return" && item.endBehavior.targetNodeId === nodeId) {
        item.endBehavior = { mode: "none" };
      }
    }
    this.refreshReturnBehaviorLabels();
    return true;
  }
}
