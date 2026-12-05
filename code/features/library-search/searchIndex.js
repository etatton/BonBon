/*  library-search/searchIndex.js -- 12/5/26 by CC

	THE INDEX of the words in everything the reader has read. An inverted
	index: for each word, the pages it's in and where in each. It's kept
	in the main process by main.js, which is all that knows about the
	app; this file is plain JavaScript with no packages, so the test can
	build ten thousand pages with it and time it.

	A page is a title and a text. Both are cut into words: runs of
	letters and digits, lower case, accents taken off (cafe finds café).
	A word's place is its number in the page, the title's words first,
	then a gap, then the text's, so a phrase can't run from the title
	into the text.

	For each word there's one buffer, the word's postings, a run of
	whole numbers written small (seven bits a byte, the low ones
	first). One posting is a page: how far its number is past the
	last page's, how many of the word's places are in the title, how
	many places in all, how many bytes the places take, then the
	places, each as the distance from the one before. The byte count is
	there so a search that only needs to know which pages have the word
	steps over the places without reading them.

	Adding a page appends to the buffers of its words. Removing one only
	marks it gone; its postings are passed over, and compact () writes
	them out when a quarter of the pages are ghosts. So the index is
	changed a page at a time as the library saves and evicts.

	On disk it's one file: a line that says what it is, the length of
	the head, the head as JSON (the pages, the words, how long each
	word's buffer is), and then the buffers end to end.  */

const fileSignature = "BONBON-SEARCH-INDEX-2\n"; //12/5/26 by CC -- 2: what's a page's text changed (htmlToText), so a file written before is made again
const maxTokenLength = 40, maxTitleTokens = 200, maxBodyTokens = 100000;
const maxPrefixTerms = 64; //the last word typed stands for every word that starts with it; no more than this many of them, the commonest
const maxDocsToCheckForPhrase = 3000;

const reToken = /[\p{L}\p{N}]+/gu;
const reNotAscii = /[^\x00-\x7f]/;

function foldToken (theText) { //a word as the index knows it
	theText = theText.toLowerCase ();
	if (reNotAscii.test (theText)) {
		theText = theText.normalize ("NFKD").replace (/[̀-ͯ]/g, "");
		}
	return ((theText.length > maxTokenLength) ? theText.substr (0, maxTokenLength) : theText);
	}
function getTokens (theText, maxTokens) { //the words of a text, in order
	const theTokens = [];
	if (typeof theText !== "string") {
		return (theTokens);
		}
	reToken.lastIndex = 0;
	var theMatch;
	while (((theMatch = reToken.exec (theText)) !== null) && (theTokens.length < maxTokens)) {
		const theToken = foldToken (theMatch [0]);
		if (theToken.length > 0) {
			theTokens.push (theToken);
			}
		}
	return (theTokens);
	}
function getTokensWithPlaces (theText, maxTokens) { //[{token, start, end}], for drawing a snippet
	const theTokens = [];
	const re = new RegExp (reToken.source, "gu");
	var theMatch;
	while (((theMatch = re.exec (theText)) !== null) && (theTokens.length < maxTokens)) {
		const theToken = foldToken (theMatch [0]);
		if (theToken.length > 0) {
			theTokens.push ({token: theToken, start: theMatch.index, end: theMatch.index + theMatch [0].length});
			}
		}
	return (theTokens);
	}

function htmlToText (htmltext) { //a page's words, from the HTML the Markdown converter made: the tags out, a space where a block ended, the entities back to characters
	if (typeof htmltext !== "string") {
		return ("");
		}
	htmltext = htmltext.replace (/<!--[\s\S]*?(-->|$)/g, " ").replace (/<(script|style|template)\b[^>]*>[\s\S]*?(<\/\1\s*>|$)/gi, " "); //12/5/26 by CC -- this is the converter's HTML, before the shell cleans it: what's in a script, a style, a template or a comment is never on the page the reader sees, so its words aren't the page's
	return (htmltext.replace (/<[^>]*>/g, " ").replace (/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, function (theMatch, theName) {
		const theNames = {amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " "};
		if (theName.charAt (0) === "#") {
			const theCode = (theName.charAt (1).toLowerCase () === "x") ? parseInt (theName.substr (2), 16) : parseInt (theName.substr (1), 10);
			try {
				return (String.fromCodePoint (theCode));
				}
			catch (err) {
				return (" ");
				}
			}
		return ((theNames [theName] === undefined) ? theMatch : theNames [theName]);
		}).replace (/\s+/g, " ").trim ());
	}

