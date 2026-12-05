/*  link-preview -- 12/5/26 by CC -- a small card about the page a link goes to, when the mouse rests on the link

	Rest the mouse on a link in the page for a moment and a card comes
	up beside it: the linked page's title, its author and date when the
	front matter has them, its description or else its first forty
	words, and its first picture, small. A link to a place in this page
	shows the heading there and the words under it. A link to an HTML
	page says it opens in the reader's other browser.

	THE REQUEST. To show a page's title we have to ask its site for the
	page, which a reader who only moved the mouse didn't do. So:

	1. Nothing is asked until the mouse has rested for the whole delay;
	a mouse passing over a link on its way somewhere asks for nothing.

	2. Only Markdown pages on the web are asked for, with the app's own
	getPage, in main.js. Never for a place in this page, a mailto: or
	any address that isn't http or https, a picture, a download, or an
	address that says it's HTML. An address that doesn't say what it is
	is asked about first, and little of it is read; see main.js.

	3. No more than two requests are out at once, and what a card needs
	of each answer is kept in memory, a few dozen, so resting on a link
	twice asks once.

	4. There's a checkbox in Preferences to turn it all off, and one to
	keep it to links on the site being read.

	WHAT'S IN THE CARD is text. The page that comes back is no more
	trusted than any page: it's parsed into a document of its own, which
	runs nothing and loads nothing, the words are read out of it (once,
	in linkPreviewDigestPage; the page itself isn't kept), and the card
	is built with textContent. The one thing loaded from the
	linked page is its first picture.  */

const linkPreviewDelay = 400; //milliseconds the mouse rests on a link before anything happens
const linkPreviewHideDelay = 250; //and how long the card waits when the mouse leaves, so it can cross the gap into the card
const linkPreviewMaxWords = 40;
const linkPreviewMaxCached = 40;
const linkPreviewMaxSections = 200; //places in a page, the ones a link's #name could point at, whose words are kept
const linkPreviewMaxInFlight = 2;
const linkPreviewGap = 6; //pixels between the link and the card
const linkPreviewSecsKeepPage = 600, linkPreviewSecsKeepFailure = 60; //a page that didn't come is asked for again sooner
const linkPreviewHtmlExtensions = ["html", "htm", "xhtml", "shtml", "php", "asp", "aspx", "jsp", "cgi"];
const linkPreviewOtherExtensions = ["png", "jpg", "jpeg", "gif", "webp", "svg", "ico", "bmp", "pdf", "zip", "gz", "tgz", "tar", "dmg", "exe", "pkg", "mp3", "m4a", "wav", "ogg", "mp4", "mov", "webm", "xml", "rss", "atom", "opml", "json", "js", "css", "txt", "csv"]; //not pages; nothing is shown for them

var linkPreviewCache = new Map (); //the page's address, without the hash, to {when, preview}; the oldest goes first. preview is what linkPreviewDigestPage made of main.js's answer
var linkPreviewInFlight = new Set (); //the addresses asked for and not answered yet
var linkPreviewLink; //the link the mouse is on, when it's one we'd show a card for
var linkPreviewFlRested = false; //the mouse has been on it for the whole delay
var linkPreviewTimer, linkPreviewHideTimer;
var linkPreviewCard, linkPreviewCardLink; //the card that's showing, and the link it's about
var linkPreviewMouseX, linkPreviewMouseY;

bonbon.addPreference ({section: "Link previews", key: "link-preview.flOn", label: "Show a preview when the mouse rests on a link", description: "A small card with the linked page's title and first words. To get them BonBon asks the linked site for the page, as a click would. A link that doesn't end in .md may be asked about too, to find out what it is.", type: "checkbox", default: true});
bonbon.addPreference ({section: "Link previews", key: "link-preview.flSameSiteOnly", label: "Only for links on the same site", description: "Nothing is asked of another site until you click. With this off, resting the mouse on a link to another site asks that site for the page, and for the card's picture.", type: "checkbox", default: true}); //12/5/26 by CC -- on unless the reader turns it off. A mouse at rest on a link isn't a decision to visit, and this was the one thing the app did unasked that went to sites the reader hadn't chosen

function linkPreviewWithoutHash (theUrl) {
	const ix = theUrl.indexOf ("#");
	return ((ix === -1) ? theUrl : theUrl.substr (0, ix));
	}
