/*  harness.js -- 12/5/26 by CC

	What a test of BonBon needs: a local web site to read, and the app
	running against it with a data folder of its own. Nothing here goes
	to the network, and nothing touches the data folder of the person
	running the tests. How to write a test with it is in README.md.

	The site is the fixtures folder, served by a small HTTP server on a
	port the system picks. The app is the real one, started by
	Playwright's Electron driver, told where its data folder and home
	page are through BONBON_DATA_FOLDER and BONBON_HOME_URL, see FOR
	TESTING in main.js.  */

const fs = require ("fs");
const http = require ("http");
const os = require ("os");
const pathTool = require ("path");

const folderCode = pathTool.join (__dirname, "..");
const folderFixtures = pathTool.join (__dirname, "fixtures");
const originMacro = "[%origin%]"; //in an .opml, .json or .xml fixture, replaced with the server's address, http://localhost:port, so the table of contents and the feed can have full addresses

const contentTypes = {
	".md": "text/markdown; charset=utf-8",
	".markdown": "text/markdown; charset=utf-8",
	".opml": "text/x-opml; charset=utf-8",
	".json": "application/json; charset=utf-8",
	".xml": "application/rss+xml; charset=utf-8",
	".rss": "application/rss+xml; charset=utf-8",
	".html": "text/html; charset=utf-8",
	".txt": "text/plain; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".js": "application/javascript; charset=utf-8",
	".png": "image/png",
	".gif": "image/gif",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".webp": "image/webp",
	".ico": "image/x-icon",
	".pdf": "application/pdf",
	".zip": "application/zip"
	};
const extensionsWithOrigin = [".opml", ".json", ".xml", ".rss"];

function getSearchResults (theFolder, theQuery) { //the Markdown of a results page: every .md file under the folder with the word in it, the shape of page BonBon's search expects, a title and the count of hits as the description
	const theHits = [];
	function visit (theSubfolder) {
		fs.readdirSync (pathTool.join (theFolder, theSubfolder), {withFileTypes: true}).forEach (function (theEntry) {
			const relpath = (theSubfolder.length === 0) ? theEntry.name : theSubfolder + "/" + theEntry.name;
			if (theEntry.isDirectory ()) {
				visit (relpath);
				}
			else if (theEntry.name.endsWith (".md")) {
				const theText = fs.readFileSync (pathTool.join (theFolder, relpath)).toString ();
				if (theText.toLowerCase ().indexOf (theQuery.toLowerCase ()) !== -1) {
					const theMatch = /^title:\s*(.*)$/m.exec (theText);
					theHits.push ({relpath, title: (theMatch === null) ? relpath : theMatch [1].trim ()});
					}
				}
			});
		}
	if (theQuery.length > 0) {
		visit ("");
		}
	theHits.sort (function (a, b) {
		return (a.relpath.localeCompare (b.relpath));
		});
	var mdtext = "---\ntitle: Search for " + JSON.stringify (theQuery) + "\ndescription: " + theHits.length + ((theHits.length === 1) ? " hit" : " hits") + "\n---\n\n";
	theHits.forEach (function (theHit) {
		mdtext += "* [" + theHit.title + "](/" + theHit.relpath + ")\n";
		});
	return (mdtext);
	}

