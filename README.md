# mishna-notes

## Application entrypoint

At this revision, `index.html` is the browser search interface. Its inline script queries Sefaria, Wikipedia, Yeshiva Wiki and configured search providers. The separate `script.js` and small JSON fixtures are retained; this change does not establish or alter their deployment role. The repository does not contain the external provider infrastructure.

## Search history timing

Opening a Sefaria source starts a timestamp, and closing it records the elapsed whole seconds in `sefariaSearchHistory` in browser local storage. The existing display filter requires at least ten seconds and shows up to five qualifying entries. `Date.now()` measures milliseconds, so elapsed values must be divided by 1000 before that seconds-based filter is applied.

This fix changes only newly recorded durations. Existing records are kept as stored: no conversion, migration, reset or deletion is performed. The existing history capacity and rounding policy are unchanged.

## Focused offline verification

Run with Node.js 24 or newer:

```sh
node --test --test-reporter=tap tests/history.test.cjs
```

The fixture extracts and executes the actual history functions from `index.html`, using a controlled clock and in-memory storage. It checks visits below ten seconds, the exact boundary, whole-second rounding, legacy record preservation and existing close/display behavior. It also parses the complete inline script without running page startup. It makes no network calls and does not use provider credentials.

Browser/device behavior, provider integration, credential rotation and deployment remain separate acceptance gates.