function linkPreviewGetExtension (thePath) { //"md" for /a/b.md, "" when the last part of the path has no dot
	const theName = thePath.substr (thePath.lastIndexOf ("/") + 1);
	const ix = theName.lastIndexOf (".");
	return ((ix <= 0) ? "" : theName.substr (ix + 1).toLowerCase ());
	}
function linkPreviewSameSite (urlOne, urlTwo) {
	try {
		return (new URL (urlOne).hostname.replace (/^www\./, "") === new URL (urlTwo).hostname.replace (/^www\./, ""));
		}
	catch (err) {
		return (false);
		}
	}
function linkPreviewCleanText (theText) { //one line, single spaces
	return (theText.replace (/\s+/g, " ").trim ());
	}
function linkPreviewFirstWords (theText, ctWords) {
	const theWords = linkPreviewCleanText (theText).split (" ");
	if (theWords.length <= ctWords) {
		return (theWords.join (" "));
		}
	return (theWords.slice (0, ctWords).join (" ").replace (/[\s,;:.\-]+$/, "") + "…");
	}

function linkPreviewGetTarget (theLink) { //what resting on this link would show: {type: "anchor", id}, {type: "note", url}, {type: "page", url, urlPage, urlNote}, or undefined for nothing
	if (!bonbon.prefs.get ("link-preview.flOn")) {
		return (undefined);
		}
	const theInfo = bonbon.getPageInfo ();
	if ((theInfo === undefined) || (theInfo.kind !== "markdown") || theInfo.flShowSource || (theInfo.element === undefined) || (theInfo.url === undefined)) { //only links in a page, not the chrome's, the sidebar's or a listing's
		return (undefined);
		}
	if (!theInfo.element.contains (theLink) || theLink.classList.contains ("aHeadingLink") || theLink.classList.contains ("disabled")) { //aHeadingLink: the chain-link icon beside a heading, which goes where the mouse already is
		return (undefined);
		}
	const theHref = theLink.getAttribute ("href");
	if ((theHref === null) || (theHref.trim ().length === 0)) {
		return (undefined);
		}
	var theUrl;
	try {
		theUrl = new URL (theLink.href);
		}
	catch (err) {
		return (undefined);
		}
	if (linkPreviewWithoutHash (theUrl.href) === linkPreviewWithoutHash (theInfo.url)) { //a place in this page: no request, whatever kind of address the page has
		const theId = linkPreviewDecodeHash (theUrl.hash);
		return ((theId === undefined) ? undefined : {type: "anchor", id: theId});
		}
	if ((theUrl.protocol !== "http:") && (theUrl.protocol !== "https:")) { //mailto:, file:, anything else
		return (undefined);
		}
	const urlMirror = bonbon.getMirrorUrl (theInfo.tab, theUrl.href); //a link to a site this one holds the Markdown copy of goes to the copy when it's clicked, so that's the page to show
	if (urlMirror !== undefined) { //12/5/26 by CC -- before the same-site rule: the copy is on the site being read, and that's all that's asked
		return ({type: "page", url: urlMirror, urlPage: linkPreviewWithoutHash (urlMirror), urlNote: theUrl.href});
		}
	if (bonbon.prefs.get ("link-preview.flSameSiteOnly") && !linkPreviewSameSite (theUrl.href, theInfo.url)) {
		return (undefined);
		}
	const theExtension = linkPreviewGetExtension (theUrl.pathname);
	if (linkPreviewHtmlExtensions.indexOf (theExtension) !== -1) {
		return ({type: "note", url: theUrl.href});
		}
	if (linkPreviewOtherExtensions.indexOf (theExtension) !== -1) {
		return (undefined);
		}
	return ({type: "page", url: theUrl.href, urlPage: linkPreviewWithoutHash (theUrl.href), urlNote: theUrl.href});
	}

//reading a page

function linkPreviewIsHeading (theElement) {
	return (/^H[1-6]$/.test (theElement.tagName));
	}
