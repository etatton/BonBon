/*  privacy.js -- 12/5/26 by CC

	The hit counter as a preference (features/privacy). The harness
	points the counter at the fixture server's /hello, so the test can
	see whether the app asked for it.

	1. A new reader: the app starts, /hello is asked for once, with the
	words the Preferences panel says are sent. The panel has a Privacy
	section with the checkbox, on, and a description that names the
	host. Turning it off there is saved in prefs.json.

	2. The app again, on the same data folder: the pref is off, and
	/hello is never asked for.

	Run it from the code folder:

		xvfb-run -a node test/privacy.js

	The picture goes in test/output, or where BONBON_TEST_SHOTS says.  */

const fs = require ("fs");
const os = require ("os");
const pathTool = require ("path");
const harness = require ("./harness.js");

const folderShots = (process.env.BONBON_TEST_SHOTS === undefined) ? pathTool.join (__dirname, "output") : process.env.BONBON_TEST_SHOTS;
const prefKey = "privacy.flHitCounter";

function getHellos (theServer) {
	return (theServer.requests.filter (function (theRequest) {
		return (theRequest.path.indexOf ("/hello") === 0);
		}));
	}

harness.runTest ("privacy", async function () {
	const dataFolder = fs.mkdtempSync (pathTool.join (os.tmpdir (), "bonbon-test-privacy-"));
	const theServer = await harness.startServer ();
	try {
		//1. on, as it comes
		var theApp = await harness.launchApp ({server: theServer, dataFolder});
		try {
			await harness.waitForPage (theApp, {text: "Welcome to the BonBon test site"});
			await theApp.page.waitForTimeout (500);
			var theHellos = getHellos (theServer);
			harness.assert (theHellos.length === 1, "with the pref as it comes, the app should tell the counter once at startup; it asked " + theHellos.length + " times.");
			const theConfig = await harness.evaluate (theApp, function () {
				return ({urlForHitCounter: bonbon.getConfig ().urlForHitCounter, flPref: bonbon.prefs.get ("privacy.flHitCounter")});
				});
			harness.assert (theConfig.flPref === true, "the pref should be on until the reader turns it off.");
			const theParams = new URL (theHellos [0].path, theServer.origin).searchParams;
			harness.assert ((theParams.get ("group") === "scripting") && (theParams.get ("url") === theConfig.urlForHitCounter) && (theParams.get ("referer") === "") && (Array.from (theParams.keys ()).length === 3), "the request should say what the panel says it does, and no more: " + theHellos [0].path);

			await harness.pressAccelerator (theApp, "CmdOrCtrl+,");
			await theApp.page.waitForSelector (".divPref[data-key='" + prefKey + "']");
			const thePref = await theApp.page.evaluate (function (theKey) {
				const divPref = document.querySelector (".divPref[data-key='" + theKey + "']");
				return ({
					section: divPref.closest (".divPrefsSection").querySelector (".divPrefsSectionTitle").textContent,
					label: divPref.querySelector (".labelPref").textContent,
					description: divPref.querySelector (".divPrefDescription").textContent,
					flChecked: divPref.querySelector (".inputPref").checked
					});
				}, prefKey);
			harness.assert ((thePref.section === "Privacy") && (thePref.label === "Tell the developer's counter each time BonBon starts") && thePref.flChecked, "Preferences should have the checkbox under Privacy, checked: " + JSON.stringify (thePref));
			harness.assert ((thePref.description.indexOf ("One request to localhost:" + theServer.port + " ") === 0) && (thePref.description.indexOf ("group=scripting") !== -1) && (thePref.description.indexOf ("url=" + theConfig.urlForHitCounter) !== -1), "its description should name the host and what's sent: " + thePref.description);
			await theApp.page.locator (".divPref[data-key='" + prefKey + "']").scrollIntoViewIfNeeded ();
			await harness.screenshot (theApp, pathTool.join (folderShots, "20-handler-gallery-privacy-pref.png"));
			await theApp.page.click (".inputPref[data-key='" + prefKey + "']");
			await theApp.page.waitForFunction (function () {
				return (bonbon.prefs.get ("privacy.flHitCounter") === false);
				});
			await theApp.page.waitForTimeout (300); //the app writes prefs.json
			harness.assert ((await harness.getPrefs (theApp)).prefs [prefKey] === false, "unchecking it should be saved in prefs.json.");
			harness.assert (getHellos (theServer).length === 1, "turning it off shouldn't make a request of its own.");
			harness.assert (theApp.pageErrors.length === 0, "the shell shouldn't have thrown: " + theApp.pageErrors.join ("; "));
			}
		finally {
			await harness.close (theApp);
			}

		//2. off: the app starts and the counter isn't told
		theServer.requests.length = 0;
		theApp = await harness.launchApp ({server: theServer, dataFolder});
		try {
			await harness.waitForPage (theApp, {text: "Welcome to the BonBon test site"});
			await harness.openUrl (theApp, "/about.md", {text: "Colophon"});
			await theApp.page.waitForTimeout (1000);
			harness.assert (theServer.requests.length > 0, "the app should have asked the server for its pages.");
			harness.assert (getHellos (theServer).length === 0, "with the pref off, the counter shouldn't be asked for at all: " + JSON.stringify (getHellos (theServer)));
			harness.assert (theApp.pageErrors.length === 0, "the shell shouldn't have thrown: " + theApp.pageErrors.join ("; "));
			}
		finally {
			await harness.close (theApp);
			}
		}
	finally {
		await theServer.close ();
		fs.rmSync (dataFolder, {recursive: true, force: true});
		}
	});
