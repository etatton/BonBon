/*  toc-tree.js -- 12/5/26 by CC

	The Contents panel, features/toc-tree: the site's table of contents
	as an outline in the sidebar. Three runs of the app:

	1. On the fixture site, with the calendar on: the panel is off until
	it's asked for, then it's there beside the calendar; the page you're
	on is marked and the lines above it opened; wedges, clicks,
	Ctrl-click, the arrow keys and Return, the filter box; a feed, a
	picture and an empty tab.

	2. The same data folder again: the lines that were opened are still
	open.

	3. On a site made here in a temporary folder, with an outline of
	more than eight thousand lines, an include node, a line with a
	thousand children, and lines written to make trouble: only what
	shows is in the window, the page you're on is scrolled into view,
	and the outline's text can't become HTML. Then a site with no table
	of contents: no panel.

		xvfb-run -a node test/toc-tree.js  */

const fs = require ("fs");
const os = require ("os");
const pathTool = require ("path");
const harness = require ("./harness.js");

const folderShots = (process.env.BONBON_TEST_SHOTS === undefined) ? pathTool.join (__dirname, "output") : process.env.BONBON_TEST_SHOTS;
const keyOn = "toc-tree.flOn", keyExpanded = "toc-tree.expanded";

function getRows (theApp) { //the lines in the window: [{text, depth, flCurrent, flCursor, wedge}], wedge "open", "closed" or "none"
	return (harness.evaluate (theApp, function () {
		return (Array.from (document.querySelectorAll (".tocTreeScroller .tocTreeRow")).map (function (theRow) {
			const iWedge = theRow.querySelector (".tocTreeWedge");
			return ({
				text: theRow.innerText.trim (),
				depth: Math.round (parseFloat (theRow.style.paddingLeft) / 12),
				flCurrent: theRow.classList.contains ("tocTreeCurrent"),
				flCursor: theRow.classList.contains ("tocTreeCursor"),
				wedge: (iWedge === null) ? "none" : ((iWedge.classList.contains ("fa-caret-down")) ? "open" : ((iWedge.classList.contains ("fa-caret-right")) ? "closed" : "none"))
				});
			}));
		}));
	}
async function getTexts (theApp) {
	return ((await getRows (theApp)).map (function (theRow) {
		return (theRow.text);
		}).join (","));
	}
async function getRow (theApp, theText) { //the first line with these words, or undefined
	return ((await getRows (theApp)).find (function (theRow) {
		return (theRow.text === theText);
		}));
	}
function rowLocator (theApp, theText) { //a Playwright locator for the line with exactly these words
	return (theApp.page.locator (".tocTreeScroller .tocTreeRow").filter ({has: theApp.page.getByText (theText, {exact: true})}).first ());
	}
async function getCursorText (theApp) {
	const theRow = (await getRows (theApp)).find (function (item) {
		return (item.flCursor);
		});
	return ((theRow === undefined) ? undefined : theRow.text);
	}
async function getCurrentText (theApp) {
	const theRow = (await getRows (theApp)).find (function (item) {
		return (item.flCurrent);
		});
	return ((theRow === undefined) ? undefined : theRow.text);
	}
async function getExpandedPref (theApp) {
	const theSites = (await harness.getPrefs (theApp)).sites;
	const theSite = theSites [theApp.server.origin];
	return (((theSite === undefined) || (theSite [keyExpanded] === undefined)) ? [] : theSite [keyExpanded]);
	}
function isTreeFocused (theApp) {
	return (harness.evaluate (theApp, function () {
		return ((document.activeElement !== null) && document.activeElement.classList.contains ("tocTreeScroller"));
		}));
	}