function linkPreviewGetBlockText (theElement) { //the words of one block of a page, "" for what a card doesn't quote: code, tables, headings, pictures
	if (linkPreviewIsHeading (theElement) || (["PRE", "TABLE", "SCRIPT", "STYLE", "TEMPLATE", "HR", "FIGURE"].indexOf (theElement.tagName) !== -1)) {
		return ("");
		}
	return (linkPreviewCleanText (theElement.textContent));
	}
function linkPreviewFindTarget (theRoot, theId) { //the element a #name points at, in a page
	if (theId.length === 0) {
		return (null);
		}
	const theElement = theRoot.querySelector ("[id=\"" + CSS.escape (theId) + "\"]");
	return ((theElement !== null) ? theElement : theRoot.querySelector ("a[name=\"" + CSS.escape (theId) + "\"]"));
	}
function linkPreviewGetSection (theTarget) { //{heading, text}: the heading a link points at and the words under it, up to the next heading that isn't under it
	var theHeading, theText = "";
	if (linkPreviewIsHeading (theTarget)) {
		const theLevel = Number (theTarget.tagName.substr (1));
		theHeading = linkPreviewCleanText (theTarget.textContent);
		for (var theNext = theTarget.nextElementSibling; theNext !== null; theNext = theNext.nextElementSibling) {
			if (linkPreviewIsHeading (theNext) && (Number (theNext.tagName.substr (1)) <= theLevel)) {
				break;
				}
			const theBlockText = linkPreviewGetBlockText (theNext);
			if (theBlockText.length > 0) {
				theText += ((theText.length === 0) ? "" : " ") + theBlockText;
				}
			if (theText.split (" ").length > linkPreviewMaxWords) {
				break;
				}
			}
		}
	else { //a footnote, or a name the writer put in the text: the block it's in
		const theBlock = theTarget.closest ("p, li, blockquote, dd, td, div");
		theText = linkPreviewCleanText (((theBlock === null) ? theTarget : theBlock).textContent);
		}
	return ({heading: theHeading, text: linkPreviewFirstWords (theText, linkPreviewMaxWords)});
	}
function linkPreviewFormatDate (theText) { //the date as the reader's machine writes dates; what the page said, when it isn't one
	const theDate = new Date (theText);
	if (isNaN (theDate.getTime ())) {
		return (theText);
		}
	const theOptions = {year: "numeric", month: "long", day: "numeric"};
	if (/^\d{4}-\d{2}-\d{2}$/.test (theText)) { //12/5/26 by CC -- a day with no time is that day everywhere. JavaScript reads it as midnight in Greenwich, which west of there is the day before
		theOptions.timeZone = "UTC";
		}
	return (theDate.toLocaleDateString (undefined, theOptions));
	}
function linkPreviewDecodeHash (theHash) { //"#a%20b" to "a b"; undefined when there's no name in it
	if ((theHash === undefined) || (theHash.length <= 1)) {
		return (undefined);
		}
	try {
		return (decodeURIComponent (theHash.substr (1)));
		}
	catch (err) {
		return (theHash.substr (1));
		}
	}
