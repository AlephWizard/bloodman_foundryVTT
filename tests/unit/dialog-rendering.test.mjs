import assert from "node:assert/strict";
import test from "node:test";
import { createBloodmanDialog, renderBloodmanDialog } from "../../src/ui/dialog-rendering.mjs";

class DialogV2Double extends EventTarget {
  constructor(options) {
    super();
    if (Object.hasOwn(options, "classes")) assert.ok(Array.isArray(options.classes));
    if (Object.hasOwn(options, "position")) assert.equal(typeof options.position, "object");
    this.options = options;
    this.element = { name: "dialog element" };
    this.form = { name: "dialog form" };
    this.closed = false;
  }

  render(options) {
    this.renderOptions = options;
    this.dispatchEvent(new Event("render"));
    return Promise.resolve(this);
  }

  async submit(action, event = { type: "click" }) {
    const button = this.options.buttons.find(entry => entry.action === action);
    const target = { dataset: { action } };
    // DialogV2 awaits the button, substitutes its action for a nullish result, calls submit,
    // then closes only when form.closeOnSubmit is true (its default).
    const result = (await button.callback(event, target, this)) ?? action;
    await this.options.submit?.(result, this);
    if (this.options.form?.closeOnSubmit !== false) await this.close({ submitted: true });
    return result;
  }

  async close(options = {}) {
    if (this.closed) return this;
    this.closeOptions = options;
    this.closed = true;
    this.element = this.form = null;
    this.dispatchEvent(new Event("close"));
    return this;
  }

  pressEscape() {
    return this.close();
  }

  clickWindowClose() {
    return this.close();
  }
}

async function withFoundry(foundry, callback) {
  const previous = globalThis.foundry;
  globalThis.foundry = foundry;
  try {
    return await callback();
  } finally {
    if (previous === undefined) delete globalThis.foundry;
    else globalThis.foundry = previous;
  }
}

const v2Namespace = { applications: { api: { DialogV2: DialogV2Double } } };

test("window close and Escape settle legacy cancellation exactly once", async () => {
  await withFoundry(v2Namespace, async () => {
    for (const dismissal of ["clickWindowClose", "pressEscape"]) {
      let closeCount = 0;
      let resolveChoice;
      const choice = new Promise(resolve => { resolveChoice = resolve; });
      const dialog = renderBloodmanDialog({
        buttons: { yes: { label: "Oui", callback: () => resolveChoice(true) } },
        close: () => { closeCount += 1; resolveChoice(false); }
      });
      await dialog.instance[dismissal]();
      assert.equal(await choice, false);
      assert.equal(closeCount, 1);
      await dialog.close();
      dialog.instance.dispatchEvent(new Event("close"));
      assert.equal(closeCount, 1);
    }
  });
});

test("legacy buttons close after their callback, including undefined results and buttons without callbacks", async () => {
  await withFoundry(v2Namespace, async () => {
    const calls = [];
    const dialog = renderBloodmanDialog({
      title: "Choix",
      buttons: {
        confirm: { label: "Confirmer", callback: (html, event, button, instance) => {
          assert.equal(html, dialog.instance.form);
          assert.equal(event.type, "click");
          assert.equal(button.dataset.action, "confirm");
          assert.equal(instance, dialog.instance);
          calls.push("button");
        } }
      },
      default: "confirm",
      close: (html, instance) => {
        assert.equal(html.name, "dialog form");
        assert.equal(instance, dialog.instance);
        calls.push("close");
      }
    }, { width: 420, classes: ["bloodman-dialog"] });
    assert.deepEqual(dialog.instance.renderOptions, { force: true });
    assert.equal(dialog.instance.options.buttons[0].default, true);
    assert.equal(dialog.instance.options.position.width, 420);
    assert.deepEqual(dialog.instance.options.classes, ["bm-dialog", "bloodman-dialog"]);
    assert.equal(await dialog.instance.submit("confirm"), "confirm");
    assert.deepEqual(calls, ["button", "close"]);

    let closeCount = 0;
    const plain = renderBloodmanDialog({
      buttons: { ok: { label: "OK" } },
      close: () => { closeCount += 1; }
    });
    assert.equal(await plain.instance.submit("ok"), "ok");
    assert.equal(closeCount, 1);
  });
});

