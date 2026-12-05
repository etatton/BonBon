/*  focus-mode.js -- 12/5/26 by CC -- the Focus Mode feature, code/features/focus-mode: View > Focus Mode hides all the chrome, the mouse at the top brings it back, Escape leaves, the choice is remembered  */

const pathTool = require ("path");
const harness = require ("./harness.js");

const folderShots = (process.env.BONBON_TEST_SHOTS === undefined) ? pathTool.join (__dirname, "output") : process.env.BONBON_TEST_SHOTS;
const msAnimation = 500;

function wait (ms) {
	return (new Promise (function (resolve) {setTimeout (resolve, ms);}));
	}

function getLayout (theApp) { //where the chrome and the page are, and whether they can be seen
	return (harness.evaluate (theApp, function () {
		const rectChrome = document.querySelector (".divChrome").getBoundingClientRect ();
		const rectPage = document.querySelector (".divPage").getBoundingClientRect ();
		const rectColumn = document.querySelector (".page").getBoundingClientRect ();
		const styleChrome = getComputedStyle (document.querySelector (".divChrome"));
		return ({
			chromeBottom: rectChrome.bottom, chromeVisibility: styleChrome.visibility,
			pageTop: rectPage.top, pageLeft: rectPage.left, pageRight: rectPage.right, columnLeft: rectColumn.left, columnRight: rectColumn.right,
			windowWidth: document.documentElement.clientWidth, chromeHeightVar: getComputedStyle (document.body).getPropertyValue ("--chromeHeight"),
			flOn: document.body.classList.contains ("focusmodeOn"), flPeek: document.body.classList.contains ("focusmodePeek"),
			hintOpacity: (document.querySelector (".divFocusModeHint") === null) ? undefined : getComputedStyle (document.querySelector (".divFocusModeHint")).opacity
			});
		}));
	}

