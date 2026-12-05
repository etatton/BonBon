/*  feeds.js -- 12/5/26 by CC

	The feeds feature, code/features/feeds: the feed button finds a
	page's feed three ways (the page is a feed, its front matter names
	one, its site's bonbon.json does) and subscribes; the subscriptions
	are an OPML file; the River of News is a page in a tab, with a
	history, drawn from RSS and Atom, newest first, by day and by feed;
	unread posts are marked and counted; a feed's HTML is never drawn;
	the app reads the feeds with a conditional GET, at startup and on a
	timer; OPML goes in and out. And, 12/5/26, what the review found: a
	middle click reads a post; a feed that's just been subscribed to
	has only its newest posts unread; a read post its feed has dropped
	goes from river.json when it's old; what's read is written a moment
	later, and when the app quits; and looking for a site's feed has a
	pref.

	Three servers: the fixture site, a second site whose bonbon.json
	names a feed (fixtures/feeds/site), and one made here that answers
	304 to If-None-Match, so the conditional GET can be counted.

	The pictures go in test/output, or where BONBON_TEST_SHOTS says.  */

const fs = require ("fs");
const os = require ("os");
const http = require ("http");
const pathTool = require ("path");
const harness = require ("./harness.js");

const folderShots = (process.env.BONBON_TEST_SHOTS === undefined) ? pathTool.join (__dirname, "output") : process.env.BONBON_TEST_SHOTS;
const selectorSubscribe = ".buttonFeature[data-name='feeds.subscribe']", selectorRiver = ".buttonFeature[data-name='feeds.river']";
const urlRiver = "bonbon://river";

function startEtagServer () { //a promise for a server with a feed, /feed.xml, that knows about ETags: {origin, state, close}. state.ctItems is how many items the feed has; state.requests is what was asked for it, [{etagSent, status}]. And /sometimes.xml, a feed that's a 404 once state.flGone is true. And, 12/5/26, /many.xml, a feed with 25 posts, and /moving.xml, which lists an old post and a recent one until state.flMoved is true, and then one new post
	const theState = {ctItems: 1, requests: []};
	var theOrigin;
	const theServer = http.createServer (function (req, res) {
		if ((req.url === "/sometimes.xml") && (theState.flGone !== true)) { //a second feed, one that can go away
			const xmltext = "<rss version=\"2.0\"><channel><title>Sometimes</title><item><title>Sometimes here</title><guid isPermaLink=\"false\">sometimes-1</guid><description>sometimes-item-marker</description><pubDate>Fri, 04 Dec 2026 11:00:00 GMT</pubDate></item></channel></rss>";
			res.writeHead (200, {"Content-Type": "application/rss+xml; charset=utf-8", "Content-Length": Buffer.byteLength (xmltext)});
			res.end (xmltext);
			return;
			}
		if ((req.url === "/many.xml") || (req.url === "/moving.xml")) {
			var theItems = "";
			function addItem (theName, when) {
				theItems += "<item><title>" + theName + "</title><link>" + theOrigin + "/" + theName + ".md</link><guid isPermaLink=\"false\">" + theName + "</guid><description>" + theName + "-marker</description><pubDate>" + when.toUTCString () + "</pubDate></item>\n";
				}
			if (req.url === "/many.xml") {
				for (var ixItem = 1; ixItem <= 25; ixItem++) { //oldest first in the file, a day apart: many-25 is the newest
					addItem ("many-" + ixItem, new Date (Date.UTC (2026, 9, ixItem, 12, 0, 0)));
					}
				}
			else if (theState.flMoved === true) {
				addItem ("moving-new", new Date (Date.now () - 60 * 1000));
				}
			else {
				addItem ("moving-old", new Date (Date.UTC (2026, 0, 1, 12, 0, 0)));
				addItem ("moving-recent", new Date (Date.now () - 60 * 60 * 1000));
				}
			const xmlMany = "<rss version=\"2.0\"><channel><title>" + ((req.url === "/many.xml") ? "Many" : "Moving") + "</title>\n" + theItems + "</channel></rss>";
			res.writeHead (200, {"Content-Type": "application/rss+xml; charset=utf-8", "Content-Length": Buffer.byteLength (xmlMany)});
			res.end (xmlMany);
			return;
			}
		if (req.url !== "/feed.xml") {
			res.writeHead (404, {"Content-Type": "text/plain"});
			res.end ("Not found.");
			return;
			}
		const theEtag = "\"items-" + theState.ctItems + "\"";
		if (req.headers ["if-none-match"] === theEtag) {
			theState.requests.push ({etagSent: req.headers ["if-none-match"], status: 304});
			res.writeHead (304, {"ETag": theEtag});
			res.end ();
			return;
			}
		var xmltext = "<?xml version=\"1.0\"?>\n<rss version=\"2.0\"><channel><title>Etag Fixture</title><link>" + theOrigin + "/</link>\n";
		for (var i = theState.ctItems; i >= 1; i--) {
			xmltext += "<item><title>Etag post " + i + "</title><guid isPermaLink=\"false\">etag-" + i + "</guid><description>etag-item-" + i + "-marker</description><pubDate>" + new Date (Date.UTC (2026, 11, 4, 13, i, 0)).toUTCString () + "</pubDate></item>\n";
			}
		xmltext += "</channel></rss>\n";
		theState.requests.push ({etagSent: req.headers ["if-none-match"], status: 200});
		res.writeHead (200, {"Content-Type": "application/rss+xml; charset=utf-8", "ETag": theEtag, "Content-Length": Buffer.byteLength (xmltext)});
		res.end (xmltext);
		});
	return (new Promise (function (resolve, reject) {
		theServer.on ("error", reject);
		theServer.listen (0, "127.0.0.1", function () {
			theOrigin = "http://localhost:" + theServer.address ().port;
			resolve ({
				origin: theOrigin,
				state: theState,
				close: function () {
					return (new Promise (function (resolveClose) {
						theServer.close (resolveClose);
						if (theServer.closeAllConnections !== undefined) {
							theServer.closeAllConnections ();
							}
						}));
					}
				});
			});
		}));
	}

