// Marks the open tab of an actor sheet in freshly rendered HTML. The template renders every tab
// closed and the sheet opens the right one a moment later; a field being typed in must be visible
// again before it gets its focus back (a hidden field cannot take the focus).
export function applyActiveSheetTab(root, tab) {
  const tabId = String(tab || "").trim();
  if (!root?.querySelectorAll || !tabId) return false;
  let found = false;
  for (const link of root.querySelectorAll(".sheet-tabs .item[data-tab]")) {
    link.classList.toggle("active", link.dataset.tab === tabId);
  }
  for (const section of root.querySelectorAll(".sheet-body > .tab[data-tab]")) {
    const active = section.dataset.tab === tabId;
    section.classList.toggle("active", active);
    found = found || active;
  }
  return found;
}
