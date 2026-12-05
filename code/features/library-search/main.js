/*  library-search/main.js -- 12/5/26 by CC

	SEARCH EVERYTHING I'VE READ, the app's side. The library feature
	keeps the pages the reader visits; this keeps an index of their
	words (searchIndex.js) and answers the palette in the window.

	The index lives here, in the main process, and in one file,
	<data folder>/features/library-search/index.bin. The library is
	what's true: when the index is first needed it's read from the file
	and compared with the library's list, and whatever was saved or
	evicted since the file was written is indexed or dropped. After that
	the library tells us of each page as it's saved or removed, and the
	index changes by that page.

	12/5/26 by CC -- WHEN THE FILE IS WRITTEN. It's the whole index,
	tens of megabytes for ten thousand pages, so it isn't written for
	every page read. It doesn't have to be: the library is the record of
	what changed. A page saved after the file was written is found by
	the comparison the next time the app starts, and indexed then, a
	third of a millisecond. So the file is written when the app quits,
	when a couple of hundred pages have changed since it was, or when
	ten minutes have gone by with something changed; and never for a
	page that was read again with the same words, whose only news is
	the time, which the comparison takes from the library anyway.

	CATCHING UP. When there's no file, or it can't be read, every page
	in the library has to be indexed, some seconds for ten thousand.
	That's done a couple of hundred pages at a time with the app's other
	work in between, and a search meanwhile is answered from what's
	indexed so far, and says how far along it is.

	Without the library feature there's nothing to search, and the
	palette says so.  */

const fs = require ("fs");
const pathTool = require ("path");
const searchIndex = require ("./searchIndex.js");

const fnameIndex = "index.bin";
const msBeforeFirstLoad = 1500; //after startup, so the window comes up first
const msMinWriteDelay = 2000;
const msIdleWriteDelay = 10 * 60 * 1000, ctChangesToWrite = 200; //12/5/26 by CC -- see WHEN THE FILE IS WRITTEN
const ctPagesAChunk = 200; //see CATCHING UP
const maxResults = 30;

