/*  highlights -- 12/5/26 by CC -- highlights and notes, saved as Markdown

	Select some words in a page and a small box comes up beside them:
	Highlight, four colors, Add Note. A highlight is the words, a color,
	and maybe a note. They're kept by main.js, a Markdown file for each
	page; this file finds them in the page and draws them.

	WHERE A HIGHLIGHT IS. Not by its place in the DOM, which is rebuilt
	every time the page is drawn, and not by a count of characters
	alone, which is wrong as soon as the writer adds a sentence. Each
	one is kept the way the W3C's Web Annotation model does it: the
	words themselves (the quote), 32 characters before and after them
	(prefix and suffix), and about how far into the page they were
	(position). To draw, the quote is looked for in the page's text;
	when it's there more than once the one whose neighbors match best
	wins, and the nearest to the old position among equals. When the
	quote itself was edited but its neighbors still stand, what's
	between them is taken. When nothing is found the highlight is kept
	and listed as not found: the writer may put the words back, and the
	reader's note is theirs whatever the page does.

	HOW IT'S DRAWN. With the CSS Custom Highlight API: ranges are named
	in CSS.highlights and painted by ::highlight rules in style.css.
	Nothing is added to the page, so find-in-page's marks, a feature
	that reads the page aloud, and the stylesheets all see the page as
	it was. When any of them changes the page (find wraps its matches in
	marks, splitting text nodes), a MutationObserver sees it and the
	highlights are found again, which costs one pass over the text.  */

const highlightsColors = ["yellow", "green", "blue", "pink"];
const highlightsColorLabels = {yellow: "Yellow", green: "Green", blue: "Blue", pink: "Pink"};
const highlightsCtContext = 32; //characters kept before and after the quote
const highlightsCtContextMin = 12; //neighbors shorter than this don't say enough to find an edited quote by

var highlightsPages = {}; //address -> {url, title, flLoaded, highlights, ctChanges, promise}
var highlightsDrawn = {url: undefined, items: [], orphans: []}; //what's drawn in the page in the window: items are {highlight, range, start, flChanged}
var highlightsSignature = ""; //which were found and which weren't, last time; the sidebar is redrawn when it changes
var highlightsPopover; //the box, made at startup
var highlightsPopoverState; //undefined when it's hidden; {mode: "selection", "highlight" or "edit", id, getRect}
var highlightsFlashTimer, highlightsHoverFrame;

function highlightsGetPageUrl (theUrl) { //a page is its address without the part after #
	if (typeof theUrl !== "string") {
		return (undefined);
		}
	const ix = theUrl.indexOf ("#");
	return ((ix === -1) ? theUrl : theUrl.substr (0, ix));
	}
function highlightsIsOwnFile (theUrl) { //12/5/26 by CC -- a highlights file, or the list of them, opened as a page: main.js says so when it's asked for the page's highlights. Highlighting there would make highlights files about highlights files
	const thePage = highlightsPages [highlightsGetPageUrl (theUrl)];
	return ((thePage !== undefined) && (thePage.flOwnFile === true));
	}
function highlightsIsPage (theInfo) { //a Markdown page, drawn as a page, in the window
	return ((theInfo.kind === "markdown") && !theInfo.flShowSource && (theInfo.element !== undefined) && !highlightsIsOwnFile (theInfo.url));
	}
function highlightsGetColor (theColor) {
	return ((highlightsColors.indexOf (theColor) === -1) ? highlightsColors [0] : theColor);
	}
function highlightsNewId () {
	return (Math.random ().toString (36).substr (2, 8));
	}

//the page's text

function highlightsGetTextModel (theElement) {

	/*  The page as one string, with every run of white space made one
		space, so a quote doesn't depend on how the Markdown's lines were
		broken or on what an editor did to them. map says where each
		character of that string is in the unaltered text, and starts
		where each text node begins there, which is how a place in the
		string becomes a place in the DOM again.  */

	const theNodes = [], theStarts = [], theParts = [];
	const theWalker = document.createTreeWalker (theElement, NodeFilter.SHOW_TEXT);
	var ctRaw = 0;
	while (theWalker.nextNode ()) {
		const theNode = theWalker.currentNode;
		theNodes.push (theNode);
		theStarts.push (ctRaw);
		theParts.push (theNode.nodeValue);
		ctRaw += theNode.nodeValue.length;
		}
	const raw = theParts.join ("");
	const theChars = [], theMap = [];
	var flSpace = true; //so white space at the top is dropped
	for (var i = 0; i < raw.length; i++) {
		const ch = raw [i];
		if (/\s/.test (ch)) {
			if (!flSpace) {
				theChars.push (" ");
				theMap.push (i);
				flSpace = true;
				}
			}
		else {
			theChars.push (ch);
			theMap.push (i);
			flSpace = false;
			}
		}
	return ({nodes: theNodes, starts: theStarts, raw, norm: theChars.join (""), map: theMap});
	}
function highlightsRawToNorm (theModel, ixRaw) { //the first character of the string at or after that place in the text
	var lo = 0, hi = theModel.map.length;
	while (lo < hi) {
		const mid = (lo + hi) >> 1;
		if (theModel.map [mid] < ixRaw) {
			lo = mid + 1;
			}
		else {
			hi = mid;
			}
		}
	return (lo);
	}
function highlightsGetPoint (theModel, ixRaw, flEnd) { //{node, offset}; flEnd: the end of a range, which belongs to the node it finishes in, not the one that starts there
	var lo = 0, hi = theModel.starts.length - 1;
	while (lo < hi) {
		const mid = (lo + hi + 1) >> 1;
		if (theModel.starts [mid] <= ixRaw) {
			lo = mid;
			}
		else {
			hi = mid - 1;
			}
		}
	while (flEnd && (lo > 0) && (theModel.starts [lo] === ixRaw)) {
		lo--;
		}
	return ({node: theModel.nodes [lo], offset: ixRaw - theModel.starts [lo]});
	}
