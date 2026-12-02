'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

// Execute the real history functions with only clock/storage/UI boundaries faked.
// No page startup, external scripts, provider calls or API-key values are used.
const sourcePath = process.env.SOURCE_HTML_PATH || path.join(__dirname, '..', 'index.html');
const html = fs.readFileSync(sourcePath, 'utf8');
const inline = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)]
  .map(match => match[1]).find(text => text.includes('function trackSefariaSourceClosing()'));
assert.ok(inline, 'Actual inline history implementation must exist');

function section(start, end) {
  const first = inline.indexOf(start);
  const last = inline.indexOf(end, first + start.length);
  assert.ok(first >= 0 && last > first, 'Actual source section markers must match');
  return inline.slice(first, last);
}
const historyFunctions = section('function saveToSearchHistory(query, timeOpened)', 'function displaySearchHistory()');
const trackingFunctions = section('let currentOpenSource = {', '    // יצירת אלמנט עבור הצעות השלמה אוטומטית');

function harness(existing = []) {
  let now = 100000;
  let writes = 0;
  const values = new Map([['sefariaSearchHistory', JSON.stringify(existing)]]);
  const sandbox = {
    Date: { now: () => now },
    localStorage: {
      getItem: key => values.get(key) ?? null,
      setItem: (key, value) => { writes++; values.set(key, value); },
    },
    displaySearchHistory() {},
    fetch() { throw new Error('Network is forbidden in offline history tests'); },
  };
  vm.createContext(sandbox);
  vm.runInContext(historyFunctions + '\n' + trackingFunctions, sandbox, { filename: 'actual-history-functions.js' });
  return {
    start: query => sandbox.trackSefariaSourceOpening(query),
    advance: milliseconds => { now += milliseconds; },
    close: () => sandbox.trackSefariaSourceClosing(),
    eligible: () => JSON.parse(JSON.stringify(sandbox.getSearchHistory())),
    stored: () => JSON.parse(values.get('sefariaSearchHistory')),
    writes: () => writes,
  };
}

test('the complete inline script parses without starting the app', () => {
  new vm.Script(inline, { filename: 'index-inline.js' });
});

test('a 100 millisecond visit does not meet the ten second history gate', () => {
  const h = harness(); h.start('synthetic short visit'); h.advance(100); h.close();
  assert.equal(h.eligible().length, 0);
});

test('a 9999 millisecond visit remains below the ten second gate', () => {
  const h = harness(); h.start('synthetic threshold'); h.advance(9999); h.close();
  assert.equal(h.eligible().length, 0);
});

test('exactly ten seconds is stored as ten seconds and is eligible', () => {
  const h = harness(); h.start('synthetic boundary'); h.advance(10000); h.close();
  assert.equal(h.stored()[0].timeOpened, 10);
  assert.equal(h.eligible().length, 1);
});

test('fractional seconds are floored without changing the existing rounding policy', () => {
  const h = harness(); h.start('synthetic fraction'); h.advance(10999); h.close();
  assert.equal(h.stored()[0].timeOpened, 10);
});

test('existing stored records are preserved without conversion or migration', () => {
  const legacy = [{ query: 'existing record', timestamp: 321, timeOpened: 456, custom: 'retained' }];
  const h = harness(legacy);
  assert.deepEqual(h.stored(), legacy);
  assert.equal(h.writes(), 0);
  h.start('synthetic new record'); h.advance(10000); h.close();
  assert.deepEqual(h.stored().find(item => item.query === legacy[0].query), legacy[0]);
});

test('closing without an open source does not write history', () => {
  const h = harness(); h.close(); assert.equal(h.writes(), 0);
});

test('one close resets the open-source state and does not double-count', () => {
  const h = harness(); h.start('synthetic close'); h.advance(10000); h.close();
  h.advance(10000); h.close(); assert.equal(h.writes(), 1);
});

test('existing eligible-history display limit remains five', () => {
  const legacy = Array.from({ length: 8 }, (_, index) => ({ query: 'record ' + index, timestamp: index, timeOpened: 10 }));
  const h = harness(legacy); assert.equal(h.eligible().length, 5);
  assert.deepEqual(h.stored(), legacy); assert.equal(h.writes(), 0);
});
