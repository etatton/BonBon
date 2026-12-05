/*  feeds, the app's side -- 12/5/26 by CC

	FEEDS: subscribe to a site's feed, and read what's new in every
	feed you follow on one page, the River of News. What
	utils/mdFeedRead does on a server, one feed to one page of
	Markdown, the app does here for all of the reader's feeds.

	What's kept, in the feature's folder in the data folder:

		subscriptions.opml   the feeds, an OPML subscription list, one
		                     outline per feed with xmlUrl, htmlUrl and
		                     title, so a feed reader can read it and
		                     the reader can take it with them
		feeds.json           for each feed, what its server said last
		                     time (ETag, Last-Modified), and what went
		                     wrong if something did
		river.json           the posts, and which have been read

	The river is of what's new. Of the posts a feed lists the first
	time it's read, when you subscribe, only the newest few are unread;
	the rest are in the river, read. And river.json doesn't grow
	without end: see pruneRiver.

	The app reads the feeds, not the window: when it starts, and every
	so many minutes after (the reader's pref). A feed is asked for
	with If-None-Match and If-Modified-Since, so one that hasn't
	changed answers 304 and sends nothing.

	The river is a page, bonbon://river, see addInternalPage in
	featureApi.js: the shell asks for it like any page and this file
	answers, in onPageFetched, with HTML made here. A feed is as
	untrusted as a page (the charter). An item's HTML is never drawn:
	feedParser.js reduces it to words, and they're escaped when they
	go in the page. When an item carries its Markdown source
	(source:markdown, as Dave Winer's feeds do) that's what's shown,
	through the app's own converter, which takes any HTML out.  */

const {dialog, net} = require ("electron");
const fs = require ("fs");
const pathTool = require ("path");
const crypto = require ("crypto");
const opml = require ("opml");
const feedParser = require ("./feedParser.js");
const markdownConverter = require ("../../markdownConverter.js");

