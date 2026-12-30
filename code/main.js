/*  main.js -- 10/9/26 by CC

	The Markdown browser's main process. One window, the shell page in it.
	The page asks for a URL through preload.js; this is where the request
	is made, where the charter's rules decide whether what came back is a
	page, and where the Markdown becomes HTML.  */

const {app, BrowserWindow, Menu, ipcMain, clipboard, shell, net, dialog} = require ("electron"); //11/21/26 by CC -- net, Electron's own network code, which the requests go through; see WHOSE CERTIFICATES in pageRequests.js
const fs = require ("fs");
const pathTool = require ("path");
const pageRequests = require ("./pageRequests.js"); //11/2/26 by CC -- the requests, the charter's rules about what counts as a page, favicons and the table of contents; they were in this file until the demo's server needed the same code
const pageHandlers = require ("./pageHandlers.js"); //11/19/26 by CC -- page handlers: a folder per file extension in the data folder, each with a handler.js that draws pages of that kind
/*  12/5/26 by CC -- ONLY THE SHELL ASKS. Everything the app does for a
	window it does when asked on a channel named mdBrowser.something, and
	the only page that may ask is the shell, index.html, in the top frame
	of the main window. Each handler is wrapped here, as it's registered,
	so a call from any other page or frame is refused before the handler
	sees it. Nothing but the shell should ever be in that frame, see NO
	NAVIGATION in createWindow; this is the second lock, for the day the
	first one fails. It comes before featureLoader.js is loaded, which
	registers handlers of its own.  */

const pathShell = pathTool.join (__dirname, "index.html");
const urlShell = require ("url").pathToFileURL (pathShell).href;

function isFromShell (event) {
	const theFrame = event.senderFrame; //null when the frame that asked is already gone
	if ((mainWindow === undefined) || (theFrame === null) || (theFrame === undefined)) {
		return (false);
		}
	if ((event.sender !== mainWindow.webContents) || (theFrame !== mainWindow.webContents.mainFrame)) {
		return (false);
		}
	try { //the two are compared as files, so it doesn't matter how each address spells a space or an accent in the path to the app
		return (pathTool.resolve (require ("url").fileURLToPath (theFrame.url.split ("#") [0].split ("?") [0])) === pathShell);
		}
	catch (err) { //not a file's address
		return (false);
		}
	}
const ipcHandle = ipcMain.handle.bind (ipcMain);
ipcMain.handle = function (theChannel, theFunction) {
	ipcHandle (theChannel, function (event, ...theArgs) {
		if (!isFromShell (event)) {
			throw new Error ("Only the shell can ask for " + theChannel + ".");
			}
		return (theFunction (event, ...theArgs));
		});
	};

const featureLoader = require ("./featureLoader.js"); //12/5/26 by CC -- features: a folder per feature in the app's features folder, found at startup; see docs/features.md

var config = {
	windowWidth: 1000,
	windowHeight: 800,
	maxRedirects: 10,
	urlHomePage: "https://www.et3.media/bonbon.md", //12/6/26 by CC -- this fork opens on its own page on ET3 Media's site, a Markdown file that says what BonBon is and what the fork adds; it was the copy in this repo's site folder, and before that dave.writersweb.org
	nameDefaultStylesheet: "arcade", //12/6/26 by CC -- this fork opens in Arcade, the neon stylesheet made for its home page; the reader changes it with the A, as ever
	maxHistoryMenuItems: 25, //10/12/26 by CC -- how many recently visited pages the History menu lists
	flBookmarksBar: true, //10/13/26 by CC -- the bookmarks bar under the address bar, Chrome's; the user can turn it off
	flLavenderLines: false, //11/7/26 by CC -- the dotted outlines on the chrome's parts and the page, the lining-up aid; off unless the user wants them (Dave, on a bug report: "especially visible on black backgrounds")
	urlHitCounterServer: "https://counters.scripting.com/hello", //11/19/26 by CC -- where the app says hello each time it starts
	urlForHitCounter: "https://github.com/scripting/bonBon", //11/19/26 by CC -- the address the app's hits are counted under, the repo's (Dave)
	extensionsForTypes: { //11/19/26 by CC -- PAGE HANDLERS: which handler gets a page whose address has no extension, from the type the server says it is; see pageHandlers.js
		"application/json": "json",
		"application/javascript": "js",
		"application/x-javascript": "js",
		"text/javascript": "js"
		},
	ctSecsHandlerTimeout: 5, //11/19/26 by CC -- how long a page handler has to answer before the page is shown without it
	flOpenPdfsInSystemViewer: false, //11/21/26 by CC -- a PDF shows in the tab, as it does in the historic browsers; true hands it to the system's PDF viewer instead (Dave; the name is his to approve, and he did). There's no UI for it yet, it's set in config.json in the data folder
	flCalendar: false //10/17/26 by CC -- the calendar beside the text when the site has a table of contents. 10/18: off by default and gone from the UI (Dave: "reader-hostile"); the code stays for when we come back to it
	};
var mainWindow; //assigned by createWindow

/*  12/5/26 by CC -- FOR TESTING. Two environment variables, so a test
	can run the app without touching the reader's own data folder or
	the network; see test/harness.js. BONBON_DATA_FOLDER is the data
	folder to use in place of the system's, a fresh temporary one for
	each test run. BONBON_HOME_URL is the home page, over what
	config.json says, the test's local server. Neither is set when a
	person runs the app, and then nothing here does anything. A third,
	BONBON_FEATURES_FOLDER, is read in featureLoader.js: a folder of
	features made for a test, loaded after the app's own.

	None of the three is heard by the packaged app, the one a reader
	installs (app.isPackaged): a variable in the environment that moves
	the data, changes the home page or loads code into the main process
	is a way for another program to take the app over, and only the
	tests, which run the app from its folder, have a use for them.  */

const flTestHooks = !app.isPackaged;