function highlightsGetRange (theModel, ixStart, ixEnd) { //a range over those characters of the string
	const theStart = highlightsGetPoint (theModel, theModel.map [ixStart], false);
	const theEnd = highlightsGetPoint (theModel, theModel.map [ixEnd - 1] + 1, true);
	const theRange = document.createRange ();
	theRange.setStart (theStart.node, theStart.offset);
	theRange.setEnd (theEnd.node, theEnd.offset);
	return (theRange);
	}

function highlightsGetAnchor (theModel, theRange) { //what's kept for a selection: {quote, prefix, suffix, position}; undefined when it holds none of the page's words
	var ixRawStart, ixRawEnd;
	theModel.nodes.forEach (function (theNode, ix) {
		if (theRange.intersectsNode (theNode)) {
			const ctStart = (theNode === theRange.startContainer) ? theRange.startOffset : 0;
			const ctEnd = (theNode === theRange.endContainer) ? theRange.endOffset : theNode.nodeValue.length;
			if (ixRawStart === undefined) {
				ixRawStart = theModel.starts [ix] + ctStart;
				}
			ixRawEnd = theModel.starts [ix] + ctEnd;
			}
		});
	if (ixRawStart === undefined) {
		return (undefined);
		}
	var ixStart = highlightsRawToNorm (theModel, ixRawStart), ixEnd = highlightsRawToNorm (theModel, ixRawEnd);
	while ((ixStart < ixEnd) && (theModel.norm [ixStart] === " ")) {
		ixStart++;
		}
	while ((ixEnd > ixStart) && (theModel.norm [ixEnd - 1] === " ")) {
		ixEnd--;
		}
	if (ixEnd <= ixStart) {
		return (undefined);
		}
	return ({
		quote: theModel.norm.substring (ixStart, ixEnd),
		prefix: theModel.norm.substring (Math.max (0, ixStart - highlightsCtContext), ixStart),
		suffix: theModel.norm.substring (ixEnd, ixEnd + highlightsCtContext),
		position: ixStart
		});
	}

function highlightsFind (theModel, theHighlight) { //{start, end, flChanged} in the string, or undefined: an orphan
	const theText = theModel.norm, theQuote = theHighlight.quote;
	const thePrefix = theHighlight.prefix || "", theSuffix = theHighlight.suffix || "";
	const thePosition = (typeof theHighlight.position === "number") ? theHighlight.position : undefined;
	function getNearness (ix) { //1 where it was, toward 0 far away; only settles a tie between two places whose neighbors match as well
		return ((thePosition === undefined) ? 0 : 1 - Math.min (1, Math.abs (ix - thePosition) / Math.max (1, theText.length)));
		}
	if ((typeof theQuote !== "string") || (theQuote.length === 0)) {
		return (undefined);
		}
	var theBest, scoreBest = -1, ct = 0;
	var ix = theText.indexOf (theQuote);
	while ((ix !== -1) && (ct++ < 5000)) {
		var ctBefore = 0, ctAfter = 0;
		while ((ctBefore < thePrefix.length) && (ix - 1 - ctBefore >= 0) && (theText [ix - 1 - ctBefore] === thePrefix [thePrefix.length - 1 - ctBefore])) {
			ctBefore++;
			}
		const ixAfter = ix + theQuote.length;
		while ((ctAfter < theSuffix.length) && (theText [ixAfter + ctAfter] === theSuffix [ctAfter])) {
			ctAfter++;
			}
		const theScore = ctBefore + ctAfter + getNearness (ix);
		if (theScore > scoreBest) {
			scoreBest = theScore;
			theBest = {start: ix, end: ixAfter, flChanged: false};
			}
		ix = theText.indexOf (theQuote, ix + 1);
		}
	if (theBest !== undefined) {
		return (theBest);
		}
	if ((thePrefix.length >= highlightsCtContextMin) && (theSuffix.length >= highlightsCtContextMin)) { //the quote was edited: its neighbors may still be there, with about as much between them
		const ctMin = Math.floor (theQuote.length / 2), ctMax = Math.ceil (theQuote.length * 1.5) + 8;
		ct = 0;
		ix = theText.indexOf (thePrefix);
		while ((ix !== -1) && (ct++ < 5000)) {
			const ixStart = ix + thePrefix.length;
			const ixEnd = theText.indexOf (theSuffix, ixStart + 1);
			if ((ixEnd !== -1) && (ixEnd - ixStart >= ctMin) && (ixEnd - ixStart <= ctMax)) {
				const theScore = getNearness (ixStart);
				if (theScore > scoreBest) {
					scoreBest = theScore;
					theBest = {start: ixStart, end: ixEnd, flChanged: true};
					}
				}
			ix = theText.indexOf (thePrefix, ix + 1);
			}
		if (theBest !== undefined) {
			while ((theBest.start < theBest.end) && (theText [theBest.start] === " ")) {
				theBest.start++;
				}
			while ((theBest.end > theBest.start) && (theText [theBest.end - 1] === " ")) {
				theBest.end--;
				}
			if (theBest.end <= theBest.start) {
				theBest = undefined;
				}
			}
		}
	return (theBest);
	}

//drawing

function highlightsCanPaint () {
	return ((window.CSS !== undefined) && (CSS.highlights !== undefined) && (window.Highlight !== undefined));
	}