function makeBigSite () { //a folder with a site in it whose outline is big; answers the folder
	const theFolder = fs.mkdtempSync (pathTool.join (os.tmpdir (), "bonbon-toc-tree-"));
	function writeFile (relPath, theText) {
		const f = pathTool.join (theFolder, relPath);
		fs.mkdirSync (pathTool.dirname (f), {recursive: true});
		fs.writeFileSync (f, theText);
		}
	function twoDigits (n) {
		return ((n < 10) ? "0" + n : String (n));
		}
	const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
	var s = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<opml version=\"2.0\">\n\t<head><title>The big site</title></head>\n\t<body>\n";
	s += "\t\t<outline text=\"Home\" url=\"[%origin%]/index.md\"/>\n";
	for (var year = 2005; year <= 2026; year++) { //22 years of 12 months of 28 days: 7392 days
		s += "\t\t<outline text=\"" + year + "\" name=\"" + year + "\">\n";
		for (var month = 1; month <= 12; month++) {
			s += "\t\t\t<outline text=\"" + monthNames [month - 1] + "\" name=\"" + twoDigits (month) + "\">\n";
			for (var day = 1; day <= 28; day++) {
				s += "\t\t\t\t<outline text=\"" + day + "\" name=\"" + twoDigits (day) + "\" url=\"[%origin%]/" + year + "/" + twoDigits (month) + "/" + twoDigits (day) + "/post.md\"/>\n";
				}
			s += "\t\t\t\t</outline>\n";
			}
		s += "\t\t\t</outline>\n";
		}
	s += "\t\t<outline text=\"Archive\">\n";
	for (var i = 1; i <= 1000; i++) {
		s += "\t\t\t<outline text=\"Story " + i + "\" url=\"[%origin%]/archive/story" + i + ".md\"/>\n";
		}
	s += "\t\t\t</outline>\n";
	s += "\t\t<outline text=\"Docs\" type=\"include\" url=\"[%origin%]/docs/.well-known/toc.opml\"/>\n";
	s += "\t\t<outline text=\"Trouble\">\n";
	s += "\t\t\t<outline text=\"&lt;img src=&quot;/x.png&quot; onerror=&quot;window.tocTreeHacked = true&quot;&gt;Pwned &lt;b&gt;bold&lt;/b&gt;\" url=\"[%origin%]/index.md#trouble\"/>\n";
	s += "\t\t\t<outline text=\"Script address\" url=\"javascript:window.tocTreeHacked = true\"/>\n";
	s += "\t\t\t<outline text=\"Twin\"/>\n";
	s += "\t\t\t<outline text=\"Twin\"><outline text=\"Under the second twin\"/></outline>\n";
	s += "\t\t\t<outline/>\n";
	s += "\t\t\t<outline text=\"AT&amp;amp;T &lt;b&gt;bold&lt;/b&gt; &amp;lt;i&amp;gt;\"/>\n"; //an outliner's text is HTML: the ampersand is an entity in it, and so is a < that's meant to be read
	s += "\t\t\t<outline text=\"a &lt; b &gt; c\"/>\n"; //and this isn't a tag
	s += "\t\t\t</outline>\n";
	s += "\t\t</body>\n\t</opml>\n";
	writeFile (".well-known/toc.opml", s);
	writeFile ("docs/.well-known/toc.opml", "<?xml version=\"1.0\"?>\n<opml version=\"2.0\"><head><title>Docs</title></head><body><outline text=\"Guide\" url=\"guide.md\"/><outline text=\"Reference\"><outline text=\"Commands\" url=\"[%origin%]/docs/commands.md\"/></outline></body></opml>\n");
	writeFile ("index.md", "---\ntitle: The big site\n---\n\nThe home page of a site with a very long table of contents.\n\nbig-home-marker\n");
	writeFile ("2019/07/15/post.md", "---\ntitle: A day in July\n---\n\nSomething was written on this day, and it goes on for a few lines so there's a page to look at beside the outline.\n\nbig-july-marker\n");
	writeFile ("2026/12/28/post.md", "---\ntitle: The last day\n---\n\nThe last line of the calendar.\n\nbig-last-marker\n");
	writeFile ("docs/guide.md", "---\ntitle: The guide\n---\n\nHow to use it.\n\nbig-guide-marker\n");
	writeFile ("archive/story700.md", "---\ntitle: Story 700\n---\n\nA story far down a long list.\n\nbig-story-marker\n");
	return (theFolder);
	}
function makeBareSite () { //a site with a page and no table of contents
	const theFolder = fs.mkdtempSync (pathTool.join (os.tmpdir (), "bonbon-toc-tree-bare-"));
	fs.writeFileSync (pathTool.join (theFolder, "index.md"), "---\ntitle: No contents here\n---\n\nA site without a table of contents.\n\nbare-home-marker\n");
	return (theFolder);
	}