function linkPreviewDigestPage (thePreview) { //12/5/26 by CC -- what's kept of a Markdown page main.js fetched: {flOk, kind, url, title, meta, description, text, urlImage, sections: {name: {heading, text}}}, the words any card for it could show. The page's HTML, up to 300K of it, isn't kept; forty of those was 12 megabytes held to show forty words each
	const theDocument = new DOMParser ().parseFromString (thePreview.html, "text/html"); //a document of its own: nothing in it runs, and its pictures aren't fetched
	theDocument.querySelectorAll ("script, style, template, noscript, iframe, object, embed, svg, math").forEach (function (theElement) {
		theElement.remove ();
		});
	const theDate = (thePreview.pubDate === undefined) ? undefined : linkPreviewFormatDate (thePreview.pubDate);
	function expandMacros (theText) { //{{page.title}} in the text, as the page would show it
		return (theText.replace (/\{\{\s*page\.(title|author|description|pubDate)\s*\}\}/g, function (theMatch, theName) {
			const theValue = (theName === "pubDate") ? theDate : thePreview [theName];
			return ((theValue === undefined) ? theMatch : theValue);
			}));
		}
	const theDigest = {flOk: true, kind: "markdown", url: thePreview.url};
	theDigest.title = thePreview.title;
	if (theDigest.title === undefined) { //no title in the front matter: the page's first heading, or the file's name
		const theFirstHeading = theDocument.body.querySelector ("h1, h2");
		if (theFirstHeading !== null) {
			theDigest.title = expandMacros (linkPreviewCleanText (theFirstHeading.textContent));
			}
		if ((theDigest.title === undefined) || (theDigest.title.length === 0)) {
			try {
				const thePath = new URL (thePreview.url).pathname;
				theDigest.title = decodeURIComponent (thePath.substr (thePath.replace (/\/$/, "").lastIndexOf ("/") + 1));
				}
			catch (err) {
				theDigest.title = thePreview.url;
				}
			}
		}
	const theMeta = [];
	if (thePreview.author !== undefined) {
		theMeta.push (thePreview.author);
		}
	if (theDate !== undefined) {
		theMeta.push (theDate);
		}
	theDigest.meta = (theMeta.length === 0) ? undefined : theMeta.join (" · ");

	if (thePreview.description !== undefined) {
		theDigest.description = linkPreviewFirstWords (thePreview.description, linkPreviewMaxWords * 2);
		}
	const theSelector = "p, li, blockquote, dd, dt";
	var theText = "";
	theDocument.body.querySelectorAll (theSelector).forEach (function (theElement) {
		if ((theElement.parentElement.closest (theSelector) === null) && (theText.split (" ").length <= linkPreviewMaxWords)) { //a paragraph in a list item is the list item's
			const theBlockText = linkPreviewGetBlockText (theElement);
			if (theBlockText.length > 0) {
				theText += ((theText.length === 0) ? "" : " ") + theBlockText;
				}
			}
		});
	theDigest.text = linkPreviewFirstWords (expandMacros (theText), linkPreviewMaxWords);

	theDigest.sections = {}; //the places a link into the page could point at, by name: the heading there and the words under it
	var ctSections = 0;
	theDocument.body.querySelectorAll ("[id], a[name]").forEach (function (theElement) {
		const theId = theElement.hasAttribute ("id") ? theElement.getAttribute ("id") : theElement.getAttribute ("name");
		if ((theId.length > 0) && (ctSections < linkPreviewMaxSections) && !Object.prototype.hasOwnProperty.call (theDigest.sections, theId) && (linkPreviewFindTarget (theDocument.body, theId) === theElement)) { //the one the browser would go to
			const theSection = linkPreviewGetSection (theElement);
			theDigest.sections [theId] = {heading: (theSection.heading === undefined) ? undefined : expandMacros (theSection.heading), text: expandMacros (theSection.text)};
			ctSections++;
			}
		});

	const theImage = theDocument.body.querySelector ("img[src]"); //the first picture, the kinds the charter allows a page
	if (theImage !== null) {
		try {
			const urlImage = new URL (theImage.getAttribute ("src"), thePreview.url);
			if (((urlImage.protocol === "http:") || (urlImage.protocol === "https:")) && !/\.svg$/i.test (urlImage.pathname)) {
				theDigest.urlImage = urlImage.href;
				}
			}
		catch (err) {
			}
		}
	return (theDigest);
	}
function linkPreviewGetPageData (theDigest, theHash, flOtherSitePictures) { //what the card says about a page: {title, meta, heading, text, urlImage}
	const theData = {title: theDigest.title, meta: theDigest.meta};
	const theId = linkPreviewDecodeHash (theHash);
	const theSection = ((theId !== undefined) && Object.prototype.hasOwnProperty.call (theDigest.sections, theId)) ? theDigest.sections [theId] : undefined;
	if (theSection !== undefined) { //a link to a place in that page: the words there, not the page's first
		theData.heading = theSection.heading;
		theData.text = theSection.text;
		}
	else {
		theData.text = (theDigest.description !== undefined) ? theDigest.description : theDigest.text;
		}
	if ((theDigest.urlImage !== undefined) && (flOtherSitePictures || linkPreviewSameSite (theDigest.urlImage, theDigest.url))) {
		theData.urlImage = theDigest.urlImage;
		}
	return (theData);
	}
