# handler-gallery

The Page Handlers panel: **Tools > Page Handlers...**

A page handler draws a kind of file that isn't Markdown ([docs/handlers.md](../../../docs/handlers.md)). They're folders in the data folder, `handlers/system` (BonBon's) and `handlers/user` (the reader's), and until now nothing in the app said they were there.

## The panel

One panel is over the window at a time: opening this one closes Preferences, and while it's open, Preferences opening or the typing moving outside it (Find, Open Location) closes it.

* **Yours**, then **BonBon's**: each handler by the extension it handles. One of yours says where it came from (the host and the day it was installed, or "from the handlers folder" for one made by hand), whether it's been changed since, and whether it's used in place of one of BonBon's. One of BonBon's says when yours is used in its place.
* **On**, a checkbox on each of yours. Off, the file is renamed `handler.disabled.js`, so `pageHandlers.js` doesn't find it and the page goes to BonBon's handler, or to none. Nothing else keeps the state: what's in the folder is what's true.
* **Uninstall**, on each of yours, asks once more in the row (Remove / Keep), then puts the handler's folder in the system's trash; where there's no trash it's deleted.
* **Open Handlers Folder**.
* **Install Handler from URL...**

## Installing from an address

A handler is a program the reader is choosing to run, so:

1. The address is typed or pasted into this panel. Nothing else can start an install: no link, no page, no command's parameter. The box always starts empty.
2. It must be `https`. (`http` is allowed for `localhost` only, and only when the app is run from its folder and not packaged, which is what the tests install from.) A redirect is followed, and every address on the way is held to the same rule before anything is asked of it (`isRedirectAllowed`, a parameter `pageRequests.httpGet` has for this), so no request goes out over plain http; the address the file came from is the one shown.
3. **Get It** fetches the file through the app (`main.js`, with `pageRequests.httpGet`) and writes nothing. 200 KB at most; it has to be text; a web page is refused. A `config.json` beside it comes along when the server has one that is JSON.
4. The reader is shown: the warning, *This is a program. Install it only if you trust where it came from.*; the address it came from; its size; its SHA-256; the extension it will handle (from the address when it ends `.../csv/handler.js`, otherwise the reader says) and what installing changes (replaces yours, or is used in place of BonBon's); the whole program, as text, in a box that scrolls down and wraps its lines, so nothing is out of sight to the right; its `config.json`; and what a handler can and can't reach.
5. A character that can't be seen is drawn as its number, `<U+202E>`, in red where it is, and a second warning says how many the file has: the bidi marks, embeddings, overrides and isolates, the zero-width characters, the invisible ones that can be part of a name, and a carriage return or line separator that ends a line for JavaScript and not for the window (after one of those the box starts a new line too). They're counted, not refused: emoji use some.
6. **Install** only answers a real click. The app installs the bytes it kept from step 3, the ones that were shown, found by a ticket good once; the window never sends code back. Changing the address, Cancel, or closing the panel throws the fetched file away.
7. It goes to `handlers/user/<extension>/handler.js`, with `config.json` if there was one and an `install.json` (address, SHA-256, size, date). Markdown's extensions are refused: Markdown never goes to a handler.

Nothing is ever fetched on its own, and an installed handler is never updated.

## What an installed handler can and can't reach

From `pageHandlers.js`, and checked with a handler that tried each of these in the running app (Electron 45.6.1):

* It runs in a worker in a hidden, sandboxed window with no Node: no `require`, `process` or `fs`. `fetch`, `XMLHttpRequest`, `WebSocket`, `importScripts` and a worker of its own are all refused or get nowhere; no request reached the test server. IndexedDB is denied, and there's no `caches`, `localStorage`, `navigator.storage`, clipboard, service worker or device API. It's stopped after `ctSecsHandlerTimeout` (5) seconds.
* It **is given** the text of every page with its extension that the reader opens, local files too, with the page's address and every header the server sent. It can also read the engine's user-agent line, the language, the time zone and the number of processors.
* What it sends back is cleaned by DOMPurify in the shell: no script, style, forms or frames. **Links and pictures stay**, and a picture is fetched by the window from whatever address the handler wrote. So a handler can't reach the network itself, but it can put what it was given into a picture's address, and the window will ask for it. The panel says so before the reader installs.

## Files

`renderer.js` the panel; `style.css`; `main.js` the list, off and on, uninstall, the folder, fetch and install. Test: `code/test/handler-gallery.js`, which also tests the handlers added to `code/handlers/system` with this feature: `csv`, `opml`, `ics`, `yaml` (and `yml`, the same file) and `toml`.
