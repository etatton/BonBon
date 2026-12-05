/*  link-preview, main.js -- 12/5/26 by CC

	The app's side of the link previews: the window asks for a page the
	mouse is resting on a link to, and gets back the little a card
	needs, the facts from the front matter and the page's HTML to take
	its first words and its first picture from. The page is asked for
	with the app's own getPage, so the request is the one a click would
	make: the same Accept header, redirects and Markdown copies.

	Never more than two requests at a time. The window keeps count too;
	this is the count that can't be got around. getPage has no way to
	give up on a server that never answers, so a request that's been out
	for a quarter of a minute is answered as failed and stops counting;
	whatever arrives after that is dropped.

	WHAT A HOVER MAY COST. An address that ends in .md is asked for
	once, with getPage. Any other address (most links on the web have no
	extension) may turn out to be anything, and getPage would read all
	of it, however long, to find out; a click is worth that, a mouse at
	rest isn't. So such an address is asked about first: the body is
	read only when it's HTML, and only its top, where the line naming a
	Markdown copy would be. HTML with no copy gets the "other browser"
	note and that's the end of it; a Markdown page, or a copy, is then
	asked for with getPage.  */

const maxInFlight = 2;
const maxHtmlLength = 300 * 1024; //what's sent to the window of a long page; the window keeps only the words a card could show, see linkPreviewDigestPage
const maxProbeBytes = 64 * 1024; //how much of an HTML page is read to look for its Markdown copy
const ctSecsTimeout = 15;
const acceptForPage = "text/markdown, text/x-opml", acceptForAnything = "*/*"; //what getPage asks with

