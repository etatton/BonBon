/*  toc-tree -- 12/5/26 by CC -- the site's table of contents as an outline in the sidebar

	A site's /.well-known/toc.opml is an outline, and the app already
	has it, parsed, on every tab (tab.toc), with the include nodes
	filled in. The arrows step through it and the calendar reads its
	years, months and days; this panel shows the outline itself, the
	way an outliner would: wedges that open and close, the page you're
	on marked, the lines above it opened, the arrow keys.

	It's off until the reader turns it on (View menu, Table of
	Contents, or the Preferences panel): Dave's judgment on 10/17 was
	that an outline beside the text takes attention from the text, so
	it's there when it's asked for and not before.

	What keeps it fast with a big outline: a line's children are only
	made into elements when the line is opened, and taken out again
	when it's closed, so the window holds what you can see. The
	outline is walked once per site to number the lines and find the
	pages (tocTreeGetIndex), which is quick, there are no elements in
	it. A line with hundreds of children shows them a few hundred at
	a time. The filter looks in that index, not in the window.

	Everything in the outline came from the network: its text goes in
	with textContent, its addresses through URL, and only http, https
	and file addresses become links.  */

const tocTreeKeyOn = "toc-tree.flOn", tocTreeKeyExpanded = "toc-tree.expanded"; //the prefs: on or off; and, per site, the lines the reader opened
const tocTreeMaxMatches = 200; //the filter shows this many lines that match, and says how many more there are
const tocTreeCtChunk = 300; //a line's children are drawn this many at a time
const tocTreeMaxRemembered = 500; //the open lines remembered per site, the newest

var tocTreeIndexes = new WeakMap (); //a parsed outline -> its index, see tocTreeGetIndex
var tocTreeSites = {}; //origin -> what's remembered while the app runs: {filter, scrollTop, urlRevealed, hidden, idCursor}
var tocTreeView; //what's in the window now, see tocTreeRender
var tocTreeWhenRefocus = 0; //when Return was pressed on a line: the panel is drawn again with the new page, and the tree gets the keyboard back

function tocTreeGetOrigin (theUrl) {
	try {
		const theOrigin = new URL (theUrl).origin;
		return ((theOrigin === "null") ? undefined : theOrigin);
		}
	catch (err) {
		return (undefined);
		}
	}
function tocTreeWithoutHash (theUrl) {
	const ix = theUrl.indexOf ("#");
	return ((ix === -1) ? theUrl : theUrl.substr (0, ix));
	}
function tocTreeGetText (theNode) { //a line's words. An outliner's text can have HTML in it, a link or bold; the tags come off, it's shown as text
	var theText = (typeof theNode.text === "string") ? theNode.text : "";
	if ((theText.indexOf ("<") !== -1) || (theText.indexOf ("&") !== -1)) { //12/5/26 by CC -- read as HTML by a parser that runs nothing and loads nothing, so AT&amp;T is AT&T and "a < b > c" keeps its b; it was a regex that left the entities and cut the b. Only for a line with a < or an & in it, most have neither
		const theBody = new DOMParser ().parseFromString (theText, "text/html").body;
		theText = (theBody === null) ? "" : theBody.textContent;
		}
	theText = theText.trim ();
	if ((theText.length === 0) && (typeof theNode.name === "string")) {
		theText = theNode.name;
		}
	return (theText);
	}
