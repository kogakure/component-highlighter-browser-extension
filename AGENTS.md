# AGENTS.md

Guidance for agents working in this repository. User-facing docs are in [README.md](README.md); the plan and the owner's decisions are in [PLAN.md](PLAN.md).

## Commands

Node from `.nvmrc`, pnpm from `package.json`. Before every commit, all of these pass (CI runs them on each pull request):

```sh
pnpm lint       # prettier --check . && eslint .   (pnpm format fixes formatting)
pnpm check      # wxt prepare && svelte-check
pnpm test       # Vitest; src/manifest.spec.ts also builds both browsers
pnpm build      # .output/chrome-mv3 and .output/firefox-mv3
pnpm test:e2e   # E2E=1 build in .output/e2e (starts with site access), then Playwright (Chromium only)
pnpm lint:firefox  # wxt build -b firefox && web-ext lint (warnings explained in REVIEW.md)
```

## Stack and conventions

- [WXT](https://wxt.dev) 0.21 (pinned), Manifest V3 for Chrome and Firefox from one `wxt.config.ts`. WXT writes `background.service_worker` for Chrome and `background.scripts` (event page) for Firefox.
- TypeScript (strict). Svelte 5 for the popup and the options page; plain TypeScript for the content script.
- `imports: false`: import everything explicitly, `browser` from `wxt/browser`. Use `browser.*` with promises, never `chrome.*`.
- Prettier: tabs, single quotes, `printWidth: 100`. ESLint with `typescript-eslint` and `eslint-plugin-svelte`.
- Tests sit next to the code (`*.spec.ts`), run in Vitest with `WxtVitest()` and WXT's `fakeBrowser`. End-to-end tests are in `e2e/`.
- Firefox can't be tested with Playwright: the manifest spec covers its manifest, the README's Firefox checklist the rest.

## Layout

| Path                               | What it does                                                                                                                                                                                |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `wxt.config.ts`                    | The manifest for both browsers: name, permissions, optional host permissions, `commands`, Firefox `browser_specific_settings.gecko`.                                                        |
| `src/entrypoints/background.ts`    | Migrates 1.2.0 settings, keeps each tab's counts (session storage), sets the badge, toggles `activated` on the shortcut. No state in memory; writes serialized.                             |
| `src/entrypoints/content/index.ts` | Content script, registered at runtime on the allowed sites, all frames. Renders on load and on storage changes, sends `CH_STATS`, answers `CH_REFRESH`.                                     |
| `src/entrypoints/popup/`           | Svelte popup: count, set tabs, mode, info labels, Activate, the "can't reach this page" notice.                                                                                             |
| `src/entrypoints/options/`         | Svelte options page (opens in a tab): sets, appearance, target, custom CSS, backup, reset.                                                                                                  |
| `src/assets/highlight.css`         | The highlight and label styles: injected into pages, and used by the options preview.                                                                                                       |
| `src/assets/components.css`        | Shared styles of the popup and the options page (`light-dark()` for dark mode).                                                                                                             |
| `src/lib/storage.ts`               | `loadSettings` (local and sync, sync wins), `saveSynced` (sets and custom CSS to sync, too big for 8 KB to local), `fitsSync`.                                                              |
| `src/lib/settings.ts`              | Storage types, `SET_DEFAULTS`, `OLD_KEYS`, `makeSet`, `migrateLegacy`, `parseImport`, `isValidHex`.                                                                                         |
| `src/lib/selector.ts`              | `buildSelector` (escapes attribute and value), `getUniqueComponents`.                                                                                                                       |
| `src/lib/highlight.ts`             | `render`: classes, labels in the overlay, custom CSS; returns the counts. `RENDER_KEYS`, `positionBadge`, `repositionLabels`.                                                               |
| `src/lib/stats.ts`                 | `computeBadgeTotal`: the sum of the enabled sets' counts.                                                                                                                                   |
| `src/lib/options.ts`               | Options helpers: `PRESET_COLORS`, `nextSet`, `normalizeSets`.                                                                                                                               |
| `src/lib/access.ts`                | `HOSTS`; `syncContentScript` registers the content script on the allowed sites; `injectIntoOpenTabs`; `unreachable` (`restricted`, `no-access`, `reload`); `originsFor`.                    |
| `src/lib/messages.ts`              | The runtime message types.                                                                                                                                                                  |
| `src/manifest.spec.ts`             | Builds both browsers and checks their manifests.                                                                                                                                            |
| `e2e/`                             | Playwright: fixture page and server (port 5577), highlight, multiple sets, per-tab counts, popup, options, sync quota, update from 1.2.0.                                                   |
| `site/`                            | The marketing site (static HTML, CSS, a little JS), deployed to GitHub Pages at component-highlighter.stefanimhoff.de by `.github/workflows/pages.yml` on pushes to `master` that touch it. |
| `public/icon/`                     | Toolbar and store icons (16, 32, 48, 96, 128).                                                                                                                                              |

## Storage schema (`browser.storage.local` and `browser.storage.sync`)

The keys and shapes are the same as 1.2.0, so an update keeps users' settings and export files stay compatible. Don't rename them.

| Key               | Type    | Default           | Description                                                  |
| ----------------- | ------- | ----------------- | ------------------------------------------------------------ |
| `activated`       | boolean | `false`           | Highlighting on or off, for every tab.                       |
| `showInfo`        | boolean | `false`           | Show info labels.                                            |
| `customCSS`       | string  | `""`              | Added to pages as `<style data-custom-css>` while activated. |
| `sets`            | `Set[]` | one "Default" set | The configuration sets; every enabled one highlights.        |
| `lastActiveSetId` | string  | unset             | The set tab the popup opened last.                           |

`sets` and `customCSS` live in `storage.sync` (SI-616), the rest in `storage.local`. Read settings with `loadSettings` and write `sets`/`customCSS` with `saveSynced` (`src/lib/storage.ts`), never with `storage.local` directly. A value over sync's 8 KB per item is written to `storage.local` and removed from sync; reads merge both areas, sync first. Listen on `browser.storage.onChanged` (all areas) and ignore removals: a removal is a value moving between the two areas, and the other area gets the same value. `activated`, `showInfo` and `lastActiveSetId` are per browser and stay local.

`browser.storage.session` holds `setStats`: `{ [tabId]: { [setId]: { count: number, list: string[] } } }`, each tab's match count and unique sorted values per set, and `frameStats`: `{ [tabId]: { [frameId]: … } }`, the same per frame. `setStats` is the sum of the tab's frames. Both are removed when the tab closes, and the browser clears them on quit. Only the background and the popup read them; the content script in each frame sends its own counts as `CH_STATS`. Versions before 2.0 kept `setStats` in `storage.local`; `onInstalled` removes it there.

A `Set` (`SET_DEFAULTS` in `src/lib/settings.ts`):

| Field                   | Type                                  | Default            |
| ----------------------- | ------------------------------------- | ------------------ |
| `id`                    | string (`crypto.randomUUID()`)        |                    |
| `name`                  | string                                | `"Default"`        |
| `enabled`               | boolean                               | `true`             |
| `dataAttribute`         | string                                | `"data-component"` |
| `highlightColor`        | hex string                            | `"#3b82f6"`        |
| `outlineStyle`          | `"solid"` \| `"dashed"` \| `"dotted"` | `"solid"`          |
| `outlineWidth`          | number (1–4, px)                      | `2`                |
| `mode`                  | `"all"` \| `"selected"` \| `"custom"` | `"all"`            |
| `selectedComponent`     | string                                | `""`               |
| `customComponentSearch` | string                                | `""`               |

Modes make these selectors (`buildSelector`): `all` → `[attr]`, `selected` → `[attr="value"]`, `custom` → `[attr*="text"]`.

Migration: on `onInstalled`, storage without `sets` (a fresh install, or a version from before configuration sets, with flat keys: `OLD_KEYS`) is converted by `migrateLegacy` into one set, and the flat keys are removed. Storage that has `sets` is kept. A fresh install writes these defaults to `storage.local` only, so they can't overwrite sets another browser synced; they move to sync on the first save. When sync already has `sets`, nothing is seeded. On `update`, local `sets` and `customCSS` move to sync with `saveSynced`, unless sync already has `sets` (sync wins).

Export files are `{ sets, customCSS }`; `parseImport` also reads the old flat format and returns `null` for anything else.

## Site access

Host access is optional (`optional_host_permissions`), so installing shows no warning. The popup's **Activate** and the toggle shortcut call `permissions.request` for `HOSTS` before any `await` (the browser only asks during a user gesture). The background re-registers the content script on install, on startup and on `permissions.onAdded`/`onRemoved` (`syncContentScript`), and on `onAdded` starts it in the open tabs. Chrome keeps the access that 1.2.0 users granted. `e2e/update.spec.ts` updates a 1.2.0 install in Chromium and checks that its settings survive and move to sync. Not checked by tests: the real prompts, and that a store update from 1.2.0 keeps the granted access; check them by hand before a release.

## Messages

| Message                                                  | From → to                   | What happens                                                                                                                                                                                                                                                                                  |
| -------------------------------------------------------- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `{ type: 'CH_STATS', stats: TabStats, fresh?: boolean }` | content script → background | Stores the counts under the sender's tab and frame in `frameStats`, their sum in `setStats` (session storage), and sets that tab's badge (empty while deactivated). `fresh` from the top frame (its first report, a new page) drops the tab's other frames and sends `CH_REFRESH` to the tab. |
| `{ type: 'CH_REFRESH' }`                                 | popup → content script      | Renders and counts again, so elements added since the page loaded are counted.                                                                                                                                                                                                                |

Everything else goes through storage: the popup and the options page write settings, and the content script re-renders when one of `RENDER_KEYS` (`activated`, `customCSS`, `sets`, `showInfo`) changes. `setStats` lives in session storage, outside the render keys.

## Page contract

Users' custom CSS targets these, so keep them: the class `.highlighted-component` with the custom properties `--highlight-color`, `--ch-outline-style` and `--ch-outline-width`; labels `.info-layer` (`.flipped` below the element) inside the fixed overlay `div[data-ch-overlay]`; `<style data-custom-css>`.

## Pull requests

Branch from `master`, one Linear issue per pull request with its ID in the title, for example `feat: popup (SI-600)`. Conventional commit messages.
