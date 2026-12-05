/*  library-search/renderer.js -- 12/5/26 by CC

	SEARCH EVERYTHING I'VE READ, the window's side: a box in the middle
	of the window, History > Search Everything I've Read. Type, and the
	pages in the library that have those words are listed under it, best
	first, each with its title, its site, the day it was read and a
	piece of its text around the first match. The arrows move, Return
	opens the page in this tab, Cmd-Return (Ctrl on Windows and Linux)
	in a new one. When the page is drawn it's scrolled to the first
	match, which is lit for a moment.

	The index and the searching are the app's (main.js here). What comes
	back is words from pages, which aren't ours: every piece is put in
	the window with textContent, as a node, never as HTML. The match in
	the opened page is lit with the CSS highlight registry, a range over
	the page's text, so the page's own elements aren't touched.  */

const librarySearchHighlightName = "library-search-hit"; //::highlight(library-search-hit) in style.css
const librarySearchMsTyping = 70; //the search waits this long after a key, so a word typed fast is one search
const librarySearchMsLit = 2500;

var librarySearchPalette, librarySearchInput, librarySearchList, librarySearchFooter; //the box and its parts, while it's open
var librarySearchAnswer; //what the app last answered: {query, results, ctMatches, ctPages, flLibrary}
var librarySearchIxSelected = -1;
var librarySearchSerial = 0, librarySearchTimer;
var librarySearchAgainTimer; //12/5/26 by CC -- the app is still indexing the library: the search is asked again in a moment
var librarySearchPending; //{url, query, time}: a result was opened, and its page is on the way
var librarySearchLitTimer;

function librarySearchElement (theTag, theClass, theText) {
	const theElement = document.createElement (theTag);
	if (theClass !== undefined) {
		theElement.className = theClass;
		}
	if (theText !== undefined) {
		theElement.textContent = theText;
		}
	return (theElement);
	}
function librarySearchFold (theText) { //a word as the index knows it, see foldToken in searchIndex.js
	theText = theText.toLowerCase ();
	if (/[^\x00-\x7f]/.test (theText)) {
		theText = theText.normalize ("NFKD").replace (/[̀-ͯ]/g, "");
		}
	return (theText.substr (0, 40));
	}
function librarySearchIsSlotToken (theSlot, theToken) {
	return ((theSlot.token === theToken) || (theSlot.flPrefix && theToken.startsWith (theSlot.token)));
	}
function librarySearchGetHost (theUrl) {
	try {
		return (new URL (theUrl).host);
		}
	catch (err) {
		return (String (theUrl));
		}
	}

//the match in the page that was opened

function librarySearchClearLit () {
	if (librarySearchLitTimer !== undefined) {
		clearTimeout (librarySearchLitTimer);
		librarySearchLitTimer = undefined;
		}
	if ((window.CSS !== undefined) && (CSS.highlights !== undefined)) {
		CSS.highlights.delete (librarySearchHighlightName);
		}
	}
function librarySearchFindInPage (theElement, theQuery) { //a Range over the first place the query is in the page's text, as findFirstMatch in searchIndex.js finds it: a quoted phrase, then all the words side by side, then any one of them; undefined when it isn't there
	const theTokens = []; //{token, node, start, end}, the words of the page in order, across its elements
	const theWalker = document.createTreeWalker (theElement, NodeFilter.SHOW_TEXT);
	var theNode;
	while ((theNode = theWalker.nextNode ()) !== null) {
		const re = /[\p{L}\p{N}]+/gu;
		var theMatch;
		while ((theMatch = re.exec (theNode.nodeValue)) !== null) {
			theTokens.push ({token: librarySearchFold (theMatch [0]), node: theNode, start: theMatch.index, end: theMatch.index + theMatch [0].length});
			}
		}
	function findSequence (ixFirst, ct) {
		for (var i = 0; i <= theTokens.length - ct; i++) {
			var flAll = true;
			for (var j = 0; j < ct; j++) {
				if (!librarySearchIsSlotToken (theQuery.slots [ixFirst + j], theTokens [i + j].token)) {
					flAll = false;
					break;
					}
				}
			if (flAll) {
				return (i);
				}
			}
		return (-1);
		}
	var ixFound = -1, ctFound = 1;
	for (var i = 0; (i < theQuery.phrases.length) && (ixFound === -1); i++) {
		ixFound = findSequence (theQuery.phrases [i].ixFirst, theQuery.phrases [i].ct);
		ctFound = theQuery.phrases [i].ct;
		}
	if ((ixFound === -1) && (theQuery.slots.length > 1)) {
		ixFound = findSequence (0, theQuery.slots.length);
		ctFound = theQuery.slots.length;
		}
	if (ixFound === -1) {
		ctFound = 1;
		for (var i = 0; (i < theTokens.length) && (ixFound === -1); i++) {
			const theToken = theTokens [i].token;
			if (theQuery.slots.some (function (theSlot) {
				return (librarySearchIsSlotToken (theSlot, theToken));
				})) {
				ixFound = i;
				}
			}
		}
	if (ixFound === -1) {
		return (undefined);
		}
	const theRange = document.createRange ();
	theRange.setStart (theTokens [ixFound].node, theTokens [ixFound].start);
	theRange.setEnd (theTokens [ixFound + ctFound - 1].node, theTokens [ixFound + ctFound - 1].end);
	return (theRange);
	}
