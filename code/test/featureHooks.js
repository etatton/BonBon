/*  featureHooks.js -- 12/5/26 by CC

	What a review of the feature system found, each one tested here so
	it stays fixed (docs/features.md has the contract, featureSystem.js
	tests the rest of it):

	The window can't be taken anywhere. A link a feature drew and didn't
	wire, a script setting location, window.open: none of them moves the
	main window off the shell, and the address opens in a tab instead.

	A pref can't be named __proto__, nor a site, and a prefs.json that
	has such names in it is read without them.

	In pageLoaded the page element isn't offered, because the page in
	the window is still the one before; and a sidebar panel is drawn
	when the page's links have been made whole.

	The hooks added for the features to come: a main.js seeing each page
	as it's fetched and answering with its own copy, back, forward and
	the neighbors, a new tab and a moved one, the chrome's height
	measured again, and the events anchorFollowed, pageLoadFailed and
	windowWillClose. Run it from the code folder:

		xvfb-run -a node test/featureHooks.js  */

const fs = require ("fs");
const os = require ("os");
const pathTool = require ("path");
const harness = require ("./harness.js");

const slug = "hooksfeature";

const rendererText = `
window.hooksLog = [];
function hooksNote (theEvent, theData) {
	window.hooksLog.push (Object.assign ({event: theEvent}, theData));
	}
function hooksDescribe (theInfo) {
	return ({url: theInfo.url, flCurrent: theInfo.flCurrent, flElement: theInfo.element !== undefined, flPageElement: theInfo.element === bonbon.getPageElement (), ctMarkdownChars: (theInfo.markdown === undefined) ? 0 : theInfo.markdown.length, textInWindow: bonbon.getPageElement ().innerText.substr (0, 2000)});
	}
bonbon.on ("pageLoaded", function (theInfo) {
	hooksNote ("pageLoaded", hooksDescribe (theInfo));
	});
bonbon.on ("pageShown", function (theInfo) {
	hooksNote ("pageShown", hooksDescribe (theInfo));
	});
bonbon.on ("anchorFollowed", function (theData) {
	hooksNote ("anchorFollowed", {url: theData.url, flTab: theData.tab === bonbon.currentTab ()});
	});
bonbon.on ("pageLoadFailed", function (theInfo) {
	hooksNote ("pageLoadFailed", {url: theInfo.url, urlAsked: theInfo.urlAsked, status: theInfo.status, message: theInfo.message, flOpenedOutside: theInfo.flOpenedOutside, flElement: theInfo.element !== undefined});
	});
bonbon.on ("windowWillClose", function (theData) {
	bonbon.prefs.set ("hooksfeature.closedAt", {url: theData.tab.url, scrollY: theData.scrollY, ctTabs: theData.tabs.length});
	});
bonbon.addSidebarPanel ({name: "hooksfeature", title: "Hooks", render: function (theContainer, theTab) {
	if (theTab.url === undefined) {
		return (false);
		}
	const theInfo = bonbon.getPageInfo (theTab);
	const theLink = (theInfo.element === undefined) ? null : theInfo.element.querySelector ("a:not(.aHeadingLink)");
	hooksNote ("render", {url: theTab.url, flElement: theInfo.element !== undefined, href: (theLink === null) ? undefined : theLink.href, ctHeadingLinks: (theInfo.element === undefined) ? 0 : theInfo.element.querySelectorAll (".aHeadingLink").length});
	theContainer.innerHTML = "<div class=\\"divHooksPanel\\"><a class=\\"aHooksUnwired\\">a link nobody wired</a></div>";
	theContainer.querySelector ("a").href = new URL ("/about.md", theTab.url).href; //no bonbon.wireLinks, on purpose
	}});
`;
const mainText = `
module.exports = function (context) {
	var urlsSeen = [];
	context.onPageFetched (function (theUrl, theResult, theOptions) {
		urlsSeen.push ({url: theUrl, flOk: theResult.flOk, flAsItCame: theOptions.flAsItCame});
		if (!theResult.flOk && theUrl.endsWith ("/kept-for-offline.md")) { //the page didn't come, and this feature has a copy
			return (Promise.resolve ({flOk: true, url: theUrl, frontMatter: {title: "Kept"}, html: "<p>kept-copy-marker</p>", source: "kept-copy-marker"}));
			}
		if (theUrl.endsWith ("/about.md")) {
			throw new Error ("thrown on purpose by the hooks feature");
			}
		});
	context.handle ("getUrlsSeen", function () {
		return (urlsSeen);
		});
	context.handle ("setBadPref", function () {
		return (context.setPref ("__proto__", {flPolluted: true}));
		});
	};
`;