function highlightsDraw () { //find the page's highlights and paint them; answers the signature
	highlightsDrawn = {url: undefined, items: [], orphans: []};
	if (highlightsCanPaint ()) {
		highlightsColors.forEach (function (theColor) {
			CSS.highlights.delete ("highlights-" + theColor);
			});
		CSS.highlights.delete ("highlights-noted");
		}
	if (bonbon.currentTab () === undefined) {
		return ("");
		}
	const theInfo = bonbon.getPageInfo ();
	if (!highlightsIsPage (theInfo)) {
		return ("");
		}
	const theUrl = highlightsGetPageUrl (theInfo.url);
	const thePage = highlightsPages [theUrl];
	if ((thePage === undefined) || !thePage.flLoaded) {
		return ("");
		}
	highlightsDrawn.url = theUrl;
	if (thePage.highlights.length === 0) {
		return (theUrl + "|");
		}
	const theModel = highlightsGetTextModel (theInfo.element);
	thePage.highlights.forEach (function (theHighlight) {
		const theFound = highlightsFind (theModel, theHighlight);
		if (theFound === undefined) {
			highlightsDrawn.orphans.push (theHighlight);
			}
		else {
			highlightsDrawn.items.push ({highlight: theHighlight, range: highlightsGetRange (theModel, theFound.start, theFound.end), start: theFound.start, flChanged: theFound.flChanged});
			}
		});
	highlightsDrawn.items.sort (function (a, b) { //the page's order
		return (a.start - b.start);
		});
	if (highlightsCanPaint ()) {
		const theRanges = {}, notedRanges = [];
		highlightsDrawn.items.forEach (function (item) {
			const theColor = highlightsGetColor (item.highlight.color);
			if (theRanges [theColor] === undefined) {
				theRanges [theColor] = [];
				}
			theRanges [theColor].push (item.range);
			if (item.highlight.note.length > 0) {
				notedRanges.push (item.range);
				}
			});
		for (var x in theRanges) {
			CSS.highlights.set ("highlights-" + x, new Highlight (...theRanges [x]));
			}
		if (notedRanges.length > 0) {
			CSS.highlights.set ("highlights-noted", new Highlight (...notedRanges));
			}
		}
	return (theUrl + "|" + highlightsDrawn.items.map (function (item) {
		return (item.highlight.id + ((item.flChanged) ? "~" : ""));
		}).join (",") + "|" + highlightsDrawn.orphans.map (function (item) {
		return (item.id);
		}).join (","));
	}
function highlightsRedraw (flRefresh) { //after the page changed under us, or the highlights did (flRefresh: the sidebar lists them, so it's drawn again whatever was found)
	const theSignature = highlightsDraw ();
	if (flRefresh || (theSignature !== highlightsSignature)) {
		highlightsSignature = theSignature;
		bonbon.refreshSidebar ();
		}
	highlightsPlacePopover ();
	}
function highlightsGetDrawnItem (theId) {
	return (highlightsDrawn.items.find (function (item) {
		return (item.highlight.id === theId);
		}));
	}
function highlightsHitTest (x, y) { //the highlight under that place in the window; the newest when two overlap
	for (var i = highlightsDrawn.items.length - 1; i >= 0; i--) {
		const theRects = highlightsDrawn.items [i].range.getClientRects ();
		for (var j = 0; j < theRects.length; j++) {
			const theRect = theRects [j];
			if ((x >= theRect.left) && (x <= theRect.right) && (y >= theRect.top) && (y <= theRect.bottom)) {
				return ({item: highlightsDrawn.items [i], ixRect: j});
				}
			}
		}
	return (undefined);
	}

//reading and saving

function highlightsCleanList (theList) { //what main.js read from the file, which a person may have edited
	return ((Array.isArray (theList) ? theList : []).filter (function (item) {
		return ((item !== null) && (typeof item === "object") && (typeof item.quote === "string") && (item.quote.length > 0));
		}).map (function (item) {
		return ({
			id: String (item.id),
			quote: item.quote,
			note: (typeof item.note === "string") ? item.note : "",
			color: highlightsGetColor (item.color),
			created: item.created,
			position: (typeof item.position === "number") ? item.position : undefined,
			prefix: (typeof item.prefix === "string") ? item.prefix : "",
			suffix: (typeof item.suffix === "string") ? item.suffix : ""
			});
		}));
	}
function highlightsLoad (theUrl, flFresh) { //a promise for the page's record, read from its file; flFresh: read it again

	/*  Nothing is added to a page's highlights until its file has been
		read, or the first save would write over what's there. And an
		answer that comes back after the reader changed something is
		dropped: what's in the window is newer than what was on disk
		when we asked.  */

	var thePage = highlightsPages [theUrl];
	if (thePage === undefined) {
		thePage = {url: theUrl, title: undefined, flLoaded: false, highlights: [], ctChanges: 0, promise: undefined};
		highlightsPages [theUrl] = thePage;
		}
	if ((thePage.promise !== undefined) && !flFresh) {
		return (thePage.promise);
		}
	const ctChangesAtStart = thePage.ctChanges;
	const thePromise = bonbon.invoke ("highlights.load", theUrl).then (function (theAnswer) {
		if (thePage.ctChanges === ctChangesAtStart) {
			thePage.highlights = highlightsCleanList (theAnswer.highlights);
			thePage.fname = theAnswer.fname;
			}
		thePage.flOwnFile = theAnswer.flOwnFile === true; //12/5/26 by CC
		thePage.flLoaded = true;
		return (thePage);
		}, function (err) {
		console.log ("highlights: can't read the highlights for " + theUrl + " because " + err.message);
		if (thePage.promise === thePromise) {
			thePage.promise = undefined; //try again next time
			}
		throw err;
		});
	thePage.promise = thePromise;
	return (thePromise);
	}
function highlightsSave (thePage) {
	thePage.ctChanges++;
	bonbon.invoke ("highlights.save", {url: thePage.url, title: thePage.title, highlights: thePage.highlights}).then (function (theAnswer) {
		thePage.fname = theAnswer.fname;
		}, function (err) {
		console.log ("highlights: can't save the highlights for " + thePage.url + " because " + err.message);
		});
	}
function highlightsChanged (thePage) { //the reader added, changed or deleted one
	highlightsSave (thePage);
	highlightsRedraw (true);
	}
