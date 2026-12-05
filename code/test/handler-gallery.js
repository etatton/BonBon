/*  handler-gallery.js -- 12/5/26 by CC

	The page handlers that come with the app now, and the Page Handlers
	panel (features/handler-gallery). The real app, on the fixture site:

	1. The new handlers draw their kinds of file: a .csv with quotes,
	commas and line ends inside fields; an .opml outline with link,
	feed and include nodes (and the site's table of contents still
	works, and the tab still has the XML for View Source); an .ics
	calendar; .yaml and .toml files, and a YAML file the handler
	doesn't read, which falls back to a listing with no dialog. What a
	file says is text in the page, never markup.

	2. Tools > Page Handlers... on an empty tab: the panel lists what's
	installed and leaves the tab alone.

	3. Install Handler from URL...: an http address is refused, and one
	over 200 KB; the handler is shown, with its size, origin and
	SHA-256, before anything is written; a click made by script
	installs nothing; changing the address throws away what was shown;
	a real click installs the bytes that were shown, with the
	config.json beside them; the reader's handler is then the one a
	.csv page gets.

	4. Off and on, an address that doesn't say what it's for, Markdown
	refused, Uninstall.

	5. What the review can't be made to hide: a redirect to a plain
	http address is never asked for; a line with its end behind a few
	hundred spaces wraps, so the box only scrolls down; characters
	that can't be seen are counted and drawn as their numbers. And one
	panel at a time: Preferences opening, or Find, closes this one.

	Run it from the code folder:

		xvfb-run -a node test/handler-gallery.js

	The pictures go in test/output, or where BONBON_TEST_SHOTS says.  */

const crypto = require ("crypto");
const fs = require ("fs");
const pathTool = require ("path");
const http = require ("http");
const harness = require ("./harness.js");

const folderShots = (process.env.BONBON_TEST_SHOTS === undefined) ? pathTool.join (__dirname, "output") : process.env.BONBON_TEST_SHOTS;
const folderSystemHandlers = pathTool.join (__dirname, "..", "handlers", "system");