function startServer (options) { //a promise for {origin, urlHome, port, requests, close}; options.folder: the folder to serve, the fixtures when it isn't given

	/*  A file is served by its path, with the type its extension says.
		The root is index.md, and the answer says so in Content-Location,
		the way a folder's address is answered by a real server. /search
		is the site's search program and /hello its hit counter, so
		neither of those goes out to the network either. Every request
		is noted in requests, {method, path, accept}, so a test can see
		what the app asked for. Anything else is a 404, in the server's
		own words.  */

	const theFolder = ((options !== undefined) && (options.folder !== undefined)) ? options.folder : folderFixtures;
	const theRequests = [];
	var theOrigin;
	const theServer = http.createServer (function (req, res) {
		const theUrl = new URL (req.url, theOrigin);
		var thePath;
		try {
			thePath = decodeURIComponent (theUrl.pathname);
			}
		catch (err) {
			thePath = theUrl.pathname;
			}
		theRequests.push ({method: req.method, path: thePath + theUrl.search, accept: req.headers.accept});
		function respond (theStatus, theType, theBody, theHeaders) {
			const allHeaders = {"Content-Type": theType, "Content-Length": Buffer.byteLength (theBody), "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store"};
			for (var x in theHeaders) {
				allHeaders [x] = theHeaders [x];
				}
			res.writeHead (theStatus, allHeaders);
			res.end ((req.method === "HEAD") ? undefined : theBody);
			}
		if (thePath === "/hello") {
			respond (200, "text/plain; charset=utf-8", "hello");
			return;
			}
		if (thePath === "/search") {
			const theQuery = theUrl.searchParams.get ("q");
			respond (200, contentTypes [".md"], getSearchResults (theFolder, (theQuery === null) ? "" : theQuery.trim ()));
			return;
			}
		const theHeaders = {};
		if (thePath.endsWith ("/")) {
			thePath += "index.md";
			theHeaders ["Content-Location"] = thePath;
			}
		const theFile = pathTool.join (theFolder, pathTool.normalize (thePath));
		if ((theFile.indexOf (theFolder + pathTool.sep) !== 0) || !fs.existsSync (theFile) || !fs.statSync (theFile).isFile ()) {
			respond (404, "text/plain; charset=utf-8", "The fixture server has no file at " + thePath + ".");
			return;
			}
		const theExtension = pathTool.extname (theFile).toLowerCase ();
		var theBody = fs.readFileSync (theFile);
		if (extensionsWithOrigin.indexOf (theExtension) !== -1) {
			theBody = Buffer.from (theBody.toString ().split (originMacro).join (theOrigin));
			}
		respond (200, (contentTypes [theExtension] === undefined) ? "application/octet-stream" : contentTypes [theExtension], theBody, theHeaders);
		});
	return (new Promise (function (resolve, reject) {
		theServer.on ("error", reject);
		theServer.listen (0, "127.0.0.1", function () {
			theOrigin = "http://localhost:" + theServer.address ().port;
			resolve ({
				origin: theOrigin,
				urlHome: theOrigin + "/",
				port: theServer.address ().port,
				requests: theRequests,
				close: function () {
					return (new Promise (function (resolveClose) {
						theServer.close (resolveClose);
						if (theServer.closeAllConnections !== undefined) {
							theServer.closeAllConnections ();
							}
						}));
					}
				});
			});
		}));
	}

function getPlaywright () { //Playwright is installed globally on the test machine, it isn't one of the app's packages
	try {
		return (require ("playwright"));
		}
	catch (err) {
		throw new Error ("Can't run the test because the playwright package isn't installed where node can find it (it's expected to be installed globally, see test/README.md).");
		}
	}

