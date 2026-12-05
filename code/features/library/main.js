/*  library/main.js -- 12/5/26 by CC

	THE LIBRARY, the app's side. Every Markdown page the reader visits is
	kept on disk, so it can be read again when the network or the server
	is gone, and so everything that was read can be searched (that's the
	library-search feature, which listens to what's saved here).

	Where: <data folder>/features/library/. index.json lists what's
	kept, one entry per page. pages/<id>.json is a page as it was
	fetched, {url, title, when, frontMatter, html, source, images}; the
	id is a hash of the page's address. pages/<id>-<hash>.img is one of
	its pictures, kept only for a page the reader saved with Save Page
	Offline.

	What's kept automatically is capped, by count and by size, and the
	oldest goes first. A page the reader saved, or a site, is pinned: it
	doesn't count against the caps and is never evicted. Nothing is kept
	from a file on the reader's disk, nor a page of search results.

	When a page can't be fetched, onPageFetched answers with the copy,
	and tells the shell so, which draws a line above the page saying
	when the copy was saved.

	12/5/26 by CC -- after the review. "Can't be fetched" is the
	network or the server failing, not the server saying the page is
	gone: a 404 gets the app's own dialog, as it always did (see
	isOutage). The copy is answered at the address that was asked for,
	its #fragment too. A page is kept under the address of the file the
	server says it sent, so a folder's address and its index.md are one
	entry (see getStoredUrl). An id from the window is checked before
	it's used. And Save This Site Offline stops when the pages the
	reader saved take twice the size the reader allowed the library
	(see getPinnedCeiling).

	A page's text is untrusted, here as everywhere: it's stored as it
	came and goes back to the shell the way a fetched page does, through
	the same door.  */

const fs = require ("fs");
const pathTool = require ("path");
const crypto = require ("crypto");
const opml = require ("opml");

const fnameIndex = "index.json", nameFolderPages = "pages";
const msSaveDelay = 400; //a visited page is saved a moment after it arrives, when the shell's own request for the site's table of contents has been answered, so ours comes from the cache
const msWriteIndexDelay = 300; //a burst of saves writes index.json once
const maxImagesPerPage = 60, maxImageBytes = 8 * 1024 * 1024;
const acceptForImage = "image/png, image/jpeg, image/gif, image/webp, */*;q=0.5";
const maxSiteRequests = 2, msBetweenSiteRequests = 150; //Save This Site Offline: two requests at a time, and a pause after each
const ctSitePagesToConfirm = 500, maxSitePages = 10000; //more than the first is only saved when the reader said yes; more than the second isn't saved at all
const defaultMaxPages = 2000, defaultMaxMegabytes = 250;

var context; //assigned when the feature starts
var folderPages;
var theIndex = {version: 1, pages: Object.create (null)}; //index.json: id -> {id, url, title, site, when, size, sizeImages, ctImages, flPinned, hash, urlsAsked, urlsAnswered}. 12/5/26 by CC -- pages has no prototype, so an id like "__proto__" finds nothing
var idsByUrlAsked = new Map (); //an address that was asked for and answered from another, a redirect or a folder: asked -> id
var timerWriteIndex;
var theListeners = []; //the library-search feature
var theSiteJob; //Save This Site Offline, while it runs: {site, urls, ixNext, ctDone, ctSaved, ctFailed, ctActive, flCancelled}

function urlWithoutHash (theUrl) {
	const ix = theUrl.indexOf ("#");
	return ((ix === -1) ? theUrl : theUrl.substr (0, ix));
	}
