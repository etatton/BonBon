/*  backlinks.js -- 12/5/26 by CC

	The backlinks feature, code/features/backlinks: at the foot of a page,
	the pages on the same site that link to it.

	First on the fixture site, as a reader would meet it: nothing is
	asked of the site that the reader didn't ask for, the pages already
	read are a source, a folder's address and its index page are one
	page, Find more on this site reads the table of contents' pages and
	no others, the yes is kept for the site, the list is in the sidebar
	too, nothing is drawn for a feed, a picture, an empty tab or the
	Markdown text, and Forget Link Data forgets.

	Then on a site made for the test, served here so the requests can be
	counted and slowed: every kind of link Markdown has, links that
	aren't links (in code), a title that's HTML, a page that's linked
	but isn't in the table of contents, and enough pages to see that
	the crawl never has more than two requests out, asks for each page
	once, and doesn't start over inside a day. Last, a site with no
	table of contents at all.

	Then stopping: Stop stops a crawl and it stays stopped, even when
	every site may be looked through; turning off the preference that
	allowed a crawl stops it; a page read before is asked for only if
	it's changed. And before any of it, the app's side by itself, with
	no app: a page is read after it's gone on to the window, a link
	written as HTML counts, pages made to be slow to read aren't, and
	the tables and their files are kept to a number. Run it from the
	code folder:

		xvfb-run -a node test/backlinks.js  */

const fs = require ("fs");
const os = require ("os");
const crypto = require ("crypto");
const http = require ("http");
const pathTool = require ("path");
const harness = require ("./harness.js");

const folderShots = (process.env.BONBON_TEST_SHOTS === undefined) ? pathTool.join (__dirname, "output") : process.env.BONBON_TEST_SHOTS;
const ctFillerPages = 24;

function sleep (ctMs) {
	return (new Promise (function (resolve) {
		setTimeout (resolve, ctMs);
		}));
	}

function getSection (theApp) { //what the section at the foot of the page says, or undefined when there isn't one
	return (harness.evaluate (theApp, function () {
		const theSection = document.querySelector (".backlinksSection");
		if ((theSection === null) || (getComputedStyle (theSection).display === "none")) {
			return (undefined);
			}
		const theStatus = theSection.querySelector (".backlinksStatusText");
		const theButton = theSection.querySelector (".backlinksStatus .backlinksButton");
		return ({
			ctSections: document.querySelectorAll (".backlinksSection").length,
			heading: theSection.querySelector (".backlinksHeading").textContent,
			flAfterPage: theSection.previousElementSibling === document.querySelector (".divPage"),
			flInPage: document.querySelector (".divPage").contains (theSection),
			items: Array.from (theSection.querySelectorAll (".backlinksItem")).map (function (liItem) {
				const theContext = liItem.querySelector (".backlinksContext");
				return ({
					title: liItem.querySelector (".backlinksTitle").textContent,
					href: liItem.querySelector (".backlinksTitle").href,
					context: (theContext === null) ? undefined : theContext.textContent,
					words: (theContext === null) ? undefined : theContext.querySelector (".backlinksWords").textContent
					});
				}),
			status: (theStatus === null) ? undefined : theStatus.textContent,
			button: (theButton === null) ? undefined : theButton.textContent,
			ctElementsFromPages: theSection.querySelectorAll ("img, script, iframe, style").length
			});
		}));
	}
async function waitForSection (theApp, isRight, theWhat) { //wait until the section is as isRight says; answers it
	var theSection;
	for (var i = 0; i < 150; i++) {
		theSection = await getSection (theApp);
		if (isRight (theSection)) {
			return (theSection);
			}
		await sleep (100);
		}
	throw new Error ("The section never came to be as expected (" + theWhat + "); it's " + JSON.stringify (theSection));
	}
function getTitles (theSection) {
	return ((theSection === undefined) ? [] : theSection.items.map (function (item) {
		return (item.title);
		}));
	}
function countRequests (theRequests, thePath) {
	return (theRequests.filter (function (item) {
		return (item.path === thePath);
		}).length);
	}
function getDataFiles (theApp) {
	const theFolder = pathTool.join (theApp.dataFolder, "features", "backlinks");
	return ((fs.existsSync (theFolder)) ? fs.readdirSync (theFolder) : []);
	}
function checkNoErrors (theApp) {
	harness.assert (theApp.pageErrors.length === 0, "nothing should have thrown in the shell, but: " + theApp.pageErrors.join ("; "));
	const theComplaints = theApp.consoleMessages.filter (function (theMessage) {
		return ((theMessage.indexOf ("backlinks") !== -1) || (theMessage.indexOf ("function failed") !== -1));
		});
	harness.assert (theComplaints.length === 0, "the console should have no complaint about backlinks, but: " + theComplaints.join ("; "));
	}

//the site made for the test