function highlightsGetCurrentPage () { //the record of the page in the window, when it's a page and its file has been read
	if (bonbon.currentTab () === undefined) {
		return (undefined);
		}
	const theInfo = bonbon.getPageInfo ();
	if (!highlightsIsPage (theInfo)) {
		return (undefined);
		}
	const thePage = highlightsPages [highlightsGetPageUrl (theInfo.url)];
	return (((thePage === undefined) || !thePage.flLoaded) ? undefined : thePage);
	}
function highlightsGetHighlight (theId) {
	const thePage = highlightsGetCurrentPage ();
	return ((thePage === undefined) ? undefined : thePage.highlights.find (function (item) {
		return (item.id === theId);
		}));
	}

//what the reader does

function highlightsGetSelection () { //{info, range, anchor} when words of the page are selected
	if (bonbon.currentTab () === undefined) {
		return (undefined);
		}
	const theInfo = bonbon.getPageInfo ();
	const theSelection = window.getSelection ();
	if (!highlightsIsPage (theInfo) || (theSelection.rangeCount === 0) || theSelection.isCollapsed) {
		return (undefined);
		}
	const theRange = theSelection.getRangeAt (0);
	if (!theRange.intersectsNode (theInfo.element)) {
		return (undefined);
		}
	const theAnchor = highlightsGetAnchor (highlightsGetTextModel (theInfo.element), theRange);
	return ((theAnchor === undefined) ? undefined : {info: theInfo, range: theRange, anchor: theAnchor});
	}
function highlightsAddFromSelection (theColor, flNote) { //a promise for the new highlight, undefined when nothing's selected
	const theSelected = highlightsGetSelection ();
	if (theSelected === undefined) {
		return (Promise.resolve (undefined));
		}
	const theUrl = highlightsGetPageUrl (theSelected.info.url);
	return (highlightsLoad (theUrl).then (function (thePage) {
		const theAnchor = theSelected.anchor;
		var theHighlight;
		if (thePage.flOwnFile) { //12/5/26 by CC -- the answer came after the words were selected
			highlightsHidePopover ();
			return (undefined);
			}
		const flFirst = thePage.highlights.length === 0;
		if (highlightsDrawn.url === theUrl) { //the same words highlighted twice are one highlight, in the new color
			const theItem = highlightsDrawn.items.find (function (item) {
				return ((item.start === theAnchor.position) && (item.highlight.quote === theAnchor.quote));
				});
			theHighlight = (theItem === undefined) ? undefined : theItem.highlight;
			}
		if (theHighlight === undefined) {
			theHighlight = {
				id: highlightsNewId (),
				quote: theAnchor.quote,
				note: "",
				color: highlightsGetColor ((theColor === undefined) ? bonbon.prefs.get ("highlights.color") : theColor),
				created: new Date ().toISOString (),
				position: theAnchor.position,
				prefix: theAnchor.prefix,
				suffix: theAnchor.suffix
				};
			thePage.highlights.push (theHighlight);
			}
		else if (theColor !== undefined) {
			theHighlight.color = highlightsGetColor (theColor);
			}
		thePage.title = theSelected.info.title;
		window.getSelection ().removeAllRanges ();
		highlightsHidePopover ();
		highlightsNoteHad (theSelected.info.tab, theUrl);
		if (flFirst) { //12/5/26 by CC -- the sidebar may be showing another panel, the calendar say, and what was just highlighted wouldn't be listed anywhere
			bonbon.showSidebarPanel ("highlights");
			}
		highlightsChanged (thePage);
		if (flNote) {
			highlightsShowHighlightPopover (theHighlight.id, 0, true);
			}
		return (theHighlight);
		}, function () {
		return (undefined);
		}));
	}
function highlightsSetColor (theId, theColor) {
	const thePage = highlightsGetCurrentPage (), theHighlight = highlightsGetHighlight (theId);
	if (theHighlight !== undefined) {
		theHighlight.color = highlightsGetColor (theColor);
		highlightsChanged (thePage);
		}
	}
function highlightsSetNote (thePage, theId, theNote) { //thePage: the one the note was begun on, which may not be the one in the window now
	const theHighlight = thePage.highlights.find (function (item) {
		return (item.id === theId);
		});
	if ((theHighlight !== undefined) && (theHighlight.note !== theNote.trim ())) {
		theHighlight.note = theNote.trim ();
		highlightsChanged (thePage);
		}
	}
function highlightsDelete (theId) {
	const thePage = highlightsGetCurrentPage ();
	if (thePage !== undefined) {
		thePage.highlights = thePage.highlights.filter (function (item) {
			return (item.id !== theId);
			});
		highlightsChanged (thePage);
		}
	}
function highlightsScrollTo (theId) { //bring it into the window, a third of the way down, and flash it; false when it isn't in the page
	const theItem = highlightsGetDrawnItem (theId);
	if (theItem === undefined) {
		return (false);
		}
	const theRect = theItem.range.getBoundingClientRect ();
	const chromeHeight = highlightsGetChromeHeight ();
	window.scrollTo (0, Math.max (0, theRect.top + window.scrollY - chromeHeight - ((window.innerHeight - chromeHeight) / 3)));
	if (highlightsCanPaint ()) {
		CSS.highlights.set ("highlights-flash", new Highlight (theItem.range.cloneRange ()));
		clearTimeout (highlightsFlashTimer);
		highlightsFlashTimer = setTimeout (function () {
			CSS.highlights.delete ("highlights-flash");
			}, 1200);
		}
	return (true);
	}
