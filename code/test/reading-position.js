/*  reading-position.js -- 12/5/26 by CC

	The reading-position feature, code/features/reading-position: a page
	opens where the reader stopped, and an empty tab lists what isn't
	finished. The site is a copy of the fixtures in a temporary folder,
	so one of its pages can be edited between two readings. It checks:

	* the place is noted as the reader scrolls, and is in positions.json;
	* a typed address and a clicked link open the page there; a link to
	  a place in the page (#name) wins; back opens at the top as it did;
	* the place is the same words at the top of the window after the
	  window is narrowed and the stylesheet changed, and after the page
	  was edited so the block is further down;
	* a page read to its end is finished and opens at the top;
	* a new tab's Continue reading and Recently finished lists, a click
	  on a row, the x, a title with a tag in it shown as text;
	* an XML file, a page that fits in the window and an empty tab are
	  left alone;
	* the place noted as the window closes is there in the next run, in
	  the tab that comes back;
	* the preference turns it off, and Clear reading positions clears.

	And, since the review of 12/5/26:

	* a page that's open when the stylesheet or the window's width
	  changes keeps the same words at the top, in front or in a tab
	  behind, and the place that's kept is still the reader's;
	* a tab that only comes back to the front isn't noted again;
	* scrolling measures the place a few times a second, not at every
	  scroll event;
	* with the find bar open, a page opens at the match, not the place;
	* the x is a button the keyboard gets to and presses;
	* a file on the reader's disk that isn't finished is in the list,
	  and a click on it opens it; a page on the web still can't.

	Run it from the code folder:

		xvfb-run -a node test/reading-position.js

	The pictures go in test/output, or where BONBON_TEST_SHOTS says.  */

const fs = require ("fs");
const os = require ("os");
const pathTool = require ("path");
const harness = require ("./harness.js");

const folderShots = (process.env.BONBON_TEST_SHOTS === undefined) ? pathTool.join (__dirname, "output") : process.env.BONBON_TEST_SHOTS;
const keyOn = "reading-position.flOn";

function getShotPath (theName) {
	return (pathTool.join (folderShots, "06-reading-position-" + theName + ".png"));
	}
function sleep (ctMs) {
	return (new Promise (function (resolve) {
		setTimeout (resolve, ctMs);
		}));
	}
function getSaved (theApp) { //what the app has, by the end of each page's address
	return (harness.evaluate (theApp, function () {
		return (bonbon.invoke ("reading-position.load"));
		}));
	}
async function getRecord (theApp, thePath) {
	return ((await getSaved (theApp)).find (function (theRecord) {
		return (theRecord.url.endsWith (thePath));
		}));
	}
async function waitForRecord (theApp, thePath, isRight, theWhat) { //the window tells the app every couple of seconds
	var theRecord;
	for (var i = 0; i < 40; i++) {
		theRecord = await getRecord (theApp, thePath);
		if (isRight (theRecord)) {
			return (theRecord);
			}
		await sleep (250);
		}
	throw new Error (theWhat + " The app has " + JSON.stringify (theRecord) + ".");
	}
function getTopBlock (theApp) { //the first block of the page under the chrome, found without the feature's help: {snippet, top, bottom, chromeHeight}
	return (harness.evaluate (theApp, function () {
		const chromeHeight = parseFloat (getComputedStyle (document.documentElement).getPropertyValue ("--chromeHeight"));
		const theBlocks = Array.from (document.querySelectorAll (".divPage p, .divPage h1, .divPage h2, .divPage h3, .divPage li"));
		const theBlock = theBlocks.find (function (item) {
			return (item.getBoundingClientRect ().bottom > chromeHeight + 1);
			});
		const theRect = theBlock.getBoundingClientRect ();
		return ({snippet: theBlock.textContent.replace (/\s+/g, " ").trim ().substr (0, 80), top: theRect.top, bottom: theRect.bottom, chromeHeight, scrollY: window.scrollY});
		}));
	}
function readPositionsFile (dataFolder) {
	return (JSON.parse (fs.readFileSync (pathTool.join (dataFolder, "features", "reading-position", "positions.json")).toString ()));
	}
function getListRows (theApp) { //what the empty tab lists: [{group, title, site, percent, barWidth, href}]
	return (harness.evaluate (theApp, function () {
		return (Array.from (document.querySelectorAll (".divPage .divReadingPositionItem")).map (function (divItem) {
			const divPercent = divItem.querySelector (".divReadingPositionPercent"), divBarFill = divItem.querySelector (".divReadingPositionBarFill");
			return ({
				group: divItem.parentNode.querySelector (".divReadingPositionHeading").textContent,
				title: divItem.querySelector (".aReadingPositionTitle").textContent,
				href: divItem.querySelector (".aReadingPositionTitle").href,
				site: divItem.querySelector (".divReadingPositionSite").textContent,
				percent: (divPercent === null) ? undefined : divPercent.textContent,
				barWidth: (divBarFill === null) ? undefined : divBarFill.style.width
				});
			}));
		}));
	}