function getTestSite () { //path -> Markdown, and the outline
	const thePages = {};
	thePages ["/start.md"] = "---\ntitle: Start\n---\n\n# Start\n\nNothing links to this page and it links to nothing. start-marker\n";
	thePages ["/hub.md"] = [
		"---",
		"title: The hub",
		"---",
		"",
		"# {{page.title}}",
		"",
		"An opening sentence with no link in it. The second sentence has an [inline link](targets/inline.md \"a title\") in its middle. A third sentence follows it.",
		"",
		"Reference links work too: see [the reference page][ref] for one, and [Shortcut] for the other kind.",
		"",
		"* A list item with an autolink, <[%origin%]/targets/auto.md>, in it.",
		"* A bare address, [%origin%]/targets/bare.md, which the converter links.",
		"* The folder, by its address: [the folder](folder/).",
		"* A link to a place in a page: [deep](targets/inline.md#somewhere), which is the same page as before.",
		"",
		"Code isn't prose: `[not a link](targets/code.md)` and the block below aren't links.",
		"",
		"```",
		"[also not a link](targets/code.md)",
		"```",
		"",
		"A link to [another site](http://example.invalid/elsewhere.md) is not this site's business, and [a page the outline leaves out](secret.md) is never asked for by the crawl.",
		"",
		"[ref]: targets/ref.md",
		"[shortcut]: <targets/shortcut.md> \"with a title\"",
		"",
		"hub-marker",
		""
		].join ("\n");
	["inline", "ref", "shortcut", "auto", "bare", "code"].forEach (function (theName) {
		thePages ["/targets/" + theName + ".md"] = "---\ntitle: Target " + theName + "\n---\n\n# {{page.title}}\n\nA page that is linked to. target-" + theName + "-marker\n";
		});
	thePages ["/folder/index.md"] = "---\ntitle: The folder's page\n---\n\n# {{page.title}}\n\nfolder-marker\n";
	thePages ["/secret.md"] = "---\ntitle: Secret\n---\n\nNot in the outline. It links to [inline](targets/inline.md). secret-marker\n";
	thePages ["/hostile.md"] = "---\ntitle: \"<img src=x onerror=window.backlinksPwned=1> <b>Bold</b> title\"\n---\n\nThis one's title is HTML, and so is its sentence: <script>window.backlinksPwned=2</script> see [the <i>inline</i> page](targets/inline.md) now. hostile-marker\n";
	for (var i = 1; i <= ctFillerPages; i++) {
		thePages ["/filler/" + i + ".md"] = "# Filler " + i + "\n\nFiller page " + i + " links to [the hub](../hub.md) and to the [next one](" + ((i % ctFillerPages) + 1) + ".md).\n";
		}
	var opmltext = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<opml version=\"2.0\">\n\t<head><title>Backlinks test site</title></head>\n\t<body>\n";
	Object.keys (thePages).forEach (function (thePath) {
		if (thePath !== "/secret.md") {
			opmltext += "\t\t<outline text=\"" + thePath + "\" url=\"[%origin%]" + ((thePath === "/folder/index.md") ? "/folder/" : thePath) + "\"/>\n"; //the folder is listed by its address, not its file's
			}
		});
	opmltext += "\t\t<outline text=\"The hub again\" url=\"[%origin%]/hub.md#top\"/>\n"; //the same page twice, once with a #part: asked for once
	opmltext += "\t\t<outline text=\"A picture\" url=\"[%origin%]/picture.png\"/>\n"; //not a page: not asked for
	opmltext += "\t\t<outline text=\"Another site\" url=\"http://example.invalid/page.md\"/>\n"; //not this site: not asked for
	opmltext += "\t\t</body>\n\t</opml>\n";
	return ({pages: thePages, opmltext});
	}
function startTestServer (theSite, flToc) { //like the harness's, with each answer held a little and the requests out at once counted
	const theServer = {requests: [], ctActive: 0, ctMostActive: 0};
	const httpServer = http.createServer (function (req, res) {
		var thePath = decodeURIComponent (new URL (req.url, theServer.origin).pathname);
		const theRequest = {method: req.method, path: thePath, accept: req.headers.accept, ifNoneMatch: req.headers ["if-none-match"]};
		theServer.requests.push (theRequest);
		const theHeaders = {"Cache-Control": "no-store"};
		var theStatus = 404, theBody = "Nothing at " + thePath + ".", theType = "text/plain; charset=utf-8";
		if (thePath === "/hello") {
			theStatus = 200;
			theBody = "hello";
			}
		else if ((thePath === "/.well-known/toc.opml") && flToc) {
			theStatus = 200;
			theBody = theSite.opmltext;
			theType = "text/x-opml; charset=utf-8";
			}
		else {
			if (thePath.endsWith ("/")) { //a folder's address is answered with its index page, and the answer says so
				thePath += "index.md";
				theHeaders ["Content-Location"] = thePath;
				}
			if (theSite.pages [thePath] !== undefined) {
				theStatus = 200;
				theBody = theSite.pages [thePath];
				theType = "text/markdown; charset=utf-8";
				}
			}
		theBody = Buffer.from (theBody.split ("[%origin%]").join (theServer.origin));
		theHeaders ["Content-Type"] = theType;
		const flPage = theType.indexOf ("text/markdown") === 0;
		if (flPage) { //12/5/26 by CC -- a page has an ETag, and isn't sent again to one who has it
			theHeaders.ETag = "\"" + crypto.createHash ("sha1").update (theBody).digest ("hex").substr (0, 16) + "\"";
			if (req.headers ["if-none-match"] === theHeaders.ETag) {
				theStatus = 304;
				theBody = Buffer.alloc (0);
				}
			}
		if (theStatus !== 304) {
			theHeaders ["Content-Length"] = theBody.length;
			}
		theRequest.status = theStatus;
		if (flPage) {
			theServer.ctActive++;
			theServer.ctMostActive = Math.max (theServer.ctMostActive, theServer.ctActive);
			}
		setTimeout (function () {
			if (flPage) {
				theServer.ctActive--;
				}
			res.writeHead (theStatus, theHeaders);
			res.end ((req.method === "HEAD") ? undefined : theBody);
			}, (!flPage) ? 0 : ((thePath.indexOf ("/filler/") === 0) ? 350 : 60)); //the filler pages are slow, so the crawl's two requests are seen out together
		});
	return (new Promise (function (resolve, reject) {
		httpServer.on ("error", reject);
		httpServer.listen (0, "127.0.0.1", function () {
			theServer.origin = "http://localhost:" + httpServer.address ().port;
			theServer.urlHome = theServer.origin + "/start.md";
			theServer.close = function () {
				return (new Promise (function (resolveClose) {
					httpServer.close (resolveClose);
					httpServer.closeAllConnections ();
					}));
				};
			resolve (theServer);
			});
		}));
	}