function highlightsCopy () { //a promise for true when the clipboard has them
	const thePage = highlightsGetCurrentPage ();
	if ((thePage === undefined) || (thePage.highlights.length === 0) || (highlightsDrawn.url !== thePage.url)) {
		return (Promise.resolve (false));
		}
	if (thePage.title === undefined) {
		thePage.title = bonbon.getPageInfo ().title;
		}
	const theList = highlightsDrawn.items.map (function (item) { //in the page's order, then the ones that aren't in it
		return (item.highlight);
		}).concat (highlightsDrawn.orphans).map (function (theHighlight) {
		return ({quote: theHighlight.quote, note: theHighlight.note});
		});
	return (bonbon.invoke ("highlights.copy", {url: thePage.url, title: thePage.title, highlights: theList}).then (function () { //12/5/26 by CC -- main.js writes the Markdown, with the escaping it gives the file: a quote that starts "1)" isn't a list, nor a*b emphasis
		return (true);
		}, function (err) {
		console.log ("highlights: can't copy because " + err.message);
		return (false);
		}));
	}
function highlightsShowAll () {
	bonbon.invoke ("highlights.getIndex").then (function (urlIndex) {
		bonbon.loadUrl (urlIndex, {newTab: true});
		}, function (err) {
		console.log ("highlights: can't make the list of highlights because " + err.message);
		});
	}

//the box beside the words

function highlightsGetChromeHeight () {
	const theHeight = parseFloat (getComputedStyle (document.documentElement).getPropertyValue ("--chromeHeight"));
	return (isNaN (theHeight) ? 0 : theHeight);
	}
function highlightsMakeButton (theClass, theLabel, theFunction, theIcon) {
	const theButton = document.createElement ("button");
	theButton.type = "button";
	theButton.className = theClass;
	if (theIcon !== undefined) {
		const iIcon = document.createElement ("i");
		iIcon.className = theIcon;
		theButton.appendChild (iIcon);
		}
	if (theLabel !== undefined) {
		theButton.appendChild (document.createTextNode (theLabel));
		}
	theButton.addEventListener ("click", function (event) {
		event.stopPropagation ();
		theFunction (event);
		});
	return (theButton);
	}
function highlightsMakeColors (colorCurrent, theFunction) { //the four dots
	const divColors = document.createElement ("div");
	divColors.className = "divHighlightsColors";
	highlightsColors.forEach (function (theColor) {
		const theButton = highlightsMakeButton ("buttonHighlightsColor", undefined, function () {
			theFunction (theColor);
			});
		theButton.dataset.color = theColor;
		theButton.title = highlightsColorLabels [theColor];
		theButton.setAttribute ("aria-label", highlightsColorLabels [theColor]);
		theButton.classList.toggle ("current", theColor === colorCurrent);
		divColors.appendChild (theButton);
		});
	return (divColors);
	}
function highlightsMakeDivider () {
	const divDivider = document.createElement ("div");
	divDivider.className = "divHighlightsDivider";
	return (divDivider);
	}
function highlightsMakeRow () {
	const divRow = document.createElement ("div");
	divRow.className = "divHighlightsRow";
	return (divRow);
	}
function highlightsHidePopover () {
	if (highlightsPopoverState !== undefined) {
		highlightsPopoverState = undefined;
		highlightsPopover.classList.remove ("showing");
		highlightsPopover.textContent = "";
		}
	}
function highlightsPlacePopover () { //above what it's about, or under it when there's no room; gone when that has left the window
	if (highlightsPopoverState === undefined) {
		return;
		}
	const theRect = highlightsPopoverState.getRect ();
	const chromeHeight = highlightsGetChromeHeight ();
	const flEditing = highlightsPopoverState.mode === "edit";
	if ((theRect === undefined) || (((theRect.bottom < chromeHeight) || (theRect.top > window.innerHeight)) && !flEditing)) {
		if (flEditing) { //what's being typed isn't thrown away because the page moved
			return;
			}
		highlightsHidePopover ();
		return;
		}
	const theWidth = highlightsPopover.offsetWidth, theHeight = highlightsPopover.offsetHeight;
	var theTop = theRect.top - theHeight - 8;
	if (theTop < chromeHeight + 6) {
		theTop = theRect.bottom + 8;
		}
	theTop = Math.max (chromeHeight + 6, Math.min (theTop, window.innerHeight - theHeight - 8));
	var theLeft = theRect.left + (theRect.width / 2) - (theWidth / 2);
	if (theRect.flBeside === true) {
		theTop = Math.max (chromeHeight + 6, Math.min (theRect.top - 6, window.innerHeight - theHeight - 8));
		theLeft = theRect.left - theWidth - 12;
		}
	theLeft = Math.max (8, Math.min (theLeft, document.documentElement.clientWidth - theWidth - 8));
	highlightsPopover.style.top = Math.round (theTop) + "px";
	highlightsPopover.style.left = Math.round (theLeft) + "px";
	}
function highlightsOpenPopover (theState) {
	highlightsPopoverState = theState;
	highlightsPopover.dataset.mode = theState.mode;
	highlightsPopover.classList.add ("showing");
	highlightsPlacePopover ();
	}
function highlightsShowSelectionPopover () {
	highlightsHidePopover ();
	highlightsPopover.textContent = "";
	const divRow = highlightsMakeRow ();
	divRow.appendChild (highlightsMakeButton ("buttonHighlightsAction buttonHighlightsHighlight", "Highlight", function () {
		highlightsAddFromSelection (undefined, false);
		}, "fas fa-highlighter"));
	divRow.appendChild (highlightsMakeColors (undefined, function (theColor) {
		highlightsAddFromSelection (theColor, false);
		}));
	divRow.appendChild (highlightsMakeDivider ());
	divRow.appendChild (highlightsMakeButton ("buttonHighlightsAction buttonHighlightsAddNote", "Add Note", function () {
		highlightsAddFromSelection (undefined, true);
		}));
	highlightsPopover.appendChild (divRow);
	highlightsOpenPopover ({mode: "selection", getRect: function () {
		const theSelection = window.getSelection ();
		if ((theSelection.rangeCount === 0) || theSelection.isCollapsed) {
			return (undefined);
			}
		const theRects = theSelection.getRangeAt (0).getClientRects (); //the first line of it: the box sits over where the reader began
		return ((theRects.length === 0) ? theSelection.getRangeAt (0).getBoundingClientRect () : theRects [0]);
		}});
	}
