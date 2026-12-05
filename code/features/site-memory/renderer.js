/*  site-memory -- 12/5/26 by CC -- the size and the stylesheet, remembered for each site

	A reader who likes one site in Book, big, and another in Mono,
	small, shouldn't have to set them again each time they go from one
	to the other. When the reader changes the size (the zoom feature)
	or picks a stylesheet (the A in the address bar) while reading a
	site, that site keeps it, in the prefs kept per site. A site with
	nothing of its own gets the reader's defaults: the size in the
	Preferences panel, and the stylesheet named there, which is the one
	they had before any site got its own.

	The right ones are put in place when a page arrives in the tab in
	front, before it's drawn, and when another tab comes to the front.
	The size is the zoom feature's to draw; it asks, with its
	zoom.getPercent event, and tells us what the reader chose with
	zoom.percentChosen. Without that feature this one still keeps the
	stylesheet.

	A checkbox in the Preferences panel turns it all off, and then
	there's one size and one stylesheet everywhere, as before; what the
	sites had is kept for when it's turned on again. Forget This Site's
	Settings, in the View menu, gives the site in front the defaults
	again. (Actual Size doesn't: it's 100% for this site, whatever the
	default is.)  */

const siteMemoryKeyRemember = "site-memory.flRemember";
const siteMemoryKeyStylesheet = "site-memory.stylesheet"; //in the prefs, the stylesheet for a site that has none of its own; in a site's prefs, its own
const siteMemoryKeyPercent = "site-memory.percent"; //in a site's prefs, its size

const siteMemoryNameAtStart = bonbon.getStylesheetName (); //the stylesheet the reader had when the app started, before any site's own was put in: the one for every site, until the prefs name one

var siteMemoryFlCanForget; //what the menu shows now for Forget This Site's Settings

function siteMemoryIsOn () {
	return (bonbon.prefs.get (siteMemoryKeyRemember) === true);
	}
function siteMemoryIsSite (theUrl) { //there's a site to keep things for: not an empty tab, and an address the prefs can find the site of
	if (typeof theUrl !== "string") {
		return (false);
		}
	try {
		new URL ((theUrl.indexOf ("view-source:") === 0) ? theUrl.substr ("view-source:".length) : theUrl);
		return (true);
		}
	catch (err) {
		return (false);
		}
	}
function siteMemoryGetUrl () { //the address of the page in front
	const theTab = bonbon.currentTab ();
	return ((theTab === undefined) ? undefined : theTab.url);
	}
function siteMemoryHasStylesheet (theName) { //it's still in the reader's folder
	return (bonbon.getStylesheets ().some (function (item) {
		return (item.name === theName);
		}));
	}
function siteMemoryGetStylesheetFor (theUrl) { //the site's own when it has one and it's still there, otherwise the one for every other site
	const nameDefault = bonbon.prefs.get (siteMemoryKeyStylesheet, siteMemoryNameAtStart);
	if (siteMemoryIsOn () && siteMemoryIsSite (theUrl)) {
		const nameForSite = bonbon.prefs.getForSite (theUrl, siteMemoryKeyStylesheet);
		if ((nameForSite !== undefined) && siteMemoryHasStylesheet (nameForSite)) {
			return (nameForSite);
			}
		}
	return (nameDefault);
	}