function linkPreviewGetNoteData (theUrl) { //the card for a link to an HTML page: where it goes, and that it isn't opened here
	var theTitle = theUrl;
	try {
		const parsedUrl = new URL (theUrl);
		theTitle = parsedUrl.hostname.replace (/^www\./, "") + ((parsedUrl.pathname === "/") ? "" : parsedUrl.pathname);
		}
	catch (err) {
		}
	return ({title: theTitle, flAddress: true, note: "Opens in your other browser"});
	}

//the card

function linkPreviewPlaceCard () { //beside the link, never over it, inside the window: under the link when there's room, over it when there isn't
	if ((linkPreviewCard === undefined) || (linkPreviewCardLink === undefined)) {
		return;
		}
	const theBounds = linkPreviewCardLink.getBoundingClientRect ();
	var theLine = theBounds; //a link broken over two lines: the card starts under the piece the mouse is on
	Array.from (linkPreviewCardLink.getClientRects ()).forEach (function (theRect) {
		if ((linkPreviewMouseX !== undefined) && (linkPreviewMouseX >= theRect.left) && (linkPreviewMouseX <= theRect.right) && (linkPreviewMouseY >= theRect.top) && (linkPreviewMouseY <= theRect.bottom)) {
			theLine = theRect;
			}
		});
	const theMargin = 8, ctStatusPixels = 28; //ctStatusPixels: room for the box in the lower left corner that shows the link's address
	var chromeHeight = parseFloat (window.getComputedStyle (document.documentElement).getPropertyValue ("--chromeHeight"));
	if (isNaN (chromeHeight)) {
		chromeHeight = 0;
		}
	linkPreviewCard.style.maxHeight = "";
	const theWidth = linkPreviewCard.offsetWidth, theHeight = linkPreviewCard.offsetHeight;
	const roomBelow = window.innerHeight - ctStatusPixels - (theBounds.bottom + linkPreviewGap);
	const roomAbove = (theBounds.top - linkPreviewGap) - (chromeHeight + theMargin);
	var theTop;
	if ((theHeight <= roomBelow) || (roomBelow >= roomAbove)) {
		theTop = theBounds.bottom + linkPreviewGap;
		if (theHeight > roomBelow) {
			linkPreviewCard.style.maxHeight = Math.max (roomBelow, 0) + "px";
			}
		}
	else {
		if (theHeight > roomAbove) {
			linkPreviewCard.style.maxHeight = Math.max (roomAbove, 0) + "px";
			}
		theTop = theBounds.top - linkPreviewGap - linkPreviewCard.offsetHeight;
		}
	const theLeft = Math.max (theMargin, Math.min (theLine.left, document.documentElement.clientWidth - theWidth - theMargin));
	linkPreviewCard.style.left = Math.round (theLeft) + "px";
	linkPreviewCard.style.top = Math.round (theTop) + "px";
	}
function linkPreviewHideCard () {
	clearTimeout (linkPreviewHideTimer);
	if (linkPreviewCard !== undefined) {
		linkPreviewCard.remove ();
		linkPreviewCard = undefined;
		linkPreviewCardLink = undefined;
		}
	}
function linkPreviewDismiss () { //the card goes, and nothing that's on its way brings one back until the mouse finds a link again
	clearTimeout (linkPreviewTimer);
	linkPreviewLink = undefined;
	linkPreviewFlRested = false;
	linkPreviewHideCard ();
	}
function linkPreviewHideSoon () { //the mouse left the link or the card; it may be on its way from one to the other
	clearTimeout (linkPreviewHideTimer);
	linkPreviewHideTimer = setTimeout (function () {
		if ((linkPreviewCard !== undefined) && !linkPreviewCard.matches (":hover") && (linkPreviewLink !== linkPreviewCardLink)) {
			linkPreviewHideCard ();
			}
		}, linkPreviewHideDelay);
	}
