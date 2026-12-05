# component-highlighter-browser-extension

## Firefox checklist

Run this in Firefox 140 or later before each release.

1. Run `pnpm build`, open `about:debugging#/runtime/this-firefox`, choose "Load Temporary Add-on…" and pick `.output/firefox-mv3/manifest.json`.
2. Run `node e2e/server.ts`, open <http://localhost:5577/page.html> and switch the extension on in the popup. The elements get outlines and the toolbar badge shows the count.
3. Try each mode (all, one selected component, custom search) and each outline style; the page updates at once.
4. Turn labels on and off. Scroll the page: the labels stay on their elements.
5. Add a second set with another attribute; both highlight, each in its own color, and the popup lists both.
6. Add custom CSS in the options page; it applies on the page.
7. Open two tabs with different counts; each tab's badge shows its own count, and closing a tab doesn't break the other.
8. Export the settings in the options page, change something, import the file, and check that the old settings are back.
9. Revoke the site access ("Manage extension" → Permissions, or the add-on's site menu) and open the popup: it says the page can't be reached.
10. Check the popup and the options page in light and dark mode.