function isWebUrl (theUrl) { //http or https; a file on the reader's disk is never kept
	return ((typeof theUrl === "string") && /^https?:\/\//i.test (theUrl));
	}
function getHash (theText) {
	return (crypto.createHash ("sha1").update (theText).digest ("hex"));
	}
function getPageId (theUrl) {
	return (getHash (urlWithoutHash (theUrl)).substr (0, 20));
	}
function isPageId (id) { //12/5/26 by CC -- what getPageId makes, and nothing else; an id that comes from the window is checked with this before it's looked up
	return ((typeof id === "string") && /^[0-9a-f]{20}$/.test (id));
	}
function getEntry (id) { //the entry with this id, or undefined
	return ((isPageId (id) && Object.prototype.hasOwnProperty.call (theIndex.pages, id)) ? theIndex.pages [id] : undefined);
	}
function getSite (theUrl) {
	try {
		return (new URL (theUrl).origin);
		}
	catch (err) {
		return (theUrl);
		}
	}

function getPrefs () {
	function getNumber (theKey, theDefault) {
		const theValue = Number (context.getPref (theKey, theDefault));
		return ((isFinite (theValue) && (theValue > 0)) ? theValue : theDefault);
		}
	return ({
		flOn: context.getPref ("library.flOn", true) !== false,
		maxPages: Math.max (1, Math.floor (getNumber ("library.maxPages", defaultMaxPages))),
		maxBytes: getNumber ("library.maxMegabytes", defaultMaxMegabytes) * 1024 * 1024,
		sitesNotSaved: String (context.getPref ("library.sitesNotSaved", "")).toLowerCase ().split (/[\s,;]+/).map (function (theName) { //"example.com, other.org"; a whole address is taken for its host
			return (theName.replace (/^[a-z]+:\/\//, "").replace (/\/.*$/, "").replace (/^\*?\./, ""));
			}).filter (function (theName) {
				return (theName.length > 0);
				})
		});
	}
function isSiteExcluded (theUrl, thePrefs) { //the reader's "Don't save pages from these sites": the host, or a domain it's in
	var theHost, theHostname;
	try {
		const parsedUrl = new URL (theUrl);
		theHost = parsedUrl.host.toLowerCase ();
		theHostname = parsedUrl.hostname.toLowerCase ();
		}
	catch (err) {
		return (false);
		}
	return (thePrefs.sitesNotSaved.some (function (theName) {
		return ((theName === theHost) || (theName === theHostname) || theHostname.endsWith ("." + theName));
		}));
	}

function encodeDates (theValue) { //the front matter can hold dates (the YAML parser makes them), and JSON would turn them into strings for good; they're marked, so the copy is the page as it was fetched
	if (theValue instanceof Date) {
		return ({libraryDate: theValue.toISOString ()});
		}
	if (Array.isArray (theValue)) {
		return (theValue.map (encodeDates));
		}
	if ((typeof theValue === "object") && (theValue !== null)) {
		const theCopy = {};
		Object.keys (theValue).forEach (function (x) {
			theCopy [x] = encodeDates (theValue [x]);
			});
		return (theCopy);
		}
	return (theValue);
	}
function decodeDates (theValue) {
	if (Array.isArray (theValue)) {
		return (theValue.map (decodeDates));
		}
	if ((typeof theValue === "object") && (theValue !== null)) {
		const theKeys = Object.keys (theValue);
		if ((theKeys.length === 1) && (theKeys [0] === "libraryDate") && (typeof theValue.libraryDate === "string")) {
			return (new Date (theValue.libraryDate));
			}
		const theCopy = {};
		theKeys.forEach (function (x) {
			if ((x !== "__proto__") && (x !== "constructor") && (x !== "prototype")) {
				theCopy [x] = decodeDates (theValue [x]);
				}
			});
		return (theCopy);
		}
	return (theValue);
	}

function getPagePath (id) {
	return (pathTool.join (folderPages, id + ".json"));
	}
function getImagePath (fname) { //a name we made ourselves, <id>-<hash>.img; anything else in a page file is refused
	if (!/^[0-9a-f]+-[0-9a-f]+\.img$/.test (fname)) {
		return (undefined);
		}
	return (pathTool.join (folderPages, fname));
	}
function readPage (id) { //the page file, or undefined
	try {
		const thePage = JSON.parse (fs.readFileSync (getPagePath (id)).toString ());
		if ((typeof thePage !== "object") || (thePage === null) || (typeof thePage.html !== "string")) {
			return (undefined);
			}
		if (!Array.isArray (thePage.images)) {
			thePage.images = [];
			}
		return (thePage);
		}
	catch (err) {
		return (undefined);
		}
	}
function deleteFile (thePath) {
	try {
		fs.unlinkSync (thePath);
		}
	catch (err) {
		}
	}

function writeIndexNow () {
	if (timerWriteIndex !== undefined) {
		clearTimeout (timerWriteIndex);
		timerWriteIndex = undefined;
		}
	try {
		fs.mkdirSync (context.dataFolder, {recursive: true});
		const thePath = pathTool.join (context.dataFolder, fnameIndex);
		context.writeFileAtomic (thePath, JSON.stringify (theIndex)); //all of it or none
		}
	catch (err) {
		console.log ("The library can't write its index because " + err.message);
		}
	}
function writeIndexSoon () {
	if (timerWriteIndex === undefined) {
		timerWriteIndex = setTimeout (function () {
			timerWriteIndex = undefined;
			writeIndexNow ();
			}, msWriteIndexDelay);
		}
	}
function readIndex () {
	const jstruct = context.readJson (fnameIndex, undefined);
	theIndex = {version: 1, pages: Object.create (null)};
	idsByUrlAsked = new Map ();
	if ((typeof jstruct === "object") && (jstruct !== null) && (typeof jstruct.pages === "object") && (jstruct.pages !== null)) {
		Object.keys (jstruct.pages).forEach (function (id) {
			const theEntry = jstruct.pages [id];
			if (isPageId (id) && (typeof theEntry === "object") && (theEntry !== null) && (typeof theEntry.url === "string")) {
				theEntry.id = id;
				theIndex.pages [id] = theEntry;
				noteUrlsAsked (theEntry);
				}
			});
		}
	}
function noteUrlsAsked (theEntry) {
	if (Array.isArray (theEntry.urlsAsked)) {
		theEntry.urlsAsked.forEach (function (urlAsked) {
			idsByUrlAsked.set (urlAsked, theEntry.id);
			});
		}
	}
function findEntry (theUrl) { //the entry for an address, the page's own or one that led to it
	if (typeof theUrl !== "string") {
		return (undefined);
		}
	theUrl = urlWithoutHash (theUrl);
	var theEntry = theIndex.pages [getPageId (theUrl)];
	if ((theEntry === undefined) && idsByUrlAsked.has (theUrl)) {
		theEntry = theIndex.pages [idsByUrlAsked.get (theUrl)];
		}
	return (theEntry);
	}

function fire (theName, theData) { //to the library-search feature; one that throws doesn't stop a save
	theListeners.forEach (function (theFunction) {
		try {
			theFunction (theName, theData);
			}
		catch (err) {
			console.log ("A listener to the library failed: " + err.message);
			}
		});
	}

function deleteImages (thePage) {
	if (thePage !== undefined) {
		thePage.images.forEach (function (theImage) {
			const thePath = getImagePath (String (theImage.fname));
			if (thePath !== undefined) {
				deleteFile (thePath);
				}
			});
		}
	}
function removeEntry (id, flQuiet) { //the page's files and its line in the index
	const theEntry = getEntry (id);
	if (theEntry === undefined) {
		return (false);
		}
	if (theEntry.ctImages > 0) {
		deleteImages (readPage (id));
		}
	deleteFile (getPagePath (id));
	if (Array.isArray (theEntry.urlsAsked)) {
		theEntry.urlsAsked.forEach (function (urlAsked) {
			idsByUrlAsked.delete (urlAsked);
			});
		}
	delete theIndex.pages [id];
	writeIndexSoon ();
	if (flQuiet !== true) {
		fire ("removed", {id});
		}
	return (true);
	}
function getTotals () { //what's kept: {ctPages, size} of everything, {ctUnpinned, sizeUnpinned} of what the caps apply to
	const theTotals = {ctPages: 0, size: 0, ctUnpinned: 0, sizeUnpinned: 0, sizePinned: 0};
	Object.keys (theIndex.pages).forEach (function (id) {
		const theEntry = theIndex.pages [id];
		theTotals.ctPages++;
		theTotals.size += theEntry.size;
		if (theEntry.flPinned !== true) {
			theTotals.ctUnpinned++;
			theTotals.sizeUnpinned += theEntry.size;
			}
		else {
			theTotals.sizePinned += theEntry.size;
			}
		});
	return (theTotals);
	}
function getPinnedCeiling (thePrefs) { //12/5/26 by CC -- the pages the reader saved aren't evicted and don't count against the caps, so a few big sites could take any amount of disk. Save This Site Offline doesn't start, and stops, when they take twice the size the reader set for the library. One page saved by hand is still saved; the Library says when what's saved is past the size
	return (thePrefs.maxBytes * 2);
	}
function evict () { //over a cap: the pages read longest ago go, until it's under; a pinned page stays, and doesn't count
	const thePrefs = getPrefs ();
	const theTotals = getTotals ();
	if ((theTotals.ctUnpinned <= thePrefs.maxPages) && (theTotals.sizeUnpinned <= thePrefs.maxBytes)) {
		return (0);
		}
	const theEntries = Object.keys (theIndex.pages).map (function (id) {
		return (theIndex.pages [id]);
		}).filter (function (theEntry) {
			return (theEntry.flPinned !== true);
			}).sort (function (a, b) {
				return ((a.when < b.when) ? -1 : ((a.when > b.when) ? 1 : 0));
				});
	var ctEvicted = 0;
	while ((theEntries.length > 0) && ((theTotals.ctUnpinned > thePrefs.maxPages) || (theTotals.sizeUnpinned > thePrefs.maxBytes))) {
		const theEntry = theEntries.shift ();
		theTotals.ctUnpinned--;
		theTotals.sizeUnpinned -= theEntry.size;
		removeEntry (theEntry.id);
		ctEvicted++;
		}
	return (ctEvicted);
	}

function isMarkdownResult (theResult) { //what getPage answers for a Markdown page: no kind, and the page's html
	return ((typeof theResult === "object") && (theResult !== null) && (theResult.flOk === true) && (theResult.kind === undefined) && (typeof theResult.html === "string") && (typeof theResult.url === "string"));
	}
function decodeEntities (theText) { //an attribute as the Markdown converter wrote it
	return (theText.replace (/&(amp|lt|gt|quot|#39|#x27);/g, function (theMatch, theName) {
		return ({amp: "&", lt: "<", gt: ">", quot: "\"", "#39": "'", "#x27": "'"} [theName]);
		}));
	}
const reImageSrc = /(<img\b[^>]*?\bsrc=")([^"]*)(")/gi;
function getImageUrl (theSrc, urlPage) { //the picture's whole address, as the shell will resolve it; undefined when it isn't on the web
	try {
		const theUrl = new URL (decodeEntities (theSrc), urlPage).href;
		return ((isWebUrl (theUrl)) ? theUrl : undefined);
		}
	catch (err) {
		return (undefined);
		}
	}
function getImageUrls (htmltext, urlPage) {
	const theUrls = [];
	htmltext.replace (reImageSrc, function (theMatch, theStart, theSrc) {
		const theUrl = getImageUrl (theSrc, urlPage);
		if ((theUrl !== undefined) && (theUrls.indexOf (theUrl) === -1) && (theUrls.length < maxImagesPerPage)) {
			theUrls.push (theUrl);
			}
		return (theMatch);
		});
	return (theUrls);
	}
function getImageType (theBuffer) { //what the bytes say the picture is; the charter's four formats, by content and not by name. No SVG
	if (theBuffer.length < 12) {
		return (undefined);
		}
	if ((theBuffer [0] === 0x89) && (theBuffer.toString ("latin1", 1, 4) === "PNG")) {
		return ("image/png");
		}
	if ((theBuffer [0] === 0xff) && (theBuffer [1] === 0xd8) && (theBuffer [2] === 0xff)) {
		return ("image/jpeg");
		}
	if (theBuffer.toString ("latin1", 0, 4) === "GIF8") {
		return ("image/gif");
		}
	if ((theBuffer.toString ("latin1", 0, 4) === "RIFF") && (theBuffer.toString ("latin1", 8, 12) === "WEBP")) {
		return ("image/webp");
		}
	return (undefined);
	}

function writePage (id, thePage) { //answers the bytes written, or undefined
	try {
		fs.mkdirSync (folderPages, {recursive: true});
		const jsontext = JSON.stringify (thePage);
		context.writeFileAtomic (getPagePath (id), jsontext); //12/5/26 by CC -- whole or not at all, as the index is
		return (Buffer.byteLength (jsontext));
		}
	catch (err) {
		console.log ("The library can't save " + thePage.url + " because " + err.message);
		return (undefined);
		}
	}
function getSizeOfImages (thePage) {
	var theSize = 0;
	thePage.images.forEach (function (theImage) {
		theSize += (typeof theImage.size === "number") ? theImage.size : 0;
		});
	return (theSize);
	}
function getStoredUrl (theResult) { //12/5/26 by CC -- the address a fetched page is kept under: the file the server says it sent, when it said (Content-Location: a folder's address answered with its index.md), so the folder and the file are one entry and not two; otherwise the address that answered. Only a file of the same site is believed, or one site could write over another's page
	const urlAnswered = urlWithoutHash (theResult.url);
	if (typeof theResult.urlContentLocation === "string") {
		const urlFile = urlWithoutHash (theResult.urlContentLocation);
		if (isWebUrl (urlFile) && (getSite (urlFile) === getSite (urlAnswered))) {
			return (urlFile);
			}
		}
	return (urlAnswered);
	}
function getImageBase (thePage) { //what a picture's relative address is relative to: the address that answered, as in the shell
	return ((typeof thePage.urlAnswered === "string") ? thePage.urlAnswered : thePage.url);
	}
function storePage (urlAsked, theResult, flPin) { //a page that was fetched goes in the library; answers its entry, or undefined when it couldn't be written
	const urlPage = getStoredUrl (theResult);
	const urlAnswered = urlWithoutHash (theResult.url);
	const id = getPageId (urlPage);
	const entryBefore = theIndex.pages [id];
	const pageBefore = ((entryBefore !== undefined) && (entryBefore.ctImages > 0)) ? readPage (id) : undefined;
	const theFrontMatter = ((typeof theResult.frontMatter === "object") && (theResult.frontMatter !== null)) ? theResult.frontMatter : {};
	const thePage = {
		url: urlPage,
		urlAnswered,
		title: ((typeof theFrontMatter.title === "string") && (theFrontMatter.title.length > 0)) ? theFrontMatter.title : ((theFrontMatter.title !== undefined) && (theFrontMatter.title !== null)) ? String (theFrontMatter.title) : urlPage,
		when: new Date ().toISOString (),
		frontMatter: encodeDates (theFrontMatter),
		html: theResult.html,
		source: (typeof theResult.source === "string") ? theResult.source : "",
		images: (pageBefore === undefined) ? [] : pageBefore.images //the pictures it has stay; storeImages brings them up to date
		};
	const theSize = writePage (id, thePage);
	if (theSize === undefined) {
		return (undefined);
		}
	const urlsAsked = ((entryBefore !== undefined) && Array.isArray (entryBefore.urlsAsked)) ? entryBefore.urlsAsked.slice () : [];
	const urlsAnswered = ((entryBefore !== undefined) && Array.isArray (entryBefore.urlsAnswered)) ? entryBefore.urlsAnswered.slice () : []; //12/5/26 by CC -- the ones of urlsAsked that were the answer's own address, the folder's; the copy is answered at one of these as the page was, and at the file's address for one that redirected
	if ((urlAnswered !== urlPage) && (urlsAnswered.indexOf (urlAnswered) === -1)) {
		urlsAnswered.push (urlAnswered);
		}
	[urlAnswered, (typeof urlAsked === "string") ? urlWithoutHash (urlAsked) : urlPage].forEach (function (theUrl) {
		if ((theUrl !== urlPage) && (urlsAsked.indexOf (theUrl) === -1)) {
			urlsAsked.push (theUrl);
			}
		});
	const theEntry = {
		id,
		url: urlPage,
		title: thePage.title,
		site: getSite (urlPage),
		when: thePage.when,
		size: theSize + getSizeOfImages (thePage),
		sizeImages: getSizeOfImages (thePage),
		ctImages: thePage.images.length,
		flPinned: (flPin === true) || ((entryBefore !== undefined) && (entryBefore.flPinned === true)),
		hash: getHash (thePage.source + "\n" + thePage.html).substr (0, 16), //the search index looks at this to see whether the words changed
		urlsAsked,
		urlsAnswered
		};
	theIndex.pages [id] = theEntry;
	noteUrlsAsked (theEntry);
	writeIndexSoon ();
	fire ("saved", {entry: theEntry, page: thePage});
	evict ();
	return (theEntry);
	}
function storeImages (id, callback) { //the pictures of a pinned page, each in a file of its own; callback ({ctImages, ctFailed})
	const pageAtStart = readPage (id);
	if ((pageAtStart === undefined) || (theIndex.pages [id] === undefined)) {
		callback ({ctImages: 0, ctFailed: 0});
		return;
		}
	const theUrls = getImageUrls (pageAtStart.html, getImageBase (pageAtStart));
	const theNew = []; //what was fetched this time
	var ctFailed = 0, ix = 0;
	function finish () {
		const thePage = readPage (id); //read again: the page may have been saved again while the pictures came
		const theEntry = theIndex.pages [id];
		if ((thePage === undefined) || (theEntry === undefined)) { //removed meanwhile
			deleteImages ({images: theNew});
			callback ({ctImages: 0, ctFailed});
			return;
			}
		const theImages = [];
		thePage.images.concat (theNew).forEach (function (theImage) {
			const flWanted = (theUrls.indexOf (theImage.url) !== -1) && !theImages.some (function (item) {
				return (item.url === theImage.url);
				});
			if (flWanted) {
				theImages.push (theImage);
				}
			else { //a picture the page no longer has
				const thePath = getImagePath (String (theImage.fname));
				if (thePath !== undefined) {
					deleteFile (thePath);
					}
				}
			});
		thePage.images = theImages;
		const theSize = writePage (id, thePage);
		if (theSize !== undefined) {
			theEntry.sizeImages = getSizeOfImages (thePage);
			theEntry.size = theSize + theEntry.sizeImages;
			theEntry.ctImages = theImages.length;
			writeIndexSoon ();
			}
		callback ({ctImages: theImages.length, ctFailed});
		}
	function doNext () {
		if (ix >= theUrls.length) {
			finish ();
			return;
			}
		const urlImage = theUrls [ix++];
		const flHaveIt = pageAtStart.images.some (function (theImage) {
			const thePath = getImagePath (String (theImage.fname));
			return ((theImage.url === urlImage) && (thePath !== undefined) && fs.existsSync (thePath));
			});
		if (flHaveIt) {
			doNext ();
			return;
			}
		context.pageRequests.httpGet (urlImage, 0, function (err, theResponse) {
			const theBody = ((!err) && (theResponse.status === 200) && Buffer.isBuffer (theResponse.body)) ? theResponse.body : undefined;
			const theType = ((theBody === undefined) || (theBody.length > maxImageBytes)) ? undefined : getImageType (theBody);
			if (theType === undefined) {
				ctFailed++;
				}
			else {
				const fname = id + "-" + getHash (urlImage).substr (0, 12) + ".img";
				try {
					fs.mkdirSync (folderPages, {recursive: true});
					fs.writeFileSync (getImagePath (fname), theBody);
					theNew.push ({url: urlImage, fname, type: theType, size: theBody.length});
					}
				catch (err) {
					ctFailed++;
					}
				}
			doNext ();
			}, acceptForImage);
		}
	doNext ();
	}

function getSearchUrls (opmltext) { //where the site's searches go, from its table of contents as the app expands it: the urlSearch of the outline's head and of each included site
	const theUrls = [];
	if (typeof opmltext === "string") {
		opmltext.replace (/\burlSearch="([^"]*)"|<urlSearch>([^<]*)<\/urlSearch>/g, function (theMatch, theAttribute, theElement) { //an attribute of an include node, an element of the head
			theUrls.push (decodeEntities ((theAttribute === undefined) ? theElement : theAttribute).trim ());
			return (theMatch);
			});
		}
	return (theUrls);
	}