function parseQuery (theText) { //what was typed, as {slots: [{token, flPrefix}], phrases: [{ixFirst, ct}]}

	/*  Words are all wanted (AND). Words in "quotes" are a phrase: they
		have to be side by side, in that order. The last word, when the
		reader hasn't typed a space or a closing quote after it, is still
		being typed, so it stands for every word that begins that way.  */

	const theQuery = {slots: [], phrases: []};
	if (typeof theText !== "string") {
		return (theQuery);
		}
	const flStillTyping = (theText.length > 0) && /[\p{L}\p{N}]$/u.test (theText);
	const re = /"([^"]*)("?)|([^"]+)/g;
	var theMatch;
	while ((theMatch = re.exec (theText)) !== null) {
		const flPhrase = theMatch [3] === undefined;
		const theTokens = getTokens ((flPhrase) ? theMatch [1] : theMatch [3], 32);
		if (flPhrase && (theTokens.length > 1)) {
			theQuery.phrases.push ({ixFirst: theQuery.slots.length, ct: theTokens.length});
			}
		theTokens.forEach (function (theToken) {
			if (theQuery.slots.length < 32) {
				theQuery.slots.push ({token: theToken, flPrefix: false});
				}
			});
		}
	if (flStillTyping && (theQuery.slots.length > 0)) {
		theQuery.slots [theQuery.slots.length - 1].flPrefix = true;
		}
	theQuery.phrases = theQuery.phrases.filter (function (thePhrase) {
		return ((thePhrase.ixFirst + thePhrase.ct) <= theQuery.slots.length);
		});
	return (theQuery);
	}
function getSlotOfToken (theQuery, theToken) { //which of the query's words this word is, or -1
	for (var i = 0; i < theQuery.slots.length; i++) {
		const theSlot = theQuery.slots [i];
		if ((theSlot.token === theToken) || (theSlot.flPrefix && theToken.startsWith (theSlot.token))) {
			return (i);
			}
		}
	return (-1);
	}
function isSlotToken (theSlot, theToken) {
	return ((theSlot.token === theToken) || (theSlot.flPrefix && theToken.startsWith (theSlot.token)));
	}
function findSequence (theTokens, theQuery, ixFirst, ct) { //where the slots ixFirst..ixFirst+ct-1 are side by side in the tokens: the index of the first, or -1
	for (var i = 0; i <= theTokens.length - ct; i++) {
		var flAll = true;
		for (var j = 0; j < ct; j++) {
			if (!isSlotToken (theQuery.slots [ixFirst + j], theTokens [i + j].token)) {
				flAll = false;
				break;
				}
			}
		if (flAll) {
			return (i);
			}
		}
	return (-1);
	}
function findFirstMatch (theTokens, theQuery) { //{ix, ct}: the first place the query is found in the tokens, a quoted phrase first, then the whole query side by side, then any of its words; undefined when none is there
	var ix;
	for (var i = 0; i < theQuery.phrases.length; i++) {
		ix = findSequence (theTokens, theQuery, theQuery.phrases [i].ixFirst, theQuery.phrases [i].ct);
		if (ix !== -1) {
			return ({ix, ct: theQuery.phrases [i].ct});
			}
		}
	if (theQuery.slots.length > 1) {
		ix = findSequence (theTokens, theQuery, 0, theQuery.slots.length);
		if (ix !== -1) {
			return ({ix, ct: theQuery.slots.length});
			}
		}
	for (var i = 0; i < theTokens.length; i++) {
		if (getSlotOfToken (theQuery, theTokens [i].token) !== -1) {
			return ({ix: i, ct: 1});
			}
		}
	return (undefined);
	}
