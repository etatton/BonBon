/*  outline.js -- 12/5/26 by CC

	The outline feature (features/outline): the page's headings in the
	sidebar, clicking one scrolls there and sets the address, the heading
	being read is highlighted, sections fold, a page with under two
	headings has no outline, View > Outline shows and hides it.  */

const pathTool = require ("path");
const harness = require ("./harness.js");

const folderShots = (process.env.BONBON_TEST_SHOTS === undefined) ? pathTool.join (__dirname, "output") : process.env.BONBON_TEST_SHOTS;

async function waitFor (fn, message, ctMs) {
	const whenStop = Date.now () + (ctMs === undefined ? 5000 : ctMs);
	while (Date.now () < whenStop) {
		if (await fn ()) {
			return;
			}
		await new Promise (function (resolve) {
			setTimeout (resolve, 50);
			});
		}
	throw new Error ("Timed out: " + message);
	}

harness.runTest ("outline", async function () {
	const theApp = await harness.launchApp ();
	const thePage = theApp.page;
	try {
		await harness.waitForPage (theApp, {text: "Welcome to the BonBon test site"});
		harness.assert ((await thePage.locator (".divOutlineRow").count ()) === 3, "the home page has three headings, so three rows.");
		harness.assert ((await harness.getMenuItems (theApp, "View")).some (function (theItem) {
			return ((theItem.label === "Outline") && (theItem.accelerator === "CmdOrCtrl+Shift+O"));
			}), "View should have Outline, with its key.");

		//an empty tab does nothing harmful
		await harness.evaluate (theApp, function () {
			bonbon.newTab ();
			});
		await new Promise (function (resolve) {
			setTimeout (resolve, 300);
			});
		harness.assert ((await thePage.locator (".divOutline").count ()) === 0, "an empty tab has no outline.");
		await harness.pressAccelerator (theApp, "CmdOrCtrl+Shift+O"); //off, then on, on an empty tab
		await harness.pressAccelerator (theApp, "CmdOrCtrl+Shift+O");
		harness.assert (theApp.pageErrors.length === 0, "toggling on an empty tab shouldn't throw: " + theApp.pageErrors.join ("; "));

		//a long read: all its headings, indented
		await harness.openUrl (theApp, "/2026/11/09/longread.md", {text: "longread-top-marker"});
		await waitFor (async function () {
			return ((await thePage.locator (".divOutline").count ()) === 1);
			}, "the outline of the long read");
		const ctHeadings = await thePage.locator (".divPage h1, .divPage h2, .divPage h3, .divPage h4, .divPage h5, .divPage h6").count ();
		harness.assert ((await thePage.locator (".divOutlineRow").count ()) === ctHeadings, "every heading should be in the outline: " + ctHeadings);
		const theLevels = await thePage.$$eval (".divOutlineRow", function (theRows) {
			return (theRows.map (function (theRow) {
				return (theRow.dataset.level + ":" + theRow.style.paddingLeft);
				}));
			});
		harness.assert (theLevels [0] === "1:0px", "the h1 is at the left: " + theLevels [0]);
		harness.assert (theLevels.indexOf ("6:60px") !== -1, "the h6 is five steps in: " + theLevels.join (","));

		//the links carry the page's own address, not the shell's
		const hrefRow = await thePage.locator (".divOutlineRow a").nth (2).getAttribute ("href");
		const urlTab = await harness.evaluate (theApp, function () {
			return (bonbon.currentTab ().url);
			});
		harness.assert (hrefRow.indexOf ("http://") === 0 && hrefRow.indexOf ("index.html") === -1 && hrefRow.indexOf (urlTab) === 0, "an outline link should point into the page: " + hrefRow);
		harness.assert ((await thePage.locator (".divOutlineRow a").nth (2).evaluate (function (theLink) {
			return (theLink.href);
			})).indexOf ("file:") === -1, "no outline link should be a file: address.");

		//clicking: scrolls smoothly, address gets the hash, row is current
		const theTarget = thePage.locator (".divOutlineRow", {hasText: "Part 5: The table of contents"});
		await theTarget.locator ("a").click ();
		const idTarget = await theTarget.getAttribute ("data-id");
		await waitFor (async function () {
			return ((await thePage.inputValue (".inputAddress")).endsWith ("#" + idTarget));
			}, "the address bar to get the hash");
		await waitFor (async function () {
			return ((await harness.getState (theApp)).scrollY > 500);
			}, "the page to scroll");
		await waitFor (async function () {
			const theGeometry = await thePage.evaluate (function (id) {
				return ({top: document.getElementById (id).getBoundingClientRect ().top, chrome: parseInt (getComputedStyle (document.documentElement).getPropertyValue ("--chromeHeight"))});
				}, idTarget);
			return ((theGeometry.top >= theGeometry.chrome) && (theGeometry.top < theGeometry.chrome + 40));
			}, "the heading to land just under the chrome");
		harness.assert ((await thePage.locator (".divOutlineRow.outlineCurrent").getAttribute ("data-id")) === idTarget, "the clicked heading should be the current one.");
		harness.assert ((await harness.evaluate (theApp, function () {
			return (currentTab ().url);
			})).endsWith ("#" + idTarget), "the tab's address should have the hash.");
		await harness.screenshot (theApp, pathTool.join (folderShots, "07-outline-clicked.png"));

		//reading: scrolling the page moves the highlight
		await harness.scrollPage (theApp, 0);
		await waitFor (async function () {
			return ((await thePage.locator (".divOutlineRow.outlineCurrent").getAttribute ("data-level")) === "1");
			}, "the top of the page to highlight the title");
		const yPart8 = await thePage.evaluate (function () {
			const theHeading = Array.from (document.querySelectorAll (".divPage h2")).find (function (theItem) {
				return (theItem.textContent.indexOf ("Part 8") !== -1);
				});
			return (theHeading.getBoundingClientRect ().top + window.scrollY);
			});
		await harness.scrollPage (theApp, yPart8 - 100);
		await waitFor (async function () {
			return ((await thePage.locator (".divOutlineRow.outlineCurrent a").textContent ()).indexOf ("Part 8") !== -1);
			}, "reading Part 8 to highlight it");
		harness.assert ((await thePage.locator (".divOutlineRow.outlineCurrent").count ()) === 1, "one row is current.");

		//folding
		const idPart1 = await thePage.locator (".divOutlineRow", {hasText: "Part 1: Tabs"}).getAttribute ("data-id");
		const theRowPart1 = thePage.locator (".divOutlineRow[data-id='" + idPart1 + "']");
		const theRowDetails = thePage.locator (".divOutlineRow", {hasText: "Details about tabs"});
		harness.assert (await theRowDetails.isVisible (), "the section's child is showing.");
		const buttonPart1 = theRowPart1.locator ("button.outlineFold");
		harness.assert ((await buttonPart1.getAttribute ("aria-expanded")) === "true", "an open section's fold button says so.");
		await buttonPart1.focus ();
		await thePage.keyboard.press ("Enter"); //the keyboard folds too
		harness.assert (!(await theRowDetails.isVisible ()), "folding hides the child.");
		harness.assert ((await buttonPart1.getAttribute ("aria-expanded")) === "false", "a folded section's fold button says so.");
		await theRowPart1.locator ("button.outlineFold").click ();
		harness.assert (await theRowDetails.isVisible (), "unfolding shows it again.");
		harness.assert ((await theRowDetails.locator ("button.outlineFoldNone").count ()) === 1, "a heading with nothing under it has no fold arrow.");

		//a long outline scrolls inside the panel, long text gets an ellipsis and a tooltip
		await harness.openUrl (theApp, "/outline/many.md", {text: "many-top-marker"});
		await waitFor (async function () {
			return ((await thePage.locator (".divOutlineRow").count ()) === 62);
			}, "the 62 rows of the long outline");
		const theList = await thePage.evaluate (function () {
			const divList = document.querySelector (".divOutlineList");
			return ({scrollHeight: divList.scrollHeight, clientHeight: divList.clientHeight, pageScrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth});
			});
		harness.assert (theList.scrollHeight > theList.clientHeight + 100, "the outline should scroll inside its panel.");
		harness.assert (theList.pageScrollWidth <= theList.innerWidth, "the outline shouldn't make the window scroll sideways.");
		const theLong = await thePage.evaluate (function () {
			const aLong = Array.from (document.querySelectorAll (".aOutlineItem")).find (function (theLink) {
				return (theLink.textContent.indexOf ("extremely long") !== -1);
				});
			return ({clipped: aLong.scrollWidth > aLong.clientWidth, title: aLong.title, ellipsis: getComputedStyle (aLong).textOverflow, same: aLong.title === aLong.textContent});
			});
		harness.assert (theLong.clipped && (theLong.ellipsis === "ellipsis") && theLong.same, "long heading text is clipped with an ellipsis and a full title: " + JSON.stringify (theLong));
		const yBefore = await thePage.evaluate (function () {
			return (document.querySelector (".divPage").getBoundingClientRect ().left);
			});
		await harness.screenshot (theApp, pathTool.join (folderShots, "07-outline-long.png"));

		//following the page far down brings the current row into view in the panel
		await harness.scrollPage (theApp, "bottom");
		await waitFor (async function () {
			return ((await thePage.locator (".divOutlineRow.outlineCurrent a").textContent ()) === "Last stop");
			}, "the bottom of the page to highlight the last heading");
		const flRowVisible = await thePage.evaluate (function () {
			const rectList = document.querySelector (".divOutlineList").getBoundingClientRect ();
			const rectRow = document.querySelector (".divOutlineRow.outlineCurrent").getBoundingClientRect ();
			return ((rectRow.top >= rectList.top - 1) && (rectRow.bottom <= rectList.bottom + 1));
			});
		harness.assert (flRowVisible, "the current row should be kept in sight inside the panel.");
		harness.assert (yBefore > 0, "the page column is somewhere.");

		//a page with one heading has no outline, and no sidebar
		await harness.openUrl (theApp, "/outline/single.md", {text: "one-heading-marker"});
		await waitFor (async function () {
			return ((await thePage.locator (".divOutline").count ()) === 0);
			}, "no outline for a single heading");
		harness.assert (!(await thePage.evaluate (function () {
			return (document.body.classList.contains ("sidebarShowing"));
			})), "with no outline the sidebar isn't there.");

		//a non-Markdown page
		await harness.openUrl (theApp, "/files/data.json");
		await new Promise (function (resolve) {
			setTimeout (resolve, 300);
			});
		harness.assert ((await thePage.locator (".divOutline").count ()) === 0, "a JSON page has no outline.");

		//View > Outline hides and shows it
		await harness.openUrl (theApp, "/2026/11/09/longread.md", {text: "longread-top-marker"});
		await waitFor (async function () {
			return ((await thePage.locator (".divOutline").count ()) === 1);
			}, "the outline is back");
		await harness.pressAccelerator (theApp, "CmdOrCtrl+Shift+O");
		await waitFor (async function () {
			return ((await thePage.locator (".divOutline").count ()) === 0);
			}, "the key hides the outline");
		harness.assert ((await harness.getPrefs (theApp)).prefs ["outline.flOn"] === false, "the choice is a pref.");
		harness.assert ((await harness.getMenuItems (theApp, "View")).find (function (theItem) {
			return (theItem.label === "Outline");
			}).checked === false, "the menu item is unchecked.");
		await harness.pressAccelerator (theApp, "CmdOrCtrl+Shift+O");
		await waitFor (async function () {
			return ((await thePage.locator (".divOutline").count ()) === 1);
			}, "the key shows the outline");

		//the key shows the outline when the calendar is the panel showing, and leaves the pref on
		await harness.setPref (theApp, "flCalendar", true);
		await harness.evaluate (theApp, function () {
			bonbon.showSidebarPanel ("calendar");
			});
		await waitFor (async function () {
			return (((await thePage.locator (".divOutline").count ()) === 0) && (await thePage.locator (".divCalendar").isVisible ()));
			}, "the calendar to be the panel showing");
		await harness.pressAccelerator (theApp, "CmdOrCtrl+Shift+O");
		await waitFor (async function () {
			return ((await thePage.locator (".divOutline").count ()) === 1);
			}, "the first key press to show the outline over the calendar");
		harness.assert ((await harness.getPrefs (theApp)).prefs ["outline.flOn"] === true, "showing it leaves the pref on.");
		await harness.setPref (theApp, "flCalendar", false);

		//a narrow window has no outline; a wide one has it again
		await theApp.electronApp.evaluate (function (electron) {
			electron.BrowserWindow.getAllWindows ().filter (function (theWindow) {return (theWindow.isVisible ());}) [0].setSize (700, 700);
			});
		await waitFor (async function () {
			return ((await thePage.locator (".divOutline").count ()) === 0);
			}, "the outline to leave a narrow window");
		harness.assert (!(await thePage.evaluate (function () {
			return (document.body.classList.contains ("sidebarShowing"));
			})), "a narrow window has no sidebar for it.");
		await theApp.electronApp.evaluate (function (electron) {
			electron.BrowserWindow.getAllWindows ().filter (function (theWindow) {return (theWindow.isVisible ());}) [0].setSize (1000, 700);
			});
		await waitFor (async function () {
			return ((await thePage.locator (".divOutline").count ()) === 1);
			}, "the outline to come back in a wide window");

		//the depth pref
		await harness.setPref (theApp, "outline.maxLevel", 2);
		await waitFor (async function () {
			return ((await thePage.locator (".divOutlineRow[data-level='3']").count ()) === 0);
			}, "headings under level 2 leave the outline");
		harness.assert ((await thePage.locator (".divOutlineRow[data-level='2']").count ()) > 0, "level 2 stays.");
		await harness.setPref (theApp, "outline.maxLevel", 6);

		//dark stylesheet
		await harness.evaluate (theApp, function () {
			document.documentElement.setAttribute ("data-theme", "dark");
			});
		await thePage.click (".divOutlineRow a >> nth=3");
		await new Promise (function (resolve) {
			setTimeout (resolve, 1200);
			});
		await harness.screenshot (theApp, pathTool.join (folderShots, "07-outline-dark.png"));
		harness.assert (theApp.pageErrors.length === 0, "the shell shouldn't have thrown: " + theApp.pageErrors.join ("; "));
		}
	finally {
		await harness.close (theApp);
		}
	});