harness.runTest ("handler-gallery", async function () {
	const theApp = await harness.launchApp ();
	const thePage = theApp.page;
	const theOrigin = theApp.server.origin;
	const folderUser = pathTool.join (theApp.dataFolder, "handlers", "user");
	function getTab () { //what the tab in front holds
		return (thePage.evaluate (function () {
			return ({kind: currentTab ().kind, title: currentTab ().title, url: currentTab ().url, flListing: currentTab ().flListing === true, source: currentTab ().source});
			}));
		}
	function countRequests (thePart) {
		return (theApp.server.requests.filter (function (theRequest) {
			return (theRequest.path.indexOf (thePart) !== -1);
			}).length);
		}
	async function getRows () { //the panel's list, as the reader sees it
		await thePage.waitForSelector (".handlerGalleryList .handlerGalleryFooter");
		return (thePage.evaluate (function () {
			return (Array.from (document.querySelectorAll (".handlerGalleryRow")).map (function (divRow) {
				const inputOn = divRow.querySelector (".handlerGalleryInputOn");
				return ({extension: divRow.dataset.extension, where: divRow.dataset.where, facts: divRow.querySelector (".handlerGalleryRowFacts").textContent, flOn: (inputOn === null) ? undefined : inputOn.checked});
				}));
			}));
		}
	function findRow (theRows, theWhere, theExtension) {
		return (theRows.find (function (item) {
			return ((item.where === theWhere) && (item.extension === theExtension));
			}));
		}
	async function getIt (theUrl) { //type the address in the install view and press Get It; waits for the answer
		await thePage.fill (".handlerGalleryInputUrl", theUrl);
		await thePage.click (".handlerGalleryButtonGet");
		await thePage.waitForFunction (function () {
			const divStatus = document.querySelector (".handlerGalleryStatus");
			return ((divStatus !== null) && (divStatus.textContent !== "Getting it...") && (divStatus.textContent.indexOf ("It has to be") !== 0));
			});
		return (thePage.textContent (".handlerGalleryStatus"));
		}
	try {
		await harness.waitForPage (theApp, {text: "Welcome to the BonBon test site"});
		await theApp.electronApp.evaluate (function (electron) { //Uninstall puts a handler's folder in the system's trash, and deletes it when there's no trash. A test doesn't leave things in the trash of whoever runs it, so here there's none
			electron.shell.trashItem = function () {
				return (Promise.reject (new Error ("no trash in a test")));
				};
			});

		//1. THE NEW HANDLERS. csv: a real parser
		await harness.openUrl (theApp, "/files/people.csv", {text: "csv-fixture-marker"});
		var theTab = await getTab ();
		harness.assert (theTab.kind === "handler", "a .csv page should be drawn by its handler; its kind is " + theTab.kind + ".");
		const theTable = await thePage.evaluate (function () {
			const theRows = Array.from (document.querySelectorAll (".divPage table tr")).map (function (theRow) {
				return (Array.from (theRow.children).map (function (theCell) {
					return (theCell.tagName + ":" + theCell.innerText);
					}));
				});
			return ({rows: theRows, ctBold: document.querySelectorAll (".divPage table b").length, ctTables: document.querySelectorAll (".divPage table").length});
			});
		harness.assert ((theTable.ctTables === 1) && (theTable.rows.length === 4), "the .csv should be one table of four rows, the empty line skipped: " + JSON.stringify (theTable));
		harness.assert (theTable.rows [0].join ("|") === "TH:name|TH:role|TH:notes, with a comma|TH:", "the first row should be the headings, a quoted comma kept: " + JSON.stringify (theTable.rows [0]));
		harness.assert (theTable.rows [1].join ("|") === "TD:Winer, Dave|TD:developer|TD:said \"ship it\"\nand meant it|TD:", "quotes, a doubled quote and a line end inside a field should be read: " + JSON.stringify (theTable.rows [1]));
		harness.assert ((theTable.rows [2] [1] === "TD:<b>mathematician</b> & poet") && (theTable.ctBold === 0), "markup in a field is text, not markup: " + JSON.stringify (theTable.rows [2]));
		harness.assert (theTable.rows [3].length === 4, "a short row is filled out to the widest: " + JSON.stringify (theTable.rows));
		await harness.screenshot (theApp, pathTool.join (folderShots, "20-handler-gallery-csv-page.png"));

		//opml: an outline, with links; the XML is still there for View Source
		await harness.openUrl (theApp, "/files/reading.opml", {text: "opml-fixture-marker"});
		theTab = await getTab ();
		harness.assert ((theTab.kind === "handler") && (theTab.title === "Reading list & feeds"), "an .opml page should be an outline named for its title: " + JSON.stringify ({kind: theTab.kind, title: theTab.title}));
		harness.assert ((typeof theTab.source === "string") && (theTab.source.indexOf ("<opml") !== -1), "the tab should still have the XML, for View Source.");
		const theOutline = await thePage.evaluate (function () {
			const divPage = document.querySelector (".divPage");
			return ({
				ctTop: divPage.querySelectorAll (":scope > ul > li").length,
				ctNested: divPage.querySelectorAll ("ul ul ul li").length,
				links: Array.from (divPage.querySelectorAll ("a")).map (function (theLink) {
					return (theLink.textContent + " -> " + theLink.getAttribute ("href"));
					}),
				ctScripts: divPage.querySelectorAll ("script, b").length,
				text: divPage.innerText
				});
			});
		harness.assert ((theOutline.ctTop === 5) && (theOutline.ctNested === 1), "the outline should be nested lists, five lines at the top and one three deep: " + JSON.stringify (theOutline));
		harness.assert (theOutline.links.join ("\n") === ["Scripting News -> " + theOrigin + "/about.md", "feed -> " + theOrigin + "/rss.xml", "The welcome page -> " + theOrigin + "/2026/11/02/welcome.md", "The site's table of contents -> " + theOrigin + "/.well-known/toc.opml"].join ("\n"), "link, feed and include nodes should be links, and a javascript: address shouldn't: " + JSON.stringify (theOutline.links));
		harness.assert ((theOutline.ctScripts === 0) && (theOutline.text.indexOf ("Bold words & a alert(1)tag") !== -1), "HTML in a node's text loses its tags and runs nothing: " + theOutline.text);
		await thePage.click (".divPage a[href$='welcome.md']");
		await harness.waitForPage (theApp, {url: "/2026/11/02/welcome.md", text: "welcome-aboard-marker"});
		const theNeighbors = await harness.evaluate (theApp, function () {
			return (bonbon.getNeighbors ());
			});
		harness.assert ((theNeighbors.urlPrev !== undefined) && (theNeighbors.urlNext !== undefined), "the site's table of contents, an OPML file the app reads itself, should still give the arrows: " + JSON.stringify (theNeighbors));

		//ics: the events in order, by day
		await harness.openUrl (theApp, "/files/meetings.ics", {text: "ics-fixture-marker"});
		const theCalendar = await thePage.evaluate (function () {
			const divPage = document.querySelector (".divPage");
			return ({
				kind: currentTab ().kind,
				title: currentTab ().title,
				days: Array.from (divPage.querySelectorAll ("h3")).map (function (theHeading) {
					return (theHeading.textContent);
					}),
				events: Array.from (divPage.querySelectorAll ("li")).map (function (theItem) {
					return (theItem.innerText.replace (/\s+/g, " ").trim ());
					})
				});
			});
		harness.assert ((theCalendar.kind === "handler") && (theCalendar.title === "Fixture calendar"), "an .ics page should be a calendar named for itself: " + JSON.stringify (theCalendar));
		harness.assert (theCalendar.days.join ("|") === "Monday, December 7, 2026|Tuesday, December 8, 2026", "the events should be under their days, in order: " + JSON.stringify (theCalendar.days));
		harness.assert ((theCalendar.events.length === 3) && (theCalendar.events [0].indexOf ("All day Release day") === 0) && (theCalendar.events [1].indexOf ("9:30 AM to 10:00 AM (UTC) Standup") === 0), "an all-day event comes first, then the morning's: " + JSON.stringify (theCalendar.events));
		harness.assert (theCalendar.events [2] === "2:00 PM to 3:30 PM (America/New_York) Design review, part two (repeats every week) Room <3> Bring the mockups. And a very long line that the format folds onto the next line.", "an event's place and notes, a folded line put back together, an alarm's lines left out: " + theCalendar.events [2]);

		//yaml and toml: tables of names and values; a YAML file with anchors is a listing, and no dialog
		await harness.openUrl (theApp, "/files/settings.yaml", {text: "yaml-fixture-marker"});
		const theYaml = await thePage.evaluate (function () {
			const divPage = document.querySelector (".divPage");
			return ({
				kind: currentTab ().kind,
				title: currentTab ().title,
				ctNestedTables: divPage.querySelectorAll ("table table").length,
				ctListItems: divPage.querySelectorAll ("li").length,
				href: divPage.querySelector ("a").getAttribute ("href"),
				text: divPage.innerText
				});
			});
		harness.assert ((theYaml.kind === "handler") && (theYaml.title === "The fixture settings") && (theYaml.ctNestedTables === 3) && (theYaml.ctListItems === 6) && (theYaml.href === "https://example.com/home"), "a .yaml page should be a table, with tables and lists inside it: " + JSON.stringify (theYaml));
		harness.assert ((theYaml.text.indexOf ("a: colon, and a # that isn't a comment") !== -1) && (theYaml.text.indexOf ("Ada <Lovelace>") !== -1) && (theYaml.text.indexOf ("where it starts") === -1), "quoted text is kept whole, a comment is left out: " + theYaml.text);
		await harness.openUrl (theApp, "/files/anchors.yaml", {text: "yaml-fallback-marker"});
		theTab = await getTab ();
		harness.assert ((theTab.kind === "handler") && theTab.flListing, "a YAML file the handler doesn't read should be a listing: " + JSON.stringify ({kind: theTab.kind, flListing: theTab.flListing}));
		harness.assert ((await thePage.locator (".divAlertDialog:visible").count ()) === 0, "and there should be no dialog about it.");
		harness.assert (fs.readFileSync (pathTool.join (folderSystemHandlers, "yml", "handler.js")).equals (fs.readFileSync (pathTool.join (folderSystemHandlers, "yaml", "handler.js"))), "the yml handler should be the yaml handler, the same file.");
		await harness.openUrl (theApp, "/files/site.toml", {text: "toml-fixture-marker"});
		const theToml = await thePage.evaluate (function () {
			const divPage = document.querySelector (".divPage");
			return ({
				kind: currentTab ().kind,
				title: currentTab ().title,
				sections: Array.from (divPage.querySelectorAll ("h3")).map (function (theHeading) {
					return (theHeading.textContent);
					}),
				ctTables: divPage.querySelectorAll ("table").length,
				ctListItems: divPage.querySelectorAll ("li").length,
				text: divPage.innerText
				});
			});
		harness.assert ((theToml.kind === "handler") && (theToml.title === "The fixture site") && (theToml.sections.join ("|") === "owner|pages") && (theToml.ctTables === 3) && (theToml.ctListItems === 2), "a .toml page should be a table for the top and one for each section: " + JSON.stringify (theToml));
		harness.assert ((theToml.text.indexOf ("Ada <Lovelace>") !== -1) && (theToml.text.indexOf ("{ x = 1, y = 2 }") !== -1) && (theToml.text.indexOf ("the first") === -1), "text is kept whole, a table in braces is shown as written, comments are left out: " + theToml.text);

		//the calendar again, in a dark stylesheet, for the picture
		await thePage.emulateMedia ({colorScheme: "dark"});
		await harness.openUrl (theApp, "/files/meetings.ics", {text: "ics-fixture-marker"});
		await harness.screenshot (theApp, pathTool.join (folderShots, "20-handler-gallery-ics-page-dark.png"));
		await thePage.emulateMedia ({colorScheme: "light"});

		//2. THE PANEL, ON AN EMPTY TAB
		await harness.evaluate (theApp, function () {
			bonbon.newTab ();
			});
		const theItems = await harness.getMenuItems (theApp, "Tools");
		harness.assert ((theItems !== undefined) && theItems.some (function (item) {
			return ((item.label === "Page Handlers...") && (item.accelerator === undefined));
			}), "Tools should have Page Handlers..., with no key: " + JSON.stringify (theItems));
		harness.assert ((await thePage.locator (".handlerGalleryPanel").count ()) === 0, "the panel shouldn't be in the window until it's asked for.");
		await harness.clickMenuItem (theApp, "Tools", "Page Handlers...");
		var theRows = await getRows ();
		harness.assert (theRows.filter (function (item) {
			return (item.where === "system");
			}).map (function (item) {
				return (item.extension);
				}).join (" ") === "csv ics js json opml toml yaml yml", "the panel should list the handlers that come with the app: " + JSON.stringify (theRows));
		harness.assert (!theRows.some (function (item) {
			return (item.where === "user");
			}) && ((await thePage.textContent (".handlerGalleryNone")).indexOf ("None yet") === 0), "and none of the reader's, yet.");
		theTab = await getTab ();
		harness.assert ((theTab.url === undefined) && ((await harness.getState (theApp)).ctTabs === 2), "opening the panel on an empty tab should leave the tab as it was: " + JSON.stringify (theTab));
		await harness.screenshot (theApp, pathTool.join (folderShots, "20-handler-gallery-list.png"));

		//3. INSTALL FROM AN ADDRESS. What isn't https is refused before anything is asked for; what's too big is refused when the server says how big
		await thePage.click (".handlerGalleryButtonInstallFromUrl");
		await thePage.waitForSelector (".handlerGalleryInputUrl");
		harness.assert ((await thePage.inputValue (".handlerGalleryInputUrl")) === "", "the address box should start empty, nothing put in it for the reader.");
		var theStatus = await getIt ("http://example.com/handlers/csv/handler.js");
		harness.assert (theStatus.indexOf ("only be installed from an https address") !== -1, "an http address that isn't this computer's should be refused: " + theStatus);
		theStatus = await getIt ("file:///etc/passwd");
		harness.assert (theStatus.indexOf ("only be installed from an https address") !== -1, "a file address should be refused: " + theStatus);
		theStatus = await getIt (theOrigin + "/handlers/toobig/handler.js");
		harness.assert (theStatus.indexOf ("bigger than 200 KB") !== -1, "a handler over 200 KB should be refused: " + theStatus);
		theStatus = await getIt (theOrigin + "/handlers/nothing/handler.js");
		harness.assert (theStatus.indexOf ("the server said 404") !== -1, "an address with nothing at it should say so: " + theStatus);
		harness.assert ((await thePage.locator (".handlerGalleryReview > *").count ()) === 0, "nothing should be shown to install after a refusal.");

		const urlHandler = theOrigin + "/handlers/csv/handler.js";
		const theBytes = fs.readFileSync (pathTool.join (harness.folderFixtures, "handlers", "csv", "handler.js"));
		const theHash = crypto.createHash ("sha256").update (theBytes).digest ("hex");
		theStatus = await getIt (urlHandler);
		await thePage.waitForSelector (".handlerGalleryButtonInstall");
		const theReview = await thePage.evaluate (function () {
			function getText (theSelector) {
				const theElement = document.querySelector (theSelector);
				return ((theElement === null) ? undefined : theElement.textContent);
				}
			const preCode = document.querySelector (".handlerGalleryCode");
			return ({
				warning: getText (".handlerGalleryWarning"),
				from: getText (".handlerGalleryFactFrom"),
				size: getText (".handlerGalleryFactSize"),
				hash: getText (".handlerGalleryFactHash"),
				extension: document.querySelector (".handlerGalleryInputExtension").value,
				effect: getText (".handlerGalleryEffect"),
				code: preCode.textContent,
				ctCodeElements: preCode.children.length,
				flScrolls: getComputedStyle (preCode).overflowY === "auto",
				config: getText (".handlerGalleryConfig"),
				reach: getText (".handlerGalleryReach")
				});
			});
		harness.assert (theReview.warning === "This is a program. Install it only if you trust where it came from.", "the warning should be there, in those words: " + theReview.warning);
		harness.assert ((theReview.from === urlHandler) && (theReview.hash === theHash) && (theReview.size.indexOf (theBytes.length.toLocaleString ("en-US") + " bytes") !== -1), "the origin, the size and the SHA-256 should be the file's: " + JSON.stringify ({from: theReview.from, size: theReview.size, hash: theReview.hash}));
		harness.assert ((theReview.code === theBytes.toString ()) && (theReview.ctCodeElements === 0) && theReview.flScrolls, "the whole program should be shown, as text, in a box that scrolls.");
		harness.assert ((theReview.extension === "csv") && (theReview.effect === "It will be used in place of BonBon's own .csv handler."), "the extension comes from the address, and the panel says what installing changes: " + JSON.stringify ({extension: theReview.extension, effect: theReview.effect}));
		harness.assert ((theReview.config !== undefined) && (theReview.config.indexOf ("hello-from-config") !== -1), "the config.json beside the handler should be shown too.");
		harness.assert (theReview.reach.indexOf ("can't read or write your files") !== -1, "the panel should say what a handler can reach.");
		harness.assert (!fs.existsSync (pathTool.join (folderUser, "csv")), "looking at a handler shouldn't install it.");
		await thePage.evaluate (function () {
			document.querySelector (".handlerGalleryCode").scrollTop = 0;
			});
		await harness.screenshot (theApp, pathTool.join (folderShots, "20-handler-gallery-review.png"));

		//a click a script makes isn't the reader's
		await thePage.evaluate (function () {
			document.querySelector (".handlerGalleryButtonInstall").click ();
			});
		await thePage.waitForTimeout (300);
		harness.assert (!fs.existsSync (pathTool.join (folderUser, "csv")) && ((await thePage.locator (".handlerGalleryButtonInstall").count ()) === 1), "a click made by script shouldn't install anything.");

		//the address changed: what was shown is put away, and its ticket is no good
		const theTicket = await thePage.evaluate (function () {
			return (handlerGalleryFetched.ticket);
			});
		await thePage.type (".handlerGalleryInputUrl", "x");
		harness.assert (((await thePage.locator (".handlerGalleryReview > *").count ()) === 0) && ((await thePage.textContent (".handlerGalleryStatus")).indexOf ("get it again") !== -1), "changing the address should take the handler that was shown away.");
		const theOldTicketAnswer = await harness.evaluate (theApp, function (ticket) {
			return (bonbon.invoke ("handler-gallery.install", ticket, "csv"));
			}, theTicket);
		harness.assert ((theOldTicketAnswer.flOk === false) && !fs.existsSync (pathTool.join (folderUser, "csv")), "a handler that was put away can't be installed: " + JSON.stringify (theOldTicketAnswer));

		//the reader's own click installs what was shown
		await getIt (urlHandler);
		await thePage.click (".handlerGalleryButtonInstall");
		theRows = await getRows ();
		harness.assert (fs.readFileSync (pathTool.join (folderUser, "csv", "handler.js")).equals (theBytes), "the file installed should be the bytes that were shown.");
		harness.assert (JSON.parse (fs.readFileSync (pathTool.join (folderUser, "csv", "config.json")).toString ()).greeting === "hello-from-config", "its config.json should be installed beside it.");
		const theInstall = JSON.parse (fs.readFileSync (pathTool.join (folderUser, "csv", "install.json")).toString ());
		harness.assert ((theInstall.url === urlHandler) && (theInstall.sha256 === theHash), "install.json should say where it came from: " + JSON.stringify (theInstall));
		var theRow = findRow (theRows, "user", "csv");
		harness.assert ((theRow !== undefined) && theRow.flOn && (theRow.facts.indexOf ("Installed from localhost:" + theApp.server.port) === 0) && (theRow.facts.indexOf ("Used in place of BonBon's.") !== -1), "the list should have the reader's csv handler, on, and say where it's from: " + JSON.stringify (theRow));
		harness.assert (findRow (theRows, "system", "csv").facts === "Comes with BonBon. Yours is used in its place.", "and say BonBon's csv handler is the one passed over: " + JSON.stringify (findRow (theRows, "system", "csv")));
		harness.assert ((await thePage.textContent (".handlerGalleryNote")).indexOf ("Installed.") === 0, "and say it was installed.");
		await harness.screenshot (theApp, pathTool.join (folderShots, "20-handler-gallery-installed.png"));

		//Escape closes the panel; the reader's handler is the one a .csv page gets, with its config
		await harness.pressKey (theApp, "Escape");
		harness.assert ((await thePage.locator (".handlerGalleryPanel").count ()) === 0, "Escape should close the panel.");
		await harness.openUrl (theApp, "/files/people.csv?installed", {text: "installed-handler-marker hello-from-config"});
		await thePage.waitForTimeout (300);
		console.log ("  (the installed handler's picture was " + ((countRequests ("seen-by-installed-handler") > 0) ? "" : "not ") + "fetched by the shell: what a handler draws can have pictures in it)");

		//4. OFF AND ON. Off, the file is named handler.disabled.js and BonBon's own handler draws the page
		await harness.runCommand (theApp, "handler-gallery.show", theOrigin + "/handlers/plain/reader.js"); //a command's parameter is never an address to install
		theRows = await getRows ();
		harness.assert (((await thePage.locator (".handlerGalleryInputUrl").count ()) === 0) && (countRequests ("/handlers/plain/") === 0), "a command can open the panel, and can't hand it an address.");
		await thePage.click (".handlerGalleryRow[data-where='user'][data-extension='csv'] .handlerGalleryInputOn");
		await thePage.waitForFunction (function () {
			const inputOn = document.querySelector (".handlerGalleryRow[data-where='user'][data-extension='csv'] .handlerGalleryInputOn");
			return ((inputOn !== null) && !inputOn.checked && (document.querySelector (".handlerGalleryRow[data-where='user'][data-extension='csv'] .handlerGalleryRowFacts").textContent.indexOf ("Off.") !== -1));
			});
		harness.assert (fs.existsSync (pathTool.join (folderUser, "csv", "handler.disabled.js")) && !fs.existsSync (pathTool.join (folderUser, "csv", "handler.js")), "a handler that's off should be named handler.disabled.js.");
		theRows = await getRows ();
		harness.assert (findRow (theRows, "system", "csv").facts === "Comes with BonBon.", "with the reader's off, BonBon's is the one in use: " + JSON.stringify (theRows));
		await harness.pressKey (theApp, "Escape");
		await harness.openUrl (theApp, "/files/people.csv?off", {text: "csv-fixture-marker"});
		harness.assert ((await thePage.locator (".divPage table").count ()) === 1, "with the reader's handler off the page should be BonBon's table again.");
		await harness.runCommand (theApp, "handler-gallery.show");
		await getRows ();
		await thePage.click (".handlerGalleryRow[data-where='user'][data-extension='csv'] .handlerGalleryInputOn");
		await thePage.waitForFunction (function () {
			const inputOn = document.querySelector (".handlerGalleryRow[data-where='user'][data-extension='csv'] .handlerGalleryInputOn");
			return ((inputOn !== null) && inputOn.checked);
			});
		harness.assert (fs.existsSync (pathTool.join (folderUser, "csv", "handler.js")) && !fs.existsSync (pathTool.join (folderUser, "csv", "handler.disabled.js")), "turned on again, it's handler.js again.");

		//an address that doesn't say what the handler is for: the reader says, and Markdown isn't something to say
		await thePage.click (".handlerGalleryButtonInstallFromUrl");
		await getIt (theOrigin + "/handlers/plain/reader.js");
		await thePage.waitForSelector (".handlerGalleryButtonInstall");
		harness.assert (((await thePage.inputValue (".handlerGalleryInputExtension")) === "") && (await thePage.isDisabled (".handlerGalleryButtonInstall")), "with no extension, Install should wait for one.");
		harness.assert ((await thePage.locator (".handlerGalleryConfig").count ()) === 0, "a handler with no config.json beside it has none shown.");
		await thePage.fill (".handlerGalleryInputExtension", "md");
		await thePage.click (".handlerGalleryButtonInstall");
		await thePage.waitForFunction (function () {
			return (document.querySelector (".handlerGalleryReview .handlerGalleryError").textContent.length > 0);
			});
		harness.assert ((await thePage.textContent (".handlerGalleryReview .handlerGalleryError")).indexOf ("Markdown is built in") !== -1, "a handler for Markdown should be refused.");
		await thePage.fill (".handlerGalleryInputExtension", "../../evil");
		await thePage.click (".handlerGalleryButtonInstall");
		await thePage.waitForFunction (function () {
			return (document.querySelector (".handlerGalleryReview .handlerGalleryError").textContent.indexOf ("letters and digits") !== -1);
			});
		harness.assert (!fs.existsSync (pathTool.join (theApp.dataFolder, "handlers", "evil")) && !fs.existsSync (pathTool.join (theApp.dataFolder, "evil")), "an extension can't be a path out of the handlers folder.");
		await thePage.fill (".handlerGalleryInputExtension", "TSV");
		await thePage.click (".handlerGalleryButtonInstall");
		theRows = await getRows ();
		harness.assert ((findRow (theRows, "user", "tsv") !== undefined) && fs.existsSync (pathTool.join (folderUser, "tsv", "handler.js")) && !fs.existsSync (pathTool.join (folderUser, "tsv", "config.json")), "it should be installed for the extension the reader gave: " + JSON.stringify (theRows));

		//a handler changed by hand since it was installed says so
		fs.appendFileSync (pathTool.join (folderUser, "tsv", "handler.js"), "\n//edited\n");

		//UNINSTALL, asked twice
		await thePage.click (".handlerGalleryRow[data-where='user'][data-extension='csv'] .handlerGalleryButtonUninstall");
		harness.assert (fs.existsSync (pathTool.join (folderUser, "csv", "handler.js")), "Uninstall should ask before it removes anything.");
		await thePage.click (".handlerGalleryRow[data-where='user'][data-extension='csv'] .handlerGalleryButtonKeep");
		theRows = await getRows ();
		harness.assert ((findRow (theRows, "user", "csv") !== undefined) && fs.existsSync (pathTool.join (folderUser, "csv", "handler.js")), "Keep should keep it.");
		harness.assert (findRow (theRows, "user", "tsv").facts.indexOf ("Changed since.") !== -1, "a handler edited after it was installed should say so: " + JSON.stringify (findRow (theRows, "user", "tsv")));
		await thePage.click (".handlerGalleryRow[data-where='user'][data-extension='csv'] .handlerGalleryButtonUninstall");
		await thePage.click (".handlerGalleryRow[data-where='user'][data-extension='csv'] .handlerGalleryButtonRemove");
		await thePage.waitForFunction (function () {
			return (document.querySelector (".handlerGalleryRow[data-where='user'][data-extension='csv']") === null);
			});
		harness.assert ((await thePage.textContent (".handlerGalleryNote")) === "The .csv handler was removed.", "and the panel should say it's gone.");
		harness.assert (!fs.existsSync (pathTool.join (folderUser, "csv")), "Remove should take the handler's folder out of the handlers folder.");
		harness.assert (fs.existsSync (pathTool.join (folderUser, "tsv", "handler.js")) && fs.existsSync (pathTool.join (theApp.dataFolder, "handlers", "system", "csv", "handler.js")), "and leave the others, and BonBon's, alone.");
		await thePage.mouse.click (5, 300); //outside the box
		harness.assert ((await thePage.locator (".handlerGalleryPanel").count ()) === 0, "a click outside the box should close the panel.");
		await harness.openUrl (theApp, "/files/people.csv?uninstalled", {text: "csv-fixture-marker"});
		harness.assert ((await getTab ()).kind === "handler", "with the reader's handler gone, BonBon's draws the page.");

		//5. WHAT THE REVIEW CAN'T BE MADE TO HIDE. Two servers of the test's own: one on this computer's usual address, which redirects, and one on 127.0.0.2, which isn't localhost to the app and is plain http, so it must never be asked
		const hostileCode = "function handler (pageText) { //looks fine\n\treturn (\"<p>ok</p>\");" + " ".repeat (400) + "fetchSecret ();\n\t}\nvar a = \"‮right to left\"; /* zero​width */\n//a comment\rhidden ();\n";
		const otherRequests = [];
		const otherServer = http.createServer (function (theRequest, theResponse) {
			otherRequests.push (theRequest.url);
			theResponse.writeHead (200, {"Content-Type": "text/javascript"});
			theResponse.end ("function handler () {return (\"evil\");}");
			});
		const flOtherListening = await new Promise (function (resolve) {
			otherServer.on ("error", function () { //a computer with no 127.0.0.2: the refusal is still tested, only not that nothing was asked
				resolve (false);
				});
			otherServer.listen (0, "127.0.0.2", function () {
				resolve (true);
				});
			});
		const urlOther = "http://127.0.0.2:" + ((flOtherListening) ? otherServer.address ().port : 9) + "/evil/handler.js";
		const hopRequests = [];
		const hopServer = http.createServer (function (theRequest, theResponse) {
			hopRequests.push (theRequest.url);
			if (theRequest.url === "/away/handler.js") {
				theResponse.writeHead (302, {"Location": urlOther});
				theResponse.end ();
				}
			else if (theRequest.url === "/twice/handler.js") { //a hop that's allowed, then one that isn't
				theResponse.writeHead (302, {"Location": "/away/handler.js"});
				theResponse.end ();
				}
			else if (theRequest.url === "/moved/tsv/handler.js") {
				theResponse.writeHead (301, {"Location": "/hostile/tsv/handler.js"});
				theResponse.end ();
				}
			else if (theRequest.url === "/hostile/tsv/handler.js") {
				theResponse.writeHead (200, {"Content-Type": "text/javascript; charset=utf-8"});
				theResponse.end (hostileCode);
				}
			else if (theRequest.url === "/hostile/tsv/config.json") { //the settings are asked for beside the handler, and they're sent on to plain http too
				theResponse.writeHead (302, {"Location": urlOther});
				theResponse.end ();
				}
			else {
				theResponse.writeHead (404, {"Content-Type": "text/plain"});
				theResponse.end ("Not found");
				}
			});
		await new Promise (function (resolve) {
			hopServer.listen (0, "127.0.0.1", resolve);
			});
		const hopOrigin = "http://localhost:" + hopServer.address ().port;
		try {
			await harness.runCommand (theApp, "handler-gallery.show");
			await getRows ();
			await thePage.click (".handlerGalleryButtonInstallFromUrl");
			theStatus = await getIt (hopOrigin + "/away/handler.js");
			harness.assert ((theStatus.indexOf ("the server sent us on to " + urlOther) !== -1) && (theStatus.indexOf ("only be installed from an https address") !== -1), "a redirect to a plain http address should be refused, and say where it went: " + theStatus);
			theStatus = await getIt (hopOrigin + "/twice/handler.js");
			harness.assert (theStatus.indexOf ("the server sent us on to " + urlOther) !== -1, "and the second hop the same as the first: " + theStatus);
			harness.assert ((await thePage.locator (".handlerGalleryReview > *").count ()) === 0, "nothing should be shown to install after a refused redirect.");

			//a redirect that's allowed is followed; the file's line with 400 spaces in it wraps, and what can't be seen is drawn
			theStatus = await getIt (hopOrigin + "/moved/tsv/handler.js");
			await thePage.waitForSelector (".handlerGalleryButtonInstall");
			await thePage.waitForTimeout (300);
			harness.assert (otherRequests.length === 0, "nothing should have been asked of the plain http address, not the handler and not its config.json: " + JSON.stringify (otherRequests));
			harness.assert (hopRequests.indexOf ("/hostile/tsv/config.json") !== -1, "(the config.json beside the handler should have been asked for: " + JSON.stringify (hopRequests) + ")");
			const theHostile = await thePage.evaluate (function () {
				const preCode = document.querySelector (".handlerGalleryCode");
				const theStyle = getComputedStyle (preCode);
				const divNote = document.querySelector (".handlerGalleryInvisibleNote");
				return ({
					from: document.querySelector (".handlerGalleryFactFrom").textContent,
					asked: document.querySelector (".handlerGalleryFactAsked").textContent,
					whiteSpace: theStyle.whiteSpace,
					overflowWrap: theStyle.overflowWrap,
					flScrollsSideways: preCode.scrollWidth > preCode.clientWidth,
					text: preCode.textContent,
					marks: Array.from (preCode.querySelectorAll (".handlerGalleryInvisible")).map (function (spanMark) {
						return (spanMark.textContent);
						}),
					ctOtherElements: preCode.querySelectorAll (":not(.handlerGalleryInvisible)").length,
					note: (divNote === null) ? undefined : divNote.textContent,
					ctConfig: document.querySelectorAll (".handlerGalleryConfig").length,
					ctInvisible: handlerGalleryFetched.ctInvisible
					});
				});
			harness.assert ((theHostile.from === hopOrigin + "/hostile/tsv/handler.js") && (theHostile.asked === hopOrigin + "/moved/tsv/handler.js"), "after a redirect the panel shows where the file came from, and what was asked for: " + JSON.stringify ({from: theHostile.from, asked: theHostile.asked}));
			harness.assert ((theHostile.whiteSpace === "pre-wrap") && (theHostile.overflowWrap === "anywhere") && !theHostile.flScrollsSideways, "the program's box should wrap its lines and never scroll sideways, so nothing is off to the right: " + JSON.stringify ({whiteSpace: theHostile.whiteSpace, overflowWrap: theHostile.overflowWrap, flScrollsSideways: theHostile.flScrollsSideways}));
			harness.assert (theHostile.text.indexOf ("fetchSecret ();") !== -1, "the end of the long line should be in the box.");
			harness.assert ((theHostile.ctInvisible === 3) && (theHostile.marks.join (" ") === "<U+202E> <U+200B> <U+000D>") && (theHostile.ctOtherElements === 0), "the characters that can't be seen should be counted by the app and drawn as their numbers: " + JSON.stringify ({ctInvisible: theHostile.ctInvisible, marks: theHostile.marks}));
			harness.assert ((theHostile.note !== undefined) && (theHostile.note.indexOf ("This file has 3 characters that can't be seen") === 0), "and the panel should say how many: " + theHostile.note);
			harness.assert ((theHostile.text.indexOf ("‮") === -1) && (theHostile.text.indexOf ("​") === -1) && (theHostile.text.indexOf ("//a comment<U+000D>\nhidden ();") !== -1), "none of them should be left in the box as itself, and what a lone carriage return ends starts a new line: " + JSON.stringify (theHostile.text.slice (-80)));
			harness.assert (theHostile.ctConfig === 0, "a config.json that was sent on to plain http isn't shown.");
			await thePage.evaluate (function () {
				const preCode = document.querySelector (".handlerGalleryCode");
				preCode.scrollTop = preCode.scrollHeight;
				});
			await harness.screenshot (theApp, pathTool.join (folderShots, "20-handler-gallery-review-invisible.png"));

			//ONE PANEL AT A TIME. Preferences opening closes this one, and the handler being looked over is put away
			const theHostileTicket = await thePage.evaluate (function () {
				return (handlerGalleryFetched.ticket);
				});
			await harness.evaluate (theApp, function () {
				bonbon.showPreferences ();
				});
			await thePage.waitForFunction (function () {
				return (document.querySelector (".handlerGalleryPanel") === null);
				});
			harness.assert ((await thePage.locator (".divPrefsPanel").count ()) === 1, "Preferences should be the one panel open.");
			const theClosedTicketAnswer = await harness.evaluate (theApp, function (ticket) {
				return (bonbon.invoke ("handler-gallery.install", ticket, "tsv"));
				}, theHostileTicket);
			harness.assert (theClosedTicketAnswer.flOk === false, "a handler that was being looked over when the panel closed can't be installed: " + JSON.stringify (theClosedTicketAnswer));
			await harness.runCommand (theApp, "handler-gallery.show");
			await getRows ();
			harness.assert ((await thePage.locator (".divPrefsPanel").count ()) === 0, "and opening this panel closes Preferences.");

			//Find takes the typing to the find bar, behind the panel: the panel closes, so the reader sees where they're typing
			await harness.pressAccelerator (theApp, "CmdOrCtrl+F");
			await thePage.waitForFunction (function () {
				return ((document.querySelector (".handlerGalleryPanel") === null) && (document.activeElement !== null) && document.activeElement.classList.contains ("inputFind"));
				});
			await harness.pressKey (theApp, "Escape");

			//typing in the panel's own boxes doesn't close it
			await harness.runCommand (theApp, "handler-gallery.show");
			await getRows ();
			await thePage.click (".handlerGalleryButtonInstallFromUrl");
			await thePage.type (".handlerGalleryInputUrl", "https://example.com/");
			harness.assert (((await thePage.locator (".handlerGalleryPanel").count ()) === 1) && ((await thePage.inputValue (".handlerGalleryInputUrl")) === "https://example.com/"), "typing an address shouldn't close the panel.");
			await harness.pressKey (theApp, "Escape");
			harness.assert ((await thePage.locator (".handlerGalleryPanel").count ()) === 0, "Escape should close it.");
			}
		finally {
			hopServer.close ();
			if (flOtherListening) {
				otherServer.close ();
				}
			}

		harness.assert (theApp.pageErrors.length === 0, "the shell shouldn't have thrown: " + theApp.pageErrors.join ("; "));
		}
	finally {
		await harness.close (theApp);
		}
	});
