/*  editor/main.js -- 12/5/26 by CC

	EDIT THIS PAGE, the app's side. The shell's side is renderer.js, and
	readme.md says what the feature is.

	Four things are done here because the window can't do them: reading
	the file as it is on the disk, converting the text the reader is
	typing to a page (with the app's own front matter and Markdown code,
	the same two calls pageRequests.getPage makes, so the preview is what
	the page will be), writing the file, and making a new one.

	WHAT MAY BE WRITTEN. One file: the one the tab in front is showing.
	The address the window sends is not taken on trust. Before a read or
	a write the shell is asked, from here, what the tab in front holds,
	and the address must be that one, a file: address, with a Markdown
	file's name. A write also needs the file to have been read through
	here first. Anything else is refused, with the reason.

	HOW IT'S WRITTEN. To a temporary file beside the real one, then a
	rename over it, so a crash or a full disk never leaves half a page.
	If the file on the disk isn't the one that was read (another program
	saved it meanwhile, or another tab of this one did), nothing is
	written and the answer says so; the reader is asked, and the write
	is sent again with flOverwrite. What was read is known by its time
	and its hash, the baseline. A read answers with it, the shell keeps
	it with the text it belongs to (each tab's editing has its own), and
	sends it back with the save; a save answers with the new one. It
	isn't kept here by path, because two tabs can be editing one file,
	and what one of them saved is a change to the other.

	A NEW FILE never replaces one that's there: it's made only if no
	file has its name, whatever the system's dialog asked or didn't.  */

const {dialog} = require ("electron");
const crypto = require ("crypto");
const fs = require ("fs");
const pathTool = require ("path");
const urlTool = require ("url");

const frontMatter = require ("../../frontMatter.js");
const markdownConverter = require ("../../markdownConverter.js");

const maxEditorBytes = 5 * 1024 * 1024; //a Markdown file bigger than this isn't one to edit in a textarea
const extensionsMarkdown = [".md", ".markdown"];

