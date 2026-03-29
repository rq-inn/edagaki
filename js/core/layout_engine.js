const NODE_WIDTH = 240;
const NODE_HEIGHT = 118;
const START_X = 48;
const START_Y = 72;
const HORIZONTAL_GAP = 144;
const VERTICAL_GAP = 72;
const TEXT_LINE_HEIGHT = 24;
const TEXTAREA_VERTICAL_PADDING = 98;
const TEXT_WRAP_CHAR_COUNT = 12;
const NODE_TEXT_ANCHOR_OFFSET = 70;
const ACTION_ROW_HEIGHT = 86;
const STATUS_ROW_HEIGHT = 32;

function estimateNodeHeight(text) {
  const normalizedText = String(text ?? "").replaceAll("\r\n", "\n");
  const lines = normalizedText.split("\n");
  const visualLineCount = Math.max(
    1,
    lines.reduce((total, line) => total + Math.max(1, Math.ceil(Array.from(line).length / TEXT_WRAP_CHAR_COUNT)), 0)
  );

  return Math.max(NODE_HEIGHT, TEXTAREA_VERTICAL_PADDING + visualLineCount * TEXT_LINE_HEIGHT);
}

function resolveNodeHeight(node) {
  const estimatedHeight = estimateNodeHeight(node?.text);
  const measuredHeight =
    typeof node?.measuredHeight === "number" && Number.isFinite(node.measuredHeight) ? node.measuredHeight : 0;
  return Math.max(estimatedHeight, measuredHeight, NODE_HEIGHT);
}

function getNodeAnchorOffset(nodeHeight) {
  return Math.min(nodeHeight - 24, NODE_TEXT_ANCHOR_OFFSET);
}

function getNodeExtraHeight(node) {
  let extraHeight = ACTION_ROW_HEIGHT;
  if (node?.endBehavior?.mode === "end" || node?.endBehavior?.mode === "return") {
    extraHeight += STATUS_ROW_HEIGHT;
  }
  return extraHeight;
}

function getReservedCardHeight(node) {
  return resolveNodeHeight(node) + getNodeExtraHeight(node);
}

function getColumnBottom(columnBottoms, columnKey) {
  return columnBottoms.get(columnKey) ?? START_Y - VERTICAL_GAP;
}

function assignNodeLayout(nodeId, nodeMap, adjacencyMap, x, anchorY, positionedNodes, layoutState, visitedSet) {
  if (visitedSet.has(nodeId)) {
    return;
  }
  visitedSet.add(nodeId);

  const node = nodeMap.get(nodeId);
  if (!node) {
    return;
  }

  node.height = resolveNodeHeight(node);
  node.anchorOffset = getNodeAnchorOffset(node.height);
  node.x = x;

  const desiredTop = anchorY - node.anchorOffset;
  const minTop = getColumnBottom(layoutState.columnBottoms, x) + VERTICAL_GAP;
  node.y = Math.max(desiredTop, minTop);
  node.anchorY = node.y + node.anchorOffset;
  positionedNodes.push(node);

  const reservedBottom = node.y + getReservedCardHeight(node);
  layoutState.columnBottoms.set(x, Math.max(getColumnBottom(layoutState.columnBottoms, x), reservedBottom));
  layoutState.globalBottom = Math.max(layoutState.globalBottom, reservedBottom);

  const childIds = adjacencyMap.get(nodeId) ?? [];
  const primaryChildId = childIds[0] ?? null;
  const branchChildIds = childIds.slice(1);

  if (primaryChildId) {
    assignNodeLayout(
      primaryChildId,
      nodeMap,
      adjacencyMap,
      x + NODE_WIDTH + HORIZONTAL_GAP,
      node.anchorY,
      positionedNodes,
      layoutState,
      visitedSet
    );
  }

  const childColumnX = x + NODE_WIDTH + HORIZONTAL_GAP;
  let childTop = Math.max(
    node.y + getReservedCardHeight(node) + VERTICAL_GAP,
    getColumnBottom(layoutState.columnBottoms, childColumnX) + VERTICAL_GAP
  );
  for (const childId of branchChildIds) {
    const childNode = nodeMap.get(childId);
    if (!childNode) {
      continue;
    }

    const childHeight = resolveNodeHeight(childNode);
    const childAnchorY = Math.max(
      childTop + getNodeAnchorOffset(childHeight),
      layoutState.globalBottom + VERTICAL_GAP + getNodeAnchorOffset(childHeight)
    );
    assignNodeLayout(
      childId,
      nodeMap,
      adjacencyMap,
      childColumnX,
      childAnchorY,
      positionedNodes,
      layoutState,
      visitedSet
    );
    const placedChild = nodeMap.get(childId);
    if (!placedChild) {
      continue;
    }
    childTop = Math.max(
      node.y + getReservedCardHeight(node) + VERTICAL_GAP,
      getColumnBottom(layoutState.columnBottoms, childColumnX) + VERTICAL_GAP
    );
  }
}

export function layoutTree(nodes, edges, rootId) {
  const nodeMap = new Map(nodes.map((node) => [node.id, { ...node, endBehavior: { ...(node.endBehavior ?? { mode: "none" }) } }]));
  const adjacencyMap = new Map();
  for (const edge of edges) {
    if (edge.edgeType !== "normal") {
      continue;
    }
    const adjacency = adjacencyMap.get(edge.from) ?? [];
    adjacency.push(edge.to);
    adjacencyMap.set(edge.from, adjacency);
  }

  const positionedNodes = [];
  const layoutState = {
    columnBottoms: new Map(),
    globalBottom: START_Y - VERTICAL_GAP
  };
  const rootNode = nodeMap.get(rootId);
  const rootHeight = resolveNodeHeight(rootNode);
  const rootAnchorY = START_Y + getNodeAnchorOffset(rootHeight);

  assignNodeLayout(rootId, nodeMap, adjacencyMap, START_X, rootAnchorY, positionedNodes, layoutState, new Set());

  const orderedNodes = positionedNodes.sort((left, right) => {
    if (left.y === right.y) {
      return left.x - right.x;
    }

    return left.y - right.y;
  });

  const maxRight = orderedNodes.reduce((value, node) => Math.max(value, node.x + NODE_WIDTH), START_X + NODE_WIDTH);
  const maxBottom = orderedNodes.reduce((value, node) => Math.max(value, node.y + getReservedCardHeight(node)), START_Y + NODE_HEIGHT);

  return {
    nodes: orderedNodes,
    metrics: {
      nodeWidth: NODE_WIDTH,
      nodeHeight: NODE_HEIGHT,
      width: maxRight + START_X,
      height: maxBottom + START_Y,
      horizontalGap: HORIZONTAL_GAP,
      verticalGap: VERTICAL_GAP
    }
  };
}
