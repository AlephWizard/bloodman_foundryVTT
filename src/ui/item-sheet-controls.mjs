import { getSheetElementWrapper } from "../sheets/sheet-dom.mjs";
function getSheetRoot(sheet, htmlLike = null) {
  return htmlLike?.find ? htmlLike : getSheetElementWrapper(sheet);
}

export function createItemSheetControlsController({
  getFilePickerClass = () => null,
  renderFilePickerSafely = () => false,
  warn = () => {},
  isPriceManagedItemType = () => false,
  resolveSaleManualFlag = () => false,
  resolveItemPricePreviewUiState = () => ({
    invalid: false,
    errorMessage: "",
    nextSaleValue: "",
    ariaInvalid: "false"
  }),
  playItemAudio = null,
  resolveDeferredRoot = (_previous, next) => next,
  queueUiMicrotask = callback => {
    callback?.();
    return null;
  },
  clearUiMicrotask = () => {}
} = {}) {
  // field: "audioFile" (sound of the item when used) or "reloadAudioFile" (reload sound).
  function openItemAudioFilePicker(sheet, field = "audioFile") {
    if (!sheet?.item) return false;
    const FilePickerClass = getFilePickerClass();
    if (typeof FilePickerClass !== "function") {
      warn("Selection audio impossible: FilePicker indisponible.");
      return false;
    }

    const current = String(sheet.item.system?.[field] || "").trim();
    const picker = new FilePickerClass({
      type: "audio",
      current,
      callback: async path => {
        const nextPath = String(path || "").trim();
        if (!nextPath || nextPath === current) return;
        await sheet.item.update({ [`system.${field}`]: nextPath });
      }
    });
    return renderFilePickerSafely(picker, "item-audio-file-picker");
  }

  async function playItemAudioPreview(sheet, field = "audioFile") {
    if (!sheet?.item || typeof playItemAudio !== "function") return false;
    const options = { delayMs: 0, broadcast: false };
    if (field !== "audioFile") options.field = field;
    return playItemAudio(sheet.item, options);
  }

  // Each sound field tells which item field it edits (data-audio-field), the use sound by default.
  function getAudioFieldFromEvent(ev) {
    const container = ev?.currentTarget?.closest?.(".bm-item-audio-field");
    return String(container?.dataset?.audioField || "audioFile").trim() || "audioFile";
  }

  function activateAudioFilePickerListeners(sheet, html) {
    const audioPreviewButtons = html?.find?.(".bm-item-audio-field .bm-item-audio-preview");
    const audioPickerButtons = html?.find?.(".bm-item-audio-field .file-picker");
    if (!audioPreviewButtons && !audioPickerButtons) return false;
    audioPreviewButtons?.off?.("click");
    audioPreviewButtons?.on?.("click", ev => {
      ev.preventDefault?.();
      ev.stopPropagation?.();
      void playItemAudioPreview(sheet, getAudioFieldFromEvent(ev));
    });
    audioPickerButtons?.off?.("click");
    audioPickerButtons?.on?.("click", ev => {
      ev.preventDefault?.();
      ev.stopPropagation?.();
      openItemAudioFilePicker(sheet, getAudioFieldFromEvent(ev));
    });
    return true;
  }

  function clearQueuedPricePreviewRefresh(sheet) {
    clearUiMicrotask(sheet?._pricePreviewRefreshTaskId);
    sheet._pricePreviewRefreshTaskId = null;
    sheet._queuedPricePreviewRoot = null;
  }

  function queuePricePreviewRefresh(sheet, rootLike = null) {
    sheet._queuedPricePreviewRoot = resolveDeferredRoot(sheet._queuedPricePreviewRoot, rootLike);
    if (sheet._pricePreviewRefreshTaskId != null) return;
    sheet._pricePreviewRefreshTaskId = queueUiMicrotask(() => {
      sheet._pricePreviewRefreshTaskId = null;
      const root = sheet._queuedPricePreviewRoot?.find ? sheet._queuedPricePreviewRoot : getSheetElementWrapper(sheet);
      sheet._queuedPricePreviewRoot = null;
      refreshPricePreview(sheet, root);
    });
  }

  function syncPricePreviewSaleManualState(sheet, htmlLike = null) {
    if (!isPriceManagedItemType(sheet?.item?.type)) return false;
    const root = getSheetRoot(sheet, htmlLike);
    if (!root?.length) return false;
    const priceInput = root.find("input[name='system.price']").first();
    const saleInput = root.find("input[name='system.salePrice']").first();
    if (!priceInput.length || !saleInput.length) return false;
    const manual = resolveSaleManualFlag(priceInput.val(), saleInput.val());
    saleInput.attr("data-sale-manual", manual ? "true" : "false");
    return manual;
  }

  function refreshPricePreview(sheet, htmlLike = null) {
    if (!isPriceManagedItemType(sheet?.item?.type)) return;
    const root = getSheetRoot(sheet, htmlLike);
    if (!root?.length) return;
    const priceInput = root.find("input[name='system.price']").first();
    const saleInput = root.find("input[name='system.salePrice']").first();
    const errorNode = root.find("[data-price-error]").first();
    if (!priceInput.length || !saleInput.length || !errorNode.length) return;
    const saleManual = saleInput.attr("data-sale-manual") === "true";
    const uiState = resolveItemPricePreviewUiState({
      priceValue: priceInput.val(),
      saleValue: saleInput.val(),
      saleManual
    });
    if (!saleManual && String(saleInput.val() ?? "") !== uiState.nextSaleValue) {
      saleInput.val(uiState.nextSaleValue);
    }
    errorNode.text(uiState.errorMessage || "");
    priceInput.toggleClass("is-invalid", uiState.invalid);
    priceInput.attr("aria-invalid", uiState.ariaInvalid);
  }

  function activatePricePreviewListeners(sheet, html) {
    if (!isPriceManagedItemType(sheet?.item?.type)) return;
    const refresh = () => queuePricePreviewRefresh(sheet, html);
    // The sheet frame is kept between redraws: drop the previous copy of these listeners first.
    html.off(".bloodmanPrice");
    html.on("input.bloodmanPrice change.bloodmanPrice blur.bloodmanPrice", "input[name='system.price']", () => {
      refresh();
    });
    html.on("input.bloodmanPrice change.bloodmanPrice blur.bloodmanPrice", "input[name='system.salePrice']", () => {
      syncPricePreviewSaleManualState(sheet, html);
      refresh();
    });
    syncPricePreviewSaleManualState(sheet, html);
    refreshPricePreview(sheet, html);
  }

  return {
    openItemAudioFilePicker,
    playItemAudioPreview,
    activateAudioFilePickerListeners,
    clearQueuedPricePreviewRefresh,
    queuePricePreviewRefresh,
    syncPricePreviewSaleManualState,
    refreshPricePreview,
    activatePricePreviewListeners
  };
}