function getParts (theText, theQuery, maxChars) { //the text as [{text, flHit}], the query's words marked; when maxChars is given, a piece of it that long around the first match, with an ellipsis where it was cut
	const theTokens = getTokensWithPlaces (theText, maxBodyTokens);
	var ixStart = 0, ixEnd = theText.length;
	if ((maxChars !== undefined) && (theText.length > maxChars)) {
		const theFirst = findFirstMatch (theTokens, theQuery);
		const ixAnchor = (theFirst === undefined) ? 0 : theTokens [theFirst.ix].start;
		const ixWanted = Math.max (0, ixAnchor - Math.floor (maxChars / 3));
		ixStart = 0;
		if (ixWanted > 0) {
			ixStart = ixAnchor;
			for (var i = 0; i < theTokens.length; i++) { //the first word that starts in the window
				if (theTokens [i].start >= ixWanted) {
					ixStart = Math.min (theTokens [i].start, ixAnchor);
					break;
					}
				}
			}
		ixEnd = Math.min (theText.length, ixStart + maxChars);
		if (ixEnd < theText.length) {
			for (var i = theTokens.length - 1; i >= 0; i--) { //the last word that ends in it
				if (theTokens [i].end <= ixEnd) {
					if (theTokens [i].end > ixStart) {
						ixEnd = theTokens [i].end;
						}
					break;
					}
				}
			}
		}
	const theParts = [];
	function add (theString, flHit) {
		if (theString.length > 0) {
			if ((theParts.length > 0) && (theParts [theParts.length - 1].flHit === flHit)) {
				theParts [theParts.length - 1].text += theString;
				}
			else {
				theParts.push ({text: theString, flHit});
				}
			}
		}
	var ix = ixStart;
	if (ixStart > 0) {
		add ("… ", false);
		}
	theTokens.forEach (function (theToken) {
		if ((theToken.start >= ixStart) && (theToken.end <= ixEnd) && (getSlotOfToken (theQuery, theToken.token) !== -1)) {
			add (theText.substring (ix, theToken.start), false);
			add (theText.substring (theToken.start, theToken.end), true);
			ix = theToken.end;
			}
		});
	add (theText.substring (ix, ixEnd), false);
	if (ixEnd < theText.length) {
		add (" …", false);
		}
	return (theParts);
	}

function putVarint (theBuffer, ix, theNumber) { //answers the place after it
	while (theNumber > 127) {
		theBuffer [ix++] = (theNumber & 127) | 128;
		theNumber = Math.floor (theNumber / 128);
		}
	theBuffer [ix++] = theNumber;
	return (ix);
	}

