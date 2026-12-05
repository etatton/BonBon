/*  paging.js -- 12/5/26 by CC

	The paging feature (code/features/paging): the arrow keys, the
	sideways swipe and the touch swipe turn the page, and don't when
	they shouldn't: typing in a box, a panel open, a code block that
	scrolls sideways, an empty tab, a pref turned off. Run it from the
	code folder:

		xvfb-run -a node test/paging.js  */

const pathTool = require ("path");
const harness = require ("./harness.js");

const folderShots = (process.env.BONBON_TEST_SHOTS === undefined) ? pathTool.join (__dirname, "output") : process.env.BONBON_TEST_SHOTS;

function wait (ms) {
	return (new Promise (function (resolve) {
		setTimeout (resolve, ms);
		}));
	}
function wheelOnce (theApp, params) { //a trackpad's wheel events, in the page
	return (theApp.page.evaluate (async function (theParams) {
		const theTarget = document.elementFromPoint (theParams.x, theParams.y) || document.body;
		for (var i = 0; i < theParams.ctEvents; i++) {
			theTarget.dispatchEvent (new WheelEvent ("wheel", {deltaX: theParams.dx, deltaY: theParams.dy, deltaMode: 0, clientX: theParams.x, clientY: theParams.y, bubbles: true, cancelable: true, composed: true}));
			await new Promise (function (resolve) {setTimeout (resolve, 16);});
			}
		}, params));
	}
function touchSwipe (theApp, dx, dy, y) { //y: where it starts, below the code block on the middle page
	return (theApp.page.evaluate (function (theParams) {
		function makeTouch (x, y) {
			return (new Touch ({identifier: 1, target: theTarget, clientX: x, clientY: y}));
			}
		const x0 = 400, y0 = theParams.y;
		const theTarget = document.elementFromPoint (x0, y0) || document.body;
		function fire (theType, theTouch, theList) {
			theTarget.dispatchEvent (new TouchEvent (theType, {touches: theList, changedTouches: [theTouch], targetTouches: theList, bubbles: true, cancelable: true}));
			}
		const t0 = makeTouch (x0, y0), t1 = makeTouch (x0 + theParams.dx, y0 + theParams.dy);
		fire ("touchstart", t0, [t0]);
		fire ("touchmove", t1, [t1]);
		fire ("touchend", t1, []);
		}, {dx, dy, y: (y === undefined) ? 300 : y}));
	}
async function currentUrl (theApp) {
	return ((await harness.getState (theApp)).url);
	}
async function waitUrl (theApp, theEnd, theText) {
	await harness.waitForPage (theApp, {url: theEnd, text: theText});
	await wait (800); //past the cooldown
	}