function tocTreeGetIndex (theOutline, theOrigin) { //the outline as a tree of items, made once: {roots, items, byUrl}

	/*  An item is {node, parent, kids, depth, id, text, textLower, url}.
		The id is the line's path, the names of the lines above it and
		its own (the name attribute, or else the text), so it's the same
		line tomorrow when a day has been added above it; that's what
		the open lines are remembered by. The url is whole, without a
		hash, and only there for an address a tab can open. An include
		node is a folder with its own outline under it; its url is the
		address of that outline, not of a page, so it gets none, and
		what's relative under it is relative to its folder.  */

	var theIndex = tocTreeIndexes.get (theOutline);
	if (theIndex !== undefined) {
		return (theIndex);
		}
	theIndex = {roots: [], items: [], byUrl: new Map ()};
	function addKids (theSubs, theParent, urlBase) {
		const theKids = [], idsUsed = Object.create (null);
		if (!Array.isArray (theSubs)) {
			return (theKids);
			}
		theSubs.forEach (function (theNode) {
			if ((theNode === null) || (typeof theNode !== "object")) {
				return;
				}
			const theText = tocTreeGetText (theNode);
			var theName = encodeURIComponent ((typeof theNode.name === "string") ? theNode.name : theText);
			if (theName in idsUsed) { //two lines with one name under one parent: the second is name~2
				idsUsed [theName]++;
				theName += "~" + idsUsed [theName];
				}
			else {
				idsUsed [theName] = 1;
				}
			const theItem = {
				node: theNode,
				parent: theParent,
				depth: (theParent === undefined) ? 0 : theParent.depth + 1,
				id: ((theParent === undefined) ? "" : theParent.id + "/") + theName,
				text: theText,
				textLower: theText.toLowerCase (),
				url: undefined
				};
			var urlKidsBase = urlBase;
			if (typeof theNode.url === "string") {
				if (theNode.type === "include") {
					const ixWellKnown = theNode.url.lastIndexOf ("/.well-known/");
					if (ixWellKnown !== -1) {
						try {
							urlKidsBase = new URL (theNode.url.substr (0, ixWellKnown + 1), urlBase).href;
							}
						catch (err) {
							}
						}
					}
				else {
					try {
						const theUrl = new URL (theNode.url, urlBase);
						if ((theUrl.protocol === "http:") || (theUrl.protocol === "https:") || (theUrl.protocol === "file:")) {
							theItem.url = tocTreeWithoutHash (theUrl.href);
							if (!theIndex.byUrl.has (theItem.url)) {
								theIndex.byUrl.set (theItem.url, theItem);
								}
							}
						}
					catch (err) {
						}
					}
				}
			theIndex.items.push (theItem);
			theKids.push (theItem);
			theItem.kids = addKids (theNode.subs, theItem, urlKidsBase);
			});
		return (theKids);
		}
	try {
		theIndex.roots = addKids (theOutline.opml.body.subs, undefined, theOrigin + "/");
		}
	catch (err) { //not the shape of an outline: no lines
		}
	tocTreeIndexes.set (theOutline, theIndex);
	return (theIndex);
	}
function tocTreeGetSite (theOrigin) {
	if (tocTreeSites [theOrigin] === undefined) {
		tocTreeSites [theOrigin] = {filter: "", scrollTop: 0, urlRevealed: undefined, hidden: new Set (), idCursor: undefined};
		}
	return (tocTreeSites [theOrigin]);
	}
function tocTreeGetExpanded (theUrl) { //the lines the reader opened on this site, from the prefs
	const theList = bonbon.prefs.getForSite (theUrl, tocTreeKeyExpanded, []);
	const theSet = new Set ();
	if (Array.isArray (theList)) {
		theList.forEach (function (theId) {
			if (typeof theId === "string") {
				theSet.add (theId);
				}
			});
		}
	return (theSet);
	}
function tocTreeSaveExpanded () {
	var theList = Array.from (tocTreeView.expanded);
	if (theList.length > tocTreeMaxRemembered) {
		theList = theList.slice (theList.length - tocTreeMaxRemembered);
		}
	bonbon.prefs.setForSite (tocTreeView.url, tocTreeKeyExpanded, (theList.length === 0) ? undefined : theList);
	}
function tocTreeFindCurrent (theIndex, theTab) { //the line for the page in the tab, or undefined
	if (theTab.url === undefined) {
		return (undefined);
		}
	var theItem = theIndex.byUrl.get (tocTreeWithoutHash (theTab.url));
	if ((theItem === undefined) && (typeof theTab.urlContentLocation === "string")) { //a folder's address and its readme are one page, as the arrows have it
		theItem = theIndex.byUrl.get (tocTreeWithoutHash (theTab.urlContentLocation));
		}
	return (theItem);
	}

