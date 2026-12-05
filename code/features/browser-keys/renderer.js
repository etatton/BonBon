/*  browserKeys -- 12/5/26 by CC -- the keys a browser has that BonBon was missing: Open Location, the tab keys, Reopen Closed Tab, Print and Save as PDF. See readme.md  */

const browserKeysMaxClosed = 25; //how many closed tabs Reopen Closed Tab can go back through
const browserKeysKeyScrollY = "browserKeysScrollY"; //on a tab: where it was scrolled when it closed
const browserKeysKeyReopen = "browserKeysReopen"; //on a reopened tab: {url, scrollY}, until its page comes or fails
var browserKeysClosedTabs = []; //newest last: {url, title, scrollY, ixTab}
var browserKeysFlPrintable; //what the Print commands were last told, so the menu bar is rebuilt only when it changes
var browserKeysFlCanReopen;

function browserKeysOpenLocation () {
	const theInput = document.querySelector (".inputAddress");
	if (theInput !== null) {
		theInput.focus ();
		theInput.select ();
		}
	}

function browserKeysSelectTab (ixTab) { //a tab that isn't there is ignored, as Chrome does
	const theTabs = bonbon.getTabs ();
	if ((ixTab >= 0) && (ixTab < theTabs.length)) {
		bonbon.switchToTab (ixTab);
		}
	}
function browserKeysSelectLastTab () {
	browserKeysSelectTab (bonbon.getTabs ().length - 1);
	}
function browserKeysStepTab (ctSteps) { //the strip is a loop
	const theTabs = bonbon.getTabs ();
	if (theTabs.length > 1) {
		const ixCurrent = theTabs.indexOf (bonbon.currentTab ());
		bonbon.switchToTab ((ixCurrent + ctSteps + theTabs.length) % theTabs.length);
		}
	}

function browserKeysIsPrintable (theTab) { //an empty tab, a page that hasn't come, a PDF (the viewer has its own printing) and a download have nothing to print
	if ((theTab === undefined) || (theTab.url === undefined)) {
		return (false);
		}
	return (["markdown", "viewSource", "html", "xml", "text", "image", "handler"].indexOf (bonbon.getPageInfo (theTab).kind) !== -1);
	}
function browserKeysUpdateState () {
	const flPrintable = browserKeysIsPrintable (bonbon.currentTab ());
	if (flPrintable !== browserKeysFlPrintable) {
		browserKeysFlPrintable = flPrintable;
		bonbon.setCommandState ("browserKeys.print", {enabled: flPrintable});
		bonbon.setCommandState ("browserKeys.savePdf", {enabled: flPrintable});
		}
	const flCanReopen = browserKeysClosedTabs.length > 0;
	if (flCanReopen !== browserKeysFlCanReopen) {
		browserKeysFlCanReopen = flCanReopen;
		bonbon.setCommandState ("browserKeys.reopenTab", {enabled: flCanReopen});
		}
	}

function browserKeysPrint () {
	if (browserKeysIsPrintable (bonbon.currentTab ())) {
		bonbon.invoke ("browser-keys.print");
		}
	}
function browserKeysSavePdf () {
	const theTab = bonbon.currentTab ();
	if (browserKeysIsPrintable (theTab)) {
		bonbon.invoke ("browser-keys.savePdf", theTab.title).catch (function (err) {
			console.log ("browserKeysSavePdf: err.message == " + err.message);
			});
		}
	}

function browserKeysReopenTab () {
	const theClosed = browserKeysClosedTabs.pop ();
	if (theClosed !== undefined) {
		bonbon.loadUrl (theClosed.url, {newTab: true}); //opens right after the tab in front, and in front
		const theTab = bonbon.currentTab ();
		theTab [browserKeysKeyReopen] = {url: theClosed.url, scrollY: theClosed.scrollY}; //the pageLoaded below puts it back, if it's that page that comes
		const ixFrom = bonbon.getTabs ().indexOf (theTab);
		bonbon.moveTab (ixFrom, Math.min (theClosed.ixTab, bonbon.getTabs ().length - 1)); //at its old place in the strip
		browserKeysUpdateState ();
		}
	}

bonbon.on ("pageWillUnload", function (info) { //a tab that's closing says where it was scrolled; the window's scroll is the tab's only while it's in front
	if ((info.urlNext === undefined) && (info.tab.url !== undefined)) {
		info.tab [browserKeysKeyScrollY] = info.scrollY;
		}
	});
bonbon.on ("tabClosed", function (info) {
	const theTab = info.tab;
	if ((theTab.url !== undefined) && (theTab.kind !== "loading")) {
		const scrollY = (theTab [browserKeysKeyScrollY] === undefined) ? theTab.scrollY : theTab [browserKeysKeyScrollY];
		browserKeysClosedTabs.push ({url: theTab.url, title: theTab.title, scrollY, ixTab: info.ixTab});
		while (browserKeysClosedTabs.length > browserKeysMaxClosed) {
			browserKeysClosedTabs.shift ();
			}
		}
	browserKeysUpdateState ();
	});
