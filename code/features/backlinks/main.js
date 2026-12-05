/*  backlinks, the app's side -- 12/5/26 by CC

	PAGES THAT LINK HERE. The web's links go one way: a page says where
	it points, and nothing says what points at it. This keeps, for each
	site, a table of the pages we've seen and the links in them to
	other pages on the same site, so the window can list, at the foot
	of a page, the pages that link to it, each with the sentence the
	link is in.

	The table is filled two ways. Every Markdown page the reader opens
	is read for its links as it arrives (context.onPageFetched), which
	asks the network for nothing. And when the reader says so, for one
	site with the button in the section or for every site in
	Preferences, the pages in the site's table of contents are read in
	the background: the crawl. Those are requests the reader didn't
	make, so the crawl is polite: only addresses the site's own
	toc.opml lists, on the site itself, two at a time at most with a
	pause between, 2000 pages at most, a site no more than once a day,
	and it waits while the reader is loading pages or the app is slow
	to answer. A page whose text hasn't changed since last time isn't
	read for links again, and on a later crawl the server is asked only
	whether it has changed (If-None-Match, If-Modified-Since). The
	crawl stops when the reader says Stop, and stays stopped until they
	say Find more again; it stops too when the preference that allowed
	it is turned off.

	A page is a stranger's text, read here in the app's own process, so
	the reading is bounded: so much of a page, so much of a paragraph,
	so many links, so long (see the max's below), and it's done after
	the page has gone on to the window, not before.

	Links are taken from the Markdown, not the HTML: inline links,
	reference links and autolinks, made whole against the page's
	address, without the #part. A folder's address and its index page
	are one page when the server says so with Content-Location, the
	rule the shell uses for the table of contents (getTocNeighbors in
	index.js); each one we learn is kept as an alias.

	Everything is in the feature's own folder in the data folder, one
	file for each site, site-<origin>.json. Nothing a page says is run
	or drawn here; the window gets plain strings and puts them in with
	textContent.  */

const fs = require ("fs");
const pathTool = require ("path");
const crypto = require ("crypto");