function isSearchResultsUrl (theUrl, theSearchUrls) { //the shell's own test, getSearchQuery in index.js
	return (theSearchUrls.some (function (urlSearch) {
		return ((urlSearch.length > 0) && ((theUrl === urlSearch) || (theUrl.indexOf (urlSearch + "?") === 0)));
		}));
	}
function isSearchResults (theUrl, callback) { //callback (flSearchResults)
	context.pageRequests.getToc (theUrl, function (opmltext) {
		callback (isSearchResultsUrl (theUrl, getSearchUrls (opmltext)));
		});
	}

function getServedResult (theEntry, urlAsked) { //the copy, in the shape getPage answers with; undefined when its file is gone. 12/5/26 by CC -- urlAsked: the address the shell asked for, without its #fragment. A folder's address is answered as the folder's, with the file's beside it, as the server would have
	const thePage = readPage (theEntry.id);
	if (thePage === undefined) {
		return (undefined);
		}
	var htmltext = thePage.html;
	if (thePage.images.length > 0) { //the pictures that were kept go in the page as data: addresses, which the window's policy allows a picture to be
		const theData = {};
		thePage.images.forEach (function (theImage) {
			const thePath = getImagePath (String (theImage.fname));
			if ((thePath !== undefined) && /^image\/(png|jpeg|gif|webp)$/.test (theImage.type)) {
				try {
					theData [theImage.url] = "data:" + theImage.type + ";base64," + fs.readFileSync (thePath).toString ("base64");
					}
				catch (err) {
					}
				}
			});
		htmltext = htmltext.replace (reImageSrc, function (theMatch, theStart, theSrc, theEnd) {
			const urlImage = getImageUrl (theSrc, getImageBase (thePage));
			return (((urlImage !== undefined) && (theData [urlImage] !== undefined)) ? theStart + theData [urlImage] + theEnd : theMatch);
			});
		}
	const flAsAsked = (typeof urlAsked === "string") && (urlAsked !== thePage.url) && Array.isArray (theEntry.urlsAnswered) && (theEntry.urlsAnswered.indexOf (urlAsked) !== -1);
	return ({flOk: true, url: (flAsAsked) ? urlAsked : thePage.url, urlContentLocation: (flAsAsked) ? thePage.url : undefined, frontMatter: decodeDates (thePage.frontMatter), html: htmltext, source: thePage.source});
	}