function getFeeds (theApp) { //what the feature shows and knows, from the shell
	return (harness.evaluate (theApp, function (theSelectors) {
		const buttonSubscribe = document.querySelector (theSelectors.subscribe), buttonRiver = document.querySelector (theSelectors.river);
		const theBadge = buttonRiver.querySelector (".feedsBadge");
		return ({
			status: feedsStatus,
			urlCurrent: feedsUrlCurrent,
			flSubscribeDisabled: buttonSubscribe.classList.contains ("disabled"),
			flSubscribeOn: buttonSubscribe.classList.contains ("current"),
			flRiverOn: buttonRiver.classList.contains ("current"),
			badge: theBadge.textContent,
			flBadgeShowing: getComputedStyle (theBadge).display !== "none",
			ctUnreadMarks: document.querySelectorAll (".divPage .feedsItem.feedsUnread").length,
			ctItems: document.querySelectorAll (".divPage .feedsItem").length
			});
		}, {subscribe: selectorSubscribe, river: selectorRiver}));
	}
function waitForFeeds (theApp, theTest, theParam, theWhat) { //until theTest (theParam) is true in the shell
	return (theApp.page.waitForFunction (theTest, theParam, {timeout: 15000}).catch (function (err) {
		throw new Error ("Waited 15 seconds for " + theWhat + ". " + err.message.split ("\n") [0]);
		}));
	}
function waitForSubscriptions (theApp, ctSubscriptions) {
	return (waitForFeeds (theApp, function (ct) {
		return (feedsStatus.subscriptions.length === ct);
		}, ctSubscriptions, ctSubscriptions + " subscriptions"));
	}
function waitForUnread (theApp, ctUnread) {
	return (waitForFeeds (theApp, function (ct) {
		return (feedsStatus.ctUnread === ct);
		}, ctUnread, ctUnread + " unread posts"));
	}
function waitForButton (theApp, theState) { //the feed button: "none", "feed" or "subscribed"
	return (waitForFeeds (theApp, function (theParams) {
		const theButton = document.querySelector (theParams.selector);
		const theNow = (theButton.classList.contains ("disabled")) ? "none" : ((theButton.classList.contains ("current")) ? "subscribed" : "feed");
		return (theNow === theParams.state);
		}, {selector: selectorSubscribe, state: theState}, "the feed button to say " + theState));
	}
async function showRiver (theApp, theText) { //by its key, as a reader would
	const theLabel = await harness.pressAccelerator (theApp, "CmdOrCtrl+Shift+N");
	harness.assert (theLabel === "River of News", "CmdOrCtrl+Shift+N should be River of News, not " + theLabel + ".");
	await harness.waitForPage (theApp, {url: urlRiver, text: theText});
	}
async function answerAlert (theApp, theText) { //the app's alert dialog: check what it says, and click OK
	await theApp.page.waitForSelector (".divAlertDialog.in .divPrompt", {state: "visible"});
	const thePrompt = await theApp.page.textContent (".divAlertDialog.in .divPrompt");
	harness.assert (thePrompt.indexOf (theText) !== -1, "the dialog should say \"" + theText + "\", it says \"" + thePrompt + "\".");
	await theApp.page.waitForTimeout (500); //Bootstrap slides it in
	await theApp.page.click (".divAlertDialog.in #idAlertDialogOkButton");
	await theApp.page.waitForSelector (".divAlertDialog.in", {state: "detached"});
	await theApp.page.waitForSelector (".modal-backdrop", {state: "detached"}); //and it has faded out
	return (thePrompt);
	}
async function subscribeByDialog (theApp, theUrl) { //Feeds > Subscribe to a Feed..., with the address typed in
	await harness.clickMenuItem (theApp, "Feeds", "Subscribe to a Feed...");
	await theApp.page.waitForSelector (".divAskDialog input[name='xlInput']", {state: "visible"});
	await theApp.page.waitForTimeout (500);
	await theApp.page.fill (".divAskDialog input[name='xlInput']", theUrl);
	await theApp.page.click (".divAskDialog .btn-primary");
	}
function readOpml (theApp) {
	return (fs.readFileSync (pathTool.join (theApp.dataFolder, "features", "feeds", "subscriptions.opml")).toString ());
	}
function readRiverFile (theApp) {
	return (JSON.parse (fs.readFileSync (pathTool.join (theApp.dataFolder, "features", "feeds", "river.json")).toString ()));
	}
async function waitForRiverFile (theApp, theTest, theWhat) { //river.json, once theTest (its items) is true; what's read is written a moment after it's read
	var theItems;
	for (var ctTries = 0; ctTries < 50; ctTries++) {
		try {
			theItems = readRiverFile (theApp).items;
			if (theTest (theItems)) {
				return (theItems);
				}
			}
		catch (err) { //not there yet, or being written
			}
		await theApp.page.waitForTimeout (100);
		}
	throw new Error ("Waited 5 seconds for river.json to have " + theWhat + ".");
	}
function invokeFeeds (theApp, theName, theParam) { //ask the app's side, as the window's side does
	return (harness.evaluate (theApp, function (theParams) {
		return (bonbon.invoke ("feeds." + theParams.name, theParams.param));
		}, {name: theName, param: theParam}));
	}
function checkNoErrors (theApp, theWhen) {
	harness.assert (theApp.pageErrors.length === 0, "no exception should go uncaught in the shell " + theWhen + ": " + theApp.pageErrors.join (" | "));
	const theBad = theApp.consoleMessages.filter (function (theMessage) {
		return ((theMessage.indexOf ("feature") !== -1) && (theMessage.indexOf ("failed") !== -1));
		});
	harness.assert (theBad.length === 0, "no feature's function should fail " + theWhen + ": " + theBad.join (" | "));
	}

