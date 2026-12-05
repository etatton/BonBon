/*  reading-position -- 12/5/26 by CC

	REMEMBER WHERE I STOPPED. A long page read in two sittings opened at
	its top the second time, and the reader had to find the place again.
	Now the browser keeps it: as you scroll, and when the page, the tab
	or the window goes, where you are in the page is noted, and the next
	time the page is opened, by a link, a bookmark, a typed address or a
	tab that came back from the last run, it opens there.

	A place is kept two ways. As a fraction of the way down, which always
	means something; and as a text anchor, the first block of the page
	that's in view (which one, counting from the top, the words it starts
	with, and how far into it the top of the window is). The anchor is
	what's used when it can be found, so the place survives a window of
	another size and another stylesheet, when the same words are a
	different number of pixels down. When the page was edited and the
	block has moved, the words find it; when they're gone, the fraction
	is what's left.

	What doesn't change: a link to a place in the page (#name) goes to
	that place, back, forward and reload do what they did, and a page
	read to its end is finished and opens at the top.

	An empty new tab lists the pages you haven't finished, the newest
	first, and under them the ones you finished lately.

	The list lives in the app, see main.js; the window has all of it in
	memory, so nothing waits for an answer when a page is drawn.

	12/5/26, later, after the review. Each tab also has the place the
	reader is at in the page it shows, readingPositionPlace, with the
	stylesheet and the width it was measured in. When the page is laid
	out again in another, the words the reader was at are put back at
	the top of the window, and the scroll that does it isn't taken for
	the reader's; before, the new layout's place was kept as if the
	reader had gone there. And a scroll is measured four times a second
	at the most, not at every event.  */

const readingPositionKeyOn = "reading-position.flOn";
const readingPositionSelector = "p, h1, h2, h3, h4, h5, h6, li, pre, tr, hr, dt, dd"; //what counts as a block of the page
const readingPositionCtSecsBetweenSends = 2; //while the reader scrolls, the app is told this often
const readingPositionCtMsBetweenNotes = 250; //12/5/26 by CC -- and the place is measured this often, not at every scroll event
const readingPositionMaxUnfinished = 10, readingPositionMaxFinished = 5; //how many of each a new tab lists

var readingPositionPages = new Map (); //the page's address, without #name -> {url, title, fraction, ixBlock, snippet, blockOffset, flFinished, when}
var readingPositionToSave = new Map (), readingPositionToRemove = new Set (); //what the app hasn't been told yet
var readingPositionTimerSend;
var readingPositionTimerNote, readingPositionWidthObserver; //12/5/26 by CC
var readingPositionBlocks; //the blocks of the page in the window, found when first needed; forgotten when another page is drawn

function readingPositionIsOn () {
	return (bonbon.prefs.get (readingPositionKeyOn) !== false);
	}
function readingPositionGetKey (theUrl) { //a page is one page, whatever place in it the address names
	const ix = theUrl.indexOf ("#");
	return ((ix === -1) ? theUrl : theUrl.substr (0, ix));
	}
function readingPositionHasAnchor (theUrl) { //the address names a place in the page
	const ix = theUrl.indexOf ("#");
	return ((ix !== -1) && (ix < theUrl.length - 1));
	}
function readingPositionGetChromeHeight () {
	const theHeight = parseFloat (getComputedStyle (document.documentElement).getPropertyValue ("--chromeHeight"));
	return (isNaN (theHeight) ? 0 : theHeight);
	}
function readingPositionGetMaxScroll () {
	return (document.documentElement.scrollHeight - window.innerHeight);
	}
function readingPositionGetSnippet (theBlock) { //the words a block starts with
	return (theBlock.textContent.replace (/\s+/g, " ").trim ().substr (0, 80));
	}
function readingPositionGetBlocks (thePageElement) { //the page's blocks, top to bottom: the ones with no block inside them, so a list is its items and a quote its paragraphs
	if ((readingPositionBlocks === undefined) || (readingPositionBlocks.element !== thePageElement) || ((readingPositionBlocks.list.length > 0) && !readingPositionBlocks.list [0].isConnected)) {
		const theList = [];
		thePageElement.querySelectorAll (readingPositionSelector).forEach (function (theBlock) {
			if ((theBlock.querySelector (readingPositionSelector) === null) && (theBlock.closest (".divReadingPosition") === null)) {
				theList.push (theBlock);
				}
			});
		readingPositionBlocks = {element: thePageElement, list: theList};
		}
	return (readingPositionBlocks.list);
	}

