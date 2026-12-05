/*  style-knobs.js -- 12/5/26 by CC

	The knobs under the pills in the stylesheets panel, features/style-knobs:
	column width, line height, font, justification and Reset. The test
	moves each one in the real panel and measures the page: the column
	changes and the chrome doesn't, the prefs are in prefs.json, the
	Preferences panel has the same four, a stylesheet with a heading font
	of its own keeps it, a picture and an empty tab are left alone, a
	pref that isn't a setting is ignored, Reset takes everything away.
	Then the app is started again on the same data folder with a reader's
	own CSS (urlUserCss): the knobs are remembered, and the reader's CSS
	still wins over them.

	12/5/26 by CC -- after the review: the reader's CSS wins when it sets
	the font and line height on the body too, and the panel says so; over
	a picture or a listing the panel says the knobs are for a page; the
	gray number can be read; Justify gives the page a language and takes
	it away; the controls come with the shell's stylesheetsPanelShown.

		xvfb-run -a node test/style-knobs.js  */

const fs = require ("fs");
const os = require ("os");
const pathTool = require ("path");
const harness = require ("./harness.js");

const folderShots = (process.env.BONBON_TEST_SHOTS === undefined) ? pathTool.join (__dirname, "output") : process.env.BONBON_TEST_SHOTS;

function measure (theApp) { //what the page and the chrome look like now
	return (harness.evaluate (theApp, function () {
		const thePage = document.querySelector (".divPageColumn .page"), theColumn = document.querySelector (".divPageColumn");
		const theParagraph = document.querySelector (".divPage > p"), theHeading = document.querySelector (".divPage h1");
		const stylePage = window.getComputedStyle (thePage);
		const styleParagraph = (theParagraph === null) ? undefined : window.getComputedStyle (theParagraph);
		return ({
			maxWidth: stylePage.maxWidth,
			pageWidth: thePage.getBoundingClientRect ().width,
			lineHeightRatio: (styleParagraph === undefined) ? undefined : Math.round (100 * parseFloat (styleParagraph.lineHeight) / parseFloat (styleParagraph.fontSize)) / 100,
			fontParagraph: (styleParagraph === undefined) ? undefined : styleParagraph.fontFamily,
			textAlign: (styleParagraph === undefined) ? undefined : styleParagraph.textAlign,
			fontHeading: (theHeading === null) ? undefined : window.getComputedStyle (theHeading).fontFamily,
			lineHeightHeading: (theHeading === null) ? undefined : window.getComputedStyle (theHeading).lineHeight,
			fontAddress: window.getComputedStyle (document.querySelector (".inputAddress")).fontFamily,
			fontTabs: window.getComputedStyle (document.querySelector (".divTabs")).fontFamily,
			lineHeightChrome: window.getComputedStyle (document.querySelector (".divChrome")).lineHeight,
			chromeHeight: document.querySelector (".divChrome").getBoundingClientRect ().height,
			classes: theColumn.className,
			lang: document.querySelector (".divPage").getAttribute ("lang"),
			ctKnobs: document.querySelectorAll (".divStyleKnobs").length,
			ctPills: document.querySelectorAll (".divStylesheetsPanel .buttonStylesheet").length,
			flLastInHead: document.head.lastElementChild.classList.contains ("styleUserCss")
			});
		}));
	}
async function openPanel (theApp) { //click the A, wait for the knobs
	if (!(await theApp.page.locator (".divStylesheetsPanel.showing").count ())) {
		await theApp.page.click (".buttonStylesheets");
		}
	await theApp.page.waitForSelector (".divStylesheetsPanel.showing .divStyleKnobs", {timeout: 5000});
	}
