# Building Component Highlighter from source

For reviewers on addons.mozilla.org. This sources zip holds the extension's code (`src/`, `public/`), its configs (`package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `.npmrc`, `.nvmrc`, `tsconfig.json`, `wxt.config.ts`), a test page (`e2e/fixtures/`, `e2e/server.ts`), `README.md`, `LICENSE` and this file.

The extension is written in TypeScript and Svelte and bundled by [WXT](https://wxt.dev) (Vite). Nothing is minified by hand, and no code is downloaded at runtime.

## Requirements

- **Node.js 26** (the version in `.nvmrc`; `.npmrc` sets `engine-strict`, so older versions refuse to install). Tested with Node 26.14.0.
- **pnpm 12.25.1** (the version in `package.json` → `packageManager`): `npm install -g pnpm@12.25.1`, or `corepack enable`.
- macOS, Linux or Windows; the build needs no other tools. `pnpm install` downloads the packages pinned in `pnpm-lock.yaml` from the npm registry.

## Build

From the folder the sources zip was unpacked into:

```sh
pnpm install --frozen-lockfile
pnpm zip
```

The output lands in `.output/`:

- `firefox-mv3/`: the unpacked Firefox extension
- `component-highlighter-2.0.0-firefox.zip`: the zip that was uploaded; it matches the upload byte for byte
- `component-highlighter-2.0.0-sources.zip`: this sources zip again
- `chrome-mv3/` and `component-highlighter-2.0.0-chrome.zip`: the Chrome build, not part of the submission

`pnpm exec wxt build -b firefox` builds only `firefox-mv3/`.

## Testing it

There is no account and no server: the extension makes no network requests, and settings and counts stay in the browser. Sets and custom CSS are in `storage.sync`, so Firefox Sync carries them to the user's other computers when it is on; the extension sends nothing itself.

1. Load `.output/firefox-mv3/manifest.json` in `about:debugging#/runtime/this-firefox` ("Load Temporary Add-on…").
2. Run `node e2e/server.ts` and open <http://localhost:5577/page.html>, a page with `data-component` attributes. The content script runs only on http(s) pages, so open it through the server, not as a file.
3. Click the toolbar icon and press **Activate**, and allow access to all websites when Firefox asks: the add-on installs with optional host permissions only, and registers its content script (`scripting.registerContentScripts`) once allowed. The elements get outlines and the toolbar badge shows the count. **Show info labels** adds a label with each element's `data-component` value.
4. The options page (the add-on's Preferences in `about:addons`) sets the attribute, the colors, extra sets and custom CSS.

## `web-ext lint`

`web-ext lint` on `firefox-mv3/` reports no errors and two warnings:

- `UNSAFE_VAR_ASSIGNMENT` (`innerHTML`, in `chunks/components-*.js`): Svelte's runtime builds each component's static template from a string compiled into the bundle and then clones it. No page content or stored value goes into `innerHTML`; the extension's own code doesn't set it.
- `KEY_FIREFOX_ANDROID_UNSUPPORTED_BY_MIN_VERSION` (`manifest.json`): `data_collection_permissions` needs Firefox for Android 142, but `strict_min_version` is 140. The add-on is submitted for desktop Firefox only, where 140 supports the key.

## For maintainers

Build the zips from a clean checkout (`git status` shows nothing): the sources zip takes the files listed in `zip.includeSources` in `wxt.config.ts` from the working tree, untracked files included. Each upload needs a higher `version` in `package.json`; update the version and file names above with it.

Notes to reviewer for the AMO upload form (383 characters, the limit is 500):

> Component Highlighter outlines page elements that carry a data attribute the user picks (default data-component), to see which UI component is which. No account, no network requests, no data leaves the browser except settings through the browser's own sync (storage.sync). To test: open a page with data-component attributes (REVIEW.md has one), click the toolbar icon, press Activate. TypeScript/Svelte bundled by WXT; build steps in REVIEW.md.
