/*  paging -- 12/5/26 by CC -- the left and right arrow keys, a two-finger swipe and a touch swipe go to the previous and next page  */

const pagingThresholdWheel = 110; //pixels of sideways wheel before it counts as a swipe
const pagingWheelQuietMs = 280; //no wheel events for this long and the gesture is over (momentum keeps them coming after the fingers lift)
const pagingCooldownMs = 700; //after a page change, ignore everything
const pagingTouchMinX = 70, pagingTouchMaxMs = 700;

var pagingMouseX, pagingMouseY; //where the pointer last was, in the window; undefined until it moves
var pagingWheel = {ctAccum: 0, whenLast: 0, flFired: false, flBlocked: false, flChecked: false};
var pagingTouch; //{x, y, when, flBlocked}
var pagingWhenLastGo = 0;
var pagingDivEdge, pagingTimerEdge;

function pagingIsOn (theKey) {
	return (bonbon.prefs.get (theKey) !== false);
	}
function pagingIsEditable (theElement) { //focus is somewhere you type, or choose
	if ((theElement === null) || (theElement === undefined) || (theElement.nodeType !== 1)) {
		return (false);
		}
	return (theElement.isContentEditable || (theElement.closest ("input, textarea, select, [contenteditable=''], [contenteditable='true']") !== null));
	}
function pagingPanelIsOpen () { //a dialog or panel is up: find bar, stylesheets, preferences, the three dots, a dialog
	const theSelectors = [".divFindBar.showing", ".divStylesheetsPanel.showing", ".divPrefsPanel", ".divMoreMenu.showing", ".divSearchBar.showing", ".divTypeahead.showing", ".modal.in"];
	return (theSelectors.some (function (theSelector) {
		return (document.querySelector (theSelector) !== null);
		}));
	}
function pagingCanScrollSideways (theElement) { //the window scrolls sideways, or this element or one above it does
	const theRoot = document.documentElement;
	if (theRoot.scrollWidth > theRoot.clientWidth + 1) {
		return (true);
		}
	var theNode = theElement;
	while ((theNode !== null) && (theNode !== undefined) && (theNode !== document.body) && (theNode !== theRoot)) {
		if (theNode.scrollWidth > theNode.clientWidth + 1) {
			const theOverflow = getComputedStyle (theNode).overflowX;
			if ((theOverflow === "auto") || (theOverflow === "scroll") || (theOverflow === "overlay")) {
				return (true);
				}
			}
		theNode = theNode.parentElement;
		}
	return (false);
	}
function pagingElementAt (x, y) {
	if ((x === undefined) || (y === undefined)) {
		return (null);
		}
	return (document.elementFromPoint (x, y));
	}
function pagingPageIsReadable () { //a Markdown page is in front, not an empty tab, a PDF, a picture
	const theTab = bonbon.currentTab ();
	if ((theTab === undefined) || (theTab.url === undefined)) {
		return (false);
		}
	return (bonbon.getPageInfo (theTab).kind === "markdown");
	}

function pagingShowEdge (theDirection, flBump) { //a chevron from the side the page is coming from; a small bump when there's no neighbor
	if (pagingDivEdge === undefined) {
		pagingDivEdge = document.createElement ("div");
		pagingDivEdge.className = "pagingEdge";
		pagingDivEdge.appendChild (document.createElement ("i"));
		document.body.appendChild (pagingDivEdge);
		}
	pagingDivEdge.firstChild.className = "fas fa-chevron-" + ((theDirection === "prev") ? "left" : "right");
	pagingDivEdge.className = "pagingEdge"; //restart the animation
	void pagingDivEdge.offsetWidth;
	pagingDivEdge.className = "pagingEdge " + ((theDirection === "prev") ? "pagingEdgePrev" : "pagingEdgeNext") + (flBump ? " pagingEdgeBump" : " pagingEdgeGo");
	clearTimeout (pagingTimerEdge);
	pagingTimerEdge = setTimeout (function () {
		pagingDivEdge.className = "pagingEdge";
		}, 900);
	}
function pagingGo (theDirection) { //true when we went somewhere
	if (Date.now () - pagingWhenLastGo < pagingCooldownMs) {
		return (false);
		}
	pagingWhenLastGo = Date.now ();
	const flWent = bonbon.goNeighbor (theDirection);
	pagingShowEdge (theDirection, !flWent);
	return (flWent);
	}