function readingPositionFindFirstInView (theBlocks, yTop) { //12/5/26 by CC -- which block is the first whose bottom is under yTop; undefined when none is

	/*  This was a walk from the top of the page, measuring every block
		on the way: 24 ms for each scroll event near the end of a page of
		20,000 paragraphs. The blocks are in the order of the page, so
		their bottoms only go down, and halving finds the one in a dozen
		measurements. Two things can break the order and are looked
		after: a block that isn't drawn has no height and measures as
		zero, so the search steps over it; and a block beside a floated
		one can end above it, so the answer is checked against the blocks
		just before it.  */

	function isInView (ix) {
		const theRect = theBlocks [ix].getBoundingClientRect ();
		return ((theRect.height > 0) && (theRect.bottom > yTop + 1));
		}
	var ixLow = 0, ixHigh = theBlocks.length; //the answer isn't before ixLow, and it's ixHigh when it isn't before that
	while (ixLow < ixHigh) {
		const ixMiddle = Math.floor ((ixLow + ixHigh) / 2);
		var ixProbe = ixMiddle, theRect;
		while (ixProbe < ixHigh) { //the first one drawn, from the middle on
			theRect = theBlocks [ixProbe].getBoundingClientRect ();
			if (theRect.height > 0) {
				break;
				}
			ixProbe++;
			}
		if (ixProbe === ixHigh) { //none is, up to ixHigh
			ixHigh = ixMiddle;
			}
		else if (theRect.bottom > yTop + 1) {
			ixHigh = ixProbe;
			}
		else {
			ixLow = ixProbe + 1;
			}
		}
	while ((ixLow < theBlocks.length) && !isInView (ixLow)) {
		ixLow++;
		}
	if (ixLow === theBlocks.length) {
		return (undefined);
		}
	while ((ixLow > 0) && isInView (ixLow - 1)) {
		ixLow--;
		}
	return (ixLow);
	}
function readingPositionMeasure (thePageElement) { //where the window is in the page it shows; undefined when the page doesn't scroll, there's no place to keep
	const maxScroll = readingPositionGetMaxScroll ();
	if (maxScroll < 40) {
		return (undefined);
		}
	const thePosition = {
		fraction: Math.min (Math.max (window.scrollY / maxScroll, 0), 1),
		ixBlock: undefined,
		snippet: undefined,
		blockOffset: 0,
		flFinished: (maxScroll - window.scrollY) <= Math.max (24, window.innerHeight * 0.1) //the end of the page is in the window
		};
	const yTop = readingPositionGetChromeHeight (); //the page shows from under the chrome
	const theBlocks = readingPositionGetBlocks (thePageElement);
	const ixBlock = readingPositionFindFirstInView (theBlocks, yTop);
	if (ixBlock !== undefined) {
		const theRect = theBlocks [ixBlock].getBoundingClientRect ();
		thePosition.ixBlock = ixBlock;
		thePosition.snippet = readingPositionGetSnippet (theBlocks [ixBlock]);
		thePosition.blockOffset = Math.min (Math.max ((yTop - theRect.top) / theRect.height, 0), 1);
		}
	return (thePosition);
	}
function readingPositionFindBlock (theRecord, theBlocks) { //the block the reader was at: the one in that place when it starts with the same words, or else the nearest that does
	if ((theRecord.ixBlock === undefined) || (theRecord.snippet === undefined)) {
		return (undefined);
		}
	const blockThere = theBlocks [theRecord.ixBlock];
	if ((blockThere !== undefined) && (readingPositionGetSnippet (blockThere) === theRecord.snippet)) {
		return (blockThere);
		}
	if (theRecord.snippet.length === 0) { //a picture, nothing to look for
		return (undefined);
		}
	var blockFound, ctAway;
	theBlocks.forEach (function (theBlock, ix) {
		if ((readingPositionGetSnippet (theBlock) === theRecord.snippet) && ((blockFound === undefined) || (Math.abs (ix - theRecord.ixBlock) < ctAway))) {
			blockFound = theBlock;
			ctAway = Math.abs (ix - theRecord.ixBlock);
			}
		});
	return (blockFound);
	}
function readingPositionGetY (theRecord, thePageElement) { //how far down the page in the window the kept place is, as the page is laid out now
	const maxScroll = Math.max (readingPositionGetMaxScroll (), 0);
	const theBlock = readingPositionFindBlock (theRecord, readingPositionGetBlocks (thePageElement));
	var y;
	if (theBlock === undefined) {
		y = theRecord.fraction * maxScroll;
		}
	else {
		const theRect = theBlock.getBoundingClientRect ();
		y = window.scrollY + theRect.top + (theRecord.blockOffset * theRect.height) - readingPositionGetChromeHeight ();
		}
	return (Math.round (Math.min (Math.max (y, 0), maxScroll)));
	}


//12/5/26 by CC -- the place the reader is at in the page a tab shows, and the layout it was measured in

