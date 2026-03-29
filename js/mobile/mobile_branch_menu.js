function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function createMobileBranchMenu({ node, canCreateBranch, localization, onCreateBranch, onOpenEditor }) {
  function close(menuElement) {
    menuElement.remove();
  }

  return {
    open() {
      const canBranch = Boolean(node) && canCreateBranch;
      const menu = document.createElement("div");
      menu.className = "mobile-branch-menu";
      menu.innerHTML = `
        <div class="mobile-branch-backdrop"></div>
        <div class="mobile-branch-sheet">
          <p class="mobile-eyebrow">${escapeHtml(localization.t("button_add_branch"))}</p>
          <h2>${node ? escapeHtml(node.text || localization.t("node_label_root")) : escapeHtml(localization.t("node_label_root"))}</h2>
          <button class="action-button" type="button" data-action="edit">${escapeHtml(localization.t("button_edit_node"))}</button>
          <button class="action-button" type="button" data-action="branch" ${canBranch ? "" : "disabled"}>${escapeHtml(localization.t("button_add_branch"))}</button>
          ${canBranch ? "" : `<p class="mobile-inline-hint">${escapeHtml(localization.t("hint_branch_add"))}</p>`}
          <button class="action-button" type="button" data-action="close">${escapeHtml(localization.t("button_close"))}</button>
        </div>
      `;

      menu.querySelector(".mobile-branch-backdrop").addEventListener("click", () => close(menu));
      menu.querySelector('[data-action="close"]').addEventListener("click", () => close(menu));
      menu.querySelector('[data-action="edit"]').addEventListener("click", () => {
        close(menu);
        onOpenEditor();
      });
      menu.querySelector('[data-action="branch"]').addEventListener("click", () => {
        if (!canBranch) {
          return;
        }

        close(menu);
        onCreateBranch();
      });

      document.body.appendChild(menu);
    }
  };
}