harness.runTest ("paging", async function () {
	const theApp = await harness.launchApp ();
	try {
		await harness.waitForPage (theApp, {text: "Welcome to the BonBon test site"});
		await harness.setPref (theApp, "outline.flOn", false); //12/5/26 by CC -- the Outline comes and goes with a page's headings and moves the page over; this test measures where the page is

		//an empty tab and a non-Markdown page: nothing happens, nothing breaks
		await harness.evaluate (theApp, function () {bonbon.newTab ();});
		await wait (300);
		await harness.pressKey (theApp, "ArrowRight");
		await wait (300);
		harness.assert ((await harness.getState (theApp)).url === undefined, "an empty tab should stay empty.");
		harness.assert (await theApp.page.evaluate (function () {return (document.querySelector (".pagingEdge") === null);}), "no indicator should show in an empty tab.");
		await harness.evaluate (theApp, function () {bonbon.closeTab ();});
		await wait (300);

		//the middle page: neighbors both ways, a wide code block
		await harness.openUrl (theApp, "/paging/middle.md", {text: "paging-middle-marker"});
		await theApp.page.evaluate (function () {document.activeElement.blur ();}); //the address bar keeps the focus after Return, and arrows belong to it
		const urlMiddle = await currentUrl (theApp);
		await theApp.page.mouse.move (300, 600); //over plain text, not the code
		harness.assert (!(await theApp.page.evaluate (function () {return (document.documentElement.scrollWidth > document.documentElement.clientWidth);})), "the window itself shouldn't scroll sideways.");
		const wasOverflow = await theApp.page.evaluate (function () {const p = document.querySelector (".divPage pre"); return (p.scrollWidth > p.clientWidth + 1 && ["auto", "scroll"].indexOf (getComputedStyle (p).overflowX) !== -1);});
		harness.assert (wasOverflow, "the fixture's code block should scroll sideways.");
		const rectPre = await theApp.page.evaluate (function () {const r = document.querySelector (".divPage pre").getBoundingClientRect (); return ({x: Math.round (r.left + 40), y: Math.round (r.top + r.height / 2)});});
		const rectText = {x: 300, y: rectPre.y + 200};

		//idle: the indicator is invisible and doesn't move the layout
		const xPage0 = await theApp.page.evaluate (function () {return (document.querySelector (".divPage").getBoundingClientRect ().left);});

		//the pointer over a code block that scrolls: the key is left alone
		await theApp.page.mouse.move (rectPre.x, rectPre.y);
		await harness.pressKey (theApp, "ArrowRight");
		await wait (700);
		harness.assert (await currentUrl (theApp) === urlMiddle, "the arrow shouldn't page over a code block that scrolls sideways.");

		//a modifier held: left alone
		await theApp.page.mouse.move (rectText.x, rectText.y);
		await harness.pressKey (theApp, "Alt+ArrowRight");
		await harness.pressKey (theApp, "Shift+ArrowRight");
		await wait (500);
		harness.assert (await currentUrl (theApp) === urlMiddle, "modified arrows shouldn't page.");

		//focus in the address bar: left alone
		await theApp.page.click (".inputAddress");
		await harness.pressKey (theApp, "ArrowRight");
		await wait (500);
		harness.assert (await currentUrl (theApp) === urlMiddle, "an arrow in the address bar shouldn't page.");
		await theApp.page.evaluate (function () {document.activeElement.blur ();});

		//the real find bar is open (Cmd+F), and the reader clicked the page: left alone
		await harness.pressAccelerator (theApp, "CmdOrCtrl+F");
		await wait (300);
		harness.assert (await theApp.page.evaluate (function () {return (document.querySelector (".divFindBar.showing") !== null);}), "Cmd+F should open the find bar.");
		await theApp.page.mouse.click (300, 700);
		await theApp.page.evaluate (function () {document.activeElement.blur ();});
		await harness.pressKey (theApp, "ArrowRight");
		await wait (500);
		harness.assert (await currentUrl (theApp) === urlMiddle, "an arrow with the find bar open shouldn't page.");
		await harness.pressKey (theApp, "Escape");
		await theApp.page.evaluate (function () {document.querySelector (".divFindBar").classList.remove ("showing");}); //in case Escape went elsewhere
		await theApp.page.evaluate (function () {document.activeElement.blur ();});

		//the site search bar and the typeahead are showing: left alone
		for (const theSelector of [".divSearchBar", ".divTypeahead"]) {
			await theApp.page.evaluate (function (s) {document.querySelector (s).classList.add ("showing"); document.activeElement.blur ();}, theSelector);
			await harness.pressKey (theApp, "ArrowRight");
			await wait (500);
			harness.assert (await currentUrl (theApp) === urlMiddle, "an arrow with " + theSelector + " showing shouldn't page.");
			await theApp.page.evaluate (function (s) {document.querySelector (s).classList.remove ("showing");}, theSelector);
			}

		//the preferences panel is in the list, and it's open: left alone
		const prefsNow = await harness.getPrefs (theApp);
		await harness.evaluate (theApp, function () {bonbon.showPreferences ();});
		harness.assert (await theApp.page.locator (".inputPref[data-key='paging.flKeys']").count () === 1, "the keys preference should be in the panel.");
		harness.assert (await theApp.page.locator (".inputPref[data-key='paging.flSwipe']").count () === 1, "the swipe preference should be in the panel.");
		await theApp.page.evaluate (function () {document.activeElement.blur ();});
		await harness.pressKey (theApp, "ArrowRight");
		await wait (500);
		harness.assert (await currentUrl (theApp) === urlMiddle, "an arrow with the preferences open shouldn't page.");
		await harness.evaluate (theApp, function () {bonbon.hidePreferences ();});

		//the right arrow goes next, with the chevron
		await theApp.page.mouse.move (rectText.x, rectText.y);
		await harness.pressKey (theApp, "ArrowRight");
		await wait (200);
		harness.assert (await theApp.page.evaluate (function () {const e = document.querySelector (".pagingEdge"); return (e !== null && e.classList.contains ("pagingEdgeNext") && e.classList.contains ("pagingEdgeGo") && e.querySelector (".fa-chevron-right") !== null);}), "a chevron should slide in on the right.");
		await harness.screenshot (theApp, pathTool.join (folderShots, "10-paging-next.png"));
		await waitUrl (theApp, "/2026/11/09/longread.md", "longread-top-marker");
		harness.assert (await theApp.page.evaluate (function () {return (getComputedStyle (document.querySelector (".pagingEdge")).visibility);}) === "hidden", "the indicator should be gone when idle.");
		const xPage1 = await theApp.page.evaluate (function () {return (document.querySelector (".divPage").getBoundingClientRect ().left);});
		harness.assert (Math.abs (xPage1 - xPage0) < 2, "the indicator shouldn't move the page.");

		//the left arrow goes back: the long read's neighbor before it, in the table of contents, is the welcome page
		await harness.pressKey (theApp, "ArrowLeft");
		await waitUrl (theApp, "/2026/11/02/welcome.md", "welcome-aboard-marker");

		//a sideways swipe on the trackpad, from the welcome page (next is the long read)
		await theApp.page.mouse.move (300, 500);
		await wheelOnce (theApp, {x: 300, y: 500, dx: 20, dy: 0, ctEvents: 15}); //300 pixels, once: one page, not many
		await waitUrl (theApp, "/2026/11/09/longread.md", "longread-top-marker");
		harness.assert (await currentUrl (theApp) === theApp.server.origin + "/2026/11/09/longread.md", "one swipe should go one page.");

		//shift and the mouse wheel is sideways scrolling, not a swipe
		await theApp.page.evaluate (function () {
			const theTarget = document.elementFromPoint (300, 500) || document.body;
			theTarget.dispatchEvent (new WheelEvent ("wheel", {deltaX: 100, deltaY: 0, deltaMode: 0, shiftKey: true, clientX: 300, clientY: 500, bubbles: true, cancelable: true, composed: true}));
			theTarget.dispatchEvent (new WheelEvent ("wheel", {deltaX: 100, deltaY: 0, deltaMode: 0, shiftKey: true, clientX: 300, clientY: 500, bubbles: true, cancelable: true, composed: true}));
			});
		await wait (800);
		harness.assert (await currentUrl (theApp) === theApp.server.origin + "/2026/11/09/longread.md", "shift plus the wheel shouldn't page.");

		//ordinary vertical scrolling, and a mostly-vertical diagonal one, don't page
		await wheelOnce (theApp, {x: 300, y: 500, dx: 0, dy: 40, ctEvents: 20});
		await wheelOnce (theApp, {x: 300, y: 500, dx: 30, dy: 40, ctEvents: 20});
		await wait (800);
		harness.assert (await currentUrl (theApp) === theApp.server.origin + "/2026/11/09/longread.md", "vertical scrolling shouldn't page.");

		//a swipe back (fingers right)
		await wait (400);
		await wheelOnce (theApp, {x: 300, y: 500, dx: -20, dy: 1, ctEvents: 12});
		await waitUrl (theApp, "/2026/11/02/welcome.md", "welcome-aboard-marker");

		//a swipe over the code block that scrolls: left alone
		await harness.openUrl (theApp, "/paging/middle.md", {text: "paging-middle-marker"});
		await theApp.page.evaluate (function () {document.activeElement.blur ();}); //the address bar keeps the focus after Return, and arrows belong to it
		await wait (800);
		const rectPre2 = await theApp.page.evaluate (function () {const r = document.querySelector (".divPage pre").getBoundingClientRect (); return ({x: Math.round (r.left + 40), y: Math.round (r.top + r.height / 2)});});
		await wheelOnce (theApp, {x: rectPre2.x, y: rectPre2.y, dx: 30, dy: 0, ctEvents: 15});
		await wait (800);
		harness.assert (await currentUrl (theApp) === urlMiddle, "a swipe over a code block that scrolls shouldn't page.");

		//a touch swipe
		await touchSwipe (theApp, -150, 5, rectPre2.y + 200);
		await waitUrl (theApp, "/2026/11/09/longread.md", "longread-top-marker");
		await touchSwipe (theApp, 20, 0); //too short
		await touchSwipe (theApp, 150, 120); //too diagonal
		await wait (800);
		harness.assert (await currentUrl (theApp) === theApp.server.origin + "/2026/11/09/longread.md", "short and diagonal touches shouldn't page.");
		await touchSwipe (theApp, 150, 0); //back
		await waitUrl (theApp, "/2026/11/02/welcome.md", "welcome-aboard-marker");

		//no neighbor: a bump, and we stay
		await harness.openUrl (theApp, "/paging/solo.md", {text: "paging-solo-marker"});
		await theApp.page.evaluate (function () {document.activeElement.blur ();}); //the address bar keeps the focus after Return, and arrows belong to it
		await wait (800);
		await theApp.page.mouse.move (300, 600);
		await harness.pressKey (theApp, "ArrowRight");
		await wait (150);
		harness.assert (await theApp.page.evaluate (function () {const e = document.querySelector (".pagingEdge"); return (e !== null && e.classList.contains ("pagingEdgeBump"));}), "a page without a neighbor should bump.");
		await harness.screenshot (theApp, pathTool.join (folderShots, "10-paging-bump.png"));
		await wait (800);
		harness.assert (await currentUrl (theApp) === theApp.server.origin + "/paging/solo.md", "no neighbor, no move.");

		//dark stylesheet screenshot
		await harness.openUrl (theApp, "/paging/middle.md", {text: "paging-middle-marker"});
		await theApp.page.evaluate (function () {document.activeElement.blur ();}); //the address bar keeps the focus after Return, and arrows belong to it
		await wait (800);
		await theApp.page.evaluate (function () {
			});
		await theApp.page.emulateMedia ({colorScheme: "dark"}); //the bundled stylesheet's own dark rules
		await theApp.page.mouse.move (300, 700);
		await harness.pressKey (theApp, "ArrowLeft");
		await wait (200);
		await harness.screenshot (theApp, pathTool.join (folderShots, "10-paging-dark.png"));
		await waitUrl (theApp, "/2026/11/02/welcome.md", "welcome-aboard-marker");
		await theApp.page.emulateMedia ({colorScheme: "light"});

		//the prefs turn it off
		await harness.setPref (theApp, "paging.flKeys", false);
		await harness.pressKey (theApp, "ArrowRight");
		await wait (900);
		harness.assert (await currentUrl (theApp) === theApp.server.origin + "/2026/11/02/welcome.md", "with the keys off, the arrow shouldn't page.");
		await harness.setPref (theApp, "paging.flKeys", true);
		await harness.setPref (theApp, "paging.flSwipe", false);
		await wheelOnce (theApp, {x: 300, y: 500, dx: 20, dy: 0, ctEvents: 15});
		await touchSwipe (theApp, -150, 0);
		await wait (900);
		harness.assert (await currentUrl (theApp) === theApp.server.origin + "/2026/11/02/welcome.md", "with swipes off, a swipe shouldn't page.");
		await harness.pressKey (theApp, "ArrowRight"); //keys still work
		await waitUrl (theApp, "/2026/11/09/longread.md", "longread-top-marker");

		harness.assert (theApp.pageErrors.length === 0, "the window shouldn't have had errors: " + theApp.pageErrors.join ("; "));
		}
	finally {
		await harness.close (theApp);
		}
	});