function isOutage (theStatus) { //12/5/26 by CC -- did the page not come because the network or the server failed? No answer at all (0), the server's own errors (500 and up), and its "not now" (408, 429). A 404 or a 403 is the server's answer about the page, and the reader should see it: a page that was taken down mustn't look alive for as long as its copy is kept
	return ((typeof theStatus !== "number") || (theStatus === 0) || (theStatus >= 500) || (theStatus === 408) || (theStatus === 429));
	}

function pageFetched (theUrl, theResult, theOptions) { //context.onPageFetched: every page the shell asks for, when the answer is in
	const flAsItCame = (theOptions !== undefined) && (theOptions.flAsItCame === true);
	if (theResult.flOk) {
		if (isMarkdownResult (theResult) && isWebUrl (theResult.url) && !flAsItCame) {
			const thePrefs = getPrefs ();
			if (thePrefs.flOn && !isSiteExcluded (theResult.url, thePrefs)) {
				setTimeout (function () {
					isSearchResults (theResult.url, function (flSearchResults) {
						if (!flSearchResults) {
							const theEntry = storePage (theUrl, theResult, false);
							if ((theEntry !== undefined) && theEntry.flPinned) { //a page the reader saved keeps its pictures current
								storeImages (theEntry.id, function () {
									});
								}
							}
						});
					}, msSaveDelay);
				}
			}
		return (undefined);
		}
	if ((typeof theUrl !== "string") || !isOutage (theResult.status)) { //12/5/26 by CC
		return (undefined);
		}
	const theEntry = findEntry (theUrl); //it didn't come: the copy, when there's one
	if (theEntry === undefined) {
		return (undefined);
		}
	const urlAsked = urlWithoutHash (theUrl);
	const theServed = getServedResult (theEntry, urlAsked);
	if (theServed === undefined) {
		return (undefined);
		}
	theServed.url += theUrl.substr (urlAsked.length); //12/5/26 by CC -- the #fragment that was asked for, as a fetched page's address has it, so a link to a heading still lands on it
	if (!flAsItCame) { //View Source shows the copy's text and says nothing; a page gets the line above it
		context.send ("served", {url: theServed.url, urlAsked: theUrl, when: theEntry.when, status: theResult.status, message: (typeof theResult.message === "string") ? theResult.message : undefined});
		}
	return (theServed);
	}