function linkPreviewShowCard (theLink, theData) { //theData: {title, flAddress, meta, heading, text, urlImage, note}, all text, any may be missing
	function addLine (theClass, theText) {
		if ((theText !== undefined) && (theText.length > 0)) {
			const theLine = document.createElement ("div");
			theLine.className = theClass;
			theLine.textContent = theText;
			divLinkPreview.appendChild (theLine);
			return (theLine);
			}
		}
	linkPreviewHideCard ();
	if (!theLink.isConnected) {
		return;
		}
	const divLinkPreview = document.createElement ("div");
	divLinkPreview.className = "divLinkPreview";
	divLinkPreview.setAttribute ("role", "tooltip");
	if (theData.urlImage !== undefined) {
		const imgLinkPreview = document.createElement ("img");
		imgLinkPreview.className = "imgLinkPreview";
		imgLinkPreview.alt = "";
		imgLinkPreview.referrerPolicy = "no-referrer";
		imgLinkPreview.addEventListener ("error", function () { //no picture after all: the card closes up
			imgLinkPreview.remove ();
			linkPreviewPlaceCard ();
			});
		imgLinkPreview.src = theData.urlImage;
		divLinkPreview.appendChild (imgLinkPreview);
		}
	addLine ((theData.flAddress) ? "divLinkPreviewTitle divLinkPreviewAddress" : "divLinkPreviewTitle", theData.title);
	addLine ("divLinkPreviewMeta", theData.meta);
	addLine ("divLinkPreviewHeading", theData.heading);
	addLine ("divLinkPreviewText", theData.text);
	if (theData.note !== undefined) {
		const divLinkPreviewNote = addLine ("divLinkPreviewNote", theData.note);
		const theIcon = document.createElement ("i");
		theIcon.className = "fas fa-external-link-alt";
		divLinkPreviewNote.insertBefore (theIcon, divLinkPreviewNote.firstChild);
		}
	if (divLinkPreview.childNodes.length === 0) {
		return;
		}
	divLinkPreview.addEventListener ("mouseenter", function () { //the mouse may move into the card, to read it
		clearTimeout (linkPreviewHideTimer);
		});
	divLinkPreview.addEventListener ("mouseleave", linkPreviewHideSoon);
	document.body.appendChild (divLinkPreview);
	linkPreviewCard = divLinkPreview;
	linkPreviewCardLink = theLink;
	linkPreviewPlaceCard ();
	}

//asking for the page

function linkPreviewGetCached (urlPage) {
	const theEntry = linkPreviewCache.get (urlPage);
	if (theEntry === undefined) {
		return (undefined);
		}
	const ctSecs = (Date.now () - theEntry.when) / 1000;
	if (ctSecs > ((theEntry.preview.flOk) ? linkPreviewSecsKeepPage : linkPreviewSecsKeepFailure)) {
		linkPreviewCache.delete (urlPage);
		return (undefined);
		}
	linkPreviewCache.delete (urlPage); //used just now, so it's the last to go
	linkPreviewCache.set (urlPage, theEntry);
	return (theEntry.preview);
	}
function linkPreviewSetCached (urlPage, thePreview) {
	linkPreviewCache.delete (urlPage);
	linkPreviewCache.set (urlPage, {when: Date.now (), preview: thePreview});
	while (linkPreviewCache.size > linkPreviewMaxCached) {
		linkPreviewCache.delete (linkPreviewCache.keys ().next ().value);
		}
	}
function linkPreviewFetch (urlPage) { //ask main.js for the page, unless it's been asked or two are already out; when the answer's in, the link the mouse is resting on gets another look
	if (linkPreviewInFlight.has (urlPage) || (linkPreviewInFlight.size >= linkPreviewMaxInFlight)) {
		return;
		}
	function gotPreview (thePreview) {
		linkPreviewInFlight.delete (urlPage);
		if ((thePreview === undefined) || (thePreview === null)) {
			thePreview = {flOk: false};
			}
		if (thePreview.flBusy) { //main.js had two out already; not an answer about the page
			return;
			}
		if (thePreview.flOk && (thePreview.kind === "markdown") && (typeof thePreview.html === "string")) { //keep the words, not the page
			try {
				thePreview = linkPreviewDigestPage (thePreview);
				}
			catch (err) {
				console.log ("link-preview: " + err.message);
				thePreview = {flOk: false};
				}
			}
		else {
			thePreview = {flOk: thePreview.flOk === true, kind: thePreview.kind, url: thePreview.url}; //nothing else of it is used
			}
		linkPreviewSetCached (urlPage, thePreview);
		if ((linkPreviewLink !== undefined) && linkPreviewFlRested && (linkPreviewCardLink !== linkPreviewLink)) {
			linkPreviewRested (linkPreviewLink);
			}
		}
	linkPreviewInFlight.add (urlPage);
	bonbon.invoke ("link-preview.getPreview", urlPage).then (gotPreview, function (err) {
		gotPreview ({flOk: false});
		});
	}
