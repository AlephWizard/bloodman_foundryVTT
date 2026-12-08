import { bmLog } from "../core/logger.mjs";
import { getDialogClass, getDialogV2Class } from "../compat/index.mjs";

export function toDialogHtmlLike(dialogInstance) {
  const jq = globalThis.jQuery || globalThis.$;
  const element = dialogInstance?.form || dialogInstance?.element || null;
  if (typeof jq === "function" && typeof HTMLElement !== "undefined" && element instanceof HTMLElement) return jq(element);
  return element;
}

// The BLOODMAN logo at the start of the window header, as on the sheets.
export function renderBloodmanDialogBrand(dialogInstance) {
  const header = dialogInstance?.window?.header;
  if (typeof HTMLElement === "undefined" || !(header instanceof HTMLElement)) return;
  if (header.querySelector(":scope > .bm-window-brand")) return;
  const brand = document.createElement("div");
  brand.className = "bm-window-brand";
  const logo = document.createElement("span");
  logo.className = "bm-window-logo";
  logo.textContent = "BLOODMAN";
  brand.append(logo);
  header.prepend(brand);
}

function createDialogV2Shim(config = {}, options = {}) {
  const DialogV2Class = getDialogV2Class();
  if (typeof DialogV2Class !== "function") return null;

  const normalizedConfig = config && typeof config === "object" ? config : {};
  const normalizedOptions = options && typeof options === "object" ? options : {};
  const buttonsConfig = normalizedConfig.buttons && typeof normalizedConfig.buttons === "object"
    ? normalizedConfig.buttons
    : {};
  const defaultAction = String(normalizedConfig.default || "").trim();

  const buttons = Object.entries(buttonsConfig).map(([action, buttonConfig]) => {
    const legacyCallback = buttonConfig?.callback;
    return {
      action,
      label: String(buttonConfig?.label ?? action),
      default: defaultAction ? action === defaultAction : false,
      callback: async (event, button, dialog) => {
        if (typeof legacyCallback !== "function") return action;
        try {
          return await legacyCallback(toDialogHtmlLike(dialog), event, button, dialog);
        } catch (error) {
          // DialogV2 keeps its buttons disabled when a callback throws: report and keep the dialog usable.
          bmLog.error("dialog-v2 button callback failed", { title: String(normalizedConfig.title || ""), action, error });
          globalThis.ui?.notifications?.error?.(String(error?.message || error || "Erreur"));
          return false;
        }
      }
    };
  });

  const v2Options = {
    content: String(normalizedConfig.content || ""),
    rejectClose: false,
    window: {
      title: String(normalizedConfig.title || "")
    },
    // A legacy callback returning false keeps the dialog open (e.g. invalid input); anything else closes it.
    form: { closeOnSubmit: false },
    submit: async (result, dialog) => {
      if (result === false) return;
      await dialog.close();
    },
    buttons
  };
  // ApplicationV2 merges arrays and objects before initialization; undefined overrides break that merge.
  // Every Bloodman dialog shares the dark shell of styles/dialogs/dialogs.css.
  const extraClasses = Array.isArray(normalizedOptions.classes) ? normalizedOptions.classes : [];
  v2Options.classes = ["bm-dialog", ...extraClasses.filter(cssClass => cssClass !== "bm-dialog")];
  if (Number.isFinite(Number(normalizedOptions.width))) v2Options.position = { width: Number(normalizedOptions.width) };

  const dialogInstance = new DialogV2Class(v2Options);
  let renderedHtml = null;
  if (typeof dialogInstance.addEventListener === "function") {
    dialogInstance.addEventListener("render", () => {
      renderBloodmanDialogBrand(dialogInstance);
      renderedHtml = toDialogHtmlLike(dialogInstance);
      if (typeof normalizedConfig.render === "function") normalizedConfig.render(renderedHtml, dialogInstance);
    });
    if (typeof normalizedConfig.close === "function") {
      dialogInstance.addEventListener("close", () => {
        // ApplicationV2 emits close after removing its element, including for Escape and the window close button.
        try {
          const closeResult = normalizedConfig.close(renderedHtml, dialogInstance);
          if (closeResult && typeof closeResult.catch === "function") {
            void closeResult.catch(error => {
              bmLog.error("dialog-v2 close callback failed", { title: String(normalizedConfig.title || ""), error });
            });
          }
        } catch (error) {
          bmLog.error("dialog-v2 close callback failed", { title: String(normalizedConfig.title || ""), error });
        }
      }, { once: true });
    }
  }
  return {
    get element() {
      return toDialogHtmlLike(dialogInstance);
    },
    render(force = true) {
      const renderResult = dialogInstance.render({ force: Boolean(force) });
      if (renderResult && typeof renderResult.catch === "function") {
        void renderResult.catch(error => {
          bmLog.warn("dialog-v2 render failed", {
            title: String(normalizedConfig.title || ""),
            error
          });
        });
      }
      return dialogInstance;
    },
    close(optionsArg = {}) {
      return dialogInstance.close(optionsArg);
    },
    instance: dialogInstance
  };
}

export function createBloodmanDialog(config, options = undefined) {
  const dialogV2Shim = createDialogV2Shim(config, options);
  if (dialogV2Shim) return dialogV2Shim;
  const DialogClass = getDialogClass();
  if (typeof DialogClass !== "function") return null;
  return options === undefined ? new DialogClass(config) : new DialogClass(config, options);
}

export function renderBloodmanDialog(config, options = undefined) {
  const dialog = createBloodmanDialog(config, options);
  if (!dialog || typeof dialog.render !== "function") {
    bmLog.warn("dialog render skipped (Dialog API unavailable)", {
      title: String(config?.title || "")
    });
    return null;
  }
  dialog.render(true);
  return dialog;
}
