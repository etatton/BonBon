/*  smoke.js -- 12/5/26 by CC

	The first test, and the pattern for the others: start the app on the
	fixture site, see that the home page is drawn with the chrome around
	it, follow a link, take a picture. Run it from the code folder:

		xvfb-run -a node test/smoke.js

	The picture goes in test/output, or where BONBON_TEST_SHOTS says.  */

const pathTool = require ("path");
const harness = require ("./harness.js");

const folderShots = (process.env.BONBON_TEST_SHOTS === undefined) ? pathTool.join (__dirname, "output") : process.env.BONBON_TEST_SHOTS;

harness.runTest ("smoke", async function () {
	const theApp = await harness.launchApp ();
	try {
		await harness.waitForPage (theApp, {url: theApp.server.urlHome, text: "Welcome to the BonBon test site"}); //a new data folder has no tabs, so the app opens the home page
		var theText = await harness.getPageText (theApp);
		harness.assert (theText.indexOf ("Fixture Home") !== -1, "the home page's title, from {{page.title}}, should be in the page.");
		harness.assert (theText.indexOf ("{{page.title}}") === -1, "the macro itself shouldn't be in the page.");
		harness.assert ((await theApp.page.inputValue (".inputAddress")) === theApp.server.urlHome, "the address bar should have the home page's address.");
		harness.assert ((await theApp.page.locator (".divTabs > *").count ()) === 1, "there should be one tab.");
		harness.assert ((await theApp.page.locator (".divPage img").count ()) >= 1, "the home page's image should be in the page.");
		await harness.screenshot (theApp, pathTool.join (folderShots, "00-baseline.png"));

		await theApp.page.click (".divPage a[href$='welcome.md']"); //follow a link, as a reader would
		const urlWelcome = await harness.waitForPage (theApp, {url: "/2026/11/02/welcome.md", text: "welcome-aboard-marker"});
		harness.assert (urlWelcome === theApp.server.origin + "/2026/11/02/welcome.md", "the link should lead to the welcome page, not " + urlWelcome + ".");
		harness.assert ((await harness.getState (theApp)).title === "Welcome aboard", "the window's title should be the page's.");
		await harness.screenshot (theApp, pathTool.join (folderShots, "01-followed-link.png"));

		await harness.openUrl (theApp, "/about.md", {text: "Colophon"}); //and an address typed in the address bar
		harness.assert (theApp.pageErrors.length === 0, "the shell shouldn't have thrown: " + theApp.pageErrors.join ("; "));
		}
	finally {
		await harness.close (theApp);
		}
	});
