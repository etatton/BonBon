/*  featureSystem.js -- 12/5/26 by CC

	The plumbing the features are built on, docs/features.md: a feature
	is made here, in a temporary folder, the way one would be written
	(renderer.js, style.css, main.js), and the app is started with it.
	Then everything the contract promises is asked for: that it was
	found, its events, its command in the menu bar and the three-dots
	menu, its button, its sidebar panel beside the calendar, its prefs
	in prefs.json and in the Preferences panel, and its renderer
	reaching its main.js. The app is started a second time on the same
	data folder to see that the prefs are remembered. Run it from the
	code folder:

		xvfb-run -a node test/featureSystem.js

	(test/features.js is an older test, of the app's own features on
	the engine.) The pictures go in test/output, or where
	BONBON_TEST_SHOTS says.  */

const fs = require ("fs");
const os = require ("os");
const pathTool = require ("path");
const harness = require ("./harness.js");

const folderShots = (process.env.BONBON_TEST_SHOTS === undefined) ? pathTool.join (__dirname, "output") : process.env.BONBON_TEST_SHOTS;
const slug = "testfeature";

const rendererText = `
window.testFeatureLog = [];
function testFeatureNote (theEvent, theData) {
	window.testFeatureLog.push (Object.assign ({event: theEvent}, theData));
	}
bonbon.on ("startup", function () {
	testFeatureNote ("startup", {ctTabs: bonbon.getTabs ().length});
	});
bonbon.on ("pageLoaded", function (theInfo) {
	testFeatureNote ("pageLoaded", {url: theInfo.url, kind: theInfo.kind, flFromHistory: theInfo.flFromHistory});
	});
bonbon.on ("pageShown", function (theInfo) {
	testFeatureNote ("pageShown", {url: theInfo.url, kind: theInfo.kind, title: (theInfo.frontMatter === undefined) ? undefined : theInfo.frontMatter.title, ctMarkdownChars: (theInfo.markdown === undefined) ? 0 : theInfo.markdown.length, flElement: theInfo.element === bonbon.getPageElement (), flTab: theInfo.tab === bonbon.currentTab ()});
	});
bonbon.on ("pageWillUnload", function (theInfo) {
	testFeatureNote ("pageWillUnload", {url: theInfo.url, urlNext: theInfo.urlNext, scrollY: theInfo.scrollY});
	});
bonbon.on ("tabSwitched", function (theData) {
	testFeatureNote ("tabSwitched", {ixTab: theData.ixTab, urlBefore: theData.tabBefore.url});
	});
bonbon.on ("tabClosed", function (theData) {
	testFeatureNote ("tabClosed", {ixTab: theData.ixTab, url: theData.tab.url});
	});
bonbon.on ("tabsChanged", function (theData) {
	testFeatureNote ("tabsChanged", {ctTabs: theData.tabs.length});
	});
bonbon.on ("stylesheetChanged", function (theData) {
	testFeatureNote ("stylesheetChanged", {name: theData.name});
	});
bonbon.on ("stylesheetsPanelShown", function (theData) { //12/5/26 by CC
	testFeatureNote ("stylesheetsPanelShown", {ctPills: theData.element.querySelectorAll (".buttonStylesheet").length, flPlaced: theData.element.style.left !== ""});
	});
bonbon.on ("linkHover", function (theLink) {
	testFeatureNote ("linkHover", {href: (theLink === null) ? null : theLink.href});
	});
bonbon.on ("testfeature.fromMain", function (theData) {
	testFeatureNote ("fromMain", theData);
	});
bonbon.prefs.onChange (function (theKey, theValue, theSite) {
	testFeatureNote ("prefChanged", {key: theKey, value: theValue, site: theSite});
	});
bonbon.addCommand ({name: "testfeature.count", label: "Count Words", accelerator: "CmdOrCtrl+Shift+9", menu: "View", flMoreMenu: true, fn: function () {
	testFeatureNote ("command", {name: "testfeature.count"});
	}});
bonbon.addCommand ({name: "testfeature.tool", label: "Test Tool", menu: "Test Menu", type: "checkbox", fn: function () {
	testFeatureNote ("command", {name: "testfeature.tool"});
	bonbon.setCommandState ("testfeature.tool", {checked: true});
	}});
bonbon.addCommand ({name: "testfeature.throws", label: "Throws", fn: function () {
	throw new Error ("thrown on purpose by the test feature");
	}});
bonbon.addToolbarButton ({name: "testfeature", icon: "fas fa-flask", title: "Test feature", onClick: function (event, theButton) {
	theButton.classList.toggle ("current");
	testFeatureNote ("button", {});
	}});
bonbon.addSidebarPanel ({name: "testfeature", title: "Notes", render: function (theContainer, theTab) {
	if (theTab.url === undefined) {
		return (false);
		}
	theContainer.innerHTML = "<div class=\\"divTestPanel\\">panel for <span></span> <a href=\\"/about.md\\">about</a></div>";
	theContainer.querySelector ("span").textContent = theTab.title;
	theContainer.querySelector ("a").href = new URL ("/about.md", theTab.url).href;
	bonbon.wireLinks (theContainer);
	}});
bonbon.addPreference ({section: "Test feature", key: "testfeature.flOn", label: "Turn the test on", description: "A checkbox the test clicks.", type: "checkbox", default: false});
bonbon.addPreference ({section: "Test feature", key: "testfeature.size", label: "Size", type: "select", options: [{value: 12, label: "Small"}, {value: 16, label: "Medium"}, {value: 20, label: "Large"}], default: 16});
bonbon.addPreference ({section: "Test feature", key: "testfeature.width", label: "Width", type: "range", min: 400, max: 900, step: 50, default: 650});
bonbon.addPreference ({section: "Test feature", key: "testfeature.name", label: "Name", type: "text", default: "nobody"});
`;
const styleText = `
.divTestPanel {
	color: rgb(1, 2, 3);
	}
`;
const mainText = `
module.exports = function (context) {
	var ctCalls = context.readJson ("calls.json", {ct: 0}).ct;
	context.handle ("add", function (a, b) {
		ctCalls++;
		context.writeJson ("calls.json", {ct: ctCalls});
		context.send ("fromMain", {sum: a + b});
		return ({sum: a + b, ctCalls, slug: context.slug, flWindow: context.getMainWindow () !== undefined, flPageRequests: typeof context.pageRequests.getPage === "function", urlHome: context.config.urlHomePage, version: context.app.getVersion ()});
		});
	context.handle ("later", function (theText) {
		return (new Promise (function (resolve) {
			setTimeout (function () {
				resolve (theText.toUpperCase ());
				}, 10);
			}));
		});
	context.handle ("setPref", function (theValue) {
		context.setPref ("testfeature.fromMain", theValue);
		return (context.getPref ("testfeature.fromMain"));
		});
	context.onWindowCreated (function (theWindow) {
		context.writeJson ("window.json", {flWindow: theWindow === context.getMainWindow ()});
		});
	};
`;