async function launchApp (options) { //a promise for theApp: {electronApp, page, server, dataFolder, consoleMessages, pageErrors}

	/*  options, all optional:
			server: one from startServer; when it isn't given one is
				started on the fixtures, and closed by close
			urlHome: the home page, the server's root when not given
			config: values for the data folder's config.json, over the
				ones the app ships with, flCalendar: true say
			dataFolder: a data folder to use, and keep, in place of a
				fresh temporary one; for a test of what's remembered
				from one run to the next
			env: more environment variables for the app
			args: more command line arguments for the app
			featuresFolder: 12/5/26 by CC -- a folder of features made
				for the test, loaded after the app's own (it goes to the
				app as BONBON_FEATURES_FOLDER, see featureLoader.js)
			beforeWindow: 12/5/26 by CC -- a function called with the
				Playwright ElectronApplication as soon as the app is
				running, before its window is waited for; for a test
				that has to be watching from the start, offline.js say

		The data folder starts with only a config.json, so the app comes
		up as it does for a new reader, one tab on the home page. The hit
		counter is pointed at the server's /hello, so starting the app
		doesn't count a hit on the real one.  */

	if (options === undefined) {
		options = {};
		}
	const theServer = (options.server === undefined) ? await startServer () : options.server;
	const dataFolder = (options.dataFolder === undefined) ? fs.mkdtempSync (pathTool.join (os.tmpdir (), "bonbon-test-")) : options.dataFolder;
	const urlHome = (options.urlHome === undefined) ? theServer.urlHome : options.urlHome;

	const pathConfig = pathTool.join (dataFolder, "config.json");
	var theConfig = JSON.parse (fs.readFileSync (pathTool.join (folderCode, "config.json")).toString ());
	if (fs.existsSync (pathConfig)) { //a data folder kept from an earlier run
		theConfig = JSON.parse (fs.readFileSync (pathConfig).toString ());
		}
	theConfig.urlHomePage = urlHome;
	theConfig.urlHitCounterServer = theServer.origin + "/hello";
	theConfig.nameDefaultStylesheet = "basic"; //12/6/26 by CC -- the tests read the page as Basic draws it; the app's own default is Arcade now, which sets headings in capitals. A test that wants another names it in options.config
	for (var x in options.config) {
		theConfig [x] = options.config [x];
		}
	fs.mkdirSync (dataFolder, {recursive: true});
	fs.writeFileSync (pathConfig, JSON.stringify (theConfig, undefined, "\t"));

	const theEnv = {};
	for (var x in process.env) {
		if (x !== "NODE_OPTIONS") { //Electron complains about options meant for node
			theEnv [x] = process.env [x];
			}
		}
	theEnv.BONBON_DATA_FOLDER = dataFolder;
	theEnv.BONBON_HOME_URL = urlHome;
	if (options.featuresFolder !== undefined) { //12/5/26 by CC
		theEnv.BONBON_FEATURES_FOLDER = options.featuresFolder;
		}
	for (var x in options.env) {
		theEnv [x] = options.env [x];
		}

	var theArgs = [folderCode];
	if (process.platform === "linux") { //Chromium's sandbox won't start as root, which is what a container runs as
		theArgs.push ("--no-sandbox");
		}
	if (options.args !== undefined) {
		theArgs = theArgs.concat (options.args);
		}
	const electronApp = await getPlaywright ()._electron.launch ({
		executablePath: require (pathTool.join (folderCode, "node_modules", "electron")), //the Electron the app is pinned to
		args: theArgs,
		cwd: folderCode,
		env: theEnv
		});
	if (options.beforeWindow !== undefined) { //12/5/26 by CC
		await options.beforeWindow (electronApp);
		}
	const thePage = await electronApp.firstWindow ();
	const theApp = {
		electronApp,
		page: thePage, //the shell, index.html; a Playwright Page
		server: theServer,
		flOwnServer: options.server === undefined,
		dataFolder,
		flOwnDataFolder: options.dataFolder === undefined,
		consoleMessages: [], //what the shell wrote to the console, as text
		pageErrors: [] //exceptions nobody caught in the shell
		};
	thePage.on ("console", function (theMessage) {
		theApp.consoleMessages.push (theMessage.type () + ": " + theMessage.text ());
		});
	thePage.on ("pageerror", function (err) {
		theApp.pageErrors.push (err.message);
		});
	await thePage.waitForLoadState ("domcontentloaded");
	return (theApp);
	}

