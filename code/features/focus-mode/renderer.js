/*  focusMode -- 12/5/26 by CC -- hide all the chrome and leave only the page text, centered.  The mouse at the top edge of the window slides the chrome back in while it's there; Escape leaves  */

var focusModeMsHint = 2000; //how long "Esc to leave" stays after going in
var focusModeEdgeHeight = 8; //pixels at the top of the window that bring the chrome back
var focusModeHintTimer, focusModeHint;
var focusModeFlPeeking = false, focusModeFlWasOn = false;
var focusModeMouseY = 500; //where the mouse last was in the window

function focusModeIsOn () {
	return (bonbon.prefs.get ("focus-mode.flOn") === true);
	}

function focusModeSetPeek (flPeek) {
	if (flPeek !== focusModeFlPeeking) {
		focusModeFlPeeking = flPeek;
		document.body.classList.toggle ("focusmodePeek", flPeek);
		}
	}

function focusModeShowHint () { //a small "Esc to leave", fades after two seconds
	if (focusModeHint === undefined) {
		focusModeHint = document.createElement ("div");
		focusModeHint.className = "divFocusModeHint";
		focusModeHint.textContent = "Esc to leave";
		document.body.appendChild (focusModeHint);
		}
	clearTimeout (focusModeHintTimer);
	focusModeHint.classList.add ("showing");
	focusModeHintTimer = setTimeout (function () {
		focusModeHint.classList.remove ("showing");
		}, focusModeMsHint);
	}

function focusModeHideHint () {
	clearTimeout (focusModeHintTimer);
	if (focusModeHint !== undefined) {
		focusModeHint.classList.remove ("showing");
		}
	}

function focusModeApply () {
	const flOn = focusModeIsOn ();
	document.body.classList.toggle ("focusmodeOn", flOn);
	if (!flOn) {
		focusModeSetPeek (false);
		}
	bonbon.setCommandState ("focus-mode.toggle", {checked: flOn});
	if (flOn !== focusModeFlWasOn) {
		focusModeFlWasOn = flOn;
		if (flOn && bonbon.prefs.get ("focus-mode.flHint")) {
			focusModeShowHint ();
			}
		else {
			focusModeHideHint ();
			}
		}
	bonbon.updateChromeHeight ();
	}

function focusModeToggle () {
	bonbon.prefs.set ("focus-mode.flOn", !focusModeIsOn ());
	}

function focusModeChromeIsBusy () { //something in the chrome is being used: a field has the focus, a menu or panel is open
	const theChrome = document.querySelector (".divChrome");
	if (theChrome.contains (document.activeElement) && (document.activeElement.tagName === "INPUT")) {
		return (true);
		}
	return (theChrome.querySelector (".divMoreMenu.showing, .divStylesheetsPanel.showing, .divTypeahead.showing") !== null);
	}

bonbon.addPreference ({section: "Focus mode", key: "focus-mode.flOn", label: "Focus mode: hide everything but the page", description: "Tabs, address bar, bookmarks and sidebar go away. Move the mouse to the top of the window to bring them back; Escape leaves.", type: "checkbox", default: false});
bonbon.addPreference ({section: "Focus mode", key: "focus-mode.flHint", label: "Say how to leave when going in", type: "checkbox", default: true});

bonbon.addCommand ({name: "focus-mode.toggle", label: "Focus Mode", accelerator: "CmdOrCtrl+Shift+F", menu: "View", flMoreMenu: true, type: "checkbox", checked: bonbon.prefs.get ("focus-mode.flOn", false), fn: focusModeToggle});

bonbon.prefs.onChange (function (theKey) {
	if (theKey.indexOf ("focus-mode.") === 0) {
		focusModeApply ();
		}
	});

document.addEventListener ("mousemove", function (event) {
	focusModeMouseY = event.clientY;
	if (!focusModeIsOn ()) {
		return;
		}
	const theChrome = document.querySelector (".divChrome");
	if (event.clientY <= focusModeEdgeHeight) {
		focusModeSetPeek (true);
		}
	else if (focusModeFlPeeking && (event.clientY > theChrome.offsetHeight + 2) && !focusModeChromeIsBusy ()) {
		focusModeSetPeek (false);
		}
	});

document.addEventListener ("mouseout", function (event) { //12/5/26 by CC -- the mouse flew up and out of the window: its last move inside was probably a few pixels short of the edge
	if (focusModeIsOn () && (event.relatedTarget === null) && (event.clientY <= focusModeEdgeHeight * 4)) {
		focusModeSetPeek (true);
		}
	});

bonbon.on ("pageShown", function (info) { //12/5/26 by CC
	if (!focusModeIsOn () || !info.flCurrent) {
		return;
		}
	const inputAddress = document.querySelector (".inputAddress");
	if (info.kind === "empty") { //a new tab wants an address: bring the chrome in so the field can have the focus
		focusModeSetPeek (true);
		inputAddress.focus ();
		}
	else if (document.activeElement === inputAddress) { //the address was typed and the page came: get out of the way unless the mouse is on the chrome
		inputAddress.blur ();
		if (focusModeMouseY > document.querySelector (".divChrome").offsetHeight + 2) {
			focusModeSetPeek (false);
			}
		}
	});

var focusModeFlPanelAtEscape = false; //12/5/26 by CC -- one of the shell's panels was up when the Escape key went down; by the time the key gets to us the panel's own listener has closed it
window.addEventListener ("keydown", function (event) {
	if (event.key === "Escape") {
		focusModeFlPanelAtEscape = document.querySelector (".divStylesheetsPanel.showing, .divMoreMenu.showing, .divPrefsPanel") !== null;
		}
	}, true);
window.addEventListener ("keydown", function (event) { //12/5/26 by CC -- on the window, not the document, so it's heard after every other feature has had the key: an Escape that closed the library, stopped the reading aloud or put a link's preview away was leaving focus mode too, two things for one key. Whoever uses an Escape calls preventDefault, see isPanelOpen in featureApi.js. (It doesn't ask isPanelOpen itself: the find bar open with the focus in the page is a panel, and Escape there has nothing else to do but leave)
	if ((event.key === "Escape") && focusModeIsOn () && !event.defaultPrevented) {
		const theTarget = event.target;
		const flInField = (theTarget.tagName === "INPUT") || (theTarget.tagName === "TEXTAREA") || (theTarget.isContentEditable === true);
		if (!flInField && !focusModeFlPanelAtEscape) { //Escape in the find bar or a panel closes that first
			bonbon.prefs.set ("focus-mode.flOn", false);
			}
		}
	});

bonbon.on ("startup", focusModeApply);
focusModeApply (); //the window opens already in focus mode when the reader left it on