function readingPositionGetWidth (thePageElement) { //what the page's lines are broken to
	return (thePageElement.offsetWidth);
	}
function readingPositionSetPlace (theTab, thePageElement, thePosition) { //thePosition: what readingPositionMeasure said; undefined at the top of the page, which is the top in any layout
	theTab.readingPositionPlace = {
		position: thePosition,
		scrollY: window.scrollY, //where the window was then; when it's still there the place needn't be measured again
		nameStylesheet: bonbon.getStylesheetName (),
		width: readingPositionGetWidth (thePageElement)
		};
	}
function readingPositionIsLaidOutAgain (theTab, thePageElement) { //the page isn't laid out as it was when the tab's place was measured
	const thePlace = theTab.readingPositionPlace;
	return ((thePlace !== undefined) && ((thePlace.nameStylesheet !== bonbon.getStylesheetName ()) || (thePlace.width !== readingPositionGetWidth (thePageElement))));
	}
function readingPositionApplyPlace (theTab, thePageElement) { //the page was laid out again: the words the reader was at go back to the top of the window

	/*  The reader didn't move, the page did. So where the window ends up
		is where the page was put, readingPositionYShown, and the scroll
		event that follows isn't the reader's. The place itself stays as
		it was measured, only the layout it goes with changes: measured
		again in each layout it would creep, a pixel or a paragraph's
		margin at a time, and after a few stylesheets the reader would
		be a line or two from where they were.  */

	const thePlace = theTab.readingPositionPlace;
	if (thePlace === undefined) {
		return;
		}
	if (thePlace.position !== undefined) {
		window.scrollTo (0, readingPositionGetY (thePlace.position, thePageElement));
		theTab.scrollY = window.scrollY;
		}
	theTab.readingPositionYShown = window.scrollY;
	thePlace.scrollY = window.scrollY;
	thePlace.nameStylesheet = bonbon.getStylesheetName ();
	thePlace.width = readingPositionGetWidth (thePageElement);
	}
function readingPositionReanchor () { //another stylesheet is in, with its fonts
	const theTab = bonbon.currentTab ();
	if ((theTab === undefined) || !readingPositionIsOn ()) {
		return;
		}
	const theInfo = bonbon.getPageInfo (theTab);
	if (readingPositionIsReadable (theInfo) && readingPositionIsLaidOutAgain (theTab, theInfo.element)) {
		readingPositionApplyPlace (theTab, theInfo.element);
		}
	}
function readingPositionWatchWidth (thePageElement) { //the page's column is another width: the window was made wider or narrower, or the sidebar came or went

	/*  A ResizeObserver is told after the page is laid out in the new
		width and before it's painted, so the words are back at the top
		of the window in the same frame, at every step of a window being
		dragged narrower. A change of height is the page's pictures
		arriving, and nothing to do with this. While the stylesheet is
		changing it's left to stylesheetChanged, when the fonts are in.  */

	if (readingPositionWidthObserver !== undefined) {
		return;
		}
	readingPositionWidthObserver = new ResizeObserver (function () {
		const theTab = bonbon.currentTab ();
		if ((theTab === undefined) || !readingPositionIsOn ()) {
			return;
			}
		const theInfo = bonbon.getPageInfo (theTab);
		const thePlace = theTab.readingPositionPlace;
		if (readingPositionIsReadable (theInfo) && (thePlace !== undefined) && (thePlace.nameStylesheet === bonbon.getStylesheetName ()) && (thePlace.width !== readingPositionGetWidth (theInfo.element))) {
			readingPositionApplyPlace (theTab, theInfo.element);
			}
		});
	readingPositionWidthObserver.observe (thePageElement);
	}

function readingPositionSend (flNow) { //tell the app what changed; flNow: it writes the file before anything else
	if (readingPositionTimerSend !== undefined) {
		clearTimeout (readingPositionTimerSend);
		readingPositionTimerSend = undefined;
		}
	if ((readingPositionToSave.size === 0) && (readingPositionToRemove.size === 0) && (flNow !== true)) {
		return;
		}
	const theChanges = {save: Array.from (readingPositionToSave.values ()), remove: Array.from (readingPositionToRemove)};
	readingPositionToSave = new Map ();
	readingPositionToRemove = new Set ();
	bonbon.invoke ("reading-position.update", theChanges, flNow === true).catch (function (err) {
		console.log ("reading-position: " + err.message);
		});
	}
function readingPositionSendSoon () {
	if (readingPositionTimerSend === undefined) {
		readingPositionTimerSend = setTimeout (readingPositionSend, readingPositionCtSecsBetweenSends * 1000);
		}
	}