harness.runTest ("feeds", async function () {
	const dataFolder = fs.mkdtempSync (pathTool.join (os.tmpdir (), "bonbon-test-feeds-"));
	const theServer = await harness.startServer ();
	const siteServer = await harness.startServer ({folder: pathTool.join (__dirname, "fixtures", "feeds", "site")});
	const etagServer = await startEtagServer ();
	const urlRss = theServer.origin + "/rss.xml", urlAtom = theServer.origin + "/feeds/atom.xml", urlMarkdownFeed = theServer.origin + "/feeds/markdown.xml";
	const urlSiteFeed = siteServer.origin + "/news.xml", urlEtagFeed = etagServer.origin + "/feed.xml";
	var theApp;
	try {
		theApp = await harness.launchApp ({server: theServer, dataFolder, env: {TZ: "UTC"}});
		try {
			const thePage = theApp.page;
			await harness.waitForPage (theApp, {text: "Welcome to the BonBon test site"});

			//what's there before anything is subscribed to: two buttons, the commands, the prefs
			var theFeeds = await getFeeds (theApp);
			harness.assert (theFeeds.flSubscribeDisabled && !theFeeds.flSubscribeOn, "the home page's site names no feed, so the feed button should be gray.");
			harness.assert (!theFeeds.flBadgeShowing, "with nothing unread there should be no count on the river button.");
			const viewItem = (await harness.getMenuItems (theApp, "View")).find (function (item) {
				return (item.label === "River of News");
				});
			harness.assert ((viewItem !== undefined) && (viewItem.accelerator === "CmdOrCtrl+Shift+N"), "View should have River of News, with its key: " + JSON.stringify (viewItem));
			const feedsMenu = await harness.getMenuItems (theApp, "Feeds");
			harness.assert (feedsMenu !== undefined, "there should be a Feeds menu.");
			const feedsLabels = feedsMenu.map (function (item) {
				return (item.label);
				});
			["Subscribe to This Page's Feed", "Subscribe to a Feed...", "Check for New Posts", "Mark All Read", "Import Subscriptions...", "Export Subscriptions..."].forEach (function (theLabel) {
				harness.assert (feedsLabels.indexOf (theLabel) !== -1, "the Feeds menu should have " + theLabel + ": " + feedsLabels.join (", "));
				});
			harness.assert (feedsMenu [0].enabled === false, "Subscribe to This Page's Feed should be dimmed on a page with no feed.");
			harness.assert (feedsMenu.every (function (item) {
				return (item.accelerator === undefined);
				}), "the Feeds menu's commands have no keys of their own.");
			harness.assert ((await harness.runCommand (theApp, "feeds.subscribeHere")) === false, "the command shouldn't run on a page with no feed.");

			//a page that isn't Markdown, and an empty tab: nothing happens, nothing breaks
			await harness.openUrl (theApp, "/files/data.json");
			await waitForButton (theApp, "none");
			await thePage.click (selectorSubscribe);
			await harness.openUrl (theApp, "/feeds/notafeed.xml", {text: "catalog"});
			await waitForButton (theApp, "none"); //XML, but not a feed
			await harness.evaluate (theApp, function () {
				bonbon.newTab ();
				});
			await waitForButton (theApp, "none");
			await thePage.click (selectorSubscribe);
			theFeeds = await getFeeds (theApp);
			harness.assert ((theFeeds.status.subscriptions.length === 0) && (theFeeds.urlCurrent === undefined), "a click on the gray feed button, in an empty tab, should do nothing: " + JSON.stringify (theFeeds.status.subscriptions));
			harness.assert ((await harness.getState (theApp)).url === undefined, "the empty tab should still be empty.");

			//the river with no subscriptions, in the empty tab: it says how to start
			await showRiver (theApp, "You haven't subscribed to a feed yet.");
			theFeeds = await getFeeds (theApp);
			harness.assert (theFeeds.flRiverOn && theFeeds.flSubscribeDisabled, "on the river the river button is on, and the feed button gray.");
			harness.assert ((await harness.getState (theApp)).title === "River of News", "the river's tab should be titled River of News.");
			harness.assert ((await thePage.locator (".divPage .feedsRiverButton").count ()) === 0, "with no subscriptions the river has no buttons.");
			await harness.evaluate (theApp, function () {
				bonbon.closeTab ();
				});

			//DISCOVERY 1: the page is a feed. The button lights, a click subscribes
			await harness.openUrl (theApp, "/rss.xml", {text: "BonBon Fixture Site"});
			await waitForButton (theApp, "feed");
			theFeeds = await getFeeds (theApp);
			harness.assert (theFeeds.urlCurrent === urlRss, "the feed of an RSS file is itself, not " + theFeeds.urlCurrent + ".");
			await harness.screenshot (theApp, pathTool.join (folderShots, "12-feeds-button-lit.png"));
			await thePage.click (selectorSubscribe);
			await waitForButton (theApp, "subscribed");
			await waitForUnread (theApp, 5);
			theFeeds = await getFeeds (theApp);
			harness.assert (theFeeds.flBadgeShowing && (theFeeds.badge === "5"), "the river button should say 5 unread: " + JSON.stringify ({badge: theFeeds.badge, showing: theFeeds.flBadgeShowing}));
			var opmltext = readOpml (theApp);
			harness.assert ((opmltext.indexOf ("<opml") !== -1) && (opmltext.indexOf ("xmlUrl=\"" + urlRss + "\"") !== -1) && (opmltext.indexOf ("title=\"BonBon Fixture Site\"") !== -1) && (opmltext.indexOf ("htmlUrl=\"" + theServer.origin + "/\"") !== -1) && (opmltext.indexOf ("type=\"rss\"") !== -1), "subscriptions.opml should be an OPML subscription list with the feed in it: " + opmltext);
			const subscribeItem = (await harness.getMenuItems (theApp, "Feeds")) [0];
			harness.assert ((subscribeItem.label === "Unsubscribe from This Page's Feed") && subscribeItem.enabled, "the command should offer to unsubscribe now: " + JSON.stringify (subscribeItem));

			//THE RIVER: a page in the tab, newest first, by day and by feed, unread marked
			await showRiver (theApp, "Welcome aboard");
			var theRiver = await harness.evaluate (theApp, function () {
				function getTexts (theSelector) {
					return (Array.from (document.querySelectorAll (".divPage " + theSelector)).map (function (theElement) {
						return (theElement.textContent.trim ());
						}));
					}
				return ({
					days: getTexts ("h2.feedsDay"),
					feeds: getTexts ("h3.feedsFeedTitle"),
					titles: getTexts (".feedsItemTitle"),
					times: getTexts (".feedsItemTime"),
					bodies: getTexts (".feedsItemBody"),
					hrefs: Array.from (document.querySelectorAll (".divPage a.feedsItemTitle")).map (function (theLink) {
						return (theLink.href);
						}),
					bar: document.querySelector (".divPage .feedsRiverBar").textContent,
					kind: bonbon.getPageInfo ().kind,
					ixHistory: bonbon.currentTab ().ixHistory
					});
				});
			harness.assert (JSON.stringify (theRiver.titles) === JSON.stringify (["Macros", "Feeds", "Formatting tour", "The long read", "Welcome aboard"]), "the posts should be newest first: " + JSON.stringify (theRiver.titles));
			harness.assert (JSON.stringify (theRiver.days) === JSON.stringify (["Tuesday, December 1, 2026", "Monday, November 23, 2026", "Monday, November 16, 2026", "Monday, November 9, 2026", "Monday, November 2, 2026", "Subscriptions"]), "a heading for each day, then the subscriptions: " + JSON.stringify (theRiver.days));
			harness.assert ((theRiver.feeds.length === 5) && (theRiver.feeds [0] === "BonBon Fixture Site"), "each day should have the feed's name over its posts: " + JSON.stringify (theRiver.feeds));
			harness.assert (theRiver.times [0] === "2:00 PM", "a post shows its time, 2:00 PM for the first: " + theRiver.times [0]);
			harness.assert (theRiver.bodies [0] === "Front matter values, placed in the text by the writer.", "a post shows its description: " + theRiver.bodies [0]);
			harness.assert (theRiver.hrefs [0] === theServer.origin + "/2026/12/01/macros.md", "a post's title links to the post: " + theRiver.hrefs [0]);
			harness.assert (theRiver.bar.indexOf ("5 unread") !== -1, "the bar should count the unread posts: " + theRiver.bar);
			harness.assert (theRiver.kind === "markdown", "the river is a page like any other to the shell, kind markdown, not " + theRiver.kind + ".");
			theFeeds = await getFeeds (theApp);
			harness.assert ((theFeeds.ctItems === 5) && (theFeeds.ctUnreadMarks === 5), "all five posts should be marked unread: " + theFeeds.ctUnreadMarks + " of " + theFeeds.ctItems);
			await harness.screenshot (theApp, pathTool.join (folderShots, "12-feeds-river.png"));

			//the Markdown button shows the river as Markdown
			await thePage.click (".buttonSource");
			await thePage.waitForFunction (function () {
				return (document.querySelector (".divPage .preSource") !== null);
				});
			const theSource = await harness.getPageText (theApp);
			harness.assert ((theSource.indexOf ("# River of News") !== -1) && (theSource.indexOf ("## Tuesday, December 1, 2026") !== -1) && (theSource.indexOf ("**[Macros](" + theServer.origin + "/2026/12/01/macros.md)** 2:00 PM") !== -1), "the Markdown button should show the river's Markdown: " + theSource.substr (0, 400));
			await thePage.click (".buttonSource");
			await thePage.waitForFunction (function () {
				return (document.querySelectorAll (".divPage .feedsItem.feedsUnread").length === 5);
				}); //the marks are put back when the page is drawn again

			//it has a history: Back to the feed, Forward to the river
			await harness.evaluate (theApp, function () {
				bonbon.goBack ();
				});
			await harness.waitForPage (theApp, {url: "/rss.xml", text: "BonBon Fixture Site"});
			await harness.evaluate (theApp, function () {
				bonbon.goForward ();
				});
			await harness.waitForPage (theApp, {url: urlRiver, text: "Welcome aboard"});

			//clicking through to a post reads it
			await thePage.click (".divPage a.feedsItemTitle:has-text('Macros')");
			await harness.waitForPage (theApp, {url: "/2026/12/01/macros.md"});
			await waitForUnread (theApp, 4);
			await harness.evaluate (theApp, function () {
				bonbon.goBack ();
				});
			await harness.waitForPage (theApp, {url: urlRiver, text: "Welcome aboard"});
			await thePage.waitForFunction (function () {
				return (document.querySelectorAll (".divPage .feedsItem.feedsUnread").length === 4);
				});
			harness.assert ((await thePage.locator (".divPage .feedsItem:not(.feedsUnread) .feedsItemTitle").textContent ()) === "Macros", "Macros should be the post that's read.");
			harness.assert ((await getFeeds (theApp)).badge === "4", "the count should be 4.");

			//DISCOVERY 2: the page's front matter names a feed, an Atom feed. Its command subscribes
			await harness.openUrl (theApp, "/feeds/frontmatter.md", {text: "frontmatter-feed-marker"});
			await waitForButton (theApp, "feed");
			harness.assert ((await getFeeds (theApp)).urlCurrent === urlAtom, "the front matter's feed, made whole, should be " + urlAtom + ".");
			harness.assert ((await harness.runCommand (theApp, "feeds.subscribeHere")) === true, "Subscribe to This Page's Feed should run.");
			await waitForButton (theApp, "subscribed");
			await waitForUnread (theApp, 7);

			//DISCOVERY 3, and Subscribe to a Feed...: a feed whose items carry Markdown, by its address; the river comes up
			await subscribeByDialog (theApp, urlMarkdownFeed);
			await harness.waitForPage (theApp, {url: urlRiver, text: "untitled-markdown-marker"});
			await waitForUnread (theApp, 9);

			//ATOM, and a feed's HTML: the words are there, the HTML isn't, nothing ran
			theRiver = await harness.evaluate (theApp, function () {
				const divPage = document.querySelector (".divPage");
				function getItem (theTitle) {
					return (Array.from (divPage.querySelectorAll (".feedsItem")).find (function (divItem) {
						return (divItem.textContent.indexOf (theTitle) !== -1);
						}));
					}
				const itemHtml = getItem ("An entry with HTML in it"), itemXhtml = getItem ("An entry in XHTML"), itemText = getItem ("A plain entry"), itemMarkdown = getItem ("A titled post"), itemUntitled = getItem ("untitled-markdown-marker");
				return ({
					text: divPage.innerText,
					titles: Array.from (divPage.querySelectorAll (".feedsItem")).slice (0, 5).map (function (divItem) {
						return (divItem.querySelector (".feedsItemHead").textContent.trim ());
						}),
					feedsOfFirstDay: Array.from (divPage.querySelectorAll ("h2.feedsDay")) [0].textContent,
					ctScripts: divPage.querySelectorAll ("script, iframe, object, style").length,
					ctHandlers: Array.from (divPage.querySelectorAll ("*")).filter (function (theElement) {
						return (Array.from (theElement.attributes).some (function (theAttribute) {
							return (theAttribute.name.toLowerCase ().indexOf ("on") === 0);
							}));
						}).length,
					badLinks: Array.from (divPage.querySelectorAll ("a")).filter (function (theLink) {
						return (theLink.hasAttribute ("href") && !/^https?:/i.test (theLink.getAttribute ("href")) && (theLink.getAttribute ("href").charAt (0) !== "#"));
						}).map (function (theLink) {
							return (theLink.getAttribute ("href"));
							}),
					ctImagesInAtom: itemHtml.querySelectorAll ("img").length,
					htmlBody: itemHtml.querySelector (".feedsItemBody").innerHTML,
					hrefHtml: itemHtml.querySelector ("a.feedsItemTitle").href,
					xhtmlBody: itemXhtml.querySelector (".feedsItemBody").textContent.trim (),
					ctLinksInXhtml: itemXhtml.querySelectorAll (".feedsItemBody a").length,
					textBody: itemText.querySelector (".feedsItemBody").textContent.trim (),
					ctEm: itemMarkdown.querySelectorAll (".feedsItemBody em").length,
					ctStrong: itemMarkdown.querySelectorAll (".feedsItemBody strong").length,
					ctHeadings: itemMarkdown.querySelectorAll ("h1, h2, h3, h4").length,
					hrefRelative: itemMarkdown.querySelector (".feedsItemBody a").href,
					scriptLink: Array.from (itemMarkdown.querySelectorAll (".feedsItemBody a")).map (function (theLink) {
						return (theLink.textContent + "=" + theLink.getAttribute ("href"));
						}),
					untitledHead: itemUntitled.querySelector (".feedsItemHead").textContent.trim (),
					untitledHref: itemUntitled.querySelector (".feedsItemHead a").href,
					flPwned: window.feedsPwned
					});
				});
			harness.assert (JSON.stringify (theRiver.titles) === JSON.stringify (["A titled post 3:00 PM", "9:30 AM", "An entry with HTML in it 6:30 PM", "An entry in XHTML 8:05 AM", "A plain entry 8:15 PM"]), "the three feeds' posts should be in one river, newest first: " + JSON.stringify (theRiver.titles));
			harness.assert (theRiver.feedsOfFirstDay === "Thursday, December 3, 2026", "the newest day should be first: " + theRiver.feedsOfFirstDay);
			["atom-html-marker, with bold words.", "A second paragraph & an ampersand.", "atom-xhtml-marker in a link.", "atom-text-marker <script>window.feedsPwned = true</script> &boom; stays text.", "markdown-source-marker", "strong words", "untitled-markdown-marker", "Atom Fixture & Sons"].forEach (function (theText) {
				harness.assert (theRiver.text.indexOf (theText) !== -1, "the river should say \"" + theText + "\".");
				});
			["description-not-shown-marker", "untitled-description-marker", "boom-entity-marker"].forEach (function (theText) {
				harness.assert (theRiver.text.indexOf (theText) === -1, "the river shouldn't say \"" + theText + "\": a post with Markdown shows that, not its description, and a feed can't define entities.");
				});
			harness.assert ((theRiver.ctScripts === 0) && (theRiver.ctHandlers === 0) && (theRiver.ctImagesInAtom === 0), "nothing of a feed's HTML should be in the page: " + JSON.stringify ({scripts: theRiver.ctScripts, handlers: theRiver.ctHandlers, images: theRiver.ctImagesInAtom}) + " " + theRiver.htmlBody);
			harness.assert (theRiver.htmlBody.indexOf ("<b>") === -1, "an item's own tags aren't drawn, not even bold: " + theRiver.htmlBody);
			harness.assert (theRiver.flPwned === undefined, "no script from a feed should have run.");
			harness.assert (theRiver.badLinks.length === 0, "every link in the river should be http or https: " + JSON.stringify (theRiver.badLinks));
			harness.assert (theRiver.ctLinksInXhtml === 0, "the javascript: link in the XHTML entry is only its words.");
			harness.assert (theRiver.hrefHtml === theServer.origin + "/2026/11/16/formatting.md", "an Atom link relative to the feed is made whole: " + theRiver.hrefHtml);
			harness.assert ((theRiver.ctEm === 1) && (theRiver.ctStrong >= 1), "the post's Markdown should be rendered: " + JSON.stringify ({em: theRiver.ctEm, strong: theRiver.ctStrong}));
			harness.assert (theRiver.ctHeadings === 0, "a heading in a post's Markdown shouldn't be one of the river's.");
			harness.assert (theRiver.hrefRelative === theServer.origin + "/2026/12/about.md", "a relative link in a post's Markdown is relative to the post: " + theRiver.hrefRelative);
			harness.assert (theRiver.scriptLink.indexOf ("script link=null") !== -1, "a javascript: link in a post's Markdown loses its address: " + JSON.stringify (theRiver.scriptLink));
			harness.assert ((theRiver.untitledHead === "9:30 AM") && (theRiver.untitledHref === theServer.origin + "/2026/11/23/feeds.md"), "an untitled post's time is its link: " + theRiver.untitledHead + " " + theRiver.untitledHref);
			await thePage.emulateMedia ({colorScheme: "dark"});
			await thePage.waitForTimeout (300);
			await harness.screenshot (theApp, pathTool.join (folderShots, "12-feeds-river-dark.png"));
			await thePage.emulateMedia ({colorScheme: "light"});

			//EDGE CASES: what isn't a feed isn't subscribed to, and the reader is told why
			await subscribeByDialog (theApp, theServer.origin + "/feeds/notafeed.xml");
			await answerAlert (theApp, "Can't subscribe to " + theServer.origin + "/feeds/notafeed.xml because");
			await subscribeByDialog (theApp, theServer.origin + "/no-such-feed.xml");
			await answerAlert (theApp, "its server answered 404");
			await subscribeByDialog (theApp, "javascript:alert(1)");
			await answerAlert (theApp, "because it isn't a web address");
			await subscribeByDialog (theApp, urlRss); //twice is once
			await harness.waitForPage (theApp, {url: urlRiver, text: "Welcome aboard"});
			harness.assert ((await getFeeds (theApp)).status.subscriptions.length === 3, "there should be three subscriptions still.");

			//the site's bonbon.json names its feed: the button on its home page, and the page's address given to Subscribe to a Feed...
			await harness.openUrl (theApp, siteServer.origin + "/", {text: "sitefeed-home-marker"});
			await waitForButton (theApp, "feed");
			harness.assert ((await getFeeds (theApp)).urlCurrent === urlSiteFeed, "bonbon.json's urlFeed, relative to the site, should be " + urlSiteFeed + ".");
			await subscribeByDialog (theApp, siteServer.origin + "/index.md");
			await harness.waitForPage (theApp, {url: urlRiver, text: "sitefeed-item-marker"});
			await waitForSubscriptions (theApp, 4);
			harness.assert (readOpml (theApp).indexOf ("xmlUrl=\"" + urlSiteFeed + "\"") !== -1, "the site's feed should be in subscriptions.opml.");

			//MARK ALL READ
			theFeeds = await getFeeds (theApp);
			harness.assert ((theFeeds.status.ctUnread === 10) && (theFeeds.ctUnreadMarks === 10) && (theFeeds.badge === "10"), "ten posts should be unread: " + JSON.stringify ({ct: theFeeds.status.ctUnread, marks: theFeeds.ctUnreadMarks, badge: theFeeds.badge}));
			await thePage.click (".divPage .feedsRiverButtonMarkRead");
			await waitForUnread (theApp, 0);
			theFeeds = await getFeeds (theApp);
			harness.assert ((theFeeds.ctUnreadMarks === 0) && !theFeeds.flBadgeShowing && (theFeeds.ctItems === 11), "after Mark all read nothing is marked and the count is gone: " + JSON.stringify ({marks: theFeeds.ctUnreadMarks, badge: theFeeds.flBadgeShowing, items: theFeeds.ctItems}));
			harness.assert (await thePage.isDisabled (".divPage .feedsRiverButtonMarkRead"), "Mark all read should be dimmed when nothing is unread.");
			harness.assert (readRiverFile (theApp).items.some (function (item) {
				return (item.flRead !== true);
				}), "river.json shouldn't be written the moment a post is read, a run of clicks is one write.");
			await waitForRiverFile (theApp, function (theItems) {
				return (theItems.every (function (item) {
					return (item.flRead === true);
					}));
				}, "every post read");

			//CONDITIONAL GET: a feed that hasn't changed answers 304, one that has brings its new post
			await subscribeByDialog (theApp, urlEtagFeed);
			await harness.waitForPage (theApp, {url: urlRiver, text: "etag-item-1-marker"});
			await waitForUnread (theApp, 1);
			var ctNew = await harness.evaluate (theApp, function () {
				return (bonbon.invoke ("feeds.check").then (function (theAnswer) {
					return (theAnswer.ctNew);
					}));
				});
			var theRequests = etagServer.state.requests;
			harness.assert ((ctNew === 0) && (theRequests.length === 2) && (theRequests [1].status === 304) && (theRequests [1].etagSent === "\"items-1\""), "a second reading should send If-None-Match and get 304: " + JSON.stringify (theRequests));
			harness.assert ((await getFeeds (theApp)).status.ctUnread === 1, "a 304 changes nothing.");
			etagServer.state.ctItems = 2;
			ctNew = await harness.evaluate (theApp, function () {
				return (bonbon.invoke ("feeds.check").then (function (theAnswer) {
					return (theAnswer.ctNew);
					}));
				});
			harness.assert ((ctNew === 1) && (theRequests [2].status === 200), "a changed feed should bring one new post: " + ctNew + " " + JSON.stringify (theRequests));
			await waitForUnread (theApp, 2);
			await thePage.waitForSelector (".divPage .feedsRiverButtonNew"); //the page isn't changed under the reader; a button offers what's new
			harness.assert ((await harness.getPageText (theApp)).indexOf ("etag-item-2-marker") === -1, "the new post shouldn't be in the page until it's asked for.");
			await thePage.click (".divPage .feedsRiverButtonNew");
			await harness.waitForPage (theApp, {url: urlRiver, text: "etag-item-2-marker"});
			await thePage.waitForFunction (function () {
				return ((document.querySelectorAll (".divPage .feedsItem.feedsUnread").length === 2) && (document.querySelector (".divPage .feedsRiverButtonNew") === null));
				});

			//12/5/26 -- A FEED WITH A PAST: subscribing to one with 25 posts leaves the newest 10 unread, and all 25 in the river
			const urlMany = etagServer.origin + "/many.xml", urlMoving = etagServer.origin + "/moving.xml";
			await subscribeByDialog (theApp, urlMany);
			await harness.waitForPage (theApp, {url: urlRiver, text: "many-25-marker"});
			await waitForUnread (theApp, 12);
			var manyItems = readRiverFile (theApp).items.filter (function (item) {
				return (item.urlFeed === urlMany);
				});
			const manyUnread = manyItems.filter (function (item) {
				return (item.flRead !== true);
				}).map (function (item) {
					return (Number (item.title.substr ("many-".length)));
					}).sort (function (a, b) {
						return (a - b);
						});
			harness.assert ((manyItems.length === 25) && (JSON.stringify (manyUnread) === JSON.stringify ([16, 17, 18, 19, 20, 21, 22, 23, 24, 25])), "all 25 posts should be kept, and the newest 10 unread: " + manyItems.length + " " + JSON.stringify (manyUnread));
			theFeeds = await getFeeds (theApp);
			harness.assert ((theFeeds.badge === "12") && (theFeeds.ctUnreadMarks === 12), "the count should be 12, not 27: " + JSON.stringify ({badge: theFeeds.badge, marks: theFeeds.ctUnreadMarks}));
			harness.assert ((await harness.getPageText (theApp)).indexOf ("many-1-marker") !== -1, "the older posts are in the river, read.");
			await invokeFeeds (theApp, "unsubscribe", urlMany);
			await waitForSubscriptions (theApp, 5);
			await waitForUnread (theApp, 2);

			//12/5/26 -- river.json HAS A LIMIT: a read post its feed no longer lists goes when it's more than 30 days old; a recent one stays
			await subscribeByDialog (theApp, urlMoving);
			await harness.waitForPage (theApp, {url: urlRiver, text: "moving-old-marker"});
			await waitForUnread (theApp, 4);
			function getMovingTitles (theItems) {
				return (theItems.filter (function (item) {
					return (item.urlFeed === urlMoving);
					}).map (function (item) {
						return (item.title);
						}).sort ());
				}
			await invokeFeeds (theApp, "markRead", readRiverFile (theApp).items.filter (function (item) {
				return (item.urlFeed === urlMoving);
				}).map (function (item) {
					return (item.id);
					}));
			await waitForUnread (theApp, 2);
			etagServer.state.flMoved = true;
			harness.assert ((await invokeFeeds (theApp, "check")).ctNew === 1, "the feed that moved on should bring one new post.");
			const movingTitles = getMovingTitles (await waitForRiverFile (theApp, function (theItems) {
				return (getMovingTitles (theItems).indexOf ("moving-new") !== -1);
				}, "the new post"));
			harness.assert (JSON.stringify (movingTitles) === JSON.stringify (["moving-new", "moving-recent"]), "the old post, read and no longer in its feed, should be gone from river.json, and the recent one kept: " + JSON.stringify (movingTitles));
			await invokeFeeds (theApp, "unsubscribe", urlMoving);
			await waitForSubscriptions (theApp, 5);
			await waitForUnread (theApp, 2);
			await showRiver (theApp, "etag-item-2-marker");

			//a feed that stops answering: the river says so beside it, and the others are still read
			const urlGone = etagServer.origin + "/sometimes.xml";
			await subscribeByDialog (theApp, urlGone);
			await harness.waitForPage (theApp, {url: urlRiver, text: "sometimes-item-marker"});
			await waitForSubscriptions (theApp, 6);
			etagServer.state.flGone = true;
			await harness.clickMenuItem (theApp, "Feeds", "Check for New Posts");
			await waitForFeeds (theApp, function (theUrl) {
				const theSub = feedsStatus.subscriptions.find (function (item) {
					return (item.xmlUrl === theUrl);
					});
				return ((theSub !== undefined) && (typeof theSub.error === "string"));
				}, urlGone, "the feed that's gone to have an error");
			await showRiver (theApp, "Can't read the feed because its server answered 404");

			//UNSUBSCRIBE, from the river's list
			await thePage.click (".divPage li.feedsSub[data-feeds-url='" + urlGone + "'] .feedsRiverButtonUnsubscribe");
			await waitForSubscriptions (theApp, 5);
			harness.assert (readOpml (theApp).indexOf (urlGone) === -1, "an unsubscribed feed should be gone from subscriptions.opml.");
			await thePage.click (".divPage li.feedsSub[data-feeds-url='" + urlMarkdownFeed + "'] .feedsRiverButtonUnsubscribe");
			await waitForSubscriptions (theApp, 4);
			await showRiver (theApp, "etag-item-2-marker");
			harness.assert ((await harness.getPageText (theApp)).indexOf ("untitled-markdown-marker") === -1, "an unsubscribed feed's posts leave the river.");

			//EXPORT and IMPORT, with the system's dialogs answered for them
			const pathExport = pathTool.join (dataFolder, "exported.opml"), pathImport = pathTool.join (dataFolder, "another reader.opml");
			await theApp.electronApp.evaluate (function (electron, thePaths) {
				electron.dialog.showSaveDialog = function () {
					return (Promise.resolve ({canceled: false, filePath: thePaths.pathExport}));
					};
				electron.dialog.showOpenDialog = function () {
					return (Promise.resolve ({canceled: false, filePaths: [thePaths.pathImport]}));
					};
				}, {pathExport, pathImport});
			await harness.clickMenuItem (theApp, "Feeds", "Export Subscriptions...");
			for (var ctTries = 0; (ctTries < 40) && !fs.existsSync (pathExport); ctTries++) {
				await thePage.waitForTimeout (100);
				}
			harness.assert (fs.existsSync (pathExport), "Export Subscriptions... should write the file.");
			const exportedText = fs.readFileSync (pathExport).toString ();
			[urlRss, urlAtom, urlSiteFeed, urlEtagFeed].forEach (function (theUrl) {
				harness.assert (exportedText.indexOf ("xmlUrl=\"" + theUrl + "\"") !== -1, "the exported list should have " + theUrl + ".");
				});
			harness.assert (exportedText.indexOf ("Atom Fixture &amp; Sons") !== -1, "a title's ampersand should be escaped in the OPML.");
			fs.writeFileSync (pathImport, "<?xml version=\"1.0\"?>\n<opml version=\"2.0\"><head><title>From another reader</title></head><body>\n<outline text=\"A folder\">\n<outline text=\"Markdown again\" type=\"rss\" xmlUrl=\"" + urlMarkdownFeed + "\"/>\n<outline text=\"Already here\" type=\"rss\" xmlUrl=\"" + urlRss + "\"/>\n<outline text=\"Not a web address\" type=\"rss\" xmlUrl=\"file:///etc/passwd\"/>\n</outline>\n</body></opml>\n");
			await harness.clickMenuItem (theApp, "Feeds", "Import Subscriptions...");
			await answerAlert (theApp, "Subscribed to 1 feed.");
			await waitForSubscriptions (theApp, 5);
			await waitForUnread (theApp, 4); //the imported feed is read right away: its two posts, and the two from the ETag feed
			opmltext = readOpml (theApp);
			harness.assert ((opmltext.indexOf ("title=\"Markdown again\"") !== -1) && (opmltext.indexOf ("/etc/passwd") === -1), "the imported feed keeps the name the file gave it, and what isn't a web address isn't imported: " + opmltext);
			fs.writeFileSync (pathImport, "This isn't OPML.");
			await harness.clickMenuItem (theApp, "Feeds", "Import Subscriptions...");
			await answerAlert (theApp, "because it isn't an OPML file");

			//the prefs: four of them in the panel, and the count can be turned off
			await harness.evaluate (theApp, function () {
				bonbon.showPreferences ();
				});
			await thePage.waitForSelector (".divPref[data-key='feeds.minutesBetweenChecks']");
			harness.assert (((await thePage.locator (".divPref[data-key='feeds.flCheck']").count ()) === 1) && ((await thePage.locator (".divPref[data-key='feeds.flBadge']").count ()) === 1) && ((await thePage.locator (".divPref[data-key='feeds.flDiscover']").count ()) === 1), "the Preferences panel should have the feeds' prefs.");
			await harness.screenshot (theApp, pathTool.join (folderShots, "12-feeds-preferences.png"));
			await thePage.click (".inputPref[data-key='feeds.flBadge']");
			harness.assert (!(await getFeeds (theApp)).flBadgeShowing, "with the pref off there's no count on the button.");
			await thePage.click (".inputPref[data-key='feeds.flBadge']");
			harness.assert ((await getFeeds (theApp)).flBadgeShowing, "with the pref on again the count is back.");
			await harness.evaluate (theApp, function () {
				bonbon.hidePreferences ();
				});
			checkNoErrors (theApp, "in the first run");
			await thePage.waitForTimeout (1200); //the tabs are saved a second after the last change
			}
		finally {
			await harness.close (theApp);
			}

		//THE NEXT RUN, on the same data folder: the subscriptions and what's read are remembered, the river's tab comes back, and the feeds are read at startup, with their ETags
		etagServer.state.ctItems = 3;
		const ctRequestsBefore = etagServer.state.requests.length;
		theApp = await harness.launchApp ({server: theServer, dataFolder, env: {TZ: "UTC"}});
		try {
			await harness.waitForPage (theApp, {url: urlRiver, text: "River of News"});
			await waitForSubscriptions (theApp, 5);
			await waitForUnread (theApp, 5); //four from before, and the one that came while the app was closed
			var theRequests = etagServer.state.requests;
			harness.assert ((theRequests.length === ctRequestsBefore + 1) && (theRequests [ctRequestsBefore].etagSent === "\"items-2\"") && (theRequests [ctRequestsBefore].status === 200), "at startup the feed should be asked for once, with the ETag kept from the last run: " + JSON.stringify (theRequests.slice (ctRequestsBefore)));
			await showRiver (theApp, "etag-item-3-marker");
			const theFeeds = await getFeeds (theApp);
			harness.assert ((theFeeds.ctUnreadMarks === 5) && (theFeeds.badge === "5"), "five posts should be marked unread in the new run: " + JSON.stringify ({marks: theFeeds.ctUnreadMarks, badge: theFeeds.badge}));

			//THE TIMER: with a very short wait between checks the feed is asked for again without being told to
			const ctBefore = theRequests.length;
			await harness.setPref (theApp, "feeds.minutesBetweenChecks", 0.05);
			for (var ctWaits = 0; (theRequests.length < ctBefore + 2) && (ctWaits < 80); ctWaits++) {
				await theApp.page.waitForTimeout (250);
				}
			harness.assert (theRequests.length >= ctBefore + 2, "with three seconds between checks the feed should have been asked for twice more in twenty: " + (theRequests.length - ctBefore));
			harness.assert (theRequests [ctBefore].status === 304, "and answered 304, since it hadn't changed: " + JSON.stringify (theRequests [ctBefore]));
			await harness.setPref (theApp, "feeds.flCheck", false);
			await theApp.page.waitForTimeout (500);
			const ctWhenOff = theRequests.length;
			await theApp.page.waitForTimeout (4500);
			harness.assert (theRequests.length === ctWhenOff, "with checking off the feeds shouldn't be read: " + (theRequests.length - ctWhenOff) + " more requests.");

			//12/5/26 -- LOOKING FOR A SITE'S FEED has a switch: off, the site isn't asked for its bonbon.json; on, it is, once
			function getCtSiteAsked () {
				return (siteServer.requests.filter (function (theRequest) {
					return (theRequest.path === "/.well-known/bonbon.json");
					}).length);
				}
			const ctAskedBefore = getCtSiteAsked ();
			await harness.setPref (theApp, "feeds.flDiscover", false);
			await harness.openUrl (theApp, siteServer.origin + "/", {text: "sitefeed-home-marker"});
			await theApp.page.waitForTimeout (500);
			await waitForButton (theApp, "none");
			harness.assert (getCtSiteAsked () === ctAskedBefore, "with the pref off the site shouldn't be asked for its bonbon.json: " + (getCtSiteAsked () - ctAskedBefore) + " requests.");
			await harness.setPref (theApp, "feeds.flDiscover", true);
			await waitForButton (theApp, "subscribed"); //the site's feed was subscribed to in the first run
			harness.assert (getCtSiteAsked () === ctAskedBefore + 1, "with the pref on again the site should be asked, once: " + (getCtSiteAsked () - ctAskedBefore) + " requests.");

			//12/5/26 -- A MIDDLE CLICK on a post opens it in a new tab, and reads it; and what's read is on disk when the app has quit, though it quit before the write was due
			await showRiver (theApp, "etag-item-3-marker");
			await waitForUnread (theApp, 5);
			const ctTabsBefore = (await harness.getState (theApp)).ctTabs;
			await theApp.page.click (".divPage .feedsItem.feedsUnread a.feedsItemTitle:has-text('A titled post')", {button: "middle"});
			await waitForUnread (theApp, 4);
			await waitForFeeds (theApp, function (ct) {
				return (bonbon.getTabs ().length === ct);
				}, ctTabsBefore + 1, "the post's own tab");
			checkNoErrors (theApp, "in the second run");
			}
		finally {
			await harness.close (theApp);
			}
		const itemsAtQuit = JSON.parse (fs.readFileSync (pathTool.join (dataFolder, "features", "feeds", "river.json")).toString ()).items;
		const titledAtQuit = itemsAtQuit.find (function (item) {
			return (item.title === "A titled post");
			});
		harness.assert ((titledAtQuit !== undefined) && (titledAtQuit.flRead === true), "the post read just before the app quit should be read in river.json: " + JSON.stringify (titledAtQuit));
		harness.assert (itemsAtQuit.filter (function (item) {
			return (item.flRead !== true);
			}).length === 4, "and four posts unread.");
		}
	finally { //whatever happened, the servers close, or the test would never end
		await theServer.close ();
		await siteServer.close ();
		await etagServer.close ();
		fs.rmSync (dataFolder, {recursive: true, force: true});
		}
	});