async function testFixtureSite (dataFolder) {
	const theApp = await harness.launchApp ({dataFolder, config: {flCalendar: true}});
	const thePage = theApp.page;
	try {
		await harness.waitForPage (theApp, {text: "Welcome to the BonBon test site"});

		//off until it's asked for
		harness.assert ((await thePage.locator (".tocTreePanel").count ()) === 0, "the panel should be off for a new reader.");
		var theItem = (await harness.getMenuItems (theApp, "View")).find (function (item) {
			return (item.label === "Table of Contents");
			});
		harness.assert ((theItem !== undefined) && (theItem.type === "checkbox") && (theItem.checked === false), "the View menu should have Table of Contents, unchecked.");
		harness.assert ((theItem.accelerator === undefined) || (theItem.accelerator === ""), "the command shouldn't take a key.");
		await harness.evaluate (theApp, function () {
			bonbon.showPreferences ();
			});
		harness.assert ((await thePage.locator (".inputPref[data-key='toc-tree.flOn']").isChecked ()) === false, "the Preferences panel should have the checkbox, off.");
		await harness.evaluate (theApp, function () {
			bonbon.hidePreferences ();
			});

		//turned on from the menu: the outline, beside the calendar
		await harness.clickMenuItem (theApp, "View", "Table of Contents");
		await thePage.waitForSelector (".divSidebarPanel[data-name='toc-tree'] .tocTreePanel");
		harness.assert ((await harness.getPrefs (theApp)).prefs [keyOn] === true, "the menu command should set the pref.");
		theItem = (await harness.getMenuItems (theApp, "View")).find (function (item) {
			return (item.label === "Table of Contents");
			});
		harness.assert (theItem.checked === true, "and the menu item should be checked.");
		harness.assert ((await getTexts (theApp)) === "Home,2026,About", "on the home page the top lines should show, 2026 closed; they were " + (await getTexts (theApp)) + ".");
		harness.assert ((await getCurrentText (theApp)) === "Home", "the home page's line should be marked, found by the Content-Location of the folder's address.");
		harness.assert ((await getRow (theApp, "2026")).wedge === "closed", "2026 should have a wedge pointing right.");
		harness.assert ((await getRow (theApp, "Home")).wedge === "none", "a line with nothing under it should have no wedge.");
		harness.assert (((await thePage.locator (".divSidebarSwitcher .spanSidebarSwitch[data-name='calendar']").count ()) === 1) && ((await thePage.locator (".divSidebarSwitcher .spanSidebarSwitch[data-name='toc-tree']").count ()) === 1), "with the calendar on there should be a switch for each of the two."); //12/5/26 by CC -- it counted two switches in all; the Outline feature has a panel, and a switch, of its own
		harness.assert ((await thePage.locator (".spanSidebarSwitch.current").getAttribute ("data-name")) === "toc-tree", "and the panel asked for by name should be the one in front.");
		await thePage.click (".spanSidebarSwitch[data-name='calendar']");
		harness.assert (await thePage.locator (".divSidebar .divCalendar").isVisible (), "the calendar should still be a click away.");
		harness.assert ((await thePage.locator (".tocTreePanel").count ()) === 0, "one panel at a time.");
		await thePage.click (".spanSidebarSwitch[data-name='toc-tree']");
		await thePage.waitForSelector (".tocTreePanel");

		//a page inside the outline: marked, the lines above it opened
		await harness.openUrl (theApp, "/2026/11/09/longread.md", {text: "longread-top-marker"});
		harness.assert ((await getTexts (theApp)) === "Home,2026,November,2,9,16,23,December,About", "the lines above the page should be open, and only those; the lines were " + (await getTexts (theApp)) + ".");
		harness.assert ((await getCurrentText (theApp)) === "9", "the page's own line should be the one marked.");
		harness.assert ((await getRow (theApp, "9")).depth === 2, "a day should be indented two levels.");
		harness.assert ((await getExpandedPref (theApp)).length === 0, "lines opened to show where you are aren't remembered.");
		await harness.screenshot (theApp, pathTool.join (folderShots, "08-toc-tree-panel.png"));

		//the wedges
		await rowLocator (theApp, "December").locator (".tocTreeWedge").click ();
		harness.assert ((await getTexts (theApp)) === "Home,2026,November,2,9,16,23,December,1,About", "the wedge should open December; the lines were " + (await getTexts (theApp)) + ".");
		harness.assert ((await getExpandedPref (theApp)).join (",") === "2026/12", "the line opened should be remembered for the site, by its path; it was " + JSON.stringify (await getExpandedPref (theApp)) + ".");
		await rowLocator (theApp, "November").locator (".tocTreeWedge").click ();
		harness.assert ((await getTexts (theApp)) === "Home,2026,November,December,1,About", "the wedge should close November, though the page is in it.");
		await harness.evaluate (theApp, function () {
			bonbon.redrawPage ();
			});
		harness.assert ((await getTexts (theApp)) === "Home,2026,November,December,1,About", "and it should stay closed when the same page is drawn again.");
		harness.assert ((await getState (theApp)).url.endsWith ("/2026/11/09/longread.md"), "opening and closing lines shouldn't go anywhere.");
		await rowLocator (theApp, "November").locator (".tocTreeWedge").click ();

		//a click goes to the page; Ctrl-click opens a tab
		await rowLocator (theApp, "16").click ();
		await harness.waitForPage (theApp, {url: "/2026/11/16/formatting.md"});
		await thePage.waitForFunction (function () {
			const theRow = document.querySelector (".tocTreeRow.tocTreeCurrent");
			return ((theRow !== null) && (theRow.innerText.trim () === "16"));
			});
		harness.assert ((await getState (theApp)).ctTabs === 1, "a plain click should load in this tab.");
		await rowLocator (theApp, "About").click ({modifiers: ["Control"]});
		await thePage.waitForFunction (function () {
			return (bonbon.getTabs ().length === 2);
			});
		var theState = await getState (theApp);
		harness.assert ((theState.ixCurrentTab === 0) && theState.url.endsWith ("/2026/11/16/formatting.md"), "a Ctrl-click should open the line in a new tab and leave this one where it was; the state was " + JSON.stringify ({ix: theState.ixCurrentTab, url: theState.url, ct: theState.ctTabs}) + ".");
		await thePage.waitForFunction (function () {
			return ((bonbon.getTabs () [1].url !== undefined) && bonbon.getTabs () [1].url.endsWith ("/about.md"));
			});
		await harness.evaluate (theApp, function () {
			bonbon.closeTab (1);
			});

		//a line with no page opens and closes when it's clicked
		await rowLocator (theApp, "December").locator (".tocTreeText").click ();
		harness.assert ((await getRow (theApp, "December")).wedge === "closed", "a click on a line with no page should close it.");
		harness.assert ((await getExpandedPref (theApp)).indexOf ("2026/12") === -1, "and that should be remembered too.");
		harness.assert ((await getState (theApp)).url.endsWith ("/2026/11/16/formatting.md"), "and go nowhere.");

		//the keys
		harness.assert (await isTreeFocused (theApp), "a click in the tree should give it the keyboard.");
		harness.assert ((await getCursorText (theApp)) === "December", "the line clicked should be the cursor.");
		await harness.pressKey (theApp, "ArrowUp");
		harness.assert ((await getCursorText (theApp)) === "23", "up should move to the line above.");
		await harness.pressKey (theApp, "ArrowDown");
		await harness.pressKey (theApp, "ArrowRight");
		harness.assert ((await getRow (theApp, "December")).wedge === "open", "right should open a closed line.");
		harness.assert ((await getExpandedPref (theApp)).indexOf ("2026/12") !== -1, "and the keyboard's opening is remembered as a click's is.");
		await harness.pressKey (theApp, "ArrowRight");
		harness.assert ((await getCursorText (theApp)) === "1", "right on an open line should move to its first child.");
		await harness.pressKey (theApp, "ArrowLeft");
		harness.assert ((await getCursorText (theApp)) === "December", "left on a line with nothing to close should move to its parent.");
		await harness.pressKey (theApp, "ArrowLeft");
		harness.assert ((await getRow (theApp, "December")).wedge === "closed", "left should close an open line.");
		await harness.pressKey (theApp, "ArrowRight");
		await harness.pressKey (theApp, "ArrowDown");
		const scrollBefore = (await getState (theApp)).scrollY;
		await harness.pressKey (theApp, "End");
		harness.assert ((await getCursorText (theApp)) === "About", "End should go to the last line.");
		await harness.pressKey (theApp, "Home");
		harness.assert ((await getCursorText (theApp)) === "Home", "Home should go to the first.");
		harness.assert ((await getState (theApp)).scrollY === scrollBefore, "the keys shouldn't scroll the page behind.");
		for (var i = 0; i < 8; i++) { //Home, 2026, November, 2, 9, 16, 23, December, 1
			await harness.pressKey (theApp, "ArrowDown");
			}
		harness.assert ((await getCursorText (theApp)) === "1", "eight downs from the top should be December's 1, not " + (await getCursorText (theApp)) + ".");
		await harness.pressKey (theApp, "Enter");
		await harness.waitForPage (theApp, {url: "/2026/12/01/macros.md"});
		await thePage.waitForFunction (function () {
			const theRow = document.querySelector (".tocTreeRow.tocTreeCurrent");
			return ((theRow !== null) && (theRow.innerText.trim () === "1"));
			});
		harness.assert (await isTreeFocused (theApp), "after Return the tree should still have the keyboard, to go on down the outline.");
		harness.assert ((await getCursorText (theApp)) === "1", "and the cursor should be where it was.");
		await harness.screenshot (theApp, pathTool.join (folderShots, "08-toc-tree-keyboard.png"));

		//the filter
		await thePage.click (".tocTreeFilter");
		await thePage.keyboard.type ("dec");
		harness.assert ((await getTexts (theApp)) === "2026,December", "the filter should leave the lines that match and the lines above them; it left " + (await getTexts (theApp)) + ".");
		await thePage.fill (".tocTreeFilter", "zzz");
		harness.assert ((await getRows (theApp)).length === 0, "a word that's nowhere should leave no lines.");
		harness.assert ((await thePage.locator (".tocTreeNote").innerText ()) === "No lines match.", "and say so.");
		await harness.pressKey (theApp, "ArrowDown"); //nothing to go down into
		harness.assert (theApp.pageErrors.length === 0, "a key with no lines shouldn't throw: " + theApp.pageErrors.join ("; "));
		await thePage.focus (".tocTreeFilter");
		await harness.pressKey (theApp, "Escape");
		harness.assert ((await thePage.inputValue (".tocTreeFilter")) === "", "Esc should empty the box.");
		harness.assert ((await getRows (theApp)).length >= 9, "and the whole tree should be back.");
		await thePage.fill (".tocTreeFilter", "ABOUT");
		harness.assert ((await getTexts (theApp)) === "About", "the filter shouldn't mind capitals.");
		await harness.pressKey (theApp, "ArrowDown");
		harness.assert ((await isTreeFocused (theApp)) && ((await getCursorText (theApp)) === "About"), "down from the box should land on the first line found.");
		await harness.pressKey (theApp, "Enter");
		await harness.waitForPage (theApp, {url: "/about.md", text: "Colophon"});
		harness.assert ((await thePage.inputValue (".tocTreeFilter")) === "ABOUT", "the filter should stay while you go through what it found.");
		await thePage.fill (".tocTreeFilter", "");
		harness.assert ((await getCurrentText (theApp)) === "About", "with the box empty the page you're on should be marked again.");

		//a feed, a picture, an empty tab
		await harness.openUrl (theApp, "/rss.xml", {});
		await thePage.waitForFunction (function () {
			return (currentTab ().kind === "xml");
			});
		harness.assert ((await getCurrentText (theApp)) === undefined, "a feed isn't a line in the outline, so no line is marked.");
		harness.assert ((await getRows (theApp)).length >= 3, "the outline is still the site's, beside a feed.");
		await harness.openUrl (theApp, "/images/harbor.png", {});
		await thePage.waitForFunction (function () {
			return (currentTab ().kind === "image");
			});
		harness.assert ((await getCurrentText (theApp)) === undefined, "nor is a picture.");
		await harness.evaluate (theApp, function () {
			bonbon.newTab ();
			});
		harness.assert (!(await thePage.locator (".divSidebar").isVisible ()), "an empty tab should have no sidebar.");
		harness.assert ((await thePage.locator (".tocTreePanel").count ()) === 0, "and no panel.");
		await harness.pressKey (theApp, "ArrowDown");
		await harness.evaluate (theApp, function () {
			bonbon.closeTab ();
			});
		await thePage.waitForSelector (".tocTreePanel");

		//turned off in the Preferences panel
		await harness.evaluate (theApp, function () {
			bonbon.showPreferences ();
			});
		await thePage.click (".inputPref[data-key='toc-tree.flOn']");
		await thePage.waitForFunction (function () {
			return (document.querySelector (".tocTreePanel") === null);
			});
		await thePage.click (".inputPref[data-key='toc-tree.flOn']");
		await thePage.waitForSelector (".tocTreePanel");
		await harness.evaluate (theApp, function () {
			bonbon.hidePreferences ();
			});
		harness.assert (theApp.pageErrors.length === 0, "the shell shouldn't have thrown: " + theApp.pageErrors.join ("; "));
		}
	finally {
		await harness.close (theApp);
		}
	}