function tocTreeIsFiltering () {
	return (tocTreeView.shown !== undefined);
	}
function tocTreeIsExpanded (theItem) {
	const theView = tocTreeView;
	if (theItem.kids.length === 0) {
		return (false);
		}
	if (tocTreeIsFiltering ()) { //a line that leads to a match is open, the others closed, until the reader says otherwise
		return ((theView.leading.has (theItem)) ? !theView.filterClosed.has (theItem.id) : theView.filterOpened.has (theItem.id));
		}
	if (theView.site.hidden.has (theItem.id)) {
		return (false);
		}
	return (theView.expanded.has (theItem.id) || theView.revealed.has (theItem.id));
	}
function tocTreeGetKidsToShow (theItem) { //the children to draw under a line; with a filter, under a line that leads to matches, only those on the way to one
	const theKids = (theItem === undefined) ? tocTreeView.index.roots : theItem.kids;
	if (tocTreeIsFiltering () && ((theItem === undefined) || tocTreeView.leading.has (theItem))) {
		return (theKids.filter (function (theKid) {
			return (tocTreeView.shown.has (theKid));
			}));
		}
	return (theKids);
	}
function tocTreeDrawKids (divKids, theKids, ixStart, ixMustShow) { //add a line's children to its container, a chunk of them, and a "more" line when there are more
	var ixEnd = Math.min (theKids.length, ixStart + tocTreeCtChunk);
	if ((ixMustShow !== undefined) && (ixMustShow >= ixEnd)) { //the page you're on is further down: draw as far as it
		ixEnd = Math.min (theKids.length, ixMustShow + 1 + (tocTreeCtChunk / 2));
		}
	for (var ix = ixStart; ix < ixEnd; ix++) {
		divKids.appendChild (tocTreeMakeNode (theKids [ix]));
		}
	if (ixEnd < theKids.length) {
		const ctLeft = theKids.length - ixEnd;
		const divMore = document.createElement ("div");
		divMore.className = "tocTreeRow tocTreeMore";
		divMore.style.paddingLeft = (((theKids [0].depth) * 12) + 16) + "px";
		divMore.textContent = (ctLeft === 1) ? "1 more line..." : ctLeft + " more lines...";
		divMore.tocTreeShowMore = function () { //answers the first of the new lines
			const ctBefore = divKids.children.length - 1;
			divMore.remove ();
			tocTreeDrawKids (divKids, theKids, ixEnd);
			return (divKids.children [ctBefore].firstChild);
			};
		divKids.appendChild (divMore);
		}
	}
function tocTreeMakeNode (theItem) { //one line: a row, the wedge and the words, and under it its children when it's open
	const theView = tocTreeView;
	const flHasKids = theItem.kids.length > 0, flExpanded = tocTreeIsExpanded (theItem);
	const divNode = document.createElement ("div");
	divNode.className = "tocTreeNode";

	const divRow = document.createElement ("div");
	divRow.className = "tocTreeRow";
	divRow.style.paddingLeft = (theItem.depth * 12) + "px";
	divRow.tocTreeItem = theItem;
	divRow.setAttribute ("role", "treeitem");
	if (flHasKids) {
		divRow.setAttribute ("aria-expanded", (flExpanded) ? "true" : "false");
		}
	if (theItem === theView.itemCurrent) {
		divRow.classList.add ("tocTreeCurrent");
		}
	if (theItem.id === theView.site.idCursor) {
		divRow.classList.add ("tocTreeCursor");
		}

	const iWedge = document.createElement ("i");
	iWedge.className = (flHasKids) ? "tocTreeWedge fas " + ((flExpanded) ? "fa-caret-down" : "fa-caret-right") : "tocTreeWedge";
	divRow.appendChild (iWedge);

	var theWords;
	if (theItem.url === undefined) {
		theWords = document.createElement ("div");
		}
	else {
		theWords = document.createElement ("a");
		theWords.href = theItem.url;
		theWords.tabIndex = -1; //the tree is one stop for the Tab key; the arrow keys move in it
		theWords.draggable = false;
		}
	theWords.className = "tocTreeText";
	theWords.textContent = (theItem.text.length === 0) ? "(no text)" : theItem.text;
	theWords.title = theItem.text;
	divRow.appendChild (theWords);
	divNode.appendChild (divRow);

	if (flExpanded) {
		tocTreeOpenNode (divNode, theItem);
		}
	return (divNode);
	}
