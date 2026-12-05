/*  offline.js -- 12/5/26 by CC

	The app starts, and works, with no network: everything the window
	loads is in the app (the vendor folder), and the window's Content
	Security Policy (index.html) doesn't get in the way of anything the
	app does. Run it from the code folder:

		xvfb-run -a node test/offline.js

	How it knows. The app is started with every host name but localhost
	made unresolvable, so it has no network however the machine is
	connected. Before the window opens, a listener goes on the app's
	session that notes every request the app makes, the window's and
	the main process's alike. The hit counter is pointed at a host that
	doesn't exist, so it's the one request that should try to leave.
	Then the app is put through the things that used to come from a
	server: the icons, the dialogs, the bookmarks outline and its font,
	the colors of an XML file.  */

const pathTool = require ("path");
const harness = require ("./harness.js");

const folderShots = (process.env.BONBON_TEST_SHOTS === undefined) ? pathTool.join (__dirname, "output") : process.env.BONBON_TEST_SHOTS;
const urlFakeHitCounter = "https://counters.bonbon-test.invalid/hello"; //.invalid never resolves, so even on a machine with a network nothing is counted

function startRecording (electronApp) { //every request the app's session makes from here on is noted in the main process, {url, error}; see getRecording
	return (electronApp.evaluate (function (electron) {
		const theRequests = [], theIndex = {};
		global.bonbonTestRequests = theRequests;
		const theWebRequest = electron.session.defaultSession.webRequest;
		theWebRequest.onBeforeRequest (function (theDetails, callback) {
			theIndex [theDetails.id] = {url: theDetails.url, type: theDetails.resourceType};
			theRequests.push (theIndex [theDetails.id]);
			callback ({});
			});
		theWebRequest.onErrorOccurred (function (theDetails) {
			if (theIndex [theDetails.id] !== undefined) {
				theIndex [theDetails.id].error = theDetails.error;
				}
			});
		}));
	}
function getRecording (theApp) {
	return (theApp.electronApp.evaluate (function () {
		return (global.bonbonTestRequests);
		}));
	}
function isLocalUrl (theUrl, theApp) { //true when a request for the address never leaves the machine
	const localPrefixes = ["file:", "data:", "blob:", "devtools:", "chrome:", "chrome-extension:", theApp.server.origin + "/", "http://127.0.0.1:" + theApp.server.port + "/", "ws://localhost:" + theApp.server.port + "/"];
	return (localPrefixes.some (function (thePrefix) {
		return (theUrl.indexOf (thePrefix) === 0);
		}));
	}
function getViolations (theApp) { //what the Content Security Policy has refused since watchForViolations
	return (theApp.page.evaluate (function () {
		return (window.bonbonTestViolations);
		}));
	}

