/*  zoom -- 12/5/26 by CC -- the reader changes the size of the page's text

	A pinch on the trackpad, Ctrl or Cmd with the mouse wheel, two
	fingers on a touchscreen, or Bigger, Smaller and Actual Size in the
	View menu. Only the page changes size: the tabs, the address bar,
	the bookmarks bar and the sidebar stay as they are.

	How: the stylesheets set the body's size in px and everything
	inside the column in rem, so there's no one font-size to change
	that would carry the headings, the code and the pictures with it.
	The column, .page, gets the CSS zoom property instead (style.css),
	from a variable on the root, --zoomFactor. Everything in the column
	scales together, its max-width too, so a line holds the same words
	until the column meets the edge of the window, and then the text
	wraps to fit. The same for the Markdown button's source view and a
	code listing. A picture or a PDF in a tab isn't text and is left
	at its own size.

	The size is a percent, 50 to 300, kept in the pref zoom.percent.
	Another feature can keep sizes of its own, site-memory keeps one
	per site, through two events this one fires (see readme.md):
	zoom.getPercent when it needs the size for an address, and
	zoom.percentChosen when the reader has chosen one.  */

const zoomMin = 50, zoomMax = 300, zoomStep = 10, zoomDefault = 100;
const zoomMsGestureEnd = 300; //this long after the last pinch event the gesture is over, and the size is saved
const zoomMsBadge = 1100; //how long the badge stays before it fades
const zoomBlockTags = ["P", "H1", "H2", "H3", "H4", "H5", "H6", "UL", "OL", "LI", "BLOCKQUOTE", "PRE", "TABLE", "TBODY", "THEAD", "TR", "DIV", "FIGURE", "DL", "DT", "DD", "HR"];

var zoomPercent = zoomDefault; //what the column is drawn at now; not a whole number in the middle of a pinch
var zoomFlApplies = false; //the tab in front holds text, so there's something to size
var zoomTarget, zoomTargetY, zoomTargetUrl; //a pinch under way: the size the next frame will draw, where the fingers are in the window, the page it's for
var zoomFrame, zoomTimerGesture, zoomTimerBadge;
var zoomDivBadge;
var zoomTouch; //two fingers down on a touchscreen: {distance, percent} as they landed

function zoomClamp (thePercent) {
	if ((typeof thePercent !== "number") || isNaN (thePercent)) {
		return (zoomDefault);
		}
	return (Math.min (zoomMax, Math.max (zoomMin, thePercent)));
	}
function zoomGetPercentFor (theUrl) { //the size for a page at this address: the reader's default, unless a listener knows better
	const theAnswer = {url: theUrl, percent: bonbon.prefs.get ("zoom.percent")};
	bonbon.fire ("zoom.getPercent", theAnswer);
	return (Math.round (zoomClamp (theAnswer.percent)));
	}
function zoomSave (thePercent, theUrl) { //the reader chose a size
	const theChoice = {url: theUrl, percent: thePercent, flSaved: false};
	bonbon.fire ("zoom.percentChosen", theChoice); //a listener that keeps it sets flSaved
	if (!theChoice.flSaved) {
		bonbon.prefs.set ("zoom.percent", thePercent);
		}
	}
function zoomFitTables () { //12/5/26 by CC -- a table too wide for the column scrolls inside it, not the whole window

	/*  A paragraph wraps to the column however big the text is; a table
		can't get narrower than its longest words, and at 300% the
		formatting tour's table ran off the right edge and the window
		got a scrollbar across the bottom. A table that's wider than
		the place it's in gets a class, and style.css makes it a box
		that scrolls sideways, the way a pre does. Only the ones that
		need it, and only while the size isn't 100%: a table that fits
		is laid out as the stylesheet says, the full width of the
		column. A marked one is unmarked when there's room again.  */

	const thePage = bonbon.getPageElement ();
	if ((thePage === undefined) || (thePage === null)) {
		return;
		}
	thePage.querySelectorAll ("table").forEach (function (theTable) {
		if (theTable.classList.contains ("zoomTableWide")) {
			if ((zoomPercent === 100) || (theTable.scrollWidth <= theTable.clientWidth)) {
				theTable.classList.remove ("zoomTableWide");
				}
			}
		else {
			if ((zoomPercent !== 100) && (theTable.parentElement !== null)) {
				const theStyle = getComputedStyle (theTable.parentElement);
				const widthRoom = theTable.parentElement.clientWidth - parseFloat (theStyle.paddingLeft) - parseFloat (theStyle.paddingRight);
				if (theTable.offsetWidth > widthRoom + 1) {
					theTable.classList.add ("zoomTableWide");
					}
				}
			}
		});
	}

