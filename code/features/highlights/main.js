/*  highlights/main.js -- 12/5/26 by CC

	HIGHLIGHTS ARE MARKDOWN. The reader's highlights and notes are kept
	one file per page, in <data folder>/features/highlights/, named for
	the page's host and path:

		---
		title: 'Highlights: The long read'
		url: http://example.com/2026/11/09/longread.md
		created: '2026-12-05T10:00:00.000Z'
		updated: '2026-12-05T10:05:00.000Z'
		anchors:
		  - {id: k3j2h1, color: yellow, created: '2026-12-05T10:00:00.000Z', position: 1234, quote: 3f2a9c1b04, prefix: 'the words just before ', suffix: ' the words just after'}
		---

		# The long read

		Highlights from <http://example.com/2026/11/09/longread.md>

		> the words that were highlighted

		The note, as ordinary paragraphs.

		> the next ones

	The body is what a person reads, and edits: a quote, and under it
	its note. Nothing else is there, no HTML comments and no blocks of
	data, so it reads as a page of quotes and notes in BonBon and in
	any editor. The file is read again each time its page is loaded and
	whenever it changes on disk, so a note fixed in another editor is
	the note.

	Where each highlight was in the page (the words around it and how
	far in, which is how it's found again when the page has changed),
	its color and its date are in the front matter, a line for each
	under anchors. A line belongs to the quote whose words have its
	fingerprint (quote: the first ten digits of the SHA-1 of the
	words), the first such when the same words are highlighted twice.
	So the quotes can be put in another order, and one that's deleted
	takes its line with it at the next save. A quote with no line, one
	typed in by hand or one whose words were edited, is a highlight
	too, found in the page by its words alone. What's above the first
	quote is the person's to change and is kept as it is.

	index.md in the same folder is made here: every page that has
	highlights, each linked to its file by a file: address, which BonBon
	opens as a local file.

	The window does the finding and the drawing, renderer.js; this file
	only reads, writes, and lists.  */

const electron = require ("electron");
const fs = require ("fs");
const pathTool = require ("path");
const urlTool = require ("url");
const crypto = require ("crypto");
const yaml = require ("js-yaml");

const fnameIndex = "index.md";
const maxFnameLength = 120;

