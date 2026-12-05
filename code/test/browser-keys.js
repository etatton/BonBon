/*  browser-keys test -- 12/5/26 by CC -- Open Location, the tab keys, Reopen Closed Tab, Print and Save as PDF  */

const harness = require ("./harness.js");
const fs = require ("fs");
const os = require ("os");
const pathTool = require ("path");
const childProcess = require ("child_process");

const folderShots = process.env.BONBON_TEST_SHOTS || pathTool.join (__dirname, "output"); //12/5/26 by CC -- it was a folder on the machine the test was written on
const keyNextTab = (process.platform === "darwin") ? "Cmd+Alt+Right" : "Ctrl+PageDown", keyPreviousTab = (process.platform === "darwin") ? "Cmd+Alt+Left" : "Ctrl+PageUp"; //12/5/26 by CC -- each system's own keys, see the feature's renderer.js

function getTabState (theApp) {
	return (harness.evaluate (theApp, function () {
		return ({ix: ixCurrentTab, ct: tabs.length, urls: tabs.map (function (theTab) {return (theTab.url);})});
		}));
	}
function openInNewTab (theApp, theUrl, theText) {
	return (harness.evaluate (theApp, function (theUrl) {
		bonbon.loadUrl (theUrl, {newTab: true});
		}, theApp.server.origin + theUrl).then (function () {
			return (harness.waitForPage (theApp, {url: theUrl, text: theText}));
			}));
	}
async function waitForFile (thePath) {
	for (var i = 0; i < 100; i++) {
		if (fs.existsSync (thePath) && (fs.statSync (thePath).size > 0)) {
			await new Promise (function (resolve) {setTimeout (resolve, 200);});
			return;
			}
		await new Promise (function (resolve) {setTimeout (resolve, 200);});
		}
	throw new Error ("The file " + thePath + " never came.");
	}

