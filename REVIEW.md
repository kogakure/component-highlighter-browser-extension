# Review notes

## `web-ext lint` warnings

`pnpm lint:firefox` builds `.output/firefox-mv3` and runs `web-ext lint` on it. CI fails on any error. These two warnings remain on purpose:

- **`UNSAFE_VAR_ASSIGNMENT` in `chunks/components-*.js`:** Svelte's runtime builds each component's static template with `innerHTML` and then clones it. The string comes from the compiled component, never from the page or from storage. Our own code doesn't set `innerHTML`.
- **`KEY_FIREFOX_ANDROID_UNSUPPORTED_BY_MIN_VERSION` in `manifest.json`:** `data_collection_permissions` needs Firefox for Android 142, but `strict_min_version` is 140. The add-on is listed for desktop Firefox only, where 140 supports the key, so the warning doesn't apply.
