/*  odd-titles.js -- 12/30/26 by CC

	A page's front matter can have a title that YAML doesn't read as
	text: a year (title: 1984) is a number, a day (title: 2026-10-13) is
	a date, and a line with nothing after the colon is null. The History
	menu and the typeahead both expect text. A blank title stopped the
	menus from being built, and since the page was in the saved history
	the app then didn't open a window, every time it was started.

		xvfb-run -a node test/odd-titles.js  */

const fs = require ("fs");
const os = require ("os");
const pathTool = require ("path");
const harness = require ("./harness.js");

async function getHistoryLabels (theApp) {
	return (await theApp.electronApp.evaluate (function ({Menu}) {
		const theMenu = Menu.getApplicationMenu ();
		const theHistory = (theMenu === null) ? undefined : theMenu.items.find (function (theItem) {
			return (theItem.label === "History");
			});
		return ((theHistory === undefined) ? undefined : theHistory.submenu.items.map (function (theItem) {
			return (theItem.label);
			}));
		}));
	}

harness.runTest ("odd titles", async function () {
	const dataFolder = fs.mkdtempSync (pathTool.join (os.tmpdir (), "bonbon-test-")); //kept between the two launches
	var theApp = await harness.launchApp ({dataFolder});
	try {
		await harness.waitForPage (theApp, {text: "Welcome to the BonBon test site"});
		await harness.openUrl (theApp, "/titles/blank.md", {text: "blank-title-marker"});
		harness.assert ((await harness.getState (theApp)).title.endsWith ("/titles/blank.md"), "a page with a blank title should be named by its address.");
		await harness.openUrl (theApp, "/titles/date.md", {text: "date-title-marker"});
		harness.assert ((await harness.getState (theApp)).title === "2026-10-13", "a date should be the title as it was written, not " + (await harness.getState (theApp)).title + ".");
		await harness.openUrl (theApp, "/titles/number.md", {text: "number-title-marker"});
		harness.assert ((await harness.getState (theApp)).title === "1984", "a number should be the title.");
		const theLabels = await getHistoryLabels (theApp);
		harness.assert ((theLabels !== undefined) && theLabels.includes ("1984") && theLabels.includes ("2026-10-13"), "the pages should be in the History menu: " + JSON.stringify (theLabels));

		await theApp.page.fill (".inputAddress", "198"); //the typeahead looks through the titles
		await theApp.page.locator (".divTypeaheadRow", {hasText: "1984"}).waitFor ({timeout: 5000});
		harness.assert (theApp.pageErrors.length === 0, "the shell shouldn't have thrown: " + theApp.pageErrors.join ("; "));
		}
	finally {
		await harness.close (theApp);
		}

	/*  A history an earlier copy saved, with the titles as YAML had them.  */

	const when = new Date ().toISOString ();
	const theList = [null, 1984].map (function (title, ix) {
		return ({url: "http://localhost/titles/old" + ix + ".md", title, when});
		});
	["history.json", "urlHistory.json"].forEach (function (fname) {
		fs.writeFileSync (pathTool.join (dataFolder, fname), JSON.stringify (theList));
		});
	theApp = await harness.launchApp ({dataFolder});
	try {
		await harness.waitForPage (theApp, {text: "Welcome to the BonBon test site"});
		const theLabels = await getHistoryLabels (theApp);
		harness.assert ((theLabels !== undefined) && theLabels.includes ("1984"), "the menus should be built from an older history: " + JSON.stringify (theLabels));
		await theApp.page.fill (".inputAddress", "198");
		await theApp.page.locator (".divTypeaheadRow", {hasText: "1984"}).waitFor ({timeout: 5000});
		harness.assert (theApp.pageErrors.length === 0, "the shell shouldn't have thrown: " + theApp.pageErrors.join ("; "));
		}
	finally {
		await harness.close (theApp);
		fs.rmSync (dataFolder, {recursive: true, force: true});
		}
	});