async function testFixtureSite () {
	const theApp = await harness.launchApp ();
	const theOrigin = theApp.server.origin, theRequests = theApp.server.requests;
	try {
		await harness.waitForPage (theApp, {text: "That's the end of the home page."});
		harness.assert ((await harness.evaluate (theApp, function () {
			return (bonbon.features.indexOf ("backlinks") !== -1);
			})), "the backlinks feature should be loaded.");

		//the home page, the only page read: nothing links to it that we know of, and the site has a table of contents, so the looking is offered, and not done
		var theSection = await waitForSection (theApp, function (x) {
			return ((x !== undefined) && (x.button === "Find more on this site"));
			}, "the offer on the home page");
		harness.assert (theSection.heading === "Pages that link here", "the heading should be Pages that link here, not " + theSection.heading);
		harness.assert (theSection.items.length === 0, "no page has been read that links to the home page.");
		harness.assert (theSection.status === "None among the pages you've read.", "the section should say none were found, not " + theSection.status);
		harness.assert (theSection.flAfterPage && !theSection.flInPage, "the section should come after the page's own text, not be in it.");
		harness.assert ((await harness.getPageText (theApp)).indexOf ("Pages that link here") === -1, "the page's text shouldn't have the section's words in it.");
		await sleep (1200);
		harness.assert (countRequests (theRequests, "/2026/11/09/longread.md") + countRequests (theRequests, "/2026/11/16/formatting.md") + countRequests (theRequests, "/2026/12/01/macros.md") === 0, "no page should be asked for before the reader says to look."); //the home page's neighbors in the table of contents, about.md and welcome.md, are asked after by the shell itself, for the arrows

		//a page that's read is a source: about.md links to the home page twice, as index.md and as /, and the home page was read as /
		await harness.openUrl (theApp, "/about.md", {text: "Colophon"});
		await harness.evaluate (theApp, function () {
			bonbon.goBack ();
			});
		await harness.waitForPage (theApp, {text: "That's the end of the home page."});
		theSection = await waitForSection (theApp, function (x) {
			return ((x !== undefined) && (x.items.length > 0));
			}, "about.md listed on the home page");
		harness.assert (JSON.stringify (getTitles (theSection)) === JSON.stringify (["About this site"]), "the home page should list About this site, once, not " + JSON.stringify (getTitles (theSection)));
		harness.assert (theSection.items [0].href === theOrigin + "/about.md", "the item should link to about.md, not " + theSection.items [0].href);
		harness.assert (theSection.items [0].words === "home page", "the link's words should be picked out, not " + theSection.items [0].words);
		harness.assert (theSection.items [0].context.indexOf ("It has a home page, five posts, a table of contents at /.well-known/toc.opml") === 0, "the sentence around the link should show, not " + theSection.items [0].context);
		harness.assert (theSection.items [0].context.indexOf ("This site exists") === -1, "only the link's own sentence should show.");
		harness.assert (theSection.ctSections === 1, "there should be one section, not " + theSection.ctSections);

		//the list is in the sidebar too, when Preferences says so; until then the page has no sidebar because of us
		harness.assert ((await harness.evaluate (theApp, function () {
			return ((document.querySelector (".divSidebarPanel[data-name='backlinks']") === null) && (bonbon.prefs.get ("backlinks.flSidebar") === false));
			})), "the Links here panel should be off until it's asked for.");
		await harness.setPref (theApp, "backlinks.flSidebar", true);
		const thePanel = await harness.evaluate (theApp, function () {
			const divPanel = document.querySelector (".divSidebarPanel[data-name='backlinks']");
			return ((divPanel === null) ? undefined : {title: divPanel.querySelector (".backlinksPanelTitle").textContent, links: Array.from (divPanel.querySelectorAll ("a")).map (function (theLink) {
				return (theLink.textContent);
				})});
			});
		harness.assert ((thePanel !== undefined) && (thePanel.title === "Links here") && (thePanel.links.join () === "About this site"), "the sidebar should have a Links here panel with About this site in it, not " + JSON.stringify (thePanel));

		//its links are wired: a click loads the page in the tab
		await theApp.page.click (".backlinksSection .backlinksTitle");
		await harness.waitForPage (theApp, {url: "/about.md", text: "Colophon"});
		theSection = await waitForSection (theApp, function (x) {
			return ((x !== undefined) && (x.items.length === 1));
			}, "the home page listed on about.md");
		harness.assert (theSection.items [0].title === "Fixture Home", "about.md should list the home page by its title, not " + theSection.items [0].title);
		harness.assert (theSection.items [0].href === theOrigin + "/index.md", "the home page is kept under its file's address, not " + theSection.items [0].href);
		harness.assert (theSection.items [0].context === "About this site.", "a list item's own words are the sentence, not " + theSection.items [0].context);
		await harness.scrollPage (theApp, "bottom");
		await harness.screenshot (theApp, pathTool.join (folderShots, "17-backlinks-offer.png"));

		//Find more on this site: the pages in the table of contents are read, and only those
		const ctRequestsBefore = theRequests.length;
		await theApp.page.click (".backlinksButtonFind");
		theSection = await waitForSection (theApp, function (x) {
			return ((x !== undefined) && (x.status !== undefined) && (x.status.indexOf ("Looked through the 7 pages") === 0));
			}, "the crawl of the fixture site over");
		const pathsCrawled = theRequests.slice (ctRequestsBefore).map (function (item) {
			return (item.path);
			});
		["/index.md", "/2026/11/02/welcome.md", "/2026/11/09/longread.md", "/2026/11/16/formatting.md", "/2026/11/23/feeds.md", "/2026/12/01/macros.md", "/about.md"].forEach (function (thePath) {
			harness.assert (pathsCrawled.indexOf (thePath) !== -1, "the crawl should have asked for " + thePath + "; it asked for " + pathsCrawled.join (", "));
			});
		harness.assert ((pathsCrawled.indexOf ("/nothere.md") === -1) && (pathsCrawled.indexOf ("/rss.xml") === -1) && (pathsCrawled.indexOf ("/images/harbor.png") === -1), "the crawl should ask only for pages in the table of contents; it asked for " + pathsCrawled.join (", "));
		harness.assert (JSON.stringify (getTitles (theSection)) === JSON.stringify (["Fixture Home", "Macros"]), "after the crawl about.md should list the home page and Macros, not " + JSON.stringify (getTitles (theSection)));
		harness.assert (theSection.items [1].context === "Back to the home page, or on to About this site.", "the sentence in Macros should show, not " + theSection.items [1].context);
		harness.assert (theSection.button === "Don't look here again", "the yes can be taken back, the button says " + theSection.button);
		harness.assert ((await harness.getPrefs (theApp)).sites [theOrigin] ["backlinks.flCrawl"] === true, "the yes should be kept for the site.");
		const theFiles = getDataFiles (theApp);
		harness.assert ((theFiles.length === 1) && /^site-http_localhost_\d+\.json$/.test (theFiles [0]), "the site's links should be in one file in the feature's data folder, not " + JSON.stringify (theFiles));
		const theTable = JSON.parse (fs.readFileSync (pathTool.join (theApp.dataFolder, "features", "backlinks", theFiles [0])).toString ());
		harness.assert ((theTable.origin === theOrigin) && (Object.keys (theTable.pages).length === 7) && (theTable.aliases [theOrigin + "/"] === theOrigin + "/index.md"), "the file should have the seven pages, and / as another name for index.md; it has " + Object.keys (theTable.pages).join (", ") + " and " + JSON.stringify (theTable.aliases));
		await harness.screenshot (theApp, pathTool.join (folderShots, "17-backlinks-after-looking.png"));

		//a page with a link in a nested list item and one to a heading: the home page, read as a folder's address, lists them all
		await harness.openUrl (theApp, "/", {text: "That's the end of the home page."});
		theSection = await waitForSection (theApp, function (x) {
			return ((x !== undefined) && (x.items.length === 5));
			}, "five pages listed on the home page");
		harness.assert (JSON.stringify (getTitles (theSection)) === JSON.stringify (["About this site", "Formatting tour", "Macros", "The long read", "Welcome aboard"]), "the home page should list the five pages that link to it, by title, not " + JSON.stringify (getTitles (theSection)));
		harness.assert (theSection.items [1].context === "Another, with a link home", "a nested list item is its own sentence, not " + theSection.items [1].context);

		//dark, the stylesheet's own
		await theApp.page.emulateMedia ({colorScheme: "dark"});
		await harness.scrollPage (theApp, "bottom");
		await harness.screenshot (theApp, pathTool.join (folderShots, "17-backlinks-dark.png"));
		const theColors = await harness.evaluate (theApp, function () {
			return ({text: getComputedStyle (document.querySelector (".backlinksContext")).color, page: getComputedStyle (document.body).backgroundColor});
			});
		harness.assert (theColors.text !== theColors.page, "the section's words should be seen in dark.");
		await theApp.page.emulateMedia ({colorScheme: "light"});

		//the Markdown button: the page's text shows, the section doesn't
		await theApp.page.click (".buttonSource");
		await sleep (300);
		harness.assert ((await getSection (theApp)) === undefined, "there should be no section under the Markdown text.");
		await theApp.page.click (".buttonSource");
		await waitForSection (theApp, function (x) {
			return ((x !== undefined) && (x.items.length === 5));
			}, "the section back with the page");

		//what isn't a Markdown page gets nothing: a feed, a picture, an empty tab
		await harness.openUrl (theApp, "/rss.xml", {});
		await sleep (500);
		harness.assert ((await getSection (theApp)) === undefined, "there should be no section under a feed.");
		await harness.openUrl (theApp, "/images/harbor.png", {});
		await sleep (500);
		harness.assert ((await getSection (theApp)) === undefined, "there should be no section under a picture.");
		await harness.evaluate (theApp, function () {
			bonbon.newTab ();
			});
		await sleep (500);
		harness.assert ((await getSection (theApp)) === undefined, "there should be no section in an empty tab.");
		harness.assert ((await harness.evaluate (theApp, function () {
			return (document.querySelector (".divSidebarPanel[data-name='backlinks']") === null);
			})), "there should be no Links here panel beside an empty tab.");
		await harness.evaluate (theApp, function () {
			bonbon.closeTab ();
			});
		await harness.openUrl (theApp, "/about.md", {text: "Colophon"});
		await waitForSection (theApp, function (x) {
			return ((x !== undefined) && (x.items.length === 2));
			}, "about.md's two pages again");

		//Preferences: the four settings, and the first one turns it all off
		await harness.evaluate (theApp, function () {
			bonbon.showPreferences ();
			});
		const thePrefs = await harness.evaluate (theApp, function () {
			return (Array.from (document.querySelectorAll (".inputPref")).filter (function (theInput) {
				return (theInput.dataset.key.indexOf ("backlinks.") === 0);
				}).map (function (theInput) {
					return (theInput.dataset.key + "=" + theInput.checked);
					}));
			});
		harness.assert (thePrefs.join () === "backlinks.flShow=true,backlinks.flSidebar=true,backlinks.flUseVisited=true,backlinks.flCrawl=false", "Preferences should have the four settings, the crawl of every site off and the panel as the test set it, not " + thePrefs.join ());
		await harness.screenshot (theApp, pathTool.join (folderShots, "17-backlinks-preferences.png"));
		await theApp.page.click (".inputPref[data-key='backlinks.flShow']");
		await sleep (300);
		harness.assert ((await getSection (theApp)) === undefined, "with the feature off in Preferences there should be no section.");
		harness.assert ((await harness.evaluate (theApp, function () {
			return (document.querySelector (".divSidebarPanel[data-name='backlinks']") === null);
			})), "with the feature off there should be no panel.");
		await theApp.page.click (".inputPref[data-key='backlinks.flShow']");
		await harness.evaluate (theApp, function () {
			bonbon.hidePreferences ();
			});
		await waitForSection (theApp, function (x) {
			return ((x !== undefined) && (x.items.length === 2));
			}, "the section back when it's on again");

		//Forget Link Data, in the History menu: the file, the yes, and the list go
		const theItems = await harness.getMenuItems (theApp, "History");
		harness.assert (theItems.some (function (item) {
			return ((item.label === "Forget Link Data") && ((item.accelerator === undefined) || (item.accelerator === null) || (item.accelerator === "")));
			}), "the History menu should have Forget Link Data, with no key.");
		await harness.clickMenuItem (theApp, "History", "Forget Link Data");
		theSection = await waitForSection (theApp, function (x) {
			return ((x !== undefined) && (x.items.length === 0) && (x.button === "Find more on this site"));
			}, "the section empty after forgetting");
		harness.assert (getDataFiles (theApp).length === 0, "the feature's data folder should be empty after forgetting, it has " + JSON.stringify (getDataFiles (theApp)));
		const sitePrefs = (await harness.getPrefs (theApp)).sites [theOrigin];
		harness.assert ((sitePrefs === undefined) || (sitePrefs ["backlinks.flCrawl"] === undefined), "the yes for the site should be forgotten too.");
		checkNoErrors (theApp);
		}
	finally {
		await harness.close (theApp);
		}
	}