function zoomGetChromeBottom () {
	const theHeight = parseFloat (getComputedStyle (document.documentElement).getPropertyValue ("--chromeHeight"));
	return (isNaN (theHeight) ? 0 : theHeight);
	}
function zoomGetAnchor (clientY) { //the block of the page at this height in the window, and how far down the block that is

	/*  What the reader is looking at has to stay where it is while the
		size changes. The whole page grows from its top, so the text in
		view would slide away, faster the further down the page it is.
		Before the size changes we find the paragraph (or heading, list
		item, line of a listing) at the height that matters, under the
		fingers or at the top of the view, and after it we scroll so
		the same part of it is at the same height. A fraction of the
		block and not a line, because the text may wrap differently at
		the new size.  */

	var theElement = bonbon.getPageElement (), flDeeper = true, theRect;
	while (flDeeper) {
		flDeeper = false;
		for (var i = 0; i < theElement.children.length; i++) {
			const theChild = theElement.children [i];
			if (zoomBlockTags.indexOf (theChild.tagName) !== -1) {
				theRect = theChild.getBoundingClientRect ();
				if ((theRect.height > 0) && (theRect.bottom > clientY)) { //the first one that reaches below the line: the one the line is in, or the one after the gap it's in
					theElement = theChild;
					flDeeper = true;
					break;
					}
				}
			}
		}
	if (theElement === bonbon.getPageElement ()) {
		return (undefined);
		}
	theRect = theElement.getBoundingClientRect ();
	return ({element: theElement, fraction: Math.min (1, Math.max (0, (clientY - theRect.top) / theRect.height)), clientY});
	}
function zoomApply (thePercent, clientY) { //draw the column at this size; clientY: the height in the window whose text stays put, undefined to leave the scrolling alone
	thePercent = zoomClamp (thePercent);
	if (thePercent === zoomPercent) {
		return;
		}
	const theAnchor = (clientY === undefined) ? undefined : zoomGetAnchor (clientY);
	zoomPercent = thePercent;
	if (thePercent === 100) {
		document.documentElement.style.removeProperty ("--zoomFactor");
		}
	else {
		document.documentElement.style.setProperty ("--zoomFactor", String (thePercent / 100));
		}
	zoomFitTables (); //before the place in the page is found again, a table that scrolls is another height
	if (theAnchor !== undefined) {
		const theRect = theAnchor.element.getBoundingClientRect ();
		window.scrollBy (0, theRect.top + (theAnchor.fraction * theRect.height) - theAnchor.clientY);
		bonbon.fire ("zoom.sizeChanged", {percent: thePercent}); //12/5/26 by CC -- the page was laid out again and held where the reader had it; a feature that would put it somewhere of its own when the column changes width (reading-position) leaves it be
		}
	}
function zoomGetAnchorY (clientY) { //where to hold the page: under the fingers when they're over it, otherwise the top of the view; undefined at the top of the page, which stays the top
	const yTop = zoomGetChromeBottom ();
	if ((clientY !== undefined) && (clientY > yTop)) {
		return (clientY);
		}
	return ((window.scrollY <= 0) ? undefined : yTop + 1);
	}

function zoomShowBadge () { //"125%", small, in the lower right corner, for a moment
	if (zoomDivBadge === undefined) {
		zoomDivBadge = document.createElement ("div");
		zoomDivBadge.className = "divZoomBadge";
		document.body.appendChild (zoomDivBadge);
		zoomDivBadge.offsetHeight; //so the first one fades in too
		}
	zoomDivBadge.textContent = Math.round ((zoomTarget === undefined) ? zoomPercent : zoomTarget) + "%";
	zoomDivBadge.classList.add ("showing");
	clearTimeout (zoomTimerBadge);
	zoomTimerBadge = setTimeout (function () {
		zoomDivBadge.classList.remove ("showing");
		}, zoomMsBadge);
	}

