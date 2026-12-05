/*  library/renderer.js -- 12/5/26 by CC

	THE LIBRARY, the window's side. The app keeps a copy of every
	Markdown page the reader visits (main.js here), and answers with the
	copy when a page can't be fetched. What's drawn in the window:

	A line above a page that came from the library, "Offline copy saved
	..." with Retry, so the reader always knows they're not looking at
	the page as it is now.

	Save Page Offline and Save This Site Offline... in the File menu. A
	small box in the corner says what happened, and for a site shows how
	far along it is, with Cancel.

	The Library, a panel over the window like Preferences: what's kept,
	by site, with a box to find a page by its title, what each takes on
	disk, and ways to remove a page, a site or everything.

	Titles and addresses come from the pages, which aren't ours, so
	everything here is drawn with textContent, never as HTML.  */

const libraryMaxRows = 400; //the Library draws this many pages at most; the box finds the rest
const libraryCollapseOver = 150; //with more pages than this, the sites start closed
const libraryMsNotice = 4500;

var libraryServed = {}; //address -> {when, message, time}: the app said it answered with its copy; pageLoaded picks it up. 12/5/26 by CC -- the address without its #fragment, on both sides
var libraryStatusBox, libraryStatusTimer; //the box in the corner
var libraryPanel, libraryList, libraryFilterText = "", libraryClosedSites = {}, libraryOpenSites = {}; //the Library panel, what the app last said is kept, what's typed in its box, and the sites the reader closed or opened
var libraryConfirmBox, libraryConfirmCallback;
var libraryCanSave; //whether the tab in front holds a page that can be saved; the two commands are gray when it doesn't
var libraryEvictTimer;

function libraryElement (theTag, theClass, theText) {
	const theElement = document.createElement (theTag);
	if (theClass !== undefined) {
		theElement.className = theClass;
		}
	if (theText !== undefined) {
		theElement.textContent = theText;
		}
	return (theElement);
	}