async function getPanelState (theApp) { //12/5/26 by CC -- what the panel says about knobs that have nothing to turn
	return (harness.evaluate (theApp, function () {
		const divStyleKnobs = document.querySelector (".divStyleKnobs"), divNote = divStyleKnobs.querySelector (".divStyleKnobsNote");
		return ({
			classes: divStyleKnobs.className,
			note: divNote.textContent,
			flNoteShowing: window.getComputedStyle (divNote).display !== "none",
			flLineHeightDisabled: divStyleKnobs.querySelector (".inputStyleKnobsLineHeight").disabled,
			flWidthDisabled: divStyleKnobs.querySelector (".inputStyleKnobsWidth").disabled,
			flFontDisabled: divStyleKnobs.querySelector (".selectStyleKnobsFont").disabled,
			opacityWidth: window.getComputedStyle (divStyleKnobs.querySelector (".inputStyleKnobsWidth")).opacity,
			opacityLineHeight: window.getComputedStyle (divStyleKnobs.querySelector (".inputStyleKnobsLineHeight")).opacity,
			opacityFont: window.getComputedStyle (divStyleKnobs.querySelector (".selectStyleKnobsFont")).opacity,
			textLineHeight: divStyleKnobs.querySelector (".spanStyleKnobsLineHeight").textContent,
			widthPanel: document.querySelector (".divStylesheetsPanel").getBoundingClientRect ().width
			});
		}));
	}
async function closePanel (theApp) {
	await harness.pressKey (theApp, "Escape");
	await theApp.page.waitForSelector (".divStylesheetsPanel.showing", {state: "detached", timeout: 5000}).catch (function () {
		});
	}
async function moveSlider (theApp, theSelector, theValue) { //as a drag does: the value, then the input event
	await theApp.page.locator (theSelector).evaluate (function (theInput, theValue) {
		theInput.value = theValue;
		theInput.dispatchEvent (new Event ("input", {bubbles: true}));
		}, theValue);
	}
async function chooseStylesheet (theApp, theTitle) { //a pill in the panel; wait until the shell says it's in
	await openPanel (theApp);
	await harness.evaluate (theApp, function () {
		window.testStyleKnobsChanged = false;
		bonbon.on ("stylesheetChanged", function () {
			window.testStyleKnobsChanged = true;
			});
		});
	await theApp.page.click (".divStylesheetsPanel .buttonStylesheet:text-is('" + theTitle + "')");
	await theApp.page.waitForFunction (function () {
		return (window.testStyleKnobsChanged === true);
		}, undefined, {timeout: 10000});
	}