function linkPreviewRested (theLink) { //the mouse has stayed on the link: show its card, or ask for what the card needs
	const theTarget = linkPreviewGetTarget (theLink); //again; a pref or the page may have changed while we waited
	if ((theTarget === undefined) || (theLink !== linkPreviewLink)) {
		return;
		}
	if (theTarget.type === "anchor") {
		const theElement = linkPreviewFindTarget (bonbon.getPageElement (), theTarget.id);
		if (theElement !== null) {
			const theSection = linkPreviewGetSection (theElement);
			linkPreviewShowCard (theLink, {title: theSection.heading, meta: (theSection.heading === undefined) ? undefined : "On this page", text: theSection.text});
			}
		return;
		}
	if (theTarget.type === "note") {
		linkPreviewShowCard (theLink, linkPreviewGetNoteData (theTarget.url));
		return;
		}
	const thePreview = linkPreviewGetCached (theTarget.urlPage);
	if (thePreview === undefined) {
		linkPreviewFetch (theTarget.urlPage);
		return;
		}
	if (!thePreview.flOk) { //it couldn't be had; a click will say why
		if (theTarget.url !== theTarget.urlNote) { //12/5/26 by CC -- the Markdown copy of the linked page isn't on this site after all, so a click goes where the link points
			linkPreviewShowCard (theLink, linkPreviewGetNoteData (theTarget.urlNote));
			}
		return;
		}
	if (thePreview.kind === "markdown") {
		var theHash;
		try {
			theHash = new URL (theTarget.url).hash;
			}
		catch (err) {
			}
		linkPreviewShowCard (theLink, linkPreviewGetPageData (thePreview, theHash, !bonbon.prefs.get ("link-preview.flSameSiteOnly")));
		}
	else if (thePreview.kind === "html") { //the server answered with HTML
		linkPreviewShowCard (theLink, linkPreviewGetNoteData (theTarget.urlNote));
		}
	}

bonbon.on ("linkHover", function (theLink) {
	if ((theLink !== null) && (theLink === linkPreviewLink)) {
		return;
		}
	clearTimeout (linkPreviewTimer);
	linkPreviewFlRested = false;
	linkPreviewLink = undefined;
	if ((theLink === null) || (linkPreviewGetTarget (theLink) === undefined)) {
		if (linkPreviewCard !== undefined) {
			linkPreviewHideSoon ();
			}
		return;
		}
	linkPreviewLink = theLink;
	if (theLink === linkPreviewCardLink) { //back on the link from its card
		clearTimeout (linkPreviewHideTimer);
		linkPreviewFlRested = true;
		return;
		}
	linkPreviewHideCard ();
	linkPreviewTimer = setTimeout (function () {
		linkPreviewFlRested = true;
		linkPreviewRested (theLink);
		}, linkPreviewDelay);
	});

bonbon.on ("startup", function () {
	document.addEventListener ("mousemove", function (event) {
		linkPreviewMouseX = event.clientX;
		linkPreviewMouseY = event.clientY;
		}, {passive: true});
	document.addEventListener ("mousedown", linkPreviewDismiss, true); //a click anywhere, on the link too
	document.addEventListener ("keydown", function (event) {
		if (event.key === "Escape") {
			if (linkPreviewCard !== undefined) { //12/5/26 by CC -- the Escape put a card away, so it's used: in focus mode it doesn't leave too, see isPanelOpen in featureApi.js
				event.preventDefault ();
				}
			linkPreviewDismiss ();
			}
		}, true);
	window.addEventListener ("scroll", linkPreviewDismiss, {passive: true, capture: true});
	window.addEventListener ("resize", linkPreviewDismiss);
	window.addEventListener ("blur", linkPreviewDismiss);
	});
bonbon.on ("pageShown", linkPreviewDismiss); //the page was drawn again, so the link is gone
bonbon.on ("pageWillUnload", linkPreviewDismiss);
bonbon.on ("tabSwitched", linkPreviewDismiss);
bonbon.prefs.onChange (function (theKey) {
	if (theKey.indexOf ("link-preview.") === 0) {
		linkPreviewDismiss ();
		}
	});
