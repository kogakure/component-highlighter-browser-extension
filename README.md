# Component Highlighter

![Component Highlighter outlining the components of a page](images/preview.png)

Component Highlighter outlines the elements on a page that carry a data attribute you choose (`data-component` by default), so you see which UI component is which. One codebase builds the Chrome and the Firefox extension, both Manifest V3, with [WXT](https://wxt.dev) and Svelte.

It collects nothing: no account, no network requests, and your settings stay in your browser (the browser's own sync carries sets and custom CSS to your other computers, if you have it on).

## Install

- **Chrome, Edge, Brave, Arc, Opera:** [Chrome Web Store](https://chromewebstore.google.com/detail/component-highlighter/ekbddfmlknbbgegekjfkdkmeejdcelid)
- **Firefox (140 or newer, desktop):** Firefox Add-ons, listed once 2.0.0 is reviewed. Until then, build it and load it as below.

Updating from 1.2.0 keeps your settings. Settings from versions before configuration sets become one set named "Default".

## Use

Click the toolbar icon to open the popup and press **Activate**. Every element with the attribute, also inside iframes, gets an outline and a light fill in the set's color. **Deactivate** removes it again. The switch is global: it applies to every tab.

### Keyboard shortcuts

| Shortcut      | What it does                                    |
| ------------- | ----------------------------------------------- |
| `Alt+Shift+C` | Opens the popup.                                |
| `Alt+Shift+K` | Turns highlighting on or off without the popup. |

Change them in Chrome at `chrome://extensions/shortcuts`, in Firefox in the add-ons manager (gear menu → **Manage Extension Shortcuts**). If another extension already uses a key, the browser leaves it unset; pick one there.

### Popup

- **On page** shows how many matching elements the page has. The toolbar icon shows the same number while highlighting is on ("999+" above 999).
- **One tab per configuration set**, in the set's color, with that set's count. The popup remembers the last tab you used.
- **Mode** for the selected set:
  - **All Components:** every element with the attribute.
  - **Selected Component:** one value from the list of values found on the page.
  - **Custom Component:** values that contain your text (`button` finds `PrimaryButton` and `button-group`).
- **Show info labels** writes each element's attribute value above it (below it near the top of the window). SVG elements get no label. Click a label to copy its value; it shows "Copied" for a second.
- The first **Activate** asks for access to all websites; the extension installs without it. Once you allow it, highlighting starts in the open tabs too. The keyboard shortcut asks the same way, or opens the popup where the browser doesn't let it ask.
- When the extension can't reach the page, the popup says why: browser pages (`chrome://`, `about:`) and extension stores never allow it; without site access, **Allow access** asks for this site; a page the extension couldn't start on needs a reload.

### Options

Open them from the toolbar icon's menu (**Options**) or the browser's extensions page. They open in a tab and save as you type.

- **Configuration sets:** add (each new set gets the next preset color), rename, turn on or off, and delete sets (the last one stays). All enabled sets highlight at the same time, so you can show `data-component` in blue and `data-testid` in red.
- **Appearance** per set: five preset colors or any color (picker or hex), outline style (solid, dashed, dotted) and width (1 to 4 px), with a live preview. **Reset** restores the defaults.
- **Target** per set: the data attribute, with the CSS selector it makes.
- **Custom CSS** (for all sets): added to every page while highlighting is on. Matched elements have the class `.highlighted-component`, labels `.info-layer`.
- **Backup:** export the settings as JSON and import them again, also files from 1.2.0. A file that isn't valid settings shows an error and changes nothing.
- **Reset all to defaults.**

Sets and custom CSS sync to your other computers through the browser's sync (`storage.sync`), when you're signed in to the browser with sync on. Activate, info labels and the last set tab stay per browser. Sync allows 8 KB per item: a custom CSS (or a list of sets) bigger than that is saved in this browser only, and the options page says so.

## Permissions

| Permission                                               | Why                                                                                                                                                    |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `storage`                                                | Keeps your settings (`storage.local`, sets and custom CSS in `storage.sync`) and each tab's match counts until the browser closes (`storage.session`). |
| `scripting`                                              | Starts the content script on the sites you allowed, and in tabs that were already open when you allowed them.                                          |
| Optional host permissions `http://*/*` and `https://*/*` | Asked for on the first **Activate**. The content script finds, counts and highlights the elements on the pages you open.                               |

Installing asks for nothing beyond storage and scripting. The first **Activate** asks for "read and change your data on all websites". The extension only reads the data attribute you choose and adds classes and labels; it sends nothing anywhere itself. Updating from 1.2.0 keeps the access you already gave, so Chrome doesn't ask again. In Firefox it declares that it collects no data (`data_collection_permissions: none`).

## Develop

Requirements: Node from `.nvmrc` (26) and pnpm (the version in `package.json` → `packageManager`; `corepack enable` sets it up).

```sh
pnpm install
pnpm dev            # Chrome, rebuilds into .output/chrome-mv3-dev on every change
pnpm dev:firefox    # the same for Firefox
pnpm build          # .output/chrome-mv3 and .output/firefox-mv3
pnpm zip            # both builds and the sources zip as .zip files in .output/
```

Load a build unpacked:

- **Chrome:** open `chrome://extensions`, turn on Developer mode, **Load unpacked**, pick `.output/chrome-mv3`.
- **Firefox:** open `about:debugging#/runtime/this-firefox`, **Load Temporary Add-on**, pick `manifest.json` in `.output/firefox-mv3`. A temporary add-on is gone after a restart.

### Test

```sh
pnpm lint       # Prettier and ESLint (pnpm format fixes the formatting)
pnpm check      # svelte-check and TypeScript
pnpm test       # Vitest: unit tests, and both builds' manifests
pnpm test:e2e   # builds .output/e2e, then Playwright loads its Chrome build into Chromium
pnpm lint:firefox  # builds for Firefox and runs web-ext lint on it
```

The first `pnpm test:e2e` needs Chromium: `pnpm exec playwright install chromium`. The end-to-end tests use the fixture page `e2e/fixtures/page.html`. CI runs them on every pull request. Playwright can't answer the browser's access prompt, so `pnpm test:e2e` builds with `E2E=1` into `.output/e2e`, a build that starts with access to all websites like an update from 1.2.0; the prompt itself is covered by unit tests and the checks below. Before each release, load `.output/chrome-mv3` in Chrome: installing asks for no site access, the first **Activate** asks for all websites, and an open page highlights without a reload. Playwright can't load extensions in Firefox, so check the Firefox build by hand before each release (the Firefox checklist below).

### Firefox checklist

Run this in Firefox 140 or later before each release.

1. Run `pnpm build`, open `about:debugging#/runtime/this-firefox`, choose "Load Temporary Add-on…" and pick `.output/firefox-mv3/manifest.json`.
2. Run `node e2e/server.ts`, open <http://localhost:5577/page.html> and press **Activate** in the popup. Firefox asks for access to all websites; allow it. The elements get outlines without a reload and the toolbar badge shows the count.
3. Try each mode (all, one selected component, custom search) and each outline style; the page updates at once.
4. Turn labels on and off. Scroll the page: the labels stay on their elements.
5. Add a second set with another attribute; both highlight, each in its own color, and the popup lists both.
6. Add custom CSS in the options page; it applies on the page.
7. Open two tabs with different counts; each tab's badge shows its own count, and closing a tab doesn't break the other.
8. Export the settings in the options page, change something, import the file, and check that the old settings are back.
9. Revoke the site access ("Manage extension" → Permissions, or the add-on's site menu) and open the popup: it says the page can't be reached. Press **Deactivate**, then **Activate**: Firefox asks again. Deny it and the popup offers **Allow access**.
10. Check the popup and the options page in light and dark mode.
11. Press `Alt+Shift+C`: the popup opens. Press `Alt+Shift+K` twice: highlighting turns off and on again in every tab. Change both keys under "Manage Extension Shortcuts" in the add-ons manager and try the new ones.
12. With Firefox Sync on, change a set in the options page; it shows up in Firefox on another computer signed in to the same account (Firefox syncs add-on data about every 10 minutes, or on "Sync Now"). Paste more than 8 KB of custom CSS: the options page says it's saved in this browser only.

### Release

1. Set the new version in `package.json` (`npm version <x.y.z> --no-git-tag-version`, or edit it), commit it, and tag the commit `v<x.y.z>`.
2. From that clean checkout (`git status` shows nothing), run `pnpm zip`. It makes `component-highlighter-<version>-chrome.zip`, `-firefox.zip` and `-sources.zip` in `.output/`. The sources zip takes the files in `zip.includeSources` (`wxt.config.ts`) from the working tree, so untracked files would end up in it.
3. Upload the Chrome zip to the Chrome Web Store. Upload the Firefox zip and the sources zip to Firefox Add-ons, with the notes to reviewer from [REVIEW.md](REVIEW.md). REVIEW.md tells the reviewer how to rebuild the Firefox zip byte for byte.

## License

[MIT](LICENSE)