function chooseStylesheet (theApp, theName) { //as a pill clicked in the stylesheets panel; a promise, resolved when the page is back in the new one
	return (harness.evaluate (theApp, function (theName) {
		return (new Promise (function (resolve) {
			if (bonbon.getStylesheetName () === theName) {
				resolve ();
				return;
				}
			function stylesheetIsIn () {
				bonbon.off ("stylesheetChanged", stylesheetIsIn);
				resolve ();
				}
			bonbon.on ("stylesheetChanged", stylesheetIsIn);
			switchStylesheet (theName);
			}));
		}, theName));
	}
function resizeWindow (theApp, ctWider, ctTaller) {
	return (theApp.electronApp.evaluate (function ({BrowserWindow}, theChange) {
		const theWindow = BrowserWindow.getAllWindows () [0];
		const theSize = theWindow.getSize ();
		theWindow.setSize (theSize [0] + theChange.ctWider, theSize [1] + theChange.ctTaller);
		}, {ctWider, ctTaller}));
	}
function getRecordInWindow (theApp, thePath) { //what the window has for the page right now, before the app is told
	return (harness.evaluate (theApp, function (thePath) {
		return (Array.from (readingPositionPages.values ()).find (function (theRecord) {
			return (theRecord.url.endsWith (thePath));
			}));
		}, thePath));
	}
async function openNewTab (theApp) {
	await harness.evaluate (theApp, function () {
		bonbon.newTab ();
		});
	await theApp.page.waitForFunction (function () {
		return (currentTab ().url === undefined);
		});
	}
async function readTo (theApp, thePath, theMarker, theFraction) { //open the page and scroll that far down it; answers where that is
	await harness.openUrl (theApp, thePath, {text: theMarker});
	const y = await harness.evaluate (theApp, function (theFraction) {
		return (Math.round ((document.documentElement.scrollHeight - window.innerHeight) * theFraction));
		}, theFraction);
	return (await harness.scrollPage (theApp, y));
	}