module.exports = function (context) {
	const pageRequests = context.pageRequests;
	var ctInFlight = 0;
	function getText (theValue) { //a front matter value as a line of text, or undefined; a card has no use for a list or an object
		if (theValue instanceof Date) {
			return (isNaN (theValue.getTime ()) ? undefined : theValue.toISOString ());
			}
		if ((typeof theValue === "string") || (typeof theValue === "number")) {
			const theText = String (theValue).trim ();
			return ((theText.length === 0) ? undefined : theText.substr (0, 500));
			}
		return (undefined);
		}
	function getDateOnly (theSource, theName) { //12/5/26 by CC -- "2026-11-02" when that's all the front matter says for this name, a day with no time; undefined otherwise. The YAML parser makes such a date midnight in Greenwich, which is the evening before in America, and the card said November 1
		if (typeof theSource !== "string") {
			return (undefined);
			}
		const theBlock = theSource.match (/^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/);
		if (theBlock === null) {
			return (undefined);
			}
		const theLine = theBlock [1].match (new RegExp ("^" + theName + "[ \\t]*:[ \\t]*[\"']?(\\d{4}-\\d{2}-\\d{2})[\"']?[ \\t]*(?:#.*)?$", "m"));
		return ((theLine === null) ? undefined : theLine [1]);
		}
	function getPathExtension (theUrl) { //"md" for http://a.com/b/c.md?x=1
		try {
			const thePath = new URL (theUrl).pathname;
			const theName = thePath.substr (thePath.lastIndexOf ("/") + 1);
			const ix = theName.lastIndexOf (".");
			return ((ix <= 0) ? "" : theName.substr (ix + 1).toLowerCase ());
			}
		catch (err) {
			return ("");
			}
		}
	function isWebUrl (theUrl) { //http or https: the only addresses a preview is ever asked of. Never a file on the reader's disk, which getPage would read
		try {
			const theProtocol = new URL (theUrl).protocol;
			return ((theProtocol === "http:") || (theProtocol === "https:"));
			}
		catch (err) {
			return (false);
			}
		}
	function getMarkdownPreview (theUrl, urlOnFailure, answer) { //the page, with getPage; urlOnFailure: the HTML page that named this one as its copy, which is what the link opens when the copy isn't there
		if (!isWebUrl (theUrl)) { //12/5/26 by CC -- the address may be one a page named as its Markdown copy, and a page can name anything; the check at the door, in getPreview, only saw the link's own address
			answer ((urlOnFailure === undefined) ? {flOk: false} : {flOk: true, kind: "html", url: urlOnFailure});
			return;
			}
		pageRequests.getPage (theUrl, function (theResult) {
			if ((theResult === undefined) || !theResult.flOk) {
				answer ((urlOnFailure === undefined) ? {flOk: false} : {flOk: true, kind: "html", url: urlOnFailure});
				}
			else if ((theResult.kind === undefined) && (typeof theResult.html === "string")) { //a Markdown page
				const theFrontMatter = ((theResult.frontMatter === undefined) || (theResult.frontMatter === null)) ? {} : theResult.frontMatter;
				const theDateOnly = getDateOnly (theResult.source, "pubDate");
				answer ({
					flOk: true,
					kind: "markdown",
					url: theResult.url,
					title: getText (theFrontMatter.title),
					author: getText (theFrontMatter.author),
					pubDate: (theDateOnly === undefined) ? getText (theFrontMatter.pubDate) : theDateOnly,
					description: getText (theFrontMatter.description),
					html: theResult.html.substr (0, maxHtmlLength)
					});
				}
			else {
				answer ({flOk: true, kind: (theResult.kind === "html") ? "html" : "other", url: (urlOnFailure === undefined) ? theResult.url : urlOnFailure});
				}
			});
		}
	function probe (theUrl, acceptHeader, answer) { //12/5/26 by CC -- an address that doesn't say what it is: find out, reading as little as will do. See WHAT A HOVER MAY COST
		pageRequests.httpGet (theUrl, 0, function (err, theResponse) {
			if (err || (theResponse === undefined)) {
				answer ({flOk: false});
				}
			else if ((theResponse.status === 406) && (acceptHeader === acceptForPage)) { //it has something, and it isn't Markdown (GitHub); getPage asks again for whatever there is, so do we, for the headers
				probe (theResponse.url, acceptForAnything, answer);
				}
			else if (theResponse.status !== 200) {
				answer ({flOk: false});
				}
			else if (pageRequests.isMarkdownPage (theResponse.url, theResponse.contentType)) { //its body wasn't read here; getPage reads it, and makes the page of it
				getMarkdownPreview (theUrl, undefined, answer);
				}
			else if (pageRequests.getPageKind (theResponse.url, theResponse.contentType) === "html") {
				const urlTwin = pageRequests.getMarkdownTwinUrl (theResponse.body.toString (), theResponse.url);
				if (urlTwin === undefined) {
					answer ({flOk: true, kind: "html", url: theResponse.url});
					}
				else {
					getMarkdownPreview (urlTwin, theResponse.url, answer);
					}
				}
			else {
				answer ({flOk: true, kind: "other", url: theResponse.url});
				}
			}, acceptHeader, false, function (urlAnswered, theContentType) { //the body is read only for HTML
				return (!pageRequests.isMarkdownPage (urlAnswered, theContentType) && (pageRequests.getPageKind (urlAnswered, theContentType) === "html"));
				}, maxProbeBytes);
		}
	context.handle ("getPreview", function (theUrl) {
		return (new Promise (function (resolve) {
			if (!isWebUrl (theUrl)) { //only the web; never a file on the reader's disk
				resolve ({flOk: false});
				return;
				}
			if (ctInFlight >= maxInFlight) {
				resolve ({flOk: false, flBusy: true});
				return;
				}
			var flAnswered = false, theTimer;
			function answer (thePreview) {
				if (!flAnswered) {
					flAnswered = true;
					ctInFlight--;
					clearTimeout (theTimer);
					resolve (thePreview);
					}
				}
			ctInFlight++;
			theTimer = setTimeout (function () {
				answer ({flOk: false});
				}, ctSecsTimeout * 1000);
			const theExtension = getPathExtension (theUrl);
			if ((theExtension === "md") || (theExtension === "markdown") || (pageRequests.getGitHubRawUrl (theUrl) !== undefined)) { //it says it's a page; one request, the one a click makes
				getMarkdownPreview (theUrl, undefined, answer);
				}
			else {
				probe (theUrl, acceptForPage, answer);
				}
			}));
		});
	};
