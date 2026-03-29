const NODE_TEXT_ANCHOR_OFFSET = 70;

function createSvgElement(tagName) {
  return document.createElementNS("http://www.w3.org/2000/svg", tagName);
}

function getNodeAnchorY(node, nodeHeight) {
  return node.y + Math.min(nodeHeight - 24, NODE_TEXT_ANCHOR_OFFSET);
}

function buildConnectionPath(fromNode, toNode, metrics) {
  const startX = fromNode.x + metrics.nodeWidth;
  const startY = getNodeAnchorY(fromNode, fromNode.height ?? metrics.nodeHeight);
  const endX = toNode.x;
  const endY = getNodeAnchorY(toNode, toNode.height ?? metrics.nodeHeight);
  const elbowX = startX + metrics.horizontalGap / 2;

  return `M ${startX} ${startY} L ${elbowX} ${startY} L ${elbowX} ${endY} L ${endX} ${endY}`;
}

export function renderConnections(svgElement, nodes, edges, metrics) {
  const nodeMap = new Map(nodes.map((node) => [node.id, node]));
  svgElement.innerHTML = "";
  svgElement.setAttribute("width", `${metrics.width}`);
  svgElement.setAttribute("height", `${metrics.height}`);
  svgElement.setAttribute("viewBox", `0 0 ${metrics.width} ${metrics.height}`);

  for (const edge of edges) {
    if (edge.edgeType !== "normal") {
      continue;
    }

    const fromNode = nodeMap.get(edge.from);
    const toNode = nodeMap.get(edge.to);
    if (!fromNode || !toNode) {
      continue;
    }

    const line = createSvgElement("path");
    line.setAttribute("d", buildConnectionPath(fromNode, toNode, metrics));
    line.setAttribute("fill", "none");
    line.setAttribute("stroke", "#7b6c62");
    line.setAttribute("stroke-width", "2.5");
    line.setAttribute("stroke-linecap", "round");
    line.setAttribute("stroke-linejoin", "round");
    line.style.pointerEvents = "none";
    svgElement.appendChild(line);
  }
}
