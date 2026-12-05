/*  outline -- 12/5/26 by CC -- the page's headings, as an outline in the sidebar  */

const outlineSlug = "outline";
var outlineHeadings = []; //[{element, id, text, level, depth, ixParent, flParent}] for the page the panel was drawn for
var outlineRows = []; //the panel's rows, one for each heading, in the same order
var outlineDivList = undefined; //the scrolling list in the panel; undefined when the panel isn't in the window
const outlineMinWidth = 900; //narrower than this the outline stays away
var outlineFlRoom = (window.innerWidth >= outlineMinWidth);
var outlineIxCurrent = -1;
var outlineFlScrollQueued = false;
var outlineTimerSettle = undefined; //after a click, the page is on its way to the heading and the highlight is the click's until this fires
var outlineFlSettled = true; //false while the click's scroll is under way
var outlineIxPinned = -1; //the heading that was clicked: a heading near the end of the page can't reach the top, so it stays the current one while the page stays where the click put it
var outlineYPinned = undefined;

function outlineGetCollapsed (theTab) { //the headings the reader folded, kept on the tab, for this address (without its #); a new page starts open
	const urlPage = urlWithoutHash (theTab.url === undefined ? "" : theTab.url);
	if (theTab.outlineUrlCollapsed !== urlPage) {
		theTab.outlineUrlCollapsed = urlPage;
		theTab.outlineCollapsed = {};
		}
	return (theTab.outlineCollapsed);
	}
function outlineReadHeadings (theElement) { //h1 to h6 that have a name and some words; depth is how far in the outline it sits, so a page that goes from h2 to h4 isn't indented twice
	const maxLevel = parseInt (bonbon.prefs.get (outlineSlug + ".maxLevel"));
	const theList = [];
	const theStack = []; //the indexes of the headings still open above this one
	theElement.querySelectorAll ("h1, h2, h3, h4, h5, h6").forEach (function (theHeading) {
		const level = parseInt (theHeading.tagName.substr (1));
		const theText = theHeading.textContent.replace (/\s+/g, " ").trim ();
		if ((theHeading.id.length === 0) || (theText.length === 0) || (level > maxLevel)) {
			return;
			}
		while ((theStack.length > 0) && (theList [theStack [theStack.length - 1]].level >= level)) {
			theStack.pop ();
			}
		const ixParent = (theStack.length > 0) ? theStack [theStack.length - 1] : -1;
		if (ixParent >= 0) {
			theList [ixParent].flParent = true;
			}
		theList.push ({element: theHeading, id: theHeading.id, text: theText, level, depth: theStack.length, ixParent, flParent: false});
		theStack.push (theList.length - 1);
		});
	return (theList);
	}
function outlineIsHidden (ix, theCollapsed) { //a row is hidden when a heading it's under is folded
	var ixParent = outlineHeadings [ix].ixParent;
	while (ixParent >= 0) {
		if (theCollapsed [outlineHeadings [ixParent].id]) {
			return (true);
			}
		ixParent = outlineHeadings [ixParent].ixParent;
		}
	return (false);
	}
function outlineApplyCollapsed () {
	const theCollapsed = outlineGetCollapsed (bonbon.currentTab ());
	outlineRows.forEach (function (theRow, ix) {
		theRow.classList.toggle ("outlineHidden", outlineIsHidden (ix, theCollapsed));
		theRow.classList.toggle ("outlineFolded", theCollapsed [outlineHeadings [ix].id] === true);
		const buttonFold = theRow.querySelector ("button.outlineFold");
		if (outlineHeadings [ix].flParent) {
			buttonFold.setAttribute ("aria-expanded", (theCollapsed [outlineHeadings [ix].id] === true) ? "false" : "true");
			}
		});
	outlineMarkCurrent ();
	}
function outlineMarkCurrent () { //the row for the section being read is darker; when it's folded away its nearest open parent stands in
	if (outlineDivList === undefined) {
		return;
		}
	const theCollapsed = outlineGetCollapsed (bonbon.currentTab ());
	var ix = outlineIxCurrent;
	while ((ix >= 0) && outlineIsHidden (ix, theCollapsed)) {
		ix = outlineHeadings [ix].ixParent;
		}
	var theRowCurrent = undefined;
	outlineRows.forEach (function (theRow, ixRow) {
		const flCurrent = (ixRow === ix);
		theRow.classList.toggle ("outlineCurrent", flCurrent);
		if (flCurrent) {
			theRowCurrent = theRow;
			theRow.setAttribute ("aria-current", "location");
			}
		else {
			theRow.removeAttribute ("aria-current");
			}
		});
	if (theRowCurrent !== undefined) { //kept in sight inside the panel; only the panel's list scrolls, never the page
		const rectList = outlineDivList.getBoundingClientRect ();
		const rectRow = theRowCurrent.getBoundingClientRect ();
		if (rectRow.top < rectList.top) {
			outlineDivList.scrollTop -= rectList.top - rectRow.top + 4;
			}
		else if (rectRow.bottom > rectList.bottom) {
			outlineDivList.scrollTop += rectRow.bottom - rectList.bottom + 4;
			}
		}
	}