function readingPositionSave (theRecord) {
	readingPositionPages.set (theRecord.url, theRecord);
	readingPositionToSave.set (theRecord.url, theRecord);
	readingPositionToRemove.delete (theRecord.url);
	readingPositionSendSoon ();
	}
function readingPositionRemove (theUrl) {
	if (readingPositionPages.delete (theUrl)) {
		readingPositionToSave.delete (theUrl);
		readingPositionToRemove.add (theUrl);
		readingPositionSendSoon ();
		}
	}

function readingPositionIsReadable (theInfo) { //a Markdown page, drawn as a page, in the window
	return ((theInfo.kind === "markdown") && (theInfo.element !== undefined) && !theInfo.flShowSource);
	}
function readingPositionNote (theInfo) { //the place the window is at becomes the page's place

	/*  Only when the reader moved in the page since it was drawn. A page
		that was opened and left alone keeps the place it had; that's how
		back and reload, which open a page at its top, don't lose it.
		A page that reached its end stays finished while it's open, so
		scrolling back up a little to read the last lines again doesn't
		make it unfinished. And a reader back at the very top has no
		place in the page: it comes off the list, unless it was finished.  */

	const theTab = theInfo.tab;
	theTab.readingPositionFlToNote = false; //12/5/26 by CC
	if (!readingPositionIsOn () || !readingPositionIsReadable (theInfo) || (theTab.readingPositionFlTouched !== true)) {
		return (false); //12/5/26 by CC -- false: there was nothing to measure, see readingPositionNoteSoon
		}
	if (readingPositionIsLaidOutAgain (theTab, theInfo.element)) { //12/5/26 by CC -- the page is on its way to another stylesheet or width, and where the window is now isn't where the reader went; see readingPositionApplyPlace
		return (false);
		}
	var thePosition;
	if ((theTab.readingPositionPlace !== undefined) && (theTab.readingPositionPlace.position !== undefined) && (theTab.readingPositionPlace.scrollY === window.scrollY)) { //12/5/26 by CC -- the window is where the tab's place was measured or put, and that's the place
		thePosition = Object.assign ({}, theTab.readingPositionPlace.position);
		}
	else {
		thePosition = readingPositionMeasure (theInfo.element);
		readingPositionSetPlace (theTab, theInfo.element, thePosition); //12/5/26 by CC
		}
	if (thePosition === undefined) {
		return (true);
		}
	const theUrl = readingPositionGetKey (theInfo.url);
	const recordBefore = readingPositionPages.get (theUrl);
	if (thePosition.flFinished) {
		theTab.readingPositionFlFinished = true;
		}
	else if (theTab.readingPositionFlFinished === true) {
		thePosition.flFinished = true;
		}
	if ((recordBefore !== undefined) && (recordBefore.flFinished === thePosition.flFinished) && (recordBefore.ixBlock === thePosition.ixBlock) && (recordBefore.snippet === thePosition.snippet) && (Math.abs (readingPositionGetY (recordBefore, theInfo.element) - window.scrollY) <= 2)) {

		/*  12/5/26 by CC -- The reader is where the list already says. A
			tab that came back to the front scrolls to where it was, and
			that was kept again with the time it is now: a page nobody
			had read a line of went to the top of Continue reading, and
			positions.json was written, at every switch.  */

		return (true);
		}
	if (!thePosition.flFinished && (thePosition.fraction < 0.01)) {
		if ((recordBefore !== undefined) && !recordBefore.flFinished) {
			readingPositionRemove (theUrl);
			}
		return (true);
		}
	readingPositionSave ({
		url: theUrl,
		title: theInfo.title,
		fraction: thePosition.fraction,
		ixBlock: thePosition.ixBlock,
		snippet: thePosition.snippet,
		blockOffset: thePosition.blockOffset,
		flFinished: thePosition.flFinished,
		when: new Date ().toISOString ()
		});
	return (true);
	}

function readingPositionNoteSoon (theTab) { //12/5/26 by CC -- the reader is scrolling: measure where they are now, and then every so often while it goes on

	/*  Measuring at every scroll event, sixty a second, is what made a
		very long page stutter. The first event of a run is measured at
		once, so a page just scrolled is on the list if the next thing
		the reader does is open a new tab; the ones after it wait for the
		timer, which measures once for all of them, and once more after
		the reader stops. A scroll that's the page being put where it
		opens isn't measured, and doesn't start the wait. It's the tab in
		front then that's noted, when
		it's one that was scrolled: a tab that went behind in the
		meantime is noted when it comes back, see pageShown, and one
		that's going to another page was noted on its way out.  */

	theTab.readingPositionFlToNote = true;
	if ((readingPositionTimerNote === undefined) && readingPositionNote (bonbon.getPageInfo (theTab))) {
		readingPositionTimerNote = setTimeout (function () {
			readingPositionTimerNote = undefined;
			const tabNow = bonbon.currentTab ();
			if ((tabNow !== undefined) && (tabNow.readingPositionFlToNote === true)) {
				readingPositionNoteSoon (tabNow);
				}
			}, readingPositionCtMsBetweenNotes);
		}
	}