module.exports = function (context) {
	var library; //the library feature's main.js, what it shares
	var theIndex = searchIndex.createIndex ();
	var flReady = false;
	var timerWrite, flTimerIsShort = false, msLastWrite = 0;
	var ctUnwritten = 0; //pages indexed or dropped since the file was written
	var theToDo = [], ixToDo = 0; //the ids still to be looked at, while catching up
	var lastSync = {ctAdded: 0, ctRemoved: 0, flFromFile: false, flDone: false};

	try {
		library = require ("../library/main.js").api;
		}
	catch (err) {
		console.log ("The library-search feature can't find the library feature: " + err.message);
		}

	function getIndexPath () {
		return (pathTool.join (context.dataFolder, fnameIndex));
		}
	function writeNow () {
		if (timerWrite !== undefined) {
			clearTimeout (timerWrite);
			timerWrite = undefined;
			}
		const whenStarted = Date.now ();
		try {
			fs.mkdirSync (context.dataFolder, {recursive: true});
			context.writeFileAtomic (getIndexPath (), theIndex.serialize ()); //12/5/26 by CC -- the app's own way of writing a whole file or none of it
			}
		catch (err) {
			console.log ("The search index can't be written because " + err.message);
			}
		msLastWrite = Date.now () - whenStarted;
		ctUnwritten = 0;
		}
	function writeSoon (flShort) { //12/5/26 by CC -- flShort: in a moment, not in ten minutes
		if ((timerWrite !== undefined) && ((flShort !== true) || flTimerIsShort)) {
			return;
			}
		clearTimeout (timerWrite);
		flTimerIsShort = flShort === true;
		timerWrite = setTimeout (function () {
			timerWrite = undefined;
			if (isCatchingUp ()) { //not half an index; it's written when the rest is in
				return;
				}
			writeNow ();
			}, (flTimerIsShort) ? Math.max (msMinWriteDelay, msLastWrite * 50) : msIdleWriteDelay);
		}
	function noteChanges (ct) { //the index isn't what the file has any more
		ctUnwritten += ct;
		if (ctUnwritten > 0) {
			writeSoon (ctUnwritten >= ctChangesToWrite);
			}
		}
	function isCatchingUp () {
		return (ixToDo < theToDo.length);
		}
	function getPageText (thePage) { //the words the reader saw: the page's HTML as text, with each {{page.xxx}} in it replaced by that value from the front matter, as the shell does when it draws the page
		const theFrontMatter = ((typeof thePage.frontMatter === "object") && (thePage.frontMatter !== null)) ? thePage.frontMatter : {};
		const htmltext = thePage.html.replace (/\{\{page\.([A-Za-z0-9_]+)\}\}/g, function (theMatch, theName) {
			const theValue = (Object.prototype.hasOwnProperty.call (theFrontMatter, theName)) ? theFrontMatter [theName] : undefined;
			return (((typeof theValue === "string") || (typeof theValue === "number")) ? String (theValue) : " ");
			});
		const theHeading = /^\s*<h1\b[^>]*>([\s\S]*?)<\/h1\s*>/i.exec (htmltext); //12/5/26 by CC -- a page that starts with its title as a heading: the title is searched as the title, and a snippet from the top doesn't say it twice
		if ((theHeading !== null) && (typeof thePage.title === "string") && (searchIndex.htmlToText (theHeading [1]) === thePage.title.replace (/\s+/g, " ").trim ())) {
			return (searchIndex.htmlToText (htmltext.substr (theHeading [0].length)));
			}
		return (searchIndex.htmlToText (htmltext));
		}
	function indexPage (theEntry, thePage) {
		if (thePage === undefined) {
			thePage = library.getPage (theEntry.id);
			}
		if (thePage === undefined) {
			return (false);
			}
		return (theIndex.addDoc ({id: theEntry.id, url: theEntry.url, title: theEntry.title, site: theEntry.site, when: theEntry.when, hash: theEntry.hash, text: getPageText (thePage)}));
		}
	function isStale (theEntry) { //does the index not have this page, or have it with other words?
		const theDoc = theIndex.getDoc (theEntry.id);
		return ((theDoc === undefined) || (theDoc.hash !== theEntry.hash) || (theDoc.title !== theEntry.title));
		}
	function catchUp () { //12/5/26 by CC -- the next couple of hundred of the pages the index doesn't have; see CATCHING UP
		const theEntries = library.getEntries ();
		const ixStop = Math.min (theToDo.length, ixToDo + ctPagesAChunk);
		var ctAdded = 0;
		while (ixToDo < ixStop) {
			const theEntry = theEntries [theToDo [ixToDo++]];
			if ((theEntry !== undefined) && isStale (theEntry) && indexPage (theEntry)) { //still in the library, and not indexed meanwhile because it was read
				ctAdded++;
				}
			}
		lastSync.ctAdded += ctAdded;
		ctUnwritten += ctAdded;
		if (isCatchingUp ()) {
			setImmediate (catchUp);
			}
		else {
			theToDo = [];
			ixToDo = 0;
			lastSync.flDone = true;
			if (ctUnwritten > 0) {
				writeSoon (true);
				}
			}
		}
	function ensureReady () { //the index as the file has it, brought up to date with the library
		if (flReady || (library === undefined)) {
			return;
			}
		flReady = true;
		var flFromFile = false;
		try {
			flFromFile = theIndex.load (fs.readFileSync (getIndexPath ()));
			}
		catch (err) { //no file yet
			}
		const theEntries = library.getEntries ();
		var ctRemoved = 0;
		theIndex.getIds ().forEach (function (id) {
			if (theEntries [id] === undefined) {
				theIndex.removeDoc (id);
				ctRemoved++;
				}
			});
		theToDo = [];
		ixToDo = 0;
		Object.keys (theEntries).forEach (function (id) {
			const theEntry = theEntries [id];
			if (isStale (theEntry)) {
				theToDo.push (id);
				}
			else {
				theIndex.getDoc (id).when = theEntry.when; //the file's is as old as the file
				}
			});
		lastSync = {ctAdded: 0, ctRemoved, flFromFile, flDone: false};
		ctUnwritten += ctRemoved;
		catchUp (); //the first of it now, so a library that's a little behind is ready at once; the rest in turns
		}

	if (library !== undefined) {
		library.on (function (theName, theData) {
			if (!flReady) { //not loaded yet; the comparison with the library's list will find it
				return;
				}
			switch (theName) {
				case "saved":
					if (indexPage (theData.entry, theData.page)) { //12/5/26 by CC -- false when the page was read again and has the words it had: nothing to write
						noteChanges (1);
						}
					break;
				case "removed":
					if (theIndex.removeDoc (theData.id)) {
						theIndex.compactIfWorthIt ();
						noteChanges (1);
						}
					break;
				case "cleared":
					theIndex.clear ();
					theToDo = [];
					ixToDo = 0;
					lastSync.flDone = true;
					ctUnwritten++;
					writeSoon (true);
					break;
				}
			});
		setTimeout (ensureReady, msBeforeFirstLoad);
		}

	context.handle ("search", function (theText) { //{flLibrary, query, ctMatches, results, ctPages, ms}
		if (library === undefined) {
			return ({flLibrary: false, query: searchIndex.parseQuery (""), ctMatches: 0, results: [], ctPages: 0, ms: 0});
			}
		ensureReady ();
		const whenStarted = process.hrtime.bigint ();
		const theAnswer = theIndex.search (String (theText).substr (0, 500), {
			limit: maxResults,
			getText: function (id) {
				const thePage = library.getPage (id);
				return ((thePage === undefined) ? undefined : getPageText (thePage));
				}
			});
		theAnswer.flLibrary = true;
		theAnswer.ctPages = theIndex.getStats ().ctPages;
		if (isCatchingUp ()) { //12/5/26 by CC -- the answer is from part of the library; the palette says so, and asks again
			theAnswer.indexing = {ctDone: ixToDo, ctTotal: theToDo.length};
			}
		theAnswer.ms = Number (process.hrtime.bigint () - whenStarted) / 1000000;
		return (theAnswer);
		});
	context.handle ("getStats", function () {
		ensureReady ();
		const theStats = theIndex.getStats ();
		theStats.lastSync = lastSync;
		theStats.ctUnwritten = ctUnwritten;
		theStats.flCatchingUp = isCatchingUp ();
		theStats.flLibrary = library !== undefined;
		return (theStats);
		});
	context.handle ("flush", function () { //write the file now; the test looks at it
		ensureReady ();
		writeNow ();
		return (true);
		});
	context.app.on ("before-quit", function () {
		if (flReady && (ctUnwritten > 0)) { //what's indexed so far, if it's still catching up; the rest is found next time
			writeNow ();
			}
		});
	};
