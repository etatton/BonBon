/*  feeds, the window's side -- 12/5/26 by CC

	FEEDS: the feed button in the address bar, which lights up when the
	page's site has a feed and subscribes to it; the River of News
	button beside it, with the count of unread posts; the commands in
	the Feeds menu; and the marks and buttons on the river page.

	The work is done in the app, see main.js here: it keeps the
	subscriptions, reads the feeds and makes the river's page. This
	side asks it things with bonbon.invoke and hears "feeds.changed",
	with the whole status, whenever something changes there.

	The river is a page in a tab, bonbon://river. Its HTML comes from
	the app, already safe; what's added to it here, each time it's
	shown, is built from elements and textContent.  */

const feedsUrlRiver = bonbon.addInternalPage ("river"); //bonbon://river, a page of ours, see addInternalPage in featureApi.js
var feedsStatus = {subscriptions: [], ctUnread: 0, unreadIds: [], serial: 0, whenChecked: undefined, flChecking: false}; //what the app last said; assigned by feedsGotStatus
var feedsUnread = new Set (); //the ids of the unread posts, from the status
var feedsUrlCurrent; //the feed of the page in the window, undefined when it has none; assigned by feedsUpdateButtons
var feedsButtonSubscribe, feedsButtonRiver, feedsBadge; //assigned below