harness.runTest ("style-knobs", async function () {
	const theServer = await harness.startServer ();
	const dataFolder = fs.mkdtempSync (pathTool.join (os.tmpdir (), "bonbon-test-style-knobs-"));
	var theApp = await harness.launchApp ({server: theServer, dataFolder});
	try {
		await harness.waitForPage (theApp, {text: "Welcome to the BonBon test site"});
		await theApp.page.setViewportSize ({width: 1300, height: 860}).catch (function () {
			});
		await harness.openUrl (theApp, "/2026/11/09/longread.md", {text: "longread-top-marker"});

		//idle: nothing on the page, nothing in the panel until it's opened
		const atStart = await measure (theApp);
		harness.assert (atStart.maxWidth === "704px", "Basic's column is 44rem, 704px, before any knob is touched, not " + atStart.maxWidth + ".");
		harness.assert (atStart.classes.indexOf ("styleKnobs") === -1, "with no knob set there should be no class of ours on the column: " + atStart.classes);
		harness.assert (atStart.ctKnobs === 0, "the controls shouldn't exist while the panel is closed.");

		//the panel: the pills, then the knobs, once
		await openPanel (theApp);
		var theMeasures = await measure (theApp);
		harness.assert (theMeasures.ctPills === 5, "the five pills should still be in the panel, not " + theMeasures.ctPills + ".");
		harness.assert (theMeasures.ctKnobs === 1, "there should be one block of controls.");
		harness.assert ((await theApp.page.inputValue (".inputStyleKnobsWidth")) === "44", "the width slider should sit at the stylesheet's own 44.");
		harness.assert ((await theApp.page.textContent (".spanStyleKnobsWidth")) === "44 rem", "and say 44 rem.");
		harness.assert ((await theApp.page.textContent (".spanStyleKnobsLineHeight")) === "1.70", "the line height should say Basic's 1.70, not " + (await theApp.page.textContent (".spanStyleKnobsLineHeight")) + ".");
		harness.assert (await theApp.page.locator (".spanStyleKnobsWidth.styleKnobsOwn").count () === 1, "a number that's the stylesheet's own should be marked so.");
		harness.assert (!(await theApp.page.locator (".aStyleKnobsReset").isVisible ()), "Reset shouldn't show when there's nothing to reset.");
		const colorOwn = await theApp.page.locator (".spanStyleKnobsWidth.styleKnobsOwn").evaluate (function (theSpan) { //12/5/26 by CC -- it was #999, 2.8 to 1
			return (window.getComputedStyle (theSpan).color);
			});
		const theLuminance = function (theColor) {
			const theParts = theColor.match (/\d+/g).slice (0, 3).map (function (item) {
				const c = Number (item) / 255;
				return ((c <= 0.03928) ? c / 12.92 : Math.pow ((c + 0.055) / 1.055, 2.4));
				});
			return (0.2126 * theParts [0] + 0.7152 * theParts [1] + 0.0722 * theParts [2]);
			};
		harness.assert (1.05 / (theLuminance (colorOwn) + 0.05) >= 4.5, "the gray number should be 4.5 to 1 or better on the white panel: " + colorOwn);
		var thePanelState = await getPanelState (theApp);
		harness.assert ((thePanelState.classes.indexOf ("styleKnobsInactive") === -1) && (thePanelState.classes.indexOf ("styleKnobsUserCss") === -1) && !thePanelState.flNoteShowing && (thePanelState.opacityWidth === "1"), "on a page, with no CSS of the reader's, nothing is dimmed and there's no note: " + JSON.stringify (thePanelState));
		const widthPanelPlain = thePanelState.widthPanel;
		const theCentering = await harness.evaluate (theApp, function () { //the shell places the panel after the controls are in it, so it's centered under the A at its final width
			const rectPanel = document.querySelector (".divStylesheetsPanel").getBoundingClientRect (), rectButton = document.querySelector (".buttonStylesheets").getBoundingClientRect ();
			return ({offBy: Math.abs ((rectPanel.left + rectPanel.width / 2) - (rectButton.left + rectButton.width / 2)), flAtEdge: (document.querySelector (".divStylesheetsPanel").offsetParent.getBoundingClientRect ().right - rectPanel.right) <= 13}); //12/5/26 by CC -- it was the window's width, which has the scroll bar in it; the shell keeps the panel 12 px from the chrome's edge, and the feeds' two buttons moved the A near enough to it for that to matter
			});
		harness.assert ((theCentering.offBy <= 2) || theCentering.flAtEdge, "the panel should be centered under the A, or against the window's edge: " + JSON.stringify (theCentering));
		const boxPanel = await theApp.page.locator (".divStylesheetsPanel").boundingBox (), boxKnobs = await theApp.page.locator (".divStyleKnobs").boundingBox ();
		const sizeWindow = await harness.evaluate (theApp, function () {
			return ({width: window.innerWidth, height: window.innerHeight});
			});
		harness.assert ((boxPanel.x >= 0) && (boxPanel.x + boxPanel.width <= sizeWindow.width) && (boxPanel.y + boxPanel.height <= sizeWindow.height), "the panel should be all in the window: " + JSON.stringify (boxPanel));
		harness.assert ((boxKnobs.x >= boxPanel.x) && (boxKnobs.x + boxKnobs.width <= boxPanel.x + boxPanel.width) && (boxKnobs.y + boxKnobs.height <= boxPanel.y + boxPanel.height), "the controls should be inside the panel.");
		const boxValue = await theApp.page.locator (".spanStyleKnobsWidth").boundingBox (), boxSlider = await theApp.page.locator (".inputStyleKnobsWidth").boundingBox ();
		harness.assert ((boxSlider.width >= 100) && (boxValue.x >= boxSlider.x + boxSlider.width), "the number should be to the right of its slider, not on it (bootstrap's floats).");

		//width
		await moveSlider (theApp, ".inputStyleKnobsWidth", 60);
		theMeasures = await measure (theApp);
		harness.assert (theMeasures.maxWidth === "960px", "the column should be 60rem, 960px, not " + theMeasures.maxWidth + ".");
		harness.assert (theMeasures.pageWidth > atStart.pageWidth, "and really be wider in the window.");
		harness.assert ((await theApp.page.textContent (".spanStyleKnobsWidth")) === "60 rem", "the number beside the slider should follow.");
		harness.assert (await theApp.page.locator (".aStyleKnobsReset").isVisible (), "Reset should show now.");
		harness.assert (await theApp.page.locator (".divStylesheetsPanel.showing").count () === 1, "the panel should stay open while a knob is turned.");

		//line height: the text's, not the headings'
		await moveSlider (theApp, ".inputStyleKnobsLineHeight", 2);
		theMeasures = await measure (theApp);
		harness.assert (theMeasures.lineHeightRatio === 2, "a paragraph's line height should be 2, not " + theMeasures.lineHeightRatio + ".");
		harness.assert (theMeasures.lineHeightHeading === atStart.lineHeightHeading, "the title keeps the stylesheet's line height.");

		//font: one of the app's, which Basic never loaded
		await theApp.page.selectOption (".selectStyleKnobsFont", "eb-garamond");
		theMeasures = await measure (theApp);
		harness.assert (theMeasures.fontParagraph.indexOf ("EB Garamond") === 1, "the text should be in EB Garamond, not " + theMeasures.fontParagraph + ".");
		harness.assert (theMeasures.fontHeading.indexOf ("EB Garamond") === 1, "Basic's headings are in the font of its text, so they follow: " + theMeasures.fontHeading);
		const ctFaces = await harness.evaluate (theApp, async function () {
			const linkFont = document.querySelector (".linkStyleKnobsFont");
			if (linkFont.sheet === null) {
				await new Promise (function (resolve) {
					linkFont.addEventListener ("load", resolve, {once: true});
					setTimeout (resolve, 3000);
					});
				}
			return ((await document.fonts.load ("17px \"EB Garamond\"", "abc")).length);
			});
		harness.assert (ctFaces > 0, "the font's faces should have loaded from the stylesheets folder's fonts folder.");

		//justify
		await theApp.page.check (".inputStyleKnobsJustify");
		theMeasures = await measure (theApp);
		harness.assert (theMeasures.textAlign === "justify", "a paragraph should be justified, not " + theMeasures.textAlign + ".");
		const theLanguage = await harness.evaluate (theApp, function () {
			return (navigator.language);
			});
		harness.assert (theMeasures.lang === theLanguage, "a justified page should have the reader's language, for hyphens: " + theMeasures.lang); //12/5/26 by CC
		harness.assert (atStart.lang === null, "and none before Justify was on.");

		//the column only: the chrome is as it was
		harness.assert (theMeasures.fontAddress === atStart.fontAddress, "the address bar's font shouldn't change.");
		harness.assert (theMeasures.fontTabs === atStart.fontTabs, "the tabs' font shouldn't change.");
		harness.assert (theMeasures.lineHeightChrome === atStart.lineHeightChrome, "the chrome's line height shouldn't change.");
		harness.assert (theMeasures.chromeHeight === atStart.chromeHeight, "the chrome shouldn't change height.");
		harness.assert (theMeasures.flLastInHead, "the reader's own CSS should still be last in the head.");

		//prefs.json
		var thePrefs = (await harness.getPrefs (theApp)).prefs;
		harness.assert ((thePrefs ["style-knobs.width"] === 60) && (thePrefs ["style-knobs.lineHeight"] === 2) && (thePrefs ["style-knobs.font"] === "eb-garamond") && (thePrefs ["style-knobs.flJustify"] === true), "the four should be in prefs.json: " + JSON.stringify (thePrefs));
		await harness.screenshot (theApp, pathTool.join (folderShots, "03-style-knobs-panel.png"));

		//closed and opened again: still one block, saying what's set
		await closePanel (theApp);
		await openPanel (theApp);
		harness.assert (await theApp.page.locator (".divStyleKnobs").count () === 1, "opening the panel again shouldn't add a second block.");
		harness.assert ((await theApp.page.inputValue (".inputStyleKnobsWidth")) === "60", "the slider should be where it was left.");
		harness.assert ((await theApp.page.inputValue (".selectStyleKnobsFont")) === "eb-garamond", "and the font.");
		harness.assert (await theApp.page.isChecked (".inputStyleKnobsJustify"), "and Justify.");

		//another stylesheet: the knobs hold, and Newsprint's headings keep their own font
		await chooseStylesheet (theApp, "Newsprint");
		theMeasures = await measure (theApp);
		harness.assert (theMeasures.maxWidth === "960px", "the width should hold in Newsprint, not " + theMeasures.maxWidth + ".");
		harness.assert (theMeasures.fontParagraph.indexOf ("EB Garamond") === 1, "and the font: " + theMeasures.fontParagraph);
		harness.assert (theMeasures.fontHeading.indexOf ("Libre Franklin") !== -1, "Newsprint's title has a font of its own and should keep it: " + theMeasures.fontHeading);

		//every stylesheet that comes with the app, and dark
		for (const theTitle of ["Classic", "Mono", "Book"]) {
			await chooseStylesheet (theApp, theTitle);
			theMeasures = await measure (theApp);
			harness.assert ((theMeasures.maxWidth === "960px") && (theMeasures.lineHeightRatio === 2) && (theMeasures.fontParagraph.indexOf ("EB Garamond") === 1) && (theMeasures.textAlign === "justify"), "the knobs should hold in " + theTitle + ": " + JSON.stringify (theMeasures));
			}
		await theApp.page.emulateMedia ({colorScheme: "dark"});
		await harness.setPref (theApp, "style-knobs.font", "sans");
		await harness.setPref (theApp, "style-knobs.width", 50);
		await harness.setPref (theApp, "style-knobs.lineHeight", 1.4);
		await openPanel (theApp);
		theMeasures = await measure (theApp);
		harness.assert ((theMeasures.maxWidth === "800px") && (theMeasures.fontParagraph.indexOf ("system-ui") === 0), "in dark too: " + JSON.stringify (theMeasures));
		harness.assert ((await harness.evaluate (theApp, function () {
			return (document.querySelector (".linkStyleKnobsFont"));
			})) === null, "a system font needs no file, so the link should be gone.");
		const theColors = await harness.evaluate (theApp, function () {
			return ({
				bg: window.getComputedStyle (document.body).backgroundColor,
				scheme: window.getComputedStyle (document.querySelector (".divStyleKnobs")).colorScheme,
				label: window.getComputedStyle (document.querySelector (".labelStyleKnobs")).color
				});
			});
		harness.assert (theColors.bg === "rgb(29, 26, 23)", "the page should be Book's dark, " + theColors.bg + ".");
		harness.assert ((theColors.scheme === "light") && (theColors.label === "rgb(85, 85, 85)"), "the controls stay light, with dark words, on the white panel: " + JSON.stringify (theColors));
		await harness.screenshot (theApp, pathTool.join (folderShots, "03-style-knobs-dark-book.png"));
		await closePanel (theApp);
		await theApp.page.emulateMedia ({colorScheme: "light"});

		//Preferences: the same four, live in both directions
		await harness.evaluate (theApp, function () {
			bonbon.showPreferences ();
			});
		harness.assert ((await theApp.page.inputValue (".inputPref[data-key='style-knobs.width']")) === "50", "Preferences should show the width that's set.");
		harness.assert ((await theApp.page.inputValue (".inputPref[data-key='style-knobs.font']")) === "sans", "and the font.");
		harness.assert (await theApp.page.isChecked (".inputPref[data-key='style-knobs.flJustify']"), "and Justify.");
		await theApp.page.locator (".divPref[data-key='style-knobs.width']").scrollIntoViewIfNeeded ();
		await harness.screenshot (theApp, pathTool.join (folderShots, "03-style-knobs-preferences.png"));
		await theApp.page.selectOption (".inputPref[data-key='style-knobs.width']", "30");
		await theApp.page.selectOption (".inputPref[data-key='style-knobs.lineHeight']", "1.65");
		theMeasures = await measure (theApp);
		harness.assert ((theMeasures.maxWidth === "480px") && (theMeasures.lineHeightRatio === 1.65), "a choice in Preferences should be on the page at once: " + JSON.stringify (theMeasures));
		await theApp.page.selectOption (".inputPref[data-key='style-knobs.width']", "0"); //The stylesheet's own
		theMeasures = await measure (theApp);
		harness.assert (theMeasures.maxWidth === "576px", "the stylesheet's own, Book's 36rem, should be back: " + theMeasures.maxWidth);
		await harness.evaluate (theApp, function () {
			bonbon.hidePreferences ();
			});

		//edge: prefs that aren't settings are the stylesheet's own, and nothing throws
		for (const theValue of ["wide", 9999, -3, null, {a: 1}]) {
			await harness.setPref (theApp, "style-knobs.width", theValue);
			await harness.setPref (theApp, "style-knobs.lineHeight", theValue);
			await harness.setPref (theApp, "style-knobs.font", theValue);
			await harness.setPref (theApp, "style-knobs.flJustify", theValue);
			theMeasures = await measure (theApp);
			harness.assert ((theMeasures.maxWidth === "576px") && (theMeasures.classes.indexOf ("styleKnobs") === -1), "a pref of " + JSON.stringify (theValue) + " should be read as the stylesheet's own: " + JSON.stringify (theMeasures));
			}
		await openPanel (theApp); //and the panel still opens on them
		await closePanel (theApp);

		//a picture, a listing and an empty tab: the column is the shell's there, whatever the knobs say
		await harness.setPref (theApp, "style-knobs.width", 30);
		await harness.setPref (theApp, "style-knobs.font", "ibm-plex-mono");
		await harness.setPref (theApp, "style-knobs.flJustify", true);
		await harness.openUrl (theApp, "/images/harbor.png");
		await theApp.page.waitForSelector ("body.imageShowing", {timeout: 10000});
		theMeasures = await measure (theApp);
		harness.assert (theMeasures.maxWidth === "none", "a picture has the whole window, not a column of " + theMeasures.maxWidth + ".");
		await openPanel (theApp);
		harness.assert ((await theApp.page.inputValue (".inputStyleKnobsWidth")) === "30", "the panel still opens on a picture, the slider where it's set.");
		thePanelState = await getPanelState (theApp); //12/5/26 by CC -- and says the knobs have nothing to turn
		harness.assert ((thePanelState.classes.indexOf ("styleKnobsInactive") !== -1) && thePanelState.flNoteShowing && (thePanelState.note.indexOf ("For a page") === 0), "over a picture the panel should say the knobs are for a page: " + JSON.stringify (thePanelState));
		harness.assert ((Number (thePanelState.opacityWidth) < 1) && (Number (thePanelState.opacityFont) < 1) && !thePanelState.flWidthDisabled, "and dim them, without locking them: " + JSON.stringify (thePanelState));
		harness.assert (Math.abs (thePanelState.widthPanel - widthPanelPlain) <= 1, "the note should wrap, not widen the panel: " + thePanelState.widthPanel + " and " + widthPanelPlain);
		await closePanel (theApp);
		await harness.openUrl (theApp, "/2026/11/09/longread.md", {text: "longread-top-marker"});
		await theApp.page.click (".buttonSource"); //the Markdown, as text
		await theApp.page.waitForSelector ("body.sourceShowing", {timeout: 10000});
		theMeasures = await measure (theApp);
		harness.assert (theMeasures.maxWidth === "none", "the Markdown listing has the whole window too.");
		await openPanel (theApp); //12/5/26 by CC
		thePanelState = await getPanelState (theApp);
		await harness.screenshot (theApp, pathTool.join (folderShots, "03-style-knobs-listing.png"));
		harness.assert ((thePanelState.classes.indexOf ("styleKnobsInactive") !== -1) && thePanelState.flNoteShowing, "over the Markdown listing the panel should say the knobs are for a page: " + JSON.stringify (thePanelState));
		await closePanel (theApp);
		await theApp.page.click (".buttonSource");
		await theApp.page.waitForFunction (function () {
			return (!document.body.classList.contains ("sourceShowing"));
			}, undefined, {timeout: 10000});
		await openPanel (theApp);
		thePanelState = await getPanelState (theApp);
		harness.assert ((thePanelState.classes.indexOf ("styleKnobsInactive") === -1) && !thePanelState.flNoteShowing && (thePanelState.opacityWidth === "1"), "back on the page the note is gone: " + JSON.stringify (thePanelState));
		await closePanel (theApp);

		//12/5/26 by CC -- Justify is on: a page whose front matter says its language has that one, and Justify off takes it away
		await harness.openUrl (theApp, "/files/style-knobs-lang.md", {text: "style-knobs-lang-marker"});
		theMeasures = await measure (theApp);
		harness.assert (theMeasures.lang === "de", "the front matter's lang should be the page's, not " + theMeasures.lang + ".");
		await harness.setPref (theApp, "style-knobs.flJustify", false);
		theMeasures = await measure (theApp);
		harness.assert (theMeasures.lang === null, "with Justify off the page has no language of ours: " + theMeasures.lang);
		await harness.setPref (theApp, "style-knobs.flJustify", true);
		await harness.evaluate (theApp, function () {
			bonbon.goBack ();
			});
		await harness.waitForPage (theApp, {text: "longread-top-marker"});
		const ctTabsBefore = (await harness.getState (theApp)).ctTabs;
		await harness.evaluate (theApp, function () {
			bonbon.newTab ();
			});
		harness.assert ((await harness.getState (theApp)).ctTabs === ctTabsBefore + 1, "a new, empty tab.");
		await openPanel (theApp);
		await moveSlider (theApp, ".inputStyleKnobsWidth", 40); //a knob turned with no page to turn it on
		harness.assert ((await harness.getPageText (theApp)).trim ().length === 0, "the empty tab should still be empty.");
		await closePanel (theApp);
		await harness.evaluate (theApp, function () {
			bonbon.closeTab ();
			});
		await harness.waitForPage (theApp, {text: "longread-top-marker"});
		theMeasures = await measure (theApp);
		harness.assert (theMeasures.maxWidth === "640px", "back on the page, the width set in the empty tab is there: " + theMeasures.maxWidth);

		//Reset
		await openPanel (theApp);
		await theApp.page.click (".aStyleKnobsReset");
		theMeasures = await measure (theApp);
		harness.assert ((theMeasures.maxWidth === "576px") && (theMeasures.classes.indexOf ("styleKnobs") === -1) && (theMeasures.textAlign !== "justify"), "Reset should leave the stylesheet as it comes: " + JSON.stringify (theMeasures));
		harness.assert (await theApp.page.locator (".divStylesheetsPanel.showing").count () === 1, "Reset shouldn't close the panel.");
		harness.assert ((await theApp.page.inputValue (".selectStyleKnobsFont")) === "", "the font menu should be back on the stylesheet's own.");
		thePrefs = (await harness.getPrefs (theApp)).prefs;
		harness.assert (Object.keys (thePrefs).filter (function (theKey) {
			return (theKey.indexOf ("style-knobs.") === 0);
			}).length === 0, "Reset should take the prefs out of prefs.json: " + JSON.stringify (thePrefs));
		harness.assert ((await harness.evaluate (theApp, function () {
			return (document.querySelector (".divPageColumn").style.getPropertyValue ("--styleKnobsWidth") + (document.querySelector (".linkStyleKnobsFont") === null));
			})) === "true", "and leave no variable or font link behind.");
		await closePanel (theApp);

		//set three again, to be remembered
		await harness.setPref (theApp, "style-knobs.width", 50);
		await harness.setPref (theApp, "style-knobs.lineHeight", 2);
		await harness.setPref (theApp, "style-knobs.font", "eb-garamond");
		harness.assert (theApp.pageErrors.length === 0, "the shell shouldn't have thrown: " + theApp.pageErrors.join ("; "));
		const theRefusals = theApp.consoleMessages.filter (function (theMessage) {
			return (/Content Security Policy|Refused to/i.test (theMessage));
			});
		harness.assert (theRefusals.length === 0, "the Content Security Policy shouldn't have refused anything: " + theRefusals.join ("; "));
		await harness.close (theApp);

		//the next launch, with a reader's own CSS that says 31rem on .page, and a line height and a font on the body
		theApp = await harness.launchApp ({server: theServer, dataFolder, config: {urlUserCss: theServer.origin + "/files/style-knobs-user.css"}});
		await harness.waitForPage (theApp, {text: "longread-top-marker"}); //the tab is restored
		await theApp.page.waitForFunction (function () {
			const styleUserCss = document.querySelector (".styleUserCss");
			return ((styleUserCss !== null) && (styleUserCss.textContent.indexOf ("31rem") !== -1));
			}, undefined, {timeout: 10000});
		theMeasures = await measure (theApp);
		harness.assert (theMeasures.classes.indexOf ("styleKnobsWidth") !== -1, "the width knob should be remembered: " + theMeasures.classes);
		harness.assert (theMeasures.maxWidth === "496px", "the reader's own CSS, 31rem, should win over the knob's 50rem: " + theMeasures.maxWidth);
		thePrefs = (await harness.getPrefs (theApp)).prefs;
		harness.assert ((thePrefs ["style-knobs.lineHeight"] === 2) && (thePrefs ["style-knobs.font"] === "eb-garamond"), "the line height and font are remembered: " + JSON.stringify (thePrefs));

		//12/5/26 by CC -- the reader's CSS sets the line height and font on the body, as the stylesheets do; it wins there too, and the panel says so
		harness.assert (theMeasures.lineHeightRatio === 1.9, "the reader's own line height on the body, 1.9, should win over the knob's 2: " + theMeasures.lineHeightRatio);
		harness.assert (theMeasures.fontParagraph.indexOf ("Courier New") === 1, "and the reader's own font over the knob's EB Garamond: " + theMeasures.fontParagraph);
		harness.assert ((theMeasures.classes.indexOf ("styleKnobsLineHeight") === -1) && (theMeasures.classes.indexOf ("styleKnobsFont") === -1), "the two knobs should have stepped aside: " + theMeasures.classes);
		harness.assert ((await harness.evaluate (theApp, function () {
			return (document.querySelector (".linkStyleKnobsFont"));
			})) === null, "and the knob's font shouldn't be loaded.");
		await openPanel (theApp);
		thePanelState = await getPanelState (theApp);
		harness.assert (thePanelState.flLineHeightDisabled && thePanelState.flFontDisabled && !thePanelState.flWidthDisabled, "the line height and font controls should be locked, the width not: " + JSON.stringify (thePanelState));
		harness.assert ((Number (thePanelState.opacityLineHeight) < 1) && (Number (thePanelState.opacityFont) < 1) && (thePanelState.opacityWidth === "1"), "and dimmed: " + JSON.stringify (thePanelState));
		harness.assert (thePanelState.flNoteShowing && (thePanelState.note === "Line height and font are set by your own CSS."), "with a line saying why: " + JSON.stringify (thePanelState));
		harness.assert (thePanelState.textLineHeight === "1.90", "the number should be the reader's own 1.90, not " + thePanelState.textLineHeight + ".");
		await harness.screenshot (theApp, pathTool.join (folderShots, "03-style-knobs-own-css.png"));

		//the reader takes the body rule out and reloads: the shell puts the new CSS in the head, and the knobs are back
		await harness.evaluate (theApp, function () {
			const styleUserCss = document.querySelector (".styleUserCss");
			styleUserCss.textContent = ".page {max-width: 31rem;} @media (max-width: 10px) {body {line-height: 3;}} .divPage p {color: inherit;}";
			document.head.appendChild (styleUserCss); //as applyUserCss does
			});
		await theApp.page.waitForFunction (function () {
			return (document.querySelector (".divPageColumn").classList.contains ("styleKnobsLineHeight"));
			}, undefined, {timeout: 5000});
		theMeasures = await measure (theApp);
		harness.assert ((theMeasures.lineHeightRatio === 2) && (theMeasures.fontParagraph.indexOf ("EB Garamond") === 1) && (theMeasures.maxWidth === "496px"), "with no body rule in the reader's CSS the knobs are on the page again: " + JSON.stringify (theMeasures));
		thePanelState = await getPanelState (theApp);
		harness.assert (!thePanelState.flLineHeightDisabled && !thePanelState.flFontDisabled && !thePanelState.flNoteShowing, "and the panel's controls are free: " + JSON.stringify (thePanelState));
		await closePanel (theApp);
		harness.assert (theApp.pageErrors.length === 0, "the shell shouldn't have thrown: " + theApp.pageErrors.join ("; "));
		}
	finally {
		await harness.close (theApp);
		await theServer.close ();
		fs.rmSync (dataFolder, {recursive: true, force: true});
		}
	});
