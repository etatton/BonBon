/*  handler-gallery, the app's side -- 12/5/26 by CC

	What the Page Handlers panel (renderer.js) asks for: the list of the
	handlers in the data folder, turning one of the reader's off and on,
	removing one, opening the folder, and installing one from an address.

	INSTALLING IS TWO STEPS, AND THE SECOND ONLY TAKES A TICKET. A handler
	is a program the reader is choosing to run, so they have to see it
	first. "fetch" gets the file and keeps its bytes here, and answers
	with the text, its size, where it really came from and its SHA-256,
	and a ticket. "install" takes the ticket and the extension and writes
	the bytes that were kept, the very ones the reader was shown. The
	window never sends code back, so nothing can be swapped in between
	the look and the click. One file waits at a time; getting another, or
	closing the panel, forgets the one before.

	The address must be https. http is allowed for this computer alone
	(localhost), and only when the app is run from its folder, not the
	packaged app: it's how the tests have a server to install from. A
	redirect is followed, and every address on the way is held to the
	same rule before anything is asked of it, so nothing goes over plain
	http to learn it wasn't wanted; the reader is shown the address the
	file came from, not only the one they typed. The file
	can be 200 KB at most, and has to be text. A config.json beside it,
	the handler's settings (docs/handlers.md), comes along when the
	server has one that is JSON; it's shown too.

	WHAT CAN'T BE SEEN IS COUNTED. The look is the reader's only guard,
	so a file mustn't read differently from how it runs. Some characters
	draw nothing, or turn the text around them right to left, or end a
	line for JavaScript and not for the window (see invisibleCharacters).
	"fetch" counts them, the panel says how many and draws each one as
	its number, <U+202E>, where it is. They aren't refused: a zero-width
	joiner is in every family emoji.

	Nothing here runs on its own. No handler is fetched at startup, none
	is ever updated, and the only way in is bonbon.invoke from the shell,
	which only the panel calls, with an address the reader typed.

	OFF IS A NAME. pageHandlers.js runs handlers/user/<extension>/
	handler.js when it's there. A handler that's turned off has its file
	named handler.disabled.js, so it isn't found and the page goes to
	BonBon's own handler or to none; turning it on names it back. Nothing
	in pageHandlers.js had to change, and someone looking in the folder
	can see what's going on.

	Each installed handler's folder gets an install.json: where it came
	from, when, and the SHA-256 of what was installed, so the panel can
	say so later, and say when the file has been changed since.  */

const crypto = require ("crypto");
const fs = require ("fs");
const pathTool = require ("path");
const {shell} = require ("electron");
const pageHandlers = require ("../../pageHandlers.js"); //for the handlers folder, which it names

const fnameHandler = "handler.js";
const fnameHandlerOff = "handler.disabled.js";
const fnameConfig = "config.json";
const fnameInstall = "install.json";
const maxHandlerBytes = 200 * 1024;
const acceptForHandler = "text/javascript, application/javascript, text/plain;q=0.9, */*;q=0.5";
const acceptForConfig = "application/json, text/plain;q=0.9, */*;q=0.5";
const invisibleCharacters = /[\u00AD\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B-\u200F\u2028-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0]|\uDB40[\uDC00-\uDDEF]|\r(?!\n)/g; //soft hyphen, the bidi marks, embeddings, overrides and isolates, the zero-width ones, the fillers that can be in a name, variation selectors and tags, the line and paragraph separators, and a carriage return with no line feed after it. The same list is in renderer.js, which draws them
const builtInExtensions = ["md", "markdown"]; //Markdown never goes to a handler, so one for it would sit there doing nothing