harness.runTest ("offline", async function () {
	const theApp = await harness.launchApp ({
		config: {urlHitCounterServer: urlFakeHitCounter},
		args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost"], //no network, whatever the machine has
		beforeWindow: startRecording
		});
	try {
		await harness.waitForPage (theApp, {url: theApp.server.urlHome, text: "Welcome to the BonBon test site"});

		/*  The app starts faster than a test can start watching it:
			by the time the recording is on, the window has loaded
			index.html and some of what it links. So once it's up, the
			window is loaded again, from nothing, with the recording
			and the console already on, and a listener for what the
			policy refuses in place before the first line of
			index.html. Everything the window does when the app starts
			it does again, and this time all of it is seen.  */

		await theApp.page.addInitScript (function () {
			window.bonbonTestViolations = [];
			document.addEventListener ("securitypolicyviolation", function (event) {
				window.bonbonTestViolations.push (event.violatedDirective + " " + event.blockedURI);
				});
			});
		theApp.consoleMessages.length = 0;
		const ixReload = (await getRecording (theApp)).length;
		await theApp.electronApp.evaluate (function (electron) {
			electron.BrowserWindow.getAllWindows () [0].webContents.reloadIgnoringCache ();
			});
		await theApp.page.waitForFunction (function () {
			return ((window.bonbonTestViolations !== undefined) && (document.readyState === "complete"));
			});
		await harness.waitForPage (theApp, {url: theApp.server.urlHome, text: "Welcome to the BonBon test site"});
		harness.assert ((await harness.getState (theApp)).ctTabs === 1, "there should be one tab after the window is loaded again.");

		//the window has a policy, and what it loads is the app's own
		const thePolicy = await theApp.page.getAttribute ("meta[http-equiv='Content-Security-Policy']", "content");
		harness.assert ((thePolicy !== null) && (thePolicy.indexOf ("default-src 'none'") !== -1) && (thePolicy.indexOf ("script-src 'self';") !== -1), "index.html should have a Content Security Policy that allows only the app's own scripts, not " + thePolicy + ".");
		const theLoads = await theApp.page.evaluate (function () {
			const theList = [];
			document.querySelectorAll ("script[src], link[rel='stylesheet']").forEach (function (theElement) {
				theList.push ((theElement.src === undefined) ? theElement.href : theElement.src);
				});
			return (theList);
			});
		theLoads.forEach (function (theUrl) {
			harness.assert (theUrl.indexOf ("file:") === 0, "index.html shouldn't load " + theUrl + " from a server.");
			});
		const theGlobals = await theApp.page.evaluate (function () {
			return ({
				jquery: (typeof jQuery === "function") ? jQuery.fn.jquery : undefined,
				flBootstrap: (typeof jQuery === "function") && (typeof jQuery.fn.modal === "function"),
				flBasic: typeof alertDialog === "function",
				flOutliner: (typeof outlineDialog === "function") && (typeof bookMarksMenu === "function"),
				highlight: (typeof hljs === "object") ? hljs.versionString : undefined,
				flPurify: typeof DOMPurify === "function",
				ctEmptyStylesheets: Array.prototype.filter.call (document.styleSheets, function (theSheet) {
					return ((theSheet.href !== null) && (theSheet.cssRules.length === 0));
					}).length
				});
			});
		harness.assert (theGlobals.jquery === "1.9.1", "jQuery 1.9.1 should have loaded from the vendor folder.");
		harness.assert (theGlobals.flBootstrap && theGlobals.flBasic && theGlobals.flOutliner && theGlobals.flPurify, "Bootstrap, basic/code.js, the bookmarks menu's includes and DOMPurify should all have loaded: " + JSON.stringify (theGlobals));
		harness.assert (theGlobals.highlight === "11.9.0", "highlight.js 11.9.0 should have loaded from the vendor folder, not " + theGlobals.highlight + ".");
		harness.assert (theGlobals.ctEmptyStylesheets === 0, "every stylesheet the window links should have rules in it.");

		//the icons are Font Awesome's, drawn from the font in the vendor folder
		await theApp.page.evaluate (function () {
			return (document.fonts.ready);
			});
		const theIcons = await theApp.page.evaluate (function () {
			const theFaces = [];
			document.fonts.forEach (function (theFace) {
				if (theFace.status === "loaded") {
					theFaces.push (theFace.family.replace (/["']/g, "") + " " + theFace.weight);
					}
				});
			function getIcon (theSelector) {
				const theStyle = getComputedStyle (document.querySelector (theSelector), "::before");
				return ({family: theStyle.fontFamily.replace (/["']/g, ""), content: theStyle.content, width: document.querySelector (theSelector).getBoundingClientRect ().width});
				}
			return ({faces: theFaces, home: getIcon (".buttonHome"), markdown: getIcon (".buttonSource")});
			});
		harness.assert (theIcons.faces.indexOf ("Font Awesome 5 Free 900") !== -1, "the solid Font Awesome font should have loaded; the fonts loaded are " + JSON.stringify (theIcons.faces) + ".");
		harness.assert (theIcons.faces.indexOf ("Font Awesome 5 Brands normal") !== -1, "the brands Font Awesome font, the Markdown icon's, should have loaded; the fonts loaded are " + JSON.stringify (theIcons.faces) + ".");
		harness.assert ((theIcons.home.family === "Font Awesome 5 Free") && (theIcons.home.content.length > 2) && (theIcons.home.width > 5), "the Home button should be a Font Awesome icon: " + JSON.stringify (theIcons.home));
		harness.assert (theIcons.markdown.family === "Font Awesome 5 Brands", "the Markdown button should be a Font Awesome brands icon: " + JSON.stringify (theIcons.markdown));
		await harness.screenshot (theApp, pathTool.join (folderShots, "18-bundled.png"));

		//an XML file is shown as source, colored by highlight.js
		await harness.openUrl (theApp, "/rss.xml", {text: "<rss"});
		harness.assert ((await theApp.page.locator (".divPage .codeSource .hljs-tag").count ()) > 0, "the feed's source should be colored by highlight.js.");

		//a page that isn't there: the alert dialog, from basic/code.js, with its picture, which is in the vendor folder now
		await theApp.page.fill (".inputAddress", theApp.server.origin + "/nothere.md");
		await theApp.page.press (".inputAddress", "Enter");
		await theApp.page.waitForSelector (".divAlertDialog .divAlertDialogImg", {state: "visible"});
		const theAlertImage = await theApp.page.evaluate (function () {
			const theImage = document.querySelector (".divAlertDialog .divAlertDialogImg");
			return (new Promise (function (resolve) {
				function answer () {
					resolve ({src: theImage.src, width: theImage.naturalWidth});
					}
				if (theImage.complete) {
					answer ();
					}
				else {
					theImage.onload = answer;
					theImage.onerror = answer;
					}
				}));
			});
		harness.assert ((theAlertImage.src.indexOf ("file:") === 0) && (theAlertImage.width > 0), "the alert dialog's picture should come from the vendor folder: " + JSON.stringify (theAlertImage));
		await theApp.page.waitForTimeout (600); //the dialog slides in, Bootstrap's way; the picture is of it at rest
		await harness.screenshot (theApp, pathTool.join (folderShots, "18-alert-dialog.png"));
		await theApp.page.click (".divAlertDialog .btn-primary");
		await theApp.page.waitForSelector (".divAlertDialog", {state: "hidden"});

		//Edit Bookmarks: the outline dialog, in the Ubuntu font, which is in the vendor folder too
		await theApp.page.click (".buttonMore");
		await theApp.page.click (".divMoreMenuItem[data-command='editBookmarks']");
		await theApp.page.waitForSelector (".divOutlineDialog .concord-text", {state: "visible"});
		await theApp.page.evaluate (function () {
			return (document.fonts.ready);
			});
		const theOutline = await theApp.page.evaluate (function () {
			const theFaces = [];
			document.fonts.forEach (function (theFace) {
				if (theFace.status === "loaded") {
					theFaces.push (theFace.family.replace (/["']/g, ""));
					}
				});
			return ({
				family: getComputedStyle (document.querySelector (".divOutlineDialog .concord-text")).fontFamily,
				faces: theFaces,
				ctIcons: document.querySelectorAll (".divOutlineDialog .node-icon").length
				});
			});
		harness.assert (theOutline.family.indexOf ("Ubuntu") !== -1, "the outline should be in Ubuntu, not " + theOutline.family + ".");
		harness.assert (theOutline.faces.indexOf ("Ubuntu") !== -1, "the Ubuntu font should have loaded from the vendor folder; the fonts loaded are " + JSON.stringify (theOutline.faces) + ".");
		harness.assert (theOutline.ctIcons > 0, "the outline's headlines should have icons.");
		await theApp.page.waitForTimeout (600);
		await harness.screenshot (theApp, pathTool.join (folderShots, "18-outline-dialog.png"));

		//what the app asked for, from the moment the window was loaded again; and before that too, as much as was seen
		const allRequests = await getRecording (theApp);
		const theRequests = allRequests.slice (ixReload);
		harness.assert ((theRequests.length > 0) && (theRequests [0].url.indexOf ("file:") === 0) && theRequests [0].url.endsWith ("/index.html"), "the recording should start with the window loading index.html; it has " + theRequests.length + " requests.");
		["vendor/jquery/jquery-1.9.1.min.js", "vendor/bootstrap/css/bootstrap.css", "vendor/basic/code.js", "vendor/bookmarksmenu/includes.js", "vendor/highlight/highlight.min.js", "vendor/fontawesome/css/all.css", "vendor/fontawesome/webfonts/fa-solid-900.woff2", "vendor/ubuntu/ubuntu.css"].forEach (function (relpath) {
			harness.assert (theRequests.some (function (theRequest) {
				return (theRequest.url.endsWith ("/" + relpath));
				}), "the window should have loaded " + relpath + " from the app.");
			});
		harness.assert (allRequests.every (function (theRequest) {
			return (isLocalUrl (theRequest.url, theApp) || (theRequest.url.indexOf (urlFakeHitCounter + "?") === 0));
			}), "nothing but the hit counter should go to another machine, from the first request seen: " + JSON.stringify (allRequests));
		const theOutsiders = theRequests.filter (function (theRequest) {
			return (!isLocalUrl (theRequest.url, theApp));
			});
		const theHits = theOutsiders.filter (function (theRequest) {
			return (theRequest.url.indexOf (urlFakeHitCounter + "?") === 0);
			});
		harness.assert (theHits.length === 1, "the app should say hello to the hit counter once, not " + theHits.length + " times.");
		harness.assert (theOutsiders.length === theHits.length, "nothing but the hit counter should go to another machine, and these did: " + JSON.stringify (theOutsiders.filter (function (theRequest) {
			return (theHits.indexOf (theRequest) === -1);
			})));
		const theFailures = theRequests.filter (function (theRequest) { //a file in the app that isn't there, a vendor file left out say
			return ((theRequest.error !== undefined) && (theRequest.url.indexOf ("file:") === 0));
			});
		harness.assert (theFailures.length === 0, "every file the window asks the app for should be there: " + JSON.stringify (theFailures));

		//and nothing the app needed was refused by the policy
		const theViolations = await getViolations (theApp);
		harness.assert (theViolations.length === 0, "the Content Security Policy shouldn't refuse anything the app does: " + JSON.stringify (theViolations));
		const theComplaints = theApp.consoleMessages.filter (function (theMessage) {
			return ((theMessage.indexOf ("Content Security Policy") !== -1) || (theMessage.indexOf ("Refused to") !== -1) || (theMessage.indexOf ("ERR_FILE_NOT_FOUND") !== -1));
			});
		harness.assert (theComplaints.length === 0, "the console shouldn't have anything refused or missing: " + theComplaints.join ("; "));
		harness.assert (theApp.pageErrors.length === 0, "the shell shouldn't have thrown: " + theApp.pageErrors.join ("; "));
		}
	finally {
		await harness.close (theApp);
		}
	});