function tocTreeOpenNode (divNode, theItem) { //make the children's elements
	const divKids = document.createElement ("div");
	divKids.className = "tocTreeKids";
	divKids.setAttribute ("role", "group");
	const theKids = tocTreeGetKidsToShow (theItem);
	var ixMustShow;
	if (!tocTreeIsFiltering () && tocTreeView.revealed.has (theItem.id)) {
		ixMustShow = theKids.findIndex (function (theKid) {
			return ((theKid === tocTreeView.itemCurrent) || tocTreeView.revealed.has (theKid.id));
			});
		ixMustShow = (ixMustShow === -1) ? undefined : ixMustShow;
		}
	tocTreeDrawKids (divKids, theKids, 0, ixMustShow);
	divNode.appendChild (divKids);
	}
function tocTreeSetExpanded (divRow, flExpand) { //open or close a line, the reader's doing: remembered
	const theView = tocTreeView, theItem = divRow.tocTreeItem;
	if ((theItem === undefined) || (theItem.kids.length === 0) || (tocTreeIsExpanded (theItem) === flExpand)) {
		return;
		}
	if (tocTreeIsFiltering ()) { //while a filter is on, opening and closing isn't remembered: it's a look at the results
		const theSet = (theView.leading.has (theItem)) ? theView.filterClosed : theView.filterOpened;
		if (theSet.has (theItem.id)) {
			theSet.delete (theItem.id);
			}
		else {
			theSet.add (theItem.id);
			}
		}
	else {
		if (flExpand) {
			theView.expanded.delete (theItem.id); //so it's the newest
			theView.expanded.add (theItem.id);
			theView.site.hidden.delete (theItem.id);
			}
		else {
			theView.expanded.delete (theItem.id);
			if (theView.revealed.has (theItem.id)) { //it was opened to show the page you're on; closed, it stays closed until you go to another page
				theView.site.hidden.add (theItem.id);
				}
			}
		tocTreeSaveExpanded ();
		}
	const divNode = divRow.parentNode, iWedge = divRow.querySelector (".tocTreeWedge");
	if (flExpand) {
		tocTreeOpenNode (divNode, theItem);
		}
	else if (divNode.lastChild !== divRow) {
		divNode.lastChild.remove ();
		}
	iWedge.classList.toggle ("fa-caret-down", flExpand);
	iWedge.classList.toggle ("fa-caret-right", !flExpand);
	divRow.setAttribute ("aria-expanded", (flExpand) ? "true" : "false");
	}

function tocTreeScrollToRow (divRow, flCenter) { //bring a line into view in the tree's own scroller; the window isn't scrolled
	const theScroller = tocTreeView.scroller;
	const rectRow = divRow.getBoundingClientRect (), rectScroller = theScroller.getBoundingClientRect ();
	if ((rectRow.top >= rectScroller.top) && (rectRow.bottom <= rectScroller.bottom)) {
		return;
		}
	if (flCenter) {
		theScroller.scrollTop += (rectRow.top - rectScroller.top) - ((rectScroller.height - rectRow.height) / 2);
		}
	else if (rectRow.top < rectScroller.top) {
		theScroller.scrollTop += rectRow.top - rectScroller.top;
		}
	else {
		theScroller.scrollTop += rectRow.bottom - rectScroller.bottom;
		}
	tocTreeView.site.scrollTop = theScroller.scrollTop;
	}