function getLog (theApp, theEvent) {
	return (harness.evaluate (theApp, function (theEvent) {
		return (window.hooksLog.filter (function (item) {
			return (item.event === theEvent);
			}));
		}, theEvent));
	}
async function waitForLog (theApp, theEvent, ctAtLeast) {
	await theApp.page.waitForFunction (function (theParams) {
		return (window.hooksLog.filter (function (item) {
			return (item.event === theParams.theEvent);
			}).length >= theParams.ctAtLeast);
		}, {theEvent, ctAtLeast}, {timeout: 10000});
	return (await getLog (theApp, theEvent));
	}
function getWindowUrls (theApp) { //the address each of the app's windows is on
	return (theApp.electronApp.evaluate (function (theElectron) {
		return (theElectron.BrowserWindow.getAllWindows ().filter (function (theWindow) {
			return (theWindow.isVisible ());
			}).map (function (theWindow) {
				return (theWindow.webContents.getURL ());
				}));
		}));
	}
async function assertStillShell (theApp, theWhat) {
	const theUrls = await getWindowUrls (theApp);
	harness.assert ((theUrls.length === 1) && theUrls [0].startsWith ("file:") && theUrls [0].endsWith ("/index.html"), theWhat + " shouldn't take the window anywhere, or make another: " + JSON.stringify (theUrls));
	harness.assert ((await harness.evaluate (theApp, function () {
		return ((typeof bonbon === "object") && (typeof window.mdBrowser === "object"));
		})) === true, theWhat + " should leave the shell running.");
	}