function siteMemoryScrollTo (theTab) { //the tab's place, as the shell does it: where it was, or the heading its address names
	window.scrollTo (0, theTab.scrollY);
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
function siteMemoryApplyStylesheet (theUrl, flNewPage) { //the stylesheet for the page at this address, if it isn't the one that's in

	/*  bonbon.setStylesheet blanks the column until the stylesheet is
		in, so the page is seen once, in the right one. flNewPage: a
		page was just put in the window, or is about to be, and the
		shell scrolls it to the tab's place in the stylesheet that was
		there; a page is another length in another stylesheet, so when
		the new one is in the page is scrolled there again.  */

	const theName = siteMemoryGetStylesheetFor (theUrl);
	if ((theName === undefined) || (theName === bonbon.getStylesheetName ()) || !siteMemoryHasStylesheet (theName)) {
		return;
		}
	const theTab = bonbon.currentTab ();
	bonbon.setStylesheet (theName).then (function (flIn) {
		if (flIn && flNewPage && (bonbon.currentTab () === theTab) && (bonbon.getPageInfo (theTab).element !== undefined)) {
			siteMemoryScrollTo (theTab);
			}
		});
	}
function siteMemoryUpdateCommand () { //Forget This Site's Settings is there to choose when the site in front has something to forget
	const theUrl = siteMemoryGetUrl ();
	const flCanForget = siteMemoryIsOn () && siteMemoryIsSite (theUrl) && ((bonbon.prefs.getForSite (theUrl, siteMemoryKeyStylesheet) !== undefined) || (bonbon.prefs.getForSite (theUrl, siteMemoryKeyPercent) !== undefined));
	if (flCanForget !== siteMemoryFlCanForget) {
		siteMemoryFlCanForget = flCanForget;
		bonbon.setCommandState ("site-memory.forget", {enabled: flCanForget});
		}
	}
function siteMemoryForget () { //the site in front goes back to the defaults; the listeners below put them in the window
	const theUrl = siteMemoryGetUrl ();
	if (siteMemoryIsSite (theUrl)) {
		bonbon.prefs.setForSite (theUrl, siteMemoryKeyStylesheet, undefined);
		bonbon.prefs.setForSite (theUrl, siteMemoryKeyPercent, undefined);
		}
	}

bonbon.addPreference ({section: "Sites", key: siteMemoryKeyRemember, label: "Remember size and stylesheet for each site", description: "What you choose while reading a site stays with that site.", type: "checkbox", default: true});
bonbon.addPreference ({
	section: "Sites",
	key: siteMemoryKeyStylesheet,
	label: "Stylesheet for the other sites",
	description: "The one a site has until you choose another while reading it.",
	type: "select",
	get options () { //12/5/26 by CC -- asked for each time the panel is drawn, so a stylesheet the reader put in their folder since the app started is there to choose; it was a list made once, as the feature loaded
		return (bonbon.getStylesheets ().map (function (item) {
			return ({value: item.name, label: item.title});
			}));
		},
	default: siteMemoryNameAtStart
	});

bonbon.addCommand ({name: "site-memory.forget", label: "Forget This Site's Settings", menu: "View", enabled: false, fn: siteMemoryForget});

bonbon.on ("zoom.getPercent", function (theAnswer) { //the zoom feature wants the size for an address: the site's own, when it has one
	if (siteMemoryIsOn () && siteMemoryIsSite (theAnswer.url)) {
		const thePercent = bonbon.prefs.getForSite (theAnswer.url, siteMemoryKeyPercent);
		if (typeof thePercent === "number") {
			theAnswer.percent = thePercent;
			}
		}
	});
bonbon.on ("zoom.percentChosen", function (theChoice) { //the reader changed the size: it's this site's, and the zoom feature needn't change the size for all. Actual Size is a size like any other, 100, and the site keeps it
	if (siteMemoryIsOn () && siteMemoryIsSite (theChoice.url)) {
		bonbon.prefs.setForSite (theChoice.url, siteMemoryKeyPercent, theChoice.percent);
		theChoice.flSaved = true;
		}
	});
bonbon.on ("stylesheetChanged", function (theChange) { //the reader picked one in the panel: it's this site's, or with no site in front, or with this turned off, every site's
	if (theChange.flByFeature === true) { //we put it there, or another feature did
		return;
		}
	const theUrl = siteMemoryGetUrl ();
	if (siteMemoryIsOn () && siteMemoryIsSite (theUrl)) {
		if (bonbon.prefs.get (siteMemoryKeyStylesheet, null) === null) { //the first site to get one of its own: the one the reader had is written down as the one for the others, since from now on the shell's own memory may hold a site's
			bonbon.prefs.set (siteMemoryKeyStylesheet, siteMemoryNameAtStart);
			}
		bonbon.prefs.setForSite (theUrl, siteMemoryKeyStylesheet, theChange.name);
		}
	else {
		bonbon.prefs.set (siteMemoryKeyStylesheet, theChange.name);
		}
	});
bonbon.on ("pageLoaded", function (theInfo) { //a page has arrived for the tab in front and is about to be drawn
	if (theInfo.flCurrent) {
		siteMemoryApplyStylesheet (theInfo.url, true);
		}
	});
bonbon.on ("pageShown", function (theInfo) { //another tab came to the front, or a new one
	siteMemoryApplyStylesheet (theInfo.url, true);
	siteMemoryUpdateCommand ();
	});
bonbon.prefs.onChange (function (theKey) { //the checkbox, the stylesheet for the other sites, a site forgotten
	if (theKey.indexOf ("site-memory.") === 0) {
		siteMemoryApplyStylesheet (siteMemoryGetUrl (), false);
		siteMemoryUpdateCommand ();
		}
	});
