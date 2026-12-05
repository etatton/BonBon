/*  backlinks, the window's side -- 12/5/26 by CC

	PAGES THAT LINK HERE. At the foot of a Markdown page, under a rule
	and in small type, the pages on the same site that link to it: each
	one's title, a link, and the sentence its link is in. The same list
	is a panel of the sidebar, Links here. The app's side, main.js,
	keeps the table of who links to whom and says how it's filled.

	The section is the browser's, not the writer's, so it isn't put in
	.divPage, where the page's own text is (and where find, the word
	counters and the Markdown button look); it's the next thing in the
	reading column, after it. It's drawn again each time a page is
	shown. Everything in it that came from a page, titles and
	sentences, goes in with textContent.

	Reading a site's other pages is something the reader didn't ask
	for, so it's offered, not done: a small Find more on this site
	button, on a site that has a table of contents. A yes is kept for
	that site (a pref of the site's, backlinks.flCrawl), and from then
	on the site is looked through again when a day has gone by.
	Preferences can say yes for every site.

	Stop stops it, whichever yes began it, until the reader clicks
	Find more again; and turning off the preference that allowed a
	crawl stops it too.  */

const backlinksCtShown = 8; //more than this many and the rest wait behind "Show all"
const backlinksCtShownInSidebar = 12;

function backlinksIsOn () {
	return (bonbon.prefs.get ("backlinks.flShow") !== false);
	}
