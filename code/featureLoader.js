/*  featureLoader.js -- 12/5/26 by CC

	FEATURES, the app's side. A feature is a folder in the app's features
	folder, named for the feature, with any of three files in it:

		features/readingtime/renderer.js    runs in the shell, index.html
		features/readingtime/style.css      linked in the shell
		features/readingtime/main.js        runs here, in the main process

	Nothing lists them. The folder is read when the app starts, and a
	folder that's there is a feature that's on, so adding one means
	adding files and editing none of ours. The whole contract, with a
	worked example, is in docs/features.md; the shell's side is
	featureApi.js.

	What this file does: finds the features, runs each one's main.js
	with a context object, keeps prefs.json in the data folder, puts the
	commands the features registered in the menu bar, and answers a
	feature's renderer when it calls its own main.js. That last goes
	through one channel, and a call is only answered when a feature's
	main.js registered a handler under that name, slug first, so a
	feature can't use it to reach anything else in the app.  */

const {ipcMain} = require ("electron");
const fs = require ("fs");
const crypto = require ("crypto");
const pathTool = require ("path");
const urlTool = require ("url");

const nameFeaturesFolder = "features";
const fnamePrefs = "prefs.json";
const configKeysInPrefs = ["flBookmarksBar", "flCalendar", "flOpenPdfsInSystemViewer"]; //the values in config.json the Preferences panel can change, and no others

var options; //assigned by init: {app, config, pageRequests, getMainWindow, buildMenu, sendCommand}
var theFeatures = []; //[{slug, folder, urlRenderer, urlStyle, pathMain}], sorted by slug
var theHandlers = {}; //"slug.name" -> the function a feature's main.js registered with context.handle
var theCommands = []; //what the shell's features registered with addCommand: [{name, label, accelerator, menu, type, checked, enabled}]
var thePrefs = {prefs: Object.create (null), sites: Object.create (null)}; //prefs.json: the reader's preferences, and the ones kept per site, by origin. The tables have no prototype, see setPref
var pageCallbacks = []; //what the features asked to be called with each page the shell asks for, see pageFetched
var windowCallbacks = []; //what the features asked to be called with the window, when there is one

function isSlug (theName) { //a feature's name: lower case letters, digits and dashes, a letter first. A folder named any other way isn't a feature, so _notes or .git can sit in the folder
	return (/^[a-z][a-z0-9-]*$/.test (theName));
	}

function getFeaturesFolders () { //the app's, and then one more when a test names it, see FOR TESTING in main.js: BONBON_FEATURES_FOLDER is a folder of features made for the test
	const theFolders = [pathTool.join (__dirname, nameFeaturesFolder)];
	if (!options.app.isPackaged && (process.env.BONBON_FEATURES_FOLDER !== undefined) && (process.env.BONBON_FEATURES_FOLDER.length > 0)) { //12/5/26 by CC -- never in the app a reader installs: a variable in the environment that puts code in the main process is a way in that a reading app has no use for
		theFolders.push (pathTool.resolve (process.env.BONBON_FEATURES_FOLDER));
		}
	return (theFolders);
	}

function findFeatures () {
	const theList = [];
	getFeaturesFolders ().forEach (function (theFolder) {
		var theEntries = [];
		try {
			theEntries = fs.readdirSync (theFolder, {withFileTypes: true});
			}
		catch (err) { //no folder, no features
			}
		theEntries.forEach (function (theEntry) {
			const flAlready = theList.some (function (item) {
				return (item.slug === theEntry.name);
				});
			if (theEntry.isDirectory () && isSlug (theEntry.name) && !flAlready) {
				const folderFeature = pathTool.join (theFolder, theEntry.name);
				function getFile (fname) {
					const thePath = pathTool.join (folderFeature, fname);
					return ((fs.existsSync (thePath)) ? thePath : undefined);
					}
				function getFileUrl (fname) {
					const thePath = getFile (fname);
					return ((thePath === undefined) ? undefined : urlTool.pathToFileURL (thePath).href);
					}
				theList.push ({
					slug: theEntry.name,
					folder: folderFeature,
					urlRenderer: getFileUrl ("renderer.js"),
					urlStyle: getFileUrl ("style.css"),
					pathMain: getFile ("main.js")
					});
				}
			});
		});
	theList.sort (function (a, b) {
		return (a.slug.localeCompare (b.slug));
		});
	return (theList);
	}