function readingPositionFindHasMatch (thePageElement) { //12/5/26 by CC -- the find bar is open and the shell has just scrolled the page to the first match
	return (thePageElement.querySelector ("mark.markFind.current") !== null);
	}

function readingPositionRestore (theTab, theRecord, thePageElement) { //the page was just put in the window, at its top: move to where the reader stopped, before it's painted
	const y = readingPositionGetY (theRecord, thePageElement);
	window.scrollTo (0, y);
	theTab.scrollY = window.scrollY;
	const yRestored = window.scrollY, ctShown = theTab.readingPositionCtShown;
	document.fonts.ready.then (function () { //the stylesheet's fonts came in after the page was laid out, and the place is somewhere else now; the column is blank until they're in, see showWhenFontsReady in index.js
		const theInfo = bonbon.getPageInfo (theTab);
		if (theInfo.flCurrent && (theInfo.element === thePageElement) && (theTab.readingPositionCtShown === ctShown) && (window.scrollY === yRestored)) { //the same page, and the reader hasn't moved
			const yNow = readingPositionGetY (theRecord, thePageElement);
			if (yNow !== yRestored) {
				window.scrollTo (0, yNow);
				theTab.scrollY = window.scrollY;
				theTab.readingPositionYShown = window.scrollY;
				}
			}
		});
	theRecord.when = new Date ().toISOString (); //opened again: it goes to the top of the list
	readingPositionSave (theRecord);
	}

//the list in a new tab

function readingPositionGetSite (theUrl) { //"example.com", or "On this computer" for a file
	try {
		const urlParsed = new URL (theUrl);
		return ((urlParsed.protocol === "file:") ? "On this computer" : urlParsed.host);
		}
	catch (err) {
		return ("");
		}
	}
function readingPositionGetLists () { //{unfinished, finished}, each newest first
	const theRecords = Array.from (readingPositionPages.values ()).sort (function (a, b) {
		return ((a.when < b.when) ? 1 : ((a.when > b.when) ? -1 : 0));
		});
	return ({
		unfinished: theRecords.filter (function (theRecord) {
			return (!theRecord.flFinished);
			}).slice (0, readingPositionMaxUnfinished),
		finished: theRecords.filter (function (theRecord) {
			return (theRecord.flFinished);
			}).slice (0, readingPositionMaxFinished)
		});
	}