if (flTestHooks && (process.env.BONBON_DATA_FOLDER !== undefined) && (process.env.BONBON_DATA_FOLDER.length > 0)) {
	app.setPath ("userData", pathTool.resolve (process.env.BONBON_DATA_FOLDER)); //before the app is ready, so everything Electron keeps goes there too
	}

/*  12/5/26 by CC -- ONE COPY OF THE APP. Everything the app and its
	features remember is a whole file, read once at startup and written
	whole from memory. Two copies running on one data folder each write
	what they have, and the one that writes last wins: the library's
	index loses the other's pages, and one's clearing-out deletes page
	files the other still lists. Off the Mac that's easy to do, by
	starting the app twice or clicking a bon:// link, which starts it
	again. So the app asks the system for a lock, kept in the data folder
	(which is why this comes after BONBON_DATA_FOLDER above); a second
	copy doesn't get it, and quits before it has read or written
	anything. The first is told, with the second's command line: its
	window comes to the front, and a bon:// address on that line opens in
	a new tab, see BON:// LINKS. That's also how a bon:// link works on
	Windows and Linux at all, where open-url never fires.  */

const flOnlyCopy = app.requestSingleInstanceLock ();
if (!flOnlyCopy) {
	app.quit ();
	}

/*  12/6/26 by CC -- THE HOME PAGE WE USED TO SHIP. The data folder's
	config.json is the person's file, and Dave's app keeps its own in a
	folder of the same name. So someone who ran his BonBon, or an early
	build of this one, and then installs this edition still opens on the
	page that copy was seeded with, and never sees ours. A home page that
	is exactly one an earlier copy shipped wasn't chosen by anyone, so it
	moves to the current one, once, and the file is rewritten to say so.
	Any other address is the person's choice and is left alone.  */

const homePagesWeShipped = [
	"https://dave.writersweb.org/",
	"https://dave.writersweb.org/index.md",
	"https://raw.githubusercontent.com/etatton/BonBon/main/site/bonbon.md"
	];

function readConfig () { //10/16/26 by CC -- config.json lives in the data folder, the way Atlantis does it; the one in the app is the seed

	/*  The first run copies the app's config.json to the data folder.
		After that it's the person's file: new versions of the app never
		touch it. Open Data Folder in the File menu gets you there.  */
	
	const pathConfig = pathTool.join (app.getPath ("userData"), "config.json");
	if (!fs.existsSync (pathConfig)) {
		try {
			fs.mkdirSync (app.getPath ("userData"), {recursive: true});
			fs.copyFileSync (pathTool.join (__dirname, "config.json"), pathConfig);
			}
		catch (err) {
			console.log ("Can't copy config.json to the data folder because " + err.message);
			}
		}
	try {
		const jstruct = JSON.parse (fs.readFileSync (pathConfig).toString ());
		if (homePagesWeShipped.includes (jstruct.urlHomePage)) { //12/6/26 by CC -- see below
			jstruct.urlHomePage = config.urlHomePage;
			try {
				fs.writeFileSync (pathConfig, JSON.stringify (jstruct, undefined, "\t"));
				}
			catch (err) {
				console.log ("Can't update " + pathConfig + " because " + err.message);
				}
			}
		for (var x in jstruct) {
			config [x] = jstruct [x];
			}
		}
	catch (err) {
		console.log ("Can't read " + pathConfig + " because " + err.message);
		}
	if (flTestHooks && (process.env.BONBON_HOME_URL !== undefined) && (process.env.BONBON_HOME_URL.length > 0)) { //12/5/26 by CC -- a test's home page, see FOR TESTING above
		config.urlHomePage = process.env.BONBON_HOME_URL;
		}
	}

/*  10/27/26 by CC -- STYLESHEETS. The look of the page is the reader's,
	not the writer's: five stylesheets ship with the app (Newsprint, Reader,
	Classic, Mono, Book, designed with Claude in the browser, 10/27), and the
	reader picks one with the button in the address bar. They live in a
	stylesheets folder in the data folder, with the fonts they use, so a
	skilled user can edit them, add one or take one away (Dave). The first
	run copies the app's set there; after that only a file that's missing
	is copied, so an edited stylesheet is never overwritten and a new one
	in a new version of the app still arrives.  */

const nameStylesheetsFolder = "stylesheets";

function getStylesheetsFolder () {
	return (pathTool.join (app.getPath ("userData"), nameStylesheetsFolder));
	}

function seedStylesheets () { //copy any file the data folder's stylesheets folder doesn't have yet from the app's
	function copyMissing (folderFrom, folderTo) {
		fs.mkdirSync (folderTo, {recursive: true});
		fs.readdirSync (folderFrom, {withFileTypes: true}).forEach (function (theEntry) {
			const pathFrom = pathTool.join (folderFrom, theEntry.name), pathTo = pathTool.join (folderTo, theEntry.name);
			if (theEntry.isDirectory ()) {
				copyMissing (pathFrom, pathTo);
				}
			else {
				if (!fs.existsSync (pathTo)) {
					fs.copyFileSync (pathFrom, pathTo);
					}
				}
			});
		}
	try {
		const pathReader = pathTool.join (getStylesheetsFolder (), "reader.css"), pathBasic = pathTool.join (getStylesheetsFolder (), "basic.css"); //10/27/26 by CC -- Reader became Basic the day it shipped; a data folder from 0.6.23 has it under the old name, and would otherwise end up with both
		if (fs.existsSync (pathReader) && !fs.existsSync (pathBasic)) {
			fs.renameSync (pathReader, pathBasic);
			}
		copyMissing (pathTool.join (__dirname, nameStylesheetsFolder), getStylesheetsFolder ());
		}
	catch (err) {
		console.log ("Can't copy the stylesheets to the data folder because " + err.message);
		}
	}