function getList () { //for the Library view
	const thePrefs = getPrefs ();
	const theTotals = getTotals ();
	return ({
		pages: Object.keys (theIndex.pages).map (function (id) {
			const theEntry = theIndex.pages [id];
			return ({id, url: theEntry.url, title: theEntry.title, site: theEntry.site, when: theEntry.when, size: theEntry.size, ctImages: theEntry.ctImages, flPinned: theEntry.flPinned === true});
			}),
		ctPages: theTotals.ctPages,
		size: theTotals.size,
		ctUnpinned: theTotals.ctUnpinned,
		sizePinned: theTotals.sizePinned, //12/5/26 by CC
		maxPages: thePrefs.maxPages,
		maxBytes: thePrefs.maxBytes
		});
	}

function savePageOffline (theUrl) { //Save Page Offline: the page as it is now, pinned, with its pictures; a promise for {flOk, message, title, ctImages, ctImagesFailed}
	return (new Promise (function (resolve) {
		if (!isWebUrl (theUrl)) {
			resolve ({flOk: false, message: "Only a page on the web can be saved, not a file on your computer."});
			return;
			}
		theUrl = urlWithoutHash (theUrl);
		function pinned (theEntry) {
			storeImages (theEntry.id, function (theImages) {
				resolve ({flOk: true, id: theEntry.id, title: theEntry.title, ctImages: theImages.ctImages, ctImagesFailed: theImages.ctFailed});
				});
			}
		context.pageRequests.getPage (theUrl, function (theResult) {
			if (theResult.flOk && !isMarkdownResult (theResult)) {
				resolve ({flOk: false, message: "Only a Markdown page can be saved for reading offline."});
				return;
				}
			if (!theResult.flOk) { //no network: the copy we have, if we have one, is the one that's pinned
				const theEntry = findEntry (theUrl);
				if (theEntry === undefined) {
					resolve ({flOk: false, message: (typeof theResult.message === "string") ? theResult.message : "The page couldn't be fetched."});
					}
				else {
					theEntry.flPinned = true;
					writeIndexSoon ();
					pinned (theEntry);
					}
				return;
				}
			isSearchResults (theResult.url, function (flSearchResults) {
				if (flSearchResults) {
					resolve ({flOk: false, message: "A page of search results isn't kept."});
					return;
					}
				const theEntry = storePage (theUrl, theResult, true);
				if (theEntry === undefined) {
					resolve ({flOk: false, message: "The page couldn't be written to the library."});
					}
				else {
					pinned (theEntry);
					}
				});
			});
		}));
	}