function zoomHideBadge () { //at once: the size changed some other way, and what the badge says is no longer so
	if (zoomDivBadge !== undefined) {
		clearTimeout (zoomTimerBadge);
		zoomDivBadge.style.transition = "none"; //no fade
		zoomDivBadge.classList.remove ("showing");
		zoomDivBadge.offsetHeight;
		zoomDivBadge.style.transition = "";
		}
	}

function zoomGetCurrent () { //the size the reader has asked for so far, drawn yet or not
	return ((zoomTarget === undefined) ? zoomPercent : zoomTarget);
	}
function zoomGetUrl () { //the address of the page in front; undefined for an empty tab, or when there's no tab
	const theTab = bonbon.currentTab ();
	return ((theTab === undefined) ? undefined : theTab.url);
	}
function zoomNoteTab () { //the tab remembers the size its place in the page was measured at, see zoomPageShown
	const theTab = bonbon.currentTab ();
	if (theTab !== undefined) {
		theTab.zoomPercent = zoomPercent;
		}
	}
function zoomFinishGesture () { //the pinch is over: a whole number, and it's saved
	clearTimeout (zoomTimerGesture);
	zoomTimerGesture = undefined;
	if (zoomFrame !== undefined) {
		cancelAnimationFrame (zoomFrame);
		zoomFrame = undefined;
		}
	if (zoomTarget !== undefined) {
		const thePercent = Math.round (zoomTarget), theUrl = zoomTargetUrl;
		const flSamePage = zoomGetUrl () === theUrl;
		zoomTarget = undefined;
		if (flSamePage) {
			zoomApply (thePercent, zoomGetAnchorY (zoomTargetY));
			zoomNoteTab ();
			}
		zoomSave (thePercent, theUrl);
		}
	}
function zoomGesture (thePercent, clientY) { //one step of a pinch: drawn at the next frame, however many events come before it
	if (!zoomFlApplies) {
		return;
		}
	zoomTarget = zoomClamp (thePercent);
	zoomTargetY = clientY;
	zoomTargetUrl = zoomGetUrl ();
	if (zoomFrame === undefined) {
		zoomFrame = requestAnimationFrame (function () {
			zoomFrame = undefined;
			if (zoomTarget !== undefined) {
				zoomApply (zoomTarget, zoomGetAnchorY (zoomTargetY));
				zoomShowBadge ();
				}
			});
		}
	clearTimeout (zoomTimerGesture);
	zoomTimerGesture = setTimeout (zoomFinishGesture, zoomMsGestureEnd);
	}
function zoomSet (thePercent) { //a command: at once, and saved
	if (!zoomFlApplies) {
		return;
		}
	zoomFinishGesture ();
	const theUrl = zoomGetUrl ();
	thePercent = zoomClamp (thePercent);
	zoomApply (thePercent, zoomGetAnchorY ());
	zoomNoteTab ();
	zoomShowBadge ();
	zoomSave (thePercent, theUrl);
	}
function zoomBigger () {
	zoomSet ((Math.floor (Math.round (zoomGetCurrent ()) / zoomStep) * zoomStep) + zoomStep); //to the next ten, so 125 goes to 130
	}
function zoomSmaller () {
	zoomSet ((Math.ceil (Math.round (zoomGetCurrent ()) / zoomStep) * zoomStep) - zoomStep);
	}
function zoomActualSize () { //12/5/26 by CC -- always 100%, the stylesheet's own size, and saved like any other. It used to take the site's size away, and a reader whose Text size in the Preferences panel was 130 got 130 from a command that says Actual Size
	zoomSet (zoomDefault);
	}