function getStylesheets () { //the .css files in the folder, sorted by name: [{name, title, url}]; the shell links the one the reader chose
	const theList = [];
	try {
		fs.readdirSync (getStylesheetsFolder ()).sort ().forEach (function (fname) {
			if (fname.toLowerCase ().endsWith (".css") && (fname.charAt (0) !== ".")) {
				const theName = fname.substr (0, fname.length - ".css".length);
				theList.push ({
					name: theName,
					title: theName.charAt (0).toUpperCase () + theName.substr (1), //newsprint.css is Newsprint in the panel
					url: require ("url").pathToFileURL (pathTool.join (getStylesheetsFolder (), fname)).href
					});
				}
			});
		}
	catch (err) {
		console.log ("Can't list the stylesheets because " + err.message);
		}
	return (theList);
	}

/*  11/2/26 by CC -- The request, the charter's rules about what counts as
	a page, the conversion of a page to HTML, favicons and the table of
	contents are in pageRequests.js now, so the demo's server
	(demo/api/api.js) runs the same code this app does.  */

/*  10/12/26 by CC -- TABS. The shell keeps the tabs; the app does two
	things for them. It owns the menu, so Cmd-T and Cmd-W reach the shell as
	commands instead of Cmd-W closing the window, Electron's default. And it
	keeps tabs.json in the app's data folder, so the tabs come back on the
	next launch the way trigger's windows do.  */

const fnameTabs = "tabs.json";
const fnameUserCss = "userCss.css"; //10/15/26 by CC -- the last stylesheet fetched from urlUserCss

function getTabsFilePath () {
	return (pathTool.join (app.getPath ("userData"), fnameTabs));
	}

function readTabs () { //answers the saved tabs, or undefined when there are none
	try {
		return (JSON.parse (fs.readFileSync (getTabsFilePath ()).toString ()));
		}
	catch (err) {
		return (undefined);
		}
	}

function writeTabs (theState) {
	try {
		featureLoader.writeFileAtomic (getTabsFilePath (), JSON.stringify (theState, undefined, "\t")); //12/5/26 by CC -- whole or not at all, as the bookmarks and the history are below; see ALL OF A FILE OR NONE OF IT in featureLoader.js
		}
	catch (err) {
		console.log ("Can't save the tabs because " + err.message);
		}
	}

function sendCommand (theCommand, theParam) { //a menu command, to the shell
	if (mainWindow !== undefined) {
		mainWindow.webContents.send ("mdBrowser.command", theCommand, theParam);
		}
	}

/*  10/12/26 by CC -- BOOKMARKS. Dave's bookmarks menu, the one in all his
	apps: the bookmarks are an outline, bookmarks.opml in the app's data
	folder, and editing them means editing the outline. The shell owns the
	outline and the editing (see startBookmarks in index.js); the app keeps
	the file and builds the Bookmarks menu in the menu bar from the outline
	the shell sends. A headline with sub-heads is a submenu, a headline that
	is a single dash is a separator, anything else with a url is a bookmark.  */

const fnameBookmarks = "bookmarks.opml";
const maxMenuItemChars = 60;
var bookmarksOutline; //assigned by the shell, through setBookmarksMenu

function readBookmarks () { //answers the opml text, or undefined when there is no file yet
	try {
		return (fs.readFileSync (pathTool.join (app.getPath ("userData"), fnameBookmarks)).toString ());
		}
	catch (err) {
		return (undefined);
		}
	}

function writeBookmarks (opmltext) {
	try {
		featureLoader.writeFileAtomic (pathTool.join (app.getPath ("userData"), fnameBookmarks), opmltext); //12/5/26 by CC
		}
	catch (err) {
		console.log ("Can't save the bookmarks because " + err.message);
		}
	}

function getMenuItemLabel (theText) { //a headline can be any length, a menu item can't
	theText = theText.trim ();
	if (theText.length > maxMenuItemChars) {
		theText = theText.substr (0, maxMenuItemChars - 3) + "...";
		}
	return (theText);
	}

function getBookmarksMenuItems (theSubs) { //the menu items for one level of the outline
	const theItems = [];
	if (theSubs !== undefined) {
		theSubs.forEach (function (theNode) {
			const theText = (theNode.text === undefined) ? "" : theNode.text;
			if (theNode.subs !== undefined) {
				theItems.push ({label: getMenuItemLabel (theText), submenu: getBookmarksMenuItems (theNode.subs)});
				}
			else {
				if (theText.trim () === "-") {
					theItems.push ({type: "separator"});
					}
				else {
					if (theNode.url !== undefined) {
						theItems.push ({label: getMenuItemLabel (theText), click: function () {sendCommand ("openBookmark", theNode.url);}});
						}
					}
				}
			});
		}
	return (theItems);
	}

/*  10/12/26 by CC -- HISTORY. The pages visited, newest first, in the
	History menu, Chrome's layout: Home, Back and Forward at the top, then
	the recently visited pages. The shell keeps the list as pages load (see
	addToHistory in index.js); it's saved in history.json in the app's data
	folder and comes back on the next launch. How many the menu shows is
	maxHistoryMenuItems in config.json.  */

const fnameHistory = "history.json";
const fnameUrlHistory = "urlHistory.json", maxUrlHistory = 10000; //10/18/26 by CC -- every page visited, newest first, for the typeahead; a big local JSON file, Dave's choice
var recentPages = []; //assigned at startup from the file, then by the shell through saveHistory

function readHistory () { //answers the saved list, or an empty one
	try {
		const theList = JSON.parse (fs.readFileSync (pathTool.join (app.getPath ("userData"), fnameHistory)).toString ());
		if (Array.isArray (theList)) {
			return (theList);
			}
		}
	catch (err) {
		}
	return ([]);
	}

function writeHistory (theList) {
	try {
		featureLoader.writeFileAtomic (pathTool.join (app.getPath ("userData"), fnameHistory), JSON.stringify (theList, undefined, "\t")); //12/5/26 by CC
		}
	catch (err) {
		console.log ("Can't save the history because " + err.message);
		}
	}