function setPinned (id, flPinned) {
	const theEntry = getEntry (id);
	if (theEntry === undefined) {
		return (false);
		}
	theEntry.flPinned = flPinned === true;
	writeIndexSoon ();
	if (theEntry.flPinned) {
		storeImages (id, function () {
			});
		}
	else {
		evict (); //it counts against the caps again
		}
	return (true);
	}

function getSiteUrls (theUrl, callback) { //the pages in the site's table of contents, in its order: callback ({site, urls}), urls undefined when the site has no table of contents

	/*  The outline is the one the app uses for the arrows and the
		calendar: /.well-known/toc.opml with its include nodes filled
		in (pageRequests.getToc does that). Every line with an address
		is a page, a line's children after it, as getTocNeighbors in
		index.js walks it. A line that turns out not to be a Markdown
		page, a picture or a download, is passed over when it's
		fetched.  */

	const theSite = getSite (theUrl);
	if (!isWebUrl (theUrl)) {
		callback ({site: theSite, urls: undefined});
		return;
		}
	context.pageRequests.getToc (theUrl, function (opmltext) {
		var theOutline;
		if (typeof opmltext === "string") {
			try {
				opml.parse (opmltext, function (err, parsed) {
					if (!err) {
						theOutline = parsed;
						}
					});
				}
			catch (err) {
				}
			}
		if ((theOutline === undefined) || (theOutline.opml === undefined) || (theOutline.opml.body === undefined)) {
			callback ({site: theSite, urls: undefined});
			return;
			}
		const theSearchUrls = getSearchUrls (opmltext);
		const theUrls = [], theSeen = new Set ();
		function visit (theNode) {
			if ((typeof theNode.url === "string") && (theNode.type !== "include")) {
				try {
					const urlPage = urlWithoutHash (new URL (theNode.url, theSite + "/").href);
					if (isWebUrl (urlPage) && !theSeen.has (urlPage) && !isSearchResultsUrl (urlPage, theSearchUrls)) {
						theSeen.add (urlPage);
						theUrls.push (urlPage);
						}
					}
				catch (err) {
					}
				}
			if (Array.isArray (theNode.subs)) {
				theNode.subs.forEach (visit);
				}
			}
		visit (theOutline.opml.body);
		callback ({site: theSite, urls: theUrls});
		});
	}