function backlinksIsWebUrl (theUrl) {
	return ((typeof theUrl === "string") && /^https?:\/\//i.test (theUrl));
	}
function backlinksGetData (theTab) { //what the app said about the page in this tab, when it has said; undefined when it hasn't, or said it of the page before
	if ((theTab === undefined) || (theTab.backlinksData === undefined) || (theTab.backlinksData.url !== theTab.url)) {
		return (undefined);
		}
	return (theTab.backlinksData);
	}
function backlinksMayCrawl (theUrl) { //the reader said yes, for this site or for all of them
	return ((bonbon.prefs.get ("backlinks.flCrawl") === true) || (bonbon.prefs.getForSite (theUrl, "backlinks.flCrawl", false) === true));
	}
function backlinksGetOrigin (theUrl) {
	try {
		return (new URL (theUrl).origin);
		}
	catch (err) {
		return (undefined);
		}
	}

function backlinksGetContext (theLink) { //the sentence around the link, the link's own words a little darker; all of it text
	const divContext = document.createElement ("div");
	divContext.className = "backlinksContext";
	divContext.appendChild (document.createTextNode (theLink.before));
	const bWords = document.createElement ("b");
	bWords.className = "backlinksWords";
	bWords.textContent = theLink.link;
	divContext.appendChild (bWords);
	divContext.appendChild (document.createTextNode (theLink.after));
	return (divContext);
	}
function backlinksGetList (theLinks, ctShown, flContext) { //a ul of the pages, the first ctShown of them; with a "Show all" line after it when there are more
	const theFragment = document.createDocumentFragment ();
	const ulList = document.createElement ("ul");
	ulList.className = "backlinksList";
	function addItems (ixFrom, ixTo) {
		theLinks.slice (ixFrom, ixTo).forEach (function (theLink) {
			const liItem = document.createElement ("li");
			liItem.className = "backlinksItem";
			const aTitle = document.createElement ("a");
			aTitle.className = "backlinksTitle";
			aTitle.href = theLink.url;
			aTitle.textContent = theLink.title;
			liItem.appendChild (aTitle);
			if (flContext && ((theLink.before + theLink.link + theLink.after).trim ().length > 0)) {
				liItem.appendChild (backlinksGetContext (theLink));
				}
			bonbon.wireLinks (liItem);
			ulList.appendChild (liItem);
			});
		}
	addItems (0, ctShown);
	theFragment.appendChild (ulList);
	if (theLinks.length > ctShown) {
		const divMore = document.createElement ("div");
		divMore.className = "backlinksMore";
		const buttonMore = document.createElement ("button");
		buttonMore.type = "button";
		buttonMore.className = "backlinksButton backlinksButtonMore";
		buttonMore.textContent = "Show all " + theLinks.length;
		buttonMore.addEventListener ("click", function () {
			addItems (ctShown, theLinks.length);
			divMore.remove ();
			});
		divMore.appendChild (buttonMore);
		theFragment.appendChild (divMore);
		}
	return (theFragment);
	}

function backlinksGetStatus (theData, theUrl) { //the line under the list: how the looking stands, and the one thing the reader can do about it. undefined when there's nothing to say
	const theCrawl = theData.crawl;
	const flRunning = (theCrawl !== undefined) && (theCrawl.state === "running");
	const flMayCrawl = backlinksMayCrawl (theUrl);
	const flStopped = (theCrawl !== undefined) && (theCrawl.flStopped === true); //12/5/26 by CC -- the reader said Stop: it's theirs to begin again
	var theText, theButton;
	function getButton (theClass, theLabel, theTitle, theFunction) {
		const buttonStatus = document.createElement ("button");
		buttonStatus.type = "button";
		buttonStatus.className = "backlinksButton " + theClass;
		buttonStatus.textContent = theLabel;
		buttonStatus.title = theTitle;
		buttonStatus.addEventListener ("click", theFunction);
		return (buttonStatus);
		}
	if (flRunning) {
		theText = "Looking through this site, " + theCrawl.ctDone + " of " + theCrawl.ctTotal + ((theCrawl.ctTotal === 1) ? " page." : " pages.");
		theButton = getButton ("backlinksButtonStop", "Stop", "Stop reading this site's pages", function () {
			bonbon.prefs.setForSite (theUrl, "backlinks.flCrawl", undefined);
			bonbon.invoke ("backlinks.stop", theUrl);
			});
		}
	else if (!theData.flToc) { //no table of contents: only what the reader has read, and nothing to offer
		return (undefined);
		}
	else if (flMayCrawl && (theCrawl !== undefined) && (theCrawl.whenCrawled !== undefined)) {
		theText = (theData.links.length === 0) ? "None of the " + theCrawl.ctTotal + " pages in this site's table of contents links here." : "Looked through the " + theCrawl.ctTotal + " pages in this site's table of contents.";
		if (theCrawl.ctTotal === 1) {
			theText = (theData.links.length === 0) ? "The one page in this site's table of contents doesn't link here." : "Looked through the one page in this site's table of contents.";
			}
		if (bonbon.prefs.getForSite (theUrl, "backlinks.flCrawl", false) === true) {
			theButton = getButton ("backlinksButtonLeave", "Don't look here again", "BonBon won't read this site's pages on its own any more", function () {
				bonbon.prefs.setForSite (theUrl, "backlinks.flCrawl", undefined);
				});
			}
		}
	else if (!flMayCrawl || flStopped) {
		theText = (theData.links.length === 0) ? "None among the pages you've read." : undefined;
		theButton = getButton ("backlinksButtonFind", "Find more on this site", "BonBon reads the pages in this site's table of contents, a few at a time, to see which ones link here. It looks again when a day has gone by.", function () {
			bonbon.prefs.setForSite (theUrl, "backlinks.flCrawl", true); //remembered for the site
			bonbon.invoke ("backlinks.crawl", theUrl, {flByReader: true, flSiteYes: true}).then (function () { //12/5/26 by CC -- asked for here, as the reader's own: after a Stop nothing else begins it again
				backlinksAsk (bonbon.currentTab ());
				}).catch (backlinksReportError);
			});
		}
	else { //allowed, and not looked through yet: it's about to start
		theText = "Looking through this site.";
		}
	const divStatus = document.createElement ("div");
	divStatus.className = "backlinksStatus";
	if (theText !== undefined) {
		const divStatusText = document.createElement ("div");
		divStatusText.className = "backlinksStatusText";
		divStatusText.textContent = theText;
		divStatus.appendChild (divStatusText);
		}
	if (theButton !== undefined) {
		divStatus.appendChild (theButton);
		}
	return (divStatus);
	}

function backlinksRemoveSection () {
	document.querySelectorAll (".backlinksSection").forEach (function (theSection) {
		theSection.remove ();
		});
	}
function backlinksDrawSection () { //the foot of the page in the window, from what the app last said about it; nothing when there's nothing to say
	const theInfo = bonbon.getPageInfo ();
	const theData = backlinksGetData (theInfo.tab);
	backlinksRemoveSection ();
	if (!backlinksIsOn () || (theInfo.kind !== "markdown") || theInfo.flShowSource || (theInfo.element === undefined) || !backlinksIsWebUrl (theInfo.url) || (theData === undefined)) {
		return;
		}
	const divStatus = backlinksGetStatus (theData, theInfo.url);
	if ((theData.links.length === 0) && (divStatus === undefined)) {
		return;
		}
	const theSection = document.createElement ("aside");
	theSection.className = "backlinksSection";
	const divHeading = document.createElement ("div");
	divHeading.className = "backlinksHeading";
	divHeading.textContent = "Pages that link here";
	theSection.appendChild (divHeading);
	if (theData.links.length > 0) {
		theSection.appendChild (backlinksGetList (theData.links, backlinksCtShown, true));
		}
	if (divStatus !== undefined) {
		theSection.appendChild (divStatus);
		}
	theInfo.element.parentNode.insertBefore (theSection, theInfo.element.nextSibling); //after the page's own text, in the reading column
	}
function backlinksRedraw () {
	backlinksDrawSection ();
	if (bonbon.prefs.get ("backlinks.flSidebar") === true) {
		bonbon.refreshSidebar ();
		}
	}

function backlinksAsk (theTab) { //ask the app about the tab's page; when what it says is news, and the tab is in front, draw it
	if (!backlinksIsOn () || (theTab === undefined) || !backlinksIsWebUrl (theTab.url) || (bonbon.getPageInfo (theTab).kind !== "markdown")) {
		return;
		}
	const theUrl = theTab.url;
	bonbon.invoke ("backlinks.get", theUrl).then (function (theData) {
		if ((theTab.url !== theUrl) || (theData === undefined) || (theData === null) || !Array.isArray (theData.links)) { //the tab has moved on
			return;
			}
		const flNews = JSON.stringify (theData) !== JSON.stringify (backlinksGetData (theTab));
		theTab.backlinksData = theData;
		if (flNews && (theTab === bonbon.currentTab ())) {
			backlinksRedraw ();
			}
		if (theData.flToc && backlinksMayCrawl (theUrl) && (theData.crawl !== undefined) && theData.crawl.flDue && !theData.crawl.flStopped) { //the site's to be looked through, and it's been a day, or never; and the reader didn't say Stop
			bonbon.invoke ("backlinks.crawl", theUrl, {flSiteYes: bonbon.prefs.getForSite (theUrl, "backlinks.flCrawl", false) === true}).catch (backlinksReportError);
			}
		}).catch (backlinksReportError);
	}
function backlinksReportError (err) {
	console.log ("backlinks: " + ((err && err.message) ? err.message : err));
	}

function backlinksForget () { //Forget Link Data: every site's table, and the sites the reader said to look through
	bonbon.invoke ("backlinks.forget").then (function (theOrigins) {
		const theSites = (Array.isArray (theOrigins)) ? theOrigins.slice () : [];
		bonbon.getTabs ().forEach (function (theTab) {
			theTab.backlinksData = undefined;
			const theOrigin = (backlinksIsWebUrl (theTab.url)) ? backlinksGetOrigin (theTab.url) : undefined;
			if ((theOrigin !== undefined) && (theSites.indexOf (theOrigin) === -1)) {
				theSites.push (theOrigin);
				}
			});
		theSites.forEach (function (theOrigin) {
			if (backlinksIsWebUrl (theOrigin) && (bonbon.prefs.getForSite (theOrigin, "backlinks.flCrawl") !== undefined)) {
				bonbon.prefs.setForSite (theOrigin, "backlinks.flCrawl", undefined);
				}
			});
		backlinksRedraw ();
		backlinksAsk (bonbon.currentTab ()); //the site may still have a table of contents to offer
		}).catch (backlinksReportError);
	}

bonbon.addPreference ({section: "Pages that link here", key: "backlinks.flShow", label: "Show the pages that link here", description: "At the foot of a page, the pages on the same site that link to it.", type: "checkbox", default: true});
bonbon.addPreference ({section: "Pages that link here", key: "backlinks.flSidebar", label: "List them beside the page too", description: "A panel of the sidebar, Links here.", type: "checkbox", default: false}); //off until asked for: a sidebar moves the text over, and the foot of the page has the list
bonbon.addPreference ({section: "Pages that link here", key: "backlinks.flUseVisited", label: "Learn from the pages I read", description: "BonBon notes the links in each page you open. Nothing more is asked of the site.", type: "checkbox", default: true});
bonbon.addPreference ({section: "Pages that link here", key: "backlinks.flCrawl", label: "Look through every site I read", description: "BonBon reads the pages in a site's table of contents in the background, a few at a time, once a day at most. When this is off it only looks through a site where you clicked Find more on this site.", type: "checkbox", default: false});

bonbon.addCommand ({name: "backlinks.forget", label: "Forget Link Data", menu: "History", fn: backlinksForget});

bonbon.addSidebarPanel ({
	name: "backlinks",
	title: "Links here",
	icon: "fas fa-link",
	width: 180,
	isAvailable: function (theTab) {
		return (backlinksIsOn () && (bonbon.prefs.get ("backlinks.flSidebar") === true));
		},
	render: function (theContainer, theTab) {
		const theData = backlinksGetData (theTab);
		if ((theData === undefined) || (theData.links.length === 0) || (bonbon.getPageInfo (theTab).kind !== "markdown")) {
			return (false);
			}
		const divPanel = document.createElement ("div");
		divPanel.className = "backlinksPanel";
		const divPanelTitle = document.createElement ("div");
		divPanelTitle.className = "backlinksPanelTitle";
		divPanelTitle.textContent = "Links here";
		divPanel.appendChild (divPanelTitle);
		divPanel.appendChild (backlinksGetList (theData.links, backlinksCtShownInSidebar, false));
		theContainer.appendChild (divPanel);
		}
	});

bonbon.on ("pageLoaded", function (theInfo) { //the page has come and isn't drawn yet: ask now, so the answer is here as soon as can be
	backlinksAsk (theInfo.tab);
	});
bonbon.on ("pageShown", function (theInfo) {
	backlinksDrawSection (); //from what's known; the sidebar has just drawn itself from the same
	if (theInfo.kind === "markdown") {
		backlinksAsk (theInfo.tab); //and what's known may be old: a crawl, or a page read in another tab
		}
	});
bonbon.on ("backlinks.progress", function (theCrawl) { //the app, as a crawl goes: the line in the section counts along, and the list is asked for again when it's over
	if ((theCrawl === undefined) || (theCrawl === null)) {
		return;
		}
	bonbon.getTabs ().forEach (function (theTab) {
		const theData = backlinksGetData (theTab);
		if ((theData !== undefined) && (backlinksGetOrigin (theTab.url) === theCrawl.origin)) {
			theData.crawl = theCrawl;
			}
		});
	const theTab = bonbon.currentTab ();
	if ((theTab !== undefined) && backlinksIsWebUrl (theTab.url) && (backlinksGetOrigin (theTab.url) === theCrawl.origin)) {
		if (theCrawl.state === "running") {
			backlinksDrawStatusOnly ();
			}
		else {
			backlinksDrawSection ();
			backlinksAsk (theTab);
			}
		}
	});
function backlinksDrawStatusOnly () { //only the line that counts changes while a crawl runs, so the list isn't rebuilt under the reader's eye
	const theSection = document.querySelector (".backlinksSection");
	const theInfo = bonbon.getPageInfo ();
	const theData = backlinksGetData (theInfo.tab);
	if ((theSection === null) || (theData === undefined)) {
		backlinksDrawSection ();
		return;
		}
	const divStatusNow = theSection.querySelector (".backlinksStatus");
	const divStatusText = (divStatusNow === null) ? null : divStatusNow.querySelector (".backlinksStatusText");
	if ((divStatusText !== null) && (divStatusNow.querySelector (".backlinksButtonStop") !== null)) { //already the counting line: only its words change
		divStatusText.textContent = "Looking through this site, " + theData.crawl.ctDone + " of " + theData.crawl.ctTotal + ((theData.crawl.ctTotal === 1) ? " page." : " pages.");
		return;
		}
	const divStatus = backlinksGetStatus (theData, theInfo.url);
	if (divStatusNow !== null) {
		divStatusNow.remove ();
		}
	if (divStatus !== undefined) {
		theSection.appendChild (divStatus);
		}
	}
bonbon.prefs.onChange (function (theKey, theValue, theSite) {
	if (theKey.indexOf ("backlinks.") !== 0) {
		return;
		}
	const theTab = bonbon.currentTab ();
	if ((theKey === "backlinks.flCrawl") && (theValue !== true) && (theSite !== undefined)) { //the reader took back the yes for a site: a crawl of it under way stops, unless every site may be looked through
		bonbon.invoke ("backlinks.stop", theSite, true).catch (backlinksReportError);
		}
	if (((theKey === "backlinks.flCrawl") && (theValue !== true) && (theSite === undefined)) || ((theKey === "backlinks.flShow") && (theValue === false))) { //12/5/26 by CC -- every site was turned off, or all of this was: the crawls that allowed are stopped now. The app checks before each page too
		bonbon.invoke ("backlinks.stopAll").catch (backlinksReportError);
		}
	if (theTab !== undefined) {
		backlinksRedraw ();
		backlinksAsk (theTab); //which starts the looking, when this was the yes
		}
	});
bonbon.on ("backlinks.addPage", function (thePage) { //for another feature that has pages of its own, a library of kept ones say: bonbon.fire ("backlinks.addPage", {url, markdown, frontMatter}) and its links are counted with the rest
	if ((thePage !== undefined) && (thePage !== null) && backlinksIsWebUrl (thePage.url) && (typeof thePage.markdown === "string") && backlinksIsOn () && (bonbon.prefs.get ("backlinks.flUseVisited") !== false)) {
		bonbon.invoke ("backlinks.addPage", {url: thePage.url, markdown: thePage.markdown, frontMatter: thePage.frontMatter}).catch (backlinksReportError);
		}
	});