async function testMadeSite () {
	const theSite = getTestSite ();
	const theServer = await startTestServer (theSite, true), otherServer = await startTestServer ({pages: {
		"/a.md": "# Page A\n\nPage A says: go to [page B](b.md) next. a-marker\n",
		"/b.md": "# Page B\n\nNothing more. b-marker\n"
		}}, false);
	const theApp = await harness.launchApp ({server: theServer});
	const theOrigin = theServer.origin;
	try {
		await harness.waitForPage (theApp, {text: "start-marker"});
		await harness.openUrl (theApp, "/hostile.md", {text: "hostile-marker"}); //read, so its link to inline.md is known
		await harness.openUrl (theApp, "/targets/inline.md", {text: "target-inline-marker"});
		var theSection = await waitForSection (theApp, function (x) {
			return ((x !== undefined) && (x.items.length === 1));
			}, "the hostile page listed");

		//a title and a sentence that are HTML are words, nothing more
		harness.assert (theSection.items [0].title === "<img src=x onerror=window.backlinksPwned=1> <b>Bold</b> title", "a title that's HTML should show as it's written, not " + theSection.items [0].title);
		harness.assert (theSection.ctElementsFromPages === 0, "nothing from a page should become an element in the section.");
		harness.assert (theSection.items [0].context === "This one's title is HTML, and so is its sentence: window.backlinksPwned=2 see the inline page now.", "the sentence should be its words, without the tags, not " + theSection.items [0].context);
		harness.assert ((await harness.evaluate (theApp, function () {
			return (window.backlinksPwned);
			})) === undefined, "nothing a page says should run.");
		harness.assert (countRequests (theServer.requests, "/filler/3.md") + countRequests (theServer.requests, "/targets/bare.md") === 0, "the site's other pages shouldn't have been asked for yet.");

		//the crawl: each page of the outline once, two at a time at most, and the count shows as it goes
		theServer.ctMostActive = 0;
		const ctRequestsBefore = theServer.requests.length;
		await theApp.page.click (".backlinksButtonFind");
		const theCounts = await harness.evaluate (theApp, function () { //what the counting line says, each time it changes, until the crawl is over
			return (new Promise (function (resolve) {
				const theLines = [];
				const theTimer = setInterval (function () {
					const theStatus = document.querySelector (".backlinksStatusText");
					const theText = (theStatus === null) ? "" : theStatus.textContent;
					if ((theText.length > 0) && (theLines [theLines.length - 1] !== theText)) {
						theLines.push (theText);
						}
					if ((theText.indexOf ("Looked through") === 0) || (theLines.length > 500)) {
						clearInterval (theTimer);
						resolve (theLines);
						}
					}, 20);
				}));
			});
		const ctInOutline = Object.keys (theSite.pages).length - 1; //all but secret.md
		harness.assert (theCounts.some (function (theLine) {
			return (new RegExp ("^Looking through this site, \\d+ of " + ctInOutline + " pages\\.$").test (theLine));
			}), "the section should count along as the site is read; it said " + JSON.stringify (theCounts));
		harness.assert (theCounts [theCounts.length - 1] === "Looked through the " + ctInOutline + " pages in this site's table of contents.", "the last line should say it's done, not " + theCounts [theCounts.length - 1]);
		harness.assert (theServer.ctMostActive <= 2, "the crawl should never have more than two requests out, it had " + theServer.ctMostActive);
		harness.assert (theServer.ctMostActive === 2, "the crawl should use its two workers, the most out at once was " + theServer.ctMostActive);
		const pathsCrawled = theServer.requests.slice (ctRequestsBefore).map (function (item) {
			return (item.path);
			}).filter (function (thePath) {
				return (thePath.indexOf ("/.well-known/") !== 0);
				});
		harness.assert (pathsCrawled.length === ctInOutline, "the crawl should have made " + ctInOutline + " requests, one for each page of the outline, not " + pathsCrawled.length + ": " + pathsCrawled.join (", "));
		harness.assert (new Set (pathsCrawled).size === ctInOutline, "no page should be asked for twice.");
		harness.assert ((pathsCrawled.indexOf ("/secret.md") === -1) && (pathsCrawled.indexOf ("/picture.png") === -1), "a page that isn't in the outline, and a picture that is, shouldn't be asked for.");
		harness.assert (pathsCrawled.indexOf ("/folder/") !== -1, "the folder should be asked for by the address the outline has.");

		//every kind of link the hub has: inline (twice, once with a #part: one item), and the hostile page read before
		theSection = await waitForSection (theApp, function (x) {
			return ((x !== undefined) && (x.items.length === 2));
			}, "the hub listed on inline.md");
		harness.assert (theSection.items [1].title === "The hub", "the hub should be listed, not " + theSection.items [1].title);
		harness.assert (theSection.items [1].context === "The second sentence has an inline link in its middle.", "only the link's sentence, without its Markdown, not " + theSection.items [1].context);
		const theExpected = {
			"/targets/ref.md": "Reference links work too: see the reference page for one, and Shortcut for the other kind.",
			"/targets/shortcut.md": "Reference links work too: see the reference page for one, and Shortcut for the other kind.",
			"/targets/auto.md": "A list item with an autolink, " + theOrigin + "/targets/auto.md, in it.",
			"/targets/bare.md": "A bare address, " + theOrigin + "/targets/bare.md, which the converter links.",
			"/folder/index.md": "The folder, by its address: the folder." //linked as folder/, read as folder/index.md: one page
			};
		for (var thePath in theExpected) {
			await harness.openUrl (theApp, thePath, {text: (thePath === "/folder/index.md") ? "folder-marker" : "target-" + pathTool.basename (thePath, ".md") + "-marker"});
			theSection = await waitForSection (theApp, function (x) {
				return ((x !== undefined) && (x.items.length === 1));
				}, "the hub listed on " + thePath);
			harness.assert ((theSection.items [0].title === "The hub") && (theSection.items [0].context === theExpected [thePath]), thePath + " should list the hub with its sentence, not " + JSON.stringify (theSection.items [0]));
			}

		//a link in code isn't a link
		await harness.openUrl (theApp, "/targets/code.md", {text: "target-code-marker"});
		theSection = await waitForSection (theApp, function (x) {
			return ((x !== undefined) && (x.status !== undefined));
			}, "the section on code.md");
		harness.assert ((theSection.items.length === 0) && (theSection.status === "None of the " + ctInOutline + " pages in this site's table of contents links here."), "nothing links to code.md, the section says " + JSON.stringify (theSection));

		//more than eight: the rest wait behind Show all
		await harness.openUrl (theApp, "/hub.md", {text: "hub-marker"});
		theSection = await waitForSection (theApp, function (x) {
			return ((x !== undefined) && (x.items.length === 8));
			}, "the first eight of the hub's");
		harness.assert ((await theApp.page.textContent (".backlinksButtonMore")) === "Show all " + ctFillerPages, "the button should say how many there are.");
		await harness.scrollPage (theApp, "bottom");
		await harness.screenshot (theApp, pathTool.join (folderShots, "17-backlinks-many.png"));
		await theApp.page.click (".backlinksButtonMore");
		theSection = await getSection (theApp);
		harness.assert (theSection.items.length === ctFillerPages, "Show all should show all " + ctFillerPages + ", not " + theSection.items.length);

		//inside a day the site isn't read again, however many of its pages are opened
		const ctRequestsAfter = theServer.requests.length;
		await harness.openUrl (theApp, "/start.md", {text: "start-marker"});
		await harness.openUrl (theApp, "/hub.md", {text: "hub-marker"});
		await sleep (2500);
		const pathsSince = theServer.requests.slice (ctRequestsAfter).map (function (item) {
			return (item.path);
			}).filter (function (thePath) {
				return (thePath.indexOf ("/filler/") === 0);
				});
		harness.assert (pathsSince.length === 0, "the site shouldn't be read again inside a day, but these were asked for: " + pathsSince.join (", "));

		//a site with no table of contents: the pages read are the only source, and nothing is offered
		await harness.openUrl (theApp, otherServer.origin + "/a.md", {text: "a-marker"});
		await harness.openUrl (theApp, otherServer.origin + "/b.md", {text: "b-marker"});
		theSection = await waitForSection (theApp, function (x) {
			return ((x !== undefined) && (x.items.length === 1));
			}, "page A listed on page B");
		harness.assert ((theSection.items [0].title === "Page A") && (theSection.items [0].context === "Page A says: go to page B next."), "page B should list page A, titled by its heading, not " + JSON.stringify (theSection.items [0]));
		harness.assert ((theSection.button === undefined) && (theSection.status === undefined), "a site with no table of contents has nothing to look through, the section offers " + theSection.button);
		await harness.openUrl (theApp, otherServer.origin + "/a.md", {text: "a-marker"});
		await sleep (500);
		harness.assert ((await getSection (theApp)) === undefined, "a page nothing links to, on a site with no table of contents, has no section.");
		await sleep (2000); //a table is written a moment after it changes
		harness.assert (getDataFiles (theApp).length === 2, "each site has a file of its own, there are " + JSON.stringify (getDataFiles (theApp)));
		checkNoErrors (theApp);
		}
	finally {
		await harness.close (theApp);
		await theServer.close ();
		await otherServer.close ();
		}
	}