function highlightsGetHighlightRect (theId, ixRect) { //where the box for a highlight goes: the line of it that was clicked, or its place in the sidebar when it isn't in the page
	const theItem = highlightsGetDrawnItem (theId);
	if (theItem !== undefined) {
		const theRects = theItem.range.getClientRects ();
		if (theRects.length > 0) {
			return (theRects [Math.min (ixRect, theRects.length - 1)]);
			}
		return (theItem.range.getBoundingClientRect ());
		}
	var theRect;
	document.querySelectorAll (".divHighlightsItem").forEach (function (divItem) {
		if (divItem.dataset.id === theId) {
			const rectItem = divItem.getBoundingClientRect ();
			theRect = {left: rectItem.left, right: rectItem.right, top: rectItem.top, bottom: rectItem.bottom, width: rectItem.width, height: rectItem.height, flBeside: true}; //beside it, not over it: the sidebar is at the window's edge
			}
		});
	return (theRect);
	}
function highlightsShowHighlightPopover (theId, ixRect, flEdit) { //a highlight was clicked: its note, and what can be done with it
	const theHighlight = highlightsGetHighlight (theId);
	highlightsHidePopover ();
	if (theHighlight === undefined) {
		return;
		}
	const theItem = highlightsGetDrawnItem (theId);
	const thePage = highlightsGetCurrentPage ();
	highlightsPopover.textContent = "";
	function getRect () {
		return (highlightsGetHighlightRect (theId, ixRect));
		}
	if (flEdit) {
		const textareaNote = document.createElement ("textarea");
		textareaNote.className = "textareaHighlightsNote";
		textareaNote.placeholder = "A note about these words";
		textareaNote.value = theHighlight.note;
		textareaNote.rows = 4;
		function saveNote () {
			highlightsHidePopover ();
			highlightsSetNote (thePage, theId, textareaNote.value);
			}
		textareaNote.addEventListener ("keydown", function (event) {
			event.stopPropagation (); //the keys are the note's
			if ((event.key === "Enter") && (event.metaKey || event.ctrlKey)) {
				event.preventDefault ();
				saveNote ();
				}
			else if (event.key === "Escape") {
				event.preventDefault ();
				highlightsHidePopover ();
				}
			});
		highlightsPopover.appendChild (textareaNote);
		const divRow = highlightsMakeRow ();
		divRow.classList.add ("divHighlightsRowRight");
		divRow.appendChild (highlightsMakeButton ("buttonHighlightsAction buttonHighlightsCancel", "Cancel", highlightsHidePopover));
		divRow.appendChild (highlightsMakeButton ("buttonHighlightsAction buttonHighlightsSave", "Save", saveNote));
		highlightsPopover.appendChild (divRow);
		highlightsOpenPopover ({mode: "edit", id: theId, getRect, save: saveNote});
		textareaNote.focus ();
		textareaNote.setSelectionRange (textareaNote.value.length, textareaNote.value.length);
		return;
		}
	if (theHighlight.note.length > 0) {
		const divNote = document.createElement ("div");
		divNote.className = "divHighlightsNote";
		divNote.textContent = theHighlight.note;
		highlightsPopover.appendChild (divNote);
		}
	if ((theItem === undefined) || theItem.flChanged) {
		const divStatus = document.createElement ("div");
		divStatus.className = "divHighlightsStatus";
		divStatus.textContent = (theItem === undefined) ? "These words aren't in the page any more." : "The words here have changed since you highlighted them.";
		highlightsPopover.appendChild (divStatus);
		}
	const divRow = highlightsMakeRow ();
	divRow.appendChild (highlightsMakeColors (theHighlight.color, function (theColor) {
		highlightsSetColor (theId, theColor);
		highlightsShowHighlightPopover (theId, ixRect, false);
		}));
	divRow.appendChild (highlightsMakeDivider ());
	divRow.appendChild (highlightsMakeButton ("buttonHighlightsAction buttonHighlightsEditNote", (theHighlight.note.length > 0) ? "Edit Note" : "Add Note", function () {
		highlightsShowHighlightPopover (theId, ixRect, true);
		}));
	divRow.appendChild (highlightsMakeButton ("buttonHighlightsAction buttonHighlightsDelete", "Delete", function () {
		highlightsHidePopover ();
		highlightsDelete (theId);
		}));
	highlightsPopover.appendChild (divRow);
	highlightsOpenPopover ({mode: "highlight", id: theId, getRect});
	}
function highlightsCheckSelection () { //after the mouse comes up or a key does: is there a selection to offer the box for
	if ((highlightsPopoverState !== undefined) && (highlightsPopoverState.mode !== "selection")) {
		return;
		}
	if (!bonbon.prefs.get ("highlights.flPopover") || (highlightsGetSelection () === undefined)) {
		highlightsHidePopover ();
		return;
		}
	highlightsShowSelectionPopover ();
	}

//the sidebar

function highlightsMakePanelItem (theHighlight, flOrphan) {
	const divItem = document.createElement ("div");
	divItem.className = "divHighlightsItem";
	divItem.dataset.id = theHighlight.id;
	divItem.dataset.color = highlightsGetColor (theHighlight.color);
	divItem.classList.toggle ("orphaned", flOrphan);
	const divQuote = document.createElement ("div");
	divQuote.className = "divHighlightsItemQuote";
	divQuote.textContent = theHighlight.quote;
	divItem.appendChild (divQuote);
	if (theHighlight.note.length > 0) {
		const divNote = document.createElement ("div");
		divNote.className = "divHighlightsItemNote";
		divNote.textContent = theHighlight.note;
		divItem.appendChild (divNote);
		}
	divItem.title = (flOrphan) ? "These words aren't in the page any more" : "Go to these words";
	divItem.addEventListener ("click", function (event) {
		event.stopPropagation ();
		highlightsScrollTo (theHighlight.id);
		highlightsShowHighlightPopover (theHighlight.id, 0, false);
		});
	return (divItem);
	}
