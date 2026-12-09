import assert from "node:assert/strict";
import { resolveCurrencyEntry } from "../../src/rules/currency-entry.mjs";

const value = (text, current = 100) => resolveCurrencyEntry(text, current).value;
const reason = (text, current = 100) => resolveCurrencyEntry(text, current).reason;

// A whole calculation gives the new amount.
assert.equal(value("100-50"), 50);
assert.equal(value("100 - 50"), 50, "spaces are fine");
assert.equal(value("250"), 250);
assert.equal(value("12,5+0,25"), 12.75, "the comma is a decimal point");
assert.equal(value("(100+20)*2"), 240);
assert.equal(value("10/3"), 3.33, "rounded to the cent");
assert.equal(value("0"), 0);

// Starting with a sign: from the current amount.
assert.equal(value("+50"), 150, "+50 adds 50, it does not replace by 50");
assert.equal(value("-20"), 80);
assert.equal(value("*2"), 200);
assert.equal(value("/2"), 50);
assert.equal(value(" + 50 "), 150);
assert.equal(value("-20*2"), 60, "100 - 20*2");
assert.equal(value("+0,5", 12.5), 13);

// Refused.
assert.equal(reason("-120"), "negative", "not enough money");
assert.equal(value("-120"), -20, "the result is still given, to show it");
assert.equal(reason("100-"), "unreadable", "half typed");
assert.equal(reason("100x2"), "unreadable", "x is not read, by choice");
assert.equal(reason("100:2"), "unreadable", ": is not read, by choice");
assert.equal(reason("/0"), "unreadable");
assert.equal(reason("abc"), "unreadable");
assert.equal(reason("999999+2", 0), "too-big");
assert.equal(resolveCurrencyEntry("+1", 1_000_000).reason, "too-big");

// An empty box changes nothing: the amount stays.
const empty = resolveCurrencyEntry("   ", 42);
assert.equal(empty.empty, true);
assert.equal(empty.ok, false);
assert.equal(empty.value, 42);

// Worth showing "= result" only for a calculation.
assert.equal(resolveCurrencyEntry("250", 100).calculation, false);
assert.equal(resolveCurrencyEntry("12,5", 100).calculation, false);
assert.equal(resolveCurrencyEntry("100-50", 100).calculation, true);
assert.equal(resolveCurrencyEntry("+50", 100).calculation, true);
assert.equal(resolveCurrencyEntry("+50", 100).relative, true);
assert.equal(resolveCurrencyEntry("100-50", 100).relative, false);

console.log("currency-entry.test.mjs: OK");