function readingPositionDrawList (thePageElement) { //in an empty tab: Continue reading, and Recently finished

	/*  Every word here that came from a page, a title or an address, goes
		in as text, never as HTML. An address is only made a link when
		it's one the browser opens, http, https or a file.  */

	thePageElement.querySelectorAll (".divReadingPosition").forEach (function (theElement) {
		theElement.remove ();
		});
	if (!readingPositionIsOn ()) {
		return;
		}
	const theLists = readingPositionGetLists ();
	if ((theLists.unfinished.length === 0) && (theLists.finished.length === 0)) {
		return;
		}
	const divReadingPosition = document.createElement ("div");
	divReadingPosition.className = "divReadingPosition";
	function addGroup (theHeading, theRecords, flProgress) {
		if (theRecords.length === 0) {
			return;
			}
		const divGroup = document.createElement ("div");
		divGroup.className = "divReadingPositionGroup";
		const divHeading = document.createElement ("div");
		divHeading.className = "divReadingPositionHeading";
		divHeading.textContent = theHeading;
		divGroup.appendChild (divHeading);
		theRecords.forEach (function (theRecord) {
			const divItem = document.createElement ("div");
			divItem.className = "divReadingPositionItem";
			divItem.dataset.url = theRecord.url;
			const divText = document.createElement ("div");
			divText.className = "divReadingPositionText";
			const aTitle = document.createElement ("a");
			aTitle.className = "aReadingPositionTitle";
			aTitle.textContent = ((theRecord.title === undefined) || (theRecord.title.length === 0)) ? theRecord.url : theRecord.title;
			if (/^(https?|file):/i.test (theRecord.url)) {
				aTitle.href = theRecord.url;
				}
			divText.appendChild (aTitle);
			const divMeta = document.createElement ("div");
			divMeta.className = "divReadingPositionMeta";
			const divSite = document.createElement ("div");
			divSite.className = "divReadingPositionSite";
			divSite.textContent = readingPositionGetSite (theRecord.url);
			divMeta.appendChild (divSite);
			if (flProgress) {
				const ctPercent = Math.min (99, Math.max (1, Math.round (theRecord.fraction * 100))); //a page on this list was started and wasn't finished
				const divBar = document.createElement ("div");
				divBar.className = "divReadingPositionBar";
				const divBarFill = document.createElement ("div");
				divBarFill.className = "divReadingPositionBarFill";
				divBarFill.style.width = ctPercent + "%";
				divBar.appendChild (divBarFill);
				divMeta.appendChild (divBar);
				const divPercent = document.createElement ("div");
				divPercent.className = "divReadingPositionPercent";
				divPercent.textContent = ctPercent + "% read";
				divMeta.appendChild (divPercent);
				}
			divText.appendChild (divMeta);
			divItem.appendChild (divText);
			const buttonRemove = document.createElement ("button"); //12/5/26 by CC -- a button, it was an i: Tab gets to it, Return and the space bar press it, and a screen reader says what it is
			buttonRemove.type = "button";
			buttonRemove.className = "buttonReadingPositionRemove";
			buttonRemove.title = "Remove from this list";
			buttonRemove.setAttribute ("aria-label", "Remove " + aTitle.textContent + " from this list");
			const iRemove = document.createElement ("i");
			iRemove.className = "fas fa-times";
			iRemove.setAttribute ("aria-hidden", "true");
			buttonRemove.appendChild (iRemove);
			buttonRemove.addEventListener ("click", function (event) {
				event.preventDefault ();
				event.stopPropagation ();
				const ixButton = Array.from (thePageElement.querySelectorAll (".buttonReadingPositionRemove")).indexOf (buttonRemove);
				readingPositionRemove (theRecord.url);
				readingPositionSend (true);
				readingPositionDrawList (thePageElement);
				const theButtons = thePageElement.querySelectorAll (".buttonReadingPositionRemove"); //the list was drawn again and the button is gone: the one that's where it was has the keyboard now
				if (theButtons.length > 0) {
					theButtons [Math.min (ixButton, theButtons.length - 1)].focus ();
					}
				});
			divItem.appendChild (buttonRemove);
			divGroup.appendChild (divItem);
			});
		divReadingPosition.appendChild (divGroup);
		}
	addGroup ("Continue reading", theLists.unfinished, true);
	addGroup ("Recently finished", theLists.finished, false);
	thePageElement.appendChild (divReadingPosition);
	bonbon.wireLinks (divReadingPosition);
	}
function readingPositionRedrawList () { //the list changed, or the pref did: when an empty tab is in the window, it shows it
	if (bonbon.currentTab () !== undefined) {
		const theInfo = bonbon.getPageInfo ();
		if ((theInfo.kind === "empty") && (theInfo.element !== undefined)) {
			readingPositionDrawList (theInfo.element);
			}
		}
	}

//Preferences

function readingPositionClear () { //Clear reading positions
	readingPositionPages = new Map ();
	readingPositionToSave = new Map ();
	readingPositionToRemove = new Set ();
	bonbon.getTabs ().forEach (function (theTab) { //and no page that's open is waiting to go to a place
		theTab.readingPositionPending = undefined;
		});
	readingPositionRedrawList ();
	return (bonbon.invoke ("reading-position.clear"));
	}
function readingPositionGetCountText () {
	const ct = readingPositionPages.size;
	return ((ct === 0) ? "No page's place is kept right now." : ((ct === 1) ? "Forget where you stopped in the one page that's kept." : "Forget where you stopped in all " + ct + " pages."));
	}
function readingPositionAddClearRow (divPrefsPanel) {

	/*  The Preferences panel draws a checkbox, a menu, a slider or a text
		box for a preference, and this is none of those, it's something
		to do. So the row is added here, under the feature's checkbox, in
		the panel's own classes, each time the panel fills itself.  */

	const divPrefOn = Array.from (divPrefsPanel.querySelectorAll (".divPref")).find (function (divPref) {
		return (divPref.dataset.key === readingPositionKeyOn);
		});
	if ((divPrefOn === undefined) || (divPrefsPanel.querySelector (".divReadingPositionClear") !== null)) {
		return;
		}
	const divPref = document.createElement ("div");
	divPref.className = "divPref divReadingPositionClear";
	const divPrefText = document.createElement ("div");
	divPrefText.className = "divPrefText";
	const labelPref = document.createElement ("label");
	labelPref.className = "labelPref";
	labelPref.textContent = "Clear reading positions";
	const divPrefDescription = document.createElement ("div");
	divPrefDescription.className = "divPrefDescription";
	divPrefDescription.textContent = readingPositionGetCountText ();
	divPrefText.appendChild (labelPref);
	divPrefText.appendChild (divPrefDescription);
	const divPrefControl = document.createElement ("div");
	divPrefControl.className = "divPrefControl";
	const buttonClear = document.createElement ("button");
	buttonClear.type = "button";
	buttonClear.className = "buttonReadingPositionClear";
	buttonClear.textContent = "Clear";
	buttonClear.disabled = readingPositionPages.size === 0;
	buttonClear.addEventListener ("click", function () {
		readingPositionClear ();
		divPrefDescription.textContent = readingPositionGetCountText ();
		buttonClear.disabled = true;
		});
	divPrefControl.appendChild (buttonClear);
	divPref.appendChild (divPrefText);
	divPref.appendChild (divPrefControl);
	divPrefOn.parentNode.insertBefore (divPref, divPrefOn.nextSibling);
	}