function feedsIsRiverUrl (theUrl) {
	return ((typeof theUrl === "string") && /^bonbon:\/\/river\/?(#.*)?$/i.test (theUrl));
	}
function feedsGetWebUrl (theUrl, urlBase) { //the address made whole, when it's http or https; otherwise undefined
	if ((typeof theUrl !== "string") || (theUrl.trim ().length === 0)) {
		return (undefined);
		}
	try {
		const theParsed = new URL (theUrl.trim (), urlBase);
		return (((theParsed.protocol === "http:") || (theParsed.protocol === "https:")) ? theParsed.href : undefined);
		}
	catch (err) {
		return (undefined);
		}
	}
function feedsLooksLikeFeed (theText) { //is the file's first element rss, rdf:RDF or feed? The same test as looksLikeFeed in feedParser.js
	if (typeof theText !== "string") {
		return (false);
		}
	const theTop = theText.substr (0, 4000).replace (/<\?[\s\S]*?\?>/g, "").replace (/<!--[\s\S]*?-->/g, "").replace (/<!DOCTYPE[^\[>]*(\[[\s\S]*?\])?[^>]*>/gi, "");
	return (/^\s*<(rss|rdf:RDF|([A-Za-z0-9]+:)?feed)[\s>]/.test (theTop));
	}
function feedsGetSubscription (urlFeed) {
	return (feedsStatus.subscriptions.find (function (item) {
		return (item.xmlUrl === urlFeed);
		}));
	}
function feedsGetSiteFolder (theTab) { //the folder the page's own site is in, when the domain holds more than one site (an include node in its table of contents); undefined otherwise
	var urlSiteFolder;
	if ((theTab.toc !== undefined) && (theTab.toc.opml !== undefined) && (theTab.toc.opml.body !== undefined) && Array.isArray (theTab.toc.opml.body.subs)) {
		theTab.toc.opml.body.subs.forEach (function (theNode) {
			if ((theNode.type === "include") && (typeof theNode.url === "string")) {
				const urlFolder = theNode.url.substr (0, theNode.url.lastIndexOf ("/.well-known/") + 1);
				if ((urlFolder.length > 0) && (theTab.url.indexOf (urlFolder) === 0)) {
					urlSiteFolder = urlFolder;
					}
				}
			});
		}
	return (urlSiteFolder);
	}

function feedsFindFeed (theInfo) { //a promise for the address of the feed that goes with the page, or undefined

	/*  Three places a feed can be named, nearest first. The page is a
		feed itself, an RSS or Atom file shown as XML. The page's front
		matter has a feed or rss value. The page's site says so, urlFeed
		in its /.well-known/bonbon.json, which the app reads for us,
		once per site. The answer is kept on the tab for as long as it's
		on the page.

		12/5/26 by CC -- asking the site is a request the reader didn't
		make, to the site they're reading, for a file the app itself only
		asks for when the site has a table of contents. So it has a
		switch, the pref "Look for a site's feed". Off, a page has a feed
		only when it is one or its front matter names one.  */

	const theTab = theInfo.tab, theUrl = theInfo.url;
	if ((theUrl === undefined) || feedsIsRiverUrl (theUrl) || (["empty", "loading", "viewSource"].indexOf (theInfo.kind) !== -1)) {
		return (Promise.resolve (undefined));
		}
	if (theTab.feedsUrlPage === theUrl) {
		return (Promise.resolve (theTab.feedsUrlFeed));
		}
	function remember (urlFeed) {
		theTab.feedsUrlPage = theUrl;
		theTab.feedsUrlFeed = urlFeed;
		return (urlFeed);
		}
	if ((theInfo.kind === "xml") && feedsLooksLikeFeed (theTab.source)) {
		return (Promise.resolve (remember (feedsGetWebUrl (theUrl.split ("#") [0]))));
		}
	if ((theInfo.kind === "markdown") && (typeof theInfo.frontMatter === "object") && (theInfo.frontMatter !== null)) {
		var urlFeed;
		["feed", "rss", "urlFeed"].forEach (function (theName) {
			if (urlFeed === undefined) {
				urlFeed = feedsGetWebUrl (theInfo.frontMatter [theName], theUrl);
				}
			});
		if (urlFeed !== undefined) {
			return (Promise.resolve (remember (urlFeed)));
			}
		}
	if ((feedsGetWebUrl (theUrl) === undefined) || (bonbon.prefs.get ("feeds.flDiscover") !== true)) { //a file on the reader's disk has no site to ask; and, 12/5/26 by CC, the reader can say not to ask
		return (Promise.resolve (remember (undefined)));
		}
	return (bonbon.invoke ("feeds.discover", theUrl, feedsGetSiteFolder (theTab)).then (remember, function () {
		return (undefined);
		}));
	}

function feedsShowBadge () { //the count of unread posts, on the river's button
	const ctUnread = feedsStatus.ctUnread;
	const flShow = (ctUnread > 0) && (bonbon.prefs.get ("feeds.flBadge") === true);
	feedsBadge.textContent = (ctUnread > 99) ? "99+" : String (ctUnread);
	feedsBadge.classList.toggle ("feedsBadgeShowing", flShow);
	feedsButtonRiver.title = "River of News" + ((ctUnread > 0) ? " (" + ctUnread + " unread)" : "");
	}
function feedsShowSubscribeButton () { //gray when the page has no feed, dark when it has one, green when you're subscribed to it
	const theSub = (feedsUrlCurrent === undefined) ? undefined : feedsGetSubscription (feedsUrlCurrent);
	feedsButtonSubscribe.classList.toggle ("disabled", feedsUrlCurrent === undefined);
	feedsButtonSubscribe.classList.toggle ("current", theSub !== undefined);
	if (feedsUrlCurrent === undefined) {
		feedsButtonSubscribe.title = "No feed for this page";
		}
	else {
		feedsButtonSubscribe.title = (theSub === undefined) ? "Subscribe to " + feedsUrlCurrent : "Unsubscribe from " + theSub.title;
		}
	bonbon.setCommandState ("feeds.subscribeHere", {
		enabled: feedsUrlCurrent !== undefined,
		label: (theSub === undefined) ? "Subscribe to This Page's Feed" : "Unsubscribe from This Page's Feed"
		});
	}
function feedsUpdateButtons (theInfo) { //for the page in the window
	if (bonbon.getTabs ().length === 0) {
		return;
		}
	if (theInfo === undefined) {
		theInfo = bonbon.getPageInfo ();
		}
	if (!theInfo.flCurrent) {
		return;
		}
	feedsButtonRiver.classList.toggle ("current", feedsIsRiverUrl (theInfo.url));
	feedsFindFeed (theInfo).then (function (urlFeed) {
		const theTab = bonbon.currentTab ();
		if ((theTab === theInfo.tab) && (theTab.url === theInfo.url)) { //still the page we asked about
			feedsUrlCurrent = urlFeed;
			feedsShowSubscribeButton ();
			}
		});
	}

function feedsAlert (theMessage) { //the app's dialog; it takes HTML, and some of these words came from a server
	alertDialog (encodeXml (theMessage));
	}
function feedsSubscribe (theUrl, callback) { //callback (theAnswer), when it's done either way
	feedsButtonSubscribe.classList.add ("feedsBusy");
	bonbon.invoke ("feeds.subscribe", theUrl).then (function (theAnswer) {
		feedsButtonSubscribe.classList.remove ("feedsBusy");
		if (!theAnswer.flOk) {
			feedsAlert (theAnswer.message);
			}
		if (callback !== undefined) {
			callback (theAnswer);
			}
		}, function (err) {
			feedsButtonSubscribe.classList.remove ("feedsBusy");
			feedsAlert ("Can't subscribe because " + err.message);
			});
	}
function feedsToggleSubscription () { //the feed button, and its command: subscribe to the page's feed, or unsubscribe
	if (feedsUrlCurrent === undefined) {
		return;
		}
	if (feedsGetSubscription (feedsUrlCurrent) === undefined) {
		feedsSubscribe (feedsUrlCurrent);
		}
	else {
		bonbon.invoke ("feeds.unsubscribe", feedsUrlCurrent);
		}
	}
function feedsShowRiver () { //the river, in the tab that already has it, or else in this one, where Back leads away from it
	const theTabs = bonbon.getTabs ();
	const ixRiver = theTabs.findIndex (function (theTab) {
		return (feedsIsRiverUrl (theTab.url));
		});
	if (ixRiver === -1) {
		bonbon.loadUrl (feedsUrlRiver);
		}
	else {
		if (theTabs [ixRiver] !== bonbon.currentTab ()) {
			bonbon.switchToTab (ixRiver);
			}
		bonbon.reload ();
		}
	}
function feedsSubscribeCommand () { //Subscribe to a Feed...
	askDialog ("Subscribe to which feed?", "", "The feed's address", function (theText, flCanceled) {
		if (flCanceled || (theText.trim ().length === 0)) {
			return;
			}
		feedsSubscribe (theText, function (theAnswer) {
			if (theAnswer.flOk) {
				feedsShowRiver ();
				}
			});
		});
	}
function feedsCheckNow () {
	bonbon.invoke ("feeds.check").then (function (theAnswer) {
		if ((theAnswer.ctNew > 0) && feedsIsRiverUrl (bonbon.currentTab ().url)) { //the reader asked, and is looking: the new posts come in
			bonbon.reload ();
			}
		});
	}
function feedsMarkAllRead () {
	bonbon.invoke ("feeds.markRead");
	}
function feedsImport () {
	bonbon.invoke ("feeds.importOpml").then (function (theAnswer) {
		if (theAnswer.flCanceled === true) {
			return;
			}
		if (!theAnswer.flOk) {
			feedsAlert (theAnswer.message);
			}
		else if (theAnswer.ctAdded === 0) {
			feedsAlert ((theAnswer.ctAlready === 0) ? "There are no feeds in that file." : "You're already subscribed to every feed in that file.");
			}
		else {
			feedsAlert ("Subscribed to " + theAnswer.ctAdded + ((theAnswer.ctAdded === 1) ? " feed." : " feeds."));
			}
		});
	}
function feedsExport () {
	bonbon.invoke ("feeds.exportOpml").then (function (theAnswer) {
		if (!theAnswer.flOk && (theAnswer.flCanceled !== true)) {
			feedsAlert (theAnswer.message);
			}
		});
	}

function feedsGetButton (theText, theClass, theFunction) { //a small button for the river page
	const theButton = document.createElement ("button");
	theButton.type = "button";
	theButton.className = "feedsRiverButton " + theClass;
	theButton.textContent = theText;
	theButton.addEventListener ("click", theFunction);
	return (theButton);
	}
function feedsDecorateRiver () { //the river page is in the window: its bar, the unread marks, an Unsubscribe beside each feed. Called again whenever the status changes, so it starts each part over

	/*  The page's HTML is the same for everyone and every time; who has
		read what isn't in it. So a tab that's switched back to, or a
		post that's just been read, shows right without the page being
		fetched again.  */

	const theInfo = bonbon.getPageInfo ();
	if (!feedsIsRiverUrl (theInfo.url) || (theInfo.element === undefined) || theInfo.flShowSource || (theInfo.kind !== "markdown")) {
		return;
		}
	const divRiverBar = theInfo.element.querySelector (".feedsRiverBar");
	if (divRiverBar === null) {
		return;
		}
	divRiverBar.textContent = "";
	const theNote = document.createElement ("span");
	theNote.className = "feedsRiverNote";
	var theText = (feedsStatus.ctUnread === 0) ? "Nothing unread" : feedsStatus.ctUnread + " unread";
	if (feedsStatus.flChecking) {
		theText += " · Reading the feeds…";
		}
	else if (feedsStatus.whenChecked !== undefined) {
		const whenChecked = new Date (feedsStatus.whenChecked);
		const flToday = whenChecked.toDateString () === new Date ().toDateString ();
		theText += " · Checked " + ((flToday) ? "at " + whenChecked.toLocaleTimeString ("en-US", {hour: "numeric", minute: "2-digit"}) : whenChecked.toLocaleDateString ("en-US", {month: "long", day: "numeric"}));
		}
	theNote.textContent = theText;
	divRiverBar.appendChild (theNote);
	if (Number (divRiverBar.dataset.feedsSerial) !== feedsStatus.serial) { //the river has changed since this page was made; the reader says when to bring it in, so the page doesn't move under them
		divRiverBar.appendChild (feedsGetButton ("Show what's new", "feedsRiverButtonNew", function () {
			bonbon.reload ();
			}));
		}
	if (feedsStatus.subscriptions.length > 0) {
		const buttonMarkRead = feedsGetButton ("Mark all read", "feedsRiverButtonMarkRead", feedsMarkAllRead);
		buttonMarkRead.disabled = feedsStatus.ctUnread === 0;
		divRiverBar.appendChild (buttonMarkRead);
		const buttonCheck = feedsGetButton ("Check now", "feedsRiverButtonCheck", feedsCheckNow);
		buttonCheck.disabled = feedsStatus.flChecking;
		divRiverBar.appendChild (buttonCheck);
		}
	theInfo.element.querySelectorAll (".feedsItem").forEach (function (divItem) {
		divItem.classList.toggle ("feedsUnread", feedsUnread.has (divItem.dataset.feedsId));
		});
	theInfo.element.querySelectorAll (".feedsSub").forEach (function (liSub) {
		const urlFeed = liSub.dataset.feedsUrl;
		if (liSub.querySelector (".feedsRiverButtonUnsubscribe") === null) {
			liSub.appendChild (feedsGetButton ("Unsubscribe", "feedsRiverButtonUnsubscribe", function () {
				bonbon.invoke ("feeds.unsubscribe", urlFeed);
				}));
			}
		liSub.classList.toggle ("feedsSubGone", feedsGetSubscription (urlFeed) === undefined);
		});
	}
function feedsPageClicked (event) { //a click on a post's link in the river: the post is read. 12/5/26 by CC -- a middle click too, which opens the post in a new tab and comes as an auxclick; the other buttons don't open it
	if ((event.type === "auxclick") && (event.button !== 1)) {
		return;
		}
	const theLink = ((event.target === null) || (event.target.closest === undefined)) ? null : event.target.closest (".feedsItem a");
	if (theLink === null) { //only the river has posts; by now the tab's address may already be the post's
		return;
		}
	const theId = theLink.closest (".feedsItem").dataset.feedsId;
	if (feedsUnread.has (theId)) {
		bonbon.invoke ("feeds.markRead", [theId]);
		}
	}

function feedsGotStatus (theStatus) { //from the app: at startup, and whenever the subscriptions, the posts or what's read change
	if ((typeof theStatus !== "object") || (theStatus === null) || !Array.isArray (theStatus.subscriptions)) {
		return;
		}
	feedsStatus = theStatus;
	feedsUnread = new Set (theStatus.unreadIds);
	feedsShowBadge ();
	feedsShowSubscribeButton ();
	bonbon.setCommandState ("feeds.markAllRead", {enabled: theStatus.ctUnread > 0});
	if (bonbon.getTabs ().length > 0) {
		feedsDecorateRiver ();
		}
	}

bonbon.addPreference ({section: "Feeds", key: "feeds.flCheck", label: "Check the feeds for new posts", description: "When BonBon starts, and every so often after.", type: "checkbox", default: true});
bonbon.addPreference ({section: "Feeds", key: "feeds.minutesBetweenChecks", label: "Minutes between checks", type: "range", min: 5, max: 240, step: 5, default: 30});
bonbon.addPreference ({section: "Feeds", key: "feeds.flDiscover", label: "Look for a site's feed", description: "Ask the site you're reading whether it has a feed, in its bonbon.json, so the feed button can light up.", type: "checkbox", default: true}); //12/5/26 by CC
bonbon.addPreference ({section: "Feeds", key: "feeds.flBadge", label: "Show the count of unread posts", description: "On the River of News button in the address bar.", type: "checkbox", default: true});

feedsButtonSubscribe = bonbon.addToolbarButton ({name: "feeds.subscribe", icon: "fas fa-rss", title: "No feed for this page", onClick: feedsToggleSubscription});
feedsButtonSubscribe.classList.add ("disabled");
feedsButtonRiver = bonbon.addToolbarButton ({name: "feeds.river", icon: "fas fa-stream", title: "River of News", onClick: feedsShowRiver});
feedsBadge = document.createElement ("span");
feedsBadge.className = "feedsBadge";
feedsButtonRiver.appendChild (feedsBadge);

bonbon.addCommand ({name: "feeds.river", label: "River of News", accelerator: "CmdOrCtrl+Shift+N", menu: "View", fn: feedsShowRiver}); //12/5/26 by CC -- not in the three-dots menu any more: that menu is for the commands with no button in the chrome (Dave, 10/19/26), and the river has one, right beside it
bonbon.addCommand ({name: "feeds.subscribeHere", label: "Subscribe to This Page's Feed", menu: "Feeds", enabled: false, fn: feedsToggleSubscription});
bonbon.addCommand ({name: "feeds.subscribeTo", label: "Subscribe to a Feed...", menu: "Feeds", fn: feedsSubscribeCommand});
bonbon.addCommand ({name: "feeds.check", label: "Check for New Posts", menu: "Feeds", fn: feedsCheckNow});
bonbon.addCommand ({name: "feeds.markAllRead", label: "Mark All Read", menu: "Feeds", enabled: false, fn: feedsMarkAllRead});
bonbon.addCommand ({name: "feeds.import", label: "Import Subscriptions...", menu: "Feeds", fn: feedsImport});
bonbon.addCommand ({name: "feeds.export", label: "Export Subscriptions...", menu: "Feeds", fn: feedsExport});

bonbon.on ("feeds.changed", feedsGotStatus);
bonbon.on ("pageShown", function (theInfo) {
	feedsUpdateButtons (theInfo);
	feedsDecorateRiver ();
	});
bonbon.on ("startup", function () {
	bonbon.getPageElement ().addEventListener ("click", feedsPageClicked);
	bonbon.getPageElement ().addEventListener ("auxclick", feedsPageClicked); //12/5/26 by CC
	bonbon.invoke ("feeds.getStatus").then (feedsGotStatus);
	});
bonbon.prefs.onChange (function (theKey) {
	if (theKey === "feeds.flBadge") {
		feedsShowBadge ();
		}
	if (theKey === "feeds.flDiscover") { //12/5/26 by CC -- what each tab remembers about its page's feed was found the other way
		bonbon.getTabs ().forEach (function (theTab) {
			theTab.feedsUrlPage = undefined;
			});
		feedsUpdateButtons ();
		}
	if ((theKey === "feeds.flCheck") || (theKey === "feeds.minutesBetweenChecks")) { //the app's timer starts over with the new number. A moment later: we hear of the change before it's sent to the app, and the app has to have it first
		setTimeout (function () {
			bonbon.invoke ("feeds.schedule");
			}, 0);
		}
	});