harness.runTest ("reading-position", async function () {
	const folderSite = fs.mkdtempSync (pathTool.join (os.tmpdir (), "bonbon-reading-site-"));
	const dataFolder = fs.mkdtempSync (pathTool.join (os.tmpdir (), "bonbon-reading-data-"));
	fs.cpSync (pathTool.join (__dirname, "fixtures"), folderSite, {recursive: true});
	const theServer = await harness.startServer ({folder: folderSite});
	var theApp = await harness.launchApp ({server: theServer, dataFolder});
	try {
		await harness.waitForPage (theApp, {text: "Welcome to the BonBon test site"});
		harness.assert ((await harness.evaluate (theApp, function () {
			return (bonbon.features.indexOf ("reading-position") !== -1);
			})), "the feature should have been found.");
		harness.assert ((await getSaved (theApp)).length === 0, "a new reader has no reading positions.");

		//an empty tab with nothing to list has nothing added to it
		await openNewTab (theApp);
		harness.assert ((await theApp.page.locator (".divReadingPosition").count ()) === 0, "an empty tab shouldn't have a list when nothing has been read.");
		harness.assert ((await harness.getPageText (theApp)).trim ().length === 0, "an empty tab should still be empty.");
		await harness.evaluate (theApp, function () {
			bonbon.closeTab ();
			});

		//scrolling notes the place, and the app has it a couple of seconds later, without the page being left
		const yHarbor = await readTo (theApp, "/reading/harbor.md", "harbor-top-marker", 0.45);
		harness.assert (yHarbor > 300, "the harbor page should scroll, it went to " + yHarbor + ".");
		const topHarbor = await getTopBlock (theApp);
		const recordHarbor = await waitForRecord (theApp, "/reading/harbor.md", function (theRecord) {
			return ((theRecord !== undefined) && (Math.abs (theRecord.fraction - 0.45) < 0.01));
			}, "The place in the harbor page should have been sent to the app while it was still open.");
		harness.assert (recordHarbor.snippet === topHarbor.snippet, "the text anchor should be the first block in view, \"" + topHarbor.snippet + "\", not \"" + recordHarbor.snippet + "\".");
		harness.assert ((recordHarbor.title === "A morning at the harbor") && (recordHarbor.flFinished === false) && (typeof recordHarbor.ixBlock === "number"), "the record should have the title, the block and not be finished: " + JSON.stringify (recordHarbor));
		await waitForRecordInFile ();
		async function waitForRecordInFile () { //the app writes a few seconds after it's told
			for (var i = 0; i < 40; i++) {
				try {
					if (readPositionsFile (dataFolder).pages.some (function (theRecord) {
						return (theRecord.url.endsWith ("/reading/harbor.md"));
						})) {
						return;
						}
					}
				catch (err) {
					}
				await sleep (250);
				}
			throw new Error ("positions.json should have the harbor page in it.");
			}

		//a typed address opens the page where the reader stopped
		await harness.openUrl (theApp, "/about.md", {text: "Colophon"});
		await harness.openUrl (theApp, "/reading/harbor.md", {text: "harbor-top-marker"});
		var theState = await harness.getState (theApp);
		harness.assert (Math.abs (theState.scrollY - yHarbor) <= 2, "the harbor page, typed again, should open at " + yHarbor + ", not " + theState.scrollY + ".");
		harness.assert ((await getTopBlock (theApp)).snippet === topHarbor.snippet, "and the same block should be at the top of the window.");
		await harness.screenshot (theApp, getShotPath ("reopened-where-i-stopped"));

		//the page wasn't scrolled this time, and leaving it doesn't lose the place; back opens at the top, as it always did
		await harness.openUrl (theApp, "/about.md", {text: "Colophon"});
		await harness.evaluate (theApp, function () {
			bonbon.goBack ();
			});
		await harness.waitForPage (theApp, {url: "/reading/harbor.md", text: "harbor-top-marker"});
		harness.assert ((await harness.getState (theApp)).scrollY === 0, "back should open the page at its top, as before.");
		harness.assert (Math.abs ((await getRecord (theApp, "/reading/harbor.md")).fraction - 0.45) < 0.01, "a page opened and not scrolled should keep the place it had.");

		//a link to a place in the page wins over the saved place
		await harness.openUrl (theApp, "/reading/harbor.md#the-fog", {text: "harbor-top-marker"});
		const topFog = await getTopBlock (theApp);
		harness.assert (topFog.snippet === "The fog", "an address with #the-fog should open at that heading, not at \"" + topFog.snippet + "\".");

		//a clicked link opens it there too, in a narrower window and another stylesheet: the same words are at the top, at another number of pixels
		await harness.openUrl (theApp, "/reading/short.md", {text: "reading-short-marker"});
		await resizeWindow (theApp, -380, -90);
		await sleep (400);
		await chooseStylesheet (theApp, "mono");
		await harness.evaluate (theApp, function (theUrl) { //a link in the page, clicked
			const aHarbor = document.createElement ("a");
			aHarbor.href = theUrl;
			aHarbor.className = "aTestHarbor";
			aHarbor.textContent = "the harbor";
			document.querySelector (".divPage").appendChild (aHarbor);
			bonbon.wireLinks (document.querySelector (".divPage"));
			}, theServer.origin + "/reading/harbor.md");
		await theApp.page.click (".aTestHarbor");
		await harness.waitForPage (theApp, {url: "/reading/harbor.md", text: "harbor-top-marker"});
		await sleep (300); //the fonts of the new stylesheet
		const topNarrow = await getTopBlock (theApp);
		harness.assert (topNarrow.snippet === topHarbor.snippet, "in a narrower window and the mono stylesheet the same block should be at the top, \"" + topHarbor.snippet + "\", not \"" + topNarrow.snippet + "\".");
		harness.assert (Math.abs (topNarrow.scrollY - yHarbor) > 20, "the place should be a different number of pixels down in a different layout (" + topNarrow.scrollY + " and " + yHarbor + "), or this didn't test the text anchor.");
		harness.assert ((topNarrow.top <= topNarrow.chromeHeight + 2) && (topNarrow.bottom > topNarrow.chromeHeight), "the block should start at the top of the page's part of the window: " + JSON.stringify (topNarrow));

		//the page is edited, three paragraphs added at its head: the words find the block
		const pathHarbor = pathTool.join (folderSite, "reading", "harbor.md");
		const textHarbor = fs.readFileSync (pathHarbor).toString ();
		fs.writeFileSync (pathHarbor, textHarbor.replace ("## Before light", "A paragraph added later, one.\n\nA paragraph added later, two.\n\nA paragraph added later, three.\n\n## Before light"));
		await harness.openUrl (theApp, "/about.md", {text: "Colophon"});
		await harness.openUrl (theApp, "/reading/harbor.md", {text: "A paragraph added later, three."});
		harness.assert ((await getTopBlock (theApp)).snippet === topHarbor.snippet, "after the page was edited the same words should still be at the top of the window.");
		fs.writeFileSync (pathHarbor, textHarbor);

		//a page read to the end is finished, and opens at the top
		await harness.openUrl (theApp, "/2026/11/09/longread.md", {text: "longread-top-marker"});
		await harness.scrollPage (theApp, 700);
		await harness.scrollPage (theApp, "bottom");
		await waitForRecord (theApp, "/2026/11/09/longread.md", function (theRecord) {
			return ((theRecord !== undefined) && (theRecord.flFinished === true));
			}, "The long read, scrolled to its end, should be finished.");
		await harness.scrollPage (theApp, (await harness.getState (theApp)).scrollY - 400); //back up a little, to read the last lines again
		await harness.openUrl (theApp, "/about.md", {text: "Colophon"});
		harness.assert ((await getRecord (theApp, "/2026/11/09/longread.md")).flFinished === true, "a finished page should stay finished when the reader scrolls back up a little before leaving.");
		await harness.openUrl (theApp, "/2026/11/09/longread.md", {text: "longread-top-marker"});
		harness.assert ((await harness.getState (theApp)).scrollY === 0, "a finished page should open at its top.");

		//what isn't a page to read is left alone: an XML file, a page that fits in the window
		await harness.openUrl (theApp, "/rss.xml", {text: "<rss"});
		await harness.scrollPage (theApp, 200);
		await harness.openUrl (theApp, "/reading/short.md", {text: "reading-short-marker"});
		await harness.scrollPage (theApp, 50);
		await harness.openUrl (theApp, "/about.md", {text: "Colophon"});
		var theSaved = await getSaved (theApp);
		harness.assert (!theSaved.some (function (theRecord) {
			return (theRecord.url.endsWith ("/rss.xml") || theRecord.url.endsWith ("/reading/short.md"));
			}), "an XML file and a page that fits in the window shouldn't have a place kept: " + JSON.stringify (theSaved.map (function (theRecord) {
				return (theRecord.url);
				})));

		await resizeWindow (theApp, 380, 90);
		await chooseStylesheet (theApp, "basic");

		//12/5/26 by CC -- the stylesheet changes while the page is open: the same words stay at the top, and the place that's kept is still the one the reader went to
		const yLetters = await readTo (theApp, "/reading/letters.md", "letters-top-marker", 0.55);
		const topLetters = await getTopBlock (theApp);
		const recordLetters = await waitForRecord (theApp, "/reading/letters.md", function (theRecord) {
			return ((theRecord !== undefined) && (Math.abs (theRecord.fraction - 0.55) < 0.01));
			}, "The place in the letters page should have been kept.");
		harness.assert (recordLetters.snippet === topLetters.snippet, "the letters page's anchor should be \"" + topLetters.snippet + "\", not \"" + recordLetters.snippet + "\".");
		async function checkLettersPlace (theWhat) {
			await sleep (700); //longer than the wait before a scroll is measured
			const topNow = await getTopBlock (theApp);
			harness.assert (topNow.snippet === topLetters.snippet, theWhat + " the same block should be at the top, \"" + topLetters.snippet + "\", not \"" + topNow.snippet + "\".");
			harness.assert ((topNow.top <= topNow.chromeHeight + 2) && (topNow.bottom > topNow.chromeHeight), theWhat + " the block should be at the top of the page's part of the window: " + JSON.stringify (topNow));
			const recordNow = await getRecordInWindow (theApp, "/reading/letters.md");
			harness.assert (recordNow.snippet === topLetters.snippet, theWhat + " the place that's kept should still be \"" + topLetters.snippet + "\", not \"" + recordNow.snippet + "\".");
			harness.assert (recordNow.when === recordLetters.when, theWhat + " the page shouldn't have been noted again, the reader didn't move: " + recordLetters.when + ", " + recordNow.when + ".");
			return (topNow);
			}
		await chooseStylesheet (theApp, "mono");
		const topLettersMono = await checkLettersPlace ("After the stylesheet changed under the page");
		harness.assert (Math.abs (topLettersMono.scrollY - yLetters) > 20, "the mono stylesheet should put the place at another number of pixels (" + topLettersMono.scrollY + " and " + yLetters + "), or this tested nothing.");
		await chooseStylesheet (theApp, "book");
		await checkLettersPlace ("After a second stylesheet");

		//the window is made narrower under the page
		await resizeWindow (theApp, -380, 0);
		const topLettersNarrow = await checkLettersPlace ("After the window was made narrower");
		harness.assert (Math.abs (topLettersNarrow.scrollY - yLetters) > 20, "the narrower window should put the place at another number of pixels, or this tested nothing.");

		//the tab is behind while both change back, and goes to its words when it comes to the front
		await openNewTab (theApp);
		await harness.openUrl (theApp, "/reading/short.md", {text: "reading-short-marker"}); //12/5/26 by CC -- a page of the same site in the tab in front: with the site-memory feature a stylesheet picked in an empty tab is the other sites', and this site would keep the one it had
		await resizeWindow (theApp, 380, 0);
		await chooseStylesheet (theApp, "basic");
		await harness.evaluate (theApp, function () {
			bonbon.closeTab ();
			});
		await harness.waitForPage (theApp, {url: "/reading/letters.md", text: "letters-top-marker"});
		const topLettersBack = await checkLettersPlace ("After the tab was behind while the stylesheet and the window changed");
		harness.assert (Math.abs (topLettersBack.scrollY - yLetters) <= 30, "back in the first layout the page should be where it was, " + yLetters + ", not " + topLettersBack.scrollY + "."); //not to the pixel: a window whose top was in the space above a paragraph comes back with the paragraph at its top

		//a tab that goes behind and comes back, nothing else: it isn't noted again
		await openNewTab (theApp);
		await harness.evaluate (theApp, function () {
			bonbon.closeTab ();
			});
		await harness.waitForPage (theApp, {url: "/reading/letters.md", text: "letters-top-marker"});
		await checkLettersPlace ("After a switch to another tab and back");

		//scrolling: the place is measured a few times a second, not at every scroll event, and the last place is the one kept
		const theScrolling = await harness.evaluate (theApp, function () {
			return (new Promise (function (resolve) {
				const measureWas = window.readingPositionMeasure;
				var ctMeasures = 0, ctEvents = 0, ctFrames = 0;
				window.readingPositionMeasure = function (thePageElement) {
					ctMeasures++;
					return (measureWas (thePageElement));
					};
				function countEvent () {
					ctEvents++;
					}
				window.addEventListener ("scroll", countEvent);
				function nextFrame () {
					if (ctFrames++ < 24) {
						window.scrollBy (0, 9);
						requestAnimationFrame (nextFrame);
						}
					else {
						setTimeout (function () { //the measurement after the reader stopped
							window.removeEventListener ("scroll", countEvent);
							window.readingPositionMeasure = measureWas;
							resolve ({ctMeasures, ctEvents, scrollY: window.scrollY});
							}, 600);
						}
					}
				nextFrame ();
				}));
			});
		harness.assert (theScrolling.ctEvents >= 12, "the test should have made a run of scroll events, it made " + theScrolling.ctEvents + ".");
		harness.assert ((theScrolling.ctMeasures >= 1) && (theScrolling.ctMeasures <= 5), theScrolling.ctEvents + " scroll events in under half a second should be measured a few times, not " + theScrolling.ctMeasures + ".");
		harness.assert (theScrolling.scrollY > yLetters + 150, "the page should have scrolled on, to more than " + (yLetters + 150) + ", not " + theScrolling.scrollY + ".");
		const topLettersOn = await getTopBlock (theApp);
		const recordLettersOn = await getRecordInWindow (theApp, "/reading/letters.md");
		harness.assert ((recordLettersOn.snippet === topLettersOn.snippet) && (recordLettersOn.when !== recordLetters.when), "the place kept after the scrolling stopped should be where it stopped, \"" + topLettersOn.snippet + "\": " + JSON.stringify (recordLettersOn));

		//the find bar is open: the page opens at the match the bar says it's showing, not at the kept place
		await harness.openUrl (theApp, "/about.md", {text: "Colophon"}); //looked for from another page: typing it in the letters page would take the reader to the match, and that's a place too
		await harness.evaluate (theApp, function () {
			findCommand ();
			});
		await theApp.page.fill (".inputFind", "letters-top-marker");
		await harness.openUrl (theApp, "/reading/letters.md", {text: "letters-top-marker"});
		await sleep (400);
		const theFound = await harness.evaluate (theApp, function () {
			const theMark = document.querySelector (".divPage mark.markFind.current");
			const theRect = (theMark === null) ? undefined : theMark.getBoundingClientRect ();
			return ({
				flMark: theMark !== null,
				flInView: (theRect !== undefined) && (theRect.top >= parseFloat (getComputedStyle (document.documentElement).getPropertyValue ("--chromeHeight"))) && (theRect.bottom <= window.innerHeight),
				count: document.querySelector (".spanFindCount").textContent,
				scrollY: window.scrollY
				});
			});
		harness.assert (theFound.flMark && theFound.flInView, "with the find bar open the page should open with the match in the window, not at the kept place: " + JSON.stringify (theFound));
		await harness.evaluate (theApp, function () {
			closeFind ();
			});
		await harness.openUrl (theApp, "/about.md", {text: "Colophon"});
		harness.assert ((await getRecordInWindow (theApp, "/reading/letters.md")).snippet === topLettersOn.snippet, "and the kept place should be untouched by it.");
		await harness.openUrl (theApp, "/reading/letters.md", {text: "letters-top-marker"});
		harness.assert ((await getTopBlock (theApp)).snippet === topLettersOn.snippet, "with the find bar closed again the page should open at the kept place.");

		//two more pages half read, then a new tab: Continue reading, newest first, and Recently finished
		await readTo (theApp, "/reading/letters.md", "letters-top-marker", 0.7);
		await sleep (20);
		await readTo (theApp, "/reading/library.md", "library-top-marker", 0.2);
		await openNewTab (theApp);
		var theRows = await getListRows (theApp);
		harness.assert (theRows.length === 4, "the new tab should list four pages, three unfinished and one finished: " + JSON.stringify (theRows));
		harness.assert ((theRows [0].group === "Continue reading") && (theRows [0].title === "Four hours in a library <b>quietly</b>") && (theRows [0].percent === "20% read") && (theRows [0].barWidth === "20%"), "the first row should be the page read last, its title as text, a fifth read: " + JSON.stringify (theRows [0]));
		harness.assert ((theRows [1].title === "On writing letters") && (theRows [1].percent === "70% read") && (theRows [1].barWidth === "70%"), "the second row should be the letters page, 70% read: " + JSON.stringify (theRows [1]));
		harness.assert ((theRows [2].title === "A morning at the harbor") && (theRows [2].percent === "45% read"), "the third row should be the harbor page: " + JSON.stringify (theRows [2]));
		harness.assert ((theRows [3].group === "Recently finished") && (theRows [3].title === "The long read") && (theRows [3].percent === undefined), "the finished page should be in its own group, with no bar: " + JSON.stringify (theRows [3]));
		harness.assert (theRows [0].site === new URL (theServer.origin).host, "a row should name the site, not " + theRows [0].site + ".");
		harness.assert ((await theApp.page.locator (".divReadingPosition b").count ()) === 0, "a tag in a title shouldn't become an element.");
		const barBox = await theApp.page.locator (".divReadingPositionBar").first ().boundingBox ();
		harness.assert ((barBox.height <= 4) && (barBox.width > 40), "the progress bar should be thin: " + JSON.stringify (barBox));
		await harness.screenshot (theApp, getShotPath ("new-tab-list"));

		//the same list in a dark stylesheet
		await chooseStylesheet (theApp, "book");
		await theApp.page.emulateMedia ({colorScheme: "dark"});
		await sleep (300);
		harness.assert ((await getListRows (theApp)).length === 4, "the list should be drawn again after the stylesheet changed.");
		await harness.screenshot (theApp, getShotPath ("new-tab-list-dark"));
		await theApp.page.emulateMedia ({colorScheme: "light"});
		await chooseStylesheet (theApp, "basic");

		//the x takes a page off the list, and out of the app's
		await theApp.page.click (".divReadingPositionItem:nth-of-type(3) .buttonReadingPositionRemove"); //the letters page; the heading is the group's first child
		theRows = await getListRows (theApp);
		harness.assert ((theRows.length === 3) && !theRows.some (function (theRow) {
			return (theRow.title === "On writing letters");
			}), "the x should take the letters page off the list: " + JSON.stringify (theRows));
		harness.assert ((await getRecord (theApp, "/reading/letters.md")) === undefined, "and the app should have forgotten it.");
		harness.assert ((await harness.getState (theApp)).ctTabs === 2, "the x shouldn't open anything.");

		//12/5/26 by CC -- the x is a button: the keyboard gets to it and presses it, and it has a name
		const theButton = await harness.evaluate (theApp, function () {
			const theButtons = document.querySelectorAll (".divReadingPosition .buttonReadingPositionRemove");
			const buttonLast = theButtons [theButtons.length - 1]; //the finished page's
			buttonLast.focus ();
			return ({tagName: buttonLast.tagName, type: buttonLast.type, tabIndex: buttonLast.tabIndex, label: buttonLast.getAttribute ("aria-label"), flFocused: document.activeElement === buttonLast, background: getComputedStyle (buttonLast).backgroundColor, border: getComputedStyle (buttonLast).borderTopWidth});
			});
		harness.assert ((theButton.tagName === "BUTTON") && (theButton.type === "button") && (theButton.tabIndex === 0) && theButton.flFocused, "the x should be a button the Tab key stops at: " + JSON.stringify (theButton));
		harness.assert (theButton.label === "Remove The long read from this list", "the x should say what it does, and to what: " + theButton.label);
		harness.assert ((theButton.background === "rgba(0, 0, 0, 0)") && (theButton.border === "0px"), "the x shouldn't look like a button: " + JSON.stringify (theButton));
		await theApp.page.keyboard.press ("Enter");
		theRows = await getListRows (theApp);
		harness.assert ((theRows.length === 2) && !theRows.some (function (theRow) {
			return (theRow.title === "The long read");
			}), "Return on the x should take the finished page off the list: " + JSON.stringify (theRows));
		harness.assert ((await harness.evaluate (theApp, function () {
			return ((document.activeElement !== null) && document.activeElement.classList.contains ("buttonReadingPositionRemove"));
			})), "after the row went, the keyboard should be on the x that's where it was.");

		//a click on a row opens the page in this tab, where the reader stopped
		await theApp.page.click (".divReadingPositionItem .aReadingPositionTitle >> text=A morning at the harbor");
		await harness.waitForPage (theApp, {url: "/reading/harbor.md", text: "harbor-top-marker"});
		harness.assert ((await getTopBlock (theApp)).snippet === topHarbor.snippet, "a row clicked should open the page where the reader stopped.");
		harness.assert ((await harness.getState (theApp)).ctTabs === 2, "and in the tab the list was in.");

		//a page opened in a tab behind goes to its place when the tab comes to the front
		const yFront = (await harness.getState (theApp)).scrollY;
		await harness.evaluate (theApp, function (theUrl) {
			bonbon.loadUrl (theUrl, {newTab: true, background: true});
			}, theServer.origin + "/reading/library.md");
		await theApp.page.waitForFunction (function () {
			return (tabs.some (function (theTab) {
				return ((theTab !== currentTab ()) && (theTab.url !== undefined) && theTab.url.endsWith ("/reading/library.md") && (theTab.html.length > 0));
				}));
			});
		harness.assert ((await harness.getState (theApp)).scrollY === yFront, "a page arriving in a tab behind shouldn't move the page in front.");
		await harness.evaluate (theApp, function () {
			bonbon.switchToTab (tabs.findIndex (function (theTab) {
				return ((theTab.url !== undefined) && theTab.url.endsWith ("/reading/library.md"));
				}));
			});
		await harness.waitForPage (theApp, {url: "/reading/library.md", text: "library-top-marker"});
		const recordLibrary = await getRecord (theApp, "/reading/library.md");
		harness.assert ((await getTopBlock (theApp)).snippet === recordLibrary.snippet, "the page loaded behind should be at its place when its tab is chosen.");

		//the window closes: where the reader is right then is kept, and the tab that comes back in the next run opens there
		await sleep (1500); //the app saves its tabs a second after they change
		const yLibrary = await harness.scrollPage (theApp, (await harness.getState (theApp)).scrollY + 500);
		const topLibrary = await getTopBlock (theApp);
		await harness.close (theApp);
		theApp = undefined;
		const recordClosed = readPositionsFile (dataFolder).pages.find (function (theRecord) {
			return (theRecord.url.endsWith ("/reading/library.md"));
			});
		harness.assert ((recordClosed !== undefined) && (recordClosed.snippet === topLibrary.snippet), "positions.json should have the place the reader was at when the window closed, \"" + topLibrary.snippet + "\": " + JSON.stringify (recordClosed));

		theApp = await harness.launchApp ({server: theServer, dataFolder});
		await harness.waitForPage (theApp, {url: "/reading/library.md", text: "library-top-marker"});
		theState = await harness.getState (theApp);
		harness.assert (Math.abs (theState.scrollY - yLibrary) <= 2, "the tab that came back should open where the reader stopped, " + yLibrary + ", not " + theState.scrollY + ".");
		harness.assert ((await getTopBlock (theApp)).snippet === topLibrary.snippet, "with the same block at the top.");
		await harness.evaluate (theApp, function () { //reload opens at the top, as it did
			bonbon.reload ();
			});
		await theApp.page.waitForFunction (function () {
			return ((currentTab ().html.length > 0) && (window.scrollY === 0));
			});
		harness.assert ((await getRecord (theApp, "/reading/library.md")).snippet === topLibrary.snippet, "a reload shouldn't lose the place.");

		//Preferences: the checkbox and Clear reading positions
		await harness.evaluate (theApp, function () {
			bonbon.showPreferences ();
			});
		harness.assert ((await theApp.page.locator (".divPref[data-key='" + keyOn + "'] .inputPref").isChecked ()), "the preference should be on to start with.");
		harness.assert ((await theApp.page.locator (".divReadingPositionClear").count ()) === 1, "Clear reading positions should be in the Preferences panel, once.");
		harness.assert ((await theApp.page.locator (".divReadingPositionClear .labelPref").textContent ()) === "Clear reading positions", "and say what it does.");
		await theApp.page.locator (".divReadingPositionClear").scrollIntoViewIfNeeded ();
		await harness.screenshot (theApp, getShotPath ("preferences"));

		await theApp.page.click (".divPref[data-key='" + keyOn + "'] .inputPref"); //off
		harness.assert ((await harness.getPrefs (theApp)).prefs [keyOn] === false, "the checkbox should turn the pref off.");
		harness.assert ((await theApp.page.locator (".divReadingPositionClear").count ()) === 1, "the Clear row should still be there, once, after a pref changed.");
		await harness.evaluate (theApp, function () {
			bonbon.hidePreferences ();
			});
		await openNewTab (theApp);
		harness.assert ((await theApp.page.locator (".divReadingPosition").count ()) === 0, "with the preference off a new tab has no list.");
		await harness.openUrl (theApp, "/reading/harbor.md", {text: "harbor-top-marker"});
		harness.assert ((await harness.getState (theApp)).scrollY === 0, "with the preference off a page opens at its top.");
		await harness.scrollPage (theApp, 900);
		await harness.openUrl (theApp, "/about.md", {text: "Colophon"});
		harness.assert (Math.abs ((await getRecord (theApp, "/reading/harbor.md")).fraction - 0.45) < 0.01, "with the preference off nothing is noted.");

		await harness.setPref (theApp, keyOn, true);
		await harness.evaluate (theApp, function () {
			bonbon.showPreferences ();
			});
		await theApp.page.click (".buttonReadingPositionClear");
		await theApp.page.waitForFunction (function () {
			return (document.querySelector (".buttonReadingPositionClear").disabled);
			});
		harness.assert ((await getSaved (theApp)).length === 0, "Clear should leave the app with no reading positions.");
		harness.assert (readPositionsFile (dataFolder).pages.length === 0, "and positions.json with none.");
		await harness.evaluate (theApp, function () {
			bonbon.hidePreferences ();
			});
		await harness.openUrl (theApp, "/reading/harbor.md", {text: "harbor-top-marker"});
		harness.assert ((await harness.getState (theApp)).scrollY === 0, "after Clear a page opens at its top.");

		//12/5/26 by CC -- a file on the reader's disk: it's in the list, On this computer, and a click opens it. The list is in an empty tab, which the shell took for a page on the web, and a page on the web can't link to a file
		const urlLocal = require ("url").pathToFileURL (pathTool.join (folderSite, "reading", "library.md")).href;
		await harness.openUrl (theApp, urlLocal, {text: "library-top-marker"});
		const yLocal = await harness.scrollPage (theApp, await harness.evaluate (theApp, function () {
			return (Math.round ((document.documentElement.scrollHeight - window.innerHeight) * 0.4));
			}));
		await waitForRecord (theApp, "/reading/library.md", function (theRecord) {
			return ((theRecord !== undefined) && (theRecord.url.indexOf ("file://") === 0));
			}, "The local file's place should be noted.");
		const topLocal = await getTopBlock (theApp);
		await openNewTab (theApp);
		theRows = await getListRows (theApp);
		const theLocalRow = theRows.find (function (theRow) {
			return (theRow.site === "On this computer");
			});
		harness.assert ((theLocalRow !== undefined) && (theLocalRow.group === "Continue reading"), "the file should be in Continue reading, On this computer: " + JSON.stringify (theRows));
		const ctTabsBefore = (await harness.getState (theApp)).ctTabs;
		harness.assert (theLocalRow.href === urlLocal, "its link should be the file's address, not " + theLocalRow.href + ".");
		await theApp.page.click (".divReadingPositionItem .aReadingPositionTitle[href^='file:']");
		await harness.waitForPage (theApp, {url: urlLocal, text: "library-top-marker"});
		harness.assert ((await theApp.page.locator (".divAlertDialog:visible").count ()) === 0, "a click on a file in the list shouldn't be refused.");
		harness.assert ((await harness.getState (theApp)).ctTabs === ctTabsBefore, "it should open in the tab the list was in.");
		harness.assert (yLocal > 0 && (await getTopBlock (theApp)).snippet === topLocal.snippet, "and where the reader stopped.");
		await harness.openUrl (theApp, "/about.md", {text: "Colophon"}); //a page on the web: its link to a file is still refused
		await harness.evaluate (theApp, function (urlLocal) {
			bonbon.followLink (urlLocal);
			}, urlLocal);
		await theApp.page.waitForSelector (".divAlertDialog", {state: "visible", timeout: 5000});
		harness.assert ((await theApp.page.textContent (".divAlertDialog")).indexOf ("a page on the web can't link to a file on your computer") !== -1, "a page on the web should still be refused a file.");
		harness.assert ((await harness.getState (theApp)).url.endsWith ("/about.md"), "and the tab should stay where it was.");
		await theApp.page.click (".divAlertDialog .btn-primary");

		harness.assert (theApp.pageErrors.length === 0, "the shell shouldn't have thrown: " + theApp.pageErrors.join ("; "));
		const theComplaints = theApp.consoleMessages.filter (function (theMessage) {
			return ((theMessage.indexOf ("reading-position") !== -1) || (theMessage.indexOf ("function failed") !== -1));
			});
		harness.assert (theComplaints.length === 0, "the console shouldn't have a complaint about the feature: " + theComplaints.join ("; "));
		}
	finally {
		if (theApp !== undefined) {
			await harness.close (theApp);
			}
		await theServer.close ();
		fs.rmSync (folderSite, {recursive: true, force: true});
		fs.rmSync (dataFolder, {recursive: true, force: true});
		}
	});