async function waitForPage (theApp, options) { //wait until the tab in front has a page, the one asked for; answers the page's address

	/*  options, all optional:
			url: the address the tab must be on; a string, which the
				address must end with, or a regular expression
			text: words that must be in the page as it's drawn
			timeout: how long to wait, in milliseconds, 15000 if not given

		While a page is on its way the tab's html is empty, and the page
		before it stays in the window, so text is the surest thing to
		wait for when you know what the new page says.  */

	if (options === undefined) {
		options = {};
		}
	const theTimeout = (options.timeout === undefined) ? 15000 : options.timeout;
	const theParams = {
		url: (options.url instanceof RegExp) ? undefined : options.url,
		urlPattern: (options.url instanceof RegExp) ? options.url.source : undefined,
		urlFlags: (options.url instanceof RegExp) ? options.url.flags : undefined,
		text: options.text
		};
	try {
		await theApp.page.waitForFunction (function (theParams) {
			if ((typeof currentTab !== "function") || (typeof ixCurrentTab !== "number") || (ixCurrentTab < 0)) {
				return (false);
				}
			const theTab = currentTab ();
			if ((theTab === undefined) || (theTab.url === undefined) || (theTab.html === undefined) || (theTab.html.length === 0)) {
				return (false);
				}
			if ((theParams.url !== undefined) && !theTab.url.endsWith (theParams.url)) {
				return (false);
				}
			if ((theParams.urlPattern !== undefined) && !new RegExp (theParams.urlPattern, theParams.urlFlags).test (theTab.url)) {
				return (false);
				}
			if ((theParams.text !== undefined) && (document.querySelector (".divPage").innerText.indexOf (theParams.text) === -1)) {
				return (false);
				}
			return (true);
			}, theParams, {timeout: theTimeout});
		}
	catch (err) {
		const theState = await getState (theApp).catch (function () {
			return (undefined);
			});
		throw new Error ("waitForPage: the page didn't come in " + theTimeout + " ms. Waiting for " + JSON.stringify ({url: String (options.url), text: options.text}) + "; the app's state is " + JSON.stringify (theState) + ". " + err.message.split ("\n") [0]);
		}
	return (await theApp.page.evaluate (function () {
		return (currentTab ().url);
		}));
	}

async function openUrl (theApp, theUrl, options) { //type the address in the address bar and press Return, as a reader would, then wait for the page; options are waitForPage's. An address that starts with / is on the test's server
	if (theUrl.charAt (0) === "/") {
		theUrl = theApp.server.origin + theUrl;
		}
	const theOptions = {url: theUrl};
	for (var x in options) {
		theOptions [x] = options [x];
		}
	await theApp.page.fill (".inputAddress", theUrl);
	await theApp.page.press (".inputAddress", "Enter");
	return (await waitForPage (theApp, theOptions));
	}

function getState (theApp) { //a promise for what the shell is showing: {url, title, text, ctTabs, ixCurrentTab, scrollY}
	return (theApp.page.evaluate (function () {
		const theTab = ((typeof currentTab === "function") && (ixCurrentTab >= 0)) ? currentTab () : undefined;
		return ({
			url: (theTab === undefined) ? undefined : theTab.url,
			title: document.title,
			text: document.querySelector (".divPage").innerText.substr (0, 200),
			ctTabs: (typeof tabs === "undefined") ? 0 : tabs.length,
			ixCurrentTab: (typeof ixCurrentTab === "undefined") ? -1 : ixCurrentTab,
			scrollY: window.scrollY
			});
		}));
	}

function getPageText (theApp) { //a promise for the text of the page as it's drawn, without the chrome
	return (theApp.page.evaluate (function () {
		return (document.querySelector (".divPage").innerText);
		}));
	}

async function screenshot (theApp, thePath) { //the window, chrome and page, as a PNG at thePath; its folder is made if it isn't there
	fs.mkdirSync (pathTool.dirname (pathTool.resolve (thePath)), {recursive: true});
	await theApp.page.screenshot ({path: thePath});
	return (thePath);
	}

async function close (theApp) { //quit the app, close the server and delete the data folder, the ones launchApp made
	try {
		await theApp.electronApp.close ();
		}
	catch (err) {
		}
	if (theApp.flOwnServer) {
		await theApp.server.close ();
		}
	if (theApp.flOwnDataFolder) {
		try {
			fs.rmSync (theApp.dataFolder, {recursive: true, force: true});
			}
		catch (err) {
			}
		}
	}

function assert (flCondition, theMessage) { //a test's check: throws when it isn't so
	if (!flCondition) {
		throw new Error ("Assertion failed: " + theMessage);
		}
	}

function runTest (theName, theTest) { //run an async test (theApp is not made for it), report PASS or FAIL in the console, and set the process's exit code; a test that hangs is stopped after ten minutes
	const theTimer = setTimeout (function () {
		console.log ("FAIL " + theName + ": it didn't finish in ten minutes.");
		process.exit (1);
		}, 10 * 60 * 1000);
	return (theTest ().then (function () {
		clearTimeout (theTimer);
		console.log ("PASS " + theName);
		}, function (err) {
			clearTimeout (theTimer);
			console.log ("FAIL " + theName + ": " + err.message);
			process.exitCode = 1;
			}));
	}

