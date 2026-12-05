# Plan: Component Highlighter for Chrome and Firefox

Linear project: [Component Highlighter in Firefox](https://linear.app/kogakure/project/component-highlighter-in-firefox-b0cbaee74613) (P-SI-32).

We rewrite the [Chrome extension](https://github.com/kogakure/chrome-extension-component-highlighter) (v1.2.0, [Chrome Web Store](https://chromewebstore.google.com/detail/component-highlighter/ekbddfmlknbbgegekjfkdkmeejdcelid)) with [WXT](https://wxt.dev), the same setup as the Hotaru extension (`hotaru-oss/apps/extension`). One codebase builds the Chrome and the Firefox extension, both Manifest V3. The feature set stays the same. Improvements are listed separately and are all optional.

The old extension is already Manifest V3. Nothing in it is Manifest V2. What ties it to Chrome:

- `importScripts()` in the service worker. Firefox runs MV3 backgrounds as event pages (`background.scripts`), not service workers.
- `chrome.*` APIs with callbacks everywhere. WXT gives us `browser.*` with promises in both browsers.
- The Playwright fixture loads the unpacked extension into Chromium with `--headless=new`. Playwright can't load extensions in Firefox.
- `release.sh` zips one folder for the Chrome Web Store only.
- The name and descriptions say "Chrome extension".

## Feature inventory (old → new)

The old README and AGENTS.md describe an older design (flat storage keys, one color, `SET_*` messages). This inventory comes from the code.

| Area | Old (v1.2.0) | New |
| --- | --- | --- |
| **Highlighting** | Adds `.highlighted-component` to every element matching the active set's selector: an outline (color, style, width from the set) plus an 18% color fill (`::before`). | Same. Same class names, so users' custom CSS keeps working. |
| **Configuration sets** | Several named sets, each with: name, enabled, data attribute (default `data-component`), highlight color (default `#3b82f6`), outline style (solid/dashed/dotted), outline width (1–4 px), mode, selected value, search text. Every enabled set highlights at the same time. | Same, same storage shape. |
| **Modes** (per set) | All (`[attr]`), Selected (exact value from a list of values found on the page), Custom (substring, `[attr*="…"]`). Attribute and values are escaped. | Same. |
| **Info labels** (global) | "Show info labels" draws the attribute value above each match in a fixed overlay (`div[data-ch-overlay]`, top z-index). Flips below the element near the top edge, follows scroll and resize, none on SVG. | Same. Fix a bug: labels are matched to elements by position in a list, so with two sets (or an element in two sets) labels land on the wrong element after scrolling. |
| **Custom CSS** (global) | A textarea; its CSS goes into a `<style data-custom-css>` on every page while highlighting is on. | Same. |
| **Activate / Deactivate** (global) | One toggle in the popup for all tabs. | Same. |
| **Counts** | Content script counts matches per set on load and when the popup opens (`CH_REFRESH`), sends them to the background (`CH_STATS`). Background keeps them per tab (`setStats[tabId][setId] = { count, list }`) and deletes a tab's entry when it closes. | Same. |
| **Toolbar badge** | Sum of enabled sets' counts for the tab while activated ("999+" above 999), blue background, white text. Empty when deactivated. | Same. |
| **Popup** | Total count "on page", one tab per set (set color, set count), last-used tab remembered (`lastActiveSetId`), mode radios with the value list or search field, "Show info labels", Activate/Deactivate. | Same features. Rebuilt in Svelte. |
| **Options page** (opens in a tab) | Save status ("Saving…", "Saved"). Sets: pills, add (next preset color), rename, enable, delete (not the last one). Appearance: 5 preset swatches + custom color picker and hex field, outline style, width slider, reset. Live preview with an optional label. Target: attribute name with selector preview, reset. Custom CSS with clear. Backup: export JSON, import JSON (current and legacy format; bad files are silently ignored). Reset all. | Same features. Rebuilt in Svelte. |
| **Migration** | `onInstalled` converts pre-sets storage (flat keys) to one set and removes the old keys. | Keep while we update the existing Chrome Web Store listing (see open questions). |
| **Frames** | Content script runs in all frames (`all_frames: true`) on `http://*/*` and `https://*/*` at `document_idle`. | Same. |
| **Permissions** | `storage`; host permissions `http://*/*`, `https://*/*`. | Same. No new permission, so Chrome users don't see a new warning on update. |
| **Tests** | Vitest (jsdom) on `shared.js`: selector, stats, import, migration. Playwright (Chromium) e2e: highlight, multiple sets, per-tab stats. | Vitest with WXT's `fakeBrowser`, the same cases in TypeScript, plus a manifest spec for both builds. Playwright e2e on the Chrome build. |
| **Release** | `release.sh`: bumps the manifest version, commits, tags, zips `extension/`. | `wxt zip` for both browsers plus the sources zip for AMO; version comes from `package.json`. |

## Architecture

**Stack** (copied from Hotaru, standalone): WXT 0.21, TypeScript (strict), Svelte 5 for the popup and the options page, plain TypeScript for the content script, pnpm, Node from `.nvmrc`, Vitest, Playwright, Prettier and ESLint with Hotaru's configs (`useTabs`, single quotes, `printWidth: 100`; `typescript-eslint`, `eslint-plugin-svelte`), `svelte-check`, GitHub Actions CI (lint, check, test, build, e2e).

**Layout:**

```
wxt.config.ts            manifest for both browsers, zip settings
src/entrypoints/
  background.ts          migration, per-tab stats, toolbar badge
  content.ts + content.css   highlighting and labels (static content script)
  popup/                 Svelte popup
  options/               Svelte options page
src/lib/
  settings.ts            storage keys, defaults, makeSet, migrateLegacy, parseImport
  selector.ts            buildSelector, getUniqueComponents
  stats.ts               computeBadgeTotal
  messages.ts            CH_STATS / CH_REFRESH types
src/manifest.spec.ts     builds both, checks the manifests
e2e/                     Playwright, Chrome build
REVIEW.md                build steps for AMO reviewers
```

**Storage:** keep the old keys and shapes in `storage.local` (`activated`, `showInfo`, `customCSS`, `sets`, `setStats`, `lastActiveSetId`), so an update from 1.2.0 keeps people's settings and export files stay compatible.

**Manifest** (`wxt.config.ts`, `manifestVersion: 3` for both, since WXT builds Firefox as MV2 by default):

- `permissions: ['storage']`, `host_permissions: ['http://*/*', 'https://*/*']`, content script with `all_frames: true`, `options_ui: { open_in_tab: true }`, `action` with a popup.
- Firefox only, under `browser_specific_settings.gecko`:
  - `id`: proposed `component-highlighter@kogakure` (Hotaru's pattern). AMO ties the add-on to it for good, so the owner confirms it.
  - `strict_min_version: '140.0'`: the first desktop Firefox that knows `data_collection_permissions`. Same as Hotaru.
  - `data_collection_permissions: { required: ['none'] }`: the extension collects and sends nothing. AMO requires the key for new add-ons.
- WXT writes `background.service_worker` for Chrome and `background.scripts` for Firefox from the same `background.ts`. The background keeps no state in memory; everything lives in storage, so it works as a service worker and as an event page.

**Firefox host permissions:** Firefox MV3 shows `host_permissions` at install, but the user can turn site access off in the add-on's settings, and Chrome users can limit it to "on click". The content script then doesn't run and the old popup shows "0". The new popup says the page isn't reachable (also on `about:`, `chrome://` and store pages) and, where it applies, offers to ask for access (`browser.permissions.request`).

## Testing

- **Unit (Vitest + `WxtVitest()` + `fakeBrowser`):** port every old unit case to TypeScript (`buildSelector`, `getUniqueComponents`, `computeBadgeTotal`, `migrateLegacy`, `parseImport`, `isValidHex`), plus the background's stats and badge logic and the label positioning.
- **Manifest spec:** builds both browsers (like Hotaru's `manifest.spec.ts`) and checks: MV3, popup, options in a tab, `storage` + the two host patterns, the content script on all frames, `service_worker` for Chrome and `scripts` for Firefox, the gecko id, `strict_min_version` and `data_collection_permissions`. Note: this is the opposite of Hotaru's spec, which asserts no hosts and no content script.
- **E2E (Playwright, Chromium):** load `.output/chrome-mv3`, port the three old specs (highlight, multiple sets, per-tab stats), add one popup and one options smoke test.
- **Firefox:** Playwright can't load Firefox extensions. Firefox gets the manifest spec, `web-ext lint` in CI (no errors; known warnings written down in REVIEW.md), and a manual smoke checklist in the README run before each release (temporary add-on via `about:debugging`).

## Store submission

**Chrome Web Store:** upload `component-highlighter-<version>-chrome.zip` to the existing listing as an update. The version must be above 1.2.0 (proposed 2.0.0). Update the description (Chrome and Firefox), the screenshots if the UI changed, and the Privacy tab: single purpose, why `storage` and the host permissions are needed, and "no user data collected". No privacy policy URL is needed when no user data is collected.

**Firefox Add-ons (AMO):**

- Upload `…-firefox.zip` and `…-sources.zip`. AMO wants sources because WXT bundles the code. The sources zip holds `package.json`, `pnpm-lock.yaml`, `.nvmrc`, `.npmrc`, the configs, `public/`, `src/`, `README.md`, `REVIEW.md`, and nothing from `.git`, `.output`, `.wxt` or `.env*`.
- `REVIEW.md` says how to rebuild the Firefox zip byte for byte (Node and pnpm versions, `pnpm install --frozen-lockfile`, `pnpm zip`), how to test it (a fixture page with `data-component` attributes), and the `web-ext lint` warnings with reasons.
- Reviewer notes (under 500 characters; this draft has 383):

  > Component Highlighter outlines page elements that carry a data attribute the user picks (default data-component), to see which UI component is which. No account, no network requests, no data leaves the browser. To test: open a page with data-component attributes (REVIEW.md has one), click the toolbar icon, press Activate. TypeScript/Svelte bundled by WXT; build steps in REVIEW.md.

- Privacy policy: not required, since nothing is collected (`required: ['none']`). A one-line "collects nothing" in the README and listing is enough.
- Listing: desktop Firefox. Firefox for Android needs version 142 for `data_collection_permissions` and a different popup layout, so it's out of scope.

## Proposed improvements (all optional)

1. **Live updates on dynamic pages** (optional). Today new elements on single-page apps are only counted and highlighted when the popup opens. A debounced `MutationObserver` would keep highlights, labels and counts current. Why optional: costs performance on busy pages; needs care.
2. **Keyboard shortcuts** (optional). `_execute_action` to open the popup, and a command to toggle highlighting without the popup. Why optional: new behavior, not in the old extension.
3. **Per-tab counts in `storage.session`** (optional). Tab IDs restart with the browser, so old counts in `storage.local` can stick to the wrong tab, and the map grows if tabs close while the extension is off. Session storage clears on restart. Why optional: the old behavior works well enough.
4. **Show an error when an import fails** (optional). Bad files are silently ignored now. Why optional: small, but a UI change.
5. **Dark mode for the popup and options** (optional). They are light only. Why optional: visual update, owner's taste.
6. **Ask for site access on first Activate instead of at install** (optional). `optional_host_permissions` plus `scripting.registerContentScripts` (Hotaru's badge pattern) removes the "read and change all your data on all websites" warning and speeds up store review. Why optional: an extra prompt for users, and existing Chrome users already granted it.
7. **Click a label to copy its value** (optional). Handy for finding a component in code. Why optional: labels are `pointer-events: none` today so they never get in the way; this changes that.
8. **Sync settings across devices** (optional). Sets and custom CSS are small enough for `storage.sync`. Why optional: changes where settings live; needs a migration.

## Open questions for the owner

1. **Chrome Web Store:** update the existing listing (keeps users and their settings, needs version > 1.2.0 and no new permissions), or publish a new one? This plan assumes an update.
2. **Gecko id:** is `component-highlighter@kogakure` right? It can't change after the first AMO upload.
3. **AMO listed or unlisted?** This plan assumes listed.
4. **Svelte** for popup and options (like Hotaru), or plain TypeScript (no framework, fewer `web-ext lint` warnings)? This plan assumes Svelte.
5. **License:** the old repo is MIT and public; this repo is private. Keep MIT? Make it public later? (AMO needs only the sources zip, not a public repo.)
6. **Old repo:** archive it with a pointer here once 2.0.0 is out?
7. **Which improvements** to do, and should any be part of the first release?

## Issues

In order. "Blocked by" uses the exact titles below, separated by semicolons. Each issue leaves lint, typecheck, tests and both builds green. Milestones: **Port at parity**, **Firefox release**, **Improvements**.

### 1. Set up the WXT project

- Milestone: Port at parity
- Blocked by: none
- Needs the owner: no

Create the empty extension with WXT, the same tools as Hotaru, and CI. It builds for Chrome and Firefox but doesn't do anything yet.

Done means: `pnpm lint`, `pnpm check`, `pnpm test` and `pnpm build` pass locally and in CI, and both `.output/chrome-mv3` and `.output/firefox-mv3` load in their browser with an empty popup and options page.

+++ Agent notes

- Copy from `hotaru-oss/apps/extension`: `package.json` scripts (`dev`, `dev:firefox`, `build`, `zip`, `check`, `test`), `tsconfig.json`, `vitest.config.ts` (`WxtVitest()`), `wxt.config.ts` base (`srcDir: 'src'`, `modules: ['@wxt-dev/module-svelte']`, `imports: false`, `manifestVersion: 3`). Pin WXT `0.21.5` like Hotaru.
- Root-level standalone repo: `packageManager` pnpm, `.nvmrc` (Hotaru: 26), `.npmrc` `engine-strict=true`.
- Copy Hotaru's root `eslint.config.js`, `prettier.config.js`, `.prettierignore` (trim the monorepo paths; ignore `.output/`, `.wxt/`). `lint`: `prettier --check . && eslint .`.
- CI from Hotaru's `.github/workflows/ci.yml` (pinned action SHAs): install, lint, check, test, build. E2E job comes later.
- Entry points: `background.ts` (empty), `popup/` and `options/` (Svelte, placeholder text). Icons: copy `extension/images/icon-{16,32,48,128}.png` from the old repo to `public/icon/`, add a 96 px one if needed for AMO.
- `.gitignore`: `node_modules`, `.output`, `.wxt`, `.env*`.
- Don't add a content script yet.

+++

### 2. Manifest for Chrome and Firefox

- Milestone: Port at parity
- Blocked by: Set up the WXT project
- Needs the owner: yes (confirm the gecko id)

Write the manifest both browsers get: name, description, icons, permissions, and the Firefox add-on id and privacy declaration. A test builds both and checks them.

Done means: `src/manifest.spec.ts` builds both browsers and passes, checking MV3, `storage`, the two host patterns, popup, options in a tab, `service_worker` for Chrome, `scripts` for Firefox, and the gecko settings.

+++ Agent notes

- `manifest: ({ browser }) => ({ … })` like Hotaru. Name "Component Highlighter"; description without "Chrome": "Highlights the elements on a page that carry a data attribute you choose."
- `permissions: ['storage']`, `host_permissions: ['http://*/*', 'https://*/*']`. No `activeTab`/`scripting` (not needed at parity).
- `options_ui` comes from the options entry point meta (`open_in_tab: true`).
- Firefox: `browser_specific_settings.gecko = { id: 'component-highlighter@kogakure', strict_min_version: '140.0', data_collection_permissions: { required: ['none'] } }`.
- Spec: copy Hotaru's `manifest.spec.ts` build harness (separate Node process, temp outDir). Assertions are the opposite of Hotaru's: host permissions present. Content script assertion is added in "Highlight elements on the page".
- Version in `package.json`: `2.0.0` (above the store's 1.2.0), pending the owner's answer on the listing.

+++

### 3. Port the settings and selector logic with tests

- Milestone: Port at parity
- Blocked by: Set up the WXT project
- Needs the owner: no

Move the pure helpers from the old `shared.js` to typed modules and port every unit test. Storage keys and shapes stay exactly as they are, so settings and export files from 1.2.0 still work.

Done means: all old unit cases (selector, stats, import, migration, hex) pass in TypeScript, and the types describe the stored data (`Set`, `Settings`, `TabStats`).

+++ Agent notes

- Old source: `extension/js/shared.js` → `src/lib/settings.ts` (`SET_DEFAULTS`, `OLD_KEYS`, `makeSet`, `migrateLegacy`, `parseImport`, `isValidHex`), `src/lib/selector.ts` (`buildSelector`, `getUniqueComponents`), `src/lib/stats.ts` (`computeBadgeTotal`).
- Old tests: `tests/unit/shared.{selector,stats,import,migration}.test.js` → `src/lib/*.spec.ts`. They used a jsdom setup with globals; use plain imports now. `CSS.escape` needs jsdom or a polyfill in the test environment (`environment: 'jsdom'` or `happy-dom` per file).
- Keep `parseImport` accepting the legacy flat format and the `outlineStyle` whitelist.
- Message types in `src/lib/messages.ts`: `{ type: 'CH_STATS', stats }`, `{ type: 'CH_REFRESH' }`.

+++

### 4. Background: migration, per-tab counts and toolbar badge

- Milestone: Port at parity
- Blocked by: Manifest for Chrome and Firefox; Port the settings and selector logic with tests
- Needs the owner: no

The background script migrates old settings on install, keeps the match counts per tab, and shows the total on the toolbar icon.

Done means: unit tests with `fakeBrowser` cover install migration (fresh, flat keys, already migrated), storing a tab's counts, the badge text ("", a number, "999+"), and removing a closed tab's counts.

+++ Agent notes

- Old source: `extension/js/background.js`. Replace `importScripts` and callbacks with imports and `browser.*` promises.
- `runtime.onInstalled`: if `sets` isn't an array, run `migrateLegacy`, remove `keysToRemove`, set the payload; else ensure `setStats` exists.
- `runtime.onMessage` `CH_STATS`: `sender.tab.id` → merge into `setStats[tabId]`; badge per tab via `action.setBadgeText/BackgroundColor/TextColor` (`#3b82f6` / `#ffffff`). `setBadgeTextColor` exists in Firefox too.
- `tabs.onRemoved`: delete the tab's entry.
- Register listeners synchronously at the top of `defineBackground` (event page and service worker both need that). No module-level state.
- The read-modify-write on `setStats` races when two tabs report at once (old bug too); serialize writes with a promise chain in the background.

+++

### 5. Highlight elements on the page

- Milestone: Port at parity
- Blocked by: Manifest for Chrome and Firefox; Port the settings and selector logic with tests
- Needs the owner: no

The content script outlines matching elements for every enabled set, draws the info labels, applies the custom CSS, and reports counts to the background. It reacts to setting changes right away.

Done means: with settings put into storage by hand, the Chrome and Firefox builds highlight, label and un-highlight a test page like the old extension, labels stay on the right element when scrolling with two sets, and the manifest spec checks the content script (`http`/`https`, all frames, `document_idle`).

+++ Agent notes

- Old source: `extension/js/content.js`, `extension/css/content.css`. Entry point `src/entrypoints/content.ts` with `defineContentScript({ matches: ['http://*/*', 'https://*/*'], allFrames: true, runAt: 'document_idle', css: ['./content.css'] })` (or `content/index.ts` + `style.css`).
- Keep class names `.highlighted-component`, `.info-layer`, `.flipped`, the CSS custom properties (`--highlight-color`, `--ch-outline-style`, `--ch-outline-width`), `div[data-ch-overlay]` and `style[data-custom-css]`: users' custom CSS targets them.
- `RENDER_KEYS` = `activated`, `customCSS`, `sets`, `showInfo`; never re-render on `setStats` (loop).
- Fix the label bug: `repositionAll` pairs badges with `.highlighted-component` elements by index, which breaks with several sets or an element in two sets. Keep a `Map<Element, HTMLElement[]>` (or an array of `[el, badge]`) built in `applyHighlights`.
- `sendMessage` failures (extension reloaded) are caught, as before.
- Answer `CH_REFRESH` by re-rendering.
- Put the highlight/label CSS where the options preview can import it too (`src/assets/highlight.css`).
- Unit-test `positionBadge` (flip near the top) with a stubbed `getBoundingClientRect`.

+++

### 6. Popup

- Milestone: Port at parity
- Blocked by: Background: migration, per-tab counts and toolbar badge; Highlight elements on the page
- Needs the owner: no

Rebuild the popup in Svelte with the same controls: count on the page, one tab per set with its count, mode with the value list or search field, info labels, and Activate/Deactivate.

Done means: every popup control from the inventory works in Chrome and Firefox, the last-used set tab is remembered, the counts update while the popup is open, and Enter in the search field doesn't reload the popup.

+++ Agent notes

- Old source: `extension/popup.html`, `extension/js/popup.js`, `extension/css/popup.css`, `extension/css/components.css`.
- On open: `tabs.query({ active: true, currentWindow: true })`, read storage, then `tabs.sendMessage(tabId, { type: 'CH_REFRESH' })` and ignore errors.
- Writes: `sets` (mode, selectedComponent, customComponentSearch on change), `showInfo`, `activated`, `lastActiveSetId`.
- Listen to `storage.onChanged` and only re-render on this tab's `setStats` slice.
- If the active set is deleted elsewhere, fall back to the first set.
- Keep the visual design (CSS) from the old popup; port to Svelte component styles or a shared `components.css`.

+++

### 7. Options page

- Milestone: Port at parity
- Blocked by: Port the settings and selector logic with tests; Highlight elements on the page
- Needs the owner: no

Rebuild the options page in Svelte with every section: sets, appearance with preview, target attribute, custom CSS, backup, reset all, and the save status.

Done means: every options control from the inventory works in Chrome and Firefox, an export from 1.2.0 imports correctly, and changes made in the popup show up on an open options page.

+++ Agent notes

- Old source: `extension/options.html`, `extension/js/options.js`, `extension/css/options.css`, `extension/css/components.css`.
- Preset colors `#3b82f6 #22c55e #f59e0b #ef4444 #a855f7`; new set takes `ADD_COLORS[n % 5]` (`#22c55e, #f59e0b, #ef4444, #a855f7, #3b82f6`) and name `Set n+1`. Delete disabled with one set left.
- Debounce: name and hex 300 ms, attribute 300 ms, custom CSS 400 ms. Empty name → "Default", empty attribute → `data-component`.
- Export: `{ sets, customCSS }` as `component-highlighter-settings.json`. Import via `parseImport`. Reset all: one default set, empty CSS.
- Preview uses the shared highlight CSS from "Highlight elements on the page".
- Firefox: `<input type="color">` in an options tab works; file input works in a tab (not in a popup, which is why options open in a tab).

+++

### 8. End-to-end tests in Chromium

- Milestone: Port at parity
- Blocked by: Popup; Options page
- Needs the owner: no

Port the old Playwright tests to the new build and add smoke tests for the popup and the options page. CI runs them.

Done means: `pnpm test:e2e` runs the highlight, multiple-set and per-tab specs plus a popup and an options smoke test against `.output/chrome-mv3`, and the CI e2e job passes.

+++ Agent notes

- Old source: `playwright.config.js`, `tests/e2e/{fixtures.js,highlight.spec.js,multiset.spec.js,pertab.spec.js,fixtures/page.html}`.
- Point `EXT_PATH` at `.output/chrome-mv3` (build first in the script: `wxt build && playwright test`). Keep `workers: 1`, the persistent context, waiting for `onInstalled` before seeding storage, and the static server for the fixture page (the old one used `http-server`; `vite preview` or a tiny Node server avoids the extra dependency).
- CI job like Hotaru's e2e job (Playwright browser cache, `install --with-deps chromium`).

+++

### 9. Popup: say when the page can't be reached

- Milestone: Firefox release
- Blocked by: Popup
- Needs the owner: no

When the content script can't run on the current tab (browser pages, store pages, or site access turned off in Firefox or Chrome), the popup says so instead of showing 0, and offers to ask for access where that helps.

Done means: on `about:addons` / `chrome://extensions` the popup shows a "can't run on this page" message, and in Firefox with site access turned off it shows a button that asks for access and works after a reload.

+++ Agent notes

- Detect: `tabs.sendMessage(tabId, CH_REFRESH)` rejects → no content script. Check `permissions.contains({ origins: [originPattern(tab.url)] })` to tell "no access" from "page not allowed".
- Request with `permissions.request({ origins: [...] })` from the click handler (user gesture). It needs the origin in `host_permissions` (it is).
- `tab.url` needs the `tabs` permission or a host permission for that tab; with host permissions it's present on http(s) tabs. Don't add `tabs`.
- Unit-test the state logic; e2e covers the Chrome browser-page case.

+++

### 10. Firefox check and web-ext lint

- Milestone: Firefox release
- Blocked by: Popup; Options page; Popup: say when the page can't be reached
- Needs the owner: yes (run the manual checklist once in Firefox)

Run the Firefox build by hand through every feature, fix what differs from Chrome, and add `web-ext lint` to CI. Write the manual checklist into the README so it's repeated before each release.

Done means: `web-ext lint` on `.output/firefox-mv3` reports no errors in CI, each remaining warning is explained in REVIEW.md, and the README checklist passes in Firefox 140+.

+++ Agent notes

- Add `web-ext` as a dev dependency; script `lint:firefox`: `wxt build -b firefox && web-ext lint -s .output/firefox-mv3`.
- Expected warnings: Svelte's runtime `innerHTML` for static templates (`UNSAFE_VAR_ASSIGNMENT`); content.ts `innerHTML = ''` should become `replaceChildren()` to avoid one.
- Things to look at: badge colors, `color-mix` (Firefox 113+), the event-page background waking on `CH_STATS`, `all_frames` in iframes, options page file import, popup sizing.
- Checklist: install as temporary add-on; activate on a fixture page; each mode; labels; scroll; two sets; custom CSS; badge count per tab; export/import; site access off → popup message.

+++

### 11. README, AGENTS.md and docs

- Milestone: Firefox release
- Blocked by: Firefox check and web-ext lint
- Needs the owner: no

Write the README for users and contributors (install, use, permissions, build, test, release) and an AGENTS.md for agents. Replace the outdated docs from the old repo.

Done means: README covers install from both stores, every feature, a permissions table, a "collects nothing" privacy line, dev and test commands and the Firefox checklist; AGENTS.md describes the layout, storage schema and messages as built; `CLAUDE.md` is a symlink to AGENTS.md.

+++ Agent notes

- Model on Hotaru's `docs/extension.md` (permissions table, "How it's built" table) and the old AGENTS.md storage table (update it to the sets schema: `sets`, `setStats`, `lastActiveSetId`).
- Add the screenshot (`images/preview.png` from the old repo, or a new one).

+++

### 12. Release zips and AMO review notes

- Milestone: Firefox release
- Blocked by: README, AGENTS.md and docs
- Needs the owner: no

Configure `pnpm zip` to make the Chrome zip, the Firefox zip and the sources zip AMO needs, and write REVIEW.md so a reviewer can rebuild the Firefox zip.

Done means: from a clean checkout `pnpm zip` makes `component-highlighter-<version>-{chrome,firefox,sources}.zip`; unzipping the sources zip shows the lockfile, `.nvmrc`, `.npmrc`, configs, `public/`, `src/`, README and REVIEW.md and no `.git`, `.output`, `.wxt` or `.env*`; following REVIEW.md in that folder rebuilds the Firefox zip byte for byte.

+++ Agent notes

- `zip: { name: 'component-highlighter', dotSources: true, includeSources: [...], excludeSources: ['.output/**', '.wxt/**', '**/.DS_Store', '**/.env*'] }`. No `sourcesRoot`: this isn't a monorepo (Hotaru's monorepo settings don't apply).
- REVIEW.md after Hotaru's: requirements (Node/pnpm versions), build, output, how to test (include the fixture page `e2e/fixtures/page.html` in the sources zip), `web-ext lint` warnings, maintainer note (clean checkout, bump version).
- Reviewer notes text is in PLAN.md → Store submission (383 characters).
- Replace `release.sh`: document `pnpm version <x>` (or editing `package.json`) + tag in README.

+++

### 13. Publish the update to the Chrome Web Store

- Milestone: Firefox release
- Blocked by: Release zips and AMO review notes
- Needs the owner: yes (store account, upload, listing text)

Upload the Chrome zip as an update to the existing listing and refresh the listing text, screenshots and privacy answers.

Done means: version 2.0.0 is published on the existing listing, the description mentions Firefox, and an existing install updates with its settings intact.

+++ Agent notes

- Listing: https://chromewebstore.google.com/detail/component-highlighter/ekbddfmlknbbgegekjfkdkmeejdcelid
- Before uploading: an unpacked build can't update the store install, so add an e2e test that seeds 1.2.0's storage (sets schema and the older flat keys), triggers `onInstalled` with `reason: 'update'`, and checks that settings survive.
- Privacy tab: single purpose; `storage` = settings; host permissions = highlight elements on pages the user visits; no data collected; no remote code.

+++

### 14. Submit to Firefox Add-ons

- Milestone: Firefox release
- Blocked by: Release zips and AMO review notes
- Needs the owner: yes (AMO account, submission, gecko id final)

Submit the Firefox zip with the sources zip and reviewer notes to addons.mozilla.org.

Done means: the add-on is submitted (listed, desktop Firefox) with the sources zip and the reviewer notes, and once approved the README links to it.

+++ Agent notes

- Upload `…-firefox.zip`, answer "yes" to the sources question and upload `…-sources.zip`, paste the reviewer notes from PLAN.md (under 500 characters).
- Categories: Web Development. License per the owner's answer. Privacy policy: none needed (`data_collection_permissions: none`).
- Add the AMO link to README after approval.

+++

### 15. Live updates on dynamic pages (optional)

- Milestone: Improvements
- Blocked by: Highlight elements on the page
- Needs the owner: yes (decide whether to do it)

Optional. Keep highlights, labels and counts current when a page adds or removes elements, instead of waiting for the popup to open.

Done means: on a page that adds a matching element after load, it gets highlighted and counted within about half a second while highlighting is on, and an idle page causes no extra work.

+++ Agent notes

- `MutationObserver` on `document.body` (`childList`, `subtree`, `attributeFilter` = the enabled sets' attributes), debounced ~250 ms, only while `activated`; disconnect when deactivated.
- Ignore mutations inside `div[data-ch-overlay]` and the label inserts to avoid loops.
- Count reporting can piggyback on the same debounce. E2E: fixture button that appends an element.

+++

### 16. Keyboard shortcuts (optional)

- Milestone: Improvements
- Blocked by: Popup
- Needs the owner: yes (decide, pick keys)

Optional. A shortcut that opens the popup and one that turns highlighting on and off without it.

Done means: both shortcuts work in Chrome and Firefox and can be changed in the browsers' shortcut settings.

+++ Agent notes

- `commands: { _execute_action: { suggested_key: { default: 'Alt+Shift+C' } }, 'toggle-highlighting': { suggested_key: { default: 'Alt+Shift+K' }, description: 'Turn highlighting on or off' } }`; check conflicts (Hotaru already uses Alt+Shift+H).
- Background `commands.onCommand` flips `activated`. Extend the manifest spec.

+++

### 17. Keep per-tab counts in session storage (optional)

- Milestone: Improvements
- Blocked by: Background: migration, per-tab counts and toolbar badge; Popup
- Needs the owner: yes (decide whether to do it)

Optional. Move the per-tab counts from local to session storage, so they don't stick to the wrong tab after a browser restart or pile up.

Done means: counts live in `storage.session`, the old `setStats` key is removed on update, and popup and badge behave as before.

+++ Agent notes

- `storage.session` (Chrome 102+, Firefox 115+). Content scripts don't read it; they only message the background, so no `setAccessLevel` needed. Popup reads it directly.
- `onInstalled`: `storage.local.remove('setStats')`. Update e2e per-tab spec to read session storage.

+++

### 18. Show an error when an import fails (optional)

- Milestone: Improvements
- Blocked by: Options page
- Needs the owner: yes (decide whether to do it)

Optional. Importing a file that isn't valid settings shows a short message instead of doing nothing.

Done means: importing invalid JSON or an empty settings file shows an error next to the Import button and changes nothing.

+++ Agent notes

- `parseImport` already returns `null`; JSON parse errors are caught. Surface both in the save-status area or an inline message with `aria-live`.

+++

### 19. Dark mode for popup and options (optional)

- Milestone: Improvements
- Blocked by: Popup; Options page
- Needs the owner: yes (decide, review the look)

Optional. The popup and the options page follow the system's dark mode.

Done means: both pages are readable in light and dark mode with the colors defined once as custom properties.

+++ Agent notes

- No `prefers-color-scheme` in the old CSS. Move colors in `components.css`/`popup.css`/`options.css` to `:root` tokens and override under `@media (prefers-color-scheme: dark)`. Labels on the page already have a dark style.

+++

### 20. Ask for site access on first Activate (optional)

- Milestone: Improvements
- Blocked by: Popup: say when the page can't be reached
- Needs the owner: yes (decide; affects store review and existing users)

Optional. Install without the "all websites" permission and ask for it the first time you press Activate. Install shows no warning and store reviews go faster.

Done means: a fresh install asks for no host permission, the first Activate asks for access to all sites, highlighting then works on every page, and users updating from 1.2.0 keep working without a new prompt.

+++ Agent notes

- `host_permissions` → `optional_host_permissions: ['http://*/*', 'https://*/*']`; add `scripting`. Register the content script with `scripting.registerContentScripts` once granted (Hotaru `src/lib/badge.ts` pattern), unregister when revoked (`permissions.onRemoved`).
- Chrome keeps granted permissions on update when they move to optional; verify. Update the manifest spec.

+++

### 21. Click a label to copy its value (optional)

- Milestone: Improvements
- Blocked by: Highlight elements on the page
- Needs the owner: yes (decide whether to do it)

Optional. Clicking an info label copies the attribute value, so you can search for the component in your code.

Done means: clicking a label copies its value and briefly shows "Copied", and labels still don't block clicks on the page around them.

+++ Agent notes

- Labels are `pointer-events: none` now. Set `pointer-events: auto` on the label only; overlay stays `none`. `navigator.clipboard.writeText` in a content script needs a user gesture (click is one); fall back to `document.execCommand('copy')` if denied.

+++

### 22. Sync settings across devices (optional)

- Milestone: Improvements
- Blocked by: Options page
- Needs the owner: yes (decide whether to do it)

Optional. Keep sets and custom CSS in the browser's synced storage so they follow you to other computers.

Done means: sets and custom CSS sync through `storage.sync` in Chrome and Firefox, existing local settings move over once, and a custom CSS too big for sync shows a message instead of failing silently.

+++ Agent notes

- `storage.sync` limits: 8 KB per item, 100 KB total. Custom CSS may exceed 8 KB; split or keep CSS local with a warning.
- Firefox needs the gecko id set (it is) for sync. Content script and popup must read from sync then; touch every `storage.local` read of `sets`/`customCSS`/`activated`/`showInfo`.

+++