function highlightsMakePanelLink (theClass, theLabel, theFunction) {
	const theLink = document.createElement ("span");
	theLink.className = "spanHighlightsLink " + theClass;
	theLink.textContent = theLabel;
	theLink.addEventListener ("click", function () {
		theFunction (theLink);
		});
	return (theLink);
	}
function highlightsNoteHad (theTab, theUrl) { //12/5/26 by CC -- this tab's page has highlights

	/*  With no panel to show there's no sidebar and the text is
		centered, so the first highlight moves the words under the
		mouse, and that can't be helped: the list has to go somewhere.
		But once the page has had the panel it keeps it while the tab
		stays on the page, an empty one if need be, so deleting the last
		highlight, or deleting one and making another, doesn't move the
		text back and forth.  */

	if (theTab !== undefined) {
		theTab.highlightsUrlHad = theUrl;
		}
	}
function highlightsHasHad (theTab, theUrl) {
	return ((theTab !== undefined) && (theUrl !== undefined) && (theTab.highlightsUrlHad === theUrl));
	}
function highlightsRenderPanel (theContainer, theTab) {
	const theInfo = bonbon.getPageInfo (theTab);
	if (!highlightsIsPage (theInfo)) {
		return (false);
		}
	highlightsSignature = highlightsDraw (); //so the list is of what's in the page as it is now
	if (highlightsDrawn.url === undefined) {
		return (false);
		}
	const ctListed = highlightsDrawn.items.length + highlightsDrawn.orphans.length;
	if (ctListed > 0) {
		highlightsNoteHad (theTab, highlightsDrawn.url);
		}
	else if (!highlightsHasHad (theTab, highlightsDrawn.url)) {
		return (false);
		}
	const divPanel = document.createElement ("div");
	divPanel.className = "divHighlightsPanel";
	const divTitle = document.createElement ("div");
	divTitle.className = "divHighlightsPanelTitle";
	divTitle.textContent = "Notes";
	divPanel.appendChild (divTitle);
	if (ctListed === 0) { //12/5/26 by CC -- the last one was just deleted: the panel stays, see highlightsHasHad
		const divEmpty = document.createElement ("div");
		divEmpty.className = "divHighlightsPanelEmpty";
		divEmpty.textContent = "No highlights on this page now.";
		divPanel.appendChild (divEmpty);
		const divEmptyLinks = document.createElement ("div");
		divEmptyLinks.className = "divHighlightsPanelLinks";
		divEmptyLinks.appendChild (highlightsMakePanelLink ("spanHighlightsAll", "All highlights", highlightsShowAll));
		divPanel.appendChild (divEmptyLinks);
		theContainer.appendChild (divPanel);
		return;
		}
	const divList = document.createElement ("div");
	divList.className = "divHighlightsList";
	highlightsDrawn.items.forEach (function (item) {
		divList.appendChild (highlightsMakePanelItem (item.highlight, false));
		});
	if (highlightsDrawn.orphans.length > 0) {
		const divSubtitle = document.createElement ("div");
		divSubtitle.className = "divHighlightsPanelSubtitle";
		divSubtitle.textContent = "Orphaned";
		divSubtitle.title = "Highlights whose words aren't in the page any more";
		divList.appendChild (divSubtitle);
		highlightsDrawn.orphans.forEach (function (theHighlight) {
			divList.appendChild (highlightsMakePanelItem (theHighlight, true));
			});
		}
	divPanel.appendChild (divList);
	const divLinks = document.createElement ("div");
	divLinks.className = "divHighlightsPanelLinks";
	divLinks.appendChild (highlightsMakePanelLink ("spanHighlightsCopy", "Copy as Markdown", function (theLink) {
		highlightsCopy ().then (function (flCopied) {
			if (flCopied) {
				theLink.textContent = "Copied";
				setTimeout (function () {
					theLink.textContent = "Copy as Markdown";
					}, 1500);
				}
			});
		}));
	divLinks.appendChild (highlightsMakePanelLink ("spanHighlightsAll", "All highlights", highlightsShowAll));
	divPanel.appendChild (divLinks);
	theContainer.appendChild (divPanel);
	}

//setting up

bonbon.addPreference ({section: "Highlights", key: "highlights.color", label: "Highlight color", description: "The color Highlight uses when you don't pick one.", type: "select", options: highlightsColors.map (function (theColor) {
	return ({value: theColor, label: highlightsColorLabels [theColor]});
	}), default: "yellow"});
bonbon.addPreference ({section: "Highlights", key: "highlights.flPopover", label: "Offer Highlight and Add Note when words are selected", type: "checkbox", default: true});
bonbon.addPreference ({section: "Highlights", key: "highlights.flPanel", label: "List a page's highlights and notes beside it", type: "checkbox", default: true});

bonbon.addCommand ({name: "highlights.highlightSelection", label: "Highlight Selection", accelerator: "CmdOrCtrl+Shift+L", menu: "Edit", fn: function () {
	highlightsAddFromSelection (undefined, false);
	}});
bonbon.addCommand ({name: "highlights.copy", label: "Copy Highlights as Markdown", menu: "Edit", fn: highlightsCopy});
bonbon.addCommand ({name: "highlights.showAll", label: "All Highlights", menu: "File", flMoreMenu: true, fn: highlightsShowAll});
bonbon.addCommand ({name: "highlights.openFolder", label: "Open Highlights Folder", menu: "File", fn: function () {
	bonbon.invoke ("highlights.openFolder").catch (function (err) {
		console.log ("highlights: can't open the folder because " + err.message);
		});
	}});