const maxPagesToCrawl = 2000; //in one site
const maxPagesKept = 5000; //in one site's table, visited and crawled; the oldest go first
const maxLinksPerPage = 500;
const maxContextChars = 140; //of the sentence, on each side of the link
const maxMarkdownChars = 256 * 1024; //12/5/26 by CC -- of a page, read for links; the rest isn't looked at
const maxBlockChars = 16000; //of one paragraph or list item
const maxLinkWordsChars = 500; //of a link's words, in the patterns that find links: unbounded, text like [x\[x\[x\ made each one look to the end of the block
const ctMsMostReading = 100; //reading one page for its links stops after this long, with what it found
const maxSitesInMemory = 6; //tables kept loaded; the others are in their files
const maxSiteFiles = 200; //the sites longest untouched are deleted beyond this
const ctCrawlWorkers = 2; //requests at once
const ctMsBetweenRequests = 300; //each worker's pause after a page
const ctMsQuietAfterReader = 1500; //the reader loaded a page: the crawl waits this long
const ctMsLagMeansBusy = 150; //a timer this late means the app has its hands full
const ctMsBusyWait = 1000;
const ctMsBetweenCrawls = 24 * 60 * 60 * 1000; //a site is crawled once a day at most
const ctMsBeforeSave = 1500;
const extensionsNotPages = [".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".ico", ".pdf", ".zip", ".gz", ".tar", ".dmg", ".exe", ".mp3", ".mp4", ".m4a", ".mov", ".wav", ".xml", ".rss", ".opml", ".json", ".js", ".css"]; //a line of the toc that ends this way isn't asked for

module.exports = function (context) {
	var theSites = {}; //origin -> the site's table, read when first wanted
	var theCrawls = {}; //origin -> {state, ctDone, ctTotal, queue, flStop}, this run
	var saveTimers = {}; //origin -> the timer that will write its file
	var stoppedThisRun = newTable (); //12/5/26 by CC -- origin -> true: the reader said Stop. Only their own Find more starts it again, not the preference for every site
	var whenSiteUsed = newTable (); //origin -> a count, larger for the ones used last; see evictSites
	var ctSiteUses = 0, ctSavesSincePrune = undefined;
	var whenReaderFetched = 0; //when the reader's last page came in

	function isOn () {
		return (context.getPref ("backlinks.flShow", true) !== false);
		}

	//addresses

	function getWebUrl (theUrl, urlBase) { //the address made whole, without its #part; undefined when it isn't an http address
		try {
			const urlParsed = new URL (theUrl, urlBase);
			if ((urlParsed.protocol !== "http:") && (urlParsed.protocol !== "https:")) {
				return (undefined);
				}
			urlParsed.hash = "";
			return (urlParsed.href);
			}
		catch (err) {
			return (undefined);
			}
		}
	function getOrigin (theUrl) {
		try {
			return (new URL (theUrl).origin);
			}
		catch (err) {
			return (undefined);
			}
		}
	function getCanonicalUrl (theSite, theUrl) { //the address the page is kept under: a folder's address is its index page's, when the server told us so
		var ctHops = 0;
		while ((typeof theSite.aliases [theUrl] === "string") && (ctHops++ < 4)) {
			theUrl = theSite.aliases [theUrl];
			}
		return (theUrl);
		}

	//the files

	function getSiteFileName (theOrigin) {
		return ("site-" + theOrigin.replace (/[^A-Za-z0-9.-]+/g, "_") + ".json");
		}
	function newTable () { //no prototype: the names in it are addresses, which pages choose
		return (Object.create (null));
		}
	function copyToTable (jstruct) {
		const theTable = newTable ();
		if ((typeof jstruct === "object") && (jstruct !== null) && !Array.isArray (jstruct)) {
			Object.keys (jstruct).forEach (function (x) {
				if (x !== "__proto__") {
					theTable [x] = jstruct [x];
					}
				});
			}
		return (theTable);
		}
	function getSite (theOrigin) {
		whenSiteUsed [theOrigin] = ++ctSiteUses;
		if (theSites [theOrigin] === undefined) {
			const jstruct = context.readJson (getSiteFileName (theOrigin), undefined);
			const flGood = (typeof jstruct === "object") && (jstruct !== null) && (jstruct.origin === theOrigin);
			theSites [theOrigin] = {
				origin: theOrigin,
				whenCrawled: (flGood && (typeof jstruct.whenCrawled === "string")) ? jstruct.whenCrawled : undefined,
				ctCrawled: (flGood && (typeof jstruct.ctCrawled === "number")) ? jstruct.ctCrawled : 0,
				aliases: copyToTable ((flGood) ? jstruct.aliases : undefined),
				pages: copyToTable ((flGood) ? jstruct.pages : undefined)
				};
			}
		return (theSites [theOrigin]);
		}
	function saveSiteNow (theOrigin) {
		if (saveTimers [theOrigin] !== undefined) {
			clearTimeout (saveTimers [theOrigin]);
			delete saveTimers [theOrigin];
			}
		if (theSites [theOrigin] !== undefined) {
			context.writeJson (getSiteFileName (theOrigin), theSites [theOrigin]);
			if ((ctSavesSincePrune === undefined) || (++ctSavesSincePrune >= 100)) { //at the first save of a run, and now and then after
				ctSavesSincePrune = 0;
				pruneSiteFiles ();
				}
			}
		evictSites ();
		}
	function evictSites () { //12/5/26 by CC -- every site the reader opened stayed in memory for the whole run. A few stay, the ones used last; a table with a crawl under way or a save to come isn't let go
		const theOrigins = Object.keys (theSites);
		if (theOrigins.length <= maxSitesInMemory) {
			return;
			}
		theOrigins.sort (function (a, b) {
			return ((whenSiteUsed [a] || 0) - (whenSiteUsed [b] || 0));
			});
		var ctLoaded = theOrigins.length;
		theOrigins.forEach (function (theOrigin) {
			if ((ctLoaded > maxSitesInMemory) && (theCrawls [theOrigin] === undefined) && (saveTimers [theOrigin] === undefined)) {
				delete theSites [theOrigin];
				delete whenSiteUsed [theOrigin];
				ctLoaded--;
				}
			});
		}
	function pruneSiteFiles () { //12/5/26 by CC -- every site read gets a file, and nothing ever deleted one: beyond maxSiteFiles the ones written longest ago go
		try {
			const theFiles = fs.readdirSync (context.dataFolder).filter (function (fname) {
				return (/^site-.*\.json$/.test (fname));
				});
			if (theFiles.length <= maxSiteFiles) {
				return;
				}
			const fnamesLoaded = Object.keys (theSites).map (getSiteFileName);
			const theStats = theFiles.map (function (fname) {
				var whenWritten = 0;
				try {
					whenWritten = fs.statSync (pathTool.join (context.dataFolder, fname)).mtimeMs;
					}
				catch (err) {
					}
				return ({fname, whenWritten});
				}).filter (function (item) {
					return (fnamesLoaded.indexOf (item.fname) === -1);
					});
			theStats.sort (function (a, b) {
				return (a.whenWritten - b.whenWritten);
				});
			theStats.slice (0, theFiles.length - maxSiteFiles).forEach (function (item) {
				try {
					fs.unlinkSync (pathTool.join (context.dataFolder, item.fname));
					}
				catch (err) {
					console.log ("backlinks: can't delete " + item.fname + " because " + err.message);
					}
				});
			}
		catch (err) { //no folder yet
			}
		}
	function saveSite (theOrigin) { //soon; a crawl changes the table many times a second
		if (saveTimers [theOrigin] === undefined) {
			saveTimers [theOrigin] = setTimeout (function () {
				delete saveTimers [theOrigin];
				saveSiteNow (theOrigin);
				}, ctMsBeforeSave);
			}
		}
	function saveAllNow () {
		Object.keys (saveTimers).forEach (saveSiteNow);
		}

	//reading a page's Markdown

	function getMarkdownBody (theSource) { //the text without the front matter, as splitFrontMatter in frontMatter.js takes it off
		const theLines = theSource.replace (/\r\n?/g, "\n").split ("\n");
		if (theLines [0].trim () === "---") {
			for (var i = 1; i < theLines.length; i++) {
				const theLine = theLines [i].trim ();
				if ((theLine === "---") || (theLine === "...")) {
					return (theLines.slice (i + 1).join ("\n"));
					}
				}
			}
		return (theLines.join ("\n"));
		}
	function expandMacros (mdtext, theFrontMatter) { //{{page.title}} is the title, as the shell draws it
		return (mdtext.replace (/\{\{\s*page\.([A-Za-z0-9_]+)\s*\}\}/g, function (theMatch, theName) {
			const theValue = ((theFrontMatter === undefined) || (theFrontMatter === null)) ? undefined : theFrontMatter [theName];
			return (((typeof theValue === "string") || (typeof theValue === "number")) ? String (theValue).substr (0, 500) : theMatch);
			}));
		}
	function getPlainText (mdtext) { //what a line of Markdown says, without its marks
		return (mdtext
			.replace (/<\/?[A-Za-z][^<>]*>/g, "") //12/5/26 by CC -- [^<>], not [^>]: a run of <a <a <a with no > made each one look to the end
			.replace (/(\*\*|__)(?=\S)([\s\S]+?)\1/g, "$2")
			.replace (/\*(?=\S)([^*]+?)\*/g, "$1")
			.replace (/(^|[^\w])_(?=\S)([^_]+?)_(?!\w)/g, "$1$2")
			.replace (/~~(?=\S)([\s\S]+?)~~/g, "$1")
			.replace (/\\([\\`*_{}\[\]()#+\-.!>~|])/g, "$1"));
		}
	function getPageTitle (theUrl, mdtext, theFrontMatter) { //the front matter's, or the first heading, or the file's name
		if ((theFrontMatter !== undefined) && (theFrontMatter !== null) && ((typeof theFrontMatter.title === "string") || (typeof theFrontMatter.title === "number")) && (String (theFrontMatter.title).trim ().length > 0)) {
			return (String (theFrontMatter.title).trim ().substr (0, 200));
			}
		const theMatch = /^ {0,3}#{1,6}[ \t]+(.*)$/m.exec (mdtext.substr (0, maxMarkdownChars)); //12/5/26 by CC -- the line is taken whole and cut short before anything is looked for in it; the pattern that did it all at once was slow on a long line of spaces
		if (theMatch !== null) {
			const theHeading = getPlainText (theMatch [1].substr (0, 400).replace (/[ \t]+/g, " ").replace (/ ?#* ?$/, "").replace (/!?\[([^\]]*)\]\([^)]*\)/g, "$1")).trim ();
			if (theHeading.length > 0) {
				return (theHeading.substr (0, 200));
				}
			}
		try {
			const thePath = decodeURIComponent (new URL (theUrl).pathname);
			const theParts = thePath.split ("/").filter (function (x) {
				return (x.length > 0);
				});
			return ((theParts.length === 0) ? new URL (theUrl).host : theParts [theParts.length - 1]);
			}
		catch (err) {
			return (theUrl);
			}
		}
	const patternWords = "(?:[^\\[\\]\\\\]|\\\\.)"; //12/5/26 by CC -- one character of a link's words. Every pattern below that can run on has a most it runs: without one, a block of [x\[x\[x\ or of [a](b ( made each [ look to the block's end, and the app stood still for seconds
	const patternsLinks = {
		picture: new RegExp ("!\\[(" + patternWords + "{0," + maxLinkWordsChars + "})\\]\\((?:[^()\\\\]|\\\\.|\\([^()]{0,500}\\)){0,2000}\\)", "g"), //![alt](address)
		pictureRef: new RegExp ("!\\[(" + patternWords + "{0," + maxLinkWordsChars + "})\\]\\[[^\\]]{0,1000}\\]", "g"), //![alt][name]
		htmlAnchor: /<a\s(?:[^<>]{0,1000}?\s)?href\s*=\s*(?:"([^"<>]{0,2000})"|'([^'<>]{0,2000})'|([^\s"'<>]{1,2000}))[^<>]{0,1000}>([\s\S]{0,1000}?)<\/a\s*>/gi, //<a href="address">words</a>
		inline: new RegExp ("\\[(" + patternWords + "{0," + maxLinkWordsChars + "})\\]\\(\\s*(?:<([^>\\n]{0,2000})>|((?:[^\\s()\\\\]|\\\\.|\\([^\\s()]{0,500}\\)){0,2000}))(?:\\s+(?:\"(?:[^\"\\\\]|\\\\.){0,1000}\"|'(?:[^'\\\\]|\\\\.){0,1000}'|\\((?:[^)\\\\]|\\\\.){0,1000}\\)))?\\s*\\)", "g"), //[words](address "title")
		reference: new RegExp ("\\[(" + patternWords + "{1," + maxLinkWordsChars + "})\\][ ]?\\[([^\\]]{0,1000})\\]", "g"), //[words][name] and [words][]
		shortcut: new RegExp ("\\[(" + patternWords + "{1," + maxLinkWordsChars + "})\\](?![\\[(:])", "g") //[name]
		};
	function decodeHtmlText (theText) { //an address in an HTML attribute: &amp; is &
		return (theText.replace (/&(amp|lt|gt|quot|#39|apos);/g, function (theMatch, theName) {
			return ({amp: "&", lt: "<", gt: ">", quot: "\"", "#39": "'", apos: "'"} [theName]);
			}));
		}
	function getLinksFromMarkdown (theSource, urlPage, theFrontMatter) { //[{url, before, link, after}]: each link to another page on the page's own site, with the sentence around it

		/*  The text is cut into blocks, a paragraph, a heading or a
			list item each. In a block every link is replaced with its
			words between three marks, characters no page would have,
			and its address is set aside; then the Markdown's own marks
			come off, and what's left is the prose, in which a link's
			sentence is found around its marks. Code isn't prose and a
			link in it isn't a link: fenced blocks are dropped, and a
			span of code is set aside too and put back at the end.

			12/5/26 by CC -- BOUNDED. This runs in the app's process, on
			text a stranger wrote, and it used to do work for every
			link that grew with the block the link was in: a paragraph
			of 4000 links took two seconds, one of 900K took 43, and
			nothing in any window moved meanwhile. Now only the first
			maxMarkdownChars of a page are read and the first
			maxBlockChars of a block; a link's sentence is found by a
			search of the sentence starts, and only the part of it
			near the link is copied; the reading stops at
			maxLinksPerPage links, and after ctMsMostReading whatever
			the page.  */

		const markStart = "", markMiddle = "", markEnd = "", markCode = "", markCodeEnd = "";
		const whenStarted = Date.now ();
		const theOrigin = getOrigin (urlPage);
		const urlThisPage = getWebUrl (urlPage);
		var mdtext = expandMacros (getMarkdownBody (theSource.substr (0, maxMarkdownChars)), theFrontMatter).substr (0, maxMarkdownChars).replace (/[-]/g, "");

		var flInFence = false, theFence;
		mdtext = mdtext.split ("\n").filter (function (theLine) {
			const theMatch = /^ {0,3}(`{3,}|~{3,})/.exec (theLine);
			if (theMatch !== null) {
				if (!flInFence) {
					flInFence = true;
					theFence = theMatch [1].charAt (0);
					}
				else if (theMatch [1].charAt (0) === theFence) {
					flInFence = false;
					}
				return (false);
				}
			return (!flInFence);
			}).join ("\n");

		const theCodeSpans = [];
		mdtext = mdtext.replace (/(`+)([^`\n](?:[^`]|\n(?!\s*\n))*?)\1(?!`)/g, function (theMatch, theTicks, theCode) {
			theCodeSpans.push (theCode.substr (0, 500));
			return (markCode + (theCodeSpans.length - 1) + markCodeEnd);
			});

		const theRefs = newTable (); //the reference definitions: [name]: address
		function getRefName (theLabel) {
			return (theLabel.trim ().replace (/\s+/g, " ").toLowerCase ());
			}
		mdtext = mdtext.replace (/^ {0,3}\[([^\]\n]+)\]:[ \t]*<?([^\s>]+)>?(?:[ \t]+(?:"[^"\n]*"|'[^'\n]*'|\([^)\n]*\)))?[ \t]*$/gm, function (theMatch, theLabel, theAddress) {
			if (theRefs [getRefName (theLabel)] === undefined) { //the first one wins, as in Markdown
				theRefs [getRefName (theLabel)] = theAddress;
				}
			return ("");
			});

		const theBlocks = [];
		mdtext.split (/\n[ \t]*\n/).forEach (function (theParagraph) {
			var theLines = [];
			function endBlock () {
				if (theLines.length > 0) {
					theBlocks.push (theLines.join ("\n"));
					theLines = [];
					}
				}
			theParagraph.split ("\n").forEach (function (theLine) {
				const flHeading = /^ {0,3}#{1,6}[ \t]/.test (theLine);
				if (flHeading || /^[ \t]*(?:>[ \t]*)*(?:[-*+]|\d{1,9}[.)])[ \t]+/.test (theLine)) { //a heading or a list item starts a block of its own
					endBlock ();
					}
				theLines.push (theLine);
				if (flHeading) {
					endBlock ();
					}
				});
			endBlock ();
			});

		const theLinks = [];
		function stripMarks (theString) {
			return (theString.replace (/\d+/g, "").replace (/[-]/g, ""));
			}
		function readBlock (theBlock) {
			const theAddresses = []; //of the links marked in this block
			function markLink (theWords, theAddress) {
				theAddresses.push (theAddress);
				return (markStart + (theAddresses.length - 1) + markMiddle + theWords + markEnd);
				}
			theBlock = theBlock.substr (0, maxBlockChars).replace (/[ \t]+/g, " "); //a run of spaces is one: the patterns below that end at a line's end are slow on a long run
			theBlock = theBlock.replace (patternsLinks.picture, "$1"); //a picture is its alt text
			theBlock = theBlock.replace (patternsLinks.pictureRef, "$1");
			theBlock = theBlock.replace (patternsLinks.htmlAnchor, function (theMatch, urlInQuotes, urlInApostrophes, urlPlain, theWords) { //12/5/26 by CC -- a link written as HTML is a link too; before, its tags came off with the rest and it wasn't counted
				const theAddress = decodeHtmlText ((urlInQuotes !== undefined) ? urlInQuotes : ((urlInApostrophes !== undefined) ? urlInApostrophes : urlPlain)).trim ();
				return ((theAddress.length === 0) ? theWords : markLink (theWords, theAddress));
				});
			theBlock = theBlock.replace (patternsLinks.inline, function (theMatch, theWords, urlInAngles, urlPlain) {
				const theAddress = (urlInAngles !== undefined) ? urlInAngles : urlPlain;
				return (((theAddress === undefined) || (theAddress.length === 0)) ? theWords : markLink (theWords, theAddress.replace (/\\([\\()<>\[\]])/g, "$1")));
				});
			theBlock = theBlock.replace (patternsLinks.reference, function (theMatch, theWords, theLabel) {
				const theAddress = theRefs [getRefName ((theLabel.trim ().length === 0) ? theWords : theLabel)];
				return ((theAddress === undefined) ? theMatch : markLink (theWords, theAddress));
				});
			theBlock = theBlock.replace (patternsLinks.shortcut, function (theMatch, theWords) { //when there's a definition for it
				const theAddress = theRefs [getRefName (theWords)];
				return ((theAddress === undefined) ? theMatch : markLink (theWords, theAddress));
				});
			theBlock = theBlock.replace (/<(https?:\/\/[^\s<>]+)>/gi, function (theMatch, theAddress) { //<http://example.com/>
				return (markLink (theAddress, theAddress));
				});
			theBlock = theBlock.replace (/(^|\s)(https?:\/\/[^\s<>-]+)/gi, function (theMatch, theSpace, theAddress) { //an address by itself in the text, which the converter makes a link
				var ixAddressEnd = theAddress.length;
				while ((ixAddressEnd > 0) && (".,;:!?)]'\"*_".indexOf (theAddress.charAt (ixAddressEnd - 1)) !== -1)) { //the punctuation after it isn't part of it
					ixAddressEnd--;
					}
				const thePunctuation = theAddress.substr (ixAddressEnd);
				theAddress = theAddress.substr (0, ixAddressEnd);
				return ((theAddress.length <= "https://".length) ? theMatch : theSpace + markLink (theAddress, theAddress) + thePunctuation);
				});
			if (theAddresses.length === 0) {
				return;
				}

			var theText = theBlock.split ("\n").map (function (theLine) {
				return (theLine.replace (/^[ \t]*(?:>[ \t]*)*(?:(?:[-*+]|\d{1,9}[.)])[ \t]+(?:\[[ xX]\][ \t]+)?)?/, "").replace (/^#{1,6}[ \t]+/, "").replace (/[ \t]+#+[ \t]*$/, ""));
				}).join (" ");
			theText = getPlainText (theText).replace (new RegExp (markCode + "(\\d+)" + markCodeEnd, "g"), function (theMatch, ix) {
				return (theCodeSpans [Number (ix)]);
				}).replace (/\s+/g, " ").trim ();

			const theBreaks = [0]; //where each sentence starts, in order
			const patternSentenceEnd = /[.!?]["')\]’”]*\s+/g;
			var theMatch;
			while ((theMatch = patternSentenceEnd.exec (theText)) !== null) {
				theBreaks.push (theMatch.index + theMatch [0].length);
				}
			function getBreakBefore (ix) { //the last sentence start that's at ix or before it
				var ixLow = 0, ixHigh = theBreaks.length - 1;
				while (ixLow < ixHigh) {
					const ixMiddle = Math.ceil ((ixLow + ixHigh) / 2);
					if (theBreaks [ixMiddle] <= ix) {
						ixLow = ixMiddle;
						}
					else {
						ixHigh = ixMiddle - 1;
						}
					}
				return (ixLow);
				}
			const ctCharsNear = maxContextChars * 8; //how much of the sentence is copied on each side of the link: the words we keep, and room for the marks of other links among them
			const patternLink = /(\d+)/g;
			while ((theLinks.length < maxLinksPerPage) && ((theMatch = patternLink.exec (theText)) !== null)) {
				const ixStart = theMatch.index;
				var ixEnd = ixStart + theMatch [0].length, ctDeep = 1; //to the link's own end mark; a link's words can hold another link's marks
				while ((ixEnd < theText.length) && (ctDeep > 0)) {
					const ch = theText.charAt (ixEnd++);
					if (ch === markStart) {
						ctDeep++;
						}
					else if (ch === markEnd) {
						ctDeep--;
						}
					}
				const theUrl = getWebUrl (theAddresses [Number (theMatch [1])], urlPage);
				if ((theUrl === undefined) || (getOrigin (theUrl) !== theOrigin) || (theUrl === urlThisPage)) { //another site's page, or a place in this one
					continue;
					}
				const ixBreak = getBreakBefore (ixStart);
				const ixSentence = theBreaks [ixBreak];
				var ixSentenceEnd = theText.length;
				for (var i = ixBreak + 1; i < theBreaks.length; i++) { //the first sentence start after the link; the ones inside the link's own words, a few at most, are passed over
					if (theBreaks [i] >= ixEnd) {
						ixSentenceEnd = theBreaks [i];
						break;
						}
					}
				const ixFrom = Math.max (ixSentence, ixStart - ctCharsNear), ixTo = Math.min (ixSentenceEnd, ixEnd + ctCharsNear);
				var theBefore = theText.substring (ixFrom, ixStart), theAfter = theText.substring (ixEnd, ixTo);
				if (ixFrom > ixSentence) {
					theBefore = theBefore.replace (/^\d{0,12}/, ""); //the copy may begin inside a mark
					}
				if (ixTo < ixSentenceEnd) {
					theAfter = theAfter.replace (/\d{0,12}$/, ""); //or end inside one
					}
				theBefore = stripMarks (theBefore);
				theAfter = stripMarks (theAfter).replace (/\s+$/, "");
				if ((ixFrom > ixSentence) || (theBefore.length > maxContextChars)) { //a very long sentence is cut at a word
					theBefore = theBefore.substr (Math.max (0, theBefore.length - maxContextChars));
					theBefore = "…" + theBefore.substr (theBefore.indexOf (" ") + 1);
					}
				if ((ixTo < ixSentenceEnd) || (theAfter.length > maxContextChars)) {
					theAfter = theAfter.substr (0, maxContextChars);
					theAfter = theAfter.substr (0, Math.max (theAfter.lastIndexOf (" "), 1)) + "…";
					}
				theLinks.push ({url: theUrl, before: theBefore, link: stripMarks (theText.substring (ixStart, Math.min (ixEnd, ixStart + ctCharsNear)).replace (/\d{0,12}$/, "")).substr (0, 200), after: theAfter});
				}
			}
		for (var ixBlock = 0; (ixBlock < theBlocks.length) && (theLinks.length < maxLinksPerPage) && ((Date.now () - whenStarted) < ctMsMostReading); ixBlock++) {
			readBlock (theBlocks [ixBlock]);
			}
		return (theLinks);
		}

	//the table

	function getValidator (theValue) { //an ETag or a Last-Modified as the server sent it, when it's something that can be sent back in a header
		return (((typeof theValue === "string") && /^[\x20-\x7E]{1,300}$/.test (theValue)) ? theValue : undefined);
		}
	function getConditionalHeaders (theSite, theUrl) { //12/5/26 by CC -- the headers that ask "only if it's changed", for a page we've had from this address; undefined when we've nothing to ask with
		const thePage = theSite.pages [getCanonicalUrl (theSite, theUrl)];
		if ((thePage === undefined) || (thePage === null) || (typeof thePage !== "object") || (thePage.urlFetched !== theUrl)) {
			return (undefined);
			}
		const theHeaders = {};
		if (getValidator (thePage.etag) !== undefined) {
			theHeaders ["If-None-Match"] = thePage.etag;
			}
		if (getValidator (thePage.lastModified) !== undefined) {
			theHeaders ["If-Modified-Since"] = thePage.lastModified;
			}
		return ((Object.keys (theHeaders).length === 0) ? undefined : theHeaders);
		}
	function notePage (urlAsked, theResult, theSource) { //a Markdown page came, for the reader ("visit") or the crawl ("crawl"): its links go in its site's table
		const urlAnswered = getWebUrl ((typeof theResult.url === "string") ? theResult.url : urlAsked);
		urlAsked = getWebUrl (urlAsked);
		if ((urlAsked === undefined) || (urlAnswered === undefined) || (typeof theResult.source !== "string")) {
			return (false);
			}
		const theOrigin = getOrigin (urlAnswered);
		const theSite = getSite (theOrigin);
		var urlFile = (typeof theResult.urlContentLocation === "string") ? getWebUrl (theResult.urlContentLocation, urlAnswered) : undefined; //the file the server says it sent, for a folder's address
		if ((urlFile === undefined) || (getOrigin (urlFile) !== theOrigin)) {
			urlFile = urlAnswered;
			}
		[urlAsked, urlAnswered].forEach (function (theUrl) { //the other names the page goes by
			if ((theUrl !== urlFile) && (getOrigin (theUrl) === theOrigin) && (getCanonicalUrl (theSite, urlFile) !== theUrl)) {
				theSite.aliases [theUrl] = urlFile;
				if (theSite.pages [theUrl] !== undefined) { //it was kept under the folder's address before we knew
					delete theSite.pages [theUrl];
					}
				}
			});
		const urlPage = getCanonicalUrl (theSite, urlFile);
		const theHash = crypto.createHash ("sha1").update (theResult.source).digest ("hex");
		var thePage = theSite.pages [urlPage];
		if ((thePage !== undefined) && (thePage !== null) && (typeof thePage === "object") && (thePage.hash === theHash)) { //the same text as last time
			thePage.when = new Date ().toISOString ();
			}
		else {
			thePage = {
				title: getPageTitle (urlPage, getMarkdownBody (theResult.source.substr (0, maxMarkdownChars)), theResult.frontMatter),
				when: new Date ().toISOString (),
				source: theSource,
				hash: theHash,
				links: getLinksFromMarkdown (theResult.source, urlPage, theResult.frontMatter)
				};
			theSite.pages [urlPage] = thePage;
			}
		const theHeaders = ((typeof theResult.headers === "object") && (theResult.headers !== null)) ? theResult.headers : {}; //12/5/26 by CC -- what the server said to ask with next time, so a crawl can ask whether the page has changed and not for the page
		thePage.etag = getValidator (theHeaders.etag);
		thePage.lastModified = getValidator (theHeaders ["last-modified"]);
		thePage.urlFetched = ((thePage.etag === undefined) && (thePage.lastModified === undefined)) ? undefined : urlAsked; //they're this address's, and are sent only to it
		const theUrls = Object.keys (theSite.pages);
		if (theUrls.length > maxPagesKept) { //the ones seen longest ago go
			theUrls.sort (function (a, b) {
				return (String (theSite.pages [a].when).localeCompare (String (theSite.pages [b].when)));
				});
			theUrls.slice (0, theUrls.length - maxPagesKept).forEach (function (theUrl) {
				delete theSite.pages [theUrl];
				});
			}
		saveSite (theOrigin);
		return (true);
		}
	function getBacklinks (theSite, urlPage) { //[{url, title, before, link, after}], one for each page that links to this one, by title
		const urlTarget = getCanonicalUrl (theSite, urlPage);
		const theList = [];
		Object.keys (theSite.pages).forEach (function (urlFrom) {
			const thePage = theSite.pages [urlFrom];
			if ((urlFrom === urlTarget) || (thePage === null) || (typeof thePage !== "object") || !Array.isArray (thePage.links)) {
				return;
				}
			const theLink = thePage.links.find (function (item) {
				return ((item !== null) && (typeof item === "object") && (typeof item.url === "string") && (getCanonicalUrl (theSite, item.url) === urlTarget));
				});
			if (theLink !== undefined) {
				theList.push ({url: urlFrom, title: String (thePage.title), before: String (theLink.before), link: String (theLink.link), after: String (theLink.after)});
				}
			});
		theList.sort (function (a, b) {
			return (a.title.localeCompare (b.title, undefined, {numeric: true}) || a.url.localeCompare (b.url)); //Chapter 2 before Chapter 10
			});
		return (theList);
		}

	//the crawl

	function getCrawlState (theOrigin) { //what the window is told about the site's crawl
		const theCrawl = theCrawls [theOrigin], theSite = getSite (theOrigin);
		const flRunning = (theCrawl !== undefined) && (theCrawl.state === "running") && !theCrawl.flStop;
		return ({
			origin: theOrigin,
			state: (flRunning) ? "running" : "idle",
			ctDone: (flRunning) ? theCrawl.ctDone : theSite.ctCrawled,
			ctTotal: (flRunning) ? theCrawl.ctTotal : theSite.ctCrawled,
			whenCrawled: theSite.whenCrawled,
			flStopped: stoppedThisRun [theOrigin] === true, //12/5/26 by CC -- the reader said Stop: the window offers Find more, and doesn't ask for a crawl by itself
			flDue: !flRunning && isCrawlDue (theSite)
			});
		}
	function isCrawlDue (theSite) {
		const whenCrawled = (theSite.whenCrawled === undefined) ? NaN : new Date (theSite.whenCrawled).getTime ();
		return (isNaN (whenCrawled) || ((Date.now () - whenCrawled) >= ctMsBetweenCrawls) || (whenCrawled > Date.now ()));
		}
	function sendProgress (theOrigin) {
		context.send ("progress", getCrawlState (theOrigin));
		}
	function decodeXmlText (theText) {
		return (theText.replace (/&(#x[0-9A-Fa-f]+|#\d+|amp|lt|gt|quot|apos);/g, function (theMatch, theName) {
			switch (theName) {
				case "amp": return ("&");
				case "lt": return ("<");
				case "gt": return (">");
				case "quot": return ("\"");
				case "apos": return ("'");
				}
			const theCode = (theName.charAt (1) === "x") ? parseInt (theName.substr (2), 16) : parseInt (theName.substr (1), 10);
			try {
				return (String.fromCodePoint (theCode));
				}
			catch (err) {
				return ("");
				}
			}));
		}
	function getTocUrls (opmltext, theOrigin) { //the addresses of the outline's lines that could be pages of this site, in its order, each once

		/*  The outline is only read for its lines' url attributes, so
			the tags are found as text; what getToc gives is the opml
			package's own writing of the outline, or the server's file.
			An include node's address is another outline's, not a
			page's, and its lines are already in here.  */

		const theUrls = [], flSeen = newTable ();
		const patternOutline = /<outline\b((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
		var theMatch;
		function getAttribute (theAttributes, theName) {
			const attMatch = new RegExp ("(?:^|\\s)" + theName + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)')").exec (theAttributes);
			return ((attMatch === null) ? undefined : decodeXmlText ((attMatch [1] !== undefined) ? attMatch [1] : attMatch [2]));
			}
		while (((theMatch = patternOutline.exec (opmltext)) !== null) && (theUrls.length < maxPagesToCrawl)) {
			const theAddress = getAttribute (theMatch [1], "url");
			if ((theAddress === undefined) || (getAttribute (theMatch [1], "type") === "include")) {
				continue;
				}
			const theUrl = getWebUrl (theAddress, theOrigin + "/");
			if ((theUrl === undefined) || (getOrigin (theUrl) !== theOrigin) || (flSeen [theUrl] === true)) {
				continue;
				}
			const thePath = new URL (theUrl).pathname.toLowerCase ();
			const flNotPage = extensionsNotPages.some (function (theExtension) {
				return (thePath.endsWith (theExtension));
				});
			if (!flNotPage) {
				flSeen [theUrl] = true;
				theUrls.push (theUrl);
				}
			}
		return (theUrls);
		}
	function isAppBusy () { //the reader is loading pages: theirs come first
		return ((Date.now () - whenReaderFetched) < ctMsQuietAfterReader);
		}
	function isCrawlAllowed (flSiteYes) { //12/5/26 by CC -- do the preferences, as they are now, say this site may be looked through? Asked before each page, so turning one off stops a crawl that's under way
		return (isOn () && (flSiteYes || (context.getPref ("backlinks.flCrawl", false) === true)));
		}
	function endCrawl (theCrawl) { //a crawl that was cut short and has no request out is over: say so, and let it be begun again when the reader says
		if (theCrawl.state !== "running") {
			return;
			}
		theCrawl.state = "done"; //12/5/26 by CC -- before anything else: a worker of this crawl that wakes later must find it over, and not take a newer crawl of the site for its own
		if (theCrawls [theCrawl.origin] === theCrawl) {
			const theSite = getSite (theCrawl.origin);
			theSite.ctCrawled = theCrawl.ctDone;
			if (theCrawl.flStop) {
				theSite.whenCrawled = undefined;
				}
			delete theCrawls [theCrawl.origin];
			saveSiteNow (theCrawl.origin);
			sendProgress (theCrawl.origin);
			}
		}
	function cutCrawlShort (theCrawl) {
		theCrawl.flStop = true;
		theCrawl.queue = [];
		if (theCrawl.ctActive === 0) { //its workers may be waiting; say so now
			endCrawl (theCrawl);
			}
		else {
			sendProgress (theCrawl.origin); //the window says it's stopped at once; the requests that are out come back and are the last
			}
		}
	function runCrawlWorker (theCrawl) {
		function finishIfDone () {
			if ((theCrawl.ctActive === 0) && (theCrawl.flStop || (theCrawl.queue.length === 0))) {
				endCrawl (theCrawl);
				}
			}
		function doNext () {
			if (theCrawl.state !== "running") {
				return;
				}
			if (!theCrawl.flStop && !isCrawlAllowed (theCrawl.flSiteYes)) { //12/5/26 by CC -- the preference that allowed this was turned off
				cutCrawlShort (theCrawl);
				return;
				}
			if (theCrawl.flStop || (theCrawl.queue.length === 0)) {
				finishIfDone ();
				return;
				}
			if (isAppBusy ()) {
				setTimeout (doNext, ctMsBusyWait);
				return;
				}
			const theUrl = theCrawl.queue.shift ();
			theCrawl.ctActive++;
			function gotPage (theResult) {
				theCrawl.ctActive--;
				if (theCrawls [theCrawl.origin] !== theCrawl) { //the data was forgotten while this was out
					return;
					}
				try {
					const theSite = getSite (theCrawl.origin);
					if (theResult.flOk && (theResult.kind === undefined)) {
						notePage (theUrl, theResult, "crawl");
						}
					else if (!theResult.flOk && (theResult.status === 304)) { //not changed since we read it
						const thePage = theSite.pages [getCanonicalUrl (theSite, theUrl)];
						if ((thePage !== undefined) && (thePage !== null) && (typeof thePage === "object")) {
							thePage.when = new Date ().toISOString ();
							saveSite (theCrawl.origin);
							}
						}
					else if (!theResult.flOk && ((theResult.status === 404) || (theResult.status === 410))) { //the page is gone, and so are its links
						delete theSite.pages [getCanonicalUrl (theSite, theUrl)];
						saveSite (theCrawl.origin);
						}
					}
				catch (err) {
					console.log ("backlinks: can't read " + theUrl + " for its links because " + err.message);
					}
				theCrawl.ctDone++;
				sendProgress (theCrawl.origin);
				const whenAsked = Date.now ();
				setTimeout (function () {
					if ((Date.now () - whenAsked - ctMsBetweenRequests) > ctMsLagMeansBusy) { //the timer came late: the app is busy with something, wait a while longer
						setTimeout (doNext, ctMsBusyWait);
						}
					else {
						doNext ();
						}
					}, ctMsBetweenRequests);
				}

			/*  12/5/26 by CC -- ONLY IF IT'S CHANGED. A page we've had
				before, with an ETag or a Last-Modified, is asked for
				with them: the server answers 304 and sends nothing
				when it's as it was, which is most pages on most days.
				Before, every page of the site was downloaded whole
				every day. Any other answer and the page is asked for
				the usual way, with getPage, which knows what a page
				is; the first asking stops at the headers.  */

			var theHeaders;
			try {
				theHeaders = getConditionalHeaders (getSite (theCrawl.origin), theUrl);
				}
			catch (err) {
				}
			if (theHeaders === undefined) {
				context.pageRequests.getPage (theUrl, gotPage);
				}
			else {
				context.pageRequests.httpGet (theUrl, 0, function (err, theResponse) {
					if ((!err) && (theResponse.status === 304)) {
						gotPage ({flOk: false, status: 304});
						}
					else if ((theCrawls [theCrawl.origin] !== theCrawl) || theCrawl.flStop) { //stopped meanwhile: nothing more is asked for
						gotPage ({flOk: false, status: 0});
						}
					else {
						context.pageRequests.getPage (theUrl, gotPage);
						}
					}, "text/markdown, text/x-opml", true, undefined, undefined, theHeaders);
				}
			}
		doNext ();
		}
	function startCrawl (urlPage, flByReader, flSiteYes) { //a promise for the crawl's state; nothing starts when the site was crawled in the last day, is being crawled, has no table of contents, isn't allowed by the preferences, or was stopped by the reader and it isn't the reader asking
		const theUrl = getWebUrl (urlPage);
		if (theUrl === undefined) {
			return (Promise.resolve (undefined));
			}
		const theOrigin = getOrigin (theUrl);
		if (flByReader) { //12/5/26 by CC -- the Find more button, and only it, undoes a Stop
			delete stoppedThisRun [theOrigin];
			}
		if ((theCrawls [theOrigin] !== undefined) && flSiteYes) {
			theCrawls [theOrigin].flSiteYes = true;
			}
		if ((theCrawls [theOrigin] !== undefined) || !isCrawlDue (getSite (theOrigin)) || (stoppedThisRun [theOrigin] === true) || !isCrawlAllowed (flSiteYes)) {
			return (Promise.resolve (getCrawlState (theOrigin)));
			}
		const theCrawl = {origin: theOrigin, state: "running", ctDone: 0, ctTotal: 0, ctActive: 0, queue: [], flStop: false, flSiteYes};
		theCrawls [theOrigin] = theCrawl;
		return (new Promise (function (resolve) {
			context.pageRequests.getToc (theUrl, function (opmltext) {
				if ((theCrawls [theOrigin] !== theCrawl) || (theCrawl.state !== "running") || theCrawl.flStop) { //forgotten, or stopped, while the outline was on its way
					if (theCrawls [theOrigin] === theCrawl) {
						endCrawl (theCrawl);
						}
					resolve (getCrawlState (theOrigin));
					return;
					}
				theCrawl.queue = (typeof opmltext === "string") ? getTocUrls (opmltext, theOrigin) : [];
				theCrawl.ctTotal = theCrawl.queue.length;
				if (theCrawl.ctTotal === 0) { //no table of contents, nothing to read
					theCrawl.state = "done";
					delete theCrawls [theOrigin];
					resolve (getCrawlState (theOrigin));
					return;
					}
				getSite (theOrigin).whenCrawled = new Date ().toISOString (); //when it started, so a crawl that's cut short isn't begun again at once
				saveSite (theOrigin);
				sendProgress (theOrigin);
				for (var i = 0; i < Math.min (ctCrawlWorkers, theCrawl.ctTotal); i++) {
					setTimeout (function () {
						runCrawlWorker (theCrawl);
						}, i * Math.round (ctMsBetweenRequests / ctCrawlWorkers));
					}
				resolve (getCrawlState (theOrigin));
				});
			}));
		}
	function stopCrawl (urlPage, flByReader) { //flByReader: the Stop button, which is remembered for this run. Otherwise the site's yes was taken back, and the crawl goes on only if every site may be looked through
		const theOrigin = getOrigin (urlPage);
		if ((theOrigin !== undefined) && (theCrawls [theOrigin] !== undefined)) {
			const theCrawl = theCrawls [theOrigin];
			if (flByReader) {
				stoppedThisRun [theOrigin] = true; //12/5/26 by CC -- or the preference for every site began it again at once, from its first page
				cutCrawlShort (theCrawl);
				}
			else {
				theCrawl.flSiteYes = false;
				if (!isCrawlAllowed (false)) {
					cutCrawlShort (theCrawl);
					}
				}
			}
		return ((theOrigin === undefined) ? undefined : getCrawlState (theOrigin));
		}
	function stopCrawlsNotAllowed () { //every crawl the preferences no longer allow; answers how many
		var ctStopped = 0;
		Object.keys (theCrawls).forEach (function (theOrigin) {
			const theCrawl = theCrawls [theOrigin];
			if (!theCrawl.flStop && !isCrawlAllowed (theCrawl.flSiteYes)) {
				cutCrawlShort (theCrawl);
				ctStopped++;
				}
			});
		return (ctStopped);
		}

	function forgetAll () { //every site's table, and the crawls under way; answers the origins there was something for
		const theOrigins = [];
		Object.keys (theCrawls).forEach (function (theOrigin) {
			theCrawls [theOrigin].flStop = true;
			theCrawls [theOrigin].state = "done"; //12/5/26 by CC -- so a worker of it that wakes later touches nothing
			theCrawls [theOrigin].queue = [];
			});
		theCrawls = {};
		stoppedThisRun = newTable ();
		whenSiteUsed = newTable ();
		Object.keys (saveTimers).forEach (function (theOrigin) {
			clearTimeout (saveTimers [theOrigin]);
			});
		saveTimers = {};
		Object.keys (theSites).forEach (function (theOrigin) {
			theOrigins.push (theOrigin);
			});
		theSites = {};
		var theFiles = [];
		try {
			theFiles = fs.readdirSync (context.dataFolder);
			}
		catch (err) { //no folder, nothing kept
			}
		theFiles.forEach (function (fname) {
			if (/^site-.*\.json$/.test (fname)) {
				const jstruct = context.readJson (fname, undefined);
				if ((typeof jstruct === "object") && (jstruct !== null) && (typeof jstruct.origin === "string") && (theOrigins.indexOf (jstruct.origin) === -1)) {
					theOrigins.push (jstruct.origin);
					}
				try {
					fs.unlinkSync (pathTool.join (context.dataFolder, fname));
					}
				catch (err) {
					console.log ("backlinks: can't delete " + fname + " because " + err.message);
					}
				}
			});
		return (theOrigins);
		}

	context.onPageFetched (function (theUrl, theResult, theOptions) { //every page the reader opens; nothing is asked of the network here, and the answer is left as it is
		whenReaderFetched = Date.now ();
		if (isOn () && (context.getPref ("backlinks.flUseVisited", true) !== false) && !theOptions.flAsItCame && (theResult !== undefined) && (theResult !== null) && theResult.flOk && (theResult.kind === undefined)) {
			setImmediate (function () { //12/5/26 by CC -- after the page has gone on to the window: the reader doesn't wait for us to read it
				try {
					notePage (theUrl, theResult, "visit");
					}
				catch (err) {
					console.log ("backlinks: can't read " + theUrl + " for its links because " + err.message);
					}
				});
			}
		});

	context.handle ("get", function (urlPage) { //for the window: the pages that link to this one, whether the site has a table of contents to look through, and how its crawl stands
		const theUrl = getWebUrl (urlPage);
		if (theUrl === undefined) {
			return ({url: urlPage, links: [], flToc: false});
			}
		const theOrigin = getOrigin (theUrl);
		return (new Promise (function (resolve) {
			context.pageRequests.getToc (theUrl, function (opmltext) { //the shell asked for it when the page came, so this is the app's own copy
				const theSite = getSite (theOrigin);
				resolve ({
					url: urlPage,
					links: getBacklinks (theSite, theUrl),
					flToc: (typeof opmltext === "string") && (getTocUrls (opmltext, theOrigin).length > 0),
					ctPages: Object.keys (theSite.pages).length,
					crawl: getCrawlState (theOrigin)
					});
				});
			}));
		});
	context.handle ("crawl", function (urlPage, theOptions) { //theOptions, from the window: {flByReader: the reader clicked Find more, flSiteYes: the site has the reader's yes}
		theOptions = ((typeof theOptions === "object") && (theOptions !== null)) ? theOptions : {};
		return (startCrawl (urlPage, theOptions.flByReader === true, theOptions.flSiteYes === true));
		});
	context.handle ("stop", function (urlPage, flYesTakenBack) { //the Stop button; or, flYesTakenBack, the site's yes is gone, which stops the crawl unless every site may be looked through
		return (stopCrawl (urlPage, flYesTakenBack !== true));
		});
	context.handle ("stopAll", function () { //12/5/26 by CC -- a preference was turned off: the crawls it allowed stop now, not at their next page
		return (stopCrawlsNotAllowed ());
		});
	context.handle ("forget", function () {
		return (forgetAll ());
		});
	context.handle ("addPage", function (thePage) { //a page from somewhere else in the app, another feature's kept copy say: {url, markdown, frontMatter}
		if (!isOn () || (thePage === null) || (typeof thePage !== "object") || (typeof thePage.url !== "string") || (typeof thePage.markdown !== "string")) {
			return (false);
			}
		return (notePage (thePage.url, {flOk: true, url: thePage.url, source: thePage.markdown, frontMatter: ((typeof thePage.frontMatter === "object") && (thePage.frontMatter !== null)) ? thePage.frontMatter : undefined}, "visit"));
		});

	context.app.on ("before-quit", saveAllNow); //what the timers were going to write
	};
