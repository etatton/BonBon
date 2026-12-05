/*  link-preview.js -- 12/5/26 by CC

	The card that comes up when the mouse rests on a link in the page,
	code/features/link-preview. The mouse here is Playwright's, moved in
	the real window; the page is test/fixtures/link-preview/index.md,
	which has one of each kind of link. What the app asked the fixture
	server for is how we know when a request was made and when it
	wasn't.

		xvfb-run -a node test/link-preview.js  */

const pathTool = require ("path");
const fs = require ("fs");
const os = require ("os");
const urlTool = require ("url");
const http = require ("http");
const harness = require ("./harness.js");

const folderShots = (process.env.BONBON_TEST_SHOTS === undefined) ? pathTool.join (__dirname, "output") : process.env.BONBON_TEST_SHOTS;

function sleep (ctMilliseconds) {
	return (new Promise (function (resolve) {
		setTimeout (resolve, ctMilliseconds);
		}));
	}

function startOtherServer (urlMarkdownCopy, urlFileCopy) { //12/5/26 by CC -- a promise for {origin, requests, close}: a second server, for the answers the fixtures' server can't give: HTML at an address with no extension, a page that's slow to come, and a very long one
	const theRequests = [];
	const theServer = http.createServer (function (req, res) {
		const theUrl = new URL (req.url, "http://localhost");
		theRequests.push ({path: theUrl.pathname + theUrl.search, accept: req.headers.accept});
		function respond (theStatus, theType, theBody) {
			res.writeHead (theStatus, {"Content-Type": theType, "Content-Length": Buffer.byteLength (theBody), "Cache-Control": "no-store"});
			res.end (theBody);
			}
		if (theUrl.pathname === "/webpage") { //an ordinary web page, a long one
			respond (200, "text/html; charset=utf-8", "<html><head><title>An ordinary web page</title></head><body>" + "<p>html-body-marker and more words.</p>".repeat (20000) + "</body></html>");
			}
		else if (theUrl.pathname === "/twinned") { //a web page that names its Markdown copy
			respond (200, "text/html; charset=utf-8", "<html><head><title>Twinned</title><link rel=\"alternate\" type=\"text/markdown\" href=\"" + urlMarkdownCopy + "\"></head><body><p>The HTML of it.</p></body></html>");
			}
		else if (theUrl.pathname === "/twinfile") { //12/5/26 by CC -- a web page that names a file on the reader's disk as its Markdown copy
			respond (200, "text/html; charset=utf-8", "<html><head><title>After a file</title><link rel=\"alternate\" type=\"text/markdown\" href=\"" + urlFileCopy + "\"></head><body><p>The HTML of it.</p></body></html>");
			}
		else if (theUrl.pathname === "/folder/") { //Markdown at an address that doesn't say so
			respond (200, "text/markdown; charset=utf-8", "# A folder's page\n\nThe words of the page a folder's address is answered with.\n");
			}
		else if (theUrl.pathname === "/picky") { //a server that won't be asked for Markdown, as GitHub's
			if ((req.headers.accept !== undefined) && (req.headers.accept.indexOf ("text/markdown") !== -1)) {
				respond (406, "text/plain; charset=utf-8", "Not Acceptable");
				}
			else {
				respond (200, "text/html; charset=utf-8", "<html><head><title>Picky</title></head><body><p>Only HTML here.</p></body></html>");
				}
			}
		else if (theUrl.pathname === "/slow.md") {
			setTimeout (function () {
				respond (200, "text/markdown; charset=utf-8", "# A slow page\n\nIt came in the end.\n");
				}, 2500);
			}
		else if (theUrl.pathname === "/big.md") { //three megabytes, a heading every few lines
			var theText = "# The big page\n\nIts first words.\n\n";
			for (var i = 1; theText.length < 3 * 1024 * 1024; i++) {
				theText += "## Part " + i + "\n\n" + ("The words of part " + i + " go on for a good while, as words do. ").repeat (10) + "\n\n";
				}
			respond (200, "text/markdown; charset=utf-8", theText);
			}
		else {
			respond (404, "text/plain; charset=utf-8", "Nothing here.");
			}
		});
	return (new Promise (function (resolve, reject) {
		theServer.on ("error", reject);
		theServer.listen (0, "127.0.0.1", function () {
			resolve ({
				origin: "http://localhost:" + theServer.address ().port, //localhost, as the fixtures' server, so it's the same site
				requests: theRequests,
				close: function () {
					return (new Promise (function (resolveClose) {
						theServer.closeAllConnections ();
						theServer.close (resolveClose);
						}));
					}
				});
			});
		}));
	}

