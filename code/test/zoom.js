/*  zoom.js -- 12/5/26 by CC

	The zoom and site-memory features, code/features/zoom and
	code/features/site-memory: the reader changes the size of the
	page's text, and the size and the stylesheet are remembered for
	each site. Run it from the code folder:

		xvfb-run -a node test/zoom.js

	Two sites are needed, so a second fixture server is started beside
	the harness's own; another port is another origin, which is what a
	site is. A pinch is the harness's, a wheel event with ctrlKey made
	in the page, and the touchscreen's two fingers are events made the
	same way; a real trackpad and a real touchscreen aren't here.
	The pictures go in test/output, or where BONBON_TEST_SHOTS says.  */

const fs = require ("fs");
const os = require ("os");
const pathTool = require ("path");
const harness = require ("./harness.js");

const folderShots = (process.env.BONBON_TEST_SHOTS === undefined) ? pathTool.join (__dirname, "output") : process.env.BONBON_TEST_SHOTS;
const keyPercent = "site-memory.percent", keyStylesheet = "site-memory.stylesheet";

function getSitePref (thePrefs, theServer, theKey) { //a site with nothing kept for it isn't in prefs.json at all
	const theTable = thePrefs.sites [theServer.origin];
	return ((theTable === undefined) ? undefined : theTable [theKey]);
	}
function getLook (theApp) { //what the window is drawn with now
	return (harness.evaluate (theApp, function () {
		const thePage = document.querySelector (".divPageColumn > .page"), theSheet = document.querySelector (".linkStylesheet").sheet;
		return ({
			percent: zoomPercent,
			flSettled: zoomTarget === undefined,
			factor: document.documentElement.style.getPropertyValue ("--zoomFactor"),
			cssZoom: thePage.currentCSSZoom,
			name: bonbon.getStylesheetName (),
			hrefSheet: (theSheet === null) ? "" : String (theSheet.href),
			flHidden: document.body.classList.contains ("stylesheetSwitching"),
			scrollY: window.scrollY
			});
		}));
	}
async function waitForLook (theApp, thePercent, theName, theWhat) { //the size, and the stylesheet when one is named, in and seen
	try {
		await theApp.page.waitForFunction (function (theParams) {
			const theSheet = document.querySelector (".linkStylesheet").sheet;
			if ((zoomTarget !== undefined) || (Math.abs (zoomPercent - theParams.percent) > 0.01)) {
				return (false);
				}
			if (theParams.name !== undefined) {
				if ((bonbon.getStylesheetName () !== theParams.name) || document.body.classList.contains ("stylesheetSwitching") || (theSheet === null) || (String (theSheet.href).indexOf ("/" + theParams.name + ".css") === -1)) {
					return (false);
					}
				}
			return (true);
			}, {percent: thePercent, name: theName}, {timeout: 6000});
		}
	catch (err) {
		throw new Error (theWhat + ": wanted " + thePercent + "%" + ((theName === undefined) ? "" : " in " + theName) + ", the window has " + JSON.stringify (await getLook (theApp)) + ".");
		}
	}
async function waitForMenuItem (theApp, theLabel, flEnabled) { //the menu bar is rebuilt a moment after a command's state changes
	for (var i = 0; i < 60; i++) {
		const theItem = (await harness.getMenuItems (theApp, "View")).find (function (item) {
			return (item.label === theLabel);
			});
		if ((theItem !== undefined) && (theItem.enabled === flEnabled)) {
			return;
			}
		await theApp.page.waitForTimeout (50);
		}
	throw new Error (theLabel + " in the View menu should be " + ((flEnabled) ? "enabled." : "disabled."));
	}
function getAnchorPoint (theApp, y) { //the block of the page at that height in the window, marked so it can be found again, and how far down it the height is
	return (harness.evaluate (theApp, function (y) {
		var theBlock;
		document.querySelectorAll (".divPage > *").forEach (function (item) {
			const theRect = item.getBoundingClientRect ();
			if ((theRect.top <= y) && (theRect.bottom > y)) {
				theBlock = item;
				}
			});
		if (theBlock === undefined) {
			return (undefined);
			}
		document.querySelectorAll ("[data-zoom-test]").forEach (function (item) {
			delete item.dataset.zoomTest;
			});
		theBlock.dataset.zoomTest = "anchor";
		const theRect = theBlock.getBoundingClientRect ();
		return ({fraction: (y - theRect.top) / theRect.height, text: theBlock.innerText.substr (0, 30)});
		}, y));
	}
function getAnchorY (theApp, theFraction) { //where that part of the marked block is now
	return (harness.evaluate (theApp, function (theFraction) {
		const theRect = document.querySelector ("[data-zoom-test]").getBoundingClientRect ();
		return (theRect.top + (theFraction * theRect.height));
		}, theFraction));
	}
function clearShownLog (theApp) {
	return (harness.evaluate (theApp, function () {
		window.zoomTestShown = [];
		}));
	}