function tocTreeGetRows () { //the lines in the window, top to bottom; a closed line's children aren't in the window
	return (Array.from (tocTreeView.scroller.querySelectorAll (".tocTreeRow")));
	}
function tocTreeGetCursorRow () {
	return (tocTreeView.scroller.querySelector (".tocTreeRow.tocTreeCursor"));
	}
function tocTreeSetCursor (divRow) { //the line the keys act on
	const rowBefore = tocTreeGetCursorRow ();
	if ((rowBefore !== null) && (rowBefore !== divRow)) {
		rowBefore.classList.remove ("tocTreeCursor");
		}
	if ((divRow === null) || (divRow === undefined)) {
		return;
		}
	divRow.classList.add ("tocTreeCursor");
	tocTreeView.site.idCursor = (divRow.tocTreeItem === undefined) ? undefined : divRow.tocTreeItem.id;
	tocTreeScrollToRow (divRow, false);
	}
function tocTreeStartCursor () { //the tree has the keyboard and no line is the cursor: the page you're on, or the first
	if (tocTreeGetCursorRow () === null) {
		const rowCurrent = tocTreeView.scroller.querySelector (".tocTreeRow.tocTreeCurrent");
		tocTreeSetCursor ((rowCurrent === null) ? tocTreeView.scroller.querySelector (".tocTreeRow") : rowCurrent);
		}
	}
function tocTreeOpenRow (divRow, flNewTab) { //go to a line's page; a line with no page opens or closes
	const theItem = divRow.tocTreeItem;
	if (theItem === undefined) {
		if (divRow.tocTreeShowMore !== undefined) {
			tocTreeSetCursor (divRow.tocTreeShowMore ());
			}
		}
	else if (theItem.url === undefined) {
		tocTreeSetExpanded (divRow, !tocTreeIsExpanded (theItem));
		}
	else {
		bonbon.followLink (theItem.url, {newTab: flNewTab});
		}
	}
function tocTreeHandleKey (event) { //the arrow keys, Return, Home and End, as in an outliner
	if (event.altKey || (event.target === tocTreeView.inputFilter)) {
		return;
		}
	const flCommand = event.metaKey || event.ctrlKey;
	const theRows = tocTreeGetRows ();
	var divRow = tocTreeGetCursorRow (), ix = theRows.indexOf (divRow);
	if (theRows.length === 0) {
		return;
		}
	if (divRow === null) {
		tocTreeStartCursor ();
		divRow = tocTreeGetCursorRow ();
		ix = theRows.indexOf (divRow);
		if ((event.key === "ArrowDown") || (event.key === "ArrowUp")) { //the first press shows where you are
			event.preventDefault ();
			return;
			}
		}
	const theItem = divRow.tocTreeItem;
	switch (event.key) {
		case "ArrowDown":
			if (flCommand) {
				return;
				}
			tocTreeSetCursor (theRows [Math.min (theRows.length - 1, ix + 1)]);
			break;
		case "ArrowUp":
			if (flCommand) {
				return;
				}
			if (ix === 0) { //up from the top line is the filter box
				tocTreeView.inputFilter.focus ();
				}
			else {
				tocTreeSetCursor (theRows [ix - 1]);
				}
			break;
		case "ArrowRight": //open; on an open line, down to its first child
			if (flCommand || (theItem === undefined) || (theItem.kids.length === 0)) {
				return;
				}
			if (tocTreeIsExpanded (theItem)) {
				tocTreeSetCursor (theRows [ix + 1]);
				}
			else {
				tocTreeSetExpanded (divRow, true);
				}
			break;
		case "ArrowLeft": //close; on a closed line, up to its parent
			if (flCommand) {
				return;
				}
			if ((theItem !== undefined) && tocTreeIsExpanded (theItem)) {
				tocTreeSetExpanded (divRow, false);
				}
			else {
				const divParentNode = divRow.closest (".tocTreeKids");
				if (divParentNode !== null) {
					tocTreeSetCursor (divParentNode.parentNode.firstChild);
					}
				}
			break;
		case "Home":
			tocTreeSetCursor (theRows [0]);
			break;
		case "End":
			tocTreeSetCursor (theRows [theRows.length - 1]);
			break;
		case "Enter":
			if ((theItem !== undefined) && (theItem.url !== undefined) && !flCommand) {
				tocTreeWhenRefocus = Date.now (); //the page comes, the panel is drawn again, and the keys are still the tree's
				}
			tocTreeOpenRow (divRow, flCommand);
			break;
		default:
			return;
		}
	event.preventDefault ();
	event.stopPropagation ();
	}