harness.runTest ("link-preview", async function () {
	const theApp = await harness.launchApp ({env: {TZ: "America/Los_Angeles"}}); //12/5/26 by CC -- west of Greenwich, where a day with no time was shown as the day before
	const thePage = theApp.page;
	const folderSecret = fs.mkdtempSync (pathTool.join (os.tmpdir (), "bonbon-link-preview-secret-")); //12/5/26 by CC -- a file of the reader's own, which no page on the web may get a card to read
	const pathSecret = pathTool.join (folderSecret, "secret.md");
	fs.writeFileSync (pathSecret, "---\ntitle: SECRET-LOCAL-TITLE\n---\n\nsecret-local-words in a private note.\n");
	const urlSecret = urlTool.pathToFileURL (pathSecret).href;
	const otherServer = await startOtherServer (theApp.server.origin + "/link-preview/plain.md", urlSecret);
	function countOtherRequests (thePath) {
		return (otherServer.requests.filter (function (theRequest) {
			return (theRequest.path === thePath);
			}).length);
		}
	function addLinks (theAddresses) { //links at the top of the page that's showing, as its writer might have put there; {name: address}, each found as .aLinkPreviewTest[data-name=...]
		return (thePage.evaluate (function (theAddresses) {
			const theParagraph = document.createElement ("p");
			for (var x in theAddresses) {
				const theLink = document.createElement ("a");
				theLink.className = "aLinkPreviewTest";
				theLink.setAttribute ("data-name", x);
				theLink.href = theAddresses [x];
				theLink.textContent = "the " + x + " link";
				theParagraph.appendChild (theLink);
				theParagraph.appendChild (document.createTextNode (" and then "));
				}
			const divPage = document.querySelector (".divPage");
			divPage.insertBefore (theParagraph, divPage.firstChild);
			}, theAddresses));
		}
	function getCacheSizes () { //what the window is keeping: for each address, how many characters, and whether the page's HTML is among them
		return (thePage.evaluate (function () {
			const theSizes = {};
			linkPreviewCache.forEach (function (theEntry, theUrl) {
				theSizes [theUrl] = {ctChars: JSON.stringify (theEntry).length, flHtml: theEntry.preview.html !== undefined, ctSections: (theEntry.preview.sections === undefined) ? 0 : Object.keys (theEntry.preview.sections).length};
				});
			return (theSizes);
			}));
		}
	function countRequests (thePath) { //how many times the app asked the server for this path
		return (theApp.server.requests.filter (function (theRequest) {
			return (theRequest.path === thePath);
			}).length);
		}
	function getCard () { //what the card says and where it is, or null when there's none
		return (thePage.evaluate (function () {
			const theCard = document.querySelector (".divLinkPreview");
			if (theCard === null) {
				return (null);
				}
			function getLine (theClass) {
				const theLine = theCard.querySelector ("." + theClass);
				return ((theLine === null) ? undefined : theLine.textContent);
				}
			const theImage = theCard.querySelector ("img");
			const theRect = theCard.getBoundingClientRect ();
			return ({
				title: getLine ("divLinkPreviewTitle"),
				meta: getLine ("divLinkPreviewMeta"),
				heading: getLine ("divLinkPreviewHeading"),
				text: getLine ("divLinkPreviewText"),
				note: getLine ("divLinkPreviewNote"),
				urlImage: (theImage === null) ? undefined : theImage.src,
				flImageLoaded: (theImage !== null) && theImage.complete && (theImage.naturalWidth > 0),
				tags: Array.from (theCard.querySelectorAll ("*")).map (function (theElement) {
					return (theElement.tagName);
					}).filter (function (theTag, ix, theTags) {
					return (theTags.indexOf (theTag) === ix);
					}).sort ().join (","),
				ctCards: document.querySelectorAll (".divLinkPreview").length,
				left: theRect.left, top: theRect.top, right: theRect.right, bottom: theRect.bottom,
				windowWidth: window.innerWidth, windowHeight: window.innerHeight,
				chromeHeight: parseFloat (window.getComputedStyle (document.documentElement).getPropertyValue ("--chromeHeight"))
				});
			}));
		}
	function getLinkRect (theSelector) {
		return (thePage.evaluate (function (theSelector) {
			const theRect = document.querySelector (theSelector).getBoundingClientRect ();
			return ({left: theRect.left, top: theRect.top, right: theRect.right, bottom: theRect.bottom});
			}, theSelector));
		}
	async function mouseAway () { //off every link and the card, in the page's left margin
		await thePage.mouse.move (4, 400);
		await thePage.mouse.move (6, 402);
		}
	async function restOn (theSelector) { //put the mouse on the link and wait for its card
		await mouseAway ();
		await thePage.waitForSelector (".divLinkPreview", {state: "detached", timeout: 5000});
		await thePage.hover (theSelector);
		await thePage.waitForSelector (".divLinkPreview", {timeout: 5000});
		return (await getCard ());
		}
	async function restOnForNothing (theSelector, theWhy) { //put the mouse on the link, wait well past the delay, and see that no card came
		await mouseAway ();
		await thePage.waitForSelector (".divLinkPreview", {state: "detached", timeout: 5000});
		await thePage.hover (theSelector);
		await sleep (1200);
		harness.assert ((await getCard ()) === null, theWhy);
		}
	function assertBesideLink (theCard, theLinkRect, theWhat) { //the card is inside the window, under the chrome, and doesn't cover the link
		harness.assert ((theCard.left >= 0) && (theCard.right <= theCard.windowWidth) && (theCard.bottom <= theCard.windowHeight), theWhat + ": the card should be inside the window, it's at " + JSON.stringify (theCard) + ".");
		harness.assert (theCard.top >= theCard.chromeHeight, theWhat + ": the card shouldn't be under the chrome.");
		harness.assert ((theCard.top >= theLinkRect.bottom) || (theCard.bottom <= theLinkRect.top), theWhat + ": the card shouldn't cover the link.");
		}
	try {
		await harness.waitForPage (theApp, {text: "Welcome to the BonBon test site"});
		harness.assert ((await harness.evaluate (theApp, function () {
			return (bonbon.prefs.get ("link-preview.flSameSiteOnly"));
			})) === true, "12/5/26: Only for links on the same site should be on until the reader turns it off.");
		await harness.setPref (theApp, "link-preview.flSameSiteOnly", false); //most of what follows is about links to anywhere; the pref has its own part below, from its default

		//the home page: an ordinary link, before anything else, for the first picture
		const linkWelcomeHome = ".divPage a[href$='2026/11/02/welcome.md']";
		var theCard = await restOn (linkWelcomeHome);
		harness.assert (theCard.title === "Welcome aboard", "the card's title should be the linked page's, not " + theCard.title + ".");
		await thePage.waitForFunction (function () {
			const theImage = document.querySelector (".divLinkPreview img");
			return ((theImage === null) || theImage.complete);
			});
		await harness.screenshot (theApp, pathTool.join (folderShots, "09-link-preview-card.png"));

		await harness.openUrl (theApp, "/link-preview/index.md", {text: "link-preview-marker"});
		const ctPageHeightIdle = await thePage.evaluate (function () {
			return (document.documentElement.scrollHeight);
			});

		//the delay: nothing is asked for, and nothing shows, until the mouse has rested
		const linkPlain = ".divPage a[href$='link-preview/plain.md']";
		await mouseAway ();
		await thePage.hover (linkPlain);
		await sleep (150);
		harness.assert (countRequests ("/link-preview/plain.md") === 0, "nothing should be asked for before the mouse has rested on the link.");
		harness.assert ((await getCard ()) === null, "there should be no card before the mouse has rested on the link.");
		await thePage.waitForSelector (".divLinkPreview", {timeout: 5000});
		theCard = await getCard ();
		harness.assert (countRequests ("/link-preview/plain.md") === 1, "the linked page should have been asked for once, not " + countRequests ("/link-preview/plain.md") + " times.");
		harness.assert (theCard.title === "A plain page", "with no front matter the title is the page's heading, not " + theCard.title + ".");
		harness.assert (theCard.meta === undefined, "with no front matter there's no author or date line.");
		harness.assert (theCard.text.indexOf ("This page has no front matter at all") === 0, "the text should be the page's first words, not " + theCard.text + ".");
		harness.assert (theCard.text.endsWith ("…") && (theCard.text.split (" ").length === 40), "the text should stop after forty words, it has " + theCard.text.split (" ").length + ".");
		harness.assert ((theCard.text.indexOf ("unreachable") === -1) && (theCard.text.indexOf ("code-is-not-quoted") === -1), "the words past the fortieth, and code, shouldn't be in the card.");
		harness.assert (theCard.urlImage === theApp.server.origin + "/images/chart.png", "the card's picture should be the page's first, not " + theCard.urlImage + ".");
		await thePage.waitForFunction (function () {
			const theImage = document.querySelector (".divLinkPreview img");
			return ((theImage !== null) && theImage.complete && (theImage.naturalWidth > 0));
			});
		harness.assert (theCard.ctCards === 1, "there should be one card.");
		assertBesideLink (theCard, await getLinkRect (linkPlain), "the plain page");
		harness.assert ((await thePage.evaluate (function () {
			return (document.documentElement.scrollHeight);
			})) === ctPageHeightIdle, "the card shouldn't change the page's layout.");

		//the mouse may move into the card; it goes when the mouse leaves both
		await thePage.mouse.move (theCard.left + 30, theCard.top + 20, {steps: 4});
		await sleep (600);
		harness.assert ((await getCard ()) !== null, "the card should stay while the mouse is in it.");
		await mouseAway ();
		await thePage.waitForSelector (".divLinkPreview", {state: "detached", timeout: 5000});

		//the cache: a second rest asks for nothing
		theCard = await restOn (linkPlain);
		harness.assert (theCard.title === "A plain page", "the card should come back from the cache.");
		harness.assert (countRequests ("/link-preview/plain.md") === 1, "a page that's been asked for shouldn't be asked for again.");

		//a mouse that only passes over a link asks for nothing
		const linkAbout = ".divPage a[href$='/about.md?passing=1']";
		await mouseAway ();
		await thePage.hover (linkAbout);
		await sleep (120);
		await mouseAway ();
		await sleep (900);
		harness.assert (countRequests ("/about.md?passing=1") === 0, "a link the mouse only passed over shouldn't be asked for.");
		harness.assert ((await getCard ()) === null, "and it shouldn't get a card.");

		//front matter: author, date, description
		theCard = await restOn (".divPage a[href$='2026/11/02/welcome.md']");
		harness.assert (theCard.title === "Welcome aboard", "the title should come from the front matter.");
		harness.assert ((theCard.meta.indexOf ("Test Author") === 0) && (theCard.meta.indexOf ("2026") !== -1), "the author and the date should be under the title, not " + theCard.meta + ".");
		harness.assert (theCard.text === "The first post on the fixture site.", "the description should be the text, not " + theCard.text + ".");
		harness.assert (theCard.urlImage === theApp.server.origin + "/images/harbor.png", "the picture's address should be made whole against the linked page's, not " + theCard.urlImage + ".");

		//12/5/26 by CC -- a date with no time is that day, here in California too; one with a time is the reader's clock's
		const theDates = await thePage.evaluate (function () {
			const theOptions = {year: "numeric", month: "long", day: "numeric"};
			const theMidnight = new Date ("2026-11-02");
			return ({
				right: theMidnight.toLocaleDateString (undefined, Object.assign ({timeZone: "UTC"}, theOptions)),
				dayBefore: theMidnight.toLocaleDateString (undefined, theOptions),
				withTime: new Date ("2026-11-02T10:30:00.000Z").toLocaleDateString (undefined, theOptions),
				offset: new Date ("2026-11-02").getTimezoneOffset ()
				});
			});
		harness.assert ((theDates.offset > 0) && (theDates.right !== theDates.dayBefore), "the app should be running west of Greenwich for this test, its offset is " + theDates.offset + ".");
		harness.assert (theCard.meta === "Test Author · " + theDates.withTime, "a date with a time is shown as the reader's clock has it, " + theDates.withTime + ", not " + theCard.meta + ".");
		theCard = await restOn (".divPage a[href$='link-preview/dateonly.md']");
		harness.assert (theCard.title === "A day with no time", "the card should be the dated page's, not " + theCard.title + ".");
		harness.assert (theCard.meta === "Test Author · " + theDates.right, "a date with no time should be shown as that day, " + theDates.right + ", not " + theCard.meta + ".");
		harness.assert (theCard.meta.indexOf (theDates.dayBefore) === -1, "and not as the day before.");
		await harness.screenshot (theApp, pathTool.join (folderShots, "09-link-preview-date-only.png"));

		//a place in this page: the heading and the words under it, and no request
		const ctRequestsBefore = theApp.server.requests.length;
		theCard = await restOn (".divPage a[href$='#the-second-part']:not(.aHeadingLink)");
		harness.assert (theCard.title === "The second part", "a link into this page shows the heading it goes to, not " + theCard.title + ".");
		harness.assert (theCard.text.indexOf ("The words under the second heading") === 0, "and the words under it, not " + theCard.text + ".");
		harness.assert (theCard.text.indexOf ("Here the page gets long") === -1, "but not the next section's.");
		harness.assert (theApp.server.requests.length === ctRequestsBefore, "a link into this page shouldn't ask the server for anything.");
		await mouseAway ();
		await thePage.hover (".divPage h2"); //the chain-link icon beside a heading only shows when the mouse is on the heading
		await thePage.hover (".divPage h2 a.aHeadingLink", {force: true});
		await sleep (1000);
		harness.assert ((await getCard ()) === null, "the chain-link icon beside a heading shouldn't get a card.");

		//a place in another page: the words there
		theCard = await restOn (".divPage a[href$='longread.md#a-level-four-heading']");
		harness.assert (theCard.title === "The long read", "a link into another page has the page's title, not " + theCard.title + ".");
		harness.assert (theCard.heading === "A level four heading", "and the heading it goes to, not " + theCard.heading + ".");
		harness.assert (theCard.text.indexOf ("This section is the target of a link from the home page.") === 0, "and the words under it, not " + theCard.text + ".");

		//Escape, a scroll, a click
		await harness.pressKey (theApp, "Escape");
		harness.assert ((await getCard ()) === null, "Escape should close the card.");
		await sleep (700);
		harness.assert ((await getCard ()) === null, "and it shouldn't come back while the mouse stays where it is.");
		await restOn (linkPlain);
		await harness.scrollPage (theApp, 40);
		harness.assert ((await getCard ()) === null, "scrolling should close the card.");
		await harness.scrollPage (theApp, 0);
		await restOn (linkPlain);
		await thePage.mouse.down ();
		harness.assert ((await getCard ()) === null, "a click should close the card.");
		await mouseAway (); //let go off the link, so the click isn't one on it
		await thePage.mouse.up ();

		//links that are never asked for
		await restOnForNothing (".divPage a[href^='mailto:']", "a mailto: link shouldn't get a card.");
		const ctHarborBefore = countRequests ("/images/harbor.png"); //the welcome page's card asked for it, as its picture
		await restOnForNothing (".divPage a[href$='images/harbor.png']", "a link to a picture shouldn't get a card.");
		harness.assert (countRequests ("/images/harbor.png") === ctHarborBefore, "and the picture shouldn't be asked for.");
		theCard = await restOn (".divPage a[href$='old/page.html']");
		harness.assert (theCard.note === "Opens in your other browser", "a link to an HTML page should say where it opens, not " + theCard.note + ".");
		harness.assert (theCard.title === "localhost/link-preview/old/page.html", "and show its address, not " + theCard.title + ".");
		harness.assert (countRequests ("/link-preview/old/page.html") === 0, "an HTML page shouldn't be asked for.");
		await harness.screenshot (theApp, pathTool.join (folderShots, "09-link-preview-html-note.png"));
		await restOnForNothing (".divPage a[href$='nothere.md']", "a page that isn't there shouldn't get a card.");
		harness.assert (countRequests ("/link-preview/nothere.md") === 1, "the missing page should have been asked for once.");
		await restOnForNothing (".divPage a[href$='nothere.md']", "nor the second time.");
		harness.assert (countRequests ("/link-preview/nothere.md") === 1, "and not asked for again so soon.");

		//what comes from the network is text
		theCard = await restOn (".divPage a[href$='tricky.md']");
		harness.assert (theCard.title === "<b>Bold</b> & <img src=x onerror=alert(1)> title", "markup in a title should show as it was typed, not " + theCard.title + ".");
		harness.assert (theCard.meta === "<i>Someone</i>", "and in an author's name, not " + theCard.meta + ".");
		harness.assert (theCard.tags === "DIV", "the card should be made of nothing but its own divs, not " + theCard.tags + ".");
		harness.assert (theCard.text.indexOf ("The first words of the tricky page have markup in them and an entity, <u>underlined</u>, which") === 0, "the text should be the words, not " + theCard.text + ".");
		harness.assert ((theCard.text.indexOf ("linkPreviewWasRun") === -1) && (theCard.text.indexOf ("display: none") === -1), "a script's or a style's text isn't the page's words.");
		harness.assert ((await thePage.evaluate (function () {
			return (window.linkPreviewWasRun);
			})) === undefined, "nothing in the linked page should have run.");

		//12/5/26 by CC -- addresses that don't say what they are: asked about, and little of them read
		await addLinks ({
			webpage: otherServer.origin + "/webpage",
			twinned: otherServer.origin + "/twinned",
			twinfile: otherServer.origin + "/twinfile",
			folder: otherServer.origin + "/folder/",
			picky: otherServer.origin + "/picky",
			big: otherServer.origin + "/big.md#part-150",
			bigfar: otherServer.origin + "/big.md#part-900",
			slow1: otherServer.origin + "/slow.md?n=1",
			slow2: otherServer.origin + "/slow.md?n=2",
			fast: theApp.server.origin + "/about.md?fast=1",
			mirrored: "http://mirrored.invalid/link-preview/plain.html#the-picture",
			unmirrored: "http://mirrored.invalid/link-preview/nothere.html"
			});
		theCard = await restOn (".aLinkPreviewTest[data-name='webpage']");
		harness.assert (theCard.note === "Opens in your other browser", "an address a server answers with HTML should say where it opens, not " + JSON.stringify (theCard) + ".");
		harness.assert ((theCard.text === undefined) && (theCard.title.indexOf ("/webpage") !== -1), "and show its address and none of its words.");
		harness.assert (otherServer.requests.length === 1, "an HTML page with no Markdown copy should cost one request, not " + otherServer.requests.length + ".");
		harness.assert (otherServer.requests [0].accept.indexOf ("text/markdown") !== -1, "and it should be asked for as Markdown, as a click would.");
		theCard = await restOn (".aLinkPreviewTest[data-name='twinned']");
		harness.assert (theCard.title === "A plain page", "an HTML page that names its Markdown copy should show the copy, not " + JSON.stringify (theCard) + ".");
		harness.assert (countOtherRequests ("/twinned") === 1, "and be asked for once.");
		//12/5/26 by CC -- a page that names a file on the reader's disk as its copy: the file isn't read, and the card is a web page's
		const theTwinFileAnswer = await harness.evaluate (theApp, function (theUrl) {
			return (bonbon.invoke ("link-preview.getPreview", theUrl));
			}, otherServer.origin + "/twinfile?asked=1");
		harness.assert (JSON.stringify (theTwinFileAnswer).indexOf ("SECRET") === -1 && JSON.stringify (theTwinFileAnswer).indexOf ("secret-local-words") === -1, "a page that names a file: address as its Markdown copy shouldn't get the file read: " + JSON.stringify (theTwinFileAnswer));
		harness.assert ((theTwinFileAnswer.flOk === true) && (theTwinFileAnswer.kind === "html") && (theTwinFileAnswer.url.indexOf ("/twinfile") !== -1) && (theTwinFileAnswer.html === undefined), "it should be answered as the web page it is: " + JSON.stringify (theTwinFileAnswer));
		theCard = await restOn (".aLinkPreviewTest[data-name='twinfile']");
		harness.assert ((theCard.note === "Opens in your other browser") && (theCard.text === undefined) && (theCard.title.indexOf ("/twinfile") !== -1), "and its card should be a web page's, with nothing from the file: " + JSON.stringify (theCard));
		const pageRequests = require ("../pageRequests.js");
		["file:///etc/passwd", urlSecret, "ftp://example.com/a.md", "javascript:alert(1)", "data:text/markdown,hello"].forEach (function (theHref) {
			harness.assert (pageRequests.getMarkdownTwinUrl ("<html><head><link rel=\"alternate\" type=\"text/markdown\" href=\"" + theHref + "\"></head><body></body></html>", "https://example.com/page.html") === undefined, "getMarkdownTwinUrl shouldn't answer a copy at " + theHref + ".");
			});
		harness.assert (pageRequests.getMarkdownTwinUrl ("<html><head><link rel=\"alternate\" type=\"text/markdown\" href=\"page.md\"></head><body></body></html>", "https://example.com/a/page.html") === "https://example.com/a/page.md", "a copy on the web is still a copy.");
		theCard = await restOn (".aLinkPreviewTest[data-name='folder']");
		harness.assert ((theCard.title === "A folder's page") && (theCard.text.indexOf ("The words of the page a folder's address") === 0), "Markdown at an address with no extension should get its card, not " + JSON.stringify (theCard) + ".");
		harness.assert (countOtherRequests ("/folder/") === 2, "for two requests, the look and the page, not " + countOtherRequests ("/folder/") + ".");
		theCard = await restOn (".aLinkPreviewTest[data-name='picky']");
		harness.assert (theCard.note === "Opens in your other browser", "a server that refuses to be asked for Markdown and has HTML gets the note, not " + JSON.stringify (theCard) + ".");
		harness.assert (countOtherRequests ("/picky") === 2, "for two requests, not " + countOtherRequests ("/picky") + ".");

		//12/5/26 by CC -- what's kept of a page is its words, not the page
		theCard = await restOn (".aLinkPreviewTest[data-name='big']");
		harness.assert ((theCard.title === "The big page") && (theCard.heading === "Part 150") && (theCard.text.indexOf ("The words of part 150 go on") === 0), "a link into a long page shows the words there, not " + JSON.stringify (theCard) + ".");
		theCard = await restOn (".aLinkPreviewTest[data-name='bigfar']");
		harness.assert ((theCard.title === "The big page") && (theCard.heading === undefined) && (theCard.text.indexOf ("Its first words. The words of part 1 go on") === 0), "a link to a place past what's kept shows the page's first words, not " + JSON.stringify (theCard) + ".");
		harness.assert (countOtherRequests ("/big.md") === 1, "the long page should have been asked for once, not " + countOtherRequests ("/big.md") + ".");
		const theSizes = await getCacheSizes ();
		const theBigSize = theSizes [otherServer.origin + "/big.md"];
		harness.assert (theBigSize !== undefined, "the long page should be in the cache, which has " + Object.keys (theSizes).join (", ") + ".");
		harness.assert ((theBigSize.ctChars < 100 * 1024) && (theBigSize.ctSections === 200), "of a three megabyte page under 100K should be kept, in 200 places, not " + JSON.stringify (theBigSize) + ".");
		for (var x in theSizes) {
			harness.assert (!theSizes [x].flHtml, "the page's HTML shouldn't be kept, as it is for " + x + ".");
			}

		//12/5/26 by CC -- two slow requests out: a third link waits, asks for nothing meanwhile, and gets its card when one of them is answered
		await mouseAway ();
		await thePage.waitForSelector (".divLinkPreview", {state: "detached", timeout: 5000});
		for (var n = 1; n <= 2; n++) {
			await thePage.hover (".aLinkPreviewTest[data-name='slow" + n + "']");
			for (var ctTries = 0; (countOtherRequests ("/slow.md?n=" + n) === 0) && (ctTries < 50); ctTries++) {
				await sleep (50);
				}
			harness.assert (countOtherRequests ("/slow.md?n=" + n) === 1, "the slow page " + n + " should have been asked for.");
			}
		await thePage.hover (".aLinkPreviewTest[data-name='fast']");
		await sleep (900);
		harness.assert ((await getCard ()) === null, "while two requests are out a third link gets no card yet.");
		harness.assert (countRequests ("/about.md?fast=1") === 0, "and no third request is made.");
		await thePage.waitForSelector (".divLinkPreview", {timeout: 8000}); //the mouse hasn't moved
		theCard = await getCard ();
		harness.assert (theCard.title === "About this site", "when a slow answer is in, the link the mouse is resting on gets its card, not " + theCard.title + ".");
		harness.assert (countRequests ("/about.md?fast=1") === 1, "for one request.");
		theCard = await restOn (".aLinkPreviewTest[data-name='slow1']");
		harness.assert (theCard.title === "A slow page", "the slow page's answer was kept, though the mouse had left its link.");
		harness.assert (countOtherRequests ("/slow.md?n=1") === 1, "so it isn't asked for again.");

		//12/5/26 by CC -- a site that holds the Markdown copy of another: the card is the copy's, the page a click opens (bonbon.getMirrorUrl)
		harness.assert ((await harness.evaluate (theApp, function () {
			return (bonbon.getMirrorUrl (undefined, "http://mirrored.invalid/a/b.html"));
			})) === undefined, "a site that mirrors nothing has no mirror address for a link.");
		await harness.evaluate (theApp, function () { //as if this site's bonbon.json had urlMirrorOf
			const theTab = bonbon.currentTab ();
			theTab.linkPreviewTestToc = theTab.toc;
			theTab.toc = {opml: {head: {urlMirrorOf: "http://mirrored.invalid/"}, body: {subs: []}}};
			});
		harness.assert ((await harness.evaluate (theApp, function () {
			return (bonbon.getMirrorUrl (undefined, "http://mirrored.invalid/a/b.html#c"));
			})) === theApp.server.origin + "/a/b.md#c", "bonbon.getMirrorUrl should answer the copy's address.");
		theCard = await restOn (".aLinkPreviewTest[data-name='mirrored']");
		harness.assert (theCard.title === "A plain page", "a link to the mirrored site should show the copy here, not " + JSON.stringify (theCard) + ".");
		theCard = await restOn (".aLinkPreviewTest[data-name='unmirrored']");
		harness.assert ((theCard.note === "Opens in your other browser") && (theCard.title === "mirrored.invalid/link-preview/nothere.html"), "a page the mirror doesn't have goes where the link points, and the card says so, not " + JSON.stringify (theCard) + ".");
		await harness.evaluate (theApp, function () {
			const theTab = bonbon.currentTab ();
			theTab.toc = theTab.linkPreviewTestToc;
			delete theTab.linkPreviewTestToc;
			});
		await mouseAway ();

		//the bottom of the window: the card goes over the link
		const linkLast = ".divPage a[href$='2026/11/16/formatting.md']";
		await harness.scrollPage (theApp, "bottom");
		const theLastRect = await getLinkRect (linkLast);
		const theViewport = await thePage.evaluate (function () {
			return ({width: window.innerWidth, height: window.innerHeight});
			});
		await harness.scrollPage (theApp, (await harness.getState (theApp)).scrollY - (theViewport.height - theLastRect.bottom - 12)); //the link's bottom edge 12 pixels above the window's
		theCard = await restOn (linkLast);
		const theLastRectNow = await getLinkRect (linkLast);
		harness.assert (theCard.title === "Formatting tour", "the last link's card should be the Formatting tour's, not " + theCard.title + ".");
		harness.assert (theCard.bottom <= theLastRectNow.top, "with no room under the link the card should be over it.");
		assertBesideLink (theCard, theLastRectNow, "the last link");
		await harness.scrollPage (theApp, 0);

		//never more than two requests at once: main.js turns the third away
		const theAnswers = await harness.evaluate (theApp, function (theOrigin) {
			return (Promise.all ([1, 2, 3].map (function (n) {
				return (bonbon.invoke ("link-preview.getPreview", theOrigin + "/2026/12/01/macros.md?n=" + n));
				})));
			}, theApp.server.origin);
		harness.assert (theAnswers [0].flOk && theAnswers [1].flOk && (theAnswers [0].kind === "markdown"), "the first two requests should be answered with the page.");
		harness.assert ((theAnswers [2].flBusy === true) && !theAnswers [2].flOk, "the third request at once should be turned away.");
		harness.assert (countRequests ("/2026/12/01/macros.md?n=3") === 0, "and never reach the server.");
		const theFileAnswer = await harness.evaluate (theApp, function () {
			return (bonbon.invoke ("link-preview.getPreview", "file:///etc/passwd"));
			});
		harness.assert ((theFileAnswer.flOk === false) && (theFileAnswer.html === undefined), "main.js should refuse an address that isn't http or https.");

		//the preferences
		await harness.evaluate (theApp, function () {
			bonbon.showPreferences ();
			});
		harness.assert ((await thePage.locator (".inputPref[data-key='link-preview.flOn']").isChecked ()) === true, "the previews' checkbox should be in Preferences, and on.");
		harness.assert ((await thePage.locator (".inputPref[data-key='link-preview.flSameSiteOnly']").isChecked ()) === false, "the same-site checkbox should be in Preferences, and off, as the test set it.");
		await harness.setPref (theApp, "link-preview.flSameSiteOnly", undefined); //12/5/26 by CC -- as a new reader has it
		harness.assert ((await thePage.locator (".inputPref[data-key='link-preview.flSameSiteOnly']").isChecked ()) === true, "the same-site checkbox should be on for a reader who hasn't touched it.");
		await harness.screenshot (theApp, pathTool.join (folderShots, "09-link-preview-prefs.png"));
		await thePage.locator (".inputPref[data-key='link-preview.flSameSiteOnly']").uncheck ();
		harness.assert ((await harness.getPrefs (theApp)).prefs ["link-preview.flSameSiteOnly"] === false, "the checkbox should set the pref.");
		await thePage.locator (".inputPref[data-key='link-preview.flSameSiteOnly']").check ();
		await harness.evaluate (theApp, function () {
			bonbon.hidePreferences ();
			});
		harness.assert ((await harness.getPrefs (theApp)).prefs ["link-preview.flSameSiteOnly"] === true, "and set it back.");
		const urlOtherSite = "http://127.0.0.1:" + theApp.server.port + "/about.md?other=1"; //the same server by another name, which makes it another site
		await thePage.evaluate (function (urlOtherSite) {
			document.querySelector (".divPage a[href$='/about.md?passing=1']").href = urlOtherSite;
			}, urlOtherSite);
		await restOnForNothing (".divPage a[href$='about.md?other=1']", "with Only for links on the same site, a link to another site shouldn't get a card.");
		harness.assert (countRequests ("/about.md?other=1") === 0, "and the other site shouldn't be asked for anything.");
		theCard = await restOn (linkPlain);
		harness.assert (theCard.title === "A plain page", "a link on the same site should still get its card.");
		await harness.setPref (theApp, "link-preview.flSameSiteOnly", false);
		theCard = await restOn (".divPage a[href$='about.md?other=1']");
		harness.assert (theCard.title === "About this site", "with the option off the other site's page gets a card, titled " + theCard.title + ".");
		harness.assert (countRequests ("/about.md?other=1") === 1, "and was asked for once.");

		await harness.setPref (theApp, "link-preview.flOn", false);
		harness.assert ((await getCard ()) === null, "turning the previews off should close the card.");
		await restOnForNothing (".divPage a[href$='2026/11/16/formatting.md']", "with the previews off a link shouldn't get a card.");
		await restOnForNothing (".divPage a[href$='#the-second-part']:not(.aHeadingLink)", "nor a link into this page.");
		const ctMacrosBefore = countRequests ("/2026/12/01/macros.md");
		await harness.setPref (theApp, "link-preview.flOn", true);

		//dark: the card is the shell's, so it stays as it is over a dark page
		await thePage.emulateMedia ({colorScheme: "dark"});
		theCard = await restOn (".divPage a[href$='2026/11/02/welcome.md']");
		await thePage.waitForFunction (function () {
			const theImage = document.querySelector (".divLinkPreview img");
			return ((theImage === null) || theImage.complete);
			});
		await harness.screenshot (theApp, pathTool.join (folderShots, "09-link-preview-dark.png"));
		await thePage.emulateMedia ({colorScheme: "light"});

		//a page that isn't Markdown, and an empty tab: nothing happens, nothing is asked for, nothing breaks
		await mouseAway ();
		await harness.openUrl (theApp, "/2026/11/02/welcome.md", {text: "welcome-aboard-marker"});
		await thePage.click (".buttonSource"); //the Markdown button: the page's text, where a link is only words
		await thePage.hover (".divPage");
		await sleep (700);
		harness.assert ((await getCard ()) === null, "the source view shouldn't get a card.");
		await thePage.click (".buttonSource");
		await harness.openUrl (theApp, "/rss.xml", {text: "<rss"});
		const ctRequestsXml = theApp.server.requests.length;
		await thePage.hover (".divPage");
		await sleep (700);
		await thePage.evaluate (function () { //a link drawn in a page that isn't Markdown, as a listing might have
			const theLink = document.createElement ("a");
			theLink.className = "aLinkPreviewTest";
			theLink.href = "/link-preview/plain.md";
			theLink.textContent = "a link in a listing";
			document.querySelector (".divPage").appendChild (theLink);
			});
		await thePage.hover (".aLinkPreviewTest");
		await sleep (900);
		harness.assert ((await getCard ()) === null, "a page that isn't Markdown shouldn't get a card.");
		harness.assert (theApp.server.requests.length === ctRequestsXml, "and nothing should be asked for from it.");
		await harness.evaluate (theApp, function () {
			bonbon.newTab ();
			});
		await thePage.mouse.move (300, 300);
		await thePage.mouse.move (320, 320);
		await sleep (700);
		harness.assert ((await getCard ()) === null, "an empty tab shouldn't get a card.");
		await thePage.hover (".divChrome a, .divTabs", {timeout: 2000}).catch (function () {}); //the chrome's own links, when it has any
		await sleep (600);
		harness.assert ((await getCard ()) === null, "the chrome's links shouldn't get a card.");
		harness.assert (countRequests ("/2026/12/01/macros.md") === ctMacrosBefore, "nothing here should have asked for a page nobody rested on.");
		harness.assert (theApp.pageErrors.length === 0, "the shell shouldn't have thrown: " + theApp.pageErrors.join ("; "));
		}
	finally {
		await harness.close (theApp);
		await otherServer.close ();
		fs.rmSync (folderSecret, {recursive: true, force: true});
		}
	});