/*  12/5/26 by CC -- ALL OF A FILE OR NONE OF IT, AND A DAMAGED ONE IS
	KEPT. Everything the app remembers is a file in the data folder that's
	written whole each time it changes. Written in place, a crash or a
	full disk in the middle of the write left the file cut short; the
	next start couldn't read it, began from nothing, and the next save
	wrote that nothing over what was left. A reviewer followed it
	through: a cut-short prefs.json, and the next pref set wiped every
	pref and every site's remembered size.

	Two rules now, here for the app and for every feature (the context's
	writeJson, writeFileAtomic, readJson and setFileAside):

	* A file is written beside itself under a temporary name, pushed to
	  the disk, and renamed over the real one. The system does a rename
	  in one step, so the file is the old one or the new one and never
	  part of one. This was the editor's writeFileAtomically.
	* A file that's there and can't be read as what it should be is
	  renamed, prefs.json.corrupt-2026-12-05T10-11-12, and said so in the
	  console, before anything starts fresh. The reader, or we, can look
	  at what's left of it.  */

function writeFileAtomic (thePath, theData) { //theData: a Buffer or a string. Throws when it can't be written, and then the file that was there is still there, whole
	const theBuffer = (Buffer.isBuffer (theData)) ? theData : Buffer.from (String (theData));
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
function setFileAside (thePath) { //a file that can't be read as what it should be: renamed, so what's written next doesn't replace it. Answers the new path, or undefined when it couldn't be renamed
	const pathAside = thePath + ".corrupt-" + new Date ().toISOString ().substr (0, 19).replace (/:/g, "-");
	try {
		fs.renameSync (thePath, pathAside);
		console.log ("Can't read " + thePath + ", so it was renamed " + pathTool.basename (pathAside) + " and the app starts without it.");
		return (pathAside);
		}
	catch (err) {
		console.log ("Can't read " + thePath + ", and can't rename it because " + err.message);
		return (undefined);
		}
	}
function readJsonFile (thePath, theDefault, flSetAside) { //flSetAside: a file that's there and isn't JSON is renamed, see setFileAside. Not for config.json, which is the reader's to mend
	var jsontext;
	try {
		jsontext = fs.readFileSync (thePath).toString ();
		}
	catch (err) { //no file, or one we aren't allowed to read
		return (theDefault);
		}
	try {
		return (JSON.parse (jsontext));
		}
	catch (err) {
		if (flSetAside === true) {
			setFileAside (thePath);
			}
		return (theDefault);
		}
	}
function writeJsonFile (thePath, jstruct) {
	try {
		fs.mkdirSync (pathTool.dirname (thePath), {recursive: true});
		writeFileAtomic (thePath, JSON.stringify (jstruct, undefined, "\t"));
		return (true);
		}
	catch (err) {
		console.log ("Can't write " + thePath + " because " + err.message);
		return (false);
		}
	}

function getPrefsFilePath () {
	return (pathTool.join (options.app.getPath ("userData"), fnamePrefs));
	}
function isPrefName (theName) { //a pref's key: a string, and not one of the names every object answers to
	return ((typeof theName === "string") && (theName.length > 0) && (["__proto__", "constructor", "prototype"].indexOf (theName) === -1));
	}
function isSiteName (theSite) { //what the shell keeps a site's prefs under: an address's origin, https://example.com, or file:// for the reader's own files; see getSiteKey in featureApi.js
	if (typeof theSite !== "string") {
		return (false);
		}
	try {
		const theUrl = new URL (theSite);
		return ((theSite === theUrl.origin) || (theSite === theUrl.protocol + "//"));
		}
	catch (err) {
		return (false);
		}
	}
function copyTable (theTable, isName) { //a table from prefs.json with no prototype, holding only what's named as it should be
	const theCopy = Object.create (null);
	if ((typeof theTable === "object") && (theTable !== null) && !Array.isArray (theTable)) {
		Object.keys (theTable).forEach (function (x) {
			if (isName (x)) {
				theCopy [x] = theTable [x];
				}
			});
		}
	return (theCopy);
	}
function readPrefs () {
	const jstruct = readJsonFile (getPrefsFilePath (), undefined, true);
	thePrefs = {prefs: Object.create (null), sites: Object.create (null)};
	if ((typeof jstruct === "object") && (jstruct !== null)) {
		thePrefs.prefs = copyTable (jstruct.prefs, isPrefName);
		thePrefs.sites = copyTable (jstruct.sites, isSiteName);
		Object.keys (thePrefs.sites).forEach (function (theSite) {
			thePrefs.sites [theSite] = copyTable (thePrefs.sites [theSite], isPrefName);
			});
		}
	}
function setPref (theKey, theValue, theSite) { //theSite: the site's origin, for a pref kept per site; undefined for the reader's own. A value of undefined takes the pref out. Answers false when it's refused

	/*  12/5/26 by CC -- NO PROTOTYPES. The key and the site come from
		the window, and they name places in tables. In an ordinary object
		the name __proto__ is the object every object inherits from, so a
		site of that name made the table to write in Object.prototype
		itself, and a pref set there turned up on every object in the app
		(a reviewer did it: setPref ("x", 42, "__proto__")). So the
		tables are made without a prototype, there's nothing to reach
		through them, and the three names are refused anyway, as is a
		site that isn't an origin.  */

	if (!isPrefName (theKey) || ((theSite !== undefined) && (theSite !== null) && !isSiteName (theSite))) {
		console.log ("setPref: can't set " + String (theKey) + ((typeof theSite === "string") ? " for " + theSite : "") + ", it isn't a name a pref can have.");
		return (false);
		}
	var theTable = thePrefs.prefs;
	if (typeof theSite === "string") {
		if (thePrefs.sites [theSite] === undefined) {
			thePrefs.sites [theSite] = Object.create (null);
			}
		theTable = thePrefs.sites [theSite];
		}
	if (theValue === undefined) {
		delete theTable [theKey];
		if ((typeof theSite === "string") && (Object.keys (theTable).length === 0)) {
			delete thePrefs.sites [theSite];
			}
		}
	else {
		theTable [theKey] = theValue;
		}
	return (true);
	}

/*  12/5/26 by CC -- PREFS.JSON, NOT AT EVERY TICK OF A SLIDER. A pref
	that's set is in memory at once, and the whole file is written. A
	slider being dragged sets its pref at every step, dozens a second
	(the Width and Line height sliders, a range in Preferences), and each
	was a write of the whole file; now that a write waits for the disk to
	have it, that's a drag that stutters. So: a pref set when nothing's
	been written for a moment is written right then, as before. One set
	sooner than that after a write waits for the moment to be up, and
	everything set meanwhile goes in the one write. Whoever asked is
	answered when the file has it (the window's bonbon.prefs.set is a
	promise for that), and what's waiting is written when the app
	quits.  */

const msBetweenPrefsWrites = 200;
var whenPrefsWritten = 0, timerPrefsWrite, prefsWaiters = [], flQuitting = false;

function writePrefsNow () { //answers true when the file has them
	clearTimeout (timerPrefsWrite);
	timerPrefsWrite = undefined;
	const flWritten = writeJsonFile (getPrefsFilePath (), thePrefs);
	whenPrefsWritten = Date.now ();
	const theWaiters = prefsWaiters;
	prefsWaiters = [];
	theWaiters.forEach (function (resolve) {
		resolve (flWritten);
		});
	return (flWritten);
	}
function savePrefs () { //true when they're written, a promise for that when the write is a moment off
	const ctMs = whenPrefsWritten + msBetweenPrefsWrites - Date.now ();
	if (flQuitting || ((timerPrefsWrite === undefined) && ((ctMs <= 0) || (ctMs > msBetweenPrefsWrites)))) { //the second test: the clock was set back
		return (writePrefsNow ());
		}
	if (timerPrefsWrite === undefined) {
		timerPrefsWrite = setTimeout (writePrefsNow, ctMs);
		}
	return (new Promise (function (resolve) {
		prefsWaiters.push (resolve);
		}));
	}
function prefsQuitting () { //the app is going: what's waiting is written, and from here on every set is written as it comes (the window's last words, windowWillClose, arrive after this)
	flQuitting = true;
	if (timerPrefsWrite !== undefined) {
		writePrefsNow ();
		}
	}
function setPrefAndSave (theKey, theValue, theSite) { //false when it's refused; otherwise true, or a promise for true, when it's in the file
	if (setPref (theKey, theValue, theSite) === false) {
		return (false);
		}
	return (savePrefs ());
	}

function setConfigValue (theKey, theValue) { //one of the values in config.json the Preferences panel shows: changed for this run, and in the file in the data folder, where everything else stays as the reader has it
	if (configKeysInPrefs.indexOf (theKey) === -1) {
		return (false);
		}
	options.config [theKey] = theValue;
	const pathConfig = pathTool.join (options.app.getPath ("userData"), "config.json");
	const jstruct = readJsonFile (pathConfig, undefined);
	if ((jstruct === undefined) || (jstruct === null)) { //a config.json that can't be read is the reader's to mend, not ours to write over
		console.log ("Can't save " + theKey + " in " + pathConfig + " because the file can't be read.");
		return (false);
		}
	jstruct [theKey] = theValue;
	return (writeJsonFile (pathConfig, jstruct));
	}

function getFeatureContext (theFeature) { //what a feature's main.js is called with
	const folderData = pathTool.join (options.app.getPath ("userData"), nameFeaturesFolder, theFeature.slug);
	function getDataPath (fname) { //a file in the feature's own folder in the data folder, and nowhere else
		if ((typeof fname !== "string") || (fname.length === 0) || (pathTool.basename (fname) !== fname)) {
			throw new Error ("The name of a feature's data file can't be a path: " + fname);
			}
		return (pathTool.join (folderData, fname));
		}
	return ({
		slug: theFeature.slug,
		app: options.app,
		config: options.config,
		pageRequests: options.pageRequests,
		getMainWindow: options.getMainWindow,
		folder: theFeature.folder, //the feature's folder in the app
		dataFolder: folderData, //its folder in the data folder, made when it first writes
		readJson: function (fname, theDefault) { //12/5/26 by CC -- a file that's there and isn't JSON is renamed first, so the feature's next writeJson doesn't replace it; see ALL OF A FILE OR NONE OF IT
			return (readJsonFile (getDataPath (fname), theDefault, true));
			},
		writeJson: function (fname, jstruct) {
			return (writeJsonFile (getDataPath (fname), jstruct));
			},
		writeFileAtomic: writeFileAtomic, //12/5/26 by CC -- (thePath, a Buffer or a string): any file of the feature's that isn't JSON, written whole or not at all; it throws as fs.writeFileSync does
		setFileAside: setFileAside, //12/5/26 by CC -- (thePath): a file of the feature's that can't be read as what it should be is renamed, not written over
		handle: function (theName, theFunction) { //the feature's renderer calls it with bonbon.invoke ("slug.theName", ...); what the function answers, or a promise for it, is what invoke's promise resolves to
			theHandlers [theFeature.slug + "." + theName] = theFunction;
			},
		send: function (theName, theData) { //to the feature's renderer, which hears it with bonbon.on ("slug.theName", function (theData) {...})
			options.sendCommand ("featureMessage", {name: theFeature.slug + "." + theName, data: theData});
			},
		getPref: function (theKey, theDefault) {
			return ((thePrefs.prefs [theKey] === undefined) ? theDefault : thePrefs.prefs [theKey]);
			},
		setPref: function (theKey, theValue) { //the shell is told, so prefs.onChange fires there; false when the key is one a pref can't have
			if (setPrefAndSave (theKey, theValue) === false) {
				return (false);
				}
			options.sendCommand ("prefChanged", {key: theKey, value: theValue});
			return (true);
			},
		onPageFetched: function (theFunction) { //theFunction (theUrl, theResult, {flAsItCame}) is called with every page the shell asks for, when the answer is in; see pageFetched
			pageCallbacks.push ({slug: theFeature.slug, fn: theFunction});
			},
		onWindowCreated: function (theFunction) { //main.js runs before there's a window; theFunction (theWindow) is called when there is
			windowCallbacks.push (theFunction);
			}
		});
	}

function startFeatures () { //run each feature's main.js; one that throws is reported and the app goes on without it
	theFeatures.forEach (function (theFeature) {
		if (theFeature.pathMain !== undefined) {
			try {
				const theFunction = require (theFeature.pathMain);
				if (typeof theFunction === "function") {
					theFunction (getFeatureContext (theFeature));
					}
				else {
					console.log ("The " + theFeature.slug + " feature's main.js doesn't export a function.");
					}
				}
			catch (err) {
				console.log ("Can't start the " + theFeature.slug + " feature's main.js because " + err.message);
				}
			}
		});
	}

function pageFetched (theUrl, theResult, flAsItCame, callback) { //main.js, when pageRequests has answered for a page the shell asked for; callback (theResult), the answer the shell gets

	/*  A feature's main.js sees every page as it arrives, and can put
		another answer in its place: context.onPageFetched. A feature
		that keeps pages for reading offline saves the ones that came
		(flOk true) and answers with its copy for one that didn't (flOk
		false). Each function is called in turn with the address asked
		for and the answer so far. What it returns, or what the promise
		it returns resolves to, is the new answer when it's an object
		with flOk; anything else leaves the answer as it was. One that
		throws is reported and passed over.  */

	var ix = 0;
	function doNext () {
		if (ix >= pageCallbacks.length) {
			callback (theResult);
			return;
			}
		const theCallback = pageCallbacks [ix++];
		function gotAnswer (theAnswer) {
			if ((typeof theAnswer === "object") && (theAnswer !== null) && (typeof theAnswer.flOk === "boolean")) {
				theResult = theAnswer;
				}
			doNext ();
			}
		function failed (err) {
			console.log ("The " + theCallback.slug + " feature's onPageFetched function failed: " + ((err && err.message) ? err.message : err));
			doNext ();
			}
		try {
			Promise.resolve (theCallback.fn (theUrl, theResult, {flAsItCame})).then (gotAnswer, failed);
			}
		catch (err) {
			failed (err);
			}
		}
	doNext ();
	}

function windowCreated (theWindow) {
	windowCallbacks.forEach (function (theFunction) {
		try {
			theFunction (theWindow);
			}
		catch (err) {
			console.log ("A feature's onWindowCreated function failed: " + err.message);
			}
		});
	}

/*  12/5/26 by CC -- THE MENUS, WITH EVERY FEATURE ON. A feature's command
	goes at the bottom of the menu it names, and the features load in the
	order of their folders' names. One at a time that was fine. All
	together the File menu ended with ten commands in a heap (Print, then
	Edit This Page, then All Highlights, then Save Page Offline), and the
	View menu had Bigger and Smaller under Forget This Site's Settings.

	So the menus that got crowded have a layout here: groups, in order,
	with a line between two groups. A command is named by the name it was
	registered with, one of the app's own items by its label; "*" is
	everything in the menu that isn't named, as it was (the History
	menu's pages). What a layout doesn't name still goes at the bottom
	under a line, so a new feature's command shows up without being
	listed here, and a name that isn't there is passed over. The menu a
	command is in is still the feature's to say; this is only the order.  */

const menuLayouts = {
	"File": [
		["New Tab", "Close Tab"],
		["browserKeys.openLocation", "Open local file..."],
		["editor.edit", "editor.newFile"],
		["library.savePage", "library.saveSite", "library.show"],
		["highlights.showAll", "highlights.openFolder"],
		["browserKeys.print", "browserKeys.savePdf"],
		["Open Data Folder"]
		],
	"View": [
		["Reload This Page"],
		["zoom.bigger", "zoom.smaller", "zoom.actualSize"],
		["focus-mode.toggle", "read-aloud.toggle"],
		["outline.toggle", "toc-tree.toggle"],
		["feeds.river"],
		["site-memory.forget"],
		["View Source", "Developer Tools"]
		],
	"History": [
		["*"],
		["library-search.open"],
		["backlinks.forget"]
		],
	"Feeds": [
		["feeds.subscribeHere", "feeds.subscribeTo"],
		["feeds.check", "feeds.markAllRead"],
		["feeds.import", "feeds.export"]
		]
	};

function arrangeMenu (theMenu, theLayout) { //12/5/26 by CC -- put a menu's items in the layout's groups, see menuLayouts
	const prefixFeature = "feature.";
	function getKey (item) { //what a layout calls the item
		if (item.type === "separator") {
			return (undefined);
			}
		return (((typeof item.id === "string") && item.id.startsWith (prefixFeature)) ? item.id.substring (prefixFeature.length) : item.label);
		}
	function isNamed (item) {
		const theKey = getKey (item);
		return ((theKey !== undefined) && theLayout.some (function (theGroup) {
			return (theGroup.indexOf (theKey) !== -1);
			}));
		}
	const theRest = []; //what the layout doesn't name, with the lines it had; no line first, last or twice
	theMenu.submenu.forEach (function (item) {
		if (item.type === "separator") {
			if ((theRest.length > 0) && (theRest [theRest.length - 1].type !== "separator")) {
				theRest.push (item);
				}
			}
		else if (!isNamed (item)) {
			theRest.push (item);
			}
		});
	if ((theRest.length > 0) && (theRest [theRest.length - 1].type === "separator")) {
		theRest.pop ();
		}
	var flRestPlaced = false;
	const theItems = [];
	function addGroup (theGroupItems) {
		if (theGroupItems.length > 0) {
			if (theItems.length > 0) {
				theItems.push ({type: "separator"});
				}
			theGroupItems.forEach (function (item) {
				theItems.push (item);
				});
			}
		}
	theLayout.forEach (function (theGroup) {
		var theGroupItems = [];
		theGroup.forEach (function (theKey) {
			if (theKey === "*") {
				flRestPlaced = true;
				theGroupItems = theGroupItems.concat (theRest);
				}
			else {
				theGroupItems = theGroupItems.concat (theMenu.submenu.filter (function (item) {
					return (getKey (item) === theKey);
					}));
				}
			});
		addGroup (theGroupItems);
		});
	if (!flRestPlaced) {
		addGroup (theRest);
		}
	theMenu.submenu = theItems;
	}

function addToMenu (theTemplate) { //the features' commands go in the menu bar: each at the bottom of the menu it named, under a line; a menu that isn't there is made, before Window
	const flSeparated = {};
	theCommands.forEach (function (theCommand) {
		if (theCommand.menu === undefined) {
			return;
			}
		var theMenu = theTemplate.find (function (item) {
			return (item.label === theCommand.menu);
			});
		if (theMenu === undefined) {
			theMenu = {label: theCommand.menu, submenu: []};
			theTemplate.splice (theTemplate.length - 1, 0, theMenu);
			flSeparated [theCommand.menu] = true; //a new menu starts with its first command, not a line
			}
		if (flSeparated [theCommand.menu] !== true) {
			flSeparated [theCommand.menu] = true;
			if (theMenu.submenu.length > 0) {
				theMenu.submenu.push ({type: "separator"});
				}
			}
		const theItem = {
			label: theCommand.label,
			id: "feature." + theCommand.name,
			click: function () {
				options.sendCommand ("featureCommand", theCommand.name);
				}
			};
		if (theCommand.accelerator !== undefined) {
			theItem.accelerator = theCommand.accelerator;
			}
		if (theCommand.type === "checkbox") {
			theItem.type = "checkbox";
			theItem.checked = theCommand.checked === true;
			}
		if (theCommand.enabled === false) {
			theItem.enabled = false;
			}
		theMenu.submenu.push (theItem);
		});
	if (theCommands.length > 0) { //12/5/26 by CC -- with no feature's command in them the menus are the app's own, as they were
		theTemplate.forEach (function (theMenu) {
			if (Object.prototype.hasOwnProperty.call (menuLayouts, theMenu.label) && Array.isArray (theMenu.submenu)) {
				arrangeMenu (theMenu, menuLayouts [theMenu.label]);
				}
			});
		}
	}

function setCommands (theList) { //from the shell, each time a feature registers a command or changes one's state
	theCommands = [];
	if (Array.isArray (theList)) {
		theList.forEach (function (item) {
			if ((item !== null) && (typeof item === "object") && (typeof item.name === "string") && (typeof item.label === "string")) {
				theCommands.push ({
					name: item.name,
					label: item.label,
					accelerator: (typeof item.accelerator === "string") ? item.accelerator : undefined,
					menu: (typeof item.menu === "string") ? item.menu : undefined,
					type: (item.type === "checkbox") ? "checkbox" : undefined,
					checked: item.checked === true,
					enabled: item.enabled !== false
					});
				}
			});
		}
	options.buildMenu ();
	}

function init (theOptions) {
	options = theOptions;
	options.app.on ("before-quit", prefsQuitting); //12/5/26 by CC -- see PREFS.JSON, NOT AT EVERY TICK OF A SLIDER
	options.app.on ("will-quit", prefsQuitting);
	readPrefs ();
	theFeatures = findFeatures ();
	startFeatures ();
	}

ipcMain.handle ("mdBrowser.getFeatures", function (event) { //for the shell, which adds a script and a link for each
	return (theFeatures.map (function (theFeature) {
		return ({slug: theFeature.slug, urlRenderer: theFeature.urlRenderer, urlStyle: theFeature.urlStyle});
		}));
	});

ipcMain.handle ("mdBrowser.getPrefs", function (event) {
	return (thePrefs);
	});

ipcMain.handle ("mdBrowser.setPref", function (event, theKey, theValue, theSite) {
	return (setPrefAndSave (theKey, theValue, (theSite === null) ? undefined : theSite)); //false when the key or the site isn't one a pref can have
	});

ipcMain.handle ("mdBrowser.setConfigValue", function (event, theKey, theValue) {
	return (setConfigValue (theKey, theValue));
	});

ipcMain.handle ("mdBrowser.setFeatureCommands", function (event, theList) {
	setCommands (theList);
	});

ipcMain.handle ("mdBrowser.featureInvoke", function (event, theChannel, ...theArgs) { //a feature's renderer calling its main.js. The channel is "slug.name", and only what a feature registered answers
	if ((typeof theChannel !== "string") || !Object.prototype.hasOwnProperty.call (theHandlers, theChannel)) {
		throw new Error ("No feature answers " + theChannel + ".");
		}
	return (theHandlers [theChannel] (...theArgs));
	});

exports.init = init;
exports.writeFileAtomic = writeFileAtomic; //12/5/26 by CC -- for main.js, whose own files (the tabs, the bookmarks, the history) are written the same way
exports.setFileAside = setFileAside;
exports.addToMenu = addToMenu;
exports.windowCreated = windowCreated;
exports.pageFetched = pageFetched;
