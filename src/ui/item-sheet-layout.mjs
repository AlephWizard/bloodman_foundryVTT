import { getSheetElementWrapper } from "../sheets/sheet-dom.mjs";

// Auto-growing text areas of the item sheet (notes, history...).
function defaultGetWindow() {
  return globalThis;
}

function defaultResolveTextareaAutoGrowState() {
  return {
    minHeight: 40,
    contentHeight: 40,
    nextHeight: 40,
    overflowY: "hidden"
  };
}

function isTextareaLike(value, TextAreaClass) {
  if (!value) return false;
  if (typeof TextAreaClass === "function" && value instanceof TextAreaClass) return true;
  return String(value.tagName || "").toUpperCase() === "TEXTAREA";
}

export function createItemSheetLayoutController({
  resolveTextareaAutoGrowState = defaultResolveTextareaAutoGrowState,
  resolveDeferredRoot = (_previous, next) => next,
  queueUiMicrotask = callback => {
    callback?.();
    return null;
  },
  clearUiMicrotask = () => {},
  getWindow = defaultGetWindow,
  getHTMLTextAreaElementClass = () => globalThis.HTMLTextAreaElement
} = {}) {
  function clearQueuedItemSheetAutoGrowRefresh(sheet) {
    clearUiMicrotask(sheet?._itemSheetAutoGrowRefreshTaskId);
    sheet._itemSheetAutoGrowRefreshTaskId = null;
    sheet._queuedItemSheetAutoGrowRoot = null;
  }

  function resizeItemSheetAutoGrowTextarea(_sheet, textarea) {
    const TextAreaClass = getHTMLTextAreaElementClass();
    if (!isTextareaLike(textarea, TextAreaClass)) return;
    textarea.style.maxHeight = "";
    textarea.style.height = "auto";
    const windowRef = getWindow();
    const computedStyle = windowRef?.getComputedStyle ? windowRef.getComputedStyle(textarea) : null;
    const layout = resolveTextareaAutoGrowState({
      style: computedStyle,
      rows: textarea.getAttribute?.("rows"),
      minRows: textarea.dataset?.autogrowMinRows,
      maxRows: textarea.dataset?.autogrowMaxRows,
      scrollHeight: textarea.scrollHeight
    });
    const requestedMaxHeight = Number(textarea.dataset?.autogrowMaxHeightPx);
    const maxHeightPx = Number.isFinite(requestedMaxHeight) && requestedMaxHeight > 0
      ? Math.max(layout.minHeight, Math.round(requestedMaxHeight))
      : 0;
    const nextHeight = maxHeightPx > 0
      ? Math.min(layout.nextHeight, maxHeightPx)
      : layout.nextHeight;
    const overflowY = maxHeightPx > 0 && layout.contentHeight > nextHeight
      ? "auto"
      : layout.overflowY;
    textarea.style.height = `${nextHeight}px`;
    textarea.style.maxHeight = maxHeightPx > 0 ? `${maxHeightPx}px` : "";
    textarea.style.overflowY = overflowY;
  }

  function refreshItemSheetAutoGrowTextareas(sheet, htmlLike = null) {
    const root = htmlLike?.find ? htmlLike : getSheetElementWrapper(sheet);
    if (!root?.length) return;
    const fields = root.find("textarea[data-autogrow='true']");
    if (!fields.length) return;
    fields.each((_index, textarea) => {
      resizeItemSheetAutoGrowTextarea(sheet, textarea);
    });
  }

  function queueItemSheetAutoGrowTextareaRefresh(sheet, rootLike = null) {
    sheet._queuedItemSheetAutoGrowRoot = resolveDeferredRoot(sheet._queuedItemSheetAutoGrowRoot, rootLike);
    if (sheet._itemSheetAutoGrowRefreshTaskId != null) return;
    sheet._itemSheetAutoGrowRefreshTaskId = queueUiMicrotask(() => {
      sheet._itemSheetAutoGrowRefreshTaskId = null;
      const root = sheet._queuedItemSheetAutoGrowRoot?.find ? sheet._queuedItemSheetAutoGrowRoot : getSheetElementWrapper(sheet);
      sheet._queuedItemSheetAutoGrowRoot = null;
      refreshItemSheetAutoGrowTextareas(sheet, root);
    });
  }

  return {
    clearQueuedItemSheetAutoGrowRefresh,
    resizeItemSheetAutoGrowTextarea,
    refreshItemSheetAutoGrowTextareas,
    queueItemSheetAutoGrowTextareaRefresh
  };
}