function libraryIsWebUrl (theUrl) {
	return ((typeof theUrl === "string") && /^https?:\/\//i.test (theUrl));
	}
function libraryGetHost (theUrl) { //example.com, for the reader's eyes
	try {
		return (new URL (theUrl).host);
		}
	catch (err) {
		return (String (theUrl));
		}
	}
function libraryFormatSize (ctBytes) {
	if (ctBytes < 1024) {
		return (ctBytes + " bytes");
		}
	if (ctBytes < (1024 * 1024)) {
		return (Math.round (ctBytes / 1024) + " KB");
		}
	return ((Math.round (ctBytes / (1024 * 1024) * 10) / 10) + " MB");
	}
function libraryFormatDate (theWhen, flWithTime) {
	const theDate = new Date (theWhen);
	if (isNaN (theDate.getTime ())) {
		return ("");
		}
	return ((flWithTime) ? theDate.toLocaleString (undefined, {dateStyle: "medium", timeStyle: "short"}) : theDate.toLocaleDateString (undefined, {dateStyle: "medium"}));
	}
function libraryWithoutHash (theUrl) { //12/5/26 by CC
	const ix = theUrl.indexOf ("#");
	return ((ix === -1) ? theUrl : theUrl.substr (0, ix));
	}
function libraryPlural (ct, theWord) {
	return (ct.toLocaleString () + " " + theWord + ((ct === 1) ? "" : "s"));
	}

//the line above a page that came from the library

function libraryDrawBanner (theInfo) {
	const thePageColumn = bonbon.getPageColumn ();
	const theHolder = (thePageColumn === null) ? null : thePageColumn.querySelector (".page");
	if (theHolder === null) {
		return;
		}
	const theOld = theHolder.querySelector (".divLibraryBanner");
	if (theOld !== null) {
		theOld.remove ();
		}
	const theRecord = theInfo.tab.libraryOffline;
	if ((theRecord === undefined) || (theInfo.kind !== "markdown") || !theInfo.flCurrent) {
		return;
		}
	const divLibraryBanner = libraryElement ("div", "divLibraryBanner");
	const iBanner = libraryElement ("i", "fas fa-archive iLibraryBanner");
	const divText = libraryElement ("div", "divLibraryBannerText", "Offline copy saved " + libraryFormatDate (theRecord.when, true) + ".");
	if (typeof theRecord.message === "string") {
		divLibraryBanner.title = theRecord.message; //why the page itself didn't come, in the server's words when it gave any
		}
	const divRetry = libraryElement ("div", "divLibraryBannerRetry", "Retry");
	divRetry.setAttribute ("role", "button");
	divRetry.tabIndex = 0;
	function retry () {
		bonbon.reload ();
		}
	divRetry.addEventListener ("click", retry);
	divRetry.addEventListener ("keydown", function (event) {
		if ((event.key === "Enter") || (event.key === " ")) {
			event.preventDefault ();
			retry ();
			}
		});
	divLibraryBanner.appendChild (iBanner);
	divLibraryBanner.appendChild (divText);
	divLibraryBanner.appendChild (divRetry);
	theHolder.insertBefore (divLibraryBanner, theHolder.firstChild);
	}

//the box in the corner

function libraryHideStatus () {
	if (libraryStatusTimer !== undefined) {
		clearTimeout (libraryStatusTimer);
		libraryStatusTimer = undefined;
		}
	if (libraryStatusBox !== undefined) {
		libraryStatusBox.remove ();
		libraryStatusBox = undefined;
		}
	}
function libraryShowStatus (theText, theOptions) { //{fraction, labelButton, onButton, flStay}: a line of words, and maybe a bar and a button; it goes away by itself unless flStay
	if (theOptions === undefined) {
		theOptions = {};
		}
	if (libraryStatusTimer !== undefined) {
		clearTimeout (libraryStatusTimer);
		libraryStatusTimer = undefined;
		}
	if (libraryStatusBox === undefined) {
		libraryStatusBox = libraryElement ("div", "divLibraryStatus");
		document.body.appendChild (libraryStatusBox);
		}
	libraryStatusBox.textContent = "";
	const divRow = libraryElement ("div", "divLibraryStatusRow");
	divRow.appendChild (libraryElement ("div", "divLibraryStatusText", theText));
	if (theOptions.labelButton !== undefined) {
		const divButton = libraryElement ("div", "buttonLibrary buttonLibraryStatus", theOptions.labelButton);
		divButton.addEventListener ("click", theOptions.onButton);
		divRow.appendChild (divButton);
		}
	else if (theOptions.flStay !== true) {
		const iClose = libraryElement ("i", "fas fa-times buttonLibraryStatusClose");
		iClose.title = "Close";
		iClose.addEventListener ("click", libraryHideStatus);
		divRow.appendChild (iClose);
		}
	libraryStatusBox.appendChild (divRow);
	if (theOptions.fraction !== undefined) {
		const divBar = libraryElement ("div", "divLibraryStatusBar");
		const divFill = libraryElement ("div", "divLibraryStatusBarFill");
		divFill.style.width = Math.round (Math.max (0, Math.min (1, theOptions.fraction)) * 100) + "%";
		divBar.appendChild (divFill);
		libraryStatusBox.appendChild (divBar);
		}
	if (theOptions.flStay !== true) {
		libraryStatusTimer = setTimeout (libraryHideStatus, libraryMsNotice);
		}
	}

//a question, in the middle of the window

function libraryHideConfirm () {
	if (libraryConfirmBox !== undefined) {
		libraryConfirmBox.remove ();
		libraryConfirmBox = undefined;
		libraryConfirmCallback = undefined;
		}
	}
function libraryAnswerConfirm (flYes) {
	const theCallback = libraryConfirmCallback;
	libraryHideConfirm ();
	if (flYes && (theCallback !== undefined)) {
		theCallback ();
		}
	}
function libraryConfirm (theText, labelOk, theCallback) { //theCallback is called only when the reader says yes
	libraryHideConfirm ();
	libraryConfirmBox = libraryElement ("div", "divLibraryConfirm");
	libraryConfirmBox.dataset.bonbonPanel = "library"; //12/5/26 by CC
	const divBox = libraryElement ("div", "divLibraryConfirmBox");
	divBox.appendChild (libraryElement ("div", "divLibraryConfirmText", theText));
	const divButtons = libraryElement ("div", "divLibraryConfirmButtons");
	const buttonCancel = libraryElement ("div", "buttonLibrary buttonLibraryCancel", "Cancel");
	const buttonOk = libraryElement ("div", "buttonLibrary buttonLibraryOk", labelOk);
	buttonCancel.addEventListener ("click", function () {
		libraryAnswerConfirm (false);
		});
	buttonOk.addEventListener ("click", function () {
		libraryAnswerConfirm (true);
		});
	divButtons.appendChild (buttonCancel);
	divButtons.appendChild (buttonOk);
	divBox.appendChild (divButtons);
	libraryConfirmBox.appendChild (divBox);
	libraryConfirmBox.addEventListener ("click", function (event) {
		if (event.target === libraryConfirmBox) {
			libraryAnswerConfirm (false);
			}
		event.stopPropagation ();
		});
	libraryConfirmCallback = theCallback;
	document.body.appendChild (libraryConfirmBox);
	}

//the two commands in the File menu

function libraryGetSaveablePage () { //the page in front, when it's one the library keeps: a Markdown page from the web
	const theInfo = bonbon.getPageInfo ();
	return (((theInfo.kind === "markdown") && libraryIsWebUrl (theInfo.url)) ? theInfo : undefined);
	}
function librarySavePageCommand () {
	const theInfo = libraryGetSaveablePage ();
	if (theInfo === undefined) {
		libraryShowStatus ("Only a Markdown page on the web can be saved for reading offline.");
		return;
		}
	libraryShowStatus ("Saving this page for reading offline…", {flStay: true});
	bonbon.invoke ("library.savePage", theInfo.url).then (function (theResult) {
		if (!theResult.flOk) {
			libraryShowStatus ("Can't save the page. " + theResult.message);
			return;
			}
		var theText = "Saved for reading offline";
		if (theResult.ctImages > 0) {
			theText += ", with its " + ((theResult.ctImages === 1) ? "picture" : theResult.ctImages + " pictures");
			}
		theText += ".";
		if (theResult.ctImagesFailed > 0) {
			theText += " " + libraryPlural (theResult.ctImagesFailed, "picture") + " couldn't be fetched.";
			}
		libraryShowStatus (theText);
		libraryRefreshPanel ();
		}, function (err) {
			libraryShowStatus ("Can't save the page. " + err.message);
			});
	}
function librarySaveSite (flConfirmed) {
	const theInfo = bonbon.getPageInfo ();
	if (!libraryIsWebUrl (theInfo.url) || (theInfo.kind === "viewSource")) {
		libraryShowStatus ("There's no site in this tab to save.");
		return;
		}
	bonbon.invoke ("library.saveSite", {url: theInfo.url, flConfirmed}).then (function (theResult) {
		if (theResult.flStarted) {
			return; //the app reports as it goes, see librarySiteProgress
			}
		if (theResult.flNeedsConfirm) {
			libraryConfirm (libraryGetHost (theResult.site) + " has " + theResult.ctPages.toLocaleString () + " pages. Saving them all takes a while, and asks a lot of the site. Save them anyway?", "Save " + theResult.ctPages.toLocaleString () + " Pages", function () {
				librarySaveSite (true);
				});
			return;
			}
		libraryShowStatus (theResult.message);
		}, function (err) {
			libraryShowStatus ("Can't save the site. " + err.message);
			});
	}
function librarySiteProgress (theProgress) { //from the app, as each page of the site is saved
	const theHost = libraryGetHost (theProgress.site);
	if (!theProgress.flDone) {
		libraryShowStatus ("Saving " + theHost + " for reading offline: " + theProgress.ctDone.toLocaleString () + " of " + libraryPlural (theProgress.ctTotal, "page"), {
			flStay: true,
			fraction: (theProgress.ctTotal === 0) ? 0 : theProgress.ctDone / theProgress.ctTotal,
			labelButton: "Cancel",
			onButton: function () {
				bonbon.invoke ("library.cancelSite");
				}
			});
		return;
		}
	var theText = ((theProgress.flFull) ? "Stopped: the pages you've saved take " + libraryFormatSize (theProgress.sizePinned) + ", twice what Preferences gives the library. " : "") + ((theProgress.flCancelled) ? ((theProgress.flFull) ? "" : "Stopped. ") + libraryPlural (theProgress.ctSaved, "page") + " from " + theHost + ((theProgress.ctSaved === 1) ? " was" : " were") + " saved." : "Saved " + libraryPlural (theProgress.ctSaved, "page") + " from " + theHost + " for reading offline."); //12/5/26 by CC -- flFull: the app stopped it, see getPinnedCeiling in main.js
	if (theProgress.ctFailed > 0) {
		theText += " " + theProgress.ctFailed.toLocaleString () + ((theProgress.ctFailed === 1) ? " wasn't a page, or didn't come." : " weren't pages, or didn't come.");
		}
	libraryShowStatus (theText);
	libraryRefreshPanel ();
	}
function libraryUpdateCommands () { //gray in the menu when there's nothing in front to save
	const flCanSave = libraryGetSaveablePage () !== undefined;
	if (flCanSave !== libraryCanSave) {
		libraryCanSave = flCanSave;
		bonbon.setCommandState ("library.savePage", {enabled: flCanSave});
		bonbon.setCommandState ("library.saveSite", {enabled: flCanSave});
		}
	}

//the Library

function libraryHidePanel () {
	if (libraryPanel !== undefined) {
		libraryPanel.remove ();
		libraryPanel = undefined;
		}
	}
function libraryGetMatches () { //the pages that match what's in the box, grouped: [{site, pages, size}], sites by name, pages newest first
	const theWords = libraryFilterText.toLowerCase ().split (/\s+/).filter (function (theWord) {
		return (theWord.length > 0);
		});
	const theSites = {};
	libraryList.pages.forEach (function (thePage) {
		const theText = (String (thePage.title) + " " + thePage.url).toLowerCase ();
		const flMatch = theWords.every (function (theWord) {
			return (theText.indexOf (theWord) !== -1);
			});
		if (flMatch) {
			if (theSites [thePage.site] === undefined) {
				theSites [thePage.site] = {site: thePage.site, pages: [], size: 0};
				}
			theSites [thePage.site].pages.push (thePage);
			theSites [thePage.site].size += thePage.size;
			}
		});
	const theGroups = Object.keys (theSites).sort ().map (function (theSite) {
		return (theSites [theSite]);
		});
	theGroups.forEach (function (theGroup) {
		theGroup.pages.sort (function (a, b) {
			return ((a.when > b.when) ? -1 : ((a.when < b.when) ? 1 : 0));
			});
		});
	return (theGroups);
	}
function libraryDrawRow (thePage) {
	const divRow = libraryElement ("div", "divLibraryRow");
	divRow.dataset.id = thePage.id;
	const iPin = libraryElement ("i", "fas fa-thumbtack buttonLibraryPin" + ((thePage.flPinned) ? " pinned" : ""));
	iPin.title = (thePage.flPinned) ? "Saved by you, and kept until you remove it. Click to let it go when the library is full." : "Kept until the library is full. Click to keep it for good.";
	iPin.addEventListener ("click", function () {
		bonbon.invoke ("library.setPinned", thePage.id, !thePage.flPinned).then (libraryRefreshPanel);
		});
	const aTitle = libraryElement ("a", "aLibraryTitle", String (thePage.title));
	aTitle.href = thePage.url;
	aTitle.title = thePage.url;
	aTitle.addEventListener ("click", function (event) {
		event.preventDefault ();
		libraryHidePanel ();
		bonbon.loadUrl (thePage.url, {newTab: event.metaKey || event.ctrlKey});
		});
	const divDate = libraryElement ("div", "divLibraryDate", libraryFormatDate (thePage.when, false));
	const divSize = libraryElement ("div", "divLibrarySize", libraryFormatSize (thePage.size));
	const iRemove = libraryElement ("i", "fas fa-times buttonLibraryRemove");
	iRemove.title = "Remove this page from the library";
	iRemove.addEventListener ("click", function () {
		bonbon.invoke ("library.removePage", thePage.id).then (libraryRefreshPanel);
		});
	divRow.appendChild (iPin);
	divRow.appendChild (aTitle);
	divRow.appendChild (divDate);
	divRow.appendChild (divSize);
	divRow.appendChild (iRemove);
	return (divRow);
	}
function libraryDrawList () {
	if ((libraryPanel === undefined) || (libraryList === undefined)) {
		return;
		}
	const divSummary = libraryPanel.querySelector (".divLibrarySummary");
	const divBody = libraryPanel.querySelector (".divLibraryBody");
	const buttonClear = libraryPanel.querySelector (".buttonLibraryClear");
	divSummary.textContent = (libraryList.ctPages === 0) ? "" : libraryPlural (libraryList.ctPages, "page") + ", " + libraryFormatSize (libraryList.size) + " on disk";
	if ((libraryList.ctPages > 0) && (libraryList.sizePinned > libraryList.maxBytes)) { //12/5/26 by CC -- the pages the reader saved don't count against the size in Preferences, so it's said when they alone are past it
		divSummary.textContent += ". The pages you saved take " + libraryFormatSize (libraryList.sizePinned) + ", more than the " + libraryFormatSize (libraryList.maxBytes) + " set in Preferences.";
		}
	buttonClear.classList.toggle ("hidden", libraryList.ctPages === 0);
	divBody.textContent = "";
	if (libraryList.ctPages === 0) {
		divBody.appendChild (libraryElement ("div", "divLibraryEmpty", (bonbon.prefs.get ("library.flOn")) ? "Nothing's here yet. The pages you read are kept here, so you can read them again without the network." : "Nothing's here. Keeping the pages you read is turned off in Preferences."));
		return;
		}
	const theGroups = libraryGetMatches ();
	if (theGroups.length === 0) {
		divBody.appendChild (libraryElement ("div", "divLibraryEmpty", "No page in the library has that in its title."));
		return;
		}
	const flFiltered = libraryFilterText.trim ().length > 0;
	var ctRows = 0, ctNotDrawn = 0;
	theGroups.forEach (function (theGroup) {
		const flClosed = (flFiltered) ? false : ((libraryList.ctPages > libraryCollapseOver) ? (libraryOpenSites [theGroup.site] !== true) : (libraryClosedSites [theGroup.site] === true));
		const divSite = libraryElement ("div", "divLibrarySite" + ((flClosed) ? " closed" : ""));
		divSite.dataset.site = theGroup.site;
		const divSiteHeader = libraryElement ("div", "divLibrarySiteHeader");
		const divSiteName = libraryElement ("div", "divLibrarySiteName");
		divSiteName.appendChild (libraryElement ("i", "fas " + ((flClosed) ? "fa-caret-right" : "fa-caret-down") + " iLibrarySiteCaret"));
		divSiteName.appendChild (document.createTextNode (libraryGetHost (theGroup.site)));
		divSiteName.addEventListener ("click", function () {
			if (flClosed) {
				libraryOpenSites [theGroup.site] = true;
				delete libraryClosedSites [theGroup.site];
				}
			else {
				libraryClosedSites [theGroup.site] = true;
				delete libraryOpenSites [theGroup.site];
				}
			libraryDrawList ();
			});
		const divSiteFacts = libraryElement ("div", "divLibrarySiteFacts", libraryPlural (theGroup.pages.length, "page") + ", " + libraryFormatSize (theGroup.size));
		const buttonRemoveSite = libraryElement ("div", "buttonLibrary buttonLibraryRemoveSite", "Remove Site");
		buttonRemoveSite.addEventListener ("click", function () {
			libraryConfirm ("Remove every page from " + libraryGetHost (theGroup.site) + " from the library? The ones you saved yourself go too.", "Remove", function () {
				bonbon.invoke ("library.removeSite", theGroup.site).then (libraryRefreshPanel);
				});
			});
		divSiteHeader.appendChild (divSiteName);
		divSiteHeader.appendChild (divSiteFacts);
		divSiteHeader.appendChild (buttonRemoveSite);
		divSite.appendChild (divSiteHeader);
		if (!flClosed) {
			theGroup.pages.forEach (function (thePage) {
				if (ctRows < libraryMaxRows) {
					divSite.appendChild (libraryDrawRow (thePage));
					ctRows++;
					}
				else {
					ctNotDrawn++;
					}
				});
			}
		divBody.appendChild (divSite);
		});
	if (ctNotDrawn > 0) {
		divBody.appendChild (libraryElement ("div", "divLibraryEmpty", "And " + libraryPlural (ctNotDrawn, "more page") + ". Type part of a title in the box to find one."));
		}
	}
function libraryRefreshPanel () { //ask the app what's kept, and draw it; nothing when the panel isn't open
	if (libraryPanel === undefined) {
		return (Promise.resolve ());
		}
	return (bonbon.invoke ("library.getList").then (function (theList) {
		libraryList = theList;
		libraryDrawList ();
		}));
	}
function libraryShowPanel () {
	if (libraryPanel !== undefined) {
		return;
		}
	libraryFilterText = "";
	libraryPanel = libraryElement ("div", "divLibraryPanel");
	libraryPanel.dataset.bonbonPanel = "library"; //12/5/26 by CC -- the keys are the panel's while it's up, see isPanelOpen in featureApi.js
	const divBox = libraryElement ("div", "divLibraryBox");
	const divHeader = libraryElement ("div", "divLibraryHeader");
	divHeader.appendChild (libraryElement ("div", "divLibraryTitle", "Library"));
	const iClose = libraryElement ("i", "fas fa-times buttonLibraryClose");
	iClose.title = "Close";
	iClose.addEventListener ("click", libraryHidePanel);
	divHeader.appendChild (iClose);
	const divTools = libraryElement ("div", "divLibraryTools");
	const inputFilter = libraryElement ("input", "inputLibraryFilter");
	inputFilter.type = "text";
	inputFilter.placeholder = "Find a page by its title";
	inputFilter.spellcheck = false;
	inputFilter.addEventListener ("input", function () {
		libraryFilterText = inputFilter.value;
		libraryDrawList ();
		});
	const divSummary = libraryElement ("div", "divLibrarySummary");
	const buttonClear = libraryElement ("div", "buttonLibrary buttonLibraryClear hidden", "Clear All");
	buttonClear.addEventListener ("click", function () {
		libraryConfirm ("Remove everything from the library? The pages you saved yourself go too.", "Clear All", function () {
			bonbon.invoke ("library.clearAll").then (libraryRefreshPanel);
			});
		});
	divTools.appendChild (inputFilter);
	divTools.appendChild (divSummary);
	divTools.appendChild (buttonClear);
	divBox.appendChild (divHeader);
	divBox.appendChild (divTools);
	divBox.appendChild (libraryElement ("div", "divLibraryBody"));
	libraryPanel.appendChild (divBox);
	libraryPanel.addEventListener ("click", function (event) {
		if (event.target === libraryPanel) { //outside the box
			libraryHidePanel ();
			}
		event.stopPropagation ();
		});
	document.body.appendChild (libraryPanel);
	inputFilter.focus ();
	libraryRefreshPanel ();
	}

bonbon.addPreference ({section: "Library", key: "library.flOn", label: "Keep the pages I read", description: "On your disk, so they can be read without the network, and searched.", type: "checkbox", default: true});
bonbon.addPreference ({section: "Library", key: "library.maxPages", label: "Keep at most", description: "The pages read longest ago go first. Pages you saved yourself don't count, and stay.", type: "select", options: [{value: 200, label: "200 pages"}, {value: 500, label: "500 pages"}, {value: 1000, label: "1,000 pages"}, {value: 2000, label: "2,000 pages"}, {value: 5000, label: "5,000 pages"}, {value: 10000, label: "10,000 pages"}], default: 2000});
bonbon.addPreference ({section: "Library", key: "library.maxMegabytes", label: "Use at most", description: "Of your disk, for the pages kept as you read.", type: "select", options: [{value: 50, label: "50 MB"}, {value: 100, label: "100 MB"}, {value: 250, label: "250 MB"}, {value: 500, label: "500 MB"}, {value: 1000, label: "1 GB"}], default: 250});
bonbon.addPreference ({section: "Library", key: "library.sitesNotSaved", label: "Don't save pages from these sites", description: "Their names, with commas between: example.com, news.example.org", type: "text", default: ""});

bonbon.addCommand ({name: "library.savePage", label: "Save Page Offline", accelerator: "CmdOrCtrl+S", menu: "File", fn: librarySavePageCommand});
bonbon.addCommand ({name: "library.saveSite", label: "Save This Site Offline...", menu: "File", fn: function () {
	librarySaveSite (false);
	}});
bonbon.addCommand ({name: "library.show", label: "Library...", menu: "File", flMoreMenu: true, fn: libraryShowPanel});

bonbon.on ("library.served", function (theData) { //the app answered a request with its copy; the page arrives right behind this
	libraryServed [libraryWithoutHash (String (theData.url))] = {when: theData.when, message: theData.message, time: Date.now ()};
	});
bonbon.on ("library.siteProgress", librarySiteProgress);
bonbon.on ("pageLoaded", function (theInfo) {
	const urlLoaded = (typeof theInfo.url === "string") ? libraryWithoutHash (theInfo.url) : undefined;
	const theRecord = (urlLoaded === undefined) ? undefined : libraryServed [urlLoaded];
	if ((theRecord !== undefined) && (theInfo.kind === "markdown") && ((Date.now () - theRecord.time) < 30000)) {
		theInfo.tab.libraryOffline = {when: theRecord.when, message: theRecord.message};
		}
	else {
		delete theInfo.tab.libraryOffline; //it came from the server this time
		}
	if (urlLoaded !== undefined) {
		delete libraryServed [urlLoaded];
		}
	});
bonbon.on ("pageShown", function (theInfo) {
	libraryDrawBanner (theInfo);
	libraryUpdateCommands ();
	});
bonbon.on ("startup", libraryUpdateCommands);
bonbon.prefs.onChange (function (theKey) {
	if ((theKey === "library.maxPages") || (theKey === "library.maxMegabytes")) { //a cap came down: the app lets go of what's over it, once it has the new number
		clearTimeout (libraryEvictTimer);
		libraryEvictTimer = setTimeout (function () {
			bonbon.invoke ("library.prefsChanged").then (libraryRefreshPanel);
			}, 300);
		}
	if (theKey === "library.flOn") {
		libraryDrawList ();
		}
	});
document.addEventListener ("keydown", function (event) {
	if (event.key === "Escape") {
		if (libraryConfirmBox !== undefined) {
			libraryAnswerConfirm (false);
			event.preventDefault (); //12/5/26 by CC -- the Escape is used, see isPanelOpen in featureApi.js
			}
		else if (libraryPanel !== undefined) {
			libraryHidePanel ();
			event.preventDefault ();
			}
		}
	else if ((event.key === "Enter") && (libraryConfirmBox !== undefined)) {
		event.preventDefault ();
		libraryAnswerConfirm (true);
		}
	});