function tocTreeHandleClick (event) {
	const divRow = event.target.closest (".tocTreeRow");
	if ((divRow === null) || (event.button !== 0)) {
		return;
		}
	event.preventDefault (); //a link here is followed by us, below: in this tab, or with Cmd or Ctrl in a new one
	tocTreeSetCursor (divRow);
	const theItem = divRow.tocTreeItem;
	if ((theItem !== undefined) && (event.target.closest (".tocTreeWedge") !== null)) {
		tocTreeSetExpanded (divRow, !tocTreeIsExpanded (theItem));
		}
	else {
		tocTreeOpenRow (divRow, event.metaKey || event.ctrlKey);
		}
	}

function tocTreeApplyFilter () { //work out which lines the filter shows: tocTreeView.shown, .leading, .ctMatches; all undefined when the box is empty
	const theView = tocTreeView;
	const theWords = theView.site.filter.toLowerCase ().split (/\s+/).filter (function (theWord) {
		return (theWord.length > 0);
		});
	theView.filterOpened = new Set ();
	theView.filterClosed = new Set ();
	if (theWords.length === 0) {
		theView.shown = undefined;
		theView.leading = undefined;
		theView.ctMatches = undefined;
		return;
		}
	theView.shown = new Set (); //the lines that match, as many as are shown, and the lines above them
	theView.leading = new Set (); //the lines above them: drawn open, with only the way to the matches under them
	theView.ctMatches = 0;
	theView.index.items.forEach (function (theItem) {
		for (var i = 0; i < theWords.length; i++) {
			if (theItem.textLower.indexOf (theWords [i]) === -1) {
				return;
				}
			}
		theView.ctMatches++;
		if (theView.ctMatches <= tocTreeMaxMatches) {
			theView.shown.add (theItem);
			for (var theParent = theItem.parent; theParent !== undefined; theParent = theParent.parent) {
				theView.shown.add (theParent);
				theView.leading.add (theParent);
				}
			}
		});
	}
function tocTreeDrawTree () { //fill the scroller: the whole outline, or what the filter leaves of it
	const theView = tocTreeView;
	theView.scroller.textContent = "";
	tocTreeDrawKids (theView.scroller, tocTreeGetKidsToShow (undefined), 0, (tocTreeIsFiltering () || (theView.itemCurrent === undefined)) ? undefined : theView.index.roots.findIndex (function (theKid) {
		return ((theKid === theView.itemCurrent) || theView.revealed.has (theKid.id));
		}));
	var theNote = "";
	if (tocTreeIsFiltering ()) {
		if (theView.ctMatches === 0) {
			theNote = "No lines match.";
			}
		else if (theView.ctMatches > tocTreeMaxMatches) {
			theNote = "The first " + tocTreeMaxMatches + " of " + theView.ctMatches + " lines that match.";
			}
		}
	theView.divNote.textContent = theNote;
	theView.divNote.style.display = (theNote.length === 0) ? "none" : "";
	}