//12/5/26 by CC -- the feature's main.js by itself, with a context made here: how it reads a page, without the app

function loadAlone (folderData, thePrefs) { //the feature's app side, called as featureLoader calls it; answers what it registered
	const theAlone = {handlers: {}, pageFetched: undefined, appListeners: {}, fnamesRead: []};
	const theContext = {
		slug: "backlinks",
		dataFolder: folderData,
		app: {on: function (theName, theFunction) {
			theAlone.appListeners [theName] = theFunction;
			}},
		getPref: function (theKey, theDefault) {
			return ((thePrefs [theKey] === undefined) ? theDefault : thePrefs [theKey]);
			},
		readJson: function (fname, theDefault) {
			theAlone.fnamesRead.push (fname);
			try {
				return (JSON.parse (fs.readFileSync (pathTool.join (folderData, fname)).toString ()));
				}
			catch (err) {
				return (theDefault);
				}
			},
		writeJson: function (fname, jstruct) {
			fs.mkdirSync (folderData, {recursive: true});
			fs.writeFileSync (pathTool.join (folderData, fname), JSON.stringify (jstruct));
			},
		send: function () {
			},
		handle: function (theName, theFunction) {
			theAlone.handlers [theName] = theFunction;
			},
		onPageFetched: function (theFunction) {
			theAlone.pageFetched = theFunction;
			},
		pageRequests: {getToc: function (theUrl, callback) {
			callback (undefined);
			}}
		};
	require (pathTool.join (__dirname, "..", "features", "backlinks", "main.js")) (theContext);
	return (theAlone);
	}