function outlineFindCurrent () { //the last heading that has reached the top of the reading area
	if (outlineHeadings.length === 0) {
		return (-1);
		}
	const yLine = parseInt (getComputedStyle (document.documentElement).getPropertyValue ("--chromeHeight")) + 24;
	const flAtBottom = (window.innerHeight + window.scrollY) >= (document.documentElement.scrollHeight - 2);
	var ixFound = 0;
	outlineHeadings.forEach (function (theItem, ix) {
		const yTop = theItem.element.getBoundingClientRect ().top;
		if ((yTop <= yLine) || (flAtBottom && (yTop < window.innerHeight - 40))) { //at the very bottom the last headings can't reach the top, so any that's on screen counts
			ixFound = ix;
			}
		});
	return (ixFound);
	}
function outlineUpdateCurrent () {
	outlineFlScrollQueued = false;
	if ((outlineDivList === undefined) || !outlineDivList.isConnected) {
		outlineDivList = undefined;
		return;
		}
	var ix = outlineFindCurrent ();
	if (outlineIxPinned >= 0) {
		if (!outlineFlSettled) {
			ix = outlineIxPinned;
			}
		else if ((outlineYPinned !== undefined) && (Math.abs (window.scrollY - outlineYPinned) < 3)) {
			ix = outlineIxPinned;
			}
		else {
			outlineIxPinned = -1; //the reader scrolled on
			}
		}
	if (ix !== outlineIxCurrent) {
		outlineIxCurrent = ix;
		outlineMarkCurrent ();
		}
	}
function outlineQueueUpdate () { //scroll events come fast; once a frame is plenty
	if (!outlineFlSettled) {
		outlineWaitForSettle (); //still scrolling
		}
	if (!outlineFlScrollQueued && (outlineDivList !== undefined)) {
		outlineFlScrollQueued = true;
		requestAnimationFrame (outlineUpdateCurrent);
		}
	}
function outlineWaitForSettle () { //while the click's scroll is under way the highlight stays the click's; 150 ms after the last scroll the place is remembered
	clearTimeout (outlineTimerSettle);
	outlineTimerSettle = setTimeout (function () {
		outlineFlSettled = true;
		outlineYPinned = window.scrollY;
		if (outlineIxPinned >= 0) { //the click only needs to be remembered when the heading couldn't reach the top: the page is at its end and the heading is on screen
			const yTop = outlineHeadings [outlineIxPinned].element.getBoundingClientRect ().top;
			const flAtBottom = (window.innerHeight + window.scrollY) >= (document.documentElement.scrollHeight - 2);
			if (!flAtBottom || (yTop < 0) || (yTop >= window.innerHeight)) {
				outlineIxPinned = -1;
				}
			}
		outlineQueueUpdate ();
		}, 150);
	}
function outlineGoTo (ix) { //smooth scroll to the heading, and the address bar gets its #, as the heading's link icon does it
	const theItem = outlineHeadings [ix];
	const theTab = bonbon.currentTab ();
	const flReduced = window.matchMedia ("(prefers-reduced-motion: reduce)").matches;
	outlineIxCurrent = ix;
	outlineIxPinned = ix;
	outlineYPinned = undefined;
	outlineFlSettled = false;
	outlineWaitForSettle ();
	outlineMarkCurrent ();
	theItem.element.scrollIntoView ({behavior: flReduced ? "auto" : "smooth", block: "start"}); //the heading's scroll-margin-top keeps it below the chrome
	bonbon.setAnchor (theTab, theItem.id); //12/5/26 by CC -- the shell's hook, so the address bar, the saved tabs and anchorFollowed are the shell's to do
	}
function outlineToggleFold (ix) {
	const theCollapsed = outlineGetCollapsed (bonbon.currentTab ());
	const id = outlineHeadings [ix].id;
	if (theCollapsed [id]) {
		delete theCollapsed [id];
		}
	else {
		theCollapsed [id] = true;
		}
	outlineApplyCollapsed ();
	}
function outlineHasRoom () { //12/5/26 by CC -- in a narrow window the column would squeeze the text, so there's no outline
	return (window.innerWidth >= outlineMinWidth);
	}
function outlineWindowResized () {
	const flRoom = outlineHasRoom ();
	if (flRoom !== outlineFlRoom) {
		outlineFlRoom = flRoom;
		bonbon.refreshSidebar ();
		}
	}
