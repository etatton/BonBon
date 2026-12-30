# Testing BonBon

Tests run the real app, with Playwright's Electron driver, against a small local site. They never go to the network for a page and never touch your own data folder.

## Running

From the `code` folder, after `npm install`:

	npm test                              # every test in the test folder, one after another (test/all.js)
	xvfb-run -a node test/all.js smoke    # only the ones named
	xvfb-run -a node test/smoke.js        # one test by itself; any test runs this way

`xvfb-run` is for a Linux machine with no display; on a Mac it's just `node test/smoke.js`. Playwright must be installed where node can find it (globally, with NODE_PATH pointing there); it isn't one of the app's packages. The engine, Electron, isn't fetched by `npm install` any more (since Electron 42): it's downloaded the first time the app or a test starts, a hundred megabytes or so, and kept in `node_modules/electron/dist`. `npx install-electron --no` fetches it ahead of time. A test prints `PASS name` or `FAIL name: why`, and exits with 1 when it fails. Screenshots go in `test/output` (not in git), or the folder `BONBON_TEST_SHOTS` names.

## The tests

* `smoke.js` -- the home page is drawn with the chrome around it, a link is followed, an address is typed.
* `odd-titles.js` -- a page whose front matter has a title that isn't text to YAML (a year, a day, nothing at all): the tab, the History menu and the typeahead show it, and the app starts again with such a page in its history, or with a history an earlier copy saved.
* `offline.js` -- the app starts and works with no network, and the window's Content Security Policy refuses nothing the app needs. The app is run with every host name but localhost unresolvable and every request it makes is recorded: the only one that tries to leave is the hit counter's. It checks that the libraries, icons and fonts come from `vendor`, then tries what used to come from a server: an XML file's colors, the alert dialog, the bookmarks outline.
* `features.js` -- what leans hardest on the engine: tabs (new, switch, open behind, close, saved in tabs.json), back and forward, the `.json` and `.js` page handlers and the hidden window they run in (and that a handler has no Node and no network), a picture as a page, a PDF in a tab (it counts the pixels of the PDF's colored block in the window, and looks for Chromium's PDF viewer), the View Source window, Open local file (the system's dialog is answered for it), the bookmarks dialog, find in page, the two right-click menus and the clipboard, and that every window is sandboxed, isolated and without Node. It also checks the app is running on the Electron `package.json` pins.

* `featureSystem.js` -- the plumbing features are built on, docs/features.md. It writes a feature into a temporary folder (renderer.js, style.css, main.js), starts the app with it, and asks for everything the contract promises: discovery, each event, a command in the menu bar and the three-dots menu, a toolbar button, a sidebar panel beside the calendar, prefs in prefs.json and in the Preferences panel (and config.json's three flags there), the renderer reaching its main.js and nothing else. Then it starts the app again on the same data folder to see the prefs remembered.

* `dataSafety.js` -- what the app remembers is safe from a crash in the middle of a write and from a second copy of the app: a data file cut short (prefs.json, a feature's JSON file, the feeds' subscriptions.opml) is renamed `.corrupt-<date>` and not written over; `context.writeFileAtomic`; a burst of prefs, as a slider dragged, is a write or two; the app started again on the same data folder quits, and the first copy opens the `bon://` address it was started with.
* `featureHooks.js` -- what a review of the feature system found, kept fixed: the main window can't be taken to another address (a link a feature didn't wire, `window.open`, a script setting `location`), a pref or a site can't be named `__proto__`, `pageLoaded` doesn't offer the page element while the window holds the page before, a sidebar panel is drawn when the page's links are whole; and the hooks added then: `context.onPageFetched`, `goBack`, `goForward`, `getNeighbors`, `goNeighbor`, `newTab`, `moveTab`, `updateChromeHeight`, and the events `anchorFollowed`, `pageLoadFailed` and `windowWillClose`.

* `allFeatures.js` -- what only shows with every feature on at once, kept fixed after the whole-app pass of 12/5/26: what the app asks the network for at startup with nobody asking; no key on two commands, none on a key of the text's or the system's; the menus in groups and the three-dots menu short; the address bar in one row with room for the address at 1000 and 700 pixels wide; five sidebar panels with five different switches; Preferences with every section, in order, scrolling; a row of the Outline landing its heading under the chrome at 150%, and the reading position kept there; one Escape doing one thing in focus mode; the arrow keys not turning the page behind a panel or the editor; a highlight, the find bar's marks and the block being read aloud all painted at once; Cmd-S in the editor; and no listeners or elements left behind by fifty page loads.

`all.js` isn't a test: it runs every other `.js` file here but `harness.js`, each in its own process, and counts the failures. A new test is a new file; nothing lists them.

## Writing a feature test

Make `test/myfeature.js`, starting from `smoke.js`:

	const harness = require ("./harness.js");
	
	harness.runTest ("my feature", async function () {
		const theApp = await harness.launchApp ();
		try {
			await harness.waitForPage (theApp, {text: "Welcome to the BonBon test site"}); //the home page
			await harness.openUrl (theApp, "/2026/11/09/longread.md", {text: "longread-top-marker"});
			await theApp.page.click (".buttonSource"); //theApp.page is a Playwright Page on the shell, index.html
			harness.assert ((await harness.getPageText (theApp)).indexOf ("title: The long read") !== -1, "the source should show.");
			await harness.screenshot (theApp, "test/output/myfeature.png");
			}
		finally {
			await harness.close (theApp);
			}
		});

## What the harness gives you

* `startServer ({folder})` -- the fixture site on a free port: `{origin, urlHome, requests, close}`. `requests` lists what the app asked for, `{method, path, accept}`. `/search?q=` is the site's search, `/hello` its hit counter.
* `launchApp ({server, urlHome, config, dataFolder, env, args, beforeWindow})` -- starts a server if you don't pass one, makes a fresh temporary data folder, starts the app: `{page, electronApp, server, dataFolder, consoleMessages, pageErrors}`. `config` sets values in the data folder's config.json, `{flCalendar: true}` say. Pass `dataFolder` to keep one between two launches. `beforeWindow (electronApp)` is called as soon as the app is running, before its window is waited for.
* `waitForPage (theApp, {url, text, timeout})` -- waits until the tab in front has loaded a page whose address ends with `url` (or matches it, a RegExp) and whose text has `text`. Give `text` whenever you can; it's what proves the new page is drawn.
* `openUrl (theApp, url, options)` -- types the address in the address bar, presses Return, waits. `/path` is on the test's server.
* `getState (theApp)` -- `{url, title, text, ctTabs, ixCurrentTab, scrollY}`. `getPageText (theApp)` -- the page's text, without the chrome.
* `screenshot (theApp, path)`, `close (theApp)`, `assert (flCondition, message)`, `runTest (name, asyncFunction)`.

For a feature (docs/features.md):

* `evaluate (theApp, fn, param)` -- runs `fn (param)` in the shell, where `bonbon`, `currentTab ()`, `tabs` and `config` are; a promise for its answer.
* `getPrefs (theApp)` -- prefs.json as the app has it, `{prefs, sites}`. `setPref (theApp, key, value)` -- through `bonbon.prefs.set`; saved when the promise resolves.
* `runCommand (theApp, name, param)` -- a command registered with `bonbon.addCommand`; true when it ran.
* `getMenuItems (theApp, "View")` -- that menu's items, `[{label, accelerator, type, checked, enabled}]`, or undefined; the app's own menu is `"BonBon"`. `clickMenuItem (theApp, "View", "Reload This Page")` -- chooses one.
* `pressAccelerator (theApp, "CmdOrCtrl+Shift+L")` -- a key that belongs to the menu bar. Playwright's keys go to the page and never reach the menu bar, so this finds the item with that accelerator and chooses it, and throws when there's none; it answers the item's label.
* `pressKey (theApp, "Control+Shift+K")` -- a key typed in the window, Playwright's names, for what the page itself listens for.
* `scrollPage (theApp, y)` -- scrolls the page (the window is what scrolls) to `y`, or `"bottom"`; answers where it ended up, after the scroll events.
* `pinch (theApp, deltaY, {x, y, selector})` -- a trackpad pinch as the page sees one, a wheel event with `ctrlKey`; under zero is zoom in. It's made in the page (isTrusted is false). Answers true when a listener called preventDefault.
* `launchApp ({featuresFolder})` -- a folder of features made for the test, loaded after the app's own.

In `theApp.page.evaluate` the shell's own globals are there: `currentTab ()`, `tabs`, `loadUrl`, `config`. For the main process use `theApp.electronApp.evaluate`.

## The fixture site

`test/fixtures`, served from the root of `http://localhost:<port>/`:

* `index.md` -- the home page, also served at `/`; links to every page, to a missing page and to a picture.
* `2026/11/02/welcome.md` -- short, with a captioned picture. `2026/11/09/longread.md` -- several screens, headings h1 to h6, markers at top, middle and bottom. `2026/11/16/formatting.md` -- code blocks, a table, lists, a quote, pictures, HTML to strip. `2026/11/23/feeds.md` -- links to `rss.xml`. `2026/12/01/macros.md` -- front matter macros. `about.md`.
* `.well-known/toc.opml` -- all seven pages, in that order (the arrows), years, months and days (the calendar, with `flCalendar`). `.well-known/bonbon.json` -- `urlSearch`.
* `rss.xml`, `favicon.ico`, `images/`.
* `files/data.json` and `files/script.js`, for the page handlers; `files/tiny.pdf`, one page with a block of one color (RGB 204, 51, 153) and the words pdf-fixture-marker.

In an `.opml`, `.json` or `.xml` fixture `[%origin%]` becomes the server's address. Each page ends with a marker, `welcome-aboard-marker` for one, to wait for. Add pages freely; if you add one to `toc.opml`, the arrows of its neighbors change.

## How the app knows it's a test

Two environment variables, read in `main.js` (FOR TESTING): `BONBON_DATA_FOLDER`, the data folder to use, and `BONBON_HOME_URL`, the home page. The harness sets both, and points `urlHitCounterServer` at the fixture server. A third, `BONBON_FEATURES_FOLDER`, read in `featureLoader.js`, is what `featuresFolder` sets. All three are heard only when the app is run from its folder, as the tests run it; the packaged app (`app.isPackaged`) ignores them.