/*  12/5/26 by CC -- FOR A FEATURE'S TEST. What the features lean on:
	the shell's window.bonbon (docs/features.md), prefs.json, the menu
	bar, the keyboard, scrolling and the trackpad.  */

function evaluate (theApp, theFunction, theParam) { //run a function in the shell, where bonbon, currentTab, tabs and config are; a promise for what it answers. theParam is its one parameter, anything JSON can carry
	return (theApp.page.evaluate (theFunction, theParam));
	}

function getPrefs (theApp) { //a promise for prefs.json as the app has it: {prefs, sites}
	return (theApp.page.evaluate (function () {
		return (window.mdBrowser.getPrefs ());
		}));
	}

function setPref (theApp, theKey, theValue) { //as a feature would, bonbon.prefs.set: the shell's listeners hear it, and it's in prefs.json when the promise resolves
	return (theApp.page.evaluate (function (theParams) {
		return (window.bonbon.prefs.set (theParams.key, theParams.value));
		}, {key: theKey, value: theValue}));
	}

function runCommand (theApp, theName, theParam) { //a command a feature registered with addCommand, by name; a promise for true, or false when there's no such command or it's disabled
	return (theApp.page.evaluate (function (theParams) {
		return (window.bonbon.runCommand (theParams.name, theParams.param));
		}, {name: theName, param: theParam}));
	}

function getMenuItems (theApp, labelMenu) { //a promise for what's in one menu of the menu bar, "View" say: [{label, accelerator, type, checked, enabled}], separators included; undefined when there's no such menu. The app's own menu is "BonBon"
	return (theApp.electronApp.evaluate (function (electron, labelMenu) {
		const theMenu = electron.Menu.getApplicationMenu ().items.find (function (theItem) {
			return (theItem.label === labelMenu);
			});
		if ((theMenu === undefined) || (theMenu.submenu === undefined) || (theMenu.submenu === null)) {
			return (undefined);
			}
		return (theMenu.submenu.items.map (function (theItem) {
			return ({label: theItem.label, accelerator: (theItem.accelerator === null) ? undefined : theItem.accelerator, type: theItem.type, checked: theItem.checked, enabled: theItem.enabled});
			}));
		}, labelMenu));
	}

async function clickMenuItem (theApp, labelMenu, labelItem) { //choose a command in the menu bar, the way a click on it would
	const flFound = await theApp.electronApp.evaluate (function (electron, theParams) {
		const theMenu = electron.Menu.getApplicationMenu ().items.find (function (theItem) {
			return (theItem.label === theParams.labelMenu);
			});
		const theItem = ((theMenu === undefined) || !theMenu.submenu) ? undefined : theMenu.submenu.items.find (function (theItem) {
			return (theItem.label === theParams.labelItem);
			});
		if ((theItem === undefined) || !theItem.enabled) {
			return (false);
			}
		theItem.click (undefined, electron.BrowserWindow.getAllWindows () [0], undefined);
		return (true);
		}, {labelMenu, labelItem});
	if (!flFound) {
		throw new Error ("clickMenuItem: there's no " + labelItem + " in the " + labelMenu + " menu, or it's disabled.");
		}
	}