harness.runTest ("feature hooks", async function () {
	const folderTemp = fs.mkdtempSync (pathTool.join (os.tmpdir (), "bonbon-hooks-"));
	const folderFeatures = pathTool.join (folderTemp, "features"), dataFolder = pathTool.join (folderTemp, "data");
	fs.mkdirSync (pathTool.join (folderFeatures, slug), {recursive: true});
	fs.writeFileSync (pathTool.join (folderFeatures, slug, "renderer.js"), rendererText);
	fs.writeFileSync (pathTool.join (folderFeatures, slug, "main.js"), mainText);
	fs.mkdirSync (dataFolder);
	const pathPrefs = pathTool.join (dataFolder, "prefs.json");
	fs.writeFileSync (pathPrefs, "{\"prefs\": {\"__proto__\": {\"flFromFile\": true}, \"constructor\": 1, \"hooksfeature.kept\": \"yes\"}, \"sites\": {\"__proto__\": {\"flFromFile\": true}, \"not an origin\": {\"a\": 1}, \"https://example.com\": {\"__proto__\": {\"flFromFile\": true}, \"hooksfeature.zoom\": 2}}}"); //a prefs.json with names no pref can have, as text, since JSON.stringify wouldn't write them

	const theServer = await harness.startServer ();
	var theApp = await harness.launchApp ({server: theServer, dataFolder, featuresFolder: folderFeatures});
	try {
		const thePage = theApp.page, theOrigin = theServer.origin;
		await harness.waitForPage (theApp, {url: theServer.urlHome, text: "Welcome to the BonBon test site"});
		const urlWelcome = theOrigin + "/2026/11/02/welcome.md", urlLongread = theOrigin + "/2026/11/09/longread.md", urlAbout = theOrigin + "/about.md";

		//prefs.json is read without the names a pref can't have
		var thePrefs = await harness.getPrefs (theApp);
		harness.assert ((Object.keys (thePrefs.prefs).join () === "hooksfeature.kept") && (Object.keys (thePrefs.sites).join () === "https://example.com") && (Object.keys (thePrefs.sites ["https://example.com"]).join () === "hooksfeature.zoom"), "prefs.json should be read without __proto__, constructor or a site that isn't an origin: " + JSON.stringify (thePrefs));
		harness.assert ((await harness.evaluate (theApp, function () {
			return ([bonbon.prefs.get ("hooksfeature.kept"), typeof bonbon.prefs.get ("constructor"), typeof bonbon.prefs.get ("toString"), typeof bonbon.prefs.getForSite ("https://nosuch.example.org/", "hooksfeature.zoom"), bonbon.prefs.getForSite ("https://example.com/a.md", "hooksfeature.zoom"), ({}).flFromFile]);
			})).join () === "yes,undefined,undefined,undefined,2,", "prefs.get shouldn't find what every object has.");

		//a pref or a site named __proto__ is refused, in the window and in the app
		const theRefusals = await harness.evaluate (theApp, function () {
			function getMessage (thePromise) {
				return (thePromise.then (function (theAnswer) {
					return (theAnswer);
					}, function (err) {
						return ("refused");
						}));
				}
			return (Promise.all ([
				window.mdBrowser.setPref ("bonbonPolluted", 42, "__proto__"), //what the reviewer did
				window.mdBrowser.setPref ("__proto__", {bonbonPolluted: 42}),
				window.mdBrowser.setPref ("constructor", 1),
				window.mdBrowser.setPref ("hooksfeature.x", 1, "not an origin"),
				window.mdBrowser.setPref ("hooksfeature.x", 1, "https://example.com/a/path"),
				window.mdBrowser.setPref (42, 1),
				getMessage (bonbon.prefs.set ("__proto__", {bonbonPolluted: 42})),
				getMessage (bonbon.prefs.setForSite ("https://example.com/", "constructor", 1)),
				bonbon.invoke ("hooksfeature.setBadPref")
				]));
			});
		harness.assert (theRefusals.join () === "false,false,false,false,false,false,refused,refused,false", "each of the prefs with a bad name should be refused: " + JSON.stringify (theRefusals));
		harness.assert ((await theApp.electronApp.evaluate (function () {
			return ([({}).bonbonPolluted, ({}).flPolluted, ({}).flFromFile, typeof ({}).constructor]);
			})).join () === ",,,function", "nothing should have been put on Object.prototype in the app.");
		harness.assert ((await harness.evaluate (theApp, function () {
			return ([({}).bonbonPolluted, ({}).flPolluted]);
			})).join () === ",", "nor in the window.");
		harness.assert (fs.readFileSync (pathPrefs).toString ().indexOf ("olluted") === -1, "and none of it should be in prefs.json.");
		await harness.evaluate (theApp, function () {
			return (bonbon.prefs.setForSite ("file:///tmp/a.md", "hooksfeature.local", true));
			});
		harness.assert (JSON.parse (fs.readFileSync (pathPrefs).toString ()).sites ["file://"] ["hooksfeature.local"] === true, "a pref for the reader's own files should still be kept, under file://.");

		//pageLoaded: the element isn't offered while the window holds the page before
		await harness.openUrl (theApp, "/2026/11/02/welcome.md", {text: "welcome-aboard-marker"});
		var theLoaded = (await getLog (theApp, "pageLoaded")).find (function (item) {
			return (item.url === urlWelcome);
			});
		harness.assert ((theLoaded !== undefined) && theLoaded.flCurrent && !theLoaded.flElement && (theLoaded.ctMarkdownChars > 50), "in pageLoaded the tab in front has its Markdown and no element: " + JSON.stringify (theLoaded));
		harness.assert ((theLoaded.textInWindow.indexOf ("Welcome to the BonBon test site") !== -1) && (theLoaded.textInWindow.indexOf ("welcome-aboard-marker") === -1), "because the window still holds the page before, which is what this test is about.");
		var theShown = (await getLog (theApp, "pageShown")).find (function (item) {
			return (item.url === urlWelcome);
			});
		harness.assert ((theShown !== undefined) && theShown.flPageElement && (theShown.textInWindow.indexOf ("welcome-aboard-marker") !== -1), "in pageShown the element is the page: " + JSON.stringify (theShown));
		await harness.evaluate (theApp, function (theUrl) {
			bonbon.loadUrl (theUrl, {newTab: true, background: true});
			}, urlLongread);
		await thePage.waitForFunction (function (theUrl) {
			return (window.hooksLog.some (function (item) {
				return ((item.event === "pageLoaded") && (item.url === theUrl));
				}));
			}, urlLongread);
		theLoaded = (await getLog (theApp, "pageLoaded")).find (function (item) {
			return (item.url === urlLongread);
			});
		harness.assert (!theLoaded.flCurrent && !theLoaded.flElement && (theLoaded.ctMarkdownChars > 500), "a page loaded in a tab behind has no element either: " + JSON.stringify ({flCurrent: theLoaded.flCurrent, flElement: theLoaded.flElement}));
		harness.assert ((await harness.evaluate (theApp, function () {
			return ([bonbon.getPageInfo (bonbon.getTabs () [1]).element === undefined, bonbon.getPageInfo ().element === bonbon.getPageElement ()]);
			})).join () === "true,true", "getPageInfo gives the element for the tab in front and not for one behind.");

		//the sidebar panel is drawn when the page's links are whole and its headings have their links
		await harness.evaluate (theApp, function () {
			bonbon.switchToTab (1);
			});
		await harness.waitForPage (theApp, {url: "/longread.md", text: "longread-top-marker"});
		const theRender = (await getLog (theApp, "render")).filter (function (item) {
			return (item.url === urlLongread);
			}).pop ();
		const theRenderHome = (await getLog (theApp, "render")).find (function (item) {
			return (item.flElement && (item.url === theServer.urlHome));
			});
		harness.assert ((theRender !== undefined) && theRender.flElement && (theRender.ctHeadingLinks > 3), "a panel's render should see the headings' links: " + JSON.stringify (theRender));
		harness.assert ((theRenderHome !== undefined) && (theRenderHome.href === urlWelcome), "and the page's links resolved against the page's address, not the shell's: " + JSON.stringify (theRenderHome));

		//anchorFollowed
		await thePage.locator (".divPage h2 .aHeadingLink").first ().evaluate (function (theLink) {
			theLink.click (); //it only shows on hover
			});
		const theAnchor = (await waitForLog (theApp, "anchorFollowed", 1)) [0];
		harness.assert (theAnchor.flTab && (theAnchor.url.indexOf (urlLongread + "#") === 0) && ((await harness.getState (theApp)).url === theAnchor.url), "anchorFollowed should give the tab and its new address: " + JSON.stringify (theAnchor));

		//the window can't be taken anywhere: a link nobody wired
		await thePage.click (".aHooksUnwired"); //the shell takes the click itself, catchUnwiredLinks in featureApi.js, so no navigation starts
		await harness.waitForPage (theApp, {url: "/about.md", text: "This site exists"});
		await assertStillShell (theApp, "a link a feature didn't wire");
		harness.assert ((await harness.getState (theApp)).ixCurrentTab === 1, "and its page should open in the tab, as a wired link's does.");
		//a new window
		var ctTabsBefore = (await harness.getState (theApp)).ctTabs;
		await harness.evaluate (theApp, function (theUrl) {
			window.open (theUrl);
			}, urlAbout);
		await thePage.waitForFunction (function (ctTabsBefore) {
			return ((tabs.length === ctTabsBefore + 1) && tabs.some (function (theTab) {
				return ((theTab.url !== undefined) && theTab.url.endsWith ("/about.md") && (theTab.html.length > 0) && (theTab !== currentTab ()));
				}));
			}, ctTabsBefore);
		await assertStillShell (theApp, "window.open");
		await harness.evaluate (theApp, function () {
			window.open ("javascript:alert(1)");
			});
		await thePage.waitForTimeout (500);
		await assertStillShell (theApp, "an address that isn't a page's");
		harness.assert ((await harness.getState (theApp)).url === urlAbout, "and the tab should stay on its page.");
		await harness.openUrl (theApp, "/2026/11/02/welcome.md", {text: "welcome-aboard-marker"});

		//getting around: the tab's history, the neighbors, tabs
		await harness.evaluate (theApp, function () {
			bonbon.goBack ();
			});
		await harness.waitForPage (theApp, {url: "/about.md", text: "This site exists"});
		await harness.evaluate (theApp, function () {
			bonbon.goForward ();
			});
		await harness.waitForPage (theApp, {url: "/welcome.md", text: "welcome-aboard-marker"});
		const theNeighbors = await harness.evaluate (theApp, function () {
			return (bonbon.getNeighbors ());
			});
		harness.assert ((theNeighbors.urlNext === urlLongread) && (theNeighbors.urlPrev !== undefined) && (theNeighbors.urlPrev.indexOf (theOrigin) === 0), "getNeighbors should give the pages the arrows go to, as whole addresses: " + JSON.stringify (theNeighbors));
		harness.assert ((await thePage.locator (".divPageHeader .aPageNext").evaluate (function (theLink) {
			return (theLink.href);
			})) === theNeighbors.urlNext, "the same one the arrow has.");
		harness.assert ((await harness.evaluate (theApp, function () {
			return (bonbon.goNeighbor ("next"));
			})) === true, "goNeighbor should say it went.");
		await harness.waitForPage (theApp, {url: "/longread.md", text: "longread-top-marker"});

		ctTabsBefore = (await harness.getState (theApp)).ctTabs;
		harness.assert ((await harness.evaluate (theApp, function () {
			const theTab = bonbon.newTab ();
			return ((theTab === bonbon.currentTab ()) && (theTab.url === undefined) && (bonbon.getPageInfo ().kind === "empty"));
			})) === true, "newTab should open an empty tab in front and answer it.");
		harness.assert ((await harness.getState (theApp)).ctTabs === ctTabsBefore + 1, "one more tab.");
		harness.assert ((await harness.evaluate (theApp, function () {
			return ([bonbon.goNeighbor ("next"), bonbon.getNeighbors ().urlNext]);
			})).join () === "false,", "goNeighbor should answer false when there's no page that way, in an empty tab say.");
		const theMoves = await harness.evaluate (theApp, function () {
			const theTab = bonbon.currentTab (), ixBefore = bonbon.getTabs ().indexOf (theTab);
			const flMoved = bonbon.moveTab (ixBefore, 0);
			return ({flMoved, ixBefore, ixAfter: bonbon.getTabs ().indexOf (theTab), flStillCurrent: bonbon.currentTab () === theTab, flBad: bonbon.moveTab (0, 99), flBadToo: bonbon.moveTab (-1, 0)});
			});
		harness.assert (theMoves.flMoved && (theMoves.ixBefore > 0) && (theMoves.ixAfter === 0) && theMoves.flStillCurrent && !theMoves.flBad && !theMoves.flBadToo, "moveTab should move the tab, keep the current one current, and refuse a place that isn't there: " + JSON.stringify (theMoves));
		await harness.evaluate (theApp, function () {
			bonbon.closeTab ();
			});

		//the chrome's height, measured again when a feature changes the chrome
		const theHeights = await harness.evaluate (theApp, function () {
			function getVariable () {
				return (parseFloat (document.documentElement.style.getPropertyValue ("--chromeHeight")));
				}
			const heightBefore = getVariable ();
			document.querySelector (".divBookmarksBar").style.display = "none";
			const heightStale = getVariable ();
			bonbon.updateChromeHeight ();
			const heightAfter = getVariable ();
			document.querySelector (".divBookmarksBar").style.display = "";
			bonbon.updateChromeHeight ();
			return ({heightBefore, heightStale, heightAfter, heightRestored: getVariable (), heightChrome: document.querySelector (".divChrome").offsetHeight});
			});
		harness.assert ((theHeights.heightStale === theHeights.heightBefore) && (theHeights.heightAfter < theHeights.heightBefore) && (theHeights.heightRestored === theHeights.heightBefore) && (theHeights.heightRestored === theHeights.heightChrome), "updateChromeHeight should measure the chrome again: " + JSON.stringify (theHeights));

		//pageLoadFailed
		await harness.openUrl (theApp, "/about.md", {text: "This site exists"});
		await thePage.fill (".inputAddress", theOrigin + "/nothere.md");
		await thePage.press (".inputAddress", "Enter");
		const theFailure = (await waitForLog (theApp, "pageLoadFailed", 1)) [0];
		harness.assert ((theFailure.url === urlAbout) && (theFailure.urlAsked === theOrigin + "/nothere.md") && (theFailure.status === 404) && (typeof theFailure.message === "string") && !theFailure.flOpenedOutside && theFailure.flElement, "pageLoadFailed should say what was asked for and why it didn't come, with the tab back on its page: " + JSON.stringify (theFailure));
		await thePage.waitForSelector (".divAlertDialog .btn-primary", {state: "visible"});
		await thePage.click (".divAlertDialog .btn-primary");

		//a feature's main.js sees each page fetched, and can answer with its own
		await harness.openUrl (theApp, "/kept-for-offline.md", {text: "kept-copy-marker"});
		harness.assert ((await harness.getState (theApp)).title === "Kept", "the page a feature answered with should be drawn as any page is.");
		const urlsSeen = await harness.evaluate (theApp, function () {
			return (bonbon.invoke ("hooksfeature.getUrlsSeen"));
			});
		harness.assert (urlsSeen.some (function (item) {
			return ((item.url === theOrigin + "/kept-for-offline.md") && (item.flOk === false));
			}) && urlsSeen.some (function (item) {
				return ((item.url === theOrigin + "/nothere.md") && (item.flOk === false));
				}) && urlsSeen.some (function (item) {
					return ((item.url === urlWelcome) && (item.flOk === true) && (item.flAsItCame === false));
					}), "onPageFetched should be called with every page, the ones that came and the ones that didn't: " + JSON.stringify (urlsSeen));
		harness.assert (urlsSeen.some (function (item) {
			return (item.url === urlAbout);
			}), "a function that throws is passed over, and the page still arrives (about.md did, above).");

		harness.assert (theApp.pageErrors.length === 0, "the shell shouldn't have thrown: " + theApp.pageErrors.join ("; "));

		//windowWillClose: what a feature saves as the window goes is saved
		await harness.openUrl (theApp, "/2026/11/09/longread.md", {text: "longread-top-marker"});
		const scrollY = await harness.scrollPage (theApp, 300);
		const ctTabs = (await harness.getState (theApp)).ctTabs;
		await harness.close (theApp);
		theApp = undefined;
		const closedAt = JSON.parse (fs.readFileSync (pathPrefs).toString ()).prefs ["hooksfeature.closedAt"];
		harness.assert ((closedAt !== undefined) && (closedAt.url === urlLongread) && (closedAt.scrollY === scrollY) && (closedAt.ctTabs === ctTabs), "a pref set in windowWillClose should be in prefs.json after the app has quit: " + JSON.stringify (closedAt));

		//the window can't be taken anywhere, again: a script setting its location, which is also what an address dropped on the chrome does. It's in a run of its own, the last thing done, because Playwright goes on waiting for a navigation that a script asked for and the app stopped, and nothing that waits on the page works after it
		theApp = await harness.launchApp ({server: theServer, dataFolder, featuresFolder: folderFeatures});
		await harness.waitForPage (theApp, {text: "Welcome to the BonBon test site"});
		await harness.evaluate (theApp, function (theUrl) {
			window.location.href = theUrl;
			}, urlAbout);
		await theApp.page.waitForFunction (function () {
			return ((currentTab ().url !== undefined) && currentTab ().url.endsWith ("/about.md") && (document.querySelector (".divPage").innerText.indexOf ("This site exists") !== -1));
			});
		await assertStillShell (theApp, "setting the window's location");
		harness.assert (theApp.pageErrors.length === 0, "the shell shouldn't have thrown in the second run: " + theApp.pageErrors.join ("; "));
		}
	finally {
		if (theApp !== undefined) {
			await harness.close (theApp);
			}
		await theServer.close ();
		fs.rmSync (folderTemp, {recursive: true, force: true});
		}
	});