bonbon.addSidebarPanel ({
	name: "highlights",
	title: "Notes",
	icon: "fas fa-highlighter",
	width: 170,
	isAvailable: function (theTab) { //only for a page that has highlights, or had them a moment ago; otherwise there'd be a switch for a panel with nothing in it
		const theInfo = bonbon.getPageInfo (theTab);
		const theUrl = highlightsGetPageUrl (theInfo.url);
		const thePage = highlightsPages [theUrl];
		return ((bonbon.prefs.get ("highlights.flPanel") === true) && (theInfo.kind === "markdown") && !theInfo.flShowSource && (thePage !== undefined) && thePage.flLoaded && !thePage.flOwnFile && ((thePage.highlights.length > 0) || highlightsHasHad (theTab, theUrl)));
		},
	render: highlightsRenderPanel
	});

bonbon.prefs.onChange (function (theKey) {
	if (theKey === "highlights.flPanel") {
		bonbon.refreshSidebar ();
		}
	if ((theKey === "highlights.flPopover") && (highlightsPopoverState !== undefined) && (highlightsPopoverState.mode === "selection")) {
		highlightsHidePopover ();
		}
	});

bonbon.on ("pageLoaded", function (theInfo) { //a page arrived: read its file again, a note may have been edited by hand since
	if (theInfo.kind === "markdown") {
		highlightsLoad (highlightsGetPageUrl (theInfo.url), true).then (function (thePage) {
			if (highlightsDrawn.url === thePage.url) { //it's drawn already, with what we had
				highlightsRedraw (true);
				}
			}, function () {
			});
		}
	});
bonbon.on ("pageShown", function (theInfo) {
	if ((highlightsPopoverState !== undefined) && (highlightsPopoverState.mode === "edit")) { //another page is coming in over a note being written: it's kept
		highlightsPopoverState.save ();
		}
	highlightsHidePopover ();
	if (!highlightsIsPage (theInfo)) {
		highlightsRedraw (false); //takes the paint off: the window holds something that isn't a page
		return;
		}
	const theUrl = highlightsGetPageUrl (theInfo.url);
	highlightsLoad (theUrl, false).then (function (thePage) {
		if ((bonbon.currentTab () === theInfo.tab) && (highlightsGetPageUrl (theInfo.tab.url) === theUrl)) {
			thePage.title = theInfo.title;
			highlightsRedraw (false);
			}
		}, function () {
		});
	});
bonbon.on ("highlights.fileChanged", function (theData) { //main.js: a highlights file was changed by someone else, in an editor say
	for (var x in highlightsPages) {
		const thePage = highlightsPages [x];
		if ((thePage.url === theData.url) || ((thePage.fname !== undefined) && (thePage.fname === theData.fname))) {
			highlightsLoad (thePage.url, true).then (function (thePage) {
				if (highlightsDrawn.url === thePage.url) {
					highlightsHidePopover ();
					highlightsRedraw (true);
					}
				}, function () {
				});
			}
		}
	});

bonbon.on ("startup", function () {
	const thePageElement = bonbon.getPageElement ();
	highlightsPopover = document.createElement ("div");
	highlightsPopover.className = "divHighlightsPopover";
	highlightsPopover.dataset.bonbonPanel = "highlights"; //12/5/26 by CC -- while the box is showing the arrow keys don't turn the page under it, see isPanelOpen in featureApi.js
	highlightsPopover.addEventListener ("mousedown", function (event) {
		event.stopPropagation ();
		if (event.target.tagName !== "TEXTAREA") { //a click on a button doesn't take the selection away
			event.preventDefault ();
			}
		});
	highlightsPopover.addEventListener ("mouseup", function (event) {
		event.stopPropagation ();
		});
	highlightsPopover.addEventListener ("click", function (event) {
		event.stopPropagation ();
		});
	document.body.appendChild (highlightsPopover);

	document.addEventListener ("mouseup", function () {
		setTimeout (highlightsCheckSelection, 0); //when the selection has settled
		});
	document.addEventListener ("keyup", function (event) {
		if (event.shiftKey || (event.key === "Shift")) { //a selection made with the keys
			highlightsCheckSelection ();
			}
		});
	document.addEventListener ("mousedown", function () { //a click anywhere else closes the box; a note being written is kept
		if (highlightsPopoverState !== undefined) {
			if (highlightsPopoverState.mode === "edit") {
				highlightsPopoverState.save ();
				}
			else {
				highlightsHidePopover ();
				}
			}
		});
	document.addEventListener ("keydown", function (event) {
		if ((event.key === "Escape") && (highlightsPopoverState !== undefined)) {
			highlightsHidePopover ();
			event.preventDefault (); //12/5/26 by CC -- the Escape is used, see isPanelOpen in featureApi.js
			}
		});
	window.addEventListener ("scroll", highlightsPlacePopover, {passive: true});
	window.addEventListener ("resize", highlightsPlacePopover);

	thePageElement.addEventListener ("click", function (event) {
		if ((event.button !== 0) || event.defaultPrevented || (event.target.closest ("a") !== null) || !window.getSelection ().isCollapsed) {
			return;
			}
		const theHit = highlightsHitTest (event.clientX, event.clientY);
		if (theHit !== undefined) {
			highlightsShowHighlightPopover (theHit.item.highlight.id, theHit.ixRect, false);
			}
		});
	thePageElement.addEventListener ("mousemove", function (event) { //a highlight isn't an element, so the hand that says it can be clicked is ours to show
		if ((highlightsHoverFrame === undefined) && (highlightsDrawn.items.length > 0)) {
			highlightsHoverFrame = requestAnimationFrame (function () {
				highlightsHoverFrame = undefined;
				thePageElement.classList.toggle ("highlightsOver", highlightsHitTest (event.clientX, event.clientY) !== undefined);
				});
			}
		});
	new MutationObserver (function () { //the page was drawn again, or find-in-page wrapped its matches: the ranges we held are of nodes that are gone
		highlightsRedraw (false);
		}).observe (thePageElement, {childList: true, subtree: true, characterData: true});
	});