function sendSiteProgress (flDone) {
	if (theSiteJob !== undefined) {
		context.send ("siteProgress", {site: theSiteJob.site, ctTotal: theSiteJob.urls.length, ctDone: theSiteJob.ctDone, ctSaved: theSiteJob.ctSaved, ctFailed: theSiteJob.ctFailed, flDone: flDone === true, flCancelled: theSiteJob.flCancelled, flFull: theSiteJob.flFull, sizePinned: getTotals ().sizePinned});
		}
	}
function runSiteJob () {

	/*  POLITE. A site is somebody's server. Two requests at a time at
		most, and each of the two waits a moment after its answer before
		it asks again, so a site of a thousand pages is read over a
		minute or two and not all at once. Cancel stops it asking; what
		was saved stays.  */

	const theJob = theSiteJob;
	function finishIfDone () {
		if ((theJob.ctActive === 0) && (theJob.flCancelled || (theJob.ixNext >= theJob.urls.length)) && (theSiteJob === theJob)) {
			sendSiteProgress (true);
			theSiteJob = undefined;
			}
		}
	function doNext () {
		if (!theJob.flCancelled && (theJob.ixNext < theJob.urls.length) && (getTotals ().sizePinned >= getPinnedCeiling (getPrefs ()))) { //12/5/26 by CC -- what the reader has saved is at its limit: no more is asked for
			theJob.flCancelled = true;
			theJob.flFull = true;
			}
		if (theJob.flCancelled || (theJob.ixNext >= theJob.urls.length)) {
			finishIfDone ();
			return;
			}
		const urlPage = theJob.urls [theJob.ixNext++];
		theJob.ctActive++;
		context.pageRequests.getPage (urlPage, function (theResult) {
			if (isMarkdownResult (theResult) && isWebUrl (theResult.url) && (storePage (urlPage, theResult, true) !== undefined)) {
				theJob.ctSaved++;
				}
			else {
				theJob.ctFailed++; //it didn't come, or it isn't a page
				}
			theJob.ctDone++;
			theJob.ctActive--;
			sendSiteProgress (false);
			if (theJob.flCancelled) {
				finishIfDone ();
				}
			else {
				setTimeout (doNext, msBetweenSiteRequests);
				}
			});
		}
	sendSiteProgress (false);
	for (var i = 0; i < maxSiteRequests; i++) {
		doNext ();
		}
	}