function getLog (theApp, theEvent) { //what the test feature heard, the entries for one event
	return (harness.evaluate (theApp, function (theEvent) {
		return (window.testFeatureLog.filter (function (item) {
			return (item.event === theEvent);
			}));
		}, theEvent));
	}
async function waitForLog (theApp, theEvent, ctAtLeast) {
	await theApp.page.waitForFunction (function (theParams) {
		return (window.testFeatureLog.filter (function (item) {
			return (item.event === theParams.theEvent);
			}).length >= theParams.ctAtLeast);
		}, {theEvent, ctAtLeast}, {timeout: 10000});
	return (await getLog (theApp, theEvent));
	}

harness.runTest ("feature system", async function () {
	const folderTemp = fs.mkdtempSync (pathTool.join (os.tmpdir (), "bonbon-features-"));
	const folderFeatures = pathTool.join (folderTemp, "features"), dataFolder = pathTool.join (folderTemp, "data");
	fs.mkdirSync (pathTool.join (folderFeatures, slug), {recursive: true});
	fs.writeFileSync (pathTool.join (folderFeatures, slug, "renderer.js"), rendererText);
	fs.writeFileSync (pathTool.join (folderFeatures, slug, "style.css"), styleText);
	fs.writeFileSync (pathTool.join (folderFeatures, slug, "main.js"), mainText);
	fs.mkdirSync (pathTool.join (folderFeatures, "_notafeature")); //a folder that isn't named like a feature is passed over
	fs.writeFileSync (pathTool.join (folderFeatures, "_notafeature", "renderer.js"), "window.flNotAFeatureRan = true;");
	fs.mkdirSync (dataFolder);

	const theServer = await harness.startServer ();
	var theApp = await harness.launchApp ({server: theServer, dataFolder, featuresFolder: folderFeatures, config: {flCalendar: true}});
	try {
		const thePage = theApp.page, theOrigin = theServer.origin;
		await harness.waitForPage (theApp, {url: theServer.urlHome, text: "Welcome to the BonBon test site"});

		//discovery
		harness.assert ((await harness.evaluate (theApp, function () {
			return (bonbon.features);
			})).indexOf (slug) !== -1, "the feature should have been found.");
		harness.assert ((await thePage.locator ("script.scriptFeature[data-feature='" + slug + "']").count ()) === 1, "the shell should have added the feature's script.");
		harness.assert ((await thePage.locator ("link.linkFeature[data-feature='" + slug + "']").count ()) === 1, "the shell should have linked the feature's stylesheet.");
		harness.assert ((await harness.evaluate (theApp, function () {
			return (window.flNotAFeatureRan);
			})) === undefined, "a folder whose name starts with _ shouldn't be loaded.");
		harness.assert ((await harness.evaluate (theApp, function () {
			return (document.querySelector ("link.linkFeature").compareDocumentPosition (document.querySelector (".styleUserCss")) & Node.DOCUMENT_POSITION_FOLLOWING);
			})) !== 0, "the reader's own CSS should come after a feature's stylesheet.");

		//events
		await waitForLog (theApp, "startup", 1);
		var theShown = await waitForLog (theApp, "pageShown", 1);
		const homeShown = theShown.find (function (item) {
			return (item.url === theServer.urlHome);
			});
		harness.assert (homeShown !== undefined, "pageShown should have fired with the home page's address: " + JSON.stringify (theShown));
		harness.assert ((homeShown.kind === "markdown") && (homeShown.title === "Fixture Home") && (homeShown.ctMarkdownChars > 100) && homeShown.flElement && homeShown.flTab, "pageShown should give the kind, the front matter, the Markdown, the page element and the tab: " + JSON.stringify (homeShown));
		harness.assert ((await getLog (theApp, "pageLoaded")).some (function (item) {
			return ((item.url === theServer.urlHome) && (item.flFromHistory === false));
			}), "pageLoaded should have fired for the home page.");

		await harness.scrollPage (theApp, 40);
		await harness.openUrl (theApp, "/2026/11/02/welcome.md", {text: "welcome-aboard-marker"});
		const urlWelcome = theOrigin + "/2026/11/02/welcome.md";
		harness.assert ((await getLog (theApp, "pageWillUnload")).some (function (item) {
			return ((item.url === theServer.urlHome) && (item.urlNext === urlWelcome) && (item.scrollY === 40));
			}), "pageWillUnload should say the page being left, the one coming and the scroll position: " + JSON.stringify (await getLog (theApp, "pageWillUnload")));
		harness.assert ((await getLog (theApp, "pageShown")).some (function (item) {
			return ((item.url === urlWelcome) && (item.title === "Welcome aboard"));
			}), "pageShown should have fired for the welcome page.");

		await harness.evaluate (theApp, function (theUrl) {
			bonbon.loadUrl (theUrl, {newTab: true});
			}, theOrigin + "/about.md");
		await harness.waitForPage (theApp, {url: "/about.md", text: "This site exists"});
		harness.assert ((await harness.getState (theApp)).ctTabs === 2, "bonbon.loadUrl with newTab should open a second tab.");
		harness.assert ((await getLog (theApp, "tabSwitched")).some (function (item) {
			return ((item.ixTab === 1) && (item.urlBefore === urlWelcome));
			}), "tabSwitched should have fired: " + JSON.stringify (await getLog (theApp, "tabSwitched")));
		harness.assert ((await getLog (theApp, "tabsChanged")).some (function (item) {
			return (item.ctTabs === 2);
			}), "tabsChanged should have fired with two tabs.");
		await harness.evaluate (theApp, function () {
			bonbon.closeTab ();
			});
		harness.assert ((await getLog (theApp, "tabClosed")).some (function (item) {
			return (item.url.endsWith ("/about.md"));
			}), "tabClosed should have fired for the tab that closed.");
		harness.assert ((await harness.getState (theApp)).url === urlWelcome, "closing the second tab should show the first again.");

		await thePage.hover (".divPage a:not(.aHeadingLink)");
		harness.assert ((await waitForLog (theApp, "linkHover", 1)) [0].href !== null, "linkHover should give the link.");
		await thePage.hover (".inputAddress");
		harness.assert ((await getLog (theApp, "linkHover")).pop ().href === null, "linkHover should give null when the mouse leaves the link.");

		const nameOther = await harness.evaluate (theApp, function () {
			return (theStylesheets.find (function (item) {
				return (item.name !== bonbon.getStylesheetName ());
				}).name);
			});
		await harness.evaluate (theApp, function (theName) {
			switchStylesheet (theName);
			}, nameOther);
		harness.assert ((await waitForLog (theApp, "stylesheetChanged", 1)) [0].name === nameOther, "stylesheetChanged should name the new stylesheet.");
		await theApp.page.click (".buttonStylesheets"); //12/5/26 by CC -- the panel opens: the pills are in it, and it hasn't been placed yet
		const thePanelShown = (await waitForLog (theApp, "stylesheetsPanelShown", 1)) [0];
		harness.assert ((thePanelShown.ctPills >= 5) && (thePanelShown.flPlaced === false), "stylesheetsPanelShown should give the panel with its pills, before it's placed: " + JSON.stringify (thePanelShown));
		await harness.pressKey (theApp, "Escape");

		//commands
		const viewItems = await harness.getMenuItems (theApp, "View");
		const countItem = viewItems.find (function (item) {
			return (item.label === "Count Words");
			});
		harness.assert ((countItem !== undefined) && (countItem.accelerator === "CmdOrCtrl+Shift+9"), "the command should be in the View menu with its key: " + JSON.stringify (viewItems));
		harness.assert (viewItems.slice (0, viewItems.indexOf (countItem)).some (function (item) { //12/5/26 by CC -- not the item just before: the app's own features have commands in the View menu too, and they come first
			return (item.type === "separator");
			}), "a line should come before the features' commands in a menu of the app's.");
		const toolItems = await harness.getMenuItems (theApp, "Test Menu"); //12/5/26 by CC -- a menu of the test's own; it was Tools, which a feature of the app (handler-gallery) now has a command in, so it was no longer a menu that isn't there
		harness.assert ((toolItems !== undefined) && (toolItems.length === 1) && (toolItems [0].type === "checkbox") && (toolItems [0].checked === false), "a menu that's named and isn't there should be made: " + JSON.stringify (toolItems));
		harness.assert ((await harness.getMenuItems (theApp, "Window")) !== undefined, "the Window menu should still be there.");
		harness.assert ((await harness.pressAccelerator (theApp, "CmdOrCtrl+Shift+9")) === "Count Words", "the key should belong to the command.");
		await waitForLog (theApp, "command", 1);
		await harness.clickMenuItem (theApp, "Test Menu", "Test Tool");
		await waitForLog (theApp, "command", 2);
		await thePage.waitForTimeout (300); //the menu is built again with the command's new state
		harness.assert ((await harness.getMenuItems (theApp, "Test Menu")) [0].checked === true, "setCommandState should check the item in the menu bar.");
		harness.assert ((await harness.runCommand (theApp, "testfeature.count")) === true, "runCommand should run a command by name.");
		harness.assert ((await harness.runCommand (theApp, "testfeature.nosuch")) === false, "runCommand should answer false for a command nobody registered.");
		harness.assert ((await harness.runCommand (theApp, "testfeature.throws")) === true, "a command that throws shouldn't take the shell down.");
		await thePage.click (".buttonMore");
		await thePage.click (".divMoreMenuItem:text-is('Count Words')");
		harness.assert ((await getLog (theApp, "command")).length === 4, "the command should run from the three-dots menu too.");
		harness.assert (!(await thePage.locator (".divMoreMenu").isVisible ()), "the three-dots menu should close after a command.");
		harness.assert ((await harness.getMenuItems (theApp, "File")).some (function (item) {
			return (item.label === "New Tab");
			}), "the app's own commands should still be in the menu.");

		//the toolbar button
		const theButton = thePage.locator (".divAddressBar .buttonFeature[data-name='testfeature']");
		harness.assert (await theButton.isVisible (), "the feature's button should be in the address bar.");
		harness.assert ((await theButton.getAttribute ("title")) === "Test feature", "the button should have its title.");
		harness.assert (await harness.evaluate (theApp, function () {
			const theButton = document.querySelector (".buttonFeature[data-name='testfeature']"), theSource = document.querySelector (".buttonSource");
			return ((theButton.nextElementSibling === theSource) && (window.getComputedStyle (theButton).fontSize === window.getComputedStyle (theSource).fontSize) && (window.getComputedStyle (theButton, "::before").content !== "none"));
			}), "the button should sit beside the Markdown button, the same size, with its icon drawn.");
		await theButton.click ();
		harness.assert (((await getLog (theApp, "button")).length === 1) && (await theButton.evaluate (function (theElement) {
			return (theElement.classList.contains ("current"));
			})), "a click on the button should reach the feature.");

		//the sidebar: the feature's panel, and the calendar beside it
		harness.assert (await thePage.locator (".divSidebar .divSidebarPanel .divCalendar").isVisible (), "the calendar should be the panel showing on a dated page, as before.");
		harness.assert ((await thePage.locator (".divSidebarSwitcher .spanSidebarSwitch").count ()) >= 2, "with two panels there should be two switches, at least."); //12/5/26 by CC -- the app's own features may have panels
		await thePage.click (".spanSidebarSwitch[data-name='testfeature']");
		harness.assert ((await thePage.locator (".divSidebarPanel[data-name='testfeature'] .divTestPanel").innerText ()).indexOf ("panel for Welcome aboard") !== -1, "the feature's panel should be drawn, with the tab it was given.");
		harness.assert ((await thePage.locator (".divTestPanel").evaluate (function (theElement) {
			return (window.getComputedStyle (theElement).color);
			})) === "rgb(1, 2, 3)", "the feature's stylesheet should apply.");
		harness.assert ((await harness.getPrefs (theApp)).prefs ["sidebar.panel"] === "testfeature", "the panel chosen should be remembered.");
		await thePage.click (".divTestPanel a");
		await harness.waitForPage (theApp, {url: "/about.md", text: "This site exists"});
		harness.assert ((await thePage.locator (".divSidebarPanel[data-name='testfeature']").innerText ()).indexOf ("panel for About this site") !== -1, "the panel the reader chose should be drawn again for the new page.");
		harness.assert ((await thePage.locator (".divSidebarSwitcher .spanSidebarSwitch.current").getAttribute ("data-name")) === "testfeature", "and its switch should be the current one.");
		await thePage.click (".buttonNewTab");
		harness.assert (!(await thePage.locator (".divSidebar").isVisible ()), "with no panel to show, an empty tab, there should be no sidebar.");
		await harness.evaluate (theApp, function () {
			bonbon.closeTab ();
			});

		//prefs
		harness.assert ((await harness.evaluate (theApp, function () {
			return ([bonbon.prefs.get ("testfeature.size"), bonbon.prefs.get ("testfeature.nosuch", "fallback"), bonbon.prefs.get ("testfeature.nosuch")]);
			})).join () === "16,fallback,", "prefs.get should give the registered default, then the one passed.");
		await harness.setPref (theApp, "testfeature.name", "Bull Mancuso");
		const pathPrefs = pathTool.join (dataFolder, "prefs.json");
		harness.assert (JSON.parse (fs.readFileSync (pathPrefs).toString ()).prefs ["testfeature.name"] === "Bull Mancuso", "the pref should be in prefs.json in the data folder.");
		harness.assert ((await getLog (theApp, "prefChanged")).some (function (item) {
			return ((item.key === "testfeature.name") && (item.value === "Bull Mancuso") && (item.site === undefined));
			}), "prefs.onChange should have fired.");
		await harness.evaluate (theApp, function (theUrl) {
			return (bonbon.prefs.setForSite (theUrl, "testfeature.zoom", 1.25));
			}, urlWelcome);
		harness.assert ((await harness.evaluate (theApp, function (theOrigin) {
			return ([bonbon.prefs.getForSite (theOrigin + "/about.md", "testfeature.zoom"), bonbon.prefs.getForSite ("https://example.com/", "testfeature.zoom", 1)]);
			}, theOrigin)).join () === "1.25,1", "a pref kept for a site should be the same on its other pages, and not on another site.");
		harness.assert (JSON.parse (fs.readFileSync (pathPrefs).toString ()).sites [theOrigin] ["testfeature.zoom"] === 1.25, "the site's pref should be in prefs.json, under the site's origin.");
		harness.assert ((await harness.evaluate (theApp, function () {
			return (localStorage.getItem ("testfeature.name"));
			})) === null, "prefs aren't kept in localStorage.");

		//the Preferences panel
		harness.assert ((await harness.getMenuItems (theApp, "BonBon")).some (function (item) {
			return ((item.label === "Preferences...") && (item.accelerator === "CmdOrCtrl+,"));
			}), "Preferences... should be in the app's menu, with its key.");
		await harness.pressAccelerator (theApp, "CmdOrCtrl+,");
		await thePage.waitForSelector (".divPrefsPanel");
		const theSections = await thePage.locator (".divPrefsSectionTitle").allInnerTexts ();
		harness.assert ((theSections [0].toLowerCase () === "general") && (theSections.filter (function (item) { //12/5/26 by CC -- the app's own features have sections too
			return (item.toLowerCase () === "test feature");
			}).length === 1), "the panel should show the preferences by section: " + JSON.stringify (theSections));
		harness.assert ((await thePage.locator (".divPref[data-key='testfeature.flOn'] .labelPref").innerText ()) === "Turn the test on", "the feature's preference should be in the panel.");
		harness.assert ((await thePage.locator (".divPref[data-key='testfeature.flOn'] .divPrefDescription").innerText ()) === "A checkbox the test clicks.", "with its description.");
		harness.assert ((await thePage.inputValue (".inputPref[data-key='testfeature.name']")) === "Bull Mancuso", "the panel should show the pref's value.");
		harness.assert ((await thePage.inputValue (".inputPref[data-key='testfeature.width']")) === "650", "and the default of one that hasn't been set.");
		await thePage.check (".inputPref[data-key='testfeature.flOn']");
		await thePage.selectOption (".inputPref[data-key='testfeature.size']", {label: "Large"});
		await thePage.fill (".inputPref[data-key='testfeature.width']", "800");
		await thePage.fill (".inputPref[data-key='testfeature.name']", "Guy Kawasaki");
		await thePage.press (".inputPref[data-key='testfeature.name']", "Tab");
		var thePrefs = (await harness.getPrefs (theApp)).prefs;
		harness.assert ((thePrefs ["testfeature.flOn"] === true) && (thePrefs ["testfeature.size"] === 20) && (thePrefs ["testfeature.width"] === 800) && (thePrefs ["testfeature.name"] === "Guy Kawasaki"), "what's set in the panel should be in prefs.json, each with its type: " + JSON.stringify (thePrefs));

		harness.assert (await thePage.isChecked (".inputPref[data-key='flBookmarksBar']"), "the bookmarks bar's checkbox should be on, as config.json has it.");
		harness.assert (await thePage.isChecked (".inputPref[data-key='flCalendar']"), "the calendar's checkbox should be on, as the test's config.json has it.");
		harness.assert (!(await thePage.isChecked (".inputPref[data-key='flOpenPdfsInSystemViewer']")), "the PDF checkbox should be off.");
		const chromeHeightBefore = await harness.evaluate (theApp, function () {
			return (document.querySelector (".divChrome").offsetHeight);
			});
		await harness.screenshot (theApp, pathTool.join (folderShots, "scaffold-preferences.png"));
		await thePage.uncheck (".inputPref[data-key='flBookmarksBar']");
		await thePage.uncheck (".inputPref[data-key='flCalendar']");
		harness.assert (!(await thePage.locator (".divBookmarksBar").isVisible ()), "the bookmarks bar should go when its checkbox is turned off.");
		harness.assert ((await harness.evaluate (theApp, function () {
			return (document.querySelector (".divChrome").offsetHeight);
			})) < chromeHeightBefore, "and the chrome should be shorter without it.");
		const theConfig = JSON.parse (fs.readFileSync (pathTool.join (dataFolder, "config.json")).toString ());
		harness.assert ((theConfig.flBookmarksBar === false) && (theConfig.flCalendar === false) && (theConfig.urlHomePage === theServer.urlHome) && (theConfig.maxRedirects === 10), "the two flags should be changed in config.json, and nothing else: " + JSON.stringify (theConfig));
		harness.assert ((await harness.evaluate (theApp, function () {
			return (window.mdBrowser.setConfigValue ("urlHomePage", "http://example.com/"));
			})) === false, "the app should refuse to change any other value in config.json.");
		harness.assert (JSON.parse (fs.readFileSync (pathPrefs).toString ()).prefs.flBookmarksBar === undefined, "a config.json flag shouldn't be copied into prefs.json.");
		await harness.pressKey (theApp, "Escape");
		harness.assert ((await thePage.locator (".divPrefsPanel").count ()) === 0, "Escape should close the panel.");
		harness.assert ((await thePage.locator (".divSidebar .divCalendar").count ()) === 0, "the calendar should be gone when its checkbox is turned off.");
		await thePage.click (".buttonMore");
		await thePage.click (".divMoreMenuItem:text-is('Preferences...')");
		harness.assert (await thePage.locator (".divPrefsPanel .divPrefsBox").isVisible (), "Preferences... in the three-dots menu should open the panel.");
		await thePage.click (".buttonPrefsClose");
		await harness.evaluate (theApp, function () { //12/5/26 by CC -- the app's own panels (the outline) are put away, so the test feature's is the only one
			bonbon.prefs.set ("outline.flOn", false);
			});
		harness.assert ((await thePage.locator (".divSidebarSwitcher").count ()) === 0, "with the calendar off there's one panel, and no switches.");
		harness.assert (await thePage.locator (".divSidebarPanel[data-name='testfeature']").isVisible (), "and the one panel still shows.");

		//the feature's main.js
		const theAnswer = await harness.evaluate (theApp, function () {
			return (bonbon.invoke ("testfeature.add", 2, 3));
			});
		harness.assert ((theAnswer.sum === 5) && (theAnswer.slug === slug) && theAnswer.flWindow && theAnswer.flPageRequests && (theAnswer.urlHome === theServer.urlHome) && (theAnswer.ctCalls === 1), "invoke should reach the feature's main.js, which has its context: " + JSON.stringify (theAnswer));
		harness.assert ((await harness.evaluate (theApp, function () {
			return (bonbon.invoke ("testfeature.later", "soon"));
			})) === "SOON", "a handler can answer with a promise.");
		harness.assert ((await waitForLog (theApp, "fromMain", 1)) [0].sum === 5, "context.send should reach the feature's renderer.");
		harness.assert (JSON.parse (fs.readFileSync (pathTool.join (dataFolder, "features", slug, "calls.json")).toString ()).ct === 1, "writeJson should write in the feature's folder in the data folder.");
		harness.assert (JSON.parse (fs.readFileSync (pathTool.join (dataFolder, "features", slug, "window.json")).toString ()).flWindow === true, "onWindowCreated should have been called with the window.");
		harness.assert ((await harness.evaluate (theApp, function () {
			return (bonbon.invoke ("testfeature.setPref", "from main"));
			})) === "from main", "main.js can set a pref.");
		await thePage.waitForFunction (function () {
			return (bonbon.prefs.get ("testfeature.fromMain") === "from main");
			});
		for (const theChannel of ["mdBrowser.getConfig", "mdBrowser.openDataFolder", "testfeature.nosuch", "otherfeature.add", "add", "testfeature.__proto__"]) {
			const theError = await harness.evaluate (theApp, function (theChannel) {
				return (bonbon.invoke (theChannel).then (function () {
					return (undefined);
					}, function (err) {
						return (err.message);
						}));
				}, theChannel);
			harness.assert (theError !== undefined, "invoke shouldn't reach " + theChannel + ".");
			}

		harness.assert (theApp.pageErrors.length === 0, "the shell shouldn't have thrown: " + theApp.pageErrors.join ("; "));
		const theComplaints = theApp.consoleMessages.filter (function (theMessage) {
			return (/Content Security Policy|Refused to|ERR_FILE_NOT_FOUND/i.test (theMessage));
			});
		harness.assert (theComplaints.length === 0, "nothing should have been refused: " + theComplaints.join ("; "));
		harness.assert (theApp.consoleMessages.some (function (theMessage) {
			return (theMessage.indexOf ("thrown on purpose by the test feature") !== -1);
			}), "a feature's error should be reported in the console.");

		//a second run on the same data folder
		await theApp.page.waitForTimeout (1200); //the tabs are saved a second after they change
		await harness.close (theApp);
		theApp = await harness.launchApp ({server: theServer, dataFolder, featuresFolder: folderFeatures});
		await harness.waitForPage (theApp, {url: "/about.md", text: "This site exists"}); //the tab comes back where it was
		thePrefs = await harness.evaluate (theApp, function () {
			return ({name: bonbon.prefs.get ("testfeature.name"), size: bonbon.prefs.get ("testfeature.size"), flOn: bonbon.prefs.get ("testfeature.flOn"), zoom: bonbon.prefs.getForSite (currentTab ().url, "testfeature.zoom"), flBookmarksBar: bonbon.prefs.get ("flBookmarksBar"), panel: bonbon.prefs.get ("sidebar.panel")});
			});
		harness.assert ((thePrefs.name === "Guy Kawasaki") && (thePrefs.size === 20) && (thePrefs.flOn === true) && (thePrefs.zoom === 1.25) && (thePrefs.flBookmarksBar === false) && (thePrefs.panel === "testfeature"), "the prefs should be remembered in the next run: " + JSON.stringify (thePrefs));
		harness.assert (!(await theApp.page.locator (".divBookmarksBar").isVisible ()), "the bookmarks bar should still be off.");
		harness.assert ((await harness.evaluate (theApp, function () {
			return (bonbon.invoke ("testfeature.add", 1, 1));
			})).ctCalls === 2, "the feature's own file should be remembered too.");
		harness.assert (theApp.pageErrors.length === 0, "the shell shouldn't have thrown in the second run: " + theApp.pageErrors.join ("; "));
		}
	finally {
		await harness.close (theApp);
		await theServer.close ();
		fs.rmSync (folderTemp, {recursive: true, force: true});
		}
	});