function tocTreeRender (theContainer, theTab, theOptions) { //the panel, drawn each time the tab in front is. 12/5/26 by CC -- theOptions.elementFocused: what had the keyboard in the panel this one replaces, when something did
	if ((bonbon.prefs.get (tocTreeKeyOn) !== true) || (theTab === undefined) || (theTab.toc === undefined) || (theTab.url === undefined)) {
		return (false);
		}
	const theOrigin = tocTreeGetOrigin (theTab.url);
	if (theOrigin === undefined) {
		return (false);
		}
	const theIndex = tocTreeGetIndex (theTab.toc, theOrigin);
	if (theIndex.roots.length === 0) { //an outline with nothing in it
		return (false);
		}
	const theSite = tocTreeGetSite (theOrigin);
	const itemCurrent = tocTreeFindCurrent (theIndex, theTab);
	const urlPage = tocTreeWithoutHash (theTab.url);
	const flNewPage = theSite.urlRevealed !== urlPage; //another page than the last time this site's tree was drawn
	if (flNewPage) {
		theSite.hidden = new Set ();
		theSite.urlRevealed = urlPage;
		}

	const divPanel = document.createElement ("div");
	divPanel.className = "tocTreePanel";
	const inputFilter = document.createElement ("input");
	inputFilter.type = "text";
	inputFilter.className = "tocTreeFilter";
	inputFilter.placeholder = "Filter contents";
	inputFilter.spellcheck = false;
	inputFilter.setAttribute ("aria-label", "Filter the table of contents");
	inputFilter.value = theSite.filter;
	divPanel.appendChild (inputFilter);
	const divScroller = document.createElement ("div");
	divScroller.className = "tocTreeScroller";
	divScroller.tabIndex = 0;
	divScroller.setAttribute ("role", "tree");
	divScroller.setAttribute ("aria-label", "Contents");
	divPanel.appendChild (divScroller);
	const divNote = document.createElement ("div");
	divNote.className = "tocTreeNote";
	divPanel.appendChild (divNote);
	theContainer.appendChild (divPanel);

	tocTreeView = {
		tab: theTab, url: theTab.url, index: theIndex, site: theSite, itemCurrent,
		scroller: divScroller, inputFilter, divNote,
		expanded: tocTreeGetExpanded (theTab.url),
		revealed: new Set (), //the lines above the page you're on: open, so you can see where you are
		shown: undefined, leading: undefined, ctMatches: undefined, filterOpened: new Set (), filterClosed: new Set ()
		};
	if (itemCurrent !== undefined) {
		for (var theParent = itemCurrent.parent; theParent !== undefined; theParent = theParent.parent) {
			tocTreeView.revealed.add (theParent.id);
			}
		}
	tocTreeApplyFilter ();
	tocTreeDrawTree ();

	divScroller.scrollTop = theSite.scrollTop;
	const rowCurrent = divScroller.querySelector (".tocTreeRow.tocTreeCurrent");
	if (flNewPage && (rowCurrent !== null)) {
		tocTreeScrollToRow (rowCurrent, true);
		}
	divScroller.addEventListener ("scroll", function () {
		theSite.scrollTop = divScroller.scrollTop;
		});
	divScroller.addEventListener ("mousedown", function (event) { //a click gives the keys to the tree, not to the link that was clicked
		if (event.button === 0) {
			event.preventDefault ();
			const divRow = event.target.closest (".tocTreeRow");
			if (divRow !== null) { //the cursor goes to the line under the mouse now, before the tree gets the keyboard: otherwise getting it would scroll to the page you're on, and the line would move out from under the click
				tocTreeSetCursor (divRow);
				}
			divScroller.focus ({preventScroll: true});
			}
		});
	divScroller.addEventListener ("click", tocTreeHandleClick, true); //on the way down, before the shell's catch for a link nobody wired (featureApi.js) sees a click nobody took and follows it too
	divScroller.addEventListener ("keydown", tocTreeHandleKey);
	divScroller.addEventListener ("focus", tocTreeStartCursor);
	inputFilter.addEventListener ("input", function () {
		theSite.filter = inputFilter.value;
		theSite.idCursor = undefined;
		tocTreeApplyFilter ();
		tocTreeDrawTree ();
		divScroller.scrollTop = 0;
		if (!tocTreeIsFiltering ()) { //the box was emptied: back to where you are
			const theRow = divScroller.querySelector (".tocTreeRow.tocTreeCurrent");
			if (theRow !== null) {
				tocTreeScrollToRow (theRow, true);
				}
			}
		});
	inputFilter.addEventListener ("keydown", function (event) {
		if ((event.key === "ArrowDown") || (event.key === "Enter")) { //down into what was found
			event.preventDefault ();
			if (divScroller.querySelector (".tocTreeRow") !== null) {
				if (tocTreeIsFiltering () && (tocTreeGetCursorRow () === null)) { //the first line that matches, not the lines that lead to it
					tocTreeSetCursor (tocTreeGetRows ().find (function (theRow) {
						return ((theRow.tocTreeItem !== undefined) && !tocTreeView.leading.has (theRow.tocTreeItem));
						}));
					}
				divScroller.focus ();
				}
			}
		else if ((event.key === "Escape") && (inputFilter.value.length > 0)) {
			event.preventDefault ();
			event.stopPropagation ();
			inputFilter.value = "";
			inputFilter.dispatchEvent (new Event ("input"));
			}
		});
	const elementFocused = (theOptions === undefined) ? undefined : theOptions.elementFocused; //12/5/26 by CC -- the sidebar was drawn again while the tree or the filter had the keyboard, by another feature's refreshSidebar say (the highlights do it when a page's file is read): it's still theirs
	if ((elementFocused !== undefined) && elementFocused.classList.contains ("tocTreeFilter")) {
		inputFilter.focus ({preventScroll: true});
		inputFilter.setSelectionRange (elementFocused.selectionStart, elementFocused.selectionEnd);
		}
	else if ((elementFocused !== undefined) || ((Date.now () - tocTreeWhenRefocus) < 10000)) { //or Return on a line brought this page
		tocTreeWhenRefocus = 0;
		divScroller.focus ({preventScroll: true});
		}
	}