function saveSiteOffline (theParams) { //{url, flConfirmed}: a promise for {flStarted, ctPages, site}, or {flStarted: false, flNeedsConfirm, message}
	return (new Promise (function (resolve) {
		const theUrl = ((typeof theParams === "object") && (theParams !== null)) ? theParams.url : undefined;
		if (theSiteJob !== undefined) {
			resolve ({flStarted: false, message: "A site is already being saved. Wait for it to finish, or cancel it."});
			return;
			}
		if (!isWebUrl (theUrl)) {
			resolve ({flStarted: false, message: "Only a site on the web can be saved."});
			return;
			}
		const thePrefs = getPrefs ();
		if (getTotals ().sizePinned >= getPinnedCeiling (thePrefs)) { //12/5/26 by CC
			resolve ({flStarted: false, message: "The pages you've saved already take " + Math.round (getTotals ().sizePinned / (1024 * 1024)) + " MB, twice what Preferences gives the library. Remove some in the Library, or raise \"Use at most\" in Preferences, and then this site can be saved."});
			return;
			}
		getSiteUrls (theUrl, function (thePlan) {
			if ((thePlan.urls === undefined) || (thePlan.urls.length === 0)) {
				resolve ({flStarted: false, site: thePlan.site, message: "This site has no table of contents, so there's no list of its pages to save."});
				return;
				}
			if (thePlan.urls.length > maxSitePages) {
				resolve ({flStarted: false, site: thePlan.site, ctPages: thePlan.urls.length, message: "This site has " + thePlan.urls.length + " pages, more than the library will save at once (" + maxSitePages + ")."});
				return;
				}
			if ((thePlan.urls.length > ctSitePagesToConfirm) && (theParams.flConfirmed !== true)) {
				resolve ({flStarted: false, flNeedsConfirm: true, site: thePlan.site, ctPages: thePlan.urls.length});
				return;
				}
			if (theSiteJob !== undefined) { //another began while the outline came
				resolve ({flStarted: false, message: "A site is already being saved. Wait for it to finish, or cancel it."});
				return;
				}
			theSiteJob = {site: thePlan.site, urls: thePlan.urls, ixNext: 0, ctDone: 0, ctSaved: 0, ctFailed: 0, ctActive: 0, flCancelled: false, flFull: false};
			resolve ({flStarted: true, site: thePlan.site, ctPages: thePlan.urls.length});
			runSiteJob ();
			});
		}));
	}

function startLibrary (theContext) {
	context = theContext;
	folderPages = pathTool.join (context.dataFolder, nameFolderPages);
	readIndex ();
	context.onPageFetched (pageFetched);
	context.handle ("getList", getList);
	context.handle ("savePage", savePageOffline);
	context.handle ("setPinned", setPinned);
	context.handle ("removePage", function (id) {
		return (removeEntry (id));
		});
	context.handle ("removeSite", function (theSite) {
		var ctRemoved = 0;
		if (typeof theSite !== "string") { //12/5/26 by CC
			return (ctRemoved);
			}
		Object.keys (theIndex.pages).forEach (function (id) {
			if (theIndex.pages [id].site === theSite) {
				removeEntry (id);
				ctRemoved++;
				}
			});
		return (ctRemoved);
		});
	context.handle ("clearAll", function () {
		const theIds = Object.keys (theIndex.pages);
		theIds.forEach (function (id) {
			removeEntry (id, true);
			});
		fire ("cleared", {});
		return (theIds.length);
		});
	context.handle ("saveSite", saveSiteOffline);
	context.handle ("cancelSite", function () {
		if (theSiteJob === undefined) {
			return (false);
			}
		theSiteJob.flCancelled = true;
		return (true);
		});
	context.handle ("prefsChanged", function () { //the shell, when a cap was lowered in the Preferences panel
		return (evict ());
		});
	context.app.on ("before-quit", function () { //what the timer was holding
		if (timerWriteIndex !== undefined) {
			writeIndexNow ();
			}
		});
	}

module.exports = startLibrary;
module.exports.api = { //for the library-search feature's main.js, which keeps an index of the words in what's here
	on: function (theFunction) { //theFunction (name, data): "saved" {entry, page}, "removed" {id}, "cleared" {}
		theListeners.push (theFunction);
		},
	getEntries: function () { //id -> entry; look, don't change
		return (theIndex.pages);
		},
	getPage: readPage
	};