bonbon.on ("pageLoaded", function (info) { //a reopened tab opens where it was
	const theReopen = info.tab [browserKeysKeyReopen];
	if (theReopen !== undefined) {
		delete info.tab [browserKeysKeyReopen]; //12/5/26 by CC -- always; a later page in this tab opens at the top
		if (info.url === theReopen.url) {
			info.tab.scrollY = theReopen.scrollY;
			}
		}
	});
bonbon.on ("pageLoadFailed", function (info) { //the reopened page didn't come
	delete info.tab [browserKeysKeyReopen];
	});
function browserKeysMarkSamePageLinks () { //a link to a place in this same page is no address worth printing; the shell has made its href absolute, so it's marked here and the print stylesheet skips it
	const theTab = bonbon.currentTab ();
	if ((theTab === undefined) || (theTab.url === undefined)) {
		return;
		}
	const urlPage = theTab.url.split ("#") [0];
	document.querySelectorAll (".divPage a[href]").forEach (function (theLink) {
		const theHref = theLink.getAttribute ("href");
		theLink.classList.toggle ("aBrowserKeysSamePage", (theHref.charAt (0) === "#") || ((theHref.indexOf ("#") !== -1) && (theHref.split ("#") [0] === urlPage)));
		});
	}
bonbon.on ("pageShown", function () {
	browserKeysUpdateState ();
	browserKeysMarkSamePageLinks ();
	});
bonbon.on ("tabSwitched", browserKeysUpdateState);
bonbon.on ("pageLoadFailed", browserKeysUpdateState);

//the menu bar allows one key to an item; Ctrl+Tab and Ctrl+Shift+Tab, the other keys for the next and previous tab, are heard here
window.addEventListener ("keydown", function (event) {
	if ((event.key === "Tab") && event.ctrlKey && !event.altKey && !event.metaKey && bonbon.prefs.get ("browserKeys.flCtrlTab")) {
		event.preventDefault ();
		browserKeysStepTab (event.shiftKey ? -1 : 1);
		}
	else { //Select Tab 1 to 8 (CmdOrCtrl+1 to 8) have no menu items, as in other browsers
		const flCmdOrCtrl = navigator.platform.startsWith ("Mac") ? (event.metaKey && !event.ctrlKey) : (event.ctrlKey && !event.metaKey);
		if (flCmdOrCtrl && !event.altKey && !event.shiftKey && (event.key >= "1") && (event.key <= "8")) {
			event.preventDefault ();
			browserKeysSelectTab (Number (event.key) - 1);
			}
		}
	}, true);

bonbon.addPreference ({section: "Tabs and printing", key: "browserKeys.flCtrlTab", label: "Control-Tab changes tabs", description: "Control-Tab goes to the next tab, Control-Shift-Tab to the one before.", type: "checkbox", default: true});
bonbon.addPreference ({section: "Tabs and printing", key: "browserKeys.flPrintLinks", label: "Print the address after each link", description: "On paper a link can't be clicked, so its address is printed after its words.", type: "checkbox", default: true});

function browserKeysApplyPrefs () {
	document.body.classList.toggle ("browserKeysPrintLinks", bonbon.prefs.get ("browserKeys.flPrintLinks"));
	}
bonbon.prefs.onChange (function (theKey) {
	if (theKey === "browserKeys.flPrintLinks") {
		browserKeysApplyPrefs ();
		}
	});

bonbon.addCommand ({name: "browserKeys.openLocation", label: "Open Location...", accelerator: "CmdOrCtrl+L", menu: "File", fn: browserKeysOpenLocation});
bonbon.addCommand ({name: "browserKeys.print", label: "Print...", accelerator: "CmdOrCtrl+P", menu: "File", enabled: false, fn: browserKeysPrint});
bonbon.addCommand ({name: "browserKeys.savePdf", label: "Save as PDF...", menu: "File", enabled: false, fn: browserKeysSavePdf});

const browserKeysFlMac = navigator.platform.startsWith ("Mac"); //12/5/26 by CC -- the keys for the next and previous tab are the system's browsers' own: Cmd-Option-arrow on the Mac, Ctrl+PageDown and Ctrl+PageUp everywhere else. They were Ctrl+Alt+arrow off the Mac too, which belongs to the system there: it changes workspaces on a Linux desktop (the window manager takes it and the app never hears it) and turned the screen on its side under Windows' older display drivers
bonbon.addCommand ({name: "browserKeys.nextTab", label: "Next Tab", accelerator: (browserKeysFlMac) ? "Cmd+Alt+Right" : "Ctrl+PageDown", menu: "Tab", fn: function () {browserKeysStepTab (1);}});
bonbon.addCommand ({name: "browserKeys.previousTab", label: "Previous Tab", accelerator: (browserKeysFlMac) ? "Cmd+Alt+Left" : "Ctrl+PageUp", menu: "Tab", fn: function () {browserKeysStepTab (-1);}});
bonbon.addCommand ({name: "browserKeys.reopenTab", label: "Reopen Closed Tab", accelerator: "CmdOrCtrl+Shift+T", menu: "Tab", enabled: false, fn: browserKeysReopenTab});
bonbon.addCommand ({name: "browserKeys.lastTab", label: "Select Last Tab", accelerator: "CmdOrCtrl+9", menu: "Tab", fn: browserKeysSelectLastTab});

bonbon.on ("startup", function () {
	browserKeysApplyPrefs ();
	browserKeysUpdateState ();
	});