function getHistoryMenuItems () {
	const theItems = [];
	recentPages.forEach (function (thePage, ix) {
		if (ix < config.maxHistoryMenuItems) {
			const theText = ((thePage.title === undefined) || (thePage.title === null) || (thePage.title.length === 0)) ? thePage.url : String (thePage.title); //12/30/26 by CC -- null and String: a history saved before the shell made every title text
			theItems.push ({label: getMenuItemLabel (theText), click: function () {sendCommand ("openUrl", thePage.url);}});
			}
		});
	return (theItems);
	}

function buildMenu () {
	const historyMenu = [
		{label: "Home", accelerator: "CmdOrCtrl+Shift+H", click: function () {sendCommand ("goHome");}},
		{label: "Back", accelerator: "CmdOrCtrl+[", click: function () {sendCommand ("goBack");}},
		{label: "Forward", accelerator: "CmdOrCtrl+]", click: function () {sendCommand ("goForward");}}
		];
	const historyItems = getHistoryMenuItems ();
	if (historyItems.length > 0) {
		historyMenu.push ({type: "separator"});
		historyItems.forEach (function (theItem) {
			historyMenu.push (theItem);
			});
		}
	const bookmarksMenu = [ //10/13/26 by CC -- the bookmarks go between the two commands, the way Dave's menu lays it out
		{label: "Add Bookmark...", accelerator: "CmdOrCtrl+D", click: function () {sendCommand ("addBookmark");}}
		];
	if ((bookmarksOutline !== undefined) && (bookmarksOutline.opml !== undefined)) {
		const theItems = getBookmarksMenuItems (bookmarksOutline.opml.body.subs);
		if (theItems.length > 0) {
			bookmarksMenu.push ({type: "separator"});
			theItems.forEach (function (theItem) {
				bookmarksMenu.push (theItem);
				});
			}
		}
	bookmarksMenu.push ({type: "separator"});
	bookmarksMenu.push ({label: "Edit Bookmarks...", click: function () {sendCommand ("editBookmarks");}});
	const theTemplate = [
		{
			label: app.name,
			submenu: [
				{role: "about"},
				{type: "separator"},
				{label: "Preferences...", accelerator: "CmdOrCtrl+,", click: function () {sendCommand ("preferences");}}, //12/5/26 by CC -- the panel is the shell's, see featureApi.js
				{type: "separator"},
				{role: "quit"}
				]
			},
		{
			label: "File",
			submenu: [
				{label: "New Tab", accelerator: "CmdOrCtrl+T", click: function () {sendCommand ("newTab");}},
				{label: "Close Tab", accelerator: "CmdOrCtrl+W", click: function () {sendCommand ("closeTab");}},
				{type: "separator"},
				{label: "Open local file...", click: openLocalFileCommand}, //no key, Dave 11/28/26: "open local file should not be cmd-o"; 11/27/26 by CC -- Dave: "add a command to the File menu, before Open data file with a separator, name of command Open local file..."
				{type: "separator"},
				{label: "Open Data Folder", click: function () {shell.openPath (app.getPath ("userData"));}} //10/16/26 by CC -- where config.json, tabs, bookmarks and history live
				]
			},
		{
			label: "Edit",
			submenu: [
				{role: "undo"},
				{role: "redo"},
				{type: "separator"},
				{role: "cut"},
				{role: "copy"},
				{role: "paste"},
				{role: "pasteAndMatchStyle"},
				{role: "delete"},
				{role: "selectAll"},
				{type: "separator"},
				{label: "Find...", accelerator: "CmdOrCtrl+F", click: function () {sendCommand ("find");}}, //10/12/26 by CC -- FIND IN PAGE, Chrome's keystrokes
				{label: "Find Next", accelerator: "CmdOrCtrl+G", click: function () {sendCommand ("findNext");}},
				{label: "Find Previous", accelerator: "CmdOrCtrl+Shift+G", click: function () {sendCommand ("findPrevious");}}
				]
			},
		{
			label: "View", //10/13/26 by CC -- VIEW SOURCE AND INSPECT, Chrome's keystrokes
			submenu: [
				{label: "Reload This Page", accelerator: "CmdOrCtrl+R", click: function () {sendCommand ("reload");}},
				{type: "separator"},
				{label: "View Source", accelerator: "CmdOrCtrl+Alt+U", click: function () {sendCommand ("viewSource");}},
				{label: "Developer Tools", accelerator: "CmdOrCtrl+Alt+I", click: function () {if (mainWindow !== undefined) {mainWindow.webContents.toggleDevTools ();}}}
				]
			},
		{
			label: "History",
			submenu: historyMenu
			},
		{
			label: "Bookmarks",
			submenu: bookmarksMenu
			},
		(process.platform === "darwin") ? {role: "windowMenu"} : {label: "Window", submenu: [{role: "minimize"}, {role: "zoom"}]} //11/21/26 by CC -- CTRL+W OFF THE MAC (issue 3, John Evdemon, who found the cause and tested the cure on Windows 11): there Electron's Window menu has a Close item with the same key as Close Tab, and Close won, so Ctrl+W closed the whole window. The Mac's Window menu has no such item and stays as it was
		];
	featureLoader.addToMenu (theTemplate); //12/5/26 by CC -- the commands the features registered, each in the menu it named
	Menu.setApplicationMenu (Menu.buildFromTemplate (theTemplate));
	}

