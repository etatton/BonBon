# Features

How a feature is added to BonBon without editing the app's big files. This page is the contract; the code behind it is `code/featureApi.js` (the window's side), `code/featureLoader.js` (the app's side) and the lines marked 12/5/26 in `index.js`, `main.js` and `preload.js`. `code/test/featureSystem.js` and `code/test/featureHooks.js` test what's said here.

## What a feature is

A folder, `code/features/<slug>/`, with any of:

* `renderer.js` -- runs in the shell (index.html), after index.js is loaded and before the first page is drawn. Uses the global `bonbon`.
* `style.css` -- linked in the shell, after the reader's stylesheet and before the reader's own CSS (urlUserCss), which stays last.
* `main.js` -- runs in the main process: `module.exports = function (context) {...}`, called once at startup, before there's a window.
* anything else it needs (a `readme.md`, pictures, a library); only those three names are loaded.

The slug is lower case letters, digits and dashes, starting with a letter. The app scans the folder at startup; a folder that's there is on. Features load in alphabetical order. Nothing in index.html, main.js or preload.js lists them, and **a feature should not edit those files, index.js or index.css**. If you truly need a hook that isn't here, add the smallest one to `featureApi.js` beside the others and say so in your report.

The Content Security Policy applies to a feature: no inline `<script>`, no `eval`, no script or font from the network. Inline styles and `style` elements are allowed. Icons are Font Awesome Free 5.12 (`fas fa-...`, `far`, `fab`); Pro icons aren't there. Bootstrap 2 is loaded, and it floats every element whose class has `span` in it: for a class like `spanMyThing` add `float: none; margin-left: 0; min-height: 0;`. Prefix classes, pref keys, command names and anything you put on a tab object with your slug.

## bonbon, in renderer.js

### Events

`bonbon.on (name, fn)`, `bonbon.off (name, fn)`, `bonbon.fire (name, data)` (for your own events). A listener that throws is reported in the console and the rest still run.

| name | when | fn is called with |
|---|---|---|
| `startup` | once, when the tabs are restored and the bookmarks are in | nothing |
| `pageLoaded` | a page has arrived in a tab (maybe one in the background), before it's drawn: the window still shows the page that was there, so `info.element` is undefined here. Read the new page from `info.markdown` or `info.tab.html`, or wait for `pageShown`. Set `info.tab.scrollY` here to choose where it opens | `info` plus `flFromHistory` (back, forward, reload, a restored tab), `flKeepPlace` (a live reload) |
| `pageShown` | the current tab's page was put in the window: after a load, a tab switch, a tab closing, the Markdown button, `redrawPage`. The page element is rebuilt each time, so redo anything you added to it | `info` |
| `pageWillUnload` | a tab is about to ask for another page (a reload too) or close; not fired for an empty tab, nor when the window closes (that's `windowWillClose`) | `info` plus `urlNext` (undefined when closing), `scrollY` |
| `pageLoadFailed` | the page `pageWillUnload` said was coming didn't: it couldn't be had, or it was handed to the reader's other browser or the system's PDF viewer. The tab is back on the page it had | `info` (of the page the tab is back on) plus `urlAsked`, `flOpenedOutside`, and `status` and `message` when it couldn't be had |
| `anchorFollowed` | a link to a place in the page was clicked: the tab's `url` changed, hash and all, and no page was loaded | `{tab, url}` |
| `tabSwitched` | another tab came to the front (after its `pageShown`) | `{tab, ixTab, tabBefore}` |
| `tabClosed` | a tab closed | `{tab, ixTab}` |
| `tabsChanged` | the tab strip was redrawn: opened, closed, moved, chosen, retitled. Often | `{tabs, ixCurrentTab}` |
| `stylesheetChanged` | the reader chose another stylesheet and it's in | `{name}` |
| `stylesheetsPanelShown` | the stylesheets panel (the A in the address bar) was opened: it was emptied and filled with the pills, and is about to be placed under the A. Append your controls to `element`; they're gone the next time it opens, so add them each time | `{element}`, `.divStylesheetsPanel` |
| `linkHover` | the mouse moved onto a link, or off (only changes) | the `a` element, or `null` |
| `windowWillClose` | the window is going: the app is quitting, the window was closed, or the last tab was (off the Mac that closes the app, and no `pageWillUnload` or `tabClosed` comes). The last chance to save; what you send with `bonbon.prefs.set` or `bonbon.invoke` is sent, but nothing here can wait for an answer | `{tabs, ixCurrentTab, tab, scrollY}`, the tab in front and where it's scrolled to |
| `<slug>.<name>` | your main.js called `context.send (name, data)` | `data` |

`info` is `{tab, url, title, kind, frontMatter, markdown, flShowSource, flCurrent, element}`. `kind` is `"markdown"` for a page; `"empty"` (a new tab, url undefined); `"loading"` (the page hasn't arrived or didn't come); `"viewSource"`; or `"html"`, `"xml"`, `"text"`, `"image"`, `"pdf"`, `"file"`, `"handler"`. `frontMatter` (an object) and `markdown` (the text as the server sent it, front matter included) are only there for `"markdown"`. `flShowSource` true means the Markdown button is on and the element holds the text, not the page. `element` is `.divPage` when this tab's page is the one in the window, and undefined when it isn't: for a tab in the background, in `pageLoaded`, and while a tab's next page is on its way. Check it before you read it.

A tab is the shell's own object: `url`, `title`, `frontMatter`, `source`, `kind`, `html`, `pageHistory`, `ixHistory`, `scrollY`, `toc`, `tocNeighbors` (`{urlPrev, urlNext}` from the site's table of contents, for a page whose front matter names neither; use `bonbon.getNeighbors`), `flShowSource`. Read them; change only `scrollY`. `html` is the page as it's put in the window, before the links are resolved; a `template` element's `innerHTML` will parse it without loading its pictures. Your own values on it (`tab.myslugThing`) last as long as the tab does and aren't saved.

### Getting around

* `bonbon.currentTab ()`, `bonbon.getTabs ()` (the array, in strip order), `bonbon.getPageInfo (tab)` (the `info` above; the current tab when none is given).
* `bonbon.setAnchor (tab, id)` -- the tab's address gets `#id`, as a link to a place in the page does it: the address bar, the saved tabs, and `anchorFollowed` is fired. The caller does the scrolling.
* `bonbon.getPageElement ()` -- `.divPage`, the rendered Markdown. `bonbon.getPageColumn ()` -- `.divPageColumn`, which holds `.page` > `.divPageHeader` (the arrows) + `.divPage`. The window is what scrolls (`window.scrollY`); the chrome is fixed at the top, `--chromeHeight` pixels tall (a CSS variable on the root).
* `bonbon.loadUrl (url, {newTab, background})` -- in the current tab, or a new one, in front unless `background`.
* `bonbon.followLink (url, {newTab})` -- as a click on a link: an HTML page goes to the reader's other browser. `newTab` opens behind.
* `bonbon.getMirrorUrl (tab, url)` -- where a click on a link to `url` really goes when the tab's site holds the Markdown copy of the linked one; undefined when it doesn't. The current tab when none is given.
* `bonbon.goBack ()`, `bonbon.goForward ()` (the tab's own history), `bonbon.reload ()`.
* `bonbon.getNeighbors (tab)` -- `{urlPrev, urlNext}`, whole addresses, either may be undefined: where the arrows above the page go, from the front matter's `urlPrev` and `urlNext` or else the site's table of contents (which is a loop). `bonbon.goNeighbor ("prev" or "next")` goes there, as a click on the arrow; false when there's none.
* `bonbon.switchToTab (ix)`, `bonbon.closeTab (ix)` (the current one when not given), `bonbon.redrawPage ()`.
* `bonbon.newTab ()` -- an empty tab in front, as CmdOrCtrl+T; answers the tab. `bonbon.moveTab (ixFrom, ixTo)` -- as a tab dragged along the strip; the current tab stays current; false when there's no such place.
* `bonbon.addInternalPage (name)` -- makes `bonbon://name` an address of the app's own and answers it: it can be typed, loaded with `bonbon.loadUrl`, and it stays in a tab's history and comes back at startup like any page. Your main.js supplies the page: in `context.onPageFetched`, when `url` is that address, answer `{flOk: true, url, frontMatter, html, source}` (`html` goes in the window as it is, so nothing from the network belongs in it unescaped). The feeds feature's River of News is one.
* `bonbon.setPage (tab, {frontMatter, html, source})` -- puts a page your main.js converted in the tab, in place of the one there, drawn as a loaded page is (macros, captions, `pageShown`); the address and the history stay. False for an empty tab. The editor's preview is drawn with it.
* `bonbon.addLeaveGuard (function ({tab, urlNext, flClosing, flFromHistory}, proceed) {...})` -- asked before a tab with a page in it loads another (a reload too) or closes. Answer true to hold the tab as it is, and call `proceed ()` later if the reader says to go on. Not asked when the window closes. A held tab's history stays on the page that's showing.
* `bonbon.updateChromeHeight ()` -- call it after you show, hide or add to the chrome (`.divChrome`): `--chromeHeight` is measured again. The shell sets it on the root element itself, so a rule in your style.css can't.
* `bonbon.wireLinks (container)` -- makes the `a` elements in something you drew load in the tab, as the page's do. Call it for every link you draw. A link that was missed is still caught: a click on it is followed as a wired link's is, and the app won't let the window itself go to any address (see The window stays put).
* `bonbon.getConfig ()` (config.json), `bonbon.getStylesheetName ()`, `bonbon.features` (the slugs found).
* `bonbon.getStylesheets ()` -- `[{name, title}]`, the stylesheets in the reader's folder. `bonbon.setStylesheet (name)` -- chooses one, as a pill in the panel does but with no fade: the column is blank until it's in. A promise, false when there's none by that name. Its `stylesheetChanged` has `flByFeature: true`, so a listener can tell it from the reader's own choice.

### Commands

	bonbon.addCommand ({name, label, accelerator, menu, flMoreMenu, type, checked, enabled, fn});

`name` (unique, `"myslug.doIt"`) and `fn` are required. `menu` puts it in that menu of the menu bar, at the bottom under a line (the File, View, History and Feeds menus are then put in groups by `menuLayouts` in `featureLoader.js`, which names the commands of the features that come with the app; a command it doesn't name stays at the bottom): `"File"`, `"Edit"`, `"View"`, `"History"`, `"Bookmarks"`, or a new name (`"Tools"`), which makes a menu before Window. `accelerator` is Electron's (`"CmdOrCtrl+Shift+L"`) and only works with a `menu`. `flMoreMenu: true` also puts it in the three-dots menu; that menu is for commands with no button in the chrome, so not for one you gave a toolbar button. `type: "checkbox"` with `checked` makes a checked item. `bonbon.setCommandState (name, {checked, enabled, label})` changes it later; `bonbon.runCommand (name, param)` runs one (false when there's none or it's disabled).

Keys already taken by the app: CmdOrCtrl with T, W, D, F, G, Shift+G, R, Alt+U, Alt+I, Shift+H, `[`, `]`, `,`, Q, M, and the editing keys Z, Shift+Z, X, C, V, Shift+V, A. By the features that come with it: CmdOrCtrl with L, P, E, S, K, 9, `=`, `-`, 0, Shift+T, Shift+N, Shift+F, Shift+O, Shift+A, Shift+L; Cmd+Option+Left and Right on the Mac, Ctrl+PageUp and PageDown elsewhere; and, heard in the window with no menu item, CmdOrCtrl+1 to 8, Ctrl+Tab, and in the editor's text CmdOrCtrl with S, B, I, K. Don't take a key that moves or edits in text (CmdOrCtrl or Alt with an arrow, Backspace or Delete) or one the system keeps (Cmd+H, Ctrl+Alt with an arrow). `code/test/allFeatures.js` fails when two commands have one key, or one has a key from that list.

### Toolbar

	const theButton = bonbon.addToolbarButton ({name, icon: "fas fa-book-open", title, onClick: function (event, theButton) {...}});

An icon in the address bar, left of the Markdown button, class `buttonFeature`, `data-name` the name. It answers the element; give it the class `current` (green, on) or `disabled` (gray, clicks ignored; in a window narrower than 800 pixels a disabled button isn't shown, so the address keeps its room).

### Sidebar

	bonbon.addSidebarPanel ({name, title, icon, width, isAvailable: function (tab) {...}, render: function (container, tab) {...}});

The column at the right of the page. One panel shows at a time; the calendar (config.json's `flCalendar`) is one, named `calendar`. `render` fills `container` (a `.divSidebarPanel`, empty, already in the window) each time the current tab is drawn; answer `false` when there's nothing to show for this tab. A third argument, `{elementFocused}`, is the element of your panel that had the keyboard when the sidebar was drawn again (it's out of the window by then), or undefined: give the keyboard to what you drew in its place, so another feature's `refreshSidebar` doesn't take it from the reader. It's called when the page is in `.divPage` with its links and pictures resolved against the page's address, its headings given their link icons and its pictures captioned, so a panel can read the page (an outline of its headings, say); `pageShown` comes a little later. `bonbon.refreshSidebar ()` can call it at other times, when `bonbon.getPageInfo (tab).element` may be undefined. `isAvailable`, optional, says whether the panel applies at all (your own on/off pref, say). With no panel to show there's no sidebar and the text is centered; with two or more a row of small switches sits above (`icon`, or else `title`), and the reader's choice is remembered. `width` is in pixels, 160 when not given. `bonbon.refreshSidebar ()` draws it again; `bonbon.showSidebarPanel (name)` chooses yours.

### Panels over the page, and the Escape key

With every feature on, a dozen things can be up over the page, and a key that's heard on the whole window has to know.

* Give what you draw over the page (a panel, a palette, a box beside the selection, a question) the attribute `data-bonbon-panel`: `thePanel.dataset.bonbonPanel = "myslug"`. `bonbon.isPanelOpen ()` is true while one is in the window and not `display: none`, or one of the shell's is up (the find bar, the site's search bar, the stylesheets panel, the three-dots menu, the address bar's list, Preferences, a dialog). The arrow keys that turn the page ask it, and so should any listener of yours for a key on the window.
* Whoever uses an Escape, to close a panel or stop something, calls `event.preventDefault ()`. A listener that would do something bigger with the key (focus mode leaves) listens on `window`, hears it last, and passes over one that's been used. One Escape, one thing.

### Prefs

Kept by the app in `prefs.json` in the data folder, `{prefs: {...}, sites: {origin: {...}}}`; not in localStorage. The values are in memory in the window, so reading is immediate.

* `bonbon.prefs.get (key, default)` -- when no default is given, the one the key was registered with in `addPreference`.
* `bonbon.prefs.set (key, value)` -- a promise, resolved when it's saved (at most a fifth of a second later: the changes a slider makes as it's dragged go to the file together). `undefined` removes it. Any JSON value. A key is a string that isn't empty and isn't `__proto__`, `constructor` or `prototype`; the promise is rejected for one that is, and the app refuses it too.
* `bonbon.prefs.getForSite (url, key, default)`, `bonbon.prefs.setForSite (url, key, value)` -- kept per site, by the address's origin.
* `bonbon.prefs.onChange (function (key, value, site) {...})` -- every change, from anywhere; `site` is the origin for a per-site pref, otherwise undefined. Apply your prefs here, so the Preferences panel works live.

### The Preferences panel

	bonbon.addPreference ({section, key, label, description, type, options, min, max, step, default});

Preferences... (the app's menu, CmdOrCtrl+comma, and the three-dots menu) shows every registered preference, grouped by `section` (General is the app's, first; the sections of the features that come with the app are in the order `prefsSectionOrder` in `featureApi.js` gives, a section it doesn't name after them), and writes through `bonbon.prefs.set` as the reader changes it; there's no Save. `type` is `"checkbox"` (boolean, the default type), `"select"` (`options`: strings or `{value, label}`; the value keeps its type), `"range"` (`min`, `max`, `step`; a number) or `"text"`. In the panel a row is `.divPref[data-key]` and its control `.inputPref[data-key]`. `bonbon.showPreferences ()` and `bonbon.hidePreferences ()` open and close it.

### Your own main.js

`bonbon.invoke ("myslug.name", ...args)` -- a promise for what the handler your main.js registered with `context.handle ("name", fn)` answers. The channel must start with a feature's slug and a dot; nothing else in the app can be reached this way. Arguments and answers must be things that can be copied (JSON, plus Buffers and dates).

## context, in main.js

* `context.slug`, `context.app` (Electron's), `context.config` (config.json, live), `context.getMainWindow ()` (undefined until it exists).
* `context.onWindowCreated (function (theWindow) {...})` -- called when the window is made, for `webContents` things.
* `context.handle (name, function (...args) {...})` -- answers `bonbon.invoke ("myslug." + name, ...)`; may return a promise.
* `context.send (name, data)` -- fires `"myslug." + name` in the shell.
* `context.readJson (fname, default)`, `context.writeJson (fname, jstruct)` -- a file in `<data folder>/features/<slug>/` (`context.dataFolder`), synchronous; `fname` is a file name, not a path. `context.folder` is the feature's folder in the app. `writeJson` writes all of the file or none of it (a temporary file beside it, then a rename), and `readJson` renames a file that's there and isn't JSON (`log.json.corrupt-2026-12-05T10-11-12`) before it answers the default, so your next `writeJson` doesn't replace what's left of it.
* `context.writeFileAtomic (path, data)` -- the same way of writing, for a file of yours that isn't JSON, anywhere: `data` is a string or a Buffer, and it throws as `fs.writeFileSync` does. Write everything you keep with one or the other. `context.setFileAside (path)` -- the renaming, for such a file when you can't read it; it answers the new path.
* `context.getPref (key, default)`, `context.setPref (key, value)` -- the same prefs; the shell's `onChange` hears a set. `setPref` answers false for a key a pref can't have.
* `context.onPageFetched (function (url, theResult, {flAsItCame}) {...})` -- called with every page the shell asks for, when the answer is in and before the shell has it: `url` is the address asked for, `theResult` what `pageRequests.getPage` gives (below), `flAsItCame` true for View Source. Return nothing to leave the answer alone. Return a result, or a promise for one (an object with `flOk`), to put it in place of the answer: a page kept for reading offline, when `theResult.flOk` is false, is `{flOk: true, url, frontMatter, html, source}`. Features are asked in order, each given the answer so far; one that throws is reported and passed over.
* `context.pageRequests` -- the app's own fetching, with its Accept header, redirects and caches: `getPage (url, function (theResult) {...})` (`{flOk, url, frontMatter, html, source}` for a page, `{flOk, kind, ...}` otherwise, `{flOk: false, status, message}` when it didn't come), `getToc (url, function (opmltext) {...})`, `httpGet (url, 0, function (err, theResponse) {...}, acceptHeader)` (`theResponse.status`, `.body`, a Buffer), `isMarkdownUrl`, `getUrlStatus`, `getFavicon`. Fetch from here, not from the window.

A main.js that throws at startup is reported in the console and the app runs without it.

## The window stays put

The main window holds the shell and nothing else, and only the shell can ask the app for anything. The app sees to both, in `main.js`:

* A navigation of the window is stopped, whatever started it: a link nobody wired, a script setting `location`, an address dropped on the chrome. When it's an http, https or file address it's handed to the shell and opens as a clicked link does. `window.open` and `target="_blank"` never make a window; the address opens in a tab behind. A frame in the shell can only be the PDF viewer's.
* Every `mdBrowser` channel, `bonbon.invoke` included, is answered only when the call comes from the shell's own page in the top frame of the main window.

So a feature can't open a page of its own in the window or in a frame, and shouldn't try: draw in the shell, and fetch through `context.pageRequests`.

## A worked example

`code/features/readingtime/renderer.js`: how long the page takes to read, in a panel of the sidebar, with a pref, a command and a button.

	/*  readingtime -- 12/5/26 by CC -- how long the page takes to read  */

	function readingtimeGetMinutes (theInfo) {
		if ((theInfo.kind !== "markdown") || (theInfo.element === undefined)) { //no element: the page isn't the one in the window
			return (undefined);
			}
		const ctWords = theInfo.element.innerText.split (/\s+/).length;
		return (Math.max (1, Math.round (ctWords / bonbon.prefs.get ("readingtime.wordsPerMinute"))));
		}

	bonbon.addPreference ({section: "Reading time", key: "readingtime.flOn", label: "Show the reading time", type: "checkbox", default: true});
	bonbon.addPreference ({section: "Reading time", key: "readingtime.wordsPerMinute", label: "Words a minute", type: "range", min: 100, max: 500, step: 10, default: 230});

	bonbon.addSidebarPanel ({
		name: "readingtime",
		title: "Reading time",
		icon: "fas fa-clock",
		isAvailable: function (theTab) {
			return (bonbon.prefs.get ("readingtime.flOn"));
			},
		render: function (theContainer, theTab) {
			const ctMinutes = readingtimeGetMinutes (bonbon.getPageInfo (theTab));
			if (ctMinutes === undefined) {
				return (false);
				}
			const divReadingTime = document.createElement ("div");
			divReadingTime.className = "divReadingTime";
			divReadingTime.textContent = ctMinutes + ((ctMinutes === 1) ? " minute" : " minutes");
			theContainer.appendChild (divReadingTime);
			}
		});

	function readingtimeToggle () {
		bonbon.prefs.set ("readingtime.flOn", !bonbon.prefs.get ("readingtime.flOn"));
		}
	const readingtimeButton = bonbon.addToolbarButton ({name: "readingtime", icon: "fas fa-clock", title: "Reading time", onClick: readingtimeToggle});
	bonbon.addCommand ({name: "readingtime.toggle", label: "Reading Time", accelerator: "CmdOrCtrl+Shift+M", menu: "View", flMoreMenu: true, type: "checkbox", checked: bonbon.prefs.get ("readingtime.flOn"), fn: readingtimeToggle});

	function readingtimeApply () {
		const flOn = bonbon.prefs.get ("readingtime.flOn");
		readingtimeButton.classList.toggle ("current", flOn);
		bonbon.setCommandState ("readingtime.toggle", {checked: flOn});
		bonbon.refreshSidebar ();
		}
	bonbon.prefs.onChange (function (theKey) {
		if (theKey.indexOf ("readingtime.") === 0) {
			readingtimeApply ();
			}
		});
	bonbon.on ("startup", readingtimeApply);

`style.css` would have `.divReadingTime {font-size: 12px; color: #666;}`. If it kept a log of what was read, `main.js` would be:

	module.exports = function (context) {
		context.handle ("noteRead", function (theUrl) {
			const theLog = context.readJson ("log.json", []);
			theLog.unshift ({url: theUrl, when: new Date ().toISOString ()});
			context.writeJson ("log.json", theLog.slice (0, 1000));
			return (theLog.length);
			});
		};

and the renderer would call `bonbon.invoke ("readingtime.noteRead", theInfo.url)` in a `pageLoaded` listener. A renderer.js's top-level functions and variables are globals in the window, shared with index.js and every other feature, which is why they all start with the slug.

## Style, and testing

Match the code around you: tabs, a space before call parentheses, the closing brace indented with the body, camelCase with `fl`, `ct`, `ix`, `url` prefixes, and a dated comment on new code, `//12/5/26 by CC -- why`. The charter (docs/charter.md) decides what a feature may do: a page never gets to run script or style itself.

A feature's test is one new file, `code/test/<slug>.js`, built on `test/harness.js` (see `test/README.md`); `npm test` runs every `.js` file in that folder, so nothing else needs editing. Your feature is loaded from `code/features` like any other, so `harness.launchApp ()` has it. The harness has, for features: `evaluate (theApp, fn, param)` (in the shell, where `bonbon` is), `getPrefs`, `setPref`, `runCommand`, `getMenuItems (theApp, "View")`, `clickMenuItem`, `pressAccelerator (theApp, "CmdOrCtrl+Shift+M")` (finds the menu item with that key and chooses it), `pressKey` (a key typed in the window), `scrollPage (theApp, y)` and `pinch (theApp, deltaY, {x, y})` (a wheel event with ctrlKey, what a trackpad pinch is). To keep merges clean, don't edit `test/README.md`, `package.json` or this file; describe your feature in `code/features/<slug>/readme.md`.