function zoomIsOverPage (theTarget) { //the pinch is over the page, not over the chrome, a menu, a dialog or the Preferences panel
	if ((theTarget === null) || (theTarget === undefined) || (theTarget.closest === undefined)) {
		return (true); //the document itself
		}
	if ((theTarget === document.documentElement) || (theTarget === document.body)) { //the window below a short page
		return (true);
		}
	return (theTarget.closest (".divPageArea") !== null);
	}
function zoomWheel (event) {

	/*  A pinch on the trackpad comes from Chromium as wheel events with
		ctrlKey on, and Ctrl with the mouse wheel is the same event. Left
		alone, Chromium would zoom the whole window, chrome and all, so
		it's always canceled. For a pinch deltaY is a hundred times the
		log of how far the fingers moved, so the size follows the
		fingers; a notch of a mouse wheel is a whole step.  */

	if (!event.ctrlKey && !event.metaKey) {
		return;
		}
	event.preventDefault ();
	if (!zoomIsOverPage (event.target) || (event.deltaY === 0)) {
		return;
		}
	const flNotch = (event.deltaMode !== 0) || (Number.isInteger (event.deltaY) && (Math.abs (event.deltaY) >= 50));
	if (flNotch) {
		const theNow = Math.round (zoomGetCurrent ());
		zoomGesture ((event.deltaY < 0) ? (Math.floor (theNow / zoomStep) * zoomStep) + zoomStep : (Math.ceil (theNow / zoomStep) * zoomStep) - zoomStep, event.clientY);
		}
	else {
		zoomGesture (zoomGetCurrent () * Math.exp (-event.deltaY / 100), event.clientY);
		}
	}
function zoomGetTouchDistance (theTouches) {
	return (Math.hypot (theTouches [0].clientX - theTouches [1].clientX, theTouches [0].clientY - theTouches [1].clientY));
	}
function zoomTouchStart (event) {
	zoomTouch = undefined;
	if ((event.touches !== undefined) && (event.touches.length === 2) && zoomFlApplies && zoomIsOverPage (event.target)) {
		const theDistance = zoomGetTouchDistance (event.touches);
		if (theDistance > 0) {
			zoomTouch = {distance: theDistance, percent: zoomGetCurrent ()};
			}
		}
	}
function zoomTouchMove (event) { //the size is the size the fingers landed on, times how far apart they are now over how far they were
	if ((zoomTouch !== undefined) && (event.touches !== undefined) && (event.touches.length === 2)) {
		event.preventDefault (); //or Chromium magnifies the window
		zoomGesture (zoomTouch.percent * zoomGetTouchDistance (event.touches) / zoomTouch.distance, (event.touches [0].clientY + event.touches [1].clientY) / 2);
		}
	}
function zoomTouchEnd (event) {
	if ((event.touches === undefined) || (event.touches.length < 2)) {
		zoomTouch = undefined;
		}
	}
function zoomKeyDown (event) { //the menu's key for Bigger is CmdOrCtrl+=; on most keyboards the plus is that key shifted, and the number pad has one, so CmdOrCtrl+Plus is heard here. 12/5/26 by CC: the number pad's minus and zero too, which the menu's keys don't match, so the pad works both ways
	if ((event.ctrlKey || event.metaKey) && !event.altKey) {
		var theName;
		if (event.key === "+") {
			theName = "zoom.bigger";
			}
		else if (event.code === "NumpadSubtract") {
			theName = "zoom.smaller";
			}
		else if ((event.code === "Numpad0") && (event.key === "0")) { //with Num Lock off it's Insert
			theName = "zoom.actualSize";
			}
		if (theName !== undefined) {
			event.preventDefault ();
			bonbon.runCommand (theName);
			}
		}
	}

function zoomDoesApply (theInfo) { //text can be sized; a picture, a PDF and an empty tab aren't text
	return (["image", "pdf", "empty"].indexOf (theInfo.kind) === -1);
	}
function zoomScrollTo (theTab, y) { //as the shell does when it shows a tab: its place, or the heading its address names
	window.scrollTo (0, y);
	const ixHash = (theTab.url === undefined) ? -1 : theTab.url.indexOf ("#");
	if (ixHash !== -1) {
		var theName = theTab.url.substr (ixHash + 1);
		try {
			theName = decodeURIComponent (theName);
			}
		catch (err) {
			}
		const theElement = (theName.length > 0) ? document.getElementById (theName) : null;
		if (theElement !== null) {
			theElement.scrollIntoView ({block: "start"});
			}
		}
	}