function createIndex () {
	var docs = []; //[{id, url, title, site, when, hash, ctTitle, ctTokens}], or null for one that was removed; a page's number is its place here
	var idToIx = new Map ();
	var terms = new Map (); //word -> {buf, len, ctDocs, ixLast}
	var ctRemoved = 0;
	var scratch = Buffer.allocUnsafe (4096);

	function appendPosting (theTerm, ixDoc, ctInTitle, thePlaces) {
		const maxBytes = thePlaces.length * 5;
		if (scratch.length < maxBytes) {
			scratch = Buffer.allocUnsafe (maxBytes * 2);
			}
		var ctBytes = 0, placeBefore = 0;
		for (var i = 0; i < thePlaces.length; i++) {
			ctBytes = putVarint (scratch, ctBytes, thePlaces [i] - placeBefore);
			placeBefore = thePlaces [i];
			}
		var theRecord = terms.get (theTerm);
		if (theRecord === undefined) {
			theRecord = {buf: Buffer.allocUnsafe (ctBytes + 12), len: 0, ctDocs: 0, ixLast: -1};
			terms.set (theTerm, theRecord);
			}
		const ctNeeded = theRecord.len + ctBytes + 20;
		if (theRecord.buf.length < ctNeeded) {
			const theBigger = Buffer.allocUnsafe (Math.max (ctNeeded, theRecord.len * 2));
			theRecord.buf.copy (theBigger, 0, 0, theRecord.len);
			theRecord.buf = theBigger;
			}
		var ix = theRecord.len;
		ix = putVarint (theRecord.buf, ix, ixDoc - theRecord.ixLast);
		ix = putVarint (theRecord.buf, ix, ctInTitle);
		ix = putVarint (theRecord.buf, ix, thePlaces.length);
		ix = putVarint (theRecord.buf, ix, ctBytes);
		scratch.copy (theRecord.buf, ix, 0, ctBytes);
		theRecord.len = ix + ctBytes;
		theRecord.ixLast = ixDoc;
		theRecord.ctDocs++;
		}
	function forEachPosting (theRecord, theFunction) { //theFunction (ixDoc, ctInTitle, ctPlaces, ixPlaces, ctBytes)
		const theBuffer = theRecord.buf, theLength = theRecord.len;
		var ix = 0, ixDoc = -1;
		const theNumbers = [0, 0, 0, 0];
		while (ix < theLength) {
			for (var i = 0; i < 4; i++) {
				var theNumber = 0, theScale = 1, theByte;
				do {
					theByte = theBuffer [ix++];
					theNumber += (theByte & 127) * theScale;
					theScale *= 128;
					} while (theByte > 127);
				theNumbers [i] = theNumber;
				}
			ixDoc += theNumbers [0];
			theFunction (ixDoc, theNumbers [1], theNumbers [2], ix, theNumbers [3]);
			ix += theNumbers [3];
			}
		}
	function readPlaces (theBuffer, ix, ctBytes, thePlaces) { //the places of one posting, added to thePlaces
		const ixEnd = ix + ctBytes;
		var thePlace = 0;
		while (ix < ixEnd) {
			var theNumber = 0, theScale = 1, theByte;
			do {
				theByte = theBuffer [ix++];
				theNumber += (theByte & 127) * theScale;
				theScale *= 128;
				} while (theByte > 127);
			thePlace += theNumber;
			thePlaces.push (thePlace);
			}
		return (thePlaces);
		}

	function removeDoc (id) {
		const ixDoc = idToIx.get (id);
		if (ixDoc === undefined) {
			return (false);
			}
		docs [ixDoc] = null;
		idToIx.delete (id);
		ctRemoved++;
		return (true);
		}
	function addDoc (theDoc) { //{id, url, title, site, when, hash, text}; true when its words were indexed, false when the page was there with the same words and only its facts were brought up to date
		const ixBefore = idToIx.get (theDoc.id);
		if (ixBefore !== undefined) {
			const docBefore = docs [ixBefore];
			if ((theDoc.hash !== undefined) && (docBefore.hash === theDoc.hash) && (docBefore.title === theDoc.title)) {
				docBefore.when = theDoc.when;
				docBefore.url = theDoc.url;
				docBefore.site = theDoc.site;
				return (false);
				}
			removeDoc (theDoc.id);
			}
		const theTitle = (typeof theDoc.title === "string") ? theDoc.title : "";
		const titleTokens = getTokens (theTitle, maxTitleTokens);
		const bodyTokens = getTokens (theDoc.text, maxBodyTokens);
		const ixDoc = docs.length;
		const thePlaces = new Map ();
		function note (theToken, thePlace) {
			const theList = thePlaces.get (theToken);
			if (theList === undefined) {
				thePlaces.set (theToken, [thePlace]);
				}
			else {
				theList.push (thePlace);
				}
			}
		for (var i = 0; i < titleTokens.length; i++) {
			note (titleTokens [i], i);
			}
		const ixBody = titleTokens.length + 1; //the gap
		for (var i = 0; i < bodyTokens.length; i++) {
			note (bodyTokens [i], ixBody + i);
			}
		thePlaces.forEach (function (theList, theToken) {
			var ctInTitle = 0;
			while ((ctInTitle < theList.length) && (theList [ctInTitle] < titleTokens.length)) {
				ctInTitle++;
				}
			appendPosting (theToken, ixDoc, ctInTitle, theList);
			});
		docs.push ({id: theDoc.id, url: theDoc.url, title: theTitle, site: theDoc.site, when: theDoc.when, hash: theDoc.hash, ctTitle: titleTokens.length, ctTokens: titleTokens.length + bodyTokens.length});
		idToIx.set (theDoc.id, ixDoc);
		return (true);
		}
	function clear () {
		docs = [];
		idToIx = new Map ();
		terms = new Map ();
		ctRemoved = 0;
		}
	function compact () { //the removed pages' postings are written out, and the pages numbered again
		if (ctRemoved === 0) {
			return (false);
			}
		const newIx = new Int32Array (docs.length).fill (-1);
		const newDocs = [];
		docs.forEach (function (theDoc, ix) {
			if (theDoc !== null) {
				newIx [ix] = newDocs.length;
				newDocs.push (theDoc);
				}
			});
		const newTerms = new Map ();
		terms.forEach (function (theRecord, theTerm) {
			const newRecord = {buf: Buffer.allocUnsafe (Math.max (theRecord.len, 1)), len: 0, ctDocs: 0, ixLast: -1};
			forEachPosting (theRecord, function (ixDoc, ctInTitle, ctPlaces, ixPlaces, ctBytes) {
				const ixNew = newIx [ixDoc];
				if (ixNew !== -1) {
					var ix = newRecord.len;
					if (newRecord.buf.length < ix + ctBytes + 20) {
						const theBigger = Buffer.allocUnsafe ((ix + ctBytes + 20) * 2);
						newRecord.buf.copy (theBigger, 0, 0, ix);
						newRecord.buf = theBigger;
						}
					ix = putVarint (newRecord.buf, ix, ixNew - newRecord.ixLast);
					ix = putVarint (newRecord.buf, ix, ctInTitle);
					ix = putVarint (newRecord.buf, ix, ctPlaces);
					ix = putVarint (newRecord.buf, ix, ctBytes);
					theRecord.buf.copy (newRecord.buf, ix, ixPlaces, ixPlaces + ctBytes);
					newRecord.len = ix + ctBytes;
					newRecord.ixLast = ixNew;
					newRecord.ctDocs++;
					}
				});
			if (newRecord.ctDocs > 0) {
				newTerms.set (theTerm, newRecord);
				}
			});
		docs = newDocs;
		terms = newTerms;
		idToIx = new Map ();
		docs.forEach (function (theDoc, ix) {
			idToIx.set (theDoc.id, ix);
			});
		ctRemoved = 0;
		return (true);
		}
	function compactIfWorthIt () {
		if ((ctRemoved > 50) && (ctRemoved > (docs.length / 4))) {
			return (compact ());
			}
		return (false);
		}

	function getSlotPostings (theSlot) { //Map: page number -> {ctInTitle, ct, refs: [buffer, place, bytes, ...]}, for the slot's word, or every word that starts with it
		var theRecords = [];
		const theExact = terms.get (theSlot.token);
		if (theSlot.flPrefix) {
			terms.forEach (function (theRecord, theTerm) {
				if ((theRecord !== theExact) && theTerm.startsWith (theSlot.token)) {
					theRecords.push (theRecord);
					}
				});
			if (theRecords.length > maxPrefixTerms) {
				theRecords.sort (function (a, b) {
					return (b.ctDocs - a.ctDocs);
					});
				theRecords.length = maxPrefixTerms;
				}
			}
		if (theExact !== undefined) {
			theRecords.unshift (theExact);
			}
		const thePostings = new Map ();
		theRecords.forEach (function (theRecord) {
			forEachPosting (theRecord, function (ixDoc, ctInTitle, ctPlaces, ixPlaces, ctBytes) {
				if (docs [ixDoc] === null) {
					return;
					}
				const thePosting = thePostings.get (ixDoc);
				if (thePosting === undefined) {
					thePostings.set (ixDoc, {ctInTitle, ct: ctPlaces, refs: [theRecord.buf, ixPlaces, ctBytes]});
					}
				else {
					thePosting.ctInTitle += ctInTitle;
					thePosting.ct += ctPlaces;
					thePosting.refs.push (theRecord.buf, ixPlaces, ctBytes);
					}
				});
			});
		return (thePostings);
		}
	function getPlaces (thePosting) { //where the slot's word is in the page, in order
		const thePlaces = [];
		for (var i = 0; i < thePosting.refs.length; i += 3) {
			readPlaces (thePosting.refs [i], thePosting.refs [i + 1], thePosting.refs [i + 2], thePlaces);
			}
		if (thePosting.refs.length > 3) {
			thePlaces.sort (function (a, b) {
				return (a - b);
				});
			}
		return (thePlaces);
		}
	function findPhrase (thePostings) { //the postings of words that have to be side by side, in order, in one page: the place of the first where they are, or -1
		const firstPlaces = getPlaces (thePostings [0]);
		const theRest = [];
		for (var i = 1; i < thePostings.length; i++) {
			theRest.push (new Set (getPlaces (thePostings [i])));
			}
		for (var i = 0; i < firstPlaces.length; i++) {
			var flAll = true;
			for (var j = 0; j < theRest.length; j++) {
				if (!theRest [j].has (firstPlaces [i] + j + 1)) {
					flAll = false;
					break;
					}
				}
			if (flAll) {
				return (firstPlaces [i]);
				}
			}
		return (-1);
		}

	function search (theText, theOptions) { //{limit, getText (id)}: {query, ctMatches, results: [{id, url, title, site, when, score, titleParts, snippetParts}]}

		/*  RANKING. A page has to have every word. What puts one above
			another, in order of weight: how many of the words are in its
			title; a quoted phrase in the title; the words side by side
			as typed, in the title or the text; then how much of the
			text the words are, rarer words counting more. Pages that
			come out even are in the order they were read, newest
			first.  */

		const theQuery = parseQuery (theText);
		const theAnswer = {query: theQuery, ctMatches: 0, results: []};
		const ctSlots = theQuery.slots.length;
		const theLimit = ((theOptions !== undefined) && (theOptions.limit !== undefined)) ? theOptions.limit : 30;
		if (ctSlots === 0) {
			return (theAnswer);
			}
		const slotPostings = [];
		for (var i = 0; i < ctSlots; i++) {
			const thePostings = getSlotPostings (theQuery.slots [i]);
			if (thePostings.size === 0) {
				return (theAnswer);
				}
			slotPostings.push (thePostings);
			}
		var ixSmallest = 0;
		slotPostings.forEach (function (thePostings, ix) {
			if (thePostings.size < slotPostings [ixSmallest].size) {
				ixSmallest = ix;
				}
			});
		const ctDocs = Math.max (1, docs.length - ctRemoved);
		const theWeights = slotPostings.map (function (thePostings) { //a rare word counts for more
			return (Math.log (1 + (ctDocs / thePostings.size)));
			});
		var sumWeights = 0;
		theWeights.forEach (function (theWeight) {
			sumWeights += theWeight;
			});
		var theHits = [];
		slotPostings [ixSmallest].forEach (function (thePosting, ixDoc) {
			const thePostings = new Array (ctSlots);
			for (var i = 0; i < ctSlots; i++) {
				const p = (i === ixSmallest) ? thePosting : slotPostings [i].get (ixDoc);
				if (p === undefined) {
					return;
					}
				thePostings [i] = p;
				}
			const theDoc = docs [ixDoc];
			var theScore = 0, ctInTitle = 0, bodyScore = 0;
			for (var i = 0; i < ctSlots; i++) {
				if (thePostings [i].ctInTitle > 0) {
					ctInTitle++;
					}
				const ctInBody = thePostings [i].ct - thePostings [i].ctInTitle;
				bodyScore += theWeights [i] * (ctInBody / (ctInBody + 1.5));
				}
			for (var i = 0; i < theQuery.phrases.length; i++) { //a quoted phrase: side by side or the page isn't a match
				const thePhrase = theQuery.phrases [i];
				const thePlace = findPhrase (thePostings.slice (thePhrase.ixFirst, thePhrase.ixFirst + thePhrase.ct));
				if (thePlace === -1) {
					return;
					}
				if (thePlace < theDoc.ctTitle) {
					theScore += 40;
					}
				}
			theScore += (100 * ctInTitle / ctSlots) + (10 * bodyScore / sumWeights);
			theHits.push ({ixDoc, doc: theDoc, score: theScore, postings: thePostings});
			});
		function compareHits (a, b) {
			const theDifference = Math.round (b.score * 10) - Math.round (a.score * 10);
			if (theDifference !== 0) {
				return (theDifference);
				}
			return ((a.doc.when > b.doc.when) ? -1 : ((a.doc.when < b.doc.when) ? 1 : 0)); //the one read last
			}
		theHits.sort (compareHits);
		const flWholeQueryIsAPhrase = (theQuery.phrases.length === 1) && (theQuery.phrases [0].ct === ctSlots);
		if ((ctSlots > 1) && !flWholeQueryIsAPhrase) { //the words side by side as typed, though not in quotes: up it goes. Only the best are looked at, the places are the costly part
			const ctToCheck = Math.min (theHits.length, maxDocsToCheckForPhrase);
			for (var i = 0; i < ctToCheck; i++) {
				const thePlace = findPhrase (theHits [i].postings);
				if (thePlace !== -1) {
					theHits [i].score += (thePlace < theHits [i].doc.ctTitle) ? 30 : 15;
					}
				}
			theHits.sort (compareHits);
			}
		theAnswer.ctMatches = theHits.length;
		theHits.slice (0, theLimit).forEach (function (theHit) {
			const theDoc = theHit.doc;
			const theResult = {id: theDoc.id, url: theDoc.url, title: theDoc.title, site: theDoc.site, when: theDoc.when, score: Math.round (theHit.score * 10) / 10};
			theResult.titleParts = getParts (theDoc.title, theQuery);
			if ((theOptions !== undefined) && (theOptions.getText !== undefined)) {
				var theBody;
				try {
					theBody = theOptions.getText (theDoc.id);
					}
				catch (err) {
					}
				theResult.snippetParts = (typeof theBody === "string") ? getParts (theBody, theQuery, (theOptions.snippetChars === undefined) ? 200 : theOptions.snippetChars) : [];
				}
			theAnswer.results.push (theResult);
			});
		return (theAnswer);
		}

	function serialize () { //the whole index as one Buffer, for the file
		compact ();
		const theWords = [], theLengths = [], theCounts = [], theLasts = [], theBuffers = [];
		terms.forEach (function (theRecord, theTerm) {
			theWords.push (theTerm);
			theLengths.push (theRecord.len);
			theCounts.push (theRecord.ctDocs);
			theLasts.push (theRecord.ixLast);
			theBuffers.push (theRecord.buf.subarray (0, theRecord.len));
			});
		const theHead = Buffer.from (JSON.stringify ({version: 1, docs, words: theWords, lengths: theLengths, counts: theCounts, lasts: theLasts}));
		const theStart = Buffer.alloc (fileSignature.length + 4);
		theStart.write (fileSignature, 0, "latin1");
		theStart.writeUInt32LE (theHead.length, fileSignature.length);
		return (Buffer.concat ([theStart, theHead].concat (theBuffers)));
		}
	function load (theBuffer) { //what serialize made; false, and the index left empty, when it isn't that
		clear ();
		try {
			if (theBuffer.toString ("latin1", 0, fileSignature.length) !== fileSignature) {
				return (false);
				}
			const ctHead = theBuffer.readUInt32LE (fileSignature.length);
			const ixHead = fileSignature.length + 4;
			const theHead = JSON.parse (theBuffer.toString ("utf8", ixHead, ixHead + ctHead));
			var ix = ixHead + ctHead;
			if ((theHead.version !== 1) || !Array.isArray (theHead.docs) || !Array.isArray (theHead.words)) {
				return (false);
				}
			const newTerms = new Map ();
			for (var i = 0; i < theHead.words.length; i++) {
				const theLength = theHead.lengths [i];
				if (!Number.isInteger (theLength) || (theLength < 0) || ((ix + theLength) > theBuffer.length)) {
					return (false);
					}
				newTerms.set (theHead.words [i], {buf: theBuffer.subarray (ix, ix + theLength), len: theLength, ctDocs: theHead.counts [i], ixLast: theHead.lasts [i]});
				ix += theLength;
				}
			const newDocs = [];
			for (var i = 0; i < theHead.docs.length; i++) {
				const theDoc = theHead.docs [i];
				if ((typeof theDoc !== "object") || (theDoc === null) || (typeof theDoc.id !== "string")) {
					return (false);
					}
				newDocs.push (theDoc);
				}
			docs = newDocs;
			terms = newTerms;
			docs.forEach (function (theDoc, ixDoc) {
				idToIx.set (theDoc.id, ixDoc);
				});
			return (true);
			}
		catch (err) {
			clear ();
			return (false);
			}
		}

	return ({
		addDoc, removeDoc, clear, compact, compactIfWorthIt, search, serialize, load,
		getDoc: function (id) {
			const ixDoc = idToIx.get (id);
			return ((ixDoc === undefined) ? undefined : docs [ixDoc]);
			},
		getIds: function () {
			return (Array.from (idToIx.keys ()));
			},
		getStats: function () {
			var ctBytes = 0;
			terms.forEach (function (theRecord) {
				ctBytes += theRecord.len;
				});
			return ({ctPages: docs.length - ctRemoved, ctRemoved, ctWords: terms.size, ctPostingBytes: ctBytes});
			}
		});
	}

exports.createIndex = createIndex;
exports.parseQuery = parseQuery;
exports.getParts = getParts;
exports.htmlToText = htmlToText;
exports.getTokens = getTokens;