module.exports = function (context) {
	var theWaiting; //the handler that was fetched and not yet installed: {ticket, url, urlActual, bytes, configBytes, sha256}

	function isExtension (theExtension) { //what pageHandlers.js takes for one: it names a folder, so nothing that could walk out of the handlers folder
		return ((typeof theExtension === "string") && /^[a-z0-9_-]{1,32}$/.test (theExtension));
		}
	function getFolder (nameFolder, theExtension) { //handlers/system, handlers/user, or one handler's folder in either
		const theFolder = pathTool.join (pageHandlers.getHandlersFolder (), nameFolder);
		return ((theExtension === undefined) ? theFolder : pathTool.join (theFolder, theExtension));
		}
	function getSha256 (theBytes) {
		return (crypto.createHash ("sha256").update (theBytes).digest ("hex"));
		}
	function readFile (thePath) { //the file's bytes, or undefined
		try {
			return (fs.readFileSync (thePath));
			}
		catch (err) {
			return (undefined);
			}
		}

	function getHandlers () { //every handler in the data folder, the reader's first: [{extension, where, flOn, flInUse, flHasConfig, ctBytes, urlFrom, whenInstalled, flChanged}]
		const theList = [];
		["user", "system"].forEach (function (nameFolder) {
			var theEntries = [];
			try {
				theEntries = fs.readdirSync (getFolder (nameFolder), {withFileTypes: true});
				}
			catch (err) { //no folder, no handlers
				}
			theEntries.sort (function (a, b) {
				return (a.name.localeCompare (b.name));
				});
			theEntries.forEach (function (theEntry) {
				if (!theEntry.isDirectory () || !isExtension (theEntry.name)) {
					return;
					}
				const theFolder = getFolder (nameFolder, theEntry.name);
				var theBytes = readFile (pathTool.join (theFolder, fnameHandler)), flOn = true;
				if ((theBytes === undefined) && (nameFolder === "user")) {
					theBytes = readFile (pathTool.join (theFolder, fnameHandlerOff));
					flOn = false;
					}
				if (theBytes === undefined) { //a folder with no handler in it
					return;
					}
				const theHandler = {
					extension: theEntry.name,
					where: nameFolder,
					flOn,
					flInUse: flOn,
					flHasConfig: fs.existsSync (pathTool.join (theFolder, fnameConfig)),
					ctBytes: theBytes.length
					};
				if (nameFolder === "user") {
					var theInstall;
					try {
						theInstall = JSON.parse (fs.readFileSync (pathTool.join (theFolder, fnameInstall)).toString ());
						}
					catch (err) { //one the reader made by hand
						}
					if ((typeof theInstall === "object") && (theInstall !== null) && (typeof theInstall.url === "string")) {
						theHandler.urlFrom = theInstall.url;
						theHandler.whenInstalled = (typeof theInstall.whenInstalled === "string") ? theInstall.whenInstalled : undefined;
						theHandler.flChanged = (typeof theInstall.sha256 === "string") && (theInstall.sha256 !== getSha256 (theBytes));
						}
					}
				else {
					theHandler.flInUse = !theList.some (function (item) { //the reader's wins, when it's on
						return ((item.where === "user") && (item.extension === theEntry.name) && item.flOn);
						});
					}
				theList.push (theHandler);
				});
			});
		return (theList);
		}

	function setHandlerOn (theExtension, flOn) { //one of the reader's: the file is named handler.js when it's on, handler.disabled.js when it's off
		if (!isExtension (theExtension)) {
			return ({flOk: false, message: "Can't change that handler because it has no such name."});
			}
		const theFolder = getFolder ("user", theExtension);
		const pathOn = pathTool.join (theFolder, fnameHandler), pathOff = pathTool.join (theFolder, fnameHandlerOff);
		try {
			if (flOn === true) {
				if (!fs.existsSync (pathOn)) {
					fs.renameSync (pathOff, pathOn);
					}
				}
			else if (fs.existsSync (pathOn)) {
				fs.rmSync (pathOff, {force: true});
				fs.renameSync (pathOn, pathOff);
				}
			return ({flOk: true});
			}
		catch (err) {
			return ({flOk: false, message: "Can't turn the " + theExtension + " handler " + ((flOn === true) ? "on" : "off") + " because " + err.message + "."});
			}
		}

	function uninstallHandler (theExtension) { //one of the reader's: its folder goes to the system's trash, where it can be had back; when there's no trash to put it in, it's deleted
		if (!isExtension (theExtension)) {
			return (Promise.resolve ({flOk: false, message: "Can't remove that handler because it has no such name."}));
			}
		const theFolder = getFolder ("user", theExtension);
		if (!fs.existsSync (theFolder)) {
			return (Promise.resolve ({flOk: true}));
			}
		function deleteIt () {
			try {
				fs.rmSync (theFolder, {recursive: true, force: true});
				return ({flOk: true, flTrashed: false});
				}
			catch (err) {
				return ({flOk: false, message: "Can't remove the " + theExtension + " handler because " + err.message + "."});
				}
			}
		return (shell.trashItem (theFolder).then (function () {
			return ((fs.existsSync (theFolder)) ? deleteIt () : {flOk: true, flTrashed: true});
			}, deleteIt));
		}

	function checkUrl (theUrl) { //answers the address, whole, or throws with the reason, the part after "because"
		var parsedUrl;
		try {
			parsedUrl = new URL (String (theUrl).trim ());
			}
		catch (err) {
			throw new Error ("it isn't a whole address. It should start with https://");
			}
		const flThisComputer = !context.app.isPackaged && (["localhost", "127.0.0.1", "[::1]"].indexOf (parsedUrl.hostname) !== -1); //12/5/26 by CC -- plain http to this computer is for the tests, which run the app from its folder; the app a reader installs takes https and nothing else
		if ((parsedUrl.protocol !== "https:") && !((parsedUrl.protocol === "http:") && flThisComputer)) {
			throw new Error ("a handler can only be installed from an https address");
			}
		if ((parsedUrl.username.length > 0) || (parsedUrl.password.length > 0)) {
			throw new Error ("the address has a name or a password in it");
			}
		parsedUrl.hash = "";
		return (parsedUrl.toString ());
		}
	function getSuggestedExtension (theUrl) { //.../csv/handler.js is a handler for csv, the way the handlers folder is laid out; undefined when the address doesn't say
		const theParts = new URL (theUrl).pathname.split ("/");
		if ((theParts.length >= 2) && (theParts [theParts.length - 1].toLowerCase () === fnameHandler)) {
			const theExtension = decodeURIComponent (theParts [theParts.length - 2]).toLowerCase ();
			if (isExtension (theExtension) && (builtInExtensions.indexOf (theExtension) === -1)) {
				return (theExtension);
				}
			}
		return (undefined);
		}
	function getFile (theUrl, acceptHeader) { //a promise for the answer of pageRequests.httpGet, never more than the most a handler can be, and a byte, so too big can be told from just right. An address the server sends us on to is checked before it's asked for, each one
		return (new Promise (function (resolve, reject) {
			var whyNotRedirected; //why a redirect was turned down, when one was
			context.pageRequests.httpGet (theUrl, 0, function (err, theResponse) {
				if (whyNotRedirected !== undefined) {
					reject (new Error (whyNotRedirected));
					}
				else if (err) {
					reject (new Error (String (err.message).replace (/^Can't get \S+ because /, "").replace (/\.$/, "")));
					}
				else {
					resolve (theResponse);
					}
				}, acceptHeader, false, function (urlAnswered, theContentType, theContentLength) {
					return ((theContentLength === undefined) || isNaN (theContentLength) || (theContentLength <= maxHandlerBytes));
				}, maxHandlerBytes + 1, undefined, function (urlRedirect) { //12/5/26 by CC -- the ninth, after extraHeaders
					try {
						checkUrl (urlRedirect);
						return (true);
						}
					catch (err) {
						whyNotRedirected = "the server sent us on to " + urlRedirect + ", and " + err.message;
						return (false);
						}
				});
			}));
		}
	function countInvisibles (theText) { //how many characters in it the reader couldn't see, or would see somewhere else
		const theMatches = theText.match (invisibleCharacters);
		return ((theMatches === null) ? 0 : theMatches.length);
		}
	function isText (theBytes) { //UTF-8 all the way through, and none of the characters only a binary file has
		const theText = theBytes.toString ("utf8");
		return (Buffer.from (theText, "utf8").equals (theBytes) && !/[\u0000-\u0008\u000E-\u001F]/.test (theText));
		}

	function fetchHandler (theUrl) { //a promise for {flOk: true, ticket, url, urlActual, code, ctBytes, sha256, ctInvisible, extension, configText, ctConfigInvisible, userExtensions, systemExtensions}, or {flOk: false, message}
		theWaiting = undefined;
		var urlAsked;
		function failed (theReason) {
			return ({flOk: false, message: "Can't get the handler because " + theReason + "."});
			}
		try {
			urlAsked = checkUrl (theUrl);
			}
		catch (err) {
			return (Promise.resolve (failed (err.message)));
			}
		return (getFile (urlAsked, acceptForHandler).then (function (theResponse) {
			var urlActual;
			try {
				urlActual = checkUrl (theResponse.url); //where a redirect ended is held to the same rule
				}
			catch (err) {
				return (failed ("the server sent us on to " + theResponse.url + ", and " + err.message));
				}
			if (theResponse.status !== 200) {
				return (failed ("the server said " + theResponse.status + ((theResponse.statusMessage) ? ", " + theResponse.statusMessage : "")));
				}
			const theBytes = theResponse.body;
			if (((theResponse.contentLength !== undefined) && (theResponse.contentLength > maxHandlerBytes)) || (theBytes.length > maxHandlerBytes)) {
				return (failed ("the file is bigger than " + (maxHandlerBytes / 1024) + " KB, the most a handler can be"));
				}
			const theType = (theResponse.contentType === undefined) ? "" : theResponse.contentType.split (";") [0].trim ().toLowerCase ();
			if ((theType === "text/html") || (theType === "application/xhtml+xml")) {
				return (failed ("what's at that address is a web page, not a handler.js file"));
				}
			if ((theBytes.length === 0) || !isText (theBytes)) {
				return (failed ((theBytes.length === 0) ? "the file is empty" : "the file isn't text"));
				}
			const theAnswer = {
				flOk: true,
				ticket: crypto.randomBytes (16).toString ("hex"),
				url: urlAsked,
				urlActual,
				code: theBytes.toString ("utf8"),
				ctBytes: theBytes.length,
				sha256: getSha256 (theBytes),
				ctInvisible: countInvisibles (theBytes.toString ("utf8")),
				extension: getSuggestedExtension (urlActual),
				userExtensions: [],
				systemExtensions: []
				};
			getHandlers ().forEach (function (item) {
				theAnswer [(item.where === "user") ? "userExtensions" : "systemExtensions"].push (item.extension);
				});
			const thisWaiting = {ticket: theAnswer.ticket, url: urlAsked, urlActual, bytes: theBytes, configBytes: undefined, sha256: theAnswer.sha256};
			function done () {
				theWaiting = thisWaiting;
				return (theAnswer);
				}
			return (getFile (new URL (fnameConfig, urlActual).toString (), acceptForConfig).then (function (configResponse) { //the settings beside it, when the server has a file there that is JSON; a server that answers every address with a page has none
				var flConfig = false;
				try {
					checkUrl (configResponse.url);
					if ((configResponse.status === 200) && (configResponse.body.length > 0) && (configResponse.body.length <= maxHandlerBytes) && isText (configResponse.body)) {
						const jstruct = JSON.parse (configResponse.body.toString ("utf8"));
						flConfig = (typeof jstruct === "object") && (jstruct !== null);
						}
					}
				catch (err) {
					}
				if (flConfig) {
					thisWaiting.configBytes = configResponse.body;
					theAnswer.configText = configResponse.body.toString ("utf8");
					theAnswer.ctConfigInvisible = countInvisibles (theAnswer.configText);
					}
				return (done ());
				}, done));
			}, function (err) {
				return (failed (err.message));
				}));
		}

	function installHandler (theTicket, theExtension) { //the handler that's waiting, into handlers/user/<extension>/; {flOk, extension} or {flOk: false, message}
		function failed (theReason) {
			return ({flOk: false, message: "Can't install the handler because " + theReason + "."});
			}
		if ((theWaiting === undefined) || (typeof theTicket !== "string") || (theTicket !== theWaiting.ticket)) {
			return (failed ("it isn't the one that was shown. Get it again"));
			}
		theExtension = (typeof theExtension === "string") ? theExtension.trim ().toLowerCase ().replace (/^\./, "") : "";
		if (!isExtension (theExtension)) {
			return (failed ("an extension is letters and digits, like csv"));
			}
		if (builtInExtensions.indexOf (theExtension) !== -1) {
			return (failed ("Markdown is built in, and never goes to a handler"));
			}
		const theFolder = getFolder ("user", theExtension);
		try {
			fs.mkdirSync (theFolder, {recursive: true});
			[fnameHandler, fnameHandlerOff, fnameConfig, fnameInstall].forEach (function (fname) { //the one that was there for this extension is replaced, settings and all
				fs.rmSync (pathTool.join (theFolder, fname), {force: true});
				});
			context.writeFileAtomic (pathTool.join (theFolder, fnameHandler), theWaiting.bytes); //12/5/26 by CC -- each file whole or not at all: half a handler.js is a program nobody was shown
			if (theWaiting.configBytes !== undefined) {
				context.writeFileAtomic (pathTool.join (theFolder, fnameConfig), theWaiting.configBytes);
				}
			context.writeFileAtomic (pathTool.join (theFolder, fnameInstall), JSON.stringify ({
				url: theWaiting.urlActual,
				urlAsked: theWaiting.url,
				sha256: theWaiting.sha256,
				ctBytes: theWaiting.bytes.length,
				whenInstalled: new Date ().toISOString ()
				}, undefined, "\t"));
			}
		catch (err) {
			return (failed (err.message));
			}
		theWaiting = undefined; //a ticket is good once
		return ({flOk: true, extension: theExtension});
		}

	context.handle ("list", getHandlers);
	context.handle ("setOn", setHandlerOn);
	context.handle ("uninstall", uninstallHandler);
	context.handle ("fetch", fetchHandler);
	context.handle ("install", installHandler);
	context.handle ("forget", function () { //the reader closed the panel, or changed the address: nothing is waiting
		theWaiting = undefined;
		return (true);
		});
	context.handle ("openFolder", function () {
		const theFolder = getFolder ("user");
		try {
			fs.mkdirSync (theFolder, {recursive: true});
			}
		catch (err) {
			}
		return (shell.openPath (pageHandlers.getHandlersFolder ()).then (function (theError) { //answers "" when it opened
			return ((theError.length === 0) ? {flOk: true} : {flOk: false, message: "Can't open the handlers folder because " + theError + "."});
			}));
		});
	};