harness.runTest ("browser keys", async function () {
	const theApp = await harness.launchApp ();
	const folderTemp = fs.mkdtempSync (pathTool.join (os.tmpdir (), "bonbon-keys-"));
	try {
		await harness.waitForPage (theApp, {text: "Welcome to the BonBon test site"});

		//the menus
		const theFileMenu = await harness.getMenuItems (theApp, "File");
		function findItem (theItems, theLabel) {
			return ((theItems || []).find (function (item) {return (item.label === theLabel);}));
			}
		harness.assert (findItem (theFileMenu, "Open Location...").accelerator === "CmdOrCtrl+L", "File should have Open Location... on CmdOrCtrl+L.");
		harness.assert (findItem (theFileMenu, "Print...").accelerator === "CmdOrCtrl+P", "File should have Print... on CmdOrCtrl+P.");
		harness.assert (findItem (theFileMenu, "Save as PDF...") !== undefined, "File should have Save as PDF....");
		const theTabMenu = await harness.getMenuItems (theApp, "Tab");
		harness.assert (theTabMenu !== undefined, "There should be a Tab menu.");
		for (var i = 1; i <= 8; i++) {
			harness.assert (findItem (theTabMenu, "Select Tab " + i) === undefined, "Select Tab " + i + " is a key only, it isn't in the menu.");
			}
		harness.assert (findItem (theTabMenu, "Select Last Tab").accelerator === "CmdOrCtrl+9", "Last Tab should be on CmdOrCtrl+9.");
		harness.assert (findItem (theTabMenu, "Next Tab").accelerator === keyNextTab, "Next Tab's key.");
		harness.assert (findItem (theTabMenu, "Previous Tab").accelerator === keyPreviousTab, "Previous Tab's key.");
		harness.assert (findItem (theTabMenu, "Reopen Closed Tab").accelerator === "CmdOrCtrl+Shift+T", "Reopen Closed Tab's key.");
		harness.assert (findItem (theTabMenu, "Reopen Closed Tab").enabled === false, "Reopen Closed Tab should be dimmed with nothing closed.");
		harness.assert (findItem (theFileMenu, "Print...").enabled === true, "Print should be on for the home page.");

		//empty tab: nothing to print, nothing to reopen, the keys harmless
		await harness.evaluate (theApp, function () {
			bonbon.newTab ();
			});
		await theApp.page.waitForFunction (function () {
			return (currentTab ().url === undefined);
			});
		harness.assert (await harness.runCommand (theApp, "browserKeys.print") === false, "Print is off on an empty tab.");
		harness.assert (await harness.runCommand (theApp, "browserKeys.savePdf") === false, "Save as PDF is off on an empty tab.");
		harness.assert (await harness.runCommand (theApp, "browserKeys.reopenTab") === false, "There's nothing to reopen yet.");
		var flThrew = false;
		try {
			await harness.pressAccelerator (theApp, "CmdOrCtrl+P");
			}
		catch (err) {
			flThrew = true;
			}
		harness.assert (flThrew, "The Print key shouldn't do anything on an empty tab.");
		await harness.pressKey (theApp, "Control+5"); //a tab that isn't there
		await harness.pressAccelerator (theApp, keyNextTab); //two tabs: goes round
		await theApp.page.waitForFunction (function () {
			return (ixCurrentTab === 0);
			}, undefined, {timeout: 5000}).catch (function () {}); //a menu command takes a moment to reach the window
		harness.assert ((await getTabState (theApp)).ix === 0, "Next from the last tab goes to the first.");
		await harness.pressAccelerator (theApp, keyPreviousTab);
		harness.assert ((await getTabState (theApp)).ix === 1, "Previous from the first goes to the last.");
		await harness.evaluate (theApp, function () {
			bonbon.closeTab (1); //the empty tab; nothing to reopen from it
			});
		harness.assert ((await harness.getMenuItems (theApp, "Tab")).find (function (item) {return (item.label === "Reopen Closed Tab");}).enabled === false, "An empty tab closing leaves nothing to reopen.");
		harness.assert (await harness.runCommand (theApp, "browserKeys.reopenTab") === false, "Reopen with nothing closed does nothing.");
		harness.assert ((await getTabState (theApp)).ct === 1, "Still one tab.");

		//Open Location
		await theApp.page.click (".divPage"); //the focus is somewhere else
		await harness.pressAccelerator (theApp, "CmdOrCtrl+L");
		const theFocus = await harness.evaluate (theApp, function () {
			const theInput = document.querySelector (".inputAddress");
			return ({flFocused: document.activeElement === theInput, ctSelected: theInput.selectionEnd - theInput.selectionStart, ctChars: theInput.value.length});
			});
		harness.assert (theFocus.flFocused && (theFocus.ctSelected === theFocus.ctChars) && (theFocus.ctChars > 0), "Open Location should focus the address bar with its text selected: " + JSON.stringify (theFocus));
		await harness.screenshot (theApp, pathTool.join (folderShots, "11-browser-keys-open-location.png"));
		await theApp.page.evaluate (function () {
			document.activeElement.blur ();
			});

		//the tabs: home, about, longread, formatting
		await openInNewTab (theApp, "/about.md");
		await openInNewTab (theApp, "/2026/11/09/longread.md", "longread-top-marker");
		await openInNewTab (theApp, "/2026/11/16/formatting.md");
		var theState = await getTabState (theApp);
		harness.assert ((theState.ct === 4) && (theState.ix === 3), "Four tabs, the last in front: " + JSON.stringify (theState));
		await harness.pressKey (theApp, "Control+1");
		harness.assert ((await getTabState (theApp)).ix === 0, "CmdOrCtrl+1 selects the first tab.");
		await harness.pressKey (theApp, "Control+3");
		harness.assert ((await getTabState (theApp)).ix === 2, "CmdOrCtrl+3 selects the third tab.");
		await harness.pressKey (theApp, "Control+8"); //only four tabs
		harness.assert ((await getTabState (theApp)).ix === 2, "CmdOrCtrl+8 with four tabs does nothing.");
		await harness.pressAccelerator (theApp, "CmdOrCtrl+9");
		harness.assert ((await getTabState (theApp)).ix === 3, "CmdOrCtrl+9 selects the last tab.");
		await harness.pressAccelerator (theApp, keyNextTab);
		harness.assert ((await getTabState (theApp)).ix === 0, "Next Tab wraps to the first.");
		await harness.pressAccelerator (theApp, keyPreviousTab);
		harness.assert ((await getTabState (theApp)).ix === 3, "Previous Tab wraps to the last.");
		await harness.pressKey (theApp, "Control+Tab");
		harness.assert ((await getTabState (theApp)).ix === 0, "Ctrl+Tab goes to the next tab.");
		await harness.pressKey (theApp, "Control+Shift+Tab");
		harness.assert ((await getTabState (theApp)).ix === 3, "Ctrl+Shift+Tab goes to the previous tab.");
		await harness.setPref (theApp, "browserKeys.flCtrlTab", false);
		await harness.pressKey (theApp, "Control+Tab");
		harness.assert ((await getTabState (theApp)).ix === 3, "With the preference off Ctrl+Tab leaves the tabs alone.");
		await harness.setPref (theApp, "browserKeys.flCtrlTab", true);

		//Reopen Closed Tab: the long read, scrolled, at its old place
		await harness.pressKey (theApp, "Control+3");
		const yScrolled = await harness.scrollPage (theApp, 700);
		harness.assert (yScrolled > 300, "The long read should scroll.");
		await harness.evaluate (theApp, function () {
			bonbon.closeTab (2);
			});
		theState = await getTabState (theApp);
		harness.assert (theState.ct === 3, "The tab closed.");
		harness.assert (await harness.pressAccelerator (theApp, "CmdOrCtrl+Shift+T") === "Reopen Closed Tab", "The key should find Reopen Closed Tab.");
		await harness.waitForPage (theApp, {url: "/2026/11/09/longread.md", text: "longread-top-marker"});
		theState = await getTabState (theApp);
		harness.assert ((theState.ct === 4) && (theState.ix === 2) && theState.urls [2].endsWith ("/2026/11/09/longread.md"), "The tab should come back at its old place, in front: " + JSON.stringify (theState));
		await theApp.page.waitForFunction (function (y) {
			return (Math.abs (window.scrollY - y) < 5);
			}, yScrolled, {timeout: 5000}).catch (function () {});
		const yBack = (await harness.getState (theApp)).scrollY;
		harness.assert (Math.abs (yBack - yScrolled) < 5, "The page should be where it was scrolled: " + yBack + " against " + yScrolled);
		harness.assert (await harness.runCommand (theApp, "browserKeys.reopenTab") === false, "Nothing more to reopen.");

		//a reopened page that doesn't come leaves no scroll place behind for the next page in that tab
		await harness.evaluate (theApp, function (theOrigin) {
			browserKeysClosedTabs.push ({url: theOrigin + "/no-such-page.md", title: "gone", scrollY: 900, ixTab: 0});
			}, theApp.server.origin);
		await harness.runCommand (theApp, "browserKeys.reopenTab");
		await theApp.page.waitForFunction (function () {
			return (currentTab ().browserKeysReopen === undefined);
			}, undefined, {timeout: 10000});
		await harness.setPref (theApp, "reading-position.flOn", false); //12/5/26 by CC -- the reading-position feature opens the long read where it was left, which is its job; it's the reopen's leftover place this looks for
		await harness.openUrl (theApp, "/2026/11/09/longread.md", {text: "longread-top-marker"});
		await new Promise (function (resolve) {setTimeout (resolve, 500);});
		harness.assert ((await harness.getState (theApp)).scrollY < 5, "A page opened after a reopen that failed should open at the top, not at the old place.");
		await harness.evaluate (theApp, function () {
			bonbon.closeTab ();
			browserKeysClosedTabs = [];
			});

		//the last 25 only, newest first
		await harness.evaluate (theApp, function (theOrigin) {
			for (var i = 0; i < 27; i++) {
				bonbon.newTab ().url = theOrigin + "/closed/" + i; //a tab that says it has a page
				bonbon.closeTab ();
				}
			return (browserKeysClosedTabs.length);
			}, theApp.server.origin).then (function (ct) {
				harness.assert (ct === 25, "The stack should hold 25, not " + ct + ".");
				});
		const urlNewest = await harness.evaluate (theApp, function () {
			return (browserKeysClosedTabs [browserKeysClosedTabs.length - 1].url + " " + browserKeysClosedTabs [0].url);
			});
		harness.assert (urlNewest.endsWith ("/closed/2") && urlNewest.indexOf ("/closed/26") !== -1, "Newest last, the two oldest dropped: " + urlNewest);
		await harness.evaluate (theApp, function () {
			browserKeysClosedTabs = [];
			});

		//Print: the system's dialog is stubbed; what's asked for is checked
		await harness.pressKey (theApp, "Control+3");
		await harness.openUrl (theApp, "/browser-keys-print.md", {text: "print-top-marker"});
		await theApp.electronApp.evaluate (function (electron) {
			const theContents = electron.BrowserWindow.getAllWindows () [0].webContents;
			global.browserKeysPrintCalls = [];
			theContents.print = function (theOptions) {
				global.browserKeysPrintCalls.push (theOptions);
				};
			});
		harness.assert (await harness.pressAccelerator (theApp, "CmdOrCtrl+P") === "Print...", "The key should find Print....");
		await new Promise (function (resolve) {setTimeout (resolve, 500);});
		const thePrintCalls = await theApp.electronApp.evaluate (function () {
			return (global.browserKeysPrintCalls);
			});
		harness.assert ((thePrintCalls.length === 1) && (thePrintCalls [0].silent === false), "Print should ask the window to print, with the dialog: " + JSON.stringify (thePrintCalls));

		//Save as PDF: the save dialog is answered; the PDF is real
		const pathPdf = pathTool.join (folderTemp, "page.pdf");
		await theApp.electronApp.evaluate (function (electron, thePath) {
			global.browserKeysSaveOptions = undefined;
			electron.dialog.showSaveDialog = function (theWindow, theOptions) {
				global.browserKeysSaveOptions = theOptions;
				return (Promise.resolve ({canceled: false, filePath: thePath}));
				};
			}, pathPdf);
		await harness.evaluate (theApp, function () {
			currentTab ().title = "Tricky: title/with * chars?";
			});
		await harness.clickMenuItem (theApp, "File", "Save as PDF...");
		await waitForFile (pathPdf);
		const theSaveOptions = await theApp.electronApp.evaluate (function () {
			return (global.browserKeysSaveOptions);
			});
		harness.assert (pathTool.basename (theSaveOptions.defaultPath) === "Tricky title with chars.pdf", "The file name should come from the title, made safe: " + theSaveOptions.defaultPath);
		const theBytes = fs.readFileSync (pathPdf);
		harness.assert ((theBytes.length > 5000) && (theBytes.slice (0, 5).toString () === "%PDF-"), "The PDF should be a real PDF, not " + theBytes.length + " bytes.");
		const theText = childProcess.execFileSync ("pdftotext", ["-layout", pathPdf, "-"]).toString ();
		harness.assert ((theText.indexOf ("print-top-marker") !== -1) && (theText.indexOf ("print-bottom-marker") !== -1), "The PDF should hold the whole page.");
		harness.assert (theText.replace (/\s+/g, "").indexOf ("(http://localhost/about.md)") !== -1, "A link's address should follow its words.");
		harness.assert (theText.indexOf ("(#") === -1 && theText.indexOf (".md#") === -1, "A link to a place in the same page has no address printed.");
		harness.assert (theText.indexOf ("Link to this heading") === -1, "No heading-link icons on paper.");
		const thePageInfo = childProcess.execFileSync ("pdfinfo", [pathPdf]).toString ();
		const ctPages = Number (/Pages:\s+(\d+)/.exec (thePageInfo) [1]);
		harness.assert (ctPages >= 2, "The page should flow over more than one sheet, not " + ctPages + ".");
		fs.mkdirSync (folderShots, {recursive: true});
		childProcess.execFileSync ("pdftoppm", ["-png", "-r", "60", "-f", "1", "-l", "1", pathPdf, pathTool.join (folderShots, "11-browser-keys-pdf-light")]);

		//dark: the same page on a dark stylesheet comes out black on white
		await harness.evaluate (theApp, function () {
			document.documentElement.dataset.theme = "dark";
			});
		await harness.screenshot (theApp, pathTool.join (folderShots, "11-browser-keys-dark-screen.png"));
		const pathPdfDark = pathTool.join (folderTemp, "dark.pdf");
		await theApp.electronApp.evaluate (function (electron, thePath) {
			electron.dialog.showSaveDialog = function () {
				return (Promise.resolve ({canceled: false, filePath: thePath}));
				};
			}, pathPdfDark);
		await harness.runCommand (theApp, "browserKeys.savePdf");
		await waitForFile (pathPdfDark);
		childProcess.execFileSync ("pdftoppm", ["-png", "-r", "60", "-f", "1", "-l", "1", pathPdfDark, pathTool.join (folderShots, "11-browser-keys-pdf-dark")]);
		const thePpm = childProcess.execFileSync ("pdftoppm", ["-r", "20", "-f", "1", "-l", "1", pathPdfDark]); //a P6 bitmap: the corner is white
		const iBody = thePpm.length - 3 * 10; //the last pixels of the last row: the bottom right corner of the sheet
		harness.assert ((thePpm [iBody] === 255) && (thePpm [iBody + 1] === 255) && (thePpm [iBody + 2] === 255), "The dark page should print on white paper.");

		//the preference off: no addresses at all, Bootstrap's own rule included
		await harness.setPref (theApp, "browserKeys.flPrintLinks", false);
		const pathPdfNoLinks = pathTool.join (folderTemp, "nolinks.pdf");
		await theApp.electronApp.evaluate (function (electron, thePath) {
			electron.dialog.showSaveDialog = function () {
				return (Promise.resolve ({canceled: false, filePath: thePath}));
				};
			}, pathPdfNoLinks);
		await harness.runCommand (theApp, "browserKeys.savePdf");
		await waitForFile (pathPdfNoLinks);
		const theTextNoLinks = childProcess.execFileSync ("pdftotext", ["-layout", pathPdfNoLinks, "-"]).toString ();
		harness.assert ((theTextNoLinks.indexOf ("print-top-marker") !== -1) && (theTextNoLinks.indexOf ("(http") === -1), "With the preference off no address should be printed.");
		await harness.setPref (theApp, "browserKeys.flPrintLinks", true);

		//source view: the first sheet has text, not a blank one before a tall pre
		await harness.openUrl (theApp, "/2026/11/09/longread.md", {text: "longread-top-marker"});
		await theApp.page.click (".buttonSource");
		await theApp.page.waitForSelector (".divPage pre");
		const pathPdfSource = pathTool.join (folderTemp, "source.pdf");
		await theApp.electronApp.evaluate (function (electron, thePath) {
			electron.dialog.showSaveDialog = function () {
				return (Promise.resolve ({canceled: false, filePath: thePath}));
				};
			}, pathPdfSource);
		await harness.runCommand (theApp, "browserKeys.savePdf");
		await waitForFile (pathPdfSource);
		const textFirstSheet = childProcess.execFileSync ("pdftotext", ["-f", "1", "-l", "1", pathPdfSource, "-"]).toString ();
		harness.assert (textFirstSheet.trim ().length > 100, "The first sheet of the source view should have text on it, not " + textFirstSheet.trim ().length + " characters.");
		await theApp.page.click (".buttonSource");

		//Cancelling the save dialog writes nothing
		const pathNone = pathTool.join (folderTemp, "none.pdf");
		await theApp.electronApp.evaluate (function (electron) {
			electron.dialog.showSaveDialog = function () {
				return (Promise.resolve ({canceled: true, filePath: undefined}));
				};
			});
		await harness.runCommand (theApp, "browserKeys.savePdf");
		await new Promise (function (resolve) {setTimeout (resolve, 500);});
		harness.assert (!fs.existsSync (pathNone), "Cancel writes no file.");

		//the preferences
		const theSections = await harness.evaluate (theApp, function () {
			bonbon.showPreferences ();
			return (Array.from (document.querySelectorAll (".inputPref[data-key^='browserKeys.']")).length);
			});
		harness.assert (theSections === 2, "Both preferences should be in the panel.");
		await harness.screenshot (theApp, pathTool.join (folderShots, "11-browser-keys-preferences.png"));
		await harness.evaluate (theApp, function () {
			bonbon.hidePreferences ();
			});
		}
	finally {
		fs.rmSync (folderTemp, {recursive: true, force: true});
		await harness.close (theApp);
		}
	});