/*  12/5/26 by CC -- NO NAVIGATION. The main window holds one page for
	as long as it's open, the shell, and the shell is what has the bridge
	to the app (preload.js). A page is drawn inside the shell; the window
	never goes to it. But nothing said so: a link the shell hadn't wired
	(a feature draws one in a panel and forgets bonbon.wireLinks), or an
	address dropped on the chrome, took the whole window to that address,
	and the page that arrived had the bridge. Now the window can't leave.
	A navigation in the top frame is stopped, whatever asked for it, and
	the address is handed to the shell to open the way a clicked link
	opens, so the forgotten link still works. A new window is never made;
	the address opens in a tab behind this one, a cmd-click's place. A
	frame inside the shell may only be the PDF viewer's: the blob the
	shell made for a PDF, and Chromium's own viewer inside it.

	One navigation is the browser's to finish: the Download link on the
	page for a file that isn't a page (getDownloadHtml in index.js). Its
	address is one the app just fetched and found to be a file, so it's
	remembered here, and a navigation to it becomes a download.  */

const idPdfViewerExtension = "mhjfbmdgcfjbbpaeojofohoefgiehjai"; //Chromium's PDF viewer
var urlsOfFiles = new Set (); //the addresses getPage found to be files to download, this run

function isShellAddress (theUrl) { //http, https or a local file: what a tab can be asked to open
	return ((typeof theUrl === "string") && /^(https?|file):/i.test (theUrl));
	}
function isPdfFrameAddress (theUrl) {
	return ((theUrl === "about:blank") || (theUrl.indexOf ("blob:file://") === 0) || (theUrl.indexOf ("chrome-extension://" + idPdfViewerExtension + "/") === 0));
	}
function lockNavigation (theWebContents, flShell) { //flShell: the main window, whose stopped navigations go to the shell; any other window's are just stopped
	theWebContents.on ("will-frame-navigate", function (event) { //every frame, the top one included
		if (!event.isMainFrame) {
			if (!(flShell && isPdfFrameAddress (event.url))) {
				event.preventDefault ();
				}
			return;
			}
		event.preventDefault ();
		if (flShell) {
			if (urlsOfFiles.has (event.url)) {
				theWebContents.downloadURL (event.url);
				}
			else if (isShellAddress (event.url) && (event.url.split ("#") [0] !== urlShell)) {
				sendCommand ("followLink", event.url);
				}
			}
		});
	theWebContents.setWindowOpenHandler (function (theDetails) {
		if (flShell && isShellAddress (theDetails.url)) {
			sendCommand ("openUrlInNewTab", theDetails.url);
			}
		return ({action: "deny"});
		});
	}

function createWindow () {
	const theOptions = {
		width: config.windowWidth,
		height: config.windowHeight,
		titleBarStyle: "hiddenInset", //10/12/26 by CC -- TABS IN THE TITLE BAR, Chrome's layout: the shell draws the tab strip where the title bar was, the address bar below it; the traffic lights stay, inset at the left of the strip
		trafficLightPosition: {x: 14, y: 13},
		webPreferences: {
			preload: pathTool.join (__dirname, "preload.js"),
			sandbox: true, //12/5/26 by CC -- LOCKED DOWN, AND SAID SO. The shell's page runs in Chromium's sandbox, in a world apart from preload.js, with no Node in it, in its workers or its frames, and no webview tag. All of these were Electron's defaults already; they're spelled out so a new version of the engine can't change them under us, and so a reader of this file can see them. preload.js needs only contextBridge and ipcRenderer, which the sandbox allows
			contextIsolation: true,
			nodeIntegration: false,
			nodeIntegrationInWorker: false,
			nodeIntegrationInSubFrames: false,
			webSecurity: true,
			allowRunningInsecureContent: false,
			webviewTag: false,
			plugins: true //11/21/26 by CC -- Chromium's PDF viewer, for a PDF shown in a tab
			}
		};
	if (process.platform === "linux") { //11/14/26 by CC -- THE ICON ON LINUX. On the Mac the icon is part of the app's package; on Linux the window has to be told, or the taskbar shows a generic one (Dave: "add it")
		theOptions.icon = pathTool.join (__dirname, "bonbon.png");
		}
	mainWindow = new BrowserWindow (theOptions);
	lockNavigation (mainWindow.webContents, true); //12/5/26 by CC
	mainWindow.loadFile ("index.html");
	mainWindow.on ("closed", function () {
		mainWindow = undefined;
		pageHandlers.closeHandlerWindow (); //11/19/26 by CC -- the window the handlers run in is hidden, and would keep the app from quitting
		});
	}

ipcMain.handle ("mdBrowser.getConfig", function (event) {
	return (config);
	});

ipcMain.handle ("mdBrowser.getVersion", function (event) { //10/13/26 by CC -- for the corner of the window
	return (app.getVersion ());
	});

ipcMain.handle ("mdBrowser.getUrlHistory", function (event) { //10/18/26 by CC
	try {
		return (JSON.parse (fs.readFileSync (pathTool.join (app.getPath ("userData"), fnameUrlHistory)).toString ()));
		}
	catch (err) {
		return ([]);
		}
	});

ipcMain.handle ("mdBrowser.saveUrlHistory", function (event, theList) { //10/18/26 by CC
	if (Array.isArray (theList)) {
		featureLoader.writeFileAtomic (pathTool.join (app.getPath ("userData"), fnameUrlHistory), JSON.stringify (theList.slice (0, maxUrlHistory), undefined, "\t")); //12/5/26 by CC
		}
	});

ipcMain.handle ("mdBrowser.toggleDevTools", function (event) { //10/19/26 by CC
	if (mainWindow !== undefined) {
		mainWindow.webContents.toggleDevTools ();
		}
	});

ipcMain.handle ("mdBrowser.openDataFolder", function (event) { //10/16/26 by CC
	shell.openPath (app.getPath ("userData"));
	});

