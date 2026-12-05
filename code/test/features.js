/*  features.js -- 12/5/26 by CC

	The things the app does that lean hardest on the engine under it,
	Electron: tabs, the View Source window, the page handlers and the
	hidden window they run in, a picture as a page, a PDF in a tab, Open
	local file, the bookmarks dialog, find in page, and how each window
	is locked down. Written the day the engine was moved from Electron
	22 to a current one, to say what worked before and still does. Run
	it from the code folder:

		xvfb-run -a node test/features.js

	The pictures go in test/output, or where BONBON_TEST_SHOTS says.  */

const fs = require ("fs");
const pathTool = require ("path");
const urlTool = require ("url");
const harness = require ("./harness.js");

const folderShots = (process.env.BONBON_TEST_SHOTS === undefined) ? pathTool.join (__dirname, "output") : process.env.BONBON_TEST_SHOTS;
const idPdfViewer = "mhjfbmdgcfjbbpaeojofohoefgiehjai"; //Chromium's own PDF viewer; it's an extension built into the engine, and this is its name
const rgbPdfBlock = [204, 51, 153]; //the color of the block in files/tiny.pdf, 0.8 0.2 0.6

function getWindows (theApp) { //what the main process knows about each window: [{url, title, flVisible, prefs}]
	return (theApp.electronApp.evaluate (function (electron) {
		return (electron.BrowserWindow.getAllWindows ().map (function (theWindow) {
			const prefs = theWindow.webContents.getLastWebPreferences ();
			return ({
				url: theWindow.webContents.getURL (),
				title: theWindow.getTitle (),
				flVisible: theWindow.isVisible (),
				prefs: {sandbox: prefs.sandbox, contextIsolation: prefs.contextIsolation, nodeIntegration: prefs.nodeIntegration, nodeIntegrationInWorker: prefs.nodeIntegrationInWorker, nodeIntegrationInSubFrames: prefs.nodeIntegrationInSubFrames, webSecurity: prefs.webSecurity, webviewTag: prefs.webviewTag}
				});
			}));
		}));
	}
function isLockedDown (prefs) { //the page in the window has no Node, and is in Chromium's sandbox, in a world apart from the preload script's. Electron doesn't report nodeIntegrationInWorker, so all that can be asked is that it isn't on; the handler that looks for Node, below, is the real test of it
	return ((prefs.sandbox === true) && (prefs.contextIsolation === true) && (prefs.nodeIntegration === false) && (prefs.nodeIntegrationInWorker !== true) && (prefs.nodeIntegrationInSubFrames === false) && (prefs.webSecurity === true) && (prefs.webviewTag === false));
	}
function clickAppMenuItem (theApp, labelMenu, labelItem) { //a command in the menu bar, chosen the way a click on it would be
	return (theApp.electronApp.evaluate (function (electron, theParams) {
		const theMenu = electron.Menu.getApplicationMenu ().items.find (function (theItem) {
			return (theItem.label === theParams.labelMenu);
			});
		const theItem = theMenu.submenu.items.find (function (theItem) {
			return (theItem.label === theParams.labelItem);
			});
		theItem.click (undefined, electron.BrowserWindow.getAllWindows () [0], undefined);
		}, {labelMenu, labelItem}));
	}
function countPixels (theApp, theRgb) { //how many pixels of the window, as it's drawn on the screen, are close to the color; what's in a frame is counted too
	return (theApp.electronApp.evaluate (async function (electron, theRgb) {
		const theWindow = electron.BrowserWindow.getAllWindows ().find (function (theWindow) {
			return (theWindow.webContents.getURL ().endsWith ("/index.html"));
			});
		const theBitmap = (await theWindow.webContents.capturePage ()).toBitmap (); //four bytes a pixel, blue first
		var ct = 0;
		for (var i = 0; i < theBitmap.length; i += 4) {
			if ((Math.abs (theBitmap [i + 2] - theRgb [0]) < 12) && (Math.abs (theBitmap [i + 1] - theRgb [1]) < 12) && (Math.abs (theBitmap [i] - theRgb [2]) < 12)) {
				ct++;
				}
			}
		return (ct);
		}, theRgb));
	}