test("async button callbacks finish before closing, and a false result keeps the dialog open", async () => {
  await withFoundry(v2Namespace, async () => {
    let finishButton;
    const pendingButton = new Promise(resolve => { finishButton = resolve; });
    const calls = [];
    const dialog = renderBloodmanDialog({
      buttons: { yes: { callback: async () => {
        calls.push("button started");
        await pendingButton;
        calls.push("button finished");
        return false;
      } } },
      close: async () => { calls.push("close"); }
    });
    const submission = dialog.instance.submit("yes");
    assert.equal(dialog.instance.closed, false);
    assert.deepEqual(calls, ["button started"]);
    finishButton();
    assert.equal(await submission, false);
    assert.deepEqual(calls, ["button started", "button finished"]);
    assert.equal(dialog.instance.closed, false);
  });
});

test("an invalid submission can be corrected, then the next valid one closes", async () => {
  await withFoundry(v2Namespace, async () => {
    let attempts = 0;
    let closeCount = 0;
    const dialog = renderBloodmanDialog({
      buttons: { roll: { callback: () => { attempts += 1; return attempts === 1 ? false : undefined; } } },
      close: () => { closeCount += 1; }
    });
    assert.equal(await dialog.instance.submit("roll"), false);
    assert.equal(dialog.instance.closed, false);
    assert.equal(await dialog.instance.submit("roll"), "roll");
    assert.equal(dialog.instance.closed, true);
    assert.equal(closeCount, 1);
  });
});

test("rejected async close callbacks are handled without an unhandled rejection", async () => {
  await withFoundry(v2Namespace, async () => {
    const previousError = console.error;
    const errors = [];
    console.error = (...args) => errors.push(args);
    try {
      const failure = new Error("close failed");
      const dialog = renderBloodmanDialog({
        title: "Erreur fermeture",
        buttons: { ok: {} },
        close: async () => { throw failure; }
      });
      await dialog.close();
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(errors.length, 1);
      assert.match(errors[0][0], /close callback failed/);
      assert.equal(errors[0][1].error, failure);
    } finally {
      console.error = previousError;
    }
  });
});

test("failed async button callbacks are reported and keep the dialog usable", async () => {
  await withFoundry(v2Namespace, async () => {
    const previousError = console.error;
    const previousUi = globalThis.ui;
    const errors = [];
    const notified = [];
    console.error = (...args) => errors.push(args);
    globalThis.ui = { notifications: { error: message => notified.push(message) } };
    try {
      let closeCount = 0;
      const failure = new Error("button failed");
      const dialog = renderBloodmanDialog({
        buttons: { ok: { callback: async () => { throw failure; } } },
        close: () => { closeCount += 1; }
      });
      assert.equal(await dialog.instance.submit("ok"), false);
      assert.equal(dialog.instance.closed, false);
      assert.equal(closeCount, 0);
      assert.deepEqual(notified, ["button failed"]);
      assert.equal(errors.length, 1);
      assert.equal(errors[0][1].error, failure);
    } finally {
      console.error = previousError;
      if (previousUi === undefined) delete globalThis.ui;
      else globalThis.ui = previousUi;
    }
  });
});

test("legacy Dialog fallback receives its original configuration and options", async () => {
  class LegacyDialog {
    constructor(config, options) {
      this.config = config;
      this.options = options;
    }
  }
  await withFoundry({ appv1: { api: { Dialog: LegacyDialog } } }, () => {
    const config = { buttons: { ok: {} }, close: () => {} };
    const options = { width: 400 };
    const dialog = createBloodmanDialog(config, options);
    assert.ok(dialog instanceof LegacyDialog);
    assert.equal(dialog.config, config);
    assert.equal(dialog.options, options);
  });
});