function getState (theApp) {
	return (harness.getState (theApp));
	}

async function testRemembered (dataFolder) { //the app again, on the data folder the first run left
	const theApp = await harness.launchApp ({dataFolder, config: {flCalendar: true}});
	try {
		await theApp.page.waitForSelector (".tocTreePanel"); //still on
		var theSites = (await harness.getPrefs (theApp)).sites, originBefore;
		for (var x in theSites) {
			if (theSites [x] [keyExpanded] !== undefined) {
				originBefore = x;
				}
			}
		harness.assert (originBefore !== undefined, "prefs.json should have the open lines of the site of the first run.");
		harness.assert (theSites [originBefore] [keyExpanded].join (",") === "2026/11,2026/12", "and they should be November and December, the two the reader opened; they were " + JSON.stringify (theSites [originBefore] [keyExpanded]) + ".");
		//this run's server is on another port, another site to the prefs; give it the first run's lines, as prefs.json would have them had the port been the same
		await harness.evaluate (theApp, function (theLines) {
			return (bonbon.prefs.setForSite (currentTab ().url, "toc-tree.expanded", theLines));
			}, theSites [originBefore] [keyExpanded]);
		await harness.openUrl (theApp, "/about.md", {text: "Colophon"});
		harness.assert ((await getTexts (theApp)) === "Home,2026,About", "2026 wasn't opened by the reader, so it's closed; the lines were " + (await getTexts (theApp)) + ".");
		await rowLocator (theApp, "2026").locator (".tocTreeWedge").click ();
		harness.assert ((await getTexts (theApp)) === "Home,2026,November,2,9,16,23,December,1,About", "November and December should be open as they were left; the lines were " + (await getTexts (theApp)) + ".");
		}
	finally {
		await harness.close (theApp);
		}
	}