module.exports = function (context) {
	var thePathsRead = new Set (); //the files that were read through here; only those are written
	var flQuitAsked = false; //the app was quitting when the window asked the reader about unsaved changes
	var folderLastNew; //where New Markdown File... starts, for this run

	context.app.on ("before-quit", function () {
		flQuitAsked = true;
		});

	function getHash (theBuffer) {
		return (crypto.createHash ("sha256").update (theBuffer).digest ("hex"));
		}
	function isLocalFileUrl (theUrl) {
		return ((typeof theUrl === "string") && (theUrl.toLowerCase ().indexOf ("file://") === 0));
		}
	function getLocalPath (theUrl) { //the path of the file a file: address names, without what follows a # or a ?; undefined when it isn't such an address
		if (!isLocalFileUrl (theUrl)) {
			return (undefined);
			}
		try {
			const theParsed = new URL (theUrl);
			theParsed.hash = "";
			theParsed.search = "";
			return (pathTool.normalize (urlTool.fileURLToPath (theParsed.href)));
			}
		catch (err) {
			return (undefined);
			}
		}
	function getCurrentTabUrl () { //a promise for the address of the tab in front, asked of the shell from here; "" when there's none
		const theWindow = context.getMainWindow ();
		if ((theWindow === undefined) || theWindow.isDestroyed ()) {
			return (Promise.resolve (""));
			}
		const theScript = "((typeof currentTab === 'function') && (typeof ixCurrentTab === 'number') && (ixCurrentTab >= 0) && (currentTab () !== undefined) && (typeof currentTab ().url === 'string')) ? currentTab ().url : ''";
		return (theWindow.webContents.executeJavaScript (theScript).then (function (theUrl) {
			return ((typeof theUrl === "string") ? theUrl : "");
			}, function () {
				return ("");
				}));
		}
	function getEditablePath (theUrl) { //a promise for the path, when the address is the Markdown file the tab in front is showing; rejected, with the reason, when it isn't
		const thePath = getLocalPath (theUrl);
		if (thePath === undefined) {
			return (Promise.reject (new Error ("Only files on your disk can be edited.")));
			}
		if (extensionsMarkdown.indexOf (pathTool.extname (thePath).toLowerCase ()) === -1) {
			return (Promise.reject (new Error ("Can't edit " + pathTool.basename (thePath) + " because it isn't a Markdown file.")));
			}
		return (getCurrentTabUrl ().then (function (urlCurrent) {
			if (getLocalPath (urlCurrent) !== thePath) {
				throw new Error ("Can't edit " + pathTool.basename (thePath) + " because it isn't the page this tab is showing.");
				}
			return (thePath);
			}));
		}

	function readFile (theUrl) { //{flOk: true, text, fname, path, baseline} or {flOk: false, message}; baseline is {mtimeMs, hash}, the file as it was read, for the save to be checked against
		return (getEditablePath (theUrl).then (function (thePath) {
			const theStats = fs.statSync (thePath);
			if (theStats.size > maxEditorBytes) {
				throw new Error ("Can't edit " + pathTool.basename (thePath) + " because it's too big.");
				}
			const theBuffer = fs.readFileSync (thePath);
			thePathsRead.add (thePath);
			return ({flOk: true, text: theBuffer.toString (), fname: pathTool.basename (thePath), path: thePath, baseline: {mtimeMs: theStats.mtimeMs, hash: getHash (theBuffer)}});
			}).catch (function (err) {
				return ({flOk: false, message: err.message});
				}));
		}

	function writeFileAtomically (thePath, theBuffer) { //a temporary file in the same folder, then a rename over the real one
		var pathReal = thePath, theMode;
		try {
			pathReal = fs.realpathSync (thePath); //a link is written through, not replaced by a file
			theMode = fs.statSync (pathReal).mode;
			}
		catch (err) { //a new file
			}
		const pathTemp = pathTool.join (pathTool.dirname (pathReal), "." + pathTool.basename (pathReal) + "." + process.pid + "." + crypto.randomBytes (4).toString ("hex") + ".tmp");
		try {
			const fd = fs.openSync (pathTemp, "wx", (theMode === undefined) ? 0o644 : (theMode & 0o777));
			try {
				fs.writeSync (fd, theBuffer, 0, theBuffer.length);
				fs.fsyncSync (fd);
				}
			finally {
				fs.closeSync (fd);
				}
			fs.renameSync (pathTemp, pathReal);
			}
		catch (err) {
			try {
				fs.unlinkSync (pathTemp);
				}
			catch (errUnlink) {
				}
			throw err;
			}
		}

	function saveFile (theUrl, theText, flOverwrite, theBaseline) { //theBaseline: what the read, or the last save, of this editing answered with. {flOk: true, baseline} when it's written; {flOk: false, flChanged: true, message} when the file on the disk isn't the one that was read; {flOk: false, message} when it's refused or fails
		return (getEditablePath (theUrl).then (function (thePath) {
			if (typeof theText !== "string") {
				throw new Error ("Can't save " + pathTool.basename (thePath) + " because there's no text to save.");
				}
			if (!thePathsRead.has (thePath)) {
				throw new Error ("Can't save " + pathTool.basename (thePath) + " because it wasn't opened in the editor.");
				}
			if (flOverwrite !== true) {
				var flChanged = false, flGone = false;
				try {
					const theStats = fs.statSync (thePath);
					if ((typeof theBaseline !== "object") || (theBaseline === null) || (typeof theBaseline.hash !== "string")) { //nothing to check against: asked, not written
						flChanged = true;
						}
					else if (theStats.mtimeMs !== theBaseline.mtimeMs) { //the time moved; it's a change only if the text did too
						flChanged = getHash (fs.readFileSync (thePath)) !== theBaseline.hash;
						}
					}
				catch (err) {
					flGone = true;
					}
				if (flChanged || flGone) {
					return ({flOk: false, flChanged: true, flGone, message: (flGone) ? pathTool.basename (thePath) + " isn't on the disk any more." : pathTool.basename (thePath) + " was changed on the disk since you opened it."});
					}
				}
			const theBuffer = Buffer.from (theText);
			try {
				writeFileAtomically (thePath, theBuffer);
				}
			catch (err) {
				throw new Error ("Can't save " + pathTool.basename (thePath) + " because " + err.message);
				}
			return ({flOk: true, baseline: {mtimeMs: fs.statSync (thePath).mtimeMs, hash: getHash (theBuffer)}});
			}).catch (function (err) {
				return ({flOk: false, message: err.message});
				}));
		}

	function renderText (theText) { //the page the text makes, by the code that makes every page: {frontMatter, html, source}
		if (typeof theText !== "string") {
			theText = "";
			}
		const thePage = frontMatter.splitFrontMatter (theText);
		return ({frontMatter: thePage.frontMatter, html: markdownConverter.convertMarkdownToHtml (thePage.markdown), source: theText});
		}

	function getStarterText (thePath) { //what a new file begins with: front matter with a title from the file's name, and the title as the page's heading
		var theTitle = pathTool.basename (thePath, pathTool.extname (thePath)).replace (/[-_]+/g, " ").trim ();
		if (theTitle.length === 0) {
			theTitle = "Untitled";
			}
		theTitle = theTitle.charAt (0).toUpperCase () + theTitle.substr (1);
		return ("---\ntitle: " + JSON.stringify (theTitle) + "\npubDate: " + new Date ().toISOString () + "\ndescription: \n---\n\n# {{page.title}}\n\n");
		}
	function newFile () { //the system's dialog asks where; a file that's there is never replaced; {flOk: true, url}, {flOk: false, flCanceled: true} or {flOk: false, message}
		const theWindow = context.getMainWindow ();
		if (theWindow === undefined) {
			return ({flOk: false, message: "Can't make a file because there's no window."});
			}
		return (dialog.showSaveDialog (theWindow, {
			title: "New Markdown File",
			defaultPath: (folderLastNew === undefined) ? "untitled.md" : pathTool.join (folderLastNew, "untitled.md"),
			filters: [
				{name: "Markdown", extensions: ["md", "markdown"]}
				],
			properties: ["createDirectory"]
			}).then (function (theResult) {
				if (theResult.canceled || (typeof theResult.filePath !== "string") || (theResult.filePath.length === 0)) {
					return ({flOk: false, flCanceled: true});
					}
				var thePath = pathTool.resolve (theResult.filePath);
				if (extensionsMarkdown.indexOf (pathTool.extname (thePath).toLowerCase ()) === -1) {
					thePath += ".md";
					}
				folderLastNew = pathTool.dirname (thePath);
				try {
					fs.writeFileSync (thePath, getStarterText (thePath), {flag: "wx", mode: 0o644}); //wx: made only if there's no file by that name. The system's dialog can't be counted on to have asked: on Linux it doesn't, and nowhere does it know about the .md added above
					}
				catch (err) {
					if (err.code === "EEXIST") {
						return ({flOk: false, flExists: true, message: "Can't make " + pathTool.basename (thePath) + " because there's a file by that name. Choose New Markdown File... again and give it another name."});
						}
					return ({flOk: false, message: "Can't make " + pathTool.basename (thePath) + " because " + err.message});
					}
				return ({flOk: true, url: urlTool.pathToFileURL (thePath).href});
				}));
		}

	context.handle ("read", readFile);
	context.handle ("save", saveFile);
	context.handle ("render", renderText);
	context.handle ("newFile", newFile);
	context.handle ("closeWindow", function () { //the reader was asked about unsaved changes as the window closed, and said to go on: the window closes, or the app quits if that's what was happening
		const theWindow = context.getMainWindow ();
		if (flQuitAsked) {
			context.app.quit ();
			}
		else if ((theWindow !== undefined) && !theWindow.isDestroyed ()) {
			theWindow.close ();
			}
		});
	context.handle ("stayOpen", function () { //the reader said Cancel
		flQuitAsked = false;
		});
	};