async function testReadingAlone () {
	const folderData = fs.mkdtempSync (pathTool.join (os.tmpdir (), "bonbon-backlinks-"));
	try {
		const theAlone = loadAlone (folderData, {});
		const theOrigin = "http://alone.test";
		function addPage (thePath, mdtext) { //answers how long the reading took
			const whenStarted = Date.now ();
			harness.assert (theAlone.handlers.addPage ({url: theOrigin + thePath, markdown: mdtext}) === true, thePath + " should have been taken.");
			return (Date.now () - whenStarted);
			}
		async function getLinksTo (thePath) {
			return ((await theAlone.handlers.get (theOrigin + thePath)).links);
			}

		//a page the reader opens is read after it has gone on to the window, not before
		theAlone.pageFetched (theOrigin + "/visited.md", {flOk: true, url: theOrigin + "/visited.md", source: "# Visited\n\nSee [the target](target.md) now.\n", headers: {etag: "\"abc\""}}, {flAsItCame: false});
		harness.assert ((await getLinksTo ("/target.md")).length === 0, "a page that's fetched shouldn't be read for links before the answer goes on to the shell.");
		await sleep (50);
		var theLinks = await getLinksTo ("/target.md");
		harness.assert ((theLinks.length === 1) && (theLinks [0].title === "Visited") && (theLinks [0].before + theLinks [0].link + theLinks [0].after === "See the target now."), "a moment later the fetched page's link should be known, not " + JSON.stringify (theLinks));

		//a link written as HTML is a link
		addPage ("/html.md", "# HTML\n\nFirst sentence. Here is <a href=\"anchored.md#part\">an <b>HTML</b> link</a> in a sentence. And <a class='x' href='query.md?a=1&amp;b=2' title=\"t\">another</a>, and <a href=bare.md>a bare one</a>.\n");
		theLinks = await getLinksTo ("/anchored.md");
		harness.assert ((theLinks.length === 1) && (theLinks [0].link === "an HTML link") && (theLinks [0].before === "Here is ") && (theLinks [0].after === " in a sentence."), "an HTML anchor should be counted, with its words and its sentence, not " + JSON.stringify (theLinks));
		harness.assert (((await getLinksTo ("/query.md?a=1&b=2")).length === 1) && ((await getLinksTo ("/bare.md")).length === 1), "anchors with apostrophes, with other attributes and with no quotes should be counted.");

		//a long sentence with many links: the words near the link, cut at a word, and none of the marks
		var theCloud = "";
		for (var i = 0; i < 200; i++) {
			theCloud += "[tag " + i + "](/tags/" + i + ".md) and ";
			}
		addPage ("/cloud.md", "# Cloud\n\n" + theCloud + "\n");
		theLinks = await getLinksTo ("/tags/100.md");
		harness.assert ((theLinks.length === 1) && (theLinks [0].link === "tag 100") && /^…[a-z0-9 ]+ tag 99 and $/.test (theLinks [0].before) && /^ and tag 101 and [a-z0-9 ]+…$/.test (theLinks [0].after) && (theLinks [0].before.length <= 141) && (theLinks [0].after.length <= 141), "a link in the middle of a long sentence should have the words near it, not " + JSON.stringify (theLinks));

		//pages made to be slow to read aren't: the reviewer's took 2.1, 43.6 and 4.7 seconds
		const theSlowOnes = {
			"/slow/links.md": new Array (4001).join ("[a tag](/tags/x.md) · "),
			"/slow/long.md": "[a](/tags/x.md) " + new Array (180001).join ("word "),
			"/slow/brackets.md": "[a](/tags/x.md) " + new Array (20001).join ("[x\\"),
			"/slow/blocks.md": new Array (18).join ("[a](/tags/x.md) " + new Array (5001).join ("[x\\") + "\n\n"),
			"/slow/titles.md": new Array (40001).join ("[a](b ("),
			"/slow/tags.md": new Array (80001).join ("<a "),
			"/slow/anchors.md": new Array (25001).join ("<a href=x>"),
			"/slow/spaces.md": "# x" + new Array (250001).join (" ") + "y\n\n[a](/tags/x.md)" + new Array (200001).join (" ") + "z",
			"/slow/dots.md": "[a](/tags/x.md) " + new Array (250001).join (".") + " x",
			"/slow/address.md": "http://alone.test/" + new Array (250001).join (".") + "x"
			};
		for (var thePath in theSlowOnes) {
			const ctMs = addPage (thePath, theSlowOnes [thePath]);
			harness.assert (ctMs < 1000, thePath + " (" + theSlowOnes [thePath].length + " characters) should be read in well under a second, it took " + ctMs + " ms.");
			}
		harness.assert ((await getLinksTo ("/tags/x.md")).length >= 5, "the slow pages' first links should still be found.");

		//no more than 500 links are kept from a page
		var theList = "";
		for (var i = 0; i < 1000; i++) {
			theList += "* [item " + i + "](/items/" + i + ".md)\n";
			}
		addPage ("/list.md", "# List\n\n" + theList);
		harness.assert (((await getLinksTo ("/items/499.md")).length === 1) && ((await getLinksTo ("/items/500.md")).length === 0), "a page's first 500 links should be kept, and no more.");

		//the tables of the sites used longest ago leave memory once they're saved, and come back from their files
		for (var i = 0; i < 10; i++) {
			theAlone.handlers.addPage ({url: "http://site" + i + ".test/a.md", markdown: "# A\n\nTo [b](b.md).\n"});
			}
		theAlone.appListeners ["before-quit"] (); //writes them all
		const ctReadsBefore = theAlone.fnamesRead.length;
		theLinks = (await theAlone.handlers.get ("http://site0.test/b.md")).links;
		harness.assert (theAlone.fnamesRead.slice (ctReadsBefore).indexOf ("site-http_site0.test.json") !== -1, "the table of a site used ten sites ago should have left memory and been read from its file again.");
		harness.assert ((theLinks.length === 1) && (theLinks [0].title === "A"), "and what it had should still be there, not " + JSON.stringify (theLinks));
		await theAlone.handlers.get ("http://site9.test/b.md");
		harness.assert (theAlone.fnamesRead.slice (ctReadsBefore).indexOf ("site-http_site9.test.json") === -1, "the table of the site used last should still be in memory.");

		//no more than 200 sites' files are kept: the ones written longest ago go
		for (var i = 0; i < 205; i++) {
			const fpath = pathTool.join (folderData, "site-http_old" + i + ".test.json");
			fs.writeFileSync (fpath, JSON.stringify ({origin: "http://old" + i + ".test", pages: {}, aliases: {}}));
			fs.utimesSync (fpath, new Date (2020, 0, 1 + i), new Date (2020, 0, 1 + i));
			}
		const otherRun = loadAlone (folderData, {}); //the files are counted at a run's first save
		otherRun.handlers.addPage ({url: "http://newest.test/a.md", markdown: "# A\n\nTo [b](b.md).\n"});
		otherRun.appListeners ["before-quit"] ();
		const theFiles = fs.readdirSync (folderData);
		harness.assert (theFiles.length === 200, "there should be 200 sites' files after the oldest are deleted, not " + theFiles.length);
		harness.assert ((theFiles.indexOf ("site-http_newest.test.json") !== -1) && (theFiles.indexOf ("site-http_old0.test.json") === -1) && (theFiles.indexOf ("site-http_old204.test.json") !== -1), "the newest file should be kept and the oldest deleted.");
		}
	finally {
		fs.rmSync (folderData, {recursive: true, force: true});
		}
	}