ipcMain.handle ("mdBrowser.openSourceWindow", function (event, theUrl, theSource) { //10/16/26 by CC -- View Source in its own window: the text as it came, nothing else
	function encodeHtml (theString) {
		return (theString.replace (/&/g, "&amp;").replace (/</g, "&lt;").replace (/>/g, "&gt;"));
		}
	const htmltext = "<!DOCTYPE html><html><head><meta charset=\"utf-8\"><title>" + encodeHtml ("view-source:" + theUrl) + "</title><style>body {margin: 0; padding: 20px 24px; font-family: Menlo, Monaco, monospace; font-size: 13px; line-height: 1.5; color: #222;} pre {margin: 0; white-space: pre-wrap; word-break: break-word;}</style></head><body><pre>" + encodeHtml (theSource) + "</pre></body></html>";
	const sourceWindow = new BrowserWindow ({
		width: 800,
		height: 700,
		title: "view-source:" + theUrl,
		webPreferences: { //12/5/26 by CC -- every one of them said, see LOCKED DOWN in createWindow; this window has no preload script, so the page in it can't ask the app for anything
			sandbox: true,
			contextIsolation: true,
			nodeIntegration: false,
			nodeIntegrationInWorker: false,
			nodeIntegrationInSubFrames: false,
			webSecurity: true,
			allowRunningInsecureContent: false,
			webviewTag: false
			}
		});
	lockNavigation (sourceWindow.webContents, false); //12/5/26 by CC -- it shows text and goes nowhere
	sourceWindow.loadURL ("data:text/html;charset=utf-8," + encodeURIComponent (htmltext));
	});

ipcMain.handle ("mdBrowser.getToc", function (event, theUrl) { //10/17/26 by CC -- the site's table of contents, an OPML outline at a well-known address (Dave, 10/17); the shell parses it. 11/2/26: the request and its once-per-run cache are in pageRequests.js
	return (new Promise (function (resolve) {
		pageRequests.getToc (theUrl, resolve);
		}));
	});

ipcMain.handle ("mdBrowser.isMarkdownUrl", function (event, theUrl) { //10/16/26 by CC -- does this address serve a Markdown page? For the author's link, which is only a link when it points at one (Dave, 10/16). 11/2/26: in pageRequests.js
	return (new Promise (function (resolve) {
		pageRequests.isMarkdownUrl (theUrl, resolve);
		}));
	});

ipcMain.handle ("mdBrowser.getUrlStatus", function (event, theUrl) { //11/10/26 by CC -- is there something at this address, and which file does the server say it sent; for the arrows that come from a site's table of contents, see getTocNeighbors in index.js
	return (new Promise (function (resolve) {
		pageRequests.getUrlStatus (theUrl, resolve);
		}));
	});

ipcMain.handle ("mdBrowser.getUserCss", function (event) { //10/15/26 by CC -- the reader's own stylesheet, urlUserCss in config.json, applied after everything else

	/*  Fetched fresh on every launch and reload, so the reader can iterate
		on it. Cached in the data folder, so when the URL is unreachable
		the app looks the way it did last time rather than unstyled. An
		empty or missing URL means no user CSS, and clears the cache.  */
	
	const cachePath = pathTool.join (app.getPath ("userData"), fnameUserCss);
	function getCachedCss () {
		try {
			return (fs.readFileSync (cachePath).toString ());
			}
		catch (err) {
			return ("");
			}
		}
	return (new Promise (function (resolve) {
		if ((config.urlUserCss === undefined) || (config.urlUserCss.length === 0)) {
			try {
				fs.unlinkSync (cachePath);
				}
			catch (err) {
				}
			resolve ("");
			}
		else {
			pageRequests.httpGet (config.urlUserCss, 0, function (err, theResponse) {
				if (err || (theResponse.status !== 200)) {
					console.log ("getUserCss: can't get " + config.urlUserCss + ", using the cached copy. " + ((err) ? err.message : "Status " + theResponse.status + "."));
					resolve (getCachedCss ());
					}
				else {
					const csstext = theResponse.body.toString ();
					fs.writeFileSync (cachePath, csstext);
					resolve (csstext);
					}
				});
			}
		}));
	});

ipcMain.handle ("mdBrowser.getStylesheets", function (event) { //10/27/26 by CC
	return (getStylesheets ());
	});

ipcMain.handle ("mdBrowser.getTabs", function (event) {
	return (readTabs ());
	});

ipcMain.handle ("mdBrowser.saveTabs", function (event, theState) {
	writeTabs (theState);
	});

ipcMain.handle ("mdBrowser.getBookmarks", function (event) {
	return (readBookmarks ());
	});

ipcMain.handle ("mdBrowser.saveBookmarks", function (event, opmltext, theOutline) {
	writeBookmarks (opmltext);
	bookmarksOutline = theOutline;
	buildMenu ();
	});

ipcMain.handle ("mdBrowser.setBookmarksMenu", function (event, theOutline) {
	bookmarksOutline = theOutline;
	buildMenu ();
	});

ipcMain.handle ("mdBrowser.getHistory", function (event) {
	return (recentPages);
	});

ipcMain.handle ("mdBrowser.saveHistory", function (event, theList) {
	recentPages = theList;
	writeHistory (theList);
	buildMenu ();
	});

/*  10/13/26 by CC -- the right-click menu, Chrome's: on a link, open it in
	a new tab or copy its address; anywhere, View Page Source and Inspect,
	which opens the developer tools on the element under the pointer.  */

ipcMain.handle ("mdBrowser.showContextMenu", function (event, theParams) {
	const theTemplate = [];
	if (theParams.linkUrl !== undefined) {
		theTemplate.push ({label: "Open Link in New Tab", click: function () {sendCommand ("openUrlInNewTab", theParams.linkUrl);}});
		theTemplate.push ({label: "Copy Link Address", click: function () {setClipboardText (theParams.linkUrl);}});
		theTemplate.push ({type: "separator"});
		}
	theTemplate.push ({label: "View Page Source", click: function () {sendCommand ("viewSource");}});
	theTemplate.push ({label: "Inspect", click: function () {if (mainWindow !== undefined) {mainWindow.webContents.inspectElement (theParams.x, theParams.y);}}});
	Menu.buildFromTemplate (theTemplate).popup ({window: mainWindow});
	});