harness.runTest ("focus mode", async function () {
	const theApp = await harness.launchApp ();
	try {
		await harness.waitForPage (theApp, {text: "Welcome to the BonBon test site"});
		await harness.openUrl (theApp, "/2026/11/09/longread.md", {text: "longread-top-marker"});
		const before = await getLayout (theApp);
		harness.assert (!before.flOn && before.chromeBottom > 60 && before.chromeVisibility === "visible", "the chrome should show to begin with.");
		const itemsBefore = await harness.getMenuItems (theApp, "View");
		const itemMenu = itemsBefore.filter (function (theItem) {return (theItem.label === "Focus Mode");}) [0];
		harness.assert (itemMenu !== undefined && itemMenu.accelerator === "CmdOrCtrl+Shift+F" && itemMenu.type === "checkbox" && !itemMenu.checked, "View should have an unchecked Focus Mode checkbox on CmdOrCtrl+Shift+F.");
		harness.assert ((await theApp.page.locator (".divMoreMenuItem[data-feature-command='focus-mode.toggle']").count ()) === 1, "the three-dots menu should have it too.");

		await harness.pressAccelerator (theApp, "CmdOrCtrl+Shift+F"); //in
		await wait (msAnimation);
		const inside = await getLayout (theApp);
		harness.assert (inside.flOn && inside.chromeBottom <= 0 && inside.chromeVisibility === "hidden", "the chrome should be off the top and hidden in focus mode.");
		harness.assert (inside.pageTop < before.pageTop - 40 && inside.pageTop < 100, "the page should start near the top, it's at " + inside.pageTop + ".");
		harness.assert (inside.chromeHeightVar.trim () !== "", "--chromeHeight should be set.");
		harness.assert (Math.abs ((inside.pageLeft + inside.pageRight) / 2 - inside.windowWidth / 2) < 3, "the text should be centered: " + JSON.stringify (inside));
		harness.assert ((await harness.getPrefs (theApp)).prefs ["focus-mode.flOn"] === true, "the choice should be in prefs.json.");
		harness.assert (inside.hintOpacity !== undefined && Number (inside.hintOpacity) > 0.5, "the hint should show on entry.");
		harness.assert ((await harness.getMenuItems (theApp, "View")).filter (function (theItem) {return (theItem.label === "Focus Mode");}) [0].checked, "the menu item should be checked.");
		for (const sel of [".divTabBar", ".divAddressBar", ".divBookmarksBar", ".divSidebar", ".divLinkStatus"]) {
			const flGone = await harness.evaluate (theApp, function (theSel) {
				const theElement = document.querySelector (theSel);
				const theStyle = getComputedStyle (theElement);
				const theRect = theElement.getBoundingClientRect ();
				return (theStyle.display === "none" || theStyle.visibility === "hidden" || theRect.bottom <= 0);
				}, sel);
			harness.assert (flGone, sel + " should be hidden.");
			}
		await harness.screenshot (theApp, pathTool.join (folderShots, "04-focus-mode-hint.png"));
		await wait (2300);
		harness.assert (Number ((await getLayout (theApp)).hintOpacity) < 0.05, "the hint should fade after two seconds.");
		await harness.screenshot (theApp, pathTool.join (folderShots, "04-focus-mode-reading.png"));

		await theApp.page.mouse.move (400, 300); //peek: the mouse at the top edge
		await theApp.page.mouse.move (400, 1);
		await wait (msAnimation);
		const peeking = await getLayout (theApp);
		harness.assert (peeking.flPeek && peeking.chromeBottom > 60 && peeking.chromeVisibility === "visible", "the chrome should slide in with the mouse at the top.");
		harness.assert (peeking.pageTop === inside.pageTop, "the page shouldn't move while the chrome is out.");
		await harness.screenshot (theApp, pathTool.join (folderShots, "04-focus-mode-peek.png"));
		await theApp.page.mouse.move (400, 400);
		await wait (msAnimation);
		const gone = await getLayout (theApp);
		harness.assert (!gone.flPeek && gone.chromeBottom <= 0, "the chrome should go again when the mouse does.");

		await harness.pressKey (theApp, "Escape"); //out
		await wait (msAnimation);
		const out = await getLayout (theApp);
		harness.assert (!out.flOn && out.chromeBottom > 60 && out.chromeVisibility === "visible", "Escape should leave focus mode.");
		harness.assert (Math.abs (out.pageTop - before.pageTop) < 2, "the page should be back where it was.");
		harness.assert ((await harness.getPrefs (theApp)).prefs ["focus-mode.flOn"] === false, "leaving should be saved.");

		await harness.pressKey (theApp, "Escape"); //Escape outside focus mode does nothing
		harness.assert ((await getLayout (theApp)).flOn === false, "Escape shouldn't turn it on.");

		//Escape in the find bar closes the bar first and stays in focus mode
		await harness.setPref (theApp, "focus-mode.flOn", true);
		await wait (msAnimation);
		await harness.pressAccelerator (theApp, "CmdOrCtrl+F");
		await wait (200);
		harness.assert (await harness.evaluate (theApp, function () {return (document.activeElement.classList.contains ("inputFind"));}), "the find bar should have the focus.");
		await harness.pressKey (theApp, "Escape");
		harness.assert ((await getLayout (theApp)).flOn, "Escape typed in a field shouldn't leave focus mode.");

		//an empty tab and a non-Markdown page
		await harness.evaluate (theApp, function () {document.activeElement.blur ();});
		await harness.evaluate (theApp, function () {bonbon.newTab ();});
		await wait (msAnimation);
		const empty = await getLayout (theApp);
		harness.assert (empty.flOn && empty.flPeek, "an empty tab should be in focus mode with the chrome in for an address.");
		await harness.evaluate (theApp, function () {document.activeElement.blur ();});
		await theApp.page.mouse.move (300, 400);
		await wait (msAnimation);
		harness.assert (!(await getLayout (theApp)).flPeek, "the chrome should go from an empty tab when the field lets go.");
		await theApp.page.mouse.move (300, 0);
		await wait (msAnimation);
		harness.assert ((await getLayout (theApp)).flPeek, "the chrome should come back over an empty tab too.");
		await theApp.page.mouse.move (300, 400);
		await wait (msAnimation);
		//a new tab takes an address: the chrome comes in and the field has the focus
		await harness.pressAccelerator (theApp, "CmdOrCtrl+T");
		await wait (msAnimation);
		const newTab = await getLayout (theApp);
		harness.assert (newTab.flPeek && newTab.chromeBottom > 60, "a new tab should bring the chrome in.");
		harness.assert (await harness.evaluate (theApp, function () {return (document.activeElement.classList.contains ("inputAddress"));}), "a new tab's address field should have the focus.");
		await theApp.page.keyboard.type ("a");
		harness.assert ((await harness.evaluate (theApp, function () {return (document.querySelector (".inputAddress").value);})) === "a", "typing in a new tab should reach the address field.");
		await harness.evaluate (theApp, function () {document.querySelector (".inputAddress").value = "";});
		await theApp.page.mouse.move (300, 400);
		//an address typed and a page come: the chrome goes away again with the mouse in the page
		await harness.openUrl (theApp, "/2026/11/09/longread.md", {text: "longread-top-marker"});
		await wait (msAnimation);
		const typed = await getLayout (theApp);
		harness.assert (!typed.flPeek && typed.chromeBottom <= 0, "after Return the chrome should go away: " + JSON.stringify (typed));
		//the find bar opened under a peeked chrome is on top of it
		await theApp.page.mouse.move (300, 0);
		await wait (msAnimation);
		await harness.pressAccelerator (theApp, "CmdOrCtrl+F");
		await wait (msAnimation);
		const flFindVisible = await harness.evaluate (theApp, function () {
			const rect = document.querySelector (".divFindBar .inputFind").getBoundingClientRect ();
			const theElement = document.elementFromPoint (rect.left + rect.width / 2, rect.top + rect.height / 2);
			return (theElement !== null && theElement.closest (".divFindBar") !== null);
			});
		harness.assert (flFindVisible, "the find bar should be above a peeked chrome.");
		await harness.pressKey (theApp, "Escape"); //closes the find bar
		await harness.evaluate (theApp, function () {document.activeElement.blur ();});
		//the mouse leaving the window upward from a little below the edge
		await theApp.page.mouse.move (300, 400);
		await wait (msAnimation);
		await harness.evaluate (theApp, function () {
			document.body.dispatchEvent (new MouseEvent ("mouseout", {bubbles: true, clientY: 20, relatedTarget: null}));
			});
		await wait (msAnimation);
		harness.assert ((await getLayout (theApp)).flPeek, "leaving the window by the top should bring the chrome in.");
		await theApp.page.mouse.move (300, 0); //the chrome in, to type an address
		await wait (msAnimation);
		await harness.openUrl (theApp, "/files/data.json", {});
		await wait (msAnimation);
		harness.assert ((await getLayout (theApp)).flOn, "still in focus mode on a page handler's page.");
		await harness.pressKey (theApp, "Escape");
		await wait (msAnimation);
		harness.assert (!(await getLayout (theApp)).flOn, "Escape works over any page.");
		harness.assert (theApp.pageErrors.length === 0, "the shell shouldn't have thrown: " + theApp.pageErrors.join ("; "));

		//the Preferences panel has it
		await harness.evaluate (theApp, function () {bonbon.showPreferences ();});
		harness.assert ((await theApp.page.locator (".inputPref[data-key='focus-mode.flOn']").count ()) === 1 && (await theApp.page.locator (".inputPref[data-key='focus-mode.flHint']").count ()) === 1, "the Preferences panel should have both prefs.");
		await harness.evaluate (theApp, function () {bonbon.hidePreferences ();});
		}
	finally {
		await harness.close (theApp);
		}

	//remembered between launches
	const dataFolder = require ("fs").mkdtempSync (pathTool.join (require ("os").tmpdir (), "bonbon-test-"));
	const theServer = await harness.startServer ();
	var theApp2 = await harness.launchApp ({dataFolder, server: theServer});
	try {
		await harness.waitForPage (theApp2, {text: "Welcome to the BonBon test site"});
		await harness.setPref (theApp2, "focus-mode.flOn", true);
		}
	finally {
		await theApp2.electronApp.close ();
		}
	theApp2 = await harness.launchApp ({dataFolder, server: theServer});
	try {
		await harness.waitForPage (theApp2, {text: "Welcome to the BonBon test site"});
		await wait (msAnimation);
		const again = await getLayout (theApp2);
		harness.assert (again.flOn && again.chromeBottom <= 0, "focus mode should still be on after a restart.");
		}
	finally {
		await harness.close (theApp2);
		await theServer.close ();
		require ("fs").rmSync (dataFolder, {recursive: true, force: true});
		}
	});