module.exports = function (context) {
	const urlRiver = "bonbon://river";
	const titleRiver = "River of News";
	const fnameSubscriptions = "subscriptions.opml", fnameFeeds = "feeds.json", fnameRiver = "river.json";
	const maxRiverItems = 300; //how many posts the river shows
	const maxKeptPerFeed = 200; //posts a feed no longer lists, kept so the river has a past
	const maxKeptItems = 5000; //posts kept in all; past this the oldest that their feeds no longer list go
	const ctDaysKeptRead = 30; //a post that's been read, and that its feed no longer lists, is kept this long after its date
	const ctUnreadOnSubscribe = 10; //of the posts a feed lists the first time it's read, the newest this many are unread
	const msSaveReadDelay = 1500; //river.json is written this long after a post is marked read, so a run of clicks is one write
	const maxTextChars = 4000, maxMarkdownChars = 20000; //what's kept of one post
	const maxShownChars = 600; //what the river shows of a description; the post is a click away
	const maxOpmlBytes = 5 * 1024 * 1024;
	const msFetchTimeout = 30000;
	const ctAtOnce = 4; //feeds read at the same time
	const acceptFeed = "application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.8, */*;q=0.5";

	var theSubscriptions = []; //[{xmlUrl, htmlUrl, title}], in the order of the file
	var theFeeds = {}; //xmlUrl -> {etag, lastModified, whenChecked, error}
	var theItems = []; //[{id, urlFeed, title, link, when, whenFound, text, markdown, flRead}]
	var serialRiver = 0; //goes up when the river's posts change, so the window knows the page it's showing is behind
	var whenChecked; //when the feeds were last read, an ISO string
	var checkInProgress; //a promise, while the feeds are being read
	var timerNextCheck;
	var timerSaveRiver; //set while river.json is waiting to be written, see saveRiverSoon
	var siteFeeds = new Map (); //a site's folder -> the urlFeed its bonbon.json names, or undefined; asked once a run

	function getDataPath (fname) {
		return (pathTool.join (context.dataFolder, fname));
		}
	function getWebUrl (theUrl, urlBase) {
		return (feedParser.getWebUrl (theUrl, urlBase));
		}
	function getTypedUrl (theUrl) { //an address as the reader typed it: "scripting.com/rss.xml" is http, as it is in the address bar
		if (typeof theUrl !== "string") {
			return (undefined);
			}
		theUrl = theUrl.trim ();
		if (theUrl.toLowerCase ().indexOf ("feed://") === 0) {
			theUrl = "http://" + theUrl.substr ("feed://".length);
			}
		if ((theUrl.length > 0) && !/^[a-z][a-z0-9+.-]*:/i.test (theUrl)) {
			theUrl = "http://" + theUrl;
			}
		return (getWebUrl (theUrl));
		}
	function getSubscription (xmlUrl) {
		return (theSubscriptions.find (function (item) {
			return (item.xmlUrl === xmlUrl);
			}));
		}
	function getFeedTitle (theSub) {
		return ((theSub.title === undefined) ? theSub.xmlUrl : theSub.title);
		}

	//the subscription list

	function getOpmlText () {
		const theOutline = {
			opml: {
				head: {
					title: "BonBon subscriptions",
					dateModified: new Date ().toUTCString ()
					},
				body: {
					subs: theSubscriptions.map (function (theSub) {
						const theNode = {text: getFeedTitle (theSub), type: "rss", xmlUrl: theSub.xmlUrl};
						if (theSub.title !== undefined) {
							theNode.title = theSub.title;
							}
						if (theSub.htmlUrl !== undefined) {
							theNode.htmlUrl = theSub.htmlUrl;
							}
						return (theNode);
						})
					}
				}
			};
		return (opml.stringify (theOutline).replace (/^(<\?xml[^>]*encoding=")[^"]*(")/, "$1UTF-8$2")); //the file is written as UTF-8, so that's what it says
		}
	function saveSubscriptions () {
		try {
			fs.mkdirSync (context.dataFolder, {recursive: true});
			context.writeFileAtomic (getDataPath (fnameSubscriptions), getOpmlText ()); //12/5/26 by CC -- whole or not at all: a list cut short in the writing read as no subscriptions, and the next Subscribe saved a list of one over it
			}
		catch (err) {
			console.log ("feeds: can't write " + fnameSubscriptions + " because " + err.message);
			}
		}
	function getSubscriptionsFromOpml (opmltext, callback) { //callback (err, theList): every outline with an xmlUrl, wherever it is in the outline, once
		try {
			opml.parse (opmltext, function (err, theOutline) {
				if (err) {
					callback (err);
					return;
					}
				const theList = [];
				var ctVisited = 0;
				function visit (theNodes, theLevel) {
					if (!Array.isArray (theNodes) || (theLevel > 20)) {
						return;
						}
					theNodes.forEach (function (theNode) {
						if ((typeof theNode !== "object") || (theNode === null) || (++ctVisited > 20000)) {
							return;
							}
						const xmlUrl = getWebUrl ((theNode.xmlUrl !== undefined) ? theNode.xmlUrl : theNode.xmlurl);
						const flAlready = theList.some (function (item) {
							return (item.xmlUrl === xmlUrl);
							});
						if ((xmlUrl !== undefined) && !flAlready) {
							const theTitle = (typeof theNode.title === "string") ? theNode.title : theNode.text;
							theList.push ({
								xmlUrl,
								htmlUrl: getWebUrl (theNode.htmlUrl),
								title: ((typeof theTitle === "string") && (theTitle.trim ().length > 0)) ? theTitle.trim () : undefined
								});
							}
						visit (theNode.subs, theLevel + 1);
						});
					}
				visit ((theOutline.opml.body === undefined) ? [] : theOutline.opml.body.subs, 0);
				callback (undefined, theList);
				});
			}
		catch (err) {
			callback (err);
			}
		}

	//what's kept

	function saveFeeds () {
		context.writeJson (fnameFeeds, {whenChecked, feeds: theFeeds});
		}
	function saveRiver () {
		clearTimeout (timerSaveRiver);
		timerSaveRiver = undefined;
		context.writeJson (fnameRiver, {serial: serialRiver, items: theItems});
		}
	function saveRiverSoon () { //12/5/26 by CC -- after a post is marked read: the whole file is written, in the app, so a burst of clicks waits and is written once. It's written at once when the app quits, see the bottom of the file
		if (timerSaveRiver === undefined) {
			timerSaveRiver = setTimeout (saveRiver, msSaveReadDelay);
			}
		}
	function pruneRiver () { //12/5/26 by CC -- what the river no longer needs goes, so river.json has a limit

		/*  A post its feed still lists is always kept: dropped, it would
			come back as new the next time the feed was read. The others
			are the river's past. A read one goes when its date is more
			than ctDaysKeptRead days ago. And when there are more than
			maxKeptItems posts in all, the oldest of the past go, read or
			not, until there aren't.  */

		const whenCutoff = new Date (Date.now () - (ctDaysKeptRead * 24 * 60 * 60 * 1000)).toISOString ();
		theItems = theItems.filter (function (item) {
			return (!((item.flGone === true) && (item.flRead === true) && (item.when < whenCutoff)));
			});
		if (theItems.length > maxKeptItems) {
			const theGone = theItems.filter (function (item) {
				return (item.flGone === true);
				});
			theGone.sort (function (a, b) {
				return (a.when.localeCompare (b.when));
				});
			const idsDropped = {};
			theGone.slice (0, theItems.length - maxKeptItems).forEach (function (item) {
				idsDropped [item.id] = true;
				});
			theItems = theItems.filter (function (item) {
				return (idsDropped [item.id] !== true);
				});
			}
		}
	function readEverything () {
		const jstructFeeds = context.readJson (fnameFeeds, {});
		const jstructRiver = context.readJson (fnameRiver, {});
		if ((typeof jstructFeeds === "object") && (jstructFeeds !== null)) {
			if ((typeof jstructFeeds.feeds === "object") && (jstructFeeds.feeds !== null)) {
				Object.keys (jstructFeeds.feeds).forEach (function (x) {
					const theState = jstructFeeds.feeds [x];
					if ((typeof theState === "object") && (theState !== null)) {
						theFeeds [x] = {
							etag: (typeof theState.etag === "string") ? theState.etag : undefined,
							lastModified: (typeof theState.lastModified === "string") ? theState.lastModified : undefined,
							whenChecked: (typeof theState.whenChecked === "string") ? theState.whenChecked : undefined,
							error: (typeof theState.error === "string") ? theState.error : undefined
							};
						}
					});
				}
			whenChecked = (typeof jstructFeeds.whenChecked === "string") ? jstructFeeds.whenChecked : undefined;
			}
		if ((typeof jstructRiver === "object") && (jstructRiver !== null) && Array.isArray (jstructRiver.items)) {
			theItems = jstructRiver.items.filter (function (item) {
				return ((typeof item === "object") && (item !== null) && (typeof item.id === "string") && (typeof item.urlFeed === "string") && (typeof item.when === "string") && !isNaN (new Date (item.when).getTime ()));
				});
			serialRiver = (typeof jstructRiver.serial === "number") ? jstructRiver.serial : 0;
			}
		var opmltext;
		try {
			opmltext = fs.readFileSync (getDataPath (fnameSubscriptions)).toString ();
			}
		catch (err) { //no file, no subscriptions
			}
		if (opmltext !== undefined) {
			getSubscriptionsFromOpml (opmltext, function (err, theList) {
				if (err) {
					console.log ("feeds: can't read " + fnameSubscriptions + " because " + err.message);
					context.setFileAside (getDataPath (fnameSubscriptions)); //12/5/26 by CC -- the list that can't be read is kept under another name, so the next Subscribe doesn't write a list of one over every feed the reader had
					}
				else {
					theSubscriptions = theList;
					}
				});
			}
		}

	function getUnreadIds () {
		const theIds = [];
		theItems.forEach (function (item) {
			if (item.flRead !== true) {
				theIds.push (item.id);
				}
			});
		return (theIds);
		}
	function getStatus () { //what the window needs to draw its buttons and mark the river
		const unreadIds = getUnreadIds ();
		return ({
			subscriptions: theSubscriptions.map (function (theSub) {
				const theState = theFeeds [theSub.xmlUrl];
				return ({xmlUrl: theSub.xmlUrl, htmlUrl: theSub.htmlUrl, title: getFeedTitle (theSub), error: (theState === undefined) ? undefined : theState.error});
				}),
			ctUnread: unreadIds.length,
			unreadIds,
			serial: serialRiver,
			whenChecked,
			flChecking: checkInProgress !== undefined
			});
		}
	function tellWindow () {
		try {
			context.send ("changed", getStatus ());
			}
		catch (err) { //no window to tell
			}
		}

	//reading a feed

	function getCharset (theContentType, theBytes) { //what the server says, or else what the file's first line says, or else UTF-8
		var theMatch = /charset\s*=\s*"?([A-Za-z0-9._-]+)/i.exec ((theContentType === null) ? "" : String (theContentType));
		if (theMatch === null) {
			theMatch = /^\s*<\?xml[^>]*encoding\s*=\s*["']([A-Za-z0-9._-]+)["']/i.exec (theBytes.subarray (0, 200).toString ("latin1"));
			}
		return ((theMatch === null) ? "utf-8" : theMatch [1]);
		}
	function getReason (err) { //why a feed couldn't be read, as the end of a sentence
		var theMessage = ((err !== undefined) && (err !== null) && (typeof err.message === "string")) ? err.message : String (err);
		if ((err !== undefined) && (err !== null) && (err.name === "AbortError")) {
			theMessage = "its server took too long to answer";
			}
		else if (theMessage.indexOf ("net::") !== -1) {
			theMessage = "its server couldn't be reached (" + theMessage.substr (theMessage.indexOf ("net::") + 5).trim () + ")";
			}
		return (theMessage.replace (/\.$/, ""));
		}
	function fetchFeed (xmlUrl, theState) { //a promise for {flChanged: false}, or {flChanged: true, text, etag, lastModified}; rejected with an Error whose message ends the sentence "Can't read the feed because ..."
		const theHeaders = {"Accept": acceptFeed};
		if ((theState !== undefined) && (theState.etag !== undefined)) {
			theHeaders ["If-None-Match"] = theState.etag;
			}
		if ((theState !== undefined) && (theState.lastModified !== undefined)) {
			theHeaders ["If-Modified-Since"] = theState.lastModified;
			}
		if (getWebUrl (xmlUrl) === undefined) {
			return (Promise.reject (new Error ("it isn't a web address")));
			}
		const theController = new AbortController ();
		const theTimer = setTimeout (function () {
			theController.abort ();
			}, msFetchTimeout);
		function readBody (theResponse) { //the bytes, as far as the limit; a feed that's bigger isn't a feed we read
			const theLength = Number (theResponse.headers.get ("content-length"));
			if (!isNaN (theLength) && (theLength > feedParser.maxFeedChars)) {
				theController.abort ();
				return (Promise.reject (new Error ("it's too big")));
				}
			if (theResponse.body === null) {
				return (Promise.resolve (Buffer.alloc (0)));
				}
			const theReader = theResponse.body.getReader ();
			const theChunks = [];
			var ctBytes = 0;
			function readMore () {
				return (theReader.read ().then (function (theRead) {
					if (theRead.done) {
						return (Buffer.concat (theChunks));
						}
					ctBytes += theRead.value.length;
					if (ctBytes > feedParser.maxFeedChars) {
						theController.abort ();
						throw new Error ("it's too big");
						}
					theChunks.push (Buffer.from (theRead.value));
					return (readMore ());
					}));
				}
			return (readMore ());
			}
		return (net.fetch (xmlUrl, {headers: theHeaders, cache: "no-store", credentials: "omit", redirect: "follow", signal: theController.signal}).then (function (theResponse) {
			if (theResponse.status === 304) {
				return ({flChanged: false});
				}
			if (!theResponse.ok) {
				throw new Error ("its server answered " + theResponse.status + ((theResponse.statusText.length > 0) ? ", " + theResponse.statusText : ""));
				}
			return (readBody (theResponse).then (function (theBytes) {
				var theText;
				try {
					theText = new TextDecoder (getCharset (theResponse.headers.get ("content-type"), theBytes)).decode (theBytes);
					}
				catch (err) { //a character set we don't know
					theText = theBytes.toString ();
					}
				const theEtag = theResponse.headers.get ("etag"), theLastModified = theResponse.headers.get ("last-modified");
				return ({
					flChanged: true,
					text: theText,
					etag: (theEtag === null) ? undefined : theEtag,
					lastModified: (theLastModified === null) ? undefined : theLastModified
					});
				}));
			}).then (function (theAnswer) {
				clearTimeout (theTimer);
				return (theAnswer);
				}, function (err) {
					clearTimeout (theTimer);
					throw new Error (getReason (err));
					}));
		}

	function getItemId (xmlUrl, item) { //one post, whenever it's seen again: the feed and the post's guid, or what stands in for one
		const theKey = (item.guid !== undefined) ? item.guid : ((item.link !== undefined) ? item.link : [item.title, item.when, item.text.substr (0, 200)].join ("|"));
		return (crypto.createHash ("sha1").update (xmlUrl + "\n" + theKey).digest ("hex").substr (0, 20));
		}
	function getCutText (theText, maxChars) { //no longer than maxChars, cut between words, with an ellipsis when it was cut
		if (theText.length <= maxChars) {
			return (theText);
			}
		var theCut = theText.substr (0, maxChars);
		const ixSpace = theCut.lastIndexOf (" ");
		if (ixSpace > maxChars / 2) {
			theCut = theCut.substr (0, ixSpace);
			}
		return (theCut.replace (/[\s,;:.]+$/, "") + "…");
		}
	function mergeFeed (theSub, theFeed, flFirstReading) { //the feed's posts into the river; answers how many are new. 12/5/26 by CC -- flFirstReading: the feed has just been subscribed to, so only its newest posts are unread
		const now = new Date ();
		const idsInFeed = {};
		const theAdded = [];
		var ctNew = 0;
		theFeed.items.forEach (function (item) {
			const theId = getItemId (theSub.xmlUrl, item);
			if (idsInFeed [theId] === true) { //the feed lists it twice
				return;
				}
			idsInFeed [theId] = true;
			const theText = getCutText (item.text, maxTextChars);
			const theMarkdown = ((item.markdown === undefined) || (item.markdown.length > maxMarkdownChars)) ? undefined : item.markdown; //a post too long to keep whole is shown by its description
			const theItem = theItems.find (function (x) {
				return (x.id === theId);
				});
			if (theItem === undefined) {
				var when = (item.when === undefined) ? now : new Date (item.when);
				if (when.getTime () > now.getTime ()) { //a post from the future is from now
					when = now;
					}
				const newItem = {
					id: theId,
					urlFeed: theSub.xmlUrl,
					title: item.title,
					link: item.link,
					when: when.toISOString (),
					whenFound: now.toISOString (),
					text: theText,
					markdown: theMarkdown,
					flRead: false
					};
				theItems.push (newItem);
				theAdded.push (newItem);
				ctNew++;
				}
			else { //seen before: it may have been edited; it stays where it was in the river, and read if it was read
				theItem.title = item.title;
				theItem.link = item.link;
				theItem.text = theText;
				theItem.markdown = theMarkdown;
				delete theItem.flGone; //12/5/26 by CC -- the feed lists it, perhaps again
				}
			});
		if (flFirstReading === true) {

			/*  12/5/26 by CC -- the river is of what's new. A feed that's
				just been subscribed to can list a couple of hundred posts,
				years of them, and they aren't news. They all go in the
				river, where their dates put them, and the newest few are
				unread. By count, not by age: a site that last posted a
				month ago still shows what its latest posts were.  */

			theAdded.sort (function (a, b) {
				return (b.when.localeCompare (a.when));
				});
			theAdded.slice (ctUnreadOnSubscribe).forEach (function (item) {
				item.flRead = true;
				});
			}
		const theGone = theItems.filter (function (item) { //what the feed no longer lists: the newest are kept
			if ((item.urlFeed === theSub.xmlUrl) && (idsInFeed [item.id] !== true)) {
				item.flGone = true; //12/5/26 by CC -- for pruneRiver
				return (true);
				}
			return (false);
			});
		if (theGone.length > maxKeptPerFeed) {
			theGone.sort (function (a, b) {
				return (b.when.localeCompare (a.when));
				});
			const idsDropped = {};
			theGone.slice (maxKeptPerFeed).forEach (function (item) {
				idsDropped [item.id] = true;
				});
			theItems = theItems.filter (function (item) {
				return (idsDropped [item.id] !== true);
				});
			}
		pruneRiver (); //12/5/26 by CC
		var flSubChanged = false;
		if ((theSub.title === undefined) && (theFeed.title !== undefined)) { //the feed names itself, when the list didn't
			theSub.title = theFeed.title;
			flSubChanged = true;
			}
		if ((theSub.htmlUrl === undefined) && (theFeed.link !== undefined)) {
			theSub.htmlUrl = theFeed.link;
			flSubChanged = true;
			}
		if (flSubChanged) {
			saveSubscriptions ();
			}
		return (ctNew);
		}
	function checkFeed (theSub) { //a promise for how many new posts; it doesn't fail, what went wrong is kept with the feed
		const theState = (theFeeds [theSub.xmlUrl] === undefined) ? {} : theFeeds [theSub.xmlUrl];
		const flHaveItems = theItems.some (function (item) {
			return (item.urlFeed === theSub.xmlUrl);
			});
		theFeeds [theSub.xmlUrl] = theState;
		return (fetchFeed (theSub.xmlUrl, (flHaveItems) ? theState : undefined).then (function (theAnswer) { //with no posts of its kept, the feed is asked for whole
			var ctNew = 0;
			if (getSubscription (theSub.xmlUrl) !== theSub) { //unsubscribed while we were asking
				return (0);
				}
			if (theAnswer.flChanged) {
				ctNew = mergeFeed (theSub, feedParser.parseFeed (theAnswer.text, theSub.xmlUrl), !flHaveItems); //12/5/26 by CC -- with no posts of its kept this is its first reading, a feed from an imported list say
				theState.etag = theAnswer.etag;
				theState.lastModified = theAnswer.lastModified;
				}
			theState.whenChecked = new Date ().toISOString ();
			theState.error = undefined;
			return (ctNew);
			}).catch (function (err) {
				theState.whenChecked = new Date ().toISOString ();
				theState.error = "Can't read the feed because " + getReason (err) + ".";
				return (0);
				}));
		}
	function checkFeeds (theList) { //read the feeds, a few at a time; a promise for how many new posts. One reading at a time: asked again while it's going on, the answer is that one's
		if (checkInProgress !== undefined) {
			return (checkInProgress);
			}
		const theQueue = ((theList === undefined) ? theSubscriptions : theList).slice ();
		const flAnyFeeds = theQueue.length > 0;
		const ctItemsBefore = theItems.length;
		var ctNew = 0;
		function doNext () {
			if (theQueue.length === 0) {
				return (Promise.resolve ());
				}
			return (checkFeed (theQueue.shift ()).then (function (ct) {
				ctNew += ct;
				return (doNext ());
				}));
			}
		function done () {
			checkInProgress = undefined;
			if (theList === undefined) {
				whenChecked = new Date ().toISOString ();
				}
			if (ctNew > 0) {
				serialRiver++;
				}
			if ((ctNew > 0) || (theItems.length !== ctItemsBefore)) { //12/5/26 by CC -- posts can go too, see pruneRiver
				saveRiver ();
				}
			saveFeeds ();
			tellWindow ();
			return (ctNew);
			}
		const theWorkers = [];
		for (var i = 0; i < ctAtOnce; i++) {
			theWorkers.push (doNext ());
			}
		checkInProgress = Promise.all (theWorkers).then (done, done);
		if (flAnyFeeds) {
			tellWindow (); //the window shows that the feeds are being read
			}
		return (checkInProgress);
		}
	function scheduleCheck () { //the next reading, the reader's number of minutes from now; called again when the pref changes
		clearTimeout (timerNextCheck);
		if (context.getPref ("feeds.flCheck", true) !== true) {
			return;
			}
		var ctMinutes = Number (context.getPref ("feeds.minutesBetweenChecks", 30));
		if (isNaN (ctMinutes)) {
			ctMinutes = 30;
			}
		ctMinutes = Math.min (Math.max (ctMinutes, 0.05), 24 * 60); //the Preferences panel offers 5 minutes and up; less is for someone who edits prefs.json, and the tests
		timerNextCheck = setTimeout (function () {
			checkFeeds ().then (scheduleCheck, scheduleCheck);
			}, ctMinutes * 60 * 1000);
		if (timerNextCheck.unref !== undefined) {
			timerNextCheck.unref ();
			}
		}

	//subscribing

	function getSiteFeed (urlFolder) { //a promise for the urlFeed in the folder's /.well-known/bonbon.json, a whole address, or undefined
		if (siteFeeds.has (urlFolder)) {
			return (Promise.resolve (siteFeeds.get (urlFolder)));
			}
		return (new Promise (function (resolve) {
			context.pageRequests.httpGet (urlFolder + ".well-known/bonbon.json", 0, function (err, theResponse) {
				var urlFeed;
				if ((!err) && (theResponse.status === 200)) {
					try {
						const jstruct = JSON.parse (theResponse.body.toString ());
						if ((typeof jstruct === "object") && (jstruct !== null) && (typeof jstruct.urlFeed === "string")) {
							urlFeed = getWebUrl (jstruct.urlFeed, urlFolder);
							}
						}
					catch (err) { //the file doesn't parse; the app has said so already, when it read it for the table of contents
						}
					}
				if (siteFeeds.size > 500) {
					siteFeeds.clear ();
					}
				siteFeeds.set (urlFolder, urlFeed);
				resolve (urlFeed);
				}, "application/json");
			}));
		}
	function discover (urlPage, urlFolder) { //the feed of the site the page is on: the folder's bonbon.json when the page is in a folder that's a site of its own, otherwise the domain's
		const thePage = getWebUrl (urlPage);
		if (thePage === undefined) {
			return (Promise.resolve (undefined));
			}
		const urlRoot = new URL (thePage).origin + "/";
		const theFolder = getWebUrl (urlFolder);
		if ((theFolder !== undefined) && (theFolder !== urlRoot) && theFolder.endsWith ("/") && (thePage.indexOf (theFolder) === 0)) {
			return (getSiteFeed (theFolder).then (function (urlFeed) {
				return ((urlFeed === undefined) ? getSiteFeed (urlRoot) : urlFeed);
				}));
			}
		return (getSiteFeed (urlRoot));
		}
	function subscribe (theUrl) { //a promise for {flOk, xmlUrl, title, ctNew}, or {flOk: false, message}. The feed is read first: what isn't a feed isn't subscribed to
		const xmlUrl = getTypedUrl (theUrl);
		if (xmlUrl === undefined) {
			return (Promise.resolve ({flOk: false, message: "Can't subscribe to " + String (theUrl).trim () + " because it isn't a web address."}));
			}
		if (getSubscription (xmlUrl) !== undefined) {
			return (Promise.resolve ({flOk: true, flAlready: true, xmlUrl, title: getFeedTitle (getSubscription (xmlUrl)), ctNew: 0}));
			}
		function addFeed (urlFeed, theAnswer) {
			const theFeed = feedParser.parseFeed (theAnswer.text, urlFeed); //throws when it isn't a feed
			if (getSubscription (urlFeed) !== undefined) {
				return ({flOk: true, flAlready: true, xmlUrl: urlFeed, title: getFeedTitle (getSubscription (urlFeed)), ctNew: 0});
				}
			const theSub = {xmlUrl: urlFeed, htmlUrl: theFeed.link, title: theFeed.title};
			theSubscriptions.push (theSub);
			theFeeds [urlFeed] = {etag: theAnswer.etag, lastModified: theAnswer.lastModified, whenChecked: new Date ().toISOString (), error: undefined};
			const ctNew = mergeFeed (theSub, theFeed, true);
			serialRiver++;
			saveSubscriptions ();
			saveFeeds ();
			saveRiver ();
			tellWindow ();
			return ({flOk: true, xmlUrl: urlFeed, title: getFeedTitle (theSub), ctNew});
			}
		return (fetchFeed (xmlUrl).then (function (theAnswer) {
			if (feedParser.looksLikeFeed (theAnswer.text)) {
				return (addFeed (xmlUrl, theAnswer));
				}
			return (discover (xmlUrl).then (function (urlFeed) { //the address of a page, not of a feed: its site may say where its feed is
				if ((urlFeed === undefined) || (urlFeed === xmlUrl)) {
					throw new Error ("there's no feed there");
					}
				return (fetchFeed (urlFeed).then (function (siteAnswer) {
					return (addFeed (urlFeed, siteAnswer));
					}));
				}));
			}).catch (function (err) {
				return ({flOk: false, message: "Can't subscribe to " + xmlUrl + " because " + getReason (err) + "."});
				}));
		}
	function unsubscribe (theUrl) { //the feed goes, and its posts with it
		const xmlUrl = getTypedUrl (theUrl);
		if ((xmlUrl === undefined) || (getSubscription (xmlUrl) === undefined)) {
			return ({flOk: false});
			}
		theSubscriptions = theSubscriptions.filter (function (item) {
			return (item.xmlUrl !== xmlUrl);
			});
		theItems = theItems.filter (function (item) {
			return (item.urlFeed !== xmlUrl);
			});
		delete theFeeds [xmlUrl];
		serialRiver++;
		saveSubscriptions ();
		saveFeeds ();
		saveRiver ();
		tellWindow ();
		return ({flOk: true});
		}
	function markRead (theIds) { //these posts, or every one when no list is given
		var ctMarked = 0;
		theItems.forEach (function (item) {
			if ((item.flRead !== true) && ((theIds === undefined) || (theIds === null) || (Array.isArray (theIds) && (theIds.indexOf (item.id) !== -1)))) {
				item.flRead = true;
				ctMarked++;
				}
			});
		if (ctMarked > 0) {
			saveRiverSoon (); //12/5/26 by CC -- it was saveRiver, a write of the whole file for each click
			tellWindow ();
			}
		return (ctMarked);
		}

	//import and export

	function importOpml () { //a promise for {flOk, ctAdded, ctAlready}, {flCanceled: true} or {flOk: false, message}
		return (dialog.showOpenDialog (context.getMainWindow (), {
			title: "Import Subscriptions",
			properties: ["openFile"],
			filters: [{name: "OPML subscription lists", extensions: ["opml", "xml"]}, {name: "All files", extensions: ["*"]}]
			}).then (function (theChoice) {
				if (theChoice.canceled || (theChoice.filePaths.length === 0)) {
					return ({flOk: false, flCanceled: true});
					}
				const thePath = theChoice.filePaths [0];
				var opmltext;
				try {
					if (fs.statSync (thePath).size > maxOpmlBytes) {
						throw new Error ("it's too big");
						}
					opmltext = fs.readFileSync (thePath).toString ();
					}
				catch (err) {
					return ({flOk: false, message: "Can't import " + pathTool.basename (thePath) + " because " + ((err.message === "it's too big") ? err.message : "the file couldn't be read") + "."});
					}
				return (new Promise (function (resolve) {
					getSubscriptionsFromOpml (opmltext, function (err, theList) {
						if (err) {
							resolve ({flOk: false, message: "Can't import " + pathTool.basename (thePath) + " because it isn't an OPML file."});
							return;
							}
						const theAdded = [];
						theList.forEach (function (theSub) {
							if (getSubscription (theSub.xmlUrl) === undefined) {
								theSubscriptions.push (theSub);
								theAdded.push (theSub);
								}
							});
						if (theAdded.length > 0) {
							saveSubscriptions ();
							tellWindow ();
							Promise.resolve (checkInProgress).then (function () { //the new feeds are read now, not at the next reading
								checkFeeds (theAdded);
								});
							}
						resolve ({flOk: true, ctAdded: theAdded.length, ctAlready: theList.length - theAdded.length});
						});
					}));
				}));
		}
	function exportOpml () { //a promise for {flOk, path}, {flCanceled: true} or {flOk: false, message}
		return (dialog.showSaveDialog (context.getMainWindow (), {
			title: "Export Subscriptions",
			defaultPath: fnameSubscriptions,
			filters: [{name: "OPML subscription lists", extensions: ["opml"]}]
			}).then (function (theChoice) {
				if (theChoice.canceled || (typeof theChoice.filePath !== "string") || (theChoice.filePath.length === 0)) {
					return ({flOk: false, flCanceled: true});
					}
				try {
					fs.writeFileSync (theChoice.filePath, getOpmlText ());
					return ({flOk: true, path: theChoice.filePath});
					}
				catch (err) {
					return ({flOk: false, message: "Can't export to " + pathTool.basename (theChoice.filePath) + " because the file couldn't be written."});
					}
				}));
		}

	//the river, as a page

	function encode (theText) { //text, for HTML
		return (String (theText).replace (/&/g, "&amp;").replace (/</g, "&lt;").replace (/>/g, "&gt;").replace (/"/g, "&quot;").replace (/'/g, "&#39;"));
		}
	function getMarkdownText (theText) { //text, for Markdown: nothing in it starts a heading, a list, a link or a picture
		return (String (theText).replace (/([\\`*_{}\[\]<>#|~!])/g, "\\$1").replace (/^(\s*\d+)([.)]\s)/gm, "$1\\$2").replace (/^(\s*)([-+=])/gm, "$1\\$2"));
		}
	function getMarkdownUrl (theUrl) { //an address, for the parentheses of a Markdown link
		return (theUrl.replace (/\(/g, "%28").replace (/\)/g, "%29").replace (/</g, "%3C").replace (/>/g, "%3E").replace (/\s/g, "%20"));
		}
	function getDayString (when) { //"Tuesday, December 1, 2026", the reader's own day
		return (when.toLocaleDateString ("en-US", {weekday: "long", month: "long", day: "numeric", year: "numeric"}));
		}
	function getTimeString (when) {
		return (when.toLocaleTimeString ("en-US", {hour: "numeric", minute: "2-digit"}));
		}
	function getItemMarkdown (item) { //the post's own Markdown, with its headings turned to bold lines so they don't pass for the river's
		return (item.markdown.replace (/^ {0,3}#{1,6}[ \t]+(.*?)[ \t#]*$/gm, function (theMatch, theHeading) {
			return ((theHeading.length === 0) ? "" : "**" + theHeading + "**");
			}));
		}
	function getSafeHtml (htmltext, urlBase) { //the converter's HTML with every link and picture made a whole http or https address, or taken off; and no ids, which belong to a page's own headings

		/*  The converter has already taken the post's HTML out; what's
			left is what Markdown makes. A link in Markdown can still be
			to anything, javascript: say, and a relative one would be
			relative to bonbon://river. So each href and src is made
			whole against the post's address, and one that doesn't come
			out http or https goes. The converter writes a quote inside
			an attribute as &quot;, so the pattern sees the whole value.  */

		return (htmltext.replace (/ id="[^"]*"/g, "").replace (/ (href|src)="([^"]*)"/g, function (theMatch, theName, theValue) {
			const theUrl = getWebUrl (theValue.replace (/&quot;/g, "\"").replace (/&#39;/g, "'").replace (/&lt;/g, "<").replace (/&gt;/g, ">").replace (/&amp;/g, "&"), urlBase);
			return ((theUrl === undefined) ? "" : " " + theName + "=\"" + encode (theUrl) + "\"");
			}));
		}
	function getRiver () { //the posts the river shows, by day, and in a day by feed: [{day, feeds: [{sub, items}]}], newest first
		const theList = theItems.filter (function (item) {
			return (getSubscription (item.urlFeed) !== undefined);
			});
		theList.sort (function (a, b) {
			return ((a.when === b.when) ? String (b.whenFound).localeCompare (String (a.whenFound)) : b.when.localeCompare (a.when));
			});
		const theDays = [];
		theList.slice (0, maxRiverItems).forEach (function (item) {
			const dayString = getDayString (new Date (item.when));
			var theDay = theDays [theDays.length - 1];
			if ((theDay === undefined) || (theDay.day !== dayString)) {
				theDay = {day: dayString, feeds: []};
				theDays.push (theDay);
				}
			var theGroup = theDay.feeds.find (function (x) { //a feed's posts of the day are together, the feed with the newest post first
				return (x.sub.xmlUrl === item.urlFeed);
				});
			if (theGroup === undefined) {
				theGroup = {sub: getSubscription (item.urlFeed), items: []};
				theDay.feeds.push (theGroup);
				}
			theGroup.items.push (item);
			});
		return (theDays);
		}
	function getRiverPage () { //what the shell gets when it asks for bonbon://river: a page, as getPage answers one

		/*  Two forms of the same river. html is what's drawn; it's made
			here, element by element, from text that's escaped as it
			goes in, so the window has classes to hang the unread marks
			on (the window's side adds those, and the buttons, when the
			page is shown). source is the river as Markdown, what the
			Markdown button shows, the page mdFeedRead would have made.  */

		const theDays = getRiver ();
		var htmltext = "<h1>" + encode (titleRiver) + "</h1>\n";
		var mdtext = "---\ntitle: " + JSON.stringify (titleRiver) + "\n---\n\n# " + titleRiver + "\n\n";
		htmltext += "<div class=\"feedsRiverBar\" data-feeds-serial=\"" + serialRiver + "\"></div>\n";
		if (theSubscriptions.length === 0) {
			const theHelp = ["You haven't subscribed to a feed yet.", "When the site you're reading has a feed, the feed button in the address bar lights up. Click it to subscribe, and the site's new posts show up here. Or choose Subscribe to a Feed... in the Feeds menu and give the feed's address."];
			theHelp.forEach (function (theText) {
				htmltext += "<p class=\"feedsRiverEmpty\">" + encode (theText) + "</p>\n";
				mdtext += getMarkdownText (theText) + "\n\n";
				});
			}
		else if (theDays.length === 0) {
			const theText = "No posts yet.";
			htmltext += "<p class=\"feedsRiverEmpty\">" + encode (theText) + "</p>\n";
			mdtext += theText + "\n\n";
			}
		theDays.forEach (function (theDay) {
			htmltext += "<h2 class=\"feedsDay\">" + encode (theDay.day) + "</h2>\n";
			mdtext += "## " + theDay.day + "\n\n";
			theDay.feeds.forEach (function (theGroup) {
				const theTitle = getFeedTitle (theGroup.sub);
				const urlSite = (theGroup.sub.htmlUrl === undefined) ? theGroup.sub.xmlUrl : theGroup.sub.htmlUrl;
				htmltext += "<div class=\"feedsGroup\">\n<h3 class=\"feedsFeedTitle\"><a href=\"" + encode (urlSite) + "\">" + encode (theTitle) + "</a></h3>\n";
				mdtext += "### [" + getMarkdownText (theTitle) + "](" + getMarkdownUrl (urlSite) + ")\n\n";
				theGroup.items.forEach (function (item) {
					const timeString = getTimeString (new Date (item.when));
					const urlBase = (item.link === undefined) ? item.urlFeed : item.link;
					var headHtml, headMarkdown;
					if (item.title === undefined) { //a post with no title: its time is its link
						headHtml = (item.link === undefined) ? "<span class=\"feedsItemTime\">" + encode (timeString) + "</span>" : "<a class=\"feedsItemLink feedsItemTime\" href=\"" + encode (item.link) + "\">" + encode (timeString) + "</a>";
						headMarkdown = (item.link === undefined) ? timeString : "[" + timeString + "](" + getMarkdownUrl (item.link) + ")";
						}
					else {
						headHtml = ((item.link === undefined) ? "<span class=\"feedsItemTitle\">" + encode (item.title) + "</span>" : "<a class=\"feedsItemLink feedsItemTitle\" href=\"" + encode (item.link) + "\">" + encode (item.title) + "</a>") + " <span class=\"feedsItemTime\">" + encode (timeString) + "</span>";
						headMarkdown = ((item.link === undefined) ? "**" + getMarkdownText (item.title) + "**" : "**[" + getMarkdownText (item.title) + "](" + getMarkdownUrl (item.link) + ")**") + " " + timeString;
						}
					var bodyHtml = "", bodyMarkdown = "";
					if (item.markdown !== undefined) { //the writer's own Markdown, when the feed carries it
						bodyMarkdown = getItemMarkdown (item);
						bodyHtml = getSafeHtml (markdownConverter.convertMarkdownToHtml (bodyMarkdown), urlBase);
						}
					else if ((typeof item.text === "string") && (item.text.length > 0)) {
						getCutText (item.text, maxShownChars).split (/\n{2,}/).forEach (function (theParagraph) {
							bodyHtml += "<p>" + encode (theParagraph).replace (/\n/g, "<br>") + "</p>\n";
							bodyMarkdown += getMarkdownText (theParagraph).replace (/\n/g, "  \n") + "\n\n";
							});
						}
					htmltext += "<div class=\"feedsItem\" data-feeds-id=\"" + encode (item.id) + "\">\n<p class=\"feedsItemHead\">" + headHtml + "</p>\n";
					if (bodyHtml.length > 0) {
						htmltext += "<div class=\"feedsItemBody\">\n" + bodyHtml + "</div>\n";
						}
					htmltext += "</div>\n";
					mdtext += headMarkdown + "\n\n" + bodyMarkdown.trim () + "\n\n";
					});
				htmltext += "</div>\n";
				});
			});
		if (theSubscriptions.length > 0) {
			htmltext += "<h2 class=\"feedsDay feedsSubsTitle\">Subscriptions</h2>\n<ul class=\"feedsSubs\">\n";
			mdtext += "## Subscriptions\n\n";
			theSubscriptions.forEach (function (theSub) {
				const theState = theFeeds [theSub.xmlUrl];
				htmltext += "<li class=\"feedsSub\" data-feeds-url=\"" + encode (theSub.xmlUrl) + "\"><a href=\"" + encode (theSub.xmlUrl) + "\">" + encode (getFeedTitle (theSub)) + "</a>";
				if ((theState !== undefined) && (theState.error !== undefined)) {
					htmltext += " <span class=\"feedsSubError\">" + encode (theState.error) + "</span>";
					}
				htmltext += "</li>\n";
				mdtext += "* [" + getMarkdownText (getFeedTitle (theSub)) + "](" + getMarkdownUrl (theSub.xmlUrl) + ")\n";
				});
			htmltext += "</ul>\n";
			}
		return ({flOk: true, url: urlRiver, frontMatter: {title: titleRiver}, html: htmltext, source: mdtext});
		}

	//startup

	readEverything ();

	context.onPageFetched (function (theUrl, theResult) {
		if ((typeof theUrl === "string") && /^bonbon:\/\/river\/?(#.*)?$/i.test (theUrl.trim ())) {
			return (getRiverPage ());
			}
		});

	context.handle ("getStatus", getStatus);
	context.handle ("discover", discover);
	context.handle ("subscribe", subscribe);
	context.handle ("unsubscribe", unsubscribe);
	context.handle ("markRead", markRead);
	context.handle ("check", function () {
		return (checkFeeds ().then (function (ctNew) {
			scheduleCheck (); //the next one is a whole wait from now
			return ({ctNew});
			}));
		});
	context.handle ("schedule", function () { //the window, when one of the prefs changed
		scheduleCheck ();
		});
	context.handle ("importOpml", importOpml);
	context.handle ("exportOpml", exportOpml);

	context.app.on ("before-quit", function () { //12/5/26 by CC -- what's been read in the last moment is written before the app goes
		if (timerSaveRiver !== undefined) {
			saveRiver ();
			}
		});

	context.app.whenReady ().then (function () { //the feeds are read when the app starts, and then every so often
		if ((context.getPref ("feeds.flCheck", true) === true) && (theSubscriptions.length > 0)) {
			checkFeeds ().then (scheduleCheck, scheduleCheck);
			}
		else {
			scheduleCheck ();
			}
		});
	};