/*  11/27/26 by CC -- the right-click menu in the address bar (issue 23,
	gorf2000; Dave: "i expect right click to get a menu"). Chrome's: Cut,
	Copy, Paste, Paste and Go, Select All.  */

function getClipboardText () { //12/5/26 by CC -- THE CLIPBOARD ANSWERS LATER. In Electron 44 clipboard.readText stopped answering with the text and started answering with a promise for it, the web's way; before that it's the text itself. Promise.resolve takes either. Answers a promise for the text, "" when it can't be read
	try {
		return (Promise.resolve (clipboard.readText ()).then (function (theText) {
			return ((typeof theText === "string") ? theText : "");
			}, function (err) {
				return ("");
				}));
		}
	catch (err) {
		return (Promise.resolve (""));
		}
	}
function setClipboardText (theText) { //12/5/26 by CC -- and writeText answers with a promise too; when the text can't be put there the console says why
	try {
		Promise.resolve (clipboard.writeText (theText)).catch (function (err) {
			console.log ("Can't put the text on the clipboard because " + err.message);
			});
		}
	catch (err) {
		console.log ("Can't put the text on the clipboard because " + err.message);
		}
	}

ipcMain.handle ("mdBrowser.showAddressMenu", function (event) {
	return (getClipboardText ().then (function (theText) { //12/5/26 by CC -- the menu is built when the clipboard has answered
		const theClipboardText = theText.trim ();
		const theTemplate = [
			{role: "cut"},
			{role: "copy"},
			{role: "paste"},
			{label: "Paste and Go", enabled: theClipboardText.length > 0, click: function () {sendCommand ("openUrl", theClipboardText);}},
			{type: "separator"},
			{role: "selectAll"}
			];
		if (mainWindow !== undefined) {
			Menu.buildFromTemplate (theTemplate).popup ({window: mainWindow});
			}
		}));
	});

/*  11/27/26 by CC -- OPEN LOCAL FILE. The system's file dialog; the file
	chosen opens in a tab, by its file: address. The reading is done in
	pageRequests.js, see LOCAL FILES there.  */

var folderLastOpened; //12/5/26 by CC -- where Open local file... starts, for this run of the app; assigned when a file is chosen

function openLocalFileCommand () {
	if (mainWindow === undefined) {
		return;
		}
	dialog.showOpenDialog (mainWindow, {
		title: "Open local file",
		defaultPath: folderLastOpened, //12/5/26 by CC -- the folder the last file came from. The system's dialog used to remember that itself; since Electron 43 a dialog that isn't told where to start starts in Downloads every time. Undefined the first time, and then that's where it starts
		properties: ["openFile"],
		filters: [
			{name: "Markdown", extensions: ["md", "markdown"]},
			{name: "All Files", extensions: ["*"]}
			]
		}).then (function (theResult) {
			if (!theResult.canceled && (theResult.filePaths.length > 0)) {
				folderLastOpened = pathTool.dirname (theResult.filePaths [0]); //12/5/26 by CC
				sendCommand ("openFile", require ("url").pathToFileURL (theResult.filePaths [0]).href);
				}
			});
	}

ipcMain.handle ("mdBrowser.getFavicon", function (event, theUrl) {
	return (new Promise (function (resolve) {
		pageRequests.getFavicon (theUrl, resolve);
		}));
	});

/*  11/21/26 by CC -- PDFS. A link to a PDF used to get the page that
	offers a download (issue 9, Joseph Fieber). Dave: do what the
	historic browsers do, show it in the tab, and have a pref that hands
	it to the system's PDF viewer instead, flOpenPdfsInSystemViewer in
	config.json. With the pref on, the PDF is saved in a BonBon folder
	in the system's temporary folder and opened from there, and the
	shell is told it was opened outside, so the tab stays on the page
	it had, the way it does when a link opens in the historic browser.  */

function openPdfInSystemViewer (theResult, callback) { //callback (err)
	var theName = "document.pdf";
	try {
		const thePath = decodeURIComponent (new URL (theResult.url).pathname);
		const theLast = thePath.substr (thePath.lastIndexOf ("/") + 1).replace (/[^A-Za-z0-9._ -]/g, "");
		if (theLast.length > 0) {
			theName = (theLast.toLowerCase ().endsWith (".pdf")) ? theLast : theLast + ".pdf";
			}
		}
	catch (err) {
		}
	const theFolder = pathTool.join (app.getPath ("temp"), "BonBon"), theFile = pathTool.join (theFolder, theName);
	try {
		fs.mkdirSync (theFolder, {recursive: true});
		fs.writeFileSync (theFile, Buffer.from (theResult.pdfData.substr (theResult.pdfData.indexOf (",") + 1), "base64"));
		}
	catch (err) {
		callback ({message: "Can't open " + theResult.url + " in the system's PDF viewer because the file couldn't be saved: " + err.message});
		return;
		}
	shell.openPath (theFile).then (function (theError) { //answers "" when it opened
		if (theError.length > 0) {
			callback ({message: "Can't open " + theResult.url + " in the system's PDF viewer because " + theError + "."});
			}
		else {
			callback (undefined);
			}
		});
	}