function librarySearchShowHit (theElement, theQuery) { //scroll the page to the first match, a third of the way down the window, and light it for a moment
	const theRange = librarySearchFindInPage (theElement, theQuery);
	librarySearchClearLit ();
	if (theRange === undefined) {
		return (false);
		}
	function scrollToIt () {
		const theRect = theRange.getBoundingClientRect ();
		const chromeHeight = parseFloat (getComputedStyle (document.documentElement).getPropertyValue ("--chromeHeight")) || 0;
		window.scrollTo (0, Math.max (0, window.scrollY + theRect.top - chromeHeight - ((window.innerHeight - chromeHeight) / 3)));
		}
	scrollToIt ();
	if ((document.fonts !== undefined) && (document.fonts.status === "loading")) { //the lines move when a font comes in
		document.fonts.ready.then (function () {
			if (theRange.startContainer.isConnected) {
				scrollToIt ();
				}
			});
		}
	if ((window.CSS !== undefined) && (CSS.highlights !== undefined) && (window.Highlight !== undefined)) {
		CSS.highlights.set (librarySearchHighlightName, new Highlight (theRange));
		librarySearchLitTimer = setTimeout (librarySearchClearLit, librarySearchMsLit);
		}
	return (true);
	}

//the box

function librarySearchHide () {
	if (librarySearchTimer !== undefined) {
		clearTimeout (librarySearchTimer);
		librarySearchTimer = undefined;
		}
	clearTimeout (librarySearchAgainTimer);
	librarySearchSerial++; //an answer still on its way is for nobody
	if (librarySearchPalette !== undefined) {
		librarySearchPalette.remove ();
		librarySearchPalette = undefined;
		librarySearchAnswer = undefined;
		librarySearchIxSelected = -1;
		}
	}
function librarySearchAppendParts (theContainer, theParts) { //[{text, flHit}] as text nodes, the matched words in a b
	(theParts || []).forEach (function (thePart) {
		if (thePart.flHit) {
			theContainer.appendChild (librarySearchElement ("b", "bLibrarySearchHit", String (thePart.text)));
			}
		else {
			theContainer.appendChild (document.createTextNode (String (thePart.text)));
			}
		});
	}
function librarySearchSelect (ix, flScroll) {
	const theRows = librarySearchList.querySelectorAll (".divLibrarySearchRow");
	if (theRows.length === 0) {
		librarySearchIxSelected = -1;
		return;
		}
	librarySearchIxSelected = Math.max (0, Math.min (theRows.length - 1, ix));
	theRows.forEach (function (theRow, ixRow) {
		theRow.classList.toggle ("selected", ixRow === librarySearchIxSelected);
		});
	if (flScroll) {
		theRows [librarySearchIxSelected].scrollIntoView ({block: "nearest"});
		}
	}
function librarySearchOpen (ix, flNewTab) { //the result goes in the tab, or a new one; the page is scrolled to the match when it's drawn, see pageShown below
	if ((librarySearchAnswer === undefined) || (librarySearchAnswer.results [ix] === undefined)) {
		return;
		}
	const theResult = librarySearchAnswer.results [ix];
	librarySearchPending = {url: theResult.url, query: librarySearchAnswer.query, time: Date.now ()};
	librarySearchHide ();
	bonbon.loadUrl (theResult.url, {newTab: flNewTab === true});
	}
function librarySearchGetIndexingText (theAnswer) { //12/5/26 by CC -- "Indexing… 400 of 10,000 pages. " while the app is making the index of a library it has no index for, see CATCHING UP in main.js; otherwise nothing
	if ((typeof theAnswer.indexing !== "object") || (theAnswer.indexing === null)) {
		return ("");
		}
	return ("Indexing… " + Number (theAnswer.indexing.ctDone).toLocaleString () + " of " + Number (theAnswer.indexing.ctTotal).toLocaleString () + " pages. ");
	}