module.exports = function (context) {
	const theFolder = context.dataFolder;
	var lastWritten = {}; //fname -> the text we wrote there last, so our own writes aren't taken for the reader's edits
	var theWatcher, watchTimers = {};
	var theSummaries; //12/5/26 by CC -- fname -> {fname, url, title, updated, ct, ctNotes}, what index.md says of each file; undefined until the folder has been read

	function getPageUrl (theUrl) { //a page is its address without the part after #
		if (typeof theUrl !== "string") {
			return (undefined);
			}
		const ix = theUrl.indexOf ("#");
		return ((ix === -1) ? theUrl : theUrl.substr (0, ix));
		}
	function getBaseName (theUrl) { //example.com/2026/11/09/longread.md -> example.com-2026-11-09-longread
		var theName;
		try {
			const urlParsed = new URL (theUrl);
			var thePath = decodeURIComponent (urlParsed.pathname);
			if (urlParsed.protocol === "file:") {
				theName = "local-" + thePath;
				}
			else {
				theName = urlParsed.host + thePath + urlParsed.search;
				}
			}
		catch (err) {
			theName = String (theUrl);
			}
		theName = theName.replace (/\.(md|markdown)$/i, "").replace (/[^A-Za-z0-9._]+/g, "-").replace (/^[-.]+|[-.]+$/g, "");
		if (theName.length > maxFnameLength) {
			theName = theName.substr (0, maxFnameLength).replace (/[-.]+$/, "");
			}
		if ((theName.length === 0) || (theName.toLowerCase () === "index")) { //index.md is the list of them all
			theName = "page-" + theName;
			}
		return (theName);
		}

	function recoverFrontMatter (theLines) { //12/5/26 by CC -- what can be read of front matter that isn't YAML any more

		/*  A person, or their editor, takes the quotes off a title with a
			colon in it and the whole block stops being YAML. The page's
			highlights mustn't go with it: the file would look like someone
			else's, a second one would be started, and the notes in the
			first would be stranded. So each line is read on its own. A
			line that still won't read gives up its value as plain text
			(title: Highlights: My notes), and a line under anchors that
			won't read loses only itself: its quote is still in the body,
			and is found in the page by its words.  */

		const frontMatter = {flRecovered: true};
		var flInAnchors = false;
		function stripQuotes (theValue) {
			theValue = theValue.trim ();
			const theMatch = /^(['"])(.*)\1$/.exec (theValue);
			return ((theMatch === null) ? theValue : theMatch [2]);
			}
		theLines.forEach (function (theLine) {
			const anchorMatch = /^\s*-\s+(\{.*\})\s*$/.exec (theLine);
			if (flInAnchors && (anchorMatch !== null)) {
				try {
					const theAnchor = yaml.load (anchorMatch [1]);
					if ((theAnchor !== null) && (typeof theAnchor === "object")) {
						frontMatter.anchors.push (theAnchor);
						}
					}
				catch (err) {
					console.log ("highlights: can't read a line under anchors because " + err.message.split ("\n") [0]);
					}
				return;
				}
			const keyMatch = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec (theLine);
			if (keyMatch === null) {
				return;
				}
			const theKey = keyMatch [1];
			flInAnchors = theKey === "anchors";
			if (flInAnchors) {
				frontMatter.anchors = [];
				return;
				}
			if ((theKey === "__proto__") || (theKey === "constructor") || (theKey === "prototype")) {
				return;
				}
			try {
				const jstruct = yaml.load (theLine);
				frontMatter [theKey] = jstruct [theKey];
				}
			catch (err) {
				frontMatter [theKey] = stripQuotes (keyMatch [2]);
				}
			});
		return (frontMatter);
		}
	function getBodyUrl (bodyLines) { //12/5/26 by CC -- the address in the body's "Highlights from <address>" line, which says whose file it is when the front matter can't
		for (var i = 0; i < bodyLines.length; i++) {
			if (/^\s{0,3}>/.test (bodyLines [i])) { //the first quote: what's under it is the reader's
				break;
				}
			const theMatch = /^Highlights from <([^<>\s]+)>\s*$/.exec (bodyLines [i].trim ());
			if (theMatch !== null) {
				return (theMatch [1]);
				}
			}
		return (undefined);
		}
	function getFileUrlOf (theParts) { //12/5/26 by CC -- the page a file's highlights are of: the front matter's url, or else the body's
		if ((typeof theParts.frontMatter.url === "string") && (theParts.frontMatter.url.length > 0)) {
			return (theParts.frontMatter.url);
			}
		return (getBodyUrl (theParts.bodyLines));
		}
	function splitFile (theText) { //{frontMatter, body}
		const theLines = theText.replace (/\r\n?/g, "\n").split ("\n");
		var frontMatter = {}, ixBody = 0;
		if (theLines [0].trim () === "---") {
			for (var i = 1; i < theLines.length; i++) {
				if ((theLines [i].trim () === "---") || (theLines [i].trim () === "...")) {
					try {
						const jstruct = yaml.load (theLines.slice (1, i).join ("\n"));
						if ((jstruct !== null) && (typeof jstruct === "object") && !Array.isArray (jstruct)) {
							frontMatter = jstruct;
							}
						}
					catch (err) {
						console.log ("highlights: the front matter of a highlights file isn't YAML (" + err.message.split ("\n") [0] + "), reading it a line at a time.");
						frontMatter = recoverFrontMatter (theLines.slice (1, i));
						}
					ixBody = i + 1;
					break;
					}
				}
			}
		return ({frontMatter, bodyLines: theLines.slice (ixBody)});
		}
	function toDateString (theValue, theDefault) { //YAML reads a date as a date; we keep them as text
		if (theValue instanceof Date) {
			return (isNaN (theValue.getTime ()) ? theDefault : theValue.toISOString ());
			}
		return ((typeof theValue === "string") ? theValue : theDefault);
		}
	function readFile (fname) { //undefined when there's no such file
		try {
			return (fs.readFileSync (pathTool.join (theFolder, fname)).toString ());
			}
		catch (err) {
			return (undefined);
			}
		}

	//Markdown, out and in

	function escapeQuote (theText) { //the quote is the page's words, not Markdown: what would be read as Markdown gets a backslash
		theText = theText.replace (/[\\*_`<\[\]]/g, "\\$&");
		theText = theText.replace (/^([#+\->=~|])/, "\\$1").replace (/^(\d+)([.)])/, "$1\\$2");
		return (theText);
		}
	function unescapeQuote (theText) {
		return (theText.replace (/\\([!-\/:-@\[-`{-~])/g, "$1"));
		}
	function escapeNoteLine (theLine) { //a note is Markdown, the reader's own; only a line that would be taken for the next quote is changed
		if (/^\s{0,3}>/.test (theLine)) {
			return (theLine.replace (/^(\s*)/, "$1\\"));
			}
		return (theLine);
		}
	function unescapeNoteLine (theLine) {
		return (theLine.replace (/^(\s{0,3})\\>/, "$1>"));
		}
	function getFingerprint (theQuote) { //what ties a quote in the body to its line in the front matter
		return (crypto.createHash ("sha1").update (theQuote).digest ("hex").substr (0, 10));
		}
	function normalizeSpace (theText) {
		return (theText.replace (/\s+/g, " ").trim ());
		}
	function newId () {
		return (Math.random ().toString (36).substr (2, 8));
		}

	function parseBody (bodyLines, theAnchors, whenDefault) { //{preamble, highlights}; theAnchors: the front matter's list
		const theHighlights = [], preambleLines = [];
		var current, usedIds = {};
		const anchorsLeft = (Array.isArray (theAnchors) ? theAnchors : []).filter (function (item) {
			return ((item !== null) && (typeof item === "object"));
			});
		function finish () {
			if (current !== undefined) {
				const theQuote = normalizeSpace (unescapeQuote (current.quoteLines.join (" ")));
				if (theQuote.length > 0) {
					const theFingerprint = getFingerprint (theQuote);
					const ixAnchor = anchorsLeft.findIndex (function (item) {
						return (String (item.quote) === theFingerprint);
						});
					const theMeta = (ixAnchor === -1) ? {} : anchorsLeft.splice (ixAnchor, 1) [0]; //none: typed in by hand, or its words were edited
					var theId = ((typeof theMeta.id === "string") || (typeof theMeta.id === "number")) ? String (theMeta.id) : newId ();
					while (usedIds [theId] === true) { //a line copied and pasted by hand
						theId = newId ();
						}
					usedIds [theId] = true;
					theHighlights.push ({
						id: theId,
						quote: theQuote,
						note: current.noteLines.map (unescapeNoteLine).join ("\n").trim (),
						color: (typeof theMeta.color === "string") ? theMeta.color : undefined,
						created: toDateString (theMeta.created, whenDefault),
						position: (typeof theMeta.position === "number") ? theMeta.position : undefined,
						prefix: ((theMeta.prefix === undefined) || (theMeta.prefix === null)) ? "" : String (theMeta.prefix),
						suffix: ((theMeta.suffix === undefined) || (theMeta.suffix === null)) ? "" : String (theMeta.suffix)
						});
					}
				current = undefined;
				}
			}
		bodyLines.forEach (function (theLine) {
			if (/^\s{0,3}>/.test (theLine)) {
				if ((current !== undefined) && (current.stage !== "quote")) { //the next one
					finish ();
					}
				if (current === undefined) {
					current = {stage: "quote", quoteLines: [], noteLines: []};
					}
				current.quoteLines.push (theLine.replace (/^\s{0,3}>\s?/, ""));
				return;
				}
			if (current === undefined) {
				preambleLines.push (theLine); //what's above the first quote is kept as it is
				}
			else if (current.stage === "quote") {
				if (theLine.trim ().length === 0) {
					current.stage = "note";
					}
				else {
					current.quoteLines.push (theLine); //Markdown's lazy line: still the quote
					}
				}
			else {
				current.noteLines.push (theLine);
				}
			});
		finish ();
		return ({preamble: preambleLines.join ("\n").trim (), highlights: theHighlights});
		}

	function getDefaultPreambleUrl (theUrl) { //the address as it's written in the body, between < and >
		return (theUrl.replace (/[<>\s]/g, encodeURIComponent));
		}
	function getDefaultPreamble (theUrl, theTitle) {
		return ("# " + escapeQuote (theTitle) + "\n\nHighlights from <" + getDefaultPreambleUrl (theUrl) + ">");
		}
	function buildFile (theRecord) { //{url, title, created, updated, preamble, highlights}
		var theBody = theRecord.preamble + "\n";
		const theAnchors = theRecord.highlights.map (function (theHighlight) {
			const theQuote = normalizeSpace (theHighlight.quote);
			theBody += "\n> " + escapeQuote (theQuote) + "\n";
			if ((typeof theHighlight.note === "string") && (theHighlight.note.trim ().length > 0)) {
				theBody += "\n" + theHighlight.note.trim ().replace (/\r\n?/g, "\n").split ("\n").map (escapeNoteLine).join ("\n") + "\n";
				}
			const theAnchor = {id: theHighlight.id, color: theHighlight.color, created: theHighlight.created};
			if (typeof theHighlight.position === "number") {
				theAnchor.position = theHighlight.position;
				}
			theAnchor.quote = getFingerprint (theQuote);
			theAnchor.prefix = theHighlight.prefix || "";
			theAnchor.suffix = theHighlight.suffix || "";
			return (theAnchor);
			});
		return ("---\n" + yaml.dump ({
			title: "Highlights: " + theRecord.title,
			url: theRecord.url,
			created: theRecord.created,
			updated: theRecord.updated,
			anchors: theAnchors
			}, {lineWidth: -1, flowLevel: 2}) + "---\n\n" + theBody); //flowLevel: each anchor is one line
		}

	//the files

	function findFile (theUrl) { //{fname, text}: the page's file, or the name a new one gets; text is undefined when there's none yet
		const baseName = getBaseName (theUrl);
		for (var i = 1; i < 1000; i++) {
			const fname = baseName + ((i === 1) ? "" : "-" + i) + ".md";
			const theText = readFile (fname);
			if (theText === undefined) {
				return ({fname, text: undefined});
				}
			const urlOfFile = getFileUrlOf (splitFile (theText));
			if ((urlOfFile === theUrl) || (urlOfFile === getDefaultPreambleUrl (theUrl))) { //two addresses can come to the same name; the file says whose it is
				return ({fname, text: theText});
				}
			}
		throw new Error ("Can't find a name for the highlights of " + theUrl);
		}
	function readRecord (fname, theText) {
		const theParts = splitFile (theText);
		var whenFile;
		try {
			whenFile = fs.statSync (pathTool.join (theFolder, fname)).mtime.toISOString ();
			}
		catch (err) {
			whenFile = new Date ().toISOString ();
			}
		const theBody = parseBody (theParts.bodyLines, theParts.frontMatter.anchors, whenFile);
		var theTitle = (typeof theParts.frontMatter.title === "string") ? theParts.frontMatter.title.replace (/^Highlights: /, "") : undefined;
		return ({
			fname,
			url: getFileUrlOf (theParts), //12/5/26 by CC -- from the body when the front matter doesn't say
			title: theTitle,
			created: toDateString (theParts.frontMatter.created, whenFile),
			updated: toDateString (theParts.frontMatter.updated, whenFile),
			preamble: theBody.preamble,
			highlights: theBody.highlights
			});
		}
	function getFileUrl (fname) {
		return (urlTool.pathToFileURL (pathTool.join (theFolder, fname)).href);
		}
	function isOwnFile (theUrl) { //12/5/26 by CC -- a file: address in the highlights folder: a highlights file, or the list of them

		/*  A highlights file opened in BonBon is a Markdown page like any
			other, and highlighting in it would make a highlights file
			about a highlights file, in this same folder and in the list.
			They're notes already; they're edited as text.  */

		try {
			if (new URL (theUrl).protocol !== "file:") {
				return (false);
				}
			const theRelative = pathTool.relative (pathTool.resolve (theFolder), pathTool.resolve (urlTool.fileURLToPath (theUrl)));
			return ((theRelative.length > 0) && (theRelative.split (pathTool.sep) [0] !== "..") && !pathTool.isAbsolute (theRelative));
			}
		catch (err) {
			return (false);
			}
		}
	function writeFile (fname, theText) {
		fs.mkdirSync (theFolder, {recursive: true});
		lastWritten [fname] = theText;
		context.writeFileAtomic (pathTool.join (theFolder, fname), theText); //12/5/26 by CC -- whole or not at all; these are the reader's notes
		startWatching ();
		}

	function loadPage (theUrl) { //what the window asks for when a page arrives: {url, fname, urlFile, highlights}
		theUrl = getPageUrl (theUrl);
		if (theUrl === undefined) {
			return ({highlights: []});
			}
		if (isOwnFile (theUrl)) { //12/5/26 by CC
			return ({url: theUrl, flOwnFile: true, highlights: []});
			}
		const theFile = findFile (theUrl);
		if (theFile.text === undefined) {
			return ({url: theUrl, highlights: []});
			}
		const theRecord = readRecord (theFile.fname, theFile.text);
		return ({url: theUrl, fname: theFile.fname, urlFile: getFileUrl (theFile.fname), highlights: theRecord.highlights});
		}
	function savePage (theData) { //{url, title, highlights}: the whole list for the page; an empty one takes the file away
		const theUrl = getPageUrl (theData.url);
		if ((theUrl === undefined) || !Array.isArray (theData.highlights)) {
			throw new Error ("Can't save the highlights because there's no page to save them for.");
			}
		if (isOwnFile (theUrl)) { //12/5/26 by CC
			throw new Error ("Can't save highlights for a highlights file.");
			}
		const theFile = findFile (theUrl);
		const now = new Date ().toISOString ();
		if (theData.highlights.length === 0) {
			if (theFile.text !== undefined) {
				delete lastWritten [theFile.fname];
				fs.unlinkSync (pathTool.join (theFolder, theFile.fname));
				noteFileChanged (theFile.fname, undefined);
				}
			return ({url: theUrl});
			}
		const theTitle = ((typeof theData.title === "string") && (theData.title.trim ().length > 0)) ? normalizeSpace (theData.title) : theUrl;
		var theRecord = {url: theUrl, title: theTitle, created: now, preamble: getDefaultPreamble (theUrl, theTitle)};
		if (theFile.text !== undefined) {
			const theOld = readRecord (theFile.fname, theFile.text);
			theRecord.created = theOld.created;
			if (theOld.preamble.length > 0) {
				theRecord.preamble = theOld.preamble;
				}
			}
		theRecord.updated = now;
		theRecord.highlights = theData.highlights.map (function (item) {
			return ({
				id: String (item.id),
				quote: String (item.quote),
				note: (typeof item.note === "string") ? item.note : "",
				color: String (item.color),
				created: (typeof item.created === "string") ? item.created : now,
				position: item.position,
				prefix: (typeof item.prefix === "string") ? item.prefix : "",
				suffix: (typeof item.suffix === "string") ? item.suffix : ""
				});
			});
		writeFile (theFile.fname, buildFile (theRecord));
		theRecord.fname = theFile.fname;
		noteFileChanged (theFile.fname, theRecord);
		return ({url: theUrl, fname: theFile.fname, urlFile: getFileUrl (theFile.fname)});
		}
	function getMarkdown (theData) { //12/5/26 by CC -- {url, title, highlights}: the page's quotes and notes for the clipboard, written as the file's are, so what's pasted reads as what was highlighted
		const theUrl = String (theData.url);
		const theTitle = ((typeof theData.title === "string") && (theData.title.trim ().length > 0)) ? normalizeSpace (theData.title) : theUrl;
		var theText = "# Highlights from [" + escapeLinkText (theTitle) + "](" + escapeLinkUrl (theUrl) + ")\n";
		(Array.isArray (theData.highlights) ? theData.highlights : []).forEach (function (theHighlight) {
			if ((theHighlight === null) || (typeof theHighlight !== "object") || (typeof theHighlight.quote !== "string")) {
				return;
				}
			theText += "\n> " + escapeQuote (normalizeSpace (theHighlight.quote)) + "\n";
			if ((typeof theHighlight.note === "string") && (theHighlight.note.trim ().length > 0)) {
				theText += "\n" + theHighlight.note.trim ().replace (/\r\n?/g, "\n").split ("\n").map (escapeNoteLine).join ("\n") + "\n";
				}
			});
		return (theText);
		}

	//index.md

	function escapeLinkText (theText) {
		return (theText.replace (/[\\\[\]*_`<]/g, "\\$&"));
		}
	function escapeLinkUrl (theUrl) {
		return (theUrl.replace (/[()\s<>]/g, function (ch) {
			return ("%" + ch.charCodeAt (0).toString (16).toUpperCase ());
			}));
		}
	function getSummary (theRecord) { //12/5/26 by CC -- what the list says of a file, or undefined when it isn't listed
		if ((theRecord.url === undefined) || (theRecord.highlights.length === 0) || isOwnFile (theRecord.url)) {
			return (undefined);
			}
		return ({
			fname: theRecord.fname,
			url: theRecord.url,
			title: theRecord.title,
			updated: theRecord.updated,
			ct: theRecord.highlights.length,
			ctNotes: theRecord.highlights.filter (function (item) {
				return ((typeof item.note === "string") && (item.note.trim ().length > 0));
				}).length
			});
		}
	function scanFolder () { //read every file in the folder for the list
		var theNames = [];
		theSummaries = {};
		try {
			theNames = fs.readdirSync (theFolder);
			}
		catch (err) { //no folder yet
			}
		theNames.forEach (function (fname) {
			if (/\.md$/i.test (fname) && (fname !== fnameIndex)) {
				const theText = readFile (fname);
				if (theText !== undefined) {
					const theSummary = getSummary (readRecord (fname, theText));
					if (theSummary !== undefined) {
						theSummaries [fname] = theSummary;
						}
					}
				}
			});
		}
	function noteFileChanged (fname, theRecord) { //12/5/26 by CC -- a file was written, changed or deleted (theRecord undefined): the list is written again

		/*  The list used to be made from scratch at every save, each
			file in the folder read and parsed, in the main process, at
			every click on a color. Now the folder is read once, the
			first time the list is wanted, and after that a save changes
			the one line that's about its file.  */

		if (theSummaries === undefined) {
			scanFolder (); //the file that changed is among them
			}
		else {
			const theSummary = (theRecord === undefined) ? undefined : getSummary (theRecord);
			if (theSummary === undefined) {
				delete theSummaries [fname];
				}
			else {
				theSummaries [fname] = theSummary;
				}
			}
		writeIndex ();
		}
	function buildIndex () { //All Highlights: the folder is read afresh, whatever was done to it while we weren't looking; answers the file's address
		scanFolder ();
		return (writeIndex ());
		}
	function writeIndex () { //answers the file's address
		const theRecords = Object.keys (theSummaries).map (function (fname) {
			return (theSummaries [fname]);
			});
		theRecords.sort (function (a, b) {
			return (String (b.updated).localeCompare (String (a.updated)));
			});
		var theText = "---\n" + yaml.dump ({title: "All highlights", updated: new Date ().toISOString ()}) + "---\n\n# All highlights\n\n";
		if (theRecords.length === 0) {
			theText += "Nothing's highlighted yet. Select some words in a page and choose Highlight.\n";
			}
		else {
			theText += "Every page with highlights, the one changed last at the top. Each is a Markdown file in this folder.\n\n";
			theRecords.forEach (function (theRecord) {
				const ct = theRecord.ct, ctNotes = theRecord.ctNotes;
				const theDate = new Date (theRecord.updated);
				theText += "* [" + escapeLinkText (theRecord.title || theRecord.url) + "](" + escapeLinkUrl (getFileUrl (theRecord.fname)) + ") -- ";
				theText += ct + ((ct === 1) ? " highlight" : " highlights");
				if (ctNotes > 0) {
					theText += ", " + ctNotes + ((ctNotes === 1) ? " note" : " notes");
					}
				if (!isNaN (theDate.getTime ())) {
					theText += ", " + theDate.toLocaleDateString (undefined, {year: "numeric", month: "long", day: "numeric"});
					}
				theText += ". [The page](" + escapeLinkUrl (theRecord.url) + ")\n";
				});
			}
		writeFile (fnameIndex, theText);
		return (getFileUrl (fnameIndex));
		}

	//the reader's own edits

	function startWatching () {

		/*  A note fixed in another editor should show in the page that's
			open. The folder is watched; a file that changed and doesn't
			hold what we wrote there last was changed by someone else, and
			the window is told which page it belongs to. Watching is a
			nicety: where it can't be had, the file is still read each
			time its page is loaded.  */

		if (theWatcher !== undefined) {
			return;
			}
		try {
			theWatcher = fs.watch (theFolder, function (theEvent, fname) {
				if ((typeof fname !== "string") || !/\.md$/i.test (fname) || (fname === fnameIndex)) {
					return;
					}
				clearTimeout (watchTimers [fname]);
				watchTimers [fname] = setTimeout (function () {
					delete watchTimers [fname];
					const theText = readFile (fname);
					if (theText === lastWritten [fname]) {
						return;
						}
					if (theText === undefined) {
						delete lastWritten [fname];
						}
					else {
						lastWritten [fname] = theText;
						}
					if (theSummaries !== undefined) { //12/5/26 by CC -- the list says how many highlights and notes each file has
						try {
							noteFileChanged (fname, (theText === undefined) ? undefined : readRecord (fname, theText));
							}
						catch (err) {
							console.log ("highlights: can't write the list again because " + err.message);
							}
						}
					context.send ("fileChanged", {fname, url: (theText === undefined) ? undefined : getFileUrlOf (splitFile (theText))});
					}, 200);
				});
			theWatcher.on ("error", function () {
				theWatcher = undefined;
				});
			}
		catch (err) { //no folder yet, or no watching here
			theWatcher = undefined;
			}
		}

	context.handle ("load", loadPage);
	context.handle ("save", savePage);
	context.handle ("getIndex", buildIndex);
	context.handle ("openFolder", function () {
		fs.mkdirSync (theFolder, {recursive: true});
		return (electron.shell.openPath (theFolder));
		});
	context.handle ("copy", function (theData) { //12/5/26 by CC -- the page's highlights, not text: the Markdown is made here, with the file's escaping
		const theText = getMarkdown (theData);
		return (Promise.resolve (electron.clipboard.writeText (theText)).then (function () { //the clipboard answers later since Electron 44, see getClipboardText in the app's main.js
			return (theText);
			}));
		});
	startWatching ();
	};
