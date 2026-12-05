/*  reading-position, the app's side -- 12/5/26 by CC

	Where the reader stopped in each page, kept in positions.json in the
	feature's folder in the data folder: {pages: [{url, title, fraction,
	ixBlock, snippet, blockOffset, flFinished, when}]}. The window has
	the whole list in memory and tells us what changed; this side keeps
	the file, and keeps it from growing without end. A change is written
	a few seconds after it comes, since they come as the reader scrolls,
	and right away when the window says it can't wait (a tab or the
	window closing, the reader clearing the list).  */

const fnamePositions = "positions.json";
const maxPages = 2000; //the pages read longest ago are dropped
const ctSecsBetweenWrites = 3;
const maxStringLength = 2000; //an address or a title longer than this isn't kept whole

module.exports = function (context) {
	var thePages; //url -> record; read when first asked for
	var timerWrite;

	function cleanString (theValue) {
		return ((typeof theValue === "string") ? theValue.substr (0, maxStringLength) : undefined);
		}
	function cleanNumber (theValue, theDefault) {
		return (((typeof theValue === "number") && isFinite (theValue)) ? theValue : theDefault);
		}
	function cleanRecord (item) { //only what a record has, of the types it has: the file is the reader's to edit, and the words in it came from pages
		if ((typeof item !== "object") || (item === null) || (typeof item.url !== "string") || (item.url.length === 0) || (item.url.length > maxStringLength)) {
			return (undefined);
			}
		const theWhen = cleanString (item.when);
		return ({
			url: item.url,
			title: cleanString (item.title),
			fraction: Math.min (Math.max (cleanNumber (item.fraction, 0), 0), 1),
			ixBlock: cleanNumber (item.ixBlock, undefined),
			snippet: cleanString (item.snippet),
			blockOffset: Math.min (Math.max (cleanNumber (item.blockOffset, 0), 0), 1),
			flFinished: item.flFinished === true,
			when: (theWhen === undefined) ? new Date ().toISOString () : theWhen
			});
		}
	function getPages () {
		if (thePages === undefined) {
			thePages = new Map ();
			const jstruct = context.readJson (fnamePositions, {pages: []});
			if ((typeof jstruct === "object") && (jstruct !== null) && Array.isArray (jstruct.pages)) {
				jstruct.pages.forEach (function (item) {
					const theRecord = cleanRecord (item);
					if (theRecord !== undefined) {
						thePages.set (theRecord.url, theRecord);
						}
					});
				}
			}
		return (thePages);
		}
	function writeNow () {
		if (timerWrite !== undefined) {
			clearTimeout (timerWrite);
			timerWrite = undefined;
			}
		if (thePages !== undefined) {
			var theList = Array.from (thePages.values ());
			if (theList.length > maxPages) {
				theList.sort (function (a, b) { //newest first
					return ((a.when < b.when) ? 1 : ((a.when > b.when) ? -1 : 0));
					});
				theList = theList.slice (0, maxPages);
				thePages = new Map (theList.map (function (theRecord) {
					return ([theRecord.url, theRecord]);
					}));
				}
			try {
				context.writeJson (fnamePositions, {pages: theList});
				}
			catch (err) {
				console.log ("reading-position: can't write " + fnamePositions + ": " + err.message);
				}
			}
		}
	function writeSoon (flNow) {
		if (flNow === true) {
			writeNow ();
			}
		else if (timerWrite === undefined) {
			timerWrite = setTimeout (writeNow, ctSecsBetweenWrites * 1000);
			}
		}

	context.handle ("load", function () { //the window, at startup: every page we have
		return (Array.from (getPages ().values ()));
		});
	context.handle ("update", function (theChanges, flNow) { //{save: [records], remove: [urls]}; flNow: write the file before answering
		const pages = getPages ();
		if ((typeof theChanges !== "object") || (theChanges === null)) {
			return (false);
			}
		if (Array.isArray (theChanges.remove)) {
			theChanges.remove.forEach (function (theUrl) {
				pages.delete (theUrl);
				});
			}
		if (Array.isArray (theChanges.save)) {
			theChanges.save.forEach (function (item) {
				const theRecord = cleanRecord (item);
				if (theRecord !== undefined) {
					pages.set (theRecord.url, theRecord);
					}
				});
			}
		writeSoon (flNow);
		return (true);
		});
	context.handle ("clear", function () { //Clear reading positions, in the Preferences panel
		thePages = new Map ();
		writeNow ();
		return (true);
		});
	context.app.on ("before-quit", function () { //what was waiting for the timer
		if (timerWrite !== undefined) {
			writeNow ();
			}
		});
	};