function librarySearchDraw () {
	const theAnswer = librarySearchAnswer;
	const theIndexingText = librarySearchGetIndexingText (theAnswer);
	const ixSelectedBefore = librarySearchIxSelected, urlSelectedBefore = ((librarySearchList.children [librarySearchIxSelected] === undefined) ? undefined : librarySearchList.children [librarySearchIxSelected].dataset.url);
	clearTimeout (librarySearchAgainTimer);
	if (theIndexingText.length > 0) {
		librarySearchAgainTimer = setTimeout (librarySearchAsk, 500);
		}
	const flTyped = librarySearchInput.value.trim ().length > 0;
	librarySearchList.textContent = "";
	librarySearchIxSelected = -1;
	if (!theAnswer.flLibrary) {
		librarySearchFooter.textContent = "The library isn't here, so there's nothing to search.";
		return;
		}
	if ((theAnswer.ctPages === 0) && (theIndexingText.length === 0)) {
		librarySearchFooter.textContent = "Nothing's in your library yet. The pages you read are kept there, and then they can be searched here.";
		return;
		}
	if (!flTyped) {
		librarySearchFooter.textContent = theIndexingText + "The words of " + theAnswer.ctPages.toLocaleString () + ((theAnswer.ctPages === 1) ? " page" : " pages") + " you've read. Put words in \"quotes\" to find them side by side.";
		return;
		}
	if (theAnswer.results.length === 0) {
		librarySearchFooter.textContent = theIndexingText + "Nothing you've read has that" + ((theIndexingText.length > 0) ? " so far." : ".");
		return;
		}
	theAnswer.results.forEach (function (theResult, ix) {
		const divRow = librarySearchElement ("div", "divLibrarySearchRow");
		divRow.dataset.url = theResult.url;
		const divTitle = librarySearchElement ("div", "divLibrarySearchTitle");
		librarySearchAppendParts (divTitle, theResult.titleParts);
		const theDate = new Date (theResult.when);
		const divFacts = librarySearchElement ("div", "divLibrarySearchFacts", librarySearchGetHost (theResult.site) + ((isNaN (theDate.getTime ())) ? "" : " · read " + theDate.toLocaleDateString (undefined, {dateStyle: "medium"})));
		const divTop = librarySearchElement ("div", "divLibrarySearchTop");
		divTop.appendChild (divTitle);
		divTop.appendChild (divFacts);
		divRow.appendChild (divTop);
		if ((theResult.snippetParts !== undefined) && (theResult.snippetParts.length > 0)) {
			const divSnippet = librarySearchElement ("div", "divLibrarySearchSnippet");
			librarySearchAppendParts (divSnippet, theResult.snippetParts);
			divRow.appendChild (divSnippet);
			}
		divRow.addEventListener ("click", function (event) {
			librarySearchOpen (ix, event.metaKey || event.ctrlKey);
			});
		divRow.addEventListener ("mousemove", function () {
			if (librarySearchIxSelected !== ix) {
				librarySearchSelect (ix, false);
				}
			});
		librarySearchList.appendChild (divRow);
		});
	if ((theIndexingText.length > 0) && (urlSelectedBefore !== undefined) && (theAnswer.results [ixSelectedBefore] !== undefined) && (theAnswer.results [ixSelectedBefore].url === urlSelectedBefore)) { //asked again by the timer, and the reader's row is where it was
		librarySearchSelect (ixSelectedBefore, false);
		}
	else {
		librarySearchSelect (0, false);
		librarySearchList.scrollTop = 0;
		}
	const ctMore = theAnswer.ctMatches - theAnswer.results.length;
	librarySearchFooter.textContent = theIndexingText + ((ctMore > 0) ? "The best " + theAnswer.results.length + " of " + theAnswer.ctMatches.toLocaleString () + " pages. " : ((theAnswer.ctMatches === 1) ? "1 page. " : theAnswer.ctMatches + " pages. ")) + "Return opens, " + ((navigator.platform.indexOf ("Mac") === 0) ? "Cmd" : "Ctrl") + "-Return in a new tab.";
	}
function librarySearchAsk () {
	const theSerial = ++librarySearchSerial;
	bonbon.invoke ("library-search.search", librarySearchInput.value).then (function (theAnswer) {
		if ((theSerial === librarySearchSerial) && (librarySearchPalette !== undefined)) { //not an answer to something typed over since
			librarySearchAnswer = theAnswer;
			librarySearchDraw ();
			}
		}, function (err) {
			if (librarySearchPalette !== undefined) {
				librarySearchFooter.textContent = "Can't search: " + err.message;
				}
			});
	}