//12/5/26 by CC -- stopping: the Stop button stops a crawl that the preference for every site began, and it stays stopped; turning off the preference that allowed a crawl stops it; and a page read before is asked for only if it's changed

async function testStopping () {
	const theServer = await startTestServer (getTestSite (), true);
	const theApp = await harness.launchApp ({server: theServer});
	function countPageRequests () { //for the site's pages, by anyone
		return (theServer.requests.filter (function (item) {
			return (item.path.endsWith (".md") || item.path.endsWith ("/"));
			}).length);
		}
	async function waitForRequests (ctWanted, theWhat) {
		for (var i = 0; i < 150; i++) {
			if (countPageRequests () >= ctWanted) {
				return;
				}
			await sleep (100);
			}
		throw new Error ("The crawl never got going (" + theWhat + "); " + countPageRequests () + " requests, " + ctWanted + " wanted.");
		}
	async function checkStopped (theWhat) { //nothing more is asked for, but what was already out; and the section offers, it doesn't count
		const ctAtStop = countPageRequests ();
		await sleep (3000);
		harness.assert (countPageRequests () - ctAtStop <= 2, theWhat + ": the crawl should have stopped, but " + (countPageRequests () - ctAtStop) + " more pages were asked for.");
		const theSection = await getSection (theApp);
		harness.assert ((theSection !== undefined) && (theSection.button === "Find more on this site") && ((theSection.status === undefined) || (theSection.status.indexOf ("Looking") === -1)), theWhat + ": the section should offer Find more, not count along; it's " + JSON.stringify (theSection));
		}
	try {
		await harness.waitForPage (theApp, {text: "start-marker"});
		await waitForSection (theApp, function (x) {
			return ((x !== undefined) && (x.button === "Find more on this site"));
			}, "the offer on the start page");
		await sleep (1200); //the shell's own asking, for the arrows, is over
		var ctBefore = countPageRequests ();

		//every site may be looked through: the crawl starts by itself; then the preference is turned off, and it stops
		await harness.setPref (theApp, "backlinks.flCrawl", true);
		await waitForRequests (ctBefore + 4, "with every site allowed");
		await waitForSection (theApp, function (x) {
			return ((x !== undefined) && (x.button === "Stop"));
			}, "the counting line, with Stop");
		await harness.setPref (theApp, "backlinks.flCrawl", false);
		await checkStopped ("With Look through every site turned off");
		harness.assert (countPageRequests () - ctBefore < 20, "the crawl should have been stopped well before the site's 34 pages were read.");

		//on again: it begins again, and the pages read before are asked for only if they've changed
		ctBefore = countPageRequests ();
		await harness.setPref (theApp, "backlinks.flCrawl", true);
		await waitForRequests (ctBefore + 4, "allowed again");
		const theConditional = theServer.requests.filter (function (item) {
			return (item.ifNoneMatch !== undefined);
			});
		harness.assert ((theConditional.length > 0) && theConditional.every (function (item) {
			return (item.status === 304);
			}), "pages read before should be asked for with If-None-Match and answered 304; the asking was " + JSON.stringify (theConditional));
		harness.assert (countPageRequests () - ctBefore <= 8, "a page that hasn't changed should be asked for once, not asked about and then asked for.");

		//Stop, with every site still allowed: it stops and stays stopped. It used to begin again at once, from the first page
		await waitForSection (theApp, function (x) {
			return ((x !== undefined) && (x.button === "Stop"));
			}, "the counting line again");
		await theApp.page.click (".backlinksButtonStop");
		await checkStopped ("After Stop, with every site allowed");
		await harness.openUrl (theApp, "/hub.md", {text: "hub-marker"}); //another page of the site doesn't begin it either
		await checkStopped ("After Stop, on another page of the site");

		//Find more is the reader's own, and begins it again; with the whole feature turned off it stops
		await harness.setPref (theApp, "backlinks.flCrawl", false);
		ctBefore = countPageRequests ();
		await theApp.page.click (".backlinksButtonFind");
		await waitForRequests (ctBefore + 4, "after Find more");
		harness.assert ((await harness.getPrefs (theApp)).sites [theServer.origin] ["backlinks.flCrawl"] === true, "Find more should be kept for the site.");
		await harness.setPref (theApp, "backlinks.flShow", false);
		const ctAtOff = countPageRequests ();
		await sleep (3000);
		harness.assert (countPageRequests () - ctAtOff <= 2, "with the feature turned off the crawl should have stopped, but " + (countPageRequests () - ctAtOff) + " more pages were asked for.");
		harness.assert ((await getSection (theApp)) === undefined, "and there should be no section.");

		//on again, with the site's yes: it runs to its end
		await harness.setPref (theApp, "backlinks.flShow", true);
		const theSection = await waitForSection (theApp, function (x) {
			return ((x !== undefined) && (x.status !== undefined) && (x.status.indexOf ("Looked through the") === 0));
			}, "the crawl over, after all the stopping");
		harness.assert (theSection.items.length === 8, "the hub's pages should be listed when the crawl is over, the first eight; there are " + theSection.items.length);
		checkNoErrors (theApp);
		}
	finally {
		await harness.close (theApp);
		await theServer.close ();
		}
	}

harness.runTest ("backlinks", async function () {
	await testReadingAlone ();
	await testFixtureSite ();
	await testMadeSite ();
	await testStopping ();
	});