harness.runTest ("features", async function () {
	const theApp = await harness.launchApp ();
	const thePage = theApp.page, theOrigin = theApp.server.origin;
	const theMainErrors = []; //what the main process says on stderr about our code: an error in a handler, something deprecated, a promise nobody caught
	theApp.electronApp.process ().stderr.on ("data", function (theData) {
		theData.toString ().split ("\n").forEach (function (theLine) {
			if (/error occurred in handler|deprecat|unhandled|uncaught|typeerror|referenceerror/i.test (theLine)) {
				theMainErrors.push (theLine.trim ());
				}
			});
		});
	try {
		await harness.waitForPage (theApp, {url: theApp.server.urlHome, text: "Welcome to the BonBon test site"});

		//the engine, and how the shell's window is locked down
		const theVersions = await theApp.electronApp.evaluate (function () {
			return ({electron: process.versions.electron, chrome: process.versions.chrome});
			});
		console.log ("features: Electron " + theVersions.electron + ", Chromium " + theVersions.chrome + ".");
		const versionPinned = JSON.parse (fs.readFileSync (pathTool.join (__dirname, "..", "package.json")).toString ()).devDependencies.electron;
		harness.assert (theVersions.electron === versionPinned, "the app should be running on the Electron package.json pins, " + versionPinned + ", not " + theVersions.electron + ".");
		var theWindows = await getWindows (theApp);
		harness.assert ((theWindows.length === 1) && theWindows [0].url.endsWith ("/index.html"), "the app should start with one window, the shell: " + JSON.stringify (theWindows));
		harness.assert (isLockedDown (theWindows [0].prefs), "the shell's window should be sandboxed, isolated and without Node: " + JSON.stringify (theWindows [0].prefs));
		const theShell = await thePage.evaluate (function () {
			return ({
				flNode: (typeof require !== "undefined") || (typeof process !== "undefined") || (typeof module !== "undefined") || (typeof Buffer !== "undefined"),
				flBridge: (typeof window.mdBrowser === "object") && (typeof window.mdBrowser.getPage === "function"),
				flElectron: (typeof window.ipcRenderer !== "undefined") || (typeof window.electron !== "undefined")
				});
			});
		harness.assert (!theShell.flNode && !theShell.flElectron, "the shell's page shouldn't have Node or Electron in it: " + JSON.stringify (theShell));
		harness.assert (theShell.flBridge, "the shell's page should have window.mdBrowser, from preload.js.");
		const theSupport = await thePage.evaluate (function () {
			return ([jQuery.support.submitBubbles, jQuery.support.changeBubbles, jQuery.support.focusinBubbles]);
			});
		harness.assert (JSON.stringify (theSupport) === "[true,true,false]", "jQuery's three answers about bubbling should be what they were before its test was changed, see vendor/README.md: " + JSON.stringify (theSupport));
		harness.assert ((await thePage.textContent (".spanVersion")).trim ().length > 0, "the app's version should be in the corner of the window.");

		//TABS: a new one, a page in it, back to the first, a link opened behind, and closing
		await thePage.click (".buttonNewTab");
		harness.assert ((await harness.getState (theApp)).ctTabs === 2, "the + should make a second tab.");
		await harness.openUrl (theApp, "/about.md", {text: "Colophon"});
		harness.assert ((await harness.getState (theApp)).ixCurrentTab === 1, "the new tab should be in front.");
		await thePage.click (".divTabs .divTab >> nth=0");
		await harness.waitForPage (theApp, {url: theApp.server.urlHome, text: "Welcome to the BonBon test site"});
		harness.assert ((await thePage.inputValue (".inputAddress")) === theApp.server.urlHome, "the address bar should follow the tab in front.");
		await theApp.electronApp.evaluate (function (electron, theUrl) { //what Open Link in New Tab in the right-click menu sends
			electron.BrowserWindow.getAllWindows () [0].webContents.send ("mdBrowser.command", "openUrlInNewTab", theUrl);
			}, theOrigin + "/2026/11/02/welcome.md");
		await thePage.waitForFunction (function () {
			return ((tabs.length === 3) && tabs.some (function (theTab) {
				return ((theTab.url !== undefined) && theTab.url.endsWith ("/welcome.md") && (theTab.title === "Welcome aboard"));
				}));
			});
		const ixWelcome = await thePage.evaluate (function () {
			return (tabs.findIndex (function (theTab) {
				return ((theTab.url !== undefined) && theTab.url.endsWith ("/welcome.md"));
				}));
			});
		await thePage.click (".divTabs .divTab >> nth=" + ixWelcome);
		await harness.waitForPage (theApp, {url: "/2026/11/02/welcome.md", text: "welcome-aboard-marker"});
		await thePage.click (".divTabs .divTab.current .spanTabClose");
		await clickAppMenuItem (theApp, "File", "Close Tab"); //and one closed from the menu bar
		await thePage.waitForFunction (function () {
			return (tabs.length === 1);
			});
		await clickAppMenuItem (theApp, "File", "New Tab");
		await thePage.waitForFunction (function () {
			return (tabs.length === 2);
			});
		await thePage.click (".divTabs .divTab.current .spanTabClose");
		await harness.waitForPage (theApp, {url: /^http:\/\/localhost/});
		harness.assert ((await harness.getState (theApp)).ctTabs === 1, "closing the tabs should leave one.");
		var savedTabs;
		for (var ctTries = 0; (ctTries < 20) && ((savedTabs === undefined) || (savedTabs.tabs.length !== 1)); ctTries++) { //the shell saves the tabs a second after the last change
			await thePage.waitForTimeout (250);
			try {
				savedTabs = JSON.parse (fs.readFileSync (pathTool.join (theApp.dataFolder, "tabs.json")).toString ());
				}
			catch (err) {
				}
			}
		harness.assert ((savedTabs !== undefined) && (savedTabs.tabs.length === 1), "tabs.json in the data folder should have the one tab that's left: " + JSON.stringify (savedTabs));

		//following links, back and forward
		await harness.openUrl (theApp, "/", {text: "Welcome to the BonBon test site"});
		await thePage.click (".divPage a[href$='about.md']");
		await harness.waitForPage (theApp, {url: "/about.md", text: "Colophon"});
		await thePage.click (".buttonBack");
		await harness.waitForPage (theApp, {url: theApp.server.urlHome, text: "Welcome to the BonBon test site"});
		await thePage.click (".buttonForward");
		await harness.waitForPage (theApp, {url: "/about.md", text: "Colophon"});

		//PAGE HANDLERS: a .json page and a .js page, each drawn by its handler, in the hidden window
		await harness.openUrl (theApp, "/files/data.json", {text: "json-fixture-marker"});
		var theTab = await thePage.evaluate (function () {
			return ({kind: currentTab ().kind, flListing: currentTab ().flListing, html: currentTab ().html});
			});
		harness.assert (theTab.kind === "handler", "a .json page should be drawn by its handler; its kind is " + theTab.kind + ".");
		harness.assert ((await harness.getPageText (theApp)).indexOf ("    \"name\": \"json-fixture-marker\"") !== -1, "the json handler should indent the JSON by four spaces, its config.json's ctSpaces.");
		harness.assert ((await thePage.locator (".divAlertDialog:visible").count ()) === 0, "the json handler shouldn't have failed.");
		await harness.openUrl (theApp, "/files/script.js", {text: "jsFixtureMarker"});
		theTab = await thePage.evaluate (function () {
			return ({kind: currentTab ().kind, flRan: typeof jsFixtureMarker !== "undefined"});
			});
		harness.assert (theTab.kind === "handler", "a .js page should be drawn by its handler; its kind is " + theTab.kind + ".");
		harness.assert (!theTab.flRan, "a .js page is a listing, its code must not run in the shell.");
		harness.assert ((await thePage.locator (".divPage .hljs-keyword").count ()) > 0, "the .js listing should be colored.");
		theWindows = await getWindows (theApp);
		const theHandlerWindow = theWindows.find (function (theWindow) {
			return (theWindow.url.indexOf ("data:text/html") === 0);
			});
		harness.assert (theHandlerWindow !== undefined, "the handlers should have a window of their own: " + JSON.stringify (theWindows));
		harness.assert (!theHandlerWindow.flVisible, "the handlers' window should be hidden.");
		harness.assert (isLockedDown (theHandlerWindow.prefs), "the handlers' window should be sandboxed, isolated and without Node: " + JSON.stringify (theHandlerWindow.prefs));

		//a handler that tries to get out: no Node, no network; the page still shows, as a listing, and a dialog says why
		const folderUserHandler = pathTool.join (theApp.dataFolder, "handlers", "user", "json");
		fs.mkdirSync (folderUserHandler, {recursive: true});
		fs.writeFileSync (pathTool.join (folderUserHandler, "handler.js"), "function handler (options, callback) {\n\tconst flNode = (typeof require !== \"undefined\") || (typeof process !== \"undefined\");\n\tfetch (options.config.urlOutside).then (function () {\n\t\tcallback (undefined, {htmltext: \"<p>escaped-marker</p>\"});\n\t\t}, function (err) {\n\t\tcallback (undefined, {htmltext: \"<p>closed-box-marker node=\" + flNode + \"</p>\"});\n\t\t});\n\t}\n");
		fs.writeFileSync (pathTool.join (folderUserHandler, "config.json"), JSON.stringify ({urlOutside: theOrigin + "/hello"}));
		const ctHellosBefore = theApp.server.requests.filter (function (theRequest) {
			return (theRequest.path.indexOf ("/hello") === 0);
			}).length;
		await harness.openUrl (theApp, "/files/data.json?closed", {text: "closed-box-marker"});
		harness.assert ((await harness.getPageText (theApp)).indexOf ("closed-box-marker node=false") !== -1, "a handler shouldn't have Node: " + (await harness.getPageText (theApp)));
		harness.assert (theApp.server.requests.filter (function (theRequest) {
			return (theRequest.path.indexOf ("/hello") === 0);
			}).length === ctHellosBefore, "a handler's request shouldn't reach a server.");
		fs.rmSync (folderUserHandler, {recursive: true, force: true});

		//a picture as a page
		await harness.openUrl (theApp, "/images/harbor.png");
		const theImage = await thePage.evaluate (function () {
			const imgView = document.querySelector (".divPage .imgView");
			return ((imgView === null) ? undefined : {width: imgView.naturalWidth, flData: imgView.src.indexOf ("data:image/png") === 0, kind: currentTab ().kind});
			});
		harness.assert ((theImage !== undefined) && (theImage.width > 0) && theImage.flData && (theImage.kind === "image"), "a picture's address should show the picture: " + JSON.stringify (theImage));

		//A PDF IN THE TAB, drawn by Chromium's PDF viewer in a frame
		await harness.openUrl (theApp, "/files/tiny.pdf");
		harness.assert ((await thePage.evaluate (function () {
			return (currentTab ().kind);
			})) === "pdf", "a PDF's address should be a PDF page.");
		harness.assert ((await thePage.getAttribute (".divPage .iframePdf", "src")).indexOf ("blob:") === 0, "the PDF should be in a frame, from a blob.");
		var ctPdfPixels = 0, flPdfViewer = false;
		for (ctTries = 0; (ctTries < 40) && (ctPdfPixels < 5000); ctTries++) { //the viewer takes a moment to start and draw
			await thePage.waitForTimeout (250);
			ctPdfPixels = await countPixels (theApp, rgbPdfBlock);
			}
		flPdfViewer = await theApp.electronApp.evaluate (function (electron, idPdfViewer) {
			return (electron.webContents.getAllWebContents ().some (function (theContents) {
				return (theContents.getURL ().indexOf ("chrome-extension://" + idPdfViewer) === 0);
				}) || electron.BrowserWindow.getAllWindows ().some (function (theWindow) {
					return ((theWindow.webContents.mainFrame !== undefined) && theWindow.webContents.mainFrame.framesInSubtree.some (function (theFrame) {
						return (theFrame.url.indexOf ("chrome-extension://" + idPdfViewer) === 0);
						}));
					}));
			}, idPdfViewer);
		harness.assert (ctPdfPixels >= 5000, "the PDF's colored block should be drawn in the window; " + ctPdfPixels + " pixels of its color were.");
		harness.assert (flPdfViewer, "Chromium's PDF viewer should be what's drawing the PDF.");
		await harness.screenshot (theApp, pathTool.join (folderShots, "19-pdf.png"));
		await thePage.click (".buttonBack"); //and the tab moves on from a PDF as it does from any page
		await harness.waitForPage (theApp, {url: "/images/harbor.png"});
		harness.assert ((await thePage.locator (".divPage .iframePdf").count ()) === 0, "the PDF's frame should be gone when the tab moves on.");

		//VIEW SOURCE, in a window of its own
		await harness.openUrl (theApp, "/about.md", {text: "Colophon"});
		const whenSourceWindow = theApp.electronApp.waitForEvent ("window");
		await thePage.click (".buttonMore");
		await thePage.click (".divMoreMenuItem[data-command='viewSource']");
		const sourcePage = await whenSourceWindow;
		await sourcePage.waitForLoadState ("domcontentloaded");
		const theSource = await sourcePage.evaluate (function () {
			return ({title: document.title, text: document.querySelector ("pre").textContent, flNode: (typeof require !== "undefined") || (typeof process !== "undefined"), flBridge: typeof window.mdBrowser !== "undefined"});
			});
		harness.assert (theSource.title === "view-source:" + theOrigin + "/about.md", "the source window's title should be the page's address: " + theSource.title);
		harness.assert (theSource.text === fs.readFileSync (pathTool.join (harness.folderFixtures, "about.md")).toString (), "the source window should have the page's text as it came, front matter and all.");
		harness.assert (!theSource.flNode && !theSource.flBridge, "the source window shouldn't have Node or the app's bridge in it.");
		theWindows = await getWindows (theApp);
		const theSourceWindow = theWindows.find (function (theWindow) {
			return (theWindow.title.indexOf ("view-source:") === 0);
			});
		harness.assert ((theSourceWindow !== undefined) && isLockedDown (theSourceWindow.prefs), "the source window should be sandboxed, isolated and without Node: " + JSON.stringify (theSourceWindow));
		await sourcePage.close ();

		//OPEN LOCAL FILE: the File menu's command, with the system's dialog answered for it; the file's name has a space and a # in it
		const pathLocal = pathTool.join (theApp.dataFolder, "local page #1.md");
		fs.writeFileSync (pathLocal, "---\ntitle: A local page\n---\n\n# {{page.title}}\n\nlocal-file-marker\n");
		await theApp.electronApp.evaluate (function (electron, pathLocal) {
			electron.dialog.showOpenDialog = function () {
				return (Promise.resolve ({canceled: false, filePaths: [pathLocal]}));
				};
			}, pathLocal);
		await clickAppMenuItem (theApp, "File", "Open local file...");
		const urlLocal = await harness.waitForPage (theApp, {url: /^file:\/\//, text: "local-file-marker"});
		harness.assert (urlLocal === urlTool.pathToFileURL (pathLocal).href, "the local file's address should be " + urlTool.pathToFileURL (pathLocal).href + ", not " + urlLocal + ".");
		harness.assert ((await harness.getState (theApp)).ctTabs === 2, "a local file opens in a new tab when the tab in front has a page.");
		harness.assert ((await harness.getPageText (theApp)).indexOf ("A local page") !== -1, "the local page's title, from its front matter, should be in the page.");
		await thePage.click (".divTabs .divTab.current .spanTabClose");
		await thePage.waitForFunction (function () {
			return (tabs.length === 1);
			});

		//the bookmarks dialog, from the menu bar
		await clickAppMenuItem (theApp, "Bookmarks", "Edit Bookmarks...");
		await thePage.waitForSelector (".divOutlineDialog .concord-text", {state: "visible"});
		await thePage.waitForTimeout (600); //Bootstrap slides it in
		await thePage.click ("#idOutlineDialogCancelButton");
		await thePage.waitForSelector (".divOutlineDialog", {state: "detached"});

		//FIND IN PAGE, from the menu bar
		await harness.openUrl (theApp, "/2026/11/09/longread.md", {text: "longread-top-marker"});
		await clickAppMenuItem (theApp, "Edit", "Find...");
		await thePage.waitForSelector (".divFindBar.showing");
		await thePage.fill (".inputFind", "heading");
		await thePage.waitForFunction (function () {
			return (document.querySelectorAll (".divPage mark.markFind.current").length > 0);
			});
		const theFind = await thePage.evaluate (function () {
			return ({ct: findMatches.length, ix: ixFindMatch, count: document.querySelector (".spanFindCount").textContent});
			});
		harness.assert ((theFind.ct > 1) && (theFind.ix === 0) && (theFind.count.indexOf ("1") !== -1), "find should mark the matches and be on the first: " + JSON.stringify (theFind));
		await clickAppMenuItem (theApp, "Edit", "Find Next");
		harness.assert ((await thePage.evaluate (function () {
			return (ixFindMatch);
			})) === 1, "Find Next should move to the second match.");
		await clickAppMenuItem (theApp, "Edit", "Find Previous");
		harness.assert ((await thePage.evaluate (function () {
			return (ixFindMatch);
			})) === 0, "Find Previous should move back to the first.");
		await thePage.click (".buttonFindClose");

		//the right-click menus are built without an error; the system draws them, so they can't be looked at from here
		await harness.openUrl (theApp, "/", {text: "Welcome to the BonBon test site"});
		const theMenus = await theApp.electronApp.evaluate (function (electron) {
			const theLabels = [];
			const popupWas = electron.Menu.prototype.popup;
			electron.Menu.prototype.popup = function () { //note what would have popped up
				global.bonbonTestLastMenu = this;
				theLabels.push (this.items.map (function (theItem) {
					return ((theItem.type === "separator") ? "-" : ((theItem.label.length > 0) ? theItem.label : theItem.role));
					}));
				};
			global.bonbonTestMenus = theLabels;
			global.bonbonTestPopupWas = popupWas;
			});
		await thePage.click (".divPage a[href$='welcome.md']", {button: "right"});
		await thePage.waitForTimeout (300);
		const theClipboard = await theApp.electronApp.evaluate (async function (electron) { //Copy Link Address, chosen; then what the clipboard has, which the engine answers now or later depending on its version, see getClipboardText in main.js
			global.bonbonTestLastMenu.items.find (function (theItem) {
				return (theItem.label === "Copy Link Address");
				}).click ();
			await new Promise (function (resolve) {
				setTimeout (resolve, 300);
				});
			return (await electron.clipboard.readText ());
			});
		harness.assert (theClipboard === theOrigin + "/2026/11/02/welcome.md", "Copy Link Address should put the link's address on the clipboard, not " + JSON.stringify (theClipboard) + ".");
		await thePage.click (".inputAddress", {button: "right"});
		await thePage.waitForTimeout (300);
		const flPasteAndGo = await theApp.electronApp.evaluate (function () {
			return (global.bonbonTestLastMenu.items.find (function (theItem) {
				return (theItem.label === "Paste and Go");
				}).enabled);
			});
		const theLabels = await theApp.electronApp.evaluate (function (electron) {
			electron.Menu.prototype.popup = global.bonbonTestPopupWas;
			return (global.bonbonTestMenus);
			});
		harness.assert ((theLabels.length === 2) && (theLabels [0].indexOf ("Open Link in New Tab") !== -1) && (theLabels [0].indexOf ("Inspect") !== -1), "a right-click on a link should get the link's menu: " + JSON.stringify (theLabels));
		harness.assert (theLabels [1].indexOf ("Paste and Go") !== -1, "a right-click in the address bar should get its menu: " + JSON.stringify (theLabels));
		harness.assert (flPasteAndGo === true, "Paste and Go should be enabled when there's text on the clipboard.");
		harness.assert (theMainErrors.length === 0, "the app's main process shouldn't have complained: " + theMainErrors.join ("; "));

		await harness.screenshot (theApp, pathTool.join (folderShots, "19-electron.png"));
		const theComplaints = theApp.consoleMessages.filter (function (theMessage) {
			return ((theMessage.indexOf ("Content Security Policy") !== -1) || (theMessage.indexOf ("Refused to") !== -1) || (theMessage.toLowerCase ().indexOf ("deprecat") !== -1));
			});
		harness.assert (theComplaints.length === 0, "the console shouldn't have anything refused or deprecated: " + theComplaints.join ("; "));
		harness.assert (theApp.pageErrors.length === 0, "the shell shouldn't have thrown: " + theApp.pageErrors.join ("; "));
		}
	finally {
		await harness.close (theApp);
		}
	});