ipcMain.handle ("mdBrowser.getPage", function (event, theUrl, flAsItCame) { //11/21/26: flAsItCame, for View Source, see getPage in pageRequests.js
	return (new Promise (function (resolve) {
		pageRequests.getPage (theUrl, function (theFetched) {
			featureLoader.pageFetched (theUrl, theFetched, flAsItCame === true, function (theResult) { //12/5/26 by CC -- the features' main.js see the answer first, and one can put another in its place, a page it kept for reading offline say; see pageFetched in featureLoader.js
				if (theResult.flOk && (theResult.kind === "file")) { //12/5/26 by CC -- its Download link is a navigation the window is allowed, see NO NAVIGATION
					urlsOfFiles.add (theResult.url);
					}
				if (theResult.flOk && (theResult.kind === "pdf") && config.flOpenPdfsInSystemViewer && (flAsItCame !== true)) { //11/21/26 by CC
					openPdfInSystemViewer (theResult, function (err) {
						if (err) {
							resolve ({flOk: false, url: theResult.url, status: 0, message: err.message});
							}
						else {
							resolve ({flOk: true, kind: "openedOutside", url: theResult.url});
							}
						});
					}
				else {
					pageHandlers.handlePage (theUrl, theResult, resolve); //11/19/26 by CC -- a page that isn't Markdown goes to its handler, if there's one for its extension
					}
				});
			}, flAsItCame === true);
		}));
	});

ipcMain.handle ("mdBrowser.openInBrowser", function (event, theUrl) { //11/12/26 by CC -- a link to an HTML page opens in the reader's default browser (Dave); web addresses only
	if ((typeof theUrl === "string") && ((theUrl.indexOf ("http://") === 0) || (theUrl.indexOf ("https://") === 0))) {
		shell.openExternal (theUrl);
		}
	});

function moveDataFromOldName () { //10/13/26 by CC -- the app was Markdown Browser, then BonBon Browser, on 10/13/26; its data folder was named for it

	/*  Electron names the data folder after the app. Each time the name
		changed the folder moved, and the tabs, bookmarks and history would
		have been left behind. The first time the new folder is empty, the
		three files come over from the newest old folder that has them.  */
	
	const newFolder = app.getPath ("userData");
	if (!fs.existsSync (pathTool.join (newFolder, fnameTabs))) {
		var flCopied = false;
		["BonBon Browser", "Markdown Browser"].forEach (function (oldName) {
			const oldFolder = pathTool.join (pathTool.dirname (newFolder), oldName);
			if (!flCopied && fs.existsSync (pathTool.join (oldFolder, fnameTabs))) {
				[fnameTabs, fnameBookmarks, fnameHistory].forEach (function (fname) {
					try {
						fs.copyFileSync (pathTool.join (oldFolder, fname), pathTool.join (newFolder, fname));
						}
					catch (err) {
						}
					});
				flCopied = true;
				}
			});
		}
	}

/*  10/18/26 by CC -- BON:// LINKS. A link like bon://dave.writersweb.org/index.md,
	clicked in Chrome or anywhere else, opens that page in BonBon, in a new
	tab, the way Chrome opens a link another app hands it (Dave). The app
	registers itself with the Mac for the scheme; the packaged app also
	declares it in its Info.plist (electron-packager's --protocol). The
	bon:// becomes http://, and the site redirects to https if it wants
	to. A link that arrives before the window exists waits for it.  */

var urlsWaitingToOpen = []; //bon:// links that arrived before the shell was ready

function openBonUrl (theUrl) {
	const pageUrl = "http://" + theUrl.substr ("bon://".length);
	if ((mainWindow === undefined) || mainWindow.webContents.isLoading ()) {
		urlsWaitingToOpen.push (pageUrl);
		}
	else {
		mainWindow.webContents.send ("mdBrowser.command", "openUrlInNewTab", pageUrl);
		mainWindow.show ();
		mainWindow.focus ();
		}
	}
function openBonUrlsIn (theArgs) { //12/5/26 by CC -- off the Mac a bon:// link arrives on the command line, this copy's when the link started the app, or a second copy's, see ONE COPY OF THE APP. Nothing else on the line is looked at
	if (Array.isArray (theArgs)) {
		theArgs.forEach (function (theArg) {
			if ((typeof theArg === "string") && (theArg.toLowerCase ().indexOf ("bon://") === 0) && (theArg.length > "bon://".length)) {
				openBonUrl (theArg);
				}
			});
		}
	}
if (flOnlyCopy) {
	app.setAsDefaultProtocolClient ("bon");
	}
app.on ("open-url", function (event, theUrl) {
	event.preventDefault ();
	openBonUrl (theUrl);
	});
app.on ("second-instance", function (event, theArgs) { //12/5/26 by CC -- the app was started again: that copy has quit, and this one comes forward with what it was asked to open
	if (mainWindow !== undefined) {
		if (mainWindow.isMinimized ()) {
			mainWindow.restore ();
			}
		mainWindow.show ();
		mainWindow.focus ();
		}
	openBonUrlsIn (theArgs);
	});

app.whenReady ().then (function () {
	if (!flOnlyCopy) { //12/5/26 by CC -- the second copy: it's on its way out, and touches nothing
		return;
		}
	openBonUrlsIn (process.argv.slice (1));
	readConfig ();
	pageRequests.init ({maxRedirects: config.maxRedirects, userAgent: "Markdown Browser/" + app.getVersion (), electronNet: net, flLocalFiles: true}); //11/2/26 by CC -- what the requests need from the app; the demo's server sets its own
	moveDataFromOldName ();
	seedStylesheets (); //10/27/26 by CC
	pageHandlers.init ({extensionsForTypes: config.extensionsForTypes, ctSecsHandlerTimeout: config.ctSecsHandlerTimeout}); //11/19/26 by CC
	pageHandlers.seedHandlers ();
	featureLoader.init ({app, config, pageRequests, buildMenu, sendCommand, getMainWindow: function () {return (mainWindow);}}); //12/5/26 by CC -- finds the features and runs each one's main.js
	recentPages = readHistory ();
	buildMenu ();
	createWindow ();
	featureLoader.windowCreated (mainWindow); //12/5/26 by CC
	mainWindow.webContents.on ("did-finish-load", function () { //a bon:// link that arrived early
		urlsWaitingToOpen.forEach (function (pageUrl) {
			openBonUrl ("bon://" + pageUrl.substr ("http://".length));
			});
		urlsWaitingToOpen = [];
		});
	});

app.on ("window-all-closed", function () {
	app.quit ();
	});
