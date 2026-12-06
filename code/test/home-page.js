/*  home-page.js -- 12/6/26 by CC

	The home page a copy of the app was seeded with (main.js, THE HOME
	PAGE WE USED TO SHIP).

	1. A data folder whose config.json has the home page Dave's app
	ships: after the app starts, the file names the one this app ships.

	2. A data folder whose config.json has an address the person chose:
	the file is as it was.

	The harness's BONBON_HOME_URL keeps the page the app actually opens
	on the fixture server, so nothing here goes to the network.

	Run it from the code folder:

		xvfb-run -a node test/home-page.js  */

const fs = require ("fs");
const pathTool = require ("path");
const harness = require ("./harness.js");

const urlShipped = JSON.parse (fs.readFileSync (pathTool.join (__dirname, "..", "config.json")).toString ()).urlHomePage;

async function homePageAfterStart (theServer, urlBefore) {
	const theApp = await harness.launchApp ({server: theServer, config: {urlHomePage: urlBefore}});
	try {
		await harness.waitForPage (theApp, {text: "Welcome to the BonBon test site"});
		return (JSON.parse (fs.readFileSync (pathTool.join (theApp.dataFolder, "config.json")).toString ()).urlHomePage);
		}
	finally {
		await harness.close (theApp);
		}
	}

harness.runTest ("home-page", async function () {
	const theServer = await harness.startServer ();
	try {
		const urlMine = "https://example.com/mine.md";
		var urlAfter = await homePageAfterStart (theServer, "https://dave.writersweb.org/");
		harness.assert (urlAfter === urlShipped, "a home page an earlier copy shipped should become " + urlShipped + "; it is " + urlAfter);
		urlAfter = await homePageAfterStart (theServer, urlMine);
		harness.assert (urlAfter === urlMine, "a home page the person chose should be left alone; it is " + urlAfter);
		}
	finally {
		await theServer.close ();
		}
	});