//12/5/26 by CC -- in General, beside the calendar's checkbox: the two are the sidebar's panels
bonbon.addPreference ({section: "General", key: tocTreeKeyOn, label: "Show the site's table of contents beside the page", description: "An outline of the whole site, for a site that has one. Click a line to go there; the arrow keys work too.", type: "checkbox", default: false});

bonbon.addSidebarPanel ({
	name: "toc-tree",
	title: "Contents",
	icon: "fas fa-sitemap", //12/5/26 by CC -- it was fa-list-ul, the Outline's icon: with both panels on the switches over the sidebar were two of the same picture. A tree for the site, a list for the page
	width: 230,
	isAvailable: function (theTab) {
		return ((bonbon.prefs.get (tocTreeKeyOn) === true) && (theTab !== undefined) && (theTab.toc !== undefined));
		},
	render: tocTreeRender
	});

function tocTreeToggle () {
	const flOn = bonbon.prefs.get (tocTreeKeyOn) !== true;
	bonbon.prefs.set (tocTreeKeyOn, flOn);
	if (flOn) { //asked for by name: it's the panel in front, when the calendar is there too
		bonbon.showSidebarPanel ("toc-tree");
		}
	}
bonbon.addCommand ({name: "toc-tree.toggle", label: "Table of Contents", menu: "View", flMoreMenu: true, type: "checkbox", checked: bonbon.prefs.get (tocTreeKeyOn) === true, fn: tocTreeToggle});

function tocTreeApply () {
	bonbon.setCommandState ("toc-tree.toggle", {checked: bonbon.prefs.get (tocTreeKeyOn) === true});
	bonbon.refreshSidebar ();
	}
bonbon.prefs.onChange (function (theKey, theValue, theSite) {
	if ((theKey === tocTreeKeyOn) && (theSite === undefined)) {
		tocTreeApply ();
		}
	}); //nothing to do at startup: the command was added with its check, and the sidebar is drawn with the first page
