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
const pathTool = require ("path");
const urlTool = require ("url");

const nameFeaturesFolder = "features";
const fnamePrefs = "prefs.json";
const configKeysInPrefs = ["flBookmarksBar", "flCalendar", "flOpenPdfsInSystemViewer"]; //the values in config.json the Preferences panel can change, and no others

var options; //assigned by init: {app, config, pageRequests, getMainWindow, buildMenu, sendCommand}
var theFeatures = []; //[{slug, folder, urlRenderer, urlStyle, pathMain}], sorted by slug
var theHandlers = {}; //"slug.name" -> the function a feature's main.js registered with context.handle
var theCommands = []; //what the shell's features registered with addCommand: [{name, label, accelerator, menu, type, checked, enabled}]
var thePrefs = {prefs: {}, sites: {}}; //prefs.json: the reader's preferences, and the ones kept per site, by origin
var windowCallbacks = []; //what the features asked to be called with the window, when there is one

function isSlug (theName) { //a feature's name: lower case letters, digits and dashes, a letter first. A folder named any other way isn't a feature, so _notes or .git can sit in the folder
	return (/^[a-z][a-z0-9-]*$/.test (theName));
	}

function getFeaturesFolders () { //the app's, and then one more when a test names it, see FOR TESTING in main.js: BONBON_FEATURES_FOLDER is a folder of features made for the test
	const theFolders = [pathTool.join (__dirname, nameFeaturesFolder)];
	if ((process.env.BONBON_FEATURES_FOLDER !== undefined) && (process.env.BONBON_FEATURES_FOLDER.length > 0)) {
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

function readJsonFile (thePath, theDefault) {
	try {
		return (JSON.parse (fs.readFileSync (thePath).toString ()));
		}
	catch (err) {
		return (theDefault);
		}
	}
function writeJsonFile (thePath, jstruct) {
	try {
		fs.mkdirSync (pathTool.dirname (thePath), {recursive: true});
		fs.writeFileSync (thePath, JSON.stringify (jstruct, undefined, "\t"));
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
function readPrefs () {
	const jstruct = readJsonFile (getPrefsFilePath (), undefined);
	thePrefs = {prefs: {}, sites: {}};
	if ((jstruct !== undefined) && (jstruct !== null)) {
		if ((typeof jstruct.prefs === "object") && (jstruct.prefs !== null)) {
			thePrefs.prefs = jstruct.prefs;
			}
		if ((typeof jstruct.sites === "object") && (jstruct.sites !== null)) {
			thePrefs.sites = jstruct.sites;
			}
		}
	}
function setPref (theKey, theValue, theSite) { //theSite: the site's origin, for a pref kept per site; undefined for the reader's own. A value of undefined takes the pref out
	if (typeof theKey !== "string") {
		return;
		}
	var theTable = thePrefs.prefs;
	if (typeof theSite === "string") {
		if (thePrefs.sites [theSite] === undefined) {
			thePrefs.sites [theSite] = {};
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
	writeJsonFile (getPrefsFilePath (), thePrefs);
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
		readJson: function (fname, theDefault) {
			return (readJsonFile (getDataPath (fname), theDefault));
			},
		writeJson: function (fname, jstruct) {
			return (writeJsonFile (getDataPath (fname), jstruct));
			},
		handle: function (theName, theFunction) { //the feature's renderer calls it with bonbon.invoke ("slug.theName", ...); what the function answers, or a promise for it, is what invoke's promise resolves to
			theHandlers [theFeature.slug + "." + theName] = theFunction;
			},
		send: function (theName, theData) { //to the feature's renderer, which hears it with bonbon.on ("slug.theName", function (theData) {...})
			options.sendCommand ("featureMessage", {name: theFeature.slug + "." + theName, data: theData});
			},
		getPref: function (theKey, theDefault) {
			return ((thePrefs.prefs [theKey] === undefined) ? theDefault : thePrefs.prefs [theKey]);
			},
		setPref: function (theKey, theValue) { //the shell is told, so prefs.onChange fires there
			setPref (theKey, theValue);
			options.sendCommand ("prefChanged", {key: theKey, value: theValue});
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
	setPref (theKey, theValue, theSite);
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
exports.addToMenu = addToMenu;
exports.windowCreated = windowCreated;