function librarySearchShow () {
	if (librarySearchPalette !== undefined) {
		librarySearchInput.focus ();
		librarySearchInput.select ();
		return;
		}
	librarySearchPalette = librarySearchElement ("div", "divLibrarySearchPalette");
	librarySearchPalette.dataset.bonbonPanel = "library-search"; //12/5/26 by CC -- the keys are the palette's while it's up, see isPanelOpen in featureApi.js
	const divBox = librarySearchElement ("div", "divLibrarySearchBox");
	const divField = librarySearchElement ("div", "divLibrarySearchField");
	divField.appendChild (librarySearchElement ("i", "fas fa-search iLibrarySearchIcon"));
	librarySearchInput = librarySearchElement ("input", "inputLibrarySearch");
	librarySearchInput.type = "text";
	librarySearchInput.placeholder = "Search everything I've read";
	librarySearchInput.spellcheck = false;
	librarySearchInput.autocomplete = "off";
	divField.appendChild (librarySearchInput);
	librarySearchList = librarySearchElement ("div", "divLibrarySearchList");
	librarySearchFooter = librarySearchElement ("div", "divLibrarySearchFooter");
	divBox.appendChild (divField);
	divBox.appendChild (librarySearchList);
	divBox.appendChild (librarySearchFooter);
	librarySearchPalette.appendChild (divBox);
	librarySearchInput.addEventListener ("input", function () {
		if (librarySearchTimer !== undefined) {
			clearTimeout (librarySearchTimer);
			}
		librarySearchTimer = setTimeout (function () {
			librarySearchTimer = undefined;
			librarySearchAsk ();
			}, librarySearchMsTyping);
		});
	librarySearchInput.addEventListener ("keydown", function (event) {
		switch (event.key) {
			case "ArrowDown":
				event.preventDefault ();
				librarySearchSelect (librarySearchIxSelected + 1, true);
				break;
			case "ArrowUp":
				event.preventDefault ();
				librarySearchSelect (librarySearchIxSelected - 1, true);
				break;
			case "Enter":
				event.preventDefault ();
				if (librarySearchTimer !== undefined) { //Return came before the search for the last key went out: nothing's listed for what's typed
					return;
					}
				librarySearchOpen (librarySearchIxSelected, event.metaKey || event.ctrlKey);
				break;
			case "Escape":
				event.preventDefault ();
				event.stopPropagation ();
				librarySearchHide ();
				break;
			}
		});
	librarySearchPalette.addEventListener ("click", function (event) {
		if (event.target === librarySearchPalette) { //outside the box
			librarySearchHide ();
			}
		event.stopPropagation ();
		});
	document.body.appendChild (librarySearchPalette);
	librarySearchInput.focus ();
	librarySearchAsk (); //nothing typed: how many pages there are to search
	}

bonbon.addCommand ({name: "library-search.open", label: "Search Everything I've Read", accelerator: "CmdOrCtrl+K", menu: "History", flMoreMenu: true, fn: librarySearchShow});

bonbon.on ("pageLoaded", function (theInfo) { //the page a result named has arrived, in whichever tab it was opened
	if (librarySearchPending !== undefined) {
		const flThePage = (typeof theInfo.url === "string") && (theInfo.url.split ("#") [0] === librarySearchPending.url);
		if (flThePage && ((Date.now () - librarySearchPending.time) < 30000)) {
			theInfo.tab.librarySearchQuery = librarySearchPending.query;
			librarySearchPending = undefined;
			}
		else if ((Date.now () - librarySearchPending.time) >= 30000) {
			librarySearchPending = undefined;
			}
		}
	});
bonbon.on ("pageShown", function (theInfo) {
	const theQuery = theInfo.tab.librarySearchQuery;
	if ((theQuery !== undefined) && (theInfo.element !== undefined) && (theInfo.kind === "markdown")) {
		delete theInfo.tab.librarySearchQuery; //once
		if (!theInfo.flShowSource) {
			librarySearchShowHit (theInfo.element, theQuery);
			}
		}
	else {
		librarySearchClearLit (); //another page is in the window; the range went with the old one
		}
	});
bonbon.on ("pageLoadFailed", function () {
	librarySearchPending = undefined;
	});
document.addEventListener ("keydown", function (event) {
	if ((event.key === "Escape") && (librarySearchPalette !== undefined)) {
		librarySearchHide ();
		event.preventDefault (); //12/5/26 by CC -- the Escape is used, see isPanelOpen in featureApi.js
		}
	});