function outlineRender (theContainer, theTab) {
	outlineDivList = undefined;
	outlineIxPinned = -1;
	const theInfo = bonbon.getPageInfo (theTab);
	const theElement = bonbon.getPageElement ();
	if ((theInfo.kind !== "markdown") || theInfo.flShowSource || (theInfo.element === undefined) || !theElement) {
		return (false);
		}
	const theList = outlineReadHeadings (theElement);
	if (theList.length < 2) { //an outline of one line isn't worth the column
		return (false);
		}
	outlineHeadings = theList;
	outlineRows = [];
	const divOutline = document.createElement ("div");
	divOutline.className = "divOutline";
	const divOutlineHeader = document.createElement ("div");
	divOutlineHeader.className = "divOutlineHeader";
	divOutlineHeader.textContent = "Outline";
	divOutline.appendChild (divOutlineHeader);
	const divOutlineList = document.createElement ("div");
	divOutlineList.className = "divOutlineList";
	theList.forEach (function (theItem, ix) {
		const divRow = document.createElement ("div");
		divRow.className = "divOutlineRow";
		divRow.dataset.id = theItem.id;
		divRow.dataset.level = theItem.level;
		divRow.style.paddingLeft = (theItem.depth * 12) + "px";
		const buttonFold = document.createElement ("button"); //12/5/26 by CC -- a button, so the keyboard and screen readers have the fold too
		buttonFold.type = "button";
		buttonFold.className = "outlineFold";
		const iFold = document.createElement ("i");
		iFold.className = "fas fa-chevron-down";
		buttonFold.appendChild (iFold);
		if (theItem.flParent) {
			buttonFold.title = "Fold or unfold this section";
			buttonFold.setAttribute ("aria-label", "Fold section");
			buttonFold.setAttribute ("aria-expanded", "true");
			buttonFold.addEventListener ("click", function (event) {
				event.stopPropagation ();
				outlineToggleFold (ix);
				});
			}
		else {
			buttonFold.classList.add ("outlineFoldNone");
			buttonFold.tabIndex = -1;
			buttonFold.setAttribute ("aria-hidden", "true");
			}
		divRow.appendChild (buttonFold);
		const aOutline = document.createElement ("a");
		aOutline.className = "aOutlineItem";
		aOutline.href = urlWithoutHash (theTab.url) + "#" + theItem.id; //12/5/26 by CC -- the page's own address, so the status bar, a middle-click and a drag see the page and not the shell
		aOutline.textContent = theItem.text;
		aOutline.title = theItem.text;
		aOutline.addEventListener ("click", function (event) {
			event.preventDefault (); //we scroll and set the address; the link must load nothing
			event.stopPropagation ();
			outlineGoTo (ix);
			});
		divRow.appendChild (aOutline);
		outlineRows.push (divRow);
		divOutlineList.appendChild (divRow);
		});
	divOutline.appendChild (divOutlineList);
	theContainer.appendChild (divOutline);
	outlineDivList = divOutlineList;
	outlineIxCurrent = outlineFindCurrent ();
	outlineApplyCollapsed ();
	}

bonbon.addPreference ({section: "Outline", key: outlineSlug + ".flOn", label: "Show the outline of a page's headings beside it", type: "checkbox", default: true});
bonbon.addPreference ({section: "Outline", key: outlineSlug + ".maxLevel", label: "Deepest heading to list", type: "select", options: [{value: 2, label: "Headings 1 and 2"}, {value: 3, label: "Down to 3"}, {value: 4, label: "Down to 4"}, {value: 6, label: "All of them"}], default: 6});

bonbon.addSidebarPanel ({
	name: outlineSlug,
	title: "Outline",
	icon: "fas fa-list-ul",
	width: 200,
	isAvailable: function (theTab) {
		return ((bonbon.prefs.get (outlineSlug + ".flOn") === true) && outlineHasRoom ());
		},
	render: outlineRender
	});

function outlineToggle () {
	const flOn = bonbon.prefs.get (outlineSlug + ".flOn") === true;
	if (flOn && (document.querySelector (".divSidebarPanel[data-name='" + outlineSlug + "']") === null)) { //12/5/26 by CC -- it's on but not showing, the calendar is say: the key shows it, and the pref stays
		bonbon.showSidebarPanel (outlineSlug);
		return;
		}
	bonbon.prefs.set (outlineSlug + ".flOn", !flOn);
	if (!flOn) {
		bonbon.showSidebarPanel (outlineSlug); //the reader asked for it, so it's the one shown even if the calendar was
		}
	}
bonbon.addCommand ({name: outlineSlug + ".toggle", label: "Outline", accelerator: "CmdOrCtrl+Shift+O", menu: "View", flMoreMenu: true, type: "checkbox", checked: bonbon.prefs.get (outlineSlug + ".flOn") === true, fn: outlineToggle});

bonbon.prefs.onChange (function (theKey) {
	if (theKey.indexOf (outlineSlug + ".") === 0) {
		bonbon.setCommandState (outlineSlug + ".toggle", {checked: bonbon.prefs.get (outlineSlug + ".flOn") === true});
		bonbon.refreshSidebar ();
		}
	});
bonbon.on ("startup", function () {
	bonbon.setCommandState (outlineSlug + ".toggle", {checked: bonbon.prefs.get (outlineSlug + ".flOn") === true});
	});
window.addEventListener ("scroll", outlineQueueUpdate, {passive: true});
window.addEventListener ("resize", outlineQueueUpdate);
window.addEventListener ("resize", outlineWindowResized);