function readingPositionWatchPreferences () { //the panel is added to the body when it opens, and its body is filled again when a pref changes
	new MutationObserver (function (theMutations) {
		theMutations.forEach (function (theMutation) {
			theMutation.addedNodes.forEach (function (theNode) {
				if ((theNode.nodeType === Node.ELEMENT_NODE) && theNode.classList.contains ("divPrefsPanel")) {
					readingPositionAddClearRow (theNode);
					const divPrefsBody = theNode.querySelector (".divPrefsBody");
					if (divPrefsBody !== null) {
						new MutationObserver (function () { //it goes with the panel
							readingPositionAddClearRow (theNode);
							}).observe (divPrefsBody, {childList: true});
						}
					}
				});
			});
		}).observe (document.body, {childList: true});
	}

//what the shell tells us

bonbon.addPreference ({section: "Reading position", key: readingPositionKeyOn, label: "Remember where I stopped reading", description: "A page opens where you left it, and a new tab lists the pages you haven't finished.", type: "checkbox", default: true});

bonbon.on ("pageLoaded", function (theInfo) { //a page arrived in a tab, and isn't drawn yet: decide whether it opens where the reader stopped

	/*  flFromHistory is back, forward and reload, which open the page at
		its top as they did, and also a tab that came back from the last
		run, which opens where the reader was. That one is the first page
		the tab has had.  */

	const theTab = theInfo.tab;
	const flFirstPage = theTab.readingPositionFlHadPage !== true;
	theTab.readingPositionFlHadPage = true;
	theTab.readingPositionPending = undefined;
	if (theInfo.flKeepPlace) { //the site rebuilt the page and it's back where it was; the reader's still reading it
		return;
		}
	theTab.readingPositionFlTouched = false;
	theTab.readingPositionFlFinished = false;
	theTab.readingPositionYShown = undefined;
	theTab.readingPositionPlace = undefined; //12/5/26 by CC
	theTab.readingPositionFlToNote = false;
	if (theInfo.flCurrent && (readingPositionTimerNote !== undefined)) { //the wait was the page before's; the first scroll in this one is measured at once
		clearTimeout (readingPositionTimerNote);
		readingPositionTimerNote = undefined;
		}
	if (!readingPositionIsOn () || (theInfo.kind !== "markdown") || readingPositionHasAnchor (theInfo.url)) {
		return;
		}
	if (theInfo.flFromHistory && !flFirstPage) {
		return;
		}
	const theRecord = readingPositionPages.get (readingPositionGetKey (theInfo.url));
	if ((theRecord !== undefined) && !theRecord.flFinished) {
		theTab.readingPositionPending = theRecord;
		}
	});
bonbon.on ("pageShown", function (theInfo) {
	const theTab = theInfo.tab;
	readingPositionBlocks = undefined;
	if ((theInfo.kind === "empty") && (theInfo.element !== undefined)) {
		readingPositionDrawList (theInfo.element);
		return;
		}
	if ((theInfo.kind !== "markdown") || (theInfo.element === undefined)) {
		return;
		}
	const theRecord = theTab.readingPositionPending;
	theTab.readingPositionPending = undefined;
	theTab.readingPositionCtShown = ((theTab.readingPositionCtShown === undefined) ? 0 : theTab.readingPositionCtShown) + 1; //the page element is filled again each time it's shown; this tells one drawing from the next
	readingPositionWatchWidth (theInfo.element); //12/5/26 by CC -- the shell has one page element, filled again for each page
	const flFound = readingPositionFindHasMatch (theInfo.element);
	if ((theRecord !== undefined) && !theInfo.flShowSource && readingPositionIsOn () && !flFound) { //12/5/26 by CC -- not when the find bar is open and what's looked for is in the page: the shell has gone to the first match and says so in the bar, and going to the kept place took the reader away from it
		readingPositionRestore (theTab, theRecord, theInfo.element);
		}
	theTab.readingPositionYShown = window.scrollY; //where the page was put; from here on a scroll is the reader's
	if (theInfo.flShowSource || !readingPositionIsOn ()) {
		return;
		}

	/*  12/5/26 by CC -- The tab's place. A tab that was behind while the
		stylesheet or the window changed comes back at the number of
		pixels it was at, which is other words now: it goes to its words.
		Then where the window is is the place, measured, unless it's the
		top. And a tab that went behind before its last scroll was noted
		is noted now, it's where it was.  */

	if (!flFound && readingPositionIsLaidOutAgain (theTab, theInfo.element)) {
		readingPositionApplyPlace (theTab, theInfo.element);
		}
	if (theTab.readingPositionFlToNote === true) {
		readingPositionNote (theInfo);
		}
	else if ((theTab.readingPositionPlace === undefined) || (theTab.readingPositionPlace.scrollY !== window.scrollY)) {
		readingPositionSetPlace (theTab, theInfo.element, (window.scrollY === 0) ? undefined : readingPositionMeasure (theInfo.element));
		}
	});