async function pressAccelerator (theApp, theAccelerator) { //a key that belongs to the menu bar, "CmdOrCtrl+Shift+L" say

	/*  A key typed through Playwright goes to the page, not to the
		system, so it never reaches the menu bar. This finds the menu
		item that has the accelerator and chooses it, which is what the
		key does; it throws when no item has it, so a feature's test
		still proves its key is in the menu. Written as the feature
		wrote it: CmdOrCtrl and CommandOrControl are the same, case
		doesn't matter. For a key the page itself listens for, use
		pressKey.  */

	const theLabel = await theApp.electronApp.evaluate (function (electron, theAccelerator) {
		function normalize (theText) {
			return (theText.toLowerCase ().replace (/\s/g, "").replace ("commandorcontrol", "cmdorctrl"));
			}
		function findIn (theMenu) {
			for (var i = 0; i < theMenu.items.length; i++) {
				const theItem = theMenu.items [i];
				if ((typeof theItem.accelerator === "string") && (normalize (theItem.accelerator) === normalize (theAccelerator))) {
					return (theItem);
					}
				if (theItem.submenu) {
					const theFound = findIn (theItem.submenu);
					if (theFound !== undefined) {
						return (theFound);
						}
					}
				}
			return (undefined);
			}
		const theItem = findIn (electron.Menu.getApplicationMenu ());
		if ((theItem === undefined) || !theItem.enabled) {
			return (undefined);
			}
		theItem.click (undefined, electron.BrowserWindow.getAllWindows () [0], undefined);
		return (theItem.label);
		}, theAccelerator);
	if (theLabel === undefined) {
		throw new Error ("pressAccelerator: no enabled item in the menu bar has the key " + theAccelerator + ".");
		}
	return (theLabel); //the label of the item chosen
	}

function pressKey (theApp, theKeys) { //a key typed in the window, Playwright's names: "Escape", "ArrowDown", "Control+Shift+K", "Meta+k". It goes to whatever has the focus in the shell, as keydown and keyup; the menu bar doesn't see it, see pressAccelerator
	return (theApp.page.keyboard.press (theKeys));
	}

function scrollPage (theApp, y) { //scroll the page to y pixels from its top (the window is what scrolls), or to the bottom when y is "bottom"; a promise for where it ended up, after the scroll events have been heard
	return (theApp.page.evaluate (function (y) {
		return (new Promise (function (resolve) {
			window.scrollTo (0, (y === "bottom") ? document.documentElement.scrollHeight : y);
			requestAnimationFrame (function () {
				requestAnimationFrame (function () {
					resolve (window.scrollY);
					});
				});
			}));
		}, y));
	}

function pinch (theApp, deltaY, options) { //a pinch on the trackpad, as the page sees one: a wheel event with ctrlKey on. deltaY under zero is fingers spreading, zoom in; over zero, zoom out. options: {x, y}, where in the window, its middle when not given; {selector}, the element to send it to, otherwise the one at x, y. A promise for true when a listener called preventDefault

	/*  Chromium turns a trackpad pinch into wheel events with ctrlKey
		set, and Ctrl with the mouse wheel is the same event. This one is
		made in the page, so its isTrusted is false, but it bubbles and
		can be canceled like the real one.  */

	return (theApp.page.evaluate (function (theParams) {
		const x = (theParams.x === undefined) ? Math.round (window.innerWidth / 2) : theParams.x;
		const y = (theParams.y === undefined) ? Math.round (window.innerHeight / 2) : theParams.y;
		var theTarget = (theParams.selector === undefined) ? document.elementFromPoint (x, y) : document.querySelector (theParams.selector);
		if (theTarget === null) {
			theTarget = document.body;
			}
		const theEvent = new WheelEvent ("wheel", {deltaY: theParams.deltaY, deltaMode: 0, ctrlKey: true, clientX: x, clientY: y, bubbles: true, cancelable: true, composed: true});
		return (!theTarget.dispatchEvent (theEvent));
		}, {deltaY, x: (options === undefined) ? undefined : options.x, y: (options === undefined) ? undefined : options.y, selector: (options === undefined) ? undefined : options.selector}));
	}

exports.folderFixtures = folderFixtures;
exports.startServer = startServer;
exports.launchApp = launchApp;
exports.waitForPage = waitForPage;
exports.openUrl = openUrl;
exports.getState = getState;
exports.getPageText = getPageText;
exports.screenshot = screenshot;
exports.close = close;
exports.assert = assert;
exports.runTest = runTest;
exports.evaluate = evaluate; //12/5/26 by CC -- these ten, for a feature's test
exports.getPrefs = getPrefs;
exports.setPref = setPref;
exports.runCommand = runCommand;
exports.getMenuItems = getMenuItems;
exports.clickMenuItem = clickMenuItem;
exports.pressAccelerator = pressAccelerator;
exports.pressKey = pressKey;
exports.scrollPage = scrollPage;
exports.pinch = pinch;