async function checkShownLog (theApp, urlEnd, thePercent, theName, theWhat) { //every time a page at that address was put in the window, it was at its size before a frame was drawn, and wasn't seen in another site's stylesheet
	const theLog = (await harness.evaluate (theApp, function () {
		return (window.zoomTestShown);
		})).filter (function (item) {
			return ((item.url !== undefined) && item.url.endsWith (urlEnd));
			});
	harness.assert (theLog.length > 0, theWhat + ": the page should have been shown.");
	theLog.forEach (function (item) {
		harness.assert (item.percent === thePercent, theWhat + ": the page was put in the window at " + item.percent + "%, not " + thePercent + "% (" + item.when + ").");
		harness.assert (item.flHidden || (item.hrefSheet.indexOf ("/" + theName + ".css") !== -1), theWhat + ": the page could be seen in " + item.hrefSheet + ", not " + theName + " (" + item.when + ").");
		});
	}
async function chooseStylesheet (theApp, theTitle) { //as the reader does: the A in the address bar, then the pill
	await theApp.page.click (".buttonStylesheets");
	await theApp.page.click (".divStylesheetsPanel.showing .buttonStylesheet:text-is('" + theTitle + "')");
	}

harness.runTest ("zoom", async function () {
	const serverA = await harness.startServer (), serverB = await harness.startServer (); //two sites
	const dataFolder = fs.mkdtempSync (pathTool.join (os.tmpdir (), "bonbon-zoom-test-"));
	const urlLongA = serverA.origin + "/2026/11/09/longread.md", urlLongB = serverB.origin + "/2026/11/09/longread.md";
	var theApp = await harness.launchApp ({server: serverA, dataFolder});
	try {
		await harness.waitForPage (theApp, {text: "Welcome to the BonBon test site"});
		await harness.evaluate (theApp, function () { //what the window looks like each time a page is put in it: at once, and at the next frame
			window.zoomTestShown = [];
			bonbon.on ("pageShown", function (theInfo) {
				function note (theWhen) {
					const theSheet = document.querySelector (".linkStylesheet").sheet;
					window.zoomTestShown.push ({when: theWhen, url: theInfo.url, percent: zoomPercent, hrefSheet: (theSheet === null) ? "" : String (theSheet.href), flHidden: document.body.classList.contains ("stylesheetSwitching")});
					}
				note ("as it was shown");
				requestAnimationFrame (function () {
					note ("at the next frame");
					});
				});
			});

		//the commands are in the View menu, with their keys
		const theItems = await harness.getMenuItems (theApp, "View");
		[["Bigger", "CmdOrCtrl+="], ["Smaller", "CmdOrCtrl+-"], ["Actual Size", "CmdOrCtrl+0"], ["Forget This Site's Settings", undefined]].forEach (function (theWanted) {
			const theItem = theItems.find (function (item) {
				return (item.label === theWanted [0]);
				});
			harness.assert (theItem !== undefined, "the View menu should have " + theWanted [0] + ".");
			harness.assert (theItem.accelerator === theWanted [1], theWanted [0] + "'s key should be " + theWanted [1] + ", not " + theItem.accelerator + ".");
			});
		await waitForMenuItem (theApp, "Forget This Site's Settings", false); //nothing to forget yet

		//Bigger: the page grows, the chrome doesn't
		await harness.openUrl (theApp, urlLongA, {text: "longread-top-marker"});
		function measure () {
			const theParagraph = document.querySelector (".divPage p");
			return ({
				paragraphHeight: theParagraph.getBoundingClientRect ().height,
				lineHeight: parseFloat (getComputedStyle (theParagraph).lineHeight) * theParagraph.currentCSSZoom,
				chromeHeight: document.querySelector (".divChrome").getBoundingClientRect ().height,
				tabHeight: document.querySelector (".divTabs > *").getBoundingClientRect ().height,
				addressWidth: document.querySelector (".inputAddress").getBoundingClientRect ().width,
				chromeZoom: document.querySelector (".divChrome").currentCSSZoom,
				sidebarZoom: document.querySelector (".divSidebar").currentCSSZoom,
				columnTop: document.querySelector (".divPageColumn > .page").getBoundingClientRect ().top
				});
			}
		const before = await harness.evaluate (theApp, measure);
		var theLook = await getLook (theApp);
		harness.assert ((theLook.percent === 100) && (theLook.factor === "") && (theLook.cssZoom === 1), "a page starts at 100%, with nothing set on the root: " + JSON.stringify (theLook));
		harness.assert ((await harness.pressAccelerator (theApp, "CmdOrCtrl+=")) === "Bigger", "CmdOrCtrl+= should be Bigger.");
		await waitForLook (theApp, 110, undefined, "Bigger");
		theLook = await getLook (theApp);
		harness.assert (Math.abs (theLook.cssZoom - 1.1) < 0.001, "the column should be drawn at 1.1, not " + theLook.cssZoom + ".");
		harness.assert (theLook.scrollY === 0, "at the top of the page, Bigger should leave the page at the top.");
		const after = await harness.evaluate (theApp, measure);
		harness.assert (Math.abs ((after.lineHeight / before.lineHeight) - 1.1) < 0.01, "a line of text should be 1.1 times as tall, it's " + (after.lineHeight / before.lineHeight) + " times.");
		["chromeHeight", "tabHeight", "addressWidth", "columnTop"].forEach (function (x) {
			harness.assert (after [x] === before [x], "the chrome shouldn't change: " + x + " was " + before [x] + " and is " + after [x] + ".");
			});
		harness.assert ((after.chromeZoom === 1) && (after.sidebarZoom === 1), "the chrome and the sidebar aren't zoomed.");
		harness.assert ((await theApp.page.textContent (".divZoomBadge.showing")) === "110%", "the badge should say 110%.");
		await harness.screenshot (theApp, pathTool.join (folderShots, "01-02-zoom-bigger.png"));
		await theApp.page.waitForSelector (".divZoomBadge:not(.showing)", {state: "attached", timeout: 4000}); //and it goes
		await theApp.page.waitForFunction (function () {
			return (getComputedStyle (document.querySelector (".divZoomBadge")).opacity === "0");
			}, undefined, {timeout: 4000});
		var thePrefs = await harness.getPrefs (theApp);
		harness.assert (getSitePref (thePrefs, serverA, keyPercent) === 110, "the size should be kept for the site: " + JSON.stringify (thePrefs));
		harness.assert (thePrefs.prefs ["zoom.percent"] === undefined, "the size for every site shouldn't have changed: " + JSON.stringify (thePrefs.prefs));
		await waitForMenuItem (theApp, "Forget This Site's Settings", true);

		//CmdOrCtrl+Plus, Smaller, Actual Size
		await harness.pressKey (theApp, "Control+Shift+Equal"); //a plus, typed
		await waitForLook (theApp, 120, undefined, "Ctrl and plus");
		harness.assert ((await harness.pressAccelerator (theApp, "CmdOrCtrl+-")) === "Smaller", "CmdOrCtrl+- should be Smaller.");
		await waitForLook (theApp, 110, undefined, "Smaller");
		harness.assert ((await harness.pressAccelerator (theApp, "CmdOrCtrl+0")) === "Actual Size", "CmdOrCtrl+0 should be Actual Size.");
		await waitForLook (theApp, 100, undefined, "Actual Size");
		theLook = await getLook (theApp);
		harness.assert (theLook.factor === "", "at 100% nothing is left on the root.");
		thePrefs = await harness.getPrefs (theApp);
		harness.assert (getSitePref (thePrefs, serverA, keyPercent) === 100, "Actual Size is the site's size, 100: " + JSON.stringify (thePrefs.sites));
		harness.assert (thePrefs.prefs ["zoom.percent"] === undefined, "Actual Size on a site doesn't change the size for every site: " + JSON.stringify (thePrefs.prefs));

		//the number pad, which the menu's keys don't match: plus, minus and zero
		await harness.pressKey (theApp, "Control+NumpadAdd");
		await waitForLook (theApp, 110, undefined, "Ctrl and the number pad's plus");
		await harness.pressKey (theApp, "Control+NumpadSubtract");
		await waitForLook (theApp, 100, undefined, "Ctrl and the number pad's minus");
		await harness.pressKey (theApp, "Control+NumpadSubtract");
		await waitForLook (theApp, 90, undefined, "Ctrl and the number pad's minus again");
		await harness.pressKey (theApp, "Control+Shift+Numpad0"); //Playwright's number pad has Num Lock off, where the key is Insert; shifted it's the 0 a real one types
		await waitForLook (theApp, 100, undefined, "Ctrl and the number pad's zero");

		//a pinch: canceled, drawn at the next frame and not before, and the text under the fingers stays put
		await harness.scrollPage (theApp, 1500);
		const yFingers = 430;
		var theAnchor = await getAnchorPoint (theApp, yFingers);
		harness.assert (theAnchor !== undefined, "there should be a paragraph under the fingers.");
		const atOnce = await harness.evaluate (theApp, function (y) {
			var ctPrevented = 0;
			for (var i = 0; i < 4; i++) {
				const theEvent = new WheelEvent ("wheel", {deltaY: -7.5, deltaMode: 0, ctrlKey: true, clientX: 400, clientY: y, bubbles: true, cancelable: true});
				if (!document.elementFromPoint (400, y).dispatchEvent (theEvent)) {
					ctPrevented++;
					}
				}
			return ({ctPrevented, percent: zoomPercent, target: zoomTarget});
			}, yFingers);
		harness.assert (atOnce.ctPrevented === 4, "every pinch event should be canceled, so Chromium doesn't zoom the window.");
		harness.assert (atOnce.percent === 100, "the page isn't laid out again in the middle of the events, it waits for the frame.");
		harness.assert (Math.abs (atOnce.target - (100 * Math.exp (0.3))) < 0.01, "four events of -7.5 should add up to " + (100 * Math.exp (0.3)) + ", not " + atOnce.target + ".");
		await waitForLook (theApp, 135, undefined, "a pinch");
		var yNow = await getAnchorY (theApp, theAnchor.fraction);
		harness.assert (Math.abs (yNow - yFingers) <= 2, "the text under the fingers (" + theAnchor.text + ") should stay at " + yFingers + ", it's at " + yNow + ".");
		harness.assert ((await getLook (theApp)).scrollY > 1500, "the page should have scrolled to keep its place.");
		thePrefs = await harness.getPrefs (theApp);
		harness.assert (getSitePref (thePrefs, serverA, keyPercent) === 135, "when the pinch ends the size is saved, a whole number: " + JSON.stringify (thePrefs.sites));

		//a command holds the text at the top of the view
		const yTop = before.chromeHeight + 1;
		theAnchor = await getAnchorPoint (theApp, yTop);
		if (theAnchor !== undefined) {
			await harness.pressAccelerator (theApp, "CmdOrCtrl+-");
			await waitForLook (theApp, 130, undefined, "Smaller, from 135");
			yNow = await getAnchorY (theApp, theAnchor.fraction);
			harness.assert (Math.abs (yNow - yTop) <= 2, "Smaller should keep the text at the top of the view where it is, it moved " + (yNow - yTop) + " pixels.");
			}

		//the edges: no bigger than 300%, no smaller than 50%, and at 300% the column still fits the window
		for (var i = 0; i < 6; i++) {
			await harness.pinch (theApp, -60.5, {y: yFingers});
			}
		await waitForLook (theApp, 300, undefined, "a pinch past the top of the range");
		const atMax = await harness.evaluate (theApp, function () {
			return ({right: document.querySelector (".divPageColumn > .page").getBoundingClientRect ().right, widthWindow: document.documentElement.clientWidth, widthScroll: document.documentElement.scrollWidth});
			});
		harness.assert ((atMax.right <= atMax.widthWindow + 1) && (atMax.widthScroll <= atMax.widthWindow + 1), "at 300% the text should wrap to the window, not run off its edge: " + JSON.stringify (atMax));
		const theSheets = await harness.evaluate (theApp, function () { //each of the five stylesheets is sized the same way, and none runs off the edge
			return (bonbon.getStylesheets ());
			});
		harness.assert (theSheets.length === 5, "there should be five stylesheets, not " + theSheets.length + ".");
		for (var i = 0; i < theSheets.length; i++) {
			const theName = theSheets [(i + 1) % theSheets.length].name; //Basic, the one that's in, last
			harness.assert (await harness.evaluate (theApp, function (theName) {
				return (bonbon.setStylesheet (theName));
				}, theName), "bonbon.setStylesheet should answer true for " + theName + ".");
			await waitForLook (theApp, 300, theName, "the " + theName + " stylesheet at 300%");
			const inSheet = await harness.evaluate (theApp, function () {
				const theParagraph = document.querySelector (".divPage p"), theHeading = document.querySelector (".divPage h2, .divPage h3");
				return ({zoomParagraph: theParagraph.currentCSSZoom, zoomHeading: theHeading.currentCSSZoom, right: document.querySelector (".divPageColumn > .page").getBoundingClientRect ().right, widthWindow: document.documentElement.clientWidth, widthScroll: document.documentElement.scrollWidth});
				});
			harness.assert ((inSheet.zoomParagraph === 3) && (inSheet.zoomHeading === 3) && (inSheet.right <= inSheet.widthWindow + 1) && (inSheet.widthScroll <= inSheet.widthWindow + 1), "in " + theName + " at 300% the text and headings are three times the size and fit the window: " + JSON.stringify (inSheet));
			}
		harness.assert ((await harness.evaluate (theApp, function () {
			return (bonbon.setStylesheet ("no-such-stylesheet"));
			})) === false, "bonbon.setStylesheet should answer false for a stylesheet that isn't there.");
		harness.assert (getSitePref (await harness.getPrefs (theApp), serverA, keyStylesheet) === undefined, "a stylesheet a feature put in isn't the reader's choice, and isn't kept for the site.");
		for (var i = 0; i < 6; i++) {
			await harness.pinch (theApp, 60.5, {y: yFingers});
			}
		await waitForLook (theApp, 50, undefined, "a pinch past the bottom of the range");
		harness.assert (await harness.pinch (theApp, -100, {y: yFingers}), "Ctrl with the mouse wheel should be canceled too."); //a notch of the wheel
		await waitForLook (theApp, 60, undefined, "a notch of the mouse wheel");
		harness.assert (await harness.pinch (theApp, -20.5, {selector: ".inputAddress"}), "a pinch over the chrome is canceled,");
		await theApp.page.waitForTimeout (500);
		harness.assert ((await getLook (theApp)).percent === 60, "but it doesn't change the page's size.");

		//a pref set from anywhere is in the window at once; pictures and code scale with the text; the source view too
		await harness.evaluate (theApp, function (theParams) {
			return (bonbon.prefs.setForSite (theParams.url, theParams.key, 150));
			}, {url: urlLongA, key: keyPercent});
		await waitForLook (theApp, 150, undefined, "the site's size set in the prefs");
		harness.assert ((await theApp.page.locator (".divZoomBadge.showing").count ()) === 0, "the badge shouldn't go on saying 60% when the size was changed another way.");
		await harness.openUrl (theApp, serverA.origin + "/2026/11/16/formatting.md", {text: "formatting-tour-marker"});
		await waitForLook (theApp, 150, "basic", "another page of the same site");
		const theZooms = await harness.evaluate (theApp, function () {
			return ({img: document.querySelector (".divPage img").currentCSSZoom, pre: document.querySelector (".divPage pre").currentCSSZoom, header: document.querySelector (".divPageHeader").currentCSSZoom});
			});
		harness.assert ((theZooms.img === 1.5) && (theZooms.pre === 1.5) && (theZooms.header === 1.5), "the pictures and the code blocks scale with the text: " + JSON.stringify (theZooms));

		//a table: at 300% it's too wide for the column in every stylesheet, and scrolls inside it; the window doesn't scroll sideways, and the gutter keeps a heading's link icon in the window
		function measureTable () {
			const theTable = document.querySelector (".divPage table"), theColumn = document.querySelector (".divPageColumn > .page"), theLink = document.querySelector (".divPage h2 .aHeadingLink");
			return ({
				flMarked: theTable.classList.contains ("zoomTableWide"),
				display: getComputedStyle (theTable).display,
				tableRight: theTable.getBoundingClientRect ().right,
				tableScrollWidth: theTable.scrollWidth,
				tableClientWidth: theTable.clientWidth,
				tableWidth: theTable.getBoundingClientRect ().width,
				cellsWidth: theTable.rows [0].getBoundingClientRect ().width,
				columnLeft: theColumn.getBoundingClientRect ().left,
				columnRight: theColumn.getBoundingClientRect ().right,
				linkLeft: (theLink === null) ? undefined : theLink.getBoundingClientRect ().left,
				widthWindow: document.documentElement.clientWidth,
				widthScroll: document.documentElement.scrollWidth
				});
			}
		var theTable = await harness.evaluate (theApp, measureTable);
		harness.assert (!theTable.flMarked && (theTable.display === "table") && (theTable.widthScroll <= theTable.widthWindow + 1), "at 150% the table fits and is laid out as the stylesheet says: " + JSON.stringify (theTable));
		harness.assert (Math.abs (theTable.cellsWidth - theTable.tableWidth) <= 2, "a table that fits has rows as wide as it is: " + JSON.stringify (theTable));
		await harness.evaluate (theApp, function (theParams) {
			return (bonbon.prefs.setForSite (theParams.url, theParams.key, 300));
			}, {url: urlLongA, key: keyPercent});
		for (var i = 0; i < theSheets.length; i++) {
			const theName = theSheets [(i + 1) % theSheets.length].name; //Basic last, again
			await harness.evaluate (theApp, function (theName) {
				return (bonbon.setStylesheet (theName));
				}, theName);
			await waitForLook (theApp, 300, theName, "the formatting page in " + theName + " at 300%");
			await theApp.page.waitForFunction (function () { //the frame after the stylesheet is in
				return (document.querySelector (".divPage table").classList.contains ("zoomTableWide"));
				}, undefined, {timeout: 4000}).catch (function () {
					});
			theTable = await harness.evaluate (theApp, measureTable);
			harness.assert (theTable.widthScroll <= theTable.widthWindow + 1, "in " + theName + " at 300% a page with a table shouldn't make the window scroll sideways: " + JSON.stringify (theTable));
			harness.assert (theTable.flMarked && (theTable.tableRight <= theTable.columnRight + 1) && (theTable.tableScrollWidth > theTable.tableClientWidth), "in " + theName + " at 300% the table should stay in the column and scroll inside itself: " + JSON.stringify (theTable));
			harness.assert ((theTable.columnLeft >= 32) && (theTable.widthWindow - theTable.columnRight >= 32), "in " + theName + " at 300% the column should keep a gutter at the window's edges: " + JSON.stringify (theTable));
			harness.assert ((theTable.linkLeft === undefined) || (theTable.linkLeft >= 0), "in " + theName + " at 300% a heading's link icon should be inside the window: " + JSON.stringify (theTable));
			}
		await harness.evaluate (theApp, function () {
			document.querySelector (".divPage table").scrollIntoView ({block: "center"});
			});
		await harness.screenshot (theApp, pathTool.join (folderShots, "01-02-zoom-table-300.png"));
		await harness.evaluate (theApp, function (theParams) {
			window.scrollTo (0, 0);
			return (bonbon.prefs.setForSite (theParams.url, theParams.key, 150));
			}, {url: urlLongA, key: keyPercent});
		await waitForLook (theApp, 150, "basic", "the formatting page at 150% again");
		theTable = await harness.evaluate (theApp, measureTable);
		harness.assert (!theTable.flMarked && (theTable.display === "table"), "with room again the table is the stylesheet's again: " + JSON.stringify (theTable));
		await theApp.page.click (".buttonSource");
		await theApp.page.waitForSelector (".divPage .preSource");
		harness.assert ((await harness.evaluate (theApp, function () {
			return (document.querySelector (".divPage .preSource").currentCSSZoom);
			})) === 1.5, "the Markdown button's source view should be at the page's size.");
		await harness.screenshot (theApp, pathTool.join (folderShots, "01-02-zoom-source.png"));
		await theApp.page.click (".buttonSource");

		//what isn't a Markdown page: a listing is text and is sized; a picture isn't
		await harness.openUrl (theApp, serverA.origin + "/rss.xml", {text: "rss"});
		theLook = await getLook (theApp);
		harness.assert ((theLook.percent === 150) && (theLook.cssZoom === 1.5), "an XML file's listing is text, at the site's size: " + JSON.stringify (theLook));
		await harness.openUrl (theApp, serverA.origin + "/images/harbor.png", {});
		await theApp.page.waitForSelector (".divPage img");
		await waitForLook (theApp, 100, undefined, "a picture in the tab");
		harness.assert ((await getLook (theApp)).factor === "", "a picture is left at its own size.");
		await waitForMenuItem (theApp, "Bigger", false);
		harness.assert ((await harness.runCommand (theApp, "zoom.bigger")) === false, "Bigger does nothing for a picture.");
		harness.assert (await harness.pinch (theApp, -20.5), "a pinch over a picture is still canceled,");
		await theApp.page.waitForTimeout (500);
		harness.assert ((await getLook (theApp)).percent === 100, "and changes nothing.");
		thePrefs = await harness.getPrefs (theApp);
		harness.assert (getSitePref (thePrefs, serverA, keyPercent) === 150, "the site's size is still its size: " + JSON.stringify (thePrefs.sites));

		//another site has the default; its own size and stylesheet are its own
		await clearShownLog (theApp);
		await harness.openUrl (theApp, serverB.origin + "/about.md", {text: "Colophon"});
		await waitForLook (theApp, 100, "basic", "a site with nothing of its own");
		await checkShownLog (theApp, "/about.md", 100, "basic", "going to another site");
		await waitForMenuItem (theApp, "Bigger", true);
		await harness.pressAccelerator (theApp, "CmdOrCtrl+=");
		await harness.pressAccelerator (theApp, "CmdOrCtrl+=");
		await waitForLook (theApp, 120, undefined, "Bigger twice on the second site");
		await chooseStylesheet (theApp, "Book");
		await waitForLook (theApp, 120, "book", "Book chosen on the second site");
		thePrefs = await harness.getPrefs (theApp);
		harness.assert ((getSitePref (thePrefs, serverB, keyPercent) === 120) && (getSitePref (thePrefs, serverB, keyStylesheet) === "book"), "the second site has its size and stylesheet: " + JSON.stringify (thePrefs.sites));
		harness.assert ((getSitePref (thePrefs, serverA, keyPercent) === 150) && (getSitePref (thePrefs, serverA, keyStylesheet) === undefined), "the first site's are as they were: " + JSON.stringify (thePrefs.sites));
		harness.assert (thePrefs.prefs [keyStylesheet] === "basic", "the stylesheet for the other sites is still Basic: " + JSON.stringify (thePrefs.prefs));

		//back to the first site in the same tab, then each in a tab of its own
		await clearShownLog (theApp);
		await harness.openUrl (theApp, urlLongA, {text: "longread-top-marker"});
		await waitForLook (theApp, 150, "basic", "back on the first site");
		await checkShownLog (theApp, "/longread.md", 150, "basic", "back on the first site");
		await harness.evaluate (theApp, function (theUrl) {
			bonbon.loadUrl (theUrl, {newTab: true});
			}, urlLongB);
		await harness.waitForPage (theApp, {url: urlLongB, text: "longread-top-marker"});
		await waitForLook (theApp, 120, "book", "the second site in a new tab");
		const yPlace = await harness.scrollPage (theApp, 1200);
		for (var i = 0; i < 2; i++) {
			await clearShownLog (theApp);
			await harness.evaluate (theApp, function () {
				bonbon.switchToTab (0);
				});
			await waitForLook (theApp, 150, "basic", "the first site's tab in front");
			await checkShownLog (theApp, urlLongA, 150, "basic", "switching to the first site's tab");
			await clearShownLog (theApp);
			await harness.evaluate (theApp, function () {
				bonbon.switchToTab (1);
				});
			await waitForLook (theApp, 120, "book", "the second site's tab in front");
			await checkShownLog (theApp, urlLongB, 120, "book", "switching to the second site's tab");
			harness.assert (Math.abs ((await getLook (theApp)).scrollY - yPlace) <= 1, "the tab should come back at its place in the page, " + yPlace + ", not " + (await getLook (theApp)).scrollY + ".");
			}
		harness.assert ((await harness.evaluate (theApp, function () {
			return (localStorage.getItem ("nameStylesheet"));
			})) === "book", "the shell knows which stylesheet is in.");

		//in a dark stylesheet
		await theApp.page.emulateMedia ({colorScheme: "dark"});
		await harness.pressAccelerator (theApp, "CmdOrCtrl+=");
		await waitForLook (theApp, 130, "book", "Bigger in the dark");
		await harness.screenshot (theApp, pathTool.join (folderShots, "01-02-zoom-dark-book.png"));
		await harness.pressAccelerator (theApp, "CmdOrCtrl+-");
		await waitForLook (theApp, 120, "book", "Smaller in the dark");
		await theApp.page.emulateMedia ({colorScheme: "light"});

		//the Preferences panel: the default size, a range; the checkbox, on; the stylesheet for the other sites
		await harness.evaluate (theApp, function () {
			bonbon.showPreferences ();
			});
		const theControls = await harness.evaluate (theApp, function () {
			const inputPercent = document.querySelector (".inputPref[data-key='zoom.percent']"), inputRemember = document.querySelector (".inputPref[data-key='site-memory.flRemember']"), selectStylesheet = document.querySelector (".inputPref[data-key='site-memory.stylesheet']");
			return ({
				percent: (inputPercent === null) ? undefined : {type: inputPercent.type, min: inputPercent.min, max: inputPercent.max, value: inputPercent.value},
				remember: (inputRemember === null) ? undefined : {type: inputRemember.type, checked: inputRemember.checked, label: document.querySelector (".divPref[data-key='site-memory.flRemember'] .labelPref").textContent},
				stylesheet: (selectStylesheet === null) ? undefined : {value: selectStylesheet.value, ctOptions: selectStylesheet.options.length}
				});
			});
		harness.assert ((theControls.percent !== undefined) && (theControls.percent.type === "range") && (theControls.percent.min === "50") && (theControls.percent.max === "300") && (theControls.percent.value === "100"), "Preferences should have the size, a range from 50 to 300, at 100: " + JSON.stringify (theControls.percent));
		harness.assert ((theControls.remember !== undefined) && (theControls.remember.type === "checkbox") && theControls.remember.checked && (theControls.remember.label === "Remember size and stylesheet for each site"), "Preferences should have the checkbox, on: " + JSON.stringify (theControls.remember));
		harness.assert ((theControls.stylesheet !== undefined) && (theControls.stylesheet.value === "basic") && (theControls.stylesheet.ctOptions === 5), "Preferences should have the stylesheet for the other sites, Basic of five: " + JSON.stringify (theControls.stylesheet));
		await harness.evaluate (theApp, function () {
			document.querySelector (".divPrefsBody").scrollTop = document.querySelector (".divPref[data-key='zoom.percent']").offsetTop - 60;
			});
		await harness.screenshot (theApp, pathTool.join (folderShots, "01-02-zoom-preferences.png"));
		await harness.evaluate (theApp, function () { //the reader drags the range to 130
			const inputPercent = document.querySelector (".inputPref[data-key='zoom.percent']");
			inputPercent.value = "130";
			inputPercent.dispatchEvent (new Event ("input", {bubbles: true}));
			});
		await theApp.page.waitForTimeout (200);
		thePrefs = await harness.getPrefs (theApp);
		harness.assert (thePrefs.prefs ["zoom.percent"] === 130, "the range sets the size for every site: " + JSON.stringify (thePrefs.prefs));
		harness.assert ((await getLook (theApp)).percent === 120, "a site with a size of its own keeps it when the default changes.");
		await theApp.page.click (".inputPref[data-key='site-memory.flRemember']"); //off: one size and one stylesheet everywhere
		await waitForLook (theApp, 130, "basic", "with remembering off");
		thePrefs = await harness.getPrefs (theApp);
		harness.assert ((thePrefs.prefs ["site-memory.flRemember"] === false) && (getSitePref (thePrefs, serverB, keyPercent) === 120), "turning it off keeps what the sites had: " + JSON.stringify (thePrefs));
		await theApp.page.click (".inputPref[data-key='site-memory.flRemember']"); //and on again
		await waitForLook (theApp, 120, "book", "with remembering on again");
		await harness.evaluate (theApp, function () {
			bonbon.hidePreferences ();
			});

		//Actual Size is 100%, not the reader's default, which is 130 now; the default is what Forget This Site's Settings gives
		harness.assert ((await harness.pressAccelerator (theApp, "CmdOrCtrl+0")) === "Actual Size", "CmdOrCtrl+0 should be Actual Size.");
		await waitForLook (theApp, 100, "book", "Actual Size with a default of 130");
		harness.assert ((await theApp.page.textContent (".divZoomBadge.showing")) === "100%", "the badge should say 100%.");
		thePrefs = await harness.getPrefs (theApp);
		harness.assert ((getSitePref (thePrefs, serverB, keyPercent) === 100) && (thePrefs.prefs ["zoom.percent"] === 130), "Actual Size is 100 for the site and leaves the default alone: " + JSON.stringify (thePrefs));

		//Forget This Site's Settings
		await harness.clickMenuItem (theApp, "View", "Forget This Site's Settings");
		await waitForLook (theApp, 130, "basic", "the site forgotten");
		thePrefs = await harness.getPrefs (theApp);
		harness.assert ((getSitePref (thePrefs, serverB, keyPercent) === undefined) && (getSitePref (thePrefs, serverB, keyStylesheet) === undefined), "the second site should have nothing of its own: " + JSON.stringify (thePrefs.sites));
		harness.assert (getSitePref (thePrefs, serverA, keyPercent) === 150, "the first site isn't forgotten: " + JSON.stringify (thePrefs.sites));
		await waitForMenuItem (theApp, "Forget This Site's Settings", false);

		//two fingers on a touchscreen: half again as far apart, half again as big
		const flTouchPrevented = await harness.evaluate (theApp, function () {
			function touch (theType, x1, x2) {
				const theEvent = new Event (theType, {bubbles: true, cancelable: true});
				Object.defineProperty (theEvent, "touches", {value: [{clientX: x1, clientY: 400}, {clientX: x2, clientY: 400}]});
				return (!document.querySelector (".divPage").dispatchEvent (theEvent));
				}
			touch ("touchstart", 400, 500);
			const flPrevented = touch ("touchmove", 380, 500) && touch ("touchmove", 350, 500);
			const theEnd = new Event ("touchend", {bubbles: true});
			Object.defineProperty (theEnd, "touches", {value: []});
			document.querySelector (".divPage").dispatchEvent (theEnd);
			return (flPrevented);
			});
		harness.assert (flTouchPrevented, "two fingers moving should be canceled, so Chromium doesn't magnify the window.");
		await waitForLook (theApp, 195, undefined, "a pinch on a touchscreen"); //130 times 150 over 100
		thePrefs = await harness.getPrefs (theApp);
		harness.assert (getSitePref (thePrefs, serverB, keyPercent) === 195, "the touchscreen's size is the site's: " + JSON.stringify (thePrefs.sites));

		//an empty tab: nothing to size, nothing broken
		await harness.evaluate (theApp, function () {
			bonbon.newTab ();
			});
		await waitForLook (theApp, 100, "basic", "an empty tab");
		await waitForMenuItem (theApp, "Bigger", false);
		await waitForMenuItem (theApp, "Actual Size", false);
		await waitForMenuItem (theApp, "Forget This Site's Settings", false);
		harness.assert (await harness.pinch (theApp, -20.5), "a pinch in an empty tab is canceled,");
		await harness.pressKey (theApp, "Control+Shift+Equal");
		await theApp.page.waitForTimeout (500);
		theLook = await getLook (theApp);
		harness.assert ((theLook.percent === 100) && (theLook.factor === ""), "and nothing is sized: " + JSON.stringify (theLook));
		harness.assert ((await harness.getPrefs (theApp)).prefs ["zoom.percent"] === 130, "the default is as the reader left it.");
		await harness.evaluate (theApp, function () {
			bonbon.closeTab ();
			});

		harness.assert (theApp.pageErrors.length === 0, "the shell shouldn't have thrown: " + theApp.pageErrors.join ("; "));
		var theComplaints = theApp.consoleMessages.filter (function (theMessage) {
			return ((theMessage.indexOf ("error:") === 0) || (theMessage.indexOf (" failed") !== -1));
			});
		harness.assert (theComplaints.length === 0, "the console shouldn't have complaints: " + theComplaints.join ("; "));

		//the next launch remembers
		await harness.close (theApp);
		theApp = await harness.launchApp ({server: serverA, dataFolder});
		await harness.waitForPage (theApp, {});
		await harness.openUrl (theApp, urlLongA, {text: "longread-top-marker"});
		await waitForLook (theApp, 150, "basic", "the first site, the next time the app starts");
		await harness.openUrl (theApp, urlLongB, {text: "longread-top-marker"});
		await waitForLook (theApp, 195, "basic", "the second site, the next time the app starts");
		harness.assert (theApp.pageErrors.length === 0, "the shell shouldn't have thrown the second time: " + theApp.pageErrors.join ("; "));
		}
	finally {
		await harness.close (theApp);
		await serverA.close ();
		await serverB.close ();
		fs.rmSync (dataFolder, {recursive: true, force: true});
		}
	});