document.addEventListener ("keydown", function (event) {
	if (!pagingIsOn ("paging.flKeys") || event.defaultPrevented || event.repeat) {
		return;
		}
	if ((event.key !== "ArrowLeft") && (event.key !== "ArrowRight")) {
		return;
		}
	if (event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) {
		return;
		}
	if (pagingIsEditable (document.activeElement) || pagingIsEditable (event.target) || pagingPanelIsOpen () || !pagingPageIsReadable ()) {
		return;
		}
	if (pagingCanScrollSideways (pagingElementAt (pagingMouseX, pagingMouseY))) {
		return;
		}
	event.preventDefault ();
	pagingGo ((event.key === "ArrowLeft") ? "prev" : "next");
	});

document.addEventListener ("mousemove", function (event) {
	pagingMouseX = event.clientX;
	pagingMouseY = event.clientY;
	}, {passive: true});

window.addEventListener ("wheel", function (event) {
	if (!pagingIsOn ("paging.flSwipe") || event.ctrlKey || event.shiftKey || event.altKey || event.metaKey || (event.deltaMode !== 0)) { //ctrl is a pinch, shift and a mouse wheel is ordinary sideways scrolling
		return;
		}
	const now = Date.now ();
	if (now - pagingWheel.whenLast > pagingWheelQuietMs) { //a new gesture
		pagingWheel = {ctAccum: 0, whenLast: now, flFired: false, flBlocked: false, flChecked: false};
		}
	pagingWheel.whenLast = now;
	if (Math.abs (event.deltaX) <= Math.abs (event.deltaY) * 1.5) { //vertical, or too diagonal: ordinary scrolling
		pagingWheel.ctAccum = 0;
		return;
		}
	if (!pagingWheel.flChecked) { //decided once, where the gesture began
		pagingWheel.flChecked = true;
		pagingWheel.flBlocked = pagingPanelIsOpen () || !pagingPageIsReadable () || pagingIsEditable (document.activeElement) || pagingCanScrollSideways (event.target);
		}
	if (pagingWheel.flBlocked || pagingWheel.flFired) {
		return;
		}
	if ((pagingWheel.ctAccum !== 0) && ((pagingWheel.ctAccum > 0) !== (event.deltaX > 0))) { //turned around
		pagingWheel.ctAccum = 0;
		}
	pagingWheel.ctAccum += event.deltaX;
	if (Math.abs (pagingWheel.ctAccum) >= pagingThresholdWheel) {
		pagingWheel.flFired = true;
		pagingGo ((pagingWheel.ctAccum < 0) ? "prev" : "next");
		}
	}, {passive: true});

document.addEventListener ("touchstart", function (event) {
	if (!pagingIsOn ("paging.flSwipe") || (event.touches.length !== 1)) {
		pagingTouch = undefined;
		return;
		}
	const theTouch = event.touches [0];
	pagingTouch = {x: theTouch.clientX, y: theTouch.clientY, when: Date.now (), flBlocked: pagingPanelIsOpen () || !pagingPageIsReadable () || pagingIsEditable (event.target) || pagingCanScrollSideways (event.target)};
	}, {passive: true});
document.addEventListener ("touchend", function (event) {
	const theStart = pagingTouch;
	pagingTouch = undefined;
	if ((theStart === undefined) || theStart.flBlocked || (event.changedTouches.length !== 1)) {
		return;
		}
	const dx = event.changedTouches [0].clientX - theStart.x;
	const dy = event.changedTouches [0].clientY - theStart.y;
	if ((Date.now () - theStart.when > pagingTouchMaxMs) || (Math.abs (dx) < pagingTouchMinX) || (Math.abs (dx) < Math.abs (dy) * 2)) {
		return;
		}
	pagingGo ((dx > 0) ? "prev" : "next"); //finger moves right, back a page
	}, {passive: true});
document.addEventListener ("touchcancel", function () {
	pagingTouch = undefined;
	}, {passive: true});

bonbon.addPreference ({section: "Paging", key: "paging.flKeys", label: "Left and right arrow keys turn the page", description: "Goes to the previous or next page, as the arrows above the page do. Not while you're typing.", type: "checkbox", default: true});
bonbon.addPreference ({section: "Paging", key: "paging.flSwipe", label: "Swipe sideways to turn the page", description: "A two-finger swipe on a trackpad, or a swipe on a touchscreen.", type: "checkbox", default: true});