async function testBigSite () {
	const folderBig = makeBigSite (), folderBare = makeBareSite ();
	const theServer = await harness.startServer ({folder: folderBig});
	const bareServer = await harness.startServer ({folder: folderBare});
	const theApp = await harness.launchApp ({server: theServer});
	const thePage = theApp.page;
	try {
		await harness.waitForPage (theApp, {text: "big-home-marker"});
		await harness.setPref (theApp, keyOn, true);
		await thePage.waitForSelector (".tocTreePanel");

		//only what shows is in the window
		var theCounts = await harness.evaluate (theApp, function () {
			return ({ctItems: tocTreeView.index.items.length, ctRows: document.querySelectorAll (".tocTreeRow").length, ctElements: document.querySelectorAll (".tocTreePanel *").length});
			});
		harness.assert (theCounts.ctItems > 8000, "the outline should have more than eight thousand lines, it has " + theCounts.ctItems + ".");
		harness.assert (theCounts.ctRows === 26, "only the top lines should be in the window, 26 of them, not " + theCounts.ctRows + ".");
		const ctMilliseconds = await harness.evaluate (theApp, function () {
			const whenStart = performance.now ();
			for (var i = 0; i < 10; i++) {
				bonbon.refreshSidebar ();
				}
			return ((performance.now () - whenStart) / 10);
			});
		console.log ("toc-tree: the panel is drawn in " + ctMilliseconds.toFixed (1) + " ms with " + theCounts.ctItems + " lines in the outline.");
		harness.assert (ctMilliseconds < 100, "drawing the panel should be quick, it took " + ctMilliseconds.toFixed (1) + " ms.");

		//a page deep in it: opened to, and scrolled into view
		await harness.openUrl (theApp, "/2019/07/15/post.md", {text: "big-july-marker"});
		harness.assert ((await getCurrentText (theApp)) === "15", "the day should be marked.");
		harness.assert ((await getRows (theApp)).length === 26 + 12 + 28, "the year and the month should be open and nothing else.");
		var flInView = await harness.evaluate (theApp, function () {
			const rectRow = document.querySelector (".tocTreeRow.tocTreeCurrent").getBoundingClientRect ();
			const rectScroller = document.querySelector (".tocTreeScroller").getBoundingClientRect ();
			const rectChrome = document.querySelector (".divChrome").getBoundingClientRect ();
			return ((rectRow.top >= rectScroller.top) && (rectRow.bottom <= rectScroller.bottom) && (rectScroller.bottom <= window.innerHeight) && (document.querySelector (".tocTreeFilter").getBoundingClientRect ().top >= rectChrome.bottom) && (document.querySelector (".tocTreeScroller").scrollTop > 0));
			});
		harness.assert (flInView, "the page's line should be scrolled into view, in a tree that scrolls inside the window, under the chrome and above the window's bottom.");
		harness.assert (await harness.evaluate (theApp, function () {
			return (document.documentElement.scrollHeight <= window.innerHeight);
			}), "a tall tree beside a short page shouldn't make the window scroll.");
		harness.assert ((await getState (theApp)).scrollY === 0, "and the page itself shouldn't have been scrolled.");
		await harness.evaluate (theApp, function () { //the stylesheet's dark colors, as its data-theme rule gives them
			document.documentElement.dataset.theme = "dark";
			});
		const theColors = await harness.evaluate (theApp, function () {
			function getLuminance (theColor) { //0 black to 255 white, near enough
				const theParts = theColor.match (/[\d.]+/g).map (Number);
				return ((theParts [0] * 0.299) + (theParts [1] * 0.587) + (theParts [2] * 0.114));
				}
			return ({
				background: getLuminance (getComputedStyle (document.body).backgroundColor),
				text: getLuminance (getComputedStyle (document.querySelector (".tocTreeRow:not(.tocTreeCurrent)")).color),
				current: getLuminance (getComputedStyle (document.querySelector (".tocTreeRow.tocTreeCurrent")).color)
				});
			});
		harness.assert ((theColors.background < 60) && (theColors.text - theColors.background > 90) && (theColors.current > theColors.text), "on a dark stylesheet the lines should be light, and the page's line lighter; the colors were " + JSON.stringify (theColors) + ".");
		await harness.screenshot (theApp, pathTool.join (folderShots, "08-toc-tree-dark.png"));

		//the filter over thousands of lines: the first two hundred
		await thePage.fill (".tocTreeFilter", "15");
		harness.assert ((await thePage.locator (".tocTreeNote").innerText ()) === "The first 200 of 285 lines that match.", "the filter should say how many it left out (264 days, the year 2015 and 20 stories); it said " + (await thePage.locator (".tocTreeNote").innerText ()) + ".");
		theCounts = await harness.evaluate (theApp, function () {
			return ({ctRows: document.querySelectorAll (".tocTreeRow").length});
			});
		harness.assert ((theCounts.ctRows > 200) && (theCounts.ctRows < 450), "and draw the two hundred with the lines above them, not " + theCounts.ctRows + ".");
		await thePage.fill (".tocTreeFilter", "july");
		harness.assert ((await getRows (theApp)).length === 44, "july should be 22 months under 22 years.");
		await rowLocator (theApp, "July").locator (".tocTreeWedge").click (); //a line that was found can be opened
		harness.assert ((await getRows (theApp)).length === 44 + 28, "a line the filter found should open to show what's under it.");
		harness.assert ((await harness.getPrefs (theApp)).sites [theServer.origin] === undefined, "what's opened while filtering isn't remembered.");
		await harness.screenshot (theApp, pathTool.join (folderShots, "08-toc-tree-filter-dark.png"));
		await thePage.fill (".tocTreeFilter", "");

		//dark in each of the app's stylesheets: only Basic names --surface, and the page's line was a white bar in the others
		const nameBefore = await harness.evaluate (theApp, function () {
			return (bonbon.getStylesheetName ());
			});
		const theNames = await harness.evaluate (theApp, function () {
			return (theStylesheets.map (function (item) {
				return (item.name);
				}));
			});
		harness.assert (theNames.length >= 5, "the app should have its five stylesheets, it has " + theNames.join (", ") + ".");
		async function useStylesheet (theName) { //the switch fades the page out, changes the link and fades it in: wait for the new sheet to be the one in use
			const flSwitching = await harness.evaluate (theApp, function (theName) {
				if (bonbon.getStylesheetName () === theName) {
					return (false);
					}
				window.tocTreeTestSheet = linkStylesheet.sheet;
				switchStylesheet (theName);
				return (true);
				}, theName);
			if (flSwitching) {
				await thePage.waitForFunction (function () {
					return ((linkStylesheet.sheet !== null) && (linkStylesheet.sheet !== window.tocTreeTestSheet) && !document.body.classList.contains ("stylesheetSwitching") && (document.querySelector (".tocTreeRow.tocTreeCurrent") !== null));
					});
				}
			}
		function getRowColors (theSelector) { //0 black to 255 white: the page behind, the line's background as it's seen (it may be a tint, laid over what's behind it) and its words
			return (harness.evaluate (theApp, function (theSelector) {
				function getColor (theColor) { //[r, g, b, a] of rgb(), rgba() or color(srgb ...), which is what color-mix computes to
					const theParts = theColor.match (/-?[\d.]+(?:e-?\d+)?/g).map (Number);
					const flFractions = theColor.startsWith ("color(");
					return ([theParts [0] * ((flFractions) ? 255 : 1), theParts [1] * ((flFractions) ? 255 : 1), theParts [2] * ((flFractions) ? 255 : 1), (theParts.length > 3) ? theParts [3] : 1]);
					}
				function getLuminance (theColor) {
					return ((theColor [0] * 0.299) + (theColor [1] * 0.587) + (theColor [2] * 0.114));
					}
				const theRow = document.querySelector (theSelector);
				var theLayers = [];
				for (var theElement = theRow; theElement !== null; theElement = theElement.parentElement) {
					theLayers.unshift (getColor (getComputedStyle (theElement).backgroundColor));
					}
				var theSeen = [255, 255, 255, 1]; //the window is white under it all
				theLayers.forEach (function (theLayer) {
					for (var i = 0; i < 3; i++) {
						theSeen [i] = (theLayer [i] * theLayer [3]) + (theSeen [i] * (1 - theLayer [3]));
						}
					});
				return ({
					page: Math.round (getLuminance (getColor (getComputedStyle (document.body).backgroundColor))),
					background: Math.round (getLuminance (theSeen)),
					text: Math.round (getLuminance (getColor (getComputedStyle (theRow).color)))
					});
				}, theSelector));
			}
		for (var ixName = 0; ixName < theNames.length; ixName++) {
			await useStylesheet (theNames [ixName]);
			var rowColors = await getRowColors (".tocTreeRow.tocTreeCurrent");
			harness.assert ((rowColors.page < 60) && (rowColors.background < 90) && (rowColors.text - rowColors.background > 100), "in " + theNames [ixName] + ", dark, the page's line should be light words on a dark bar; the colors were " + JSON.stringify (rowColors) + ".");
			harness.assert (rowColors.background > rowColors.page, "in " + theNames [ixName] + ", dark, the page's line should still stand out from the page; the colors were " + JSON.stringify (rowColors) + ".");
			await rowLocator (theApp, "16").hover (); //the line under the page's, so the tree stays where it is
			rowColors = await getRowColors (".tocTreeRow:not(.tocTreeCurrent):hover");
			harness.assert ((rowColors.background < 90) && (rowColors.text - rowColors.background > 60), "in " + theNames [ixName] + ", dark, the line under the mouse should be dark too; the colors were " + JSON.stringify (rowColors) + ".");
			if ((theNames [ixName] !== nameBefore) && (ixName < 2)) { //one picture of a stylesheet that isn't Basic
				await harness.screenshot (theApp, pathTool.join (folderShots, "08-toc-tree-dark-" + theNames [ixName].toLowerCase () + ".png"));
				}
			await thePage.mouse.move (0, 0);
			}
		await harness.evaluate (theApp, function () {
			delete document.documentElement.dataset.theme;
			});
		for (var ixName = 0; ixName < theNames.length; ixName++) { //and light: dark words, a bar a little darker than the page
			await useStylesheet (theNames [ixName]);
			var rowColors = await getRowColors (".tocTreeRow.tocTreeCurrent");
			if (rowColors.page < 60) { //12/6/26 by CC -- a stylesheet with no light side (Arcade, a neon sign) is dark here too: light words on a dark bar, as above
				harness.assert ((rowColors.background < 90) && (rowColors.text - rowColors.background > 100) && (rowColors.background > rowColors.page), "in " + theNames [ixName] + ", which is always dark, the page's line should be light words on a dark bar that stands out; the colors were " + JSON.stringify (rowColors) + ".");
				}
			else {
				harness.assert ((rowColors.page > 200) && (rowColors.background > 190) && (rowColors.background < rowColors.page) && (rowColors.background - rowColors.text > 100), "in " + theNames [ixName] + ", light, the page's line should be dark words on a light bar; the colors were " + JSON.stringify (rowColors) + ".");
				}
			}
		await useStylesheet (nameBefore);
		await thePage.mouse.move (0, 0);

		//a line with a thousand children: three hundred at a time
		await rowLocator (theApp, "Archive").locator (".tocTreeWedge").click ();
		harness.assert ((await thePage.locator (".tocTreeRow.tocTreeMore").innerText ()) === "700 more lines...", "a long line should show its first 300 children and say how many more.");
		await thePage.locator (".tocTreeRow.tocTreeMore").click ();
		harness.assert ((await thePage.locator (".tocTreeRow.tocTreeMore").innerText ()) === "400 more lines...", "a click on it should show the next 300.");
		harness.assert ((await getRow (theApp, "Story 600")) !== undefined, "Story 600 should be in the window now.");
		harness.assert ((await getRow (theApp, "Story 601")) === undefined, "and Story 601 not yet.");
		await harness.openUrl (theApp, "/archive/story700.md", {text: "big-story-marker"}); //the page you're on is past the first 300
		harness.assert ((await getCurrentText (theApp)) === "Story 700", "a page far down a long line should still be marked.");
		harness.assert ((await getRow (theApp, "Story 1000")) === undefined, "without drawing the whole thousand.");

		//the include node, and what's relative under it
		await harness.openUrl (theApp, "/docs/guide.md", {text: "big-guide-marker"});
		harness.assert ((await getCurrentText (theApp)) === "Guide", "a page of the included outline should be found under the include node.");
		harness.assert ((await getRow (theApp, "Docs")).wedge === "open", "the include node is a line that opens.");
		harness.assert ((await rowLocator (theApp, "Docs").locator ("a").count ()) === 0, "and it has no page of its own.");

		//lines written to make trouble
		await rowLocator (theApp, "Trouble").locator (".tocTreeWedge").click ();
		const theTrouble = await harness.evaluate (theApp, function () {
			const theRows = Array.from (document.querySelectorAll (".tocTreeRow")).filter (function (theRow) {
				return ((theRow.tocTreeItem !== undefined) && (theRow.tocTreeItem.parent !== undefined) && (theRow.tocTreeItem.parent.text === "Trouble"));
				});
			return ({
				texts: theRows.map (function (theRow) {
					return (theRow.innerText.trim ());
					}),
				ids: theRows.map (function (theRow) {
					return (theRow.tocTreeItem.id);
					}),
				ctLinks: theRows.filter (function (theRow) {
					return (theRow.querySelector ("a") !== null);
					}).length,
				ctNotText: document.querySelectorAll (".tocTreePanel img, .tocTreePanel b, .tocTreePanel script").length,
				hrefs: Array.from (document.querySelectorAll (".tocTreePanel a")).filter (function (theLink) {
					return (!/^https?:/.test (theLink.href));
					}).length,
				flHacked: window.tocTreeHacked
				});
			});
		harness.assert (theTrouble.texts.join ("|") === "Pwned bold|Script address|Twin|Twin|(no text)|AT&T bold <i>|a < b > c", "HTML in a line's text should be dropped, the words kept, the entities read and a < that isn't a tag left alone; the lines were " + theTrouble.texts.join ("|") + ".");
		harness.assert (theTrouble.ctNotText === 0, "nothing in the outline's text should become an element.");
		harness.assert ((theTrouble.ctLinks === 1) && (theTrouble.hrefs === 0), "a javascript: address shouldn't become a link.");
		harness.assert (theTrouble.flHacked === undefined, "and nothing of the outline's should have run.");
		harness.assert (theTrouble.ids [2] !== theTrouble.ids [3], "two lines with one name should have ids of their own, " + theTrouble.ids [2] + " and " + theTrouble.ids [3] + ".");
		await rowLocator (theApp, "Script address").click (); //a click on a line with no page and nothing under it does nothing
		await thePage.locator (".tocTreeRow").filter ({hasText: "Twin"}).nth (1).locator (".tocTreeWedge").click ();
		harness.assert ((await getRow (theApp, "Under the second twin")) !== undefined, "the second twin should open.");
		harness.assert ((await harness.getPrefs (theApp)).sites [theServer.origin] [keyExpanded].indexOf ("Trouble/Twin~2") !== -1, "and be remembered as the second.");
		harness.assert ((await getState (theApp)).url.endsWith ("/docs/guide.md"), "none of that should have gone anywhere.");

		//a site with no table of contents
		await harness.openUrl (theApp, bareServer.urlHome, {text: "bare-home-marker"});
		harness.assert ((await thePage.locator (".tocTreePanel").count ()) === 0, "a site with no table of contents should have no panel.");
		harness.assert (!(await thePage.locator (".divSidebar").isVisible ()), "and no sidebar.");
		await harness.evaluate (theApp, function () {
			bonbon.goBack ();
			});
		await harness.waitForPage (theApp, {text: "big-guide-marker"});
		harness.assert ((await getCurrentText (theApp)) === "Guide", "back on the site that has one, the panel should be back.");
		harness.assert (theApp.pageErrors.length === 0, "the shell shouldn't have thrown: " + theApp.pageErrors.join ("; "));
		}
	finally {
		await harness.close (theApp);
		await theServer.close ();
		await bareServer.close ();
		fs.rmSync (folderBig, {recursive: true, force: true});
		fs.rmSync (folderBare, {recursive: true, force: true});
		}
	}

harness.runTest ("toc-tree", async function () {
	const dataFolder = fs.mkdtempSync (pathTool.join (os.tmpdir (), "bonbon-toc-tree-data-"));
	try {
		await testFixtureSite (dataFolder);
		await testRemembered (dataFolder);
		await testBigSite ();
		}
	finally {
		fs.rmSync (dataFolder, {recursive: true, force: true});
		}
	});