function zoomPageShown (theInfo) {

	/*  A page was put in the window. The shell has already scrolled it
		to the tab's place, at whatever size the last page was drawn at.
		If this page's size is another one, a tab on another site say,
		the size is set now, before anything is painted, and the scroll
		is done again. The tab's place was measured at the size the tab
		was last seen at; if the size has changed since, in another tab
		on the same site, the place is scaled to match, which is close.  */

	zoomFinishGesture (); //a pinch that was still settling belongs to the page before
	const theTab = theInfo.tab;
	const flApplied = zoomFlApplies;
	zoomFlApplies = zoomDoesApply (theInfo);
	const thePercent = (zoomFlApplies) ? zoomGetPercentFor (theInfo.url) : 100;
	var flScroll = thePercent !== zoomPercent, y = theTab.scrollY;
	if (flScroll) {
		zoomHideBadge ();
		}
	zoomApply (thePercent);
	if ((theTab.zoomPercent !== undefined) && (theTab.zoomPercent !== thePercent) && (y > 0)) {
		y = Math.round (y * thePercent / theTab.zoomPercent);
		theTab.scrollY = y;
		flScroll = true;
		}
	theTab.zoomPercent = thePercent;
	if (flScroll) {
		zoomScrollTo (theTab, y);
		}
	if (zoomFlApplies !== flApplied) {
		["zoom.bigger", "zoom.smaller", "zoom.actualSize"].forEach (function (theName) {
			bonbon.setCommandState (theName, {enabled: zoomFlApplies});
			});
		}
	}
function zoomRefresh () { //a pref changed, here or in a feature that keeps sizes: the page in the window catches up
	if ((zoomTarget !== undefined) || !zoomFlApplies) { //not under the reader's fingers
		return;
		}
	const theTab = bonbon.currentTab ();
	if (theTab !== undefined) {
		const thePercent = zoomGetPercentFor (theTab.url);
		if (thePercent !== zoomPercent) {
			zoomHideBadge ();
			zoomApply (thePercent, zoomGetAnchorY ());
			zoomNoteTab ();
			}
		}
	}

bonbon.addPreference ({section: "Text size", key: "zoom.percent", label: "Text size", description: "A percent of the stylesheet's own size. Pinch the page, or use Bigger and Smaller in the View menu, to change it as you read.", type: "range", min: zoomMin, max: zoomMax, step: zoomStep, default: zoomDefault});

bonbon.addCommand ({name: "zoom.bigger", label: "Bigger", accelerator: "CmdOrCtrl+=", menu: "View", enabled: false, fn: zoomBigger});
bonbon.addCommand ({name: "zoom.smaller", label: "Smaller", accelerator: "CmdOrCtrl+-", menu: "View", enabled: false, fn: zoomSmaller});
bonbon.addCommand ({name: "zoom.actualSize", label: "Actual Size", accelerator: "CmdOrCtrl+0", menu: "View", enabled: false, fn: zoomActualSize});

window.addEventListener ("wheel", zoomWheel, {passive: false, capture: true}); //not passive, so it can be canceled
document.addEventListener ("touchstart", zoomTouchStart, {passive: true});
document.addEventListener ("touchmove", zoomTouchMove, {passive: false});
document.addEventListener ("touchend", zoomTouchEnd, {passive: true});
document.addEventListener ("touchcancel", zoomTouchEnd, {passive: true});
document.addEventListener ("keydown", zoomKeyDown);

new ResizeObserver (zoomFitTables).observe (bonbon.getPageColumn ()); //12/5/26 by CC -- the window, the calendar, another stylesheet, a page arriving: whatever changes the room a table has

bonbon.on ("pageShown", zoomPageShown);
bonbon.on ("windowWillClose", zoomFinishGesture);
bonbon.prefs.onChange (zoomRefresh);