bonbon.on ("stylesheetChanged", readingPositionReanchor); //12/5/26 by CC -- the page is in the new stylesheet, with its fonts, and is about to fade in
bonbon.on ("zoom.sizeChanged", function () { //12/5/26 by CC -- the reader changed the size of the text, and the zoom feature held the page where their fingers are

	/*  The column is another width, and readingPositionWatchWidth would
		put the words that were at the top of the window back at the
		top; the text under the fingers, which zoom keeps still, would
		jump. So where the window is now is the place, measured in this
		layout, and the observer finds nothing changed.  */

	const theTab = bonbon.currentTab ();
	if ((theTab === undefined) || (theTab.readingPositionPlace === undefined) || !readingPositionIsOn ()) {
		return;
		}
	const theInfo = bonbon.getPageInfo (theTab);
	if (readingPositionIsReadable (theInfo)) {
		readingPositionSetPlace (theTab, theInfo.element, (window.scrollY === 0) ? undefined : readingPositionMeasure (theInfo.element));
		}
	});
bonbon.on ("pageWillUnload", function (theInfo) { //the tab is going to another page, or closing
	if (theInfo.flCurrent) {
		readingPositionNote (theInfo);
		}
	if (theInfo.urlNext === undefined) {
		readingPositionSend (true);
		}
	});
bonbon.on ("windowWillClose", function (theData) {
	if (theData.tab !== undefined) {
		readingPositionNote (bonbon.getPageInfo (theData.tab));
		}
	readingPositionSend (true);
	});
bonbon.prefs.onChange (function (theKey) {
	if (theKey === readingPositionKeyOn) {
		readingPositionRedrawList ();
		}
	});

window.addEventListener ("scroll", function () { //the reader moved in the page: note where, and tell the app every couple of seconds
	const theTab = bonbon.currentTab ();
	if ((theTab === undefined) || (theTab.readingPositionYShown === undefined) || !readingPositionIsOn ()) {
		return;
		}
	const theInfo = bonbon.getPageInfo (theTab);
	if (!readingPositionIsReadable (theInfo)) {
		return;
		}
	const thePlace = theTab.readingPositionPlace;
	if (thePlace !== undefined) { //12/5/26 by CC -- a page being laid out again scrolls too, and that isn't the reader

		/*  Another stylesheet makes every line another height, and the
			browser moves the window to keep up, or doesn't. Either way
			the reader hasn't gone anywhere. While the stylesheet is
			changing (its name changes at the click, before the page
			fades out) the scrolls are let go by, and stylesheetChanged
			puts the place back. When it's the width, the observer
			puts it back later in this frame, see
			readingPositionWatchWidth; it's done here too, so a scroll
			is never ignored for longer than that.  */

		if (thePlace.nameStylesheet !== bonbon.getStylesheetName ()) {
			return;
			}
		if (thePlace.width !== readingPositionGetWidth (theInfo.element)) {
			readingPositionApplyPlace (theTab, theInfo.element);
			return;
			}
		}
	if (window.scrollY !== theTab.readingPositionYShown) { //not the scroll that put the page where it opens
		theTab.readingPositionFlTouched = true;
		}
	readingPositionNoteSoon (theTab); //12/5/26 by CC -- it was readingPositionNote, at every event
	}, {passive: true});

readingPositionWatchPreferences ();
bonbon.invoke ("reading-position.load").then (function (theRecords) { //asked for before the first page is, so it's here before one arrives
	theRecords.forEach (function (theRecord) {
		if (!readingPositionPages.has (theRecord.url)) {
			readingPositionPages.set (theRecord.url, theRecord);
			}
		});
	readingPositionRedrawList ();
	}).catch (function (err) {
		console.log ("reading-position: " + err.message);
		});
