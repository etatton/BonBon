/*  allFeatures.js -- 12/5/26 by CC

	WITH EVERY FEATURE ON. Each feature has a test of its own, which sees
	it working alone. This one looks for what only shows when they're all
	in the window together: two commands on one key, a menu that became
	a heap, an address bar with no room for the address, one key that
	two features both act on, a length one feature scales that another
	measures by.

	What's here is what the whole-app pass of 12/5/26 found broken, each
	kept fixed, and what it measured and found sound, each kept so:

	1. the app starts and asks the network for nothing the reader
	   didn't ask for, but one small file (the feeds feature looking for
	   the site's feed);
	2. no two commands in the menu bar have the same key, and none has a
	   key that belongs to the text or to the system;
	3. the File, View and Feeds menus are in groups, and the three-dots
	   menu hasn't grown past what fits;
	4. at 1000 and at 700 pixels wide the address bar is one row and the
	   address has room;
	5. the sidebar's switches, with five panels on, are five different
	   pictures in one row;
	6. Preferences has every section, General first, and scrolls;
	7. at 150% a row of the Outline puts its heading under the chrome,
	   not most of a screen short of it, and the place in the page is
	   kept (zoom, outline, reading position);
	8. in focus mode an Escape that closed something else doesn't leave
	   focus mode too (the library, the search palette, Preferences, a
	   link's preview, the reading aloud); the next one does;
	9. the arrow keys don't turn the page behind Preferences, the
	   library, the search palette, the page handlers or the editor;
	10. a highlight, the find bar's marks and the block being read aloud
	   are all painted at once, and the page's text is what it was;
	11. Cmd-S in the editor saves the file, and on a file the menu's
	   Save Page Offline, which has that key, is off;
	12. fifty pages loaded in one tab leave no more listeners and no
	   more elements in the window than there were.  */

const fs = require ("fs");
const os = require ("os");
const pathTool = require ("path");
const urlTool = require ("url");
const harness = require ("./harness.js");

const folderShots = (process.env.BONBON_TEST_SHOTS === undefined) ? pathTool.join (__dirname, "output") : process.env.BONBON_TEST_SHOTS;

const keysOfTheTextAndSystem = [ //what no command of ours may take: the keys that edit and move in text (the Edit menu's own items have theirs by role), and the ones each system keeps
	"cmdorctrl+a", "cmdorctrl+c", "cmdorctrl+v", "cmdorctrl+x", "cmdorctrl+z", "cmdorctrl+y", "cmdorctrl+shift+z", "cmdorctrl+shift+v",
	"cmdorctrl+left", "cmdorctrl+right", "cmdorctrl+up", "cmdorctrl+down", "cmdorctrl+shift+left", "cmdorctrl+shift+right", "cmdorctrl+shift+up", "cmdorctrl+shift+down",
	"cmdorctrl+backspace", "cmdorctrl+delete", "alt+left", "alt+right", "alt+backspace", "alt+delete",
	"cmdorctrl+alt+left", "cmdorctrl+alt+right", "cmdorctrl+alt+up", "cmdorctrl+alt+down", "ctrl+alt+left", "ctrl+alt+right", "ctrl+alt+delete", //workspaces on a Linux desktop, the screen's rotation and the task manager on Windows
	"cmdorctrl+h", "cmdorctrl+m", "cmdorctrl+q", "cmdorctrl+tab", "alt+tab", "alt+f4", "cmdorctrl+space", "cmdorctrl+alt+esc", "f11"
	];

function sleep (ctMs) {
	return (new Promise (function (resolve) {
		setTimeout (resolve, ctMs);
		}));
	}
function normalizeKey (theAccelerator) { //"Shift+CommandOrControl+Z" and "CmdOrCtrl+Shift+Z" are one key
	const theParts = theAccelerator.toLowerCase ().replace (/commandorcontrol/g, "cmdorctrl").replace (/\bcommand\b/g, "cmd").replace (/\bcontrol\b/g, "ctrl").replace (/\boption\b/g, "alt").split ("+");
	const theKey = theParts.pop ();
	theParts.sort ();
	const flMac = process.platform === "darwin";
	return (theParts.map (function (thePart) { //Cmd on the Mac and Ctrl everywhere else are what CmdOrCtrl is there
		return ((((thePart === "cmd") && flMac) || ((thePart === "ctrl") && !flMac)) ? "cmdorctrl" : thePart);
		}).sort ().concat ([(theKey === "plus") ? "=" : theKey]).join ("+"));
	}
function getWholeMenu (theApp) { //every menu of the menu bar: [{label, items: [{label, accelerator, type, role, enabled}]}]
	return (theApp.electronApp.evaluate (function (electron) {
		return (electron.Menu.getApplicationMenu ().items.map (function (theMenu) {
			return ({
				label: theMenu.label,
				items: theMenu.submenu.items.map (function (item) {
					return ({label: item.label, accelerator: (typeof item.accelerator === "string") ? item.accelerator : undefined, type: item.type, role: item.role, enabled: item.enabled});
					})
				});
			}));
		}));
	}
async function setWindowSize (theApp, theWidth, theHeight) {
	await theApp.electronApp.evaluate (function (electron, theSize) {
		const theWindow = electron.BrowserWindow.getAllWindows ().find (function (item) { //not the hidden one the page handlers run in
			return (item.isVisible ());
			});
		theWindow.setSize (theSize.width, theSize.height);
		}, {width: theWidth, height: theHeight});
	await theApp.page.waitForFunction (function (theWidth) {
		return (Math.abs (window.outerWidth - theWidth) <= 2);
		}, theWidth, {timeout: 5000});
	await sleep (400); //the sidebar and the chrome's height follow the resize
	}
function installSynth (theApp) { //a synthesizer that says nothing and ends an utterance when it's told to, as test/read-aloud.js has it; a Linux machine has no voices
	return (harness.evaluate (theApp, function () {
		window.fakeSynth = {
			getVoices: function () {
				return ([{name: "Test Voice", lang: "en-US", default: true, localService: true, voiceURI: "test"}]);
				},
			speak: function (theText, theOptions, callback) {
				this.live = callback;
				},
			cancel: function () {
				this.live = undefined;
				},
			pause: function () {
				},
			resume: function () {
				},
			finish: function () {
				const callback = this.live;
				this.live = undefined;
				callback ();
				}
			};
		readAloudSetSynth (window.fakeSynth);
		}));
	}
function selectInPage (theApp, thePhrase) { //select the phrase in the page, as a drag of the mouse would, and let the mouse up
	return (theApp.page.evaluate (function (thePhrase) {
		const theWalker = document.createTreeWalker (document.querySelector (".divPage"), NodeFilter.SHOW_TEXT);
		while (theWalker.nextNode ()) {
			const theNode = theWalker.currentNode;
			const ix = theNode.nodeValue.indexOf (thePhrase);
			if (ix !== -1) {
				const theRange = document.createRange ();
				theRange.setStart (theNode, ix);
				theRange.setEnd (theNode, ix + thePhrase.length);
				theNode.parentNode.scrollIntoView ({block: "center"});
				window.getSelection ().removeAllRanges ();
				window.getSelection ().addRange (theRange);
				theNode.parentNode.dispatchEvent (new MouseEvent ("mouseup", {bubbles: true}));
				return (true);
				}
			}
		return (false);
		}, thePhrase));
	}
function getPainted (theApp) { //the CSS highlights in the window, by name, each a list of what it covers
	return (theApp.page.evaluate (function () {
		const thePainted = {};
		CSS.highlights.forEach (function (theHighlight, theName) {
			thePainted [theName] = Array.from (theHighlight).filter (function (theRange) {
				return (theRange.getClientRects ().length > 0);
				}).map (function (theRange) {
					return (theRange.toString ());
					});
			});
		return (thePainted);
		}));
	}
function getUrl (theApp) {
	return (harness.evaluate (theApp, function () {
		return (currentTab ().url);
		}));
	}
function isFocusModeOn (theApp) {
	return (harness.evaluate (theApp, function () {
		return (bonbon.prefs.get ("focus-mode.flOn") === true);
		}));
	}
async function loadUrl (theApp, theUrl, theText) { //as a click on a link would, for when the address bar is out of the window (focus mode)
	await harness.evaluate (theApp, function (theUrl) {
		bonbon.loadUrl (theUrl);
		}, theUrl);
	await harness.waitForPage (theApp, {text: theText});
	}

harness.runTest ("all features", async function () {
	const folderFiles = fs.mkdtempSync (pathTool.join (os.tmpdir (), "bonbon-allfeatures-"));
	const pathFileOne = pathTool.join (folderFiles, "one.md");
	fs.writeFileSync (pathFileOne, "---\ntitle: File one\nurlNext: two.md\n---\n\n# File one\n\nfile-one-marker, and some words to edit.\n");
	fs.writeFileSync (pathTool.join (folderFiles, "two.md"), "---\ntitle: File two\nurlPrev: one.md\n---\n\n# File two\n\nfile-two-marker.\n");
	const theApp = await harness.launchApp ({config: {flCalendar: true}});
	const thePage = theApp.page, theOrigin = theApp.server.origin, theRequests = theApp.server.requests;
	try {
		await harness.waitForPage (theApp, {text: "That's the end of the home page."});
		harness.assert ((await harness.evaluate (theApp, function () {
			return (bonbon.features.length);
			})) >= 19, "every feature in code/features should be loaded.");

		//1. WHAT THE APP ASKS FOR WITH NOBODY ASKING. The shell's own nine: the hit counter, the home page, its icon (twice) and its picture, the site's table of contents and settings, and the two pages beside the home page in the table of contents, for the arrows. The features add one, the feeds feature reading the site's settings for a feed. Nothing reads a page the reader hasn't opened: no crawl, no library, no feed
		await sleep (4000);
		const theCounts = {};
		theRequests.forEach (function (theRequest) {
			const thePath = theRequest.path.split ("?") [0];
			theCounts [thePath] = (theCounts [thePath] === undefined) ? 1 : theCounts [thePath] + 1;
			});
		const maxCounts = {"/hello": 1, "/": 1, "/favicon.ico": 2, "/images/badge.png": 1, "/.well-known/toc.opml": 1, "/.well-known/bonbon.json": 2, "/about.md": 1, "/2026/11/02/welcome.md": 1};
		Object.keys (theCounts).forEach (function (thePath) {
			harness.assert ((maxCounts [thePath] !== undefined) && (theCounts [thePath] <= maxCounts [thePath]), "at startup the app shouldn't ask for " + thePath + " (" + theCounts [thePath] + " times) with nobody asking; it asked for " + JSON.stringify (theCounts));
			});
		harness.assert (theRequests.length <= 10, "at startup the app should make ten requests at most, not " + theRequests.length + ": " + JSON.stringify (theCounts));

		//2. THE KEYS. One command to a key, and no command on a key that's the text's or the system's
		const theMenus = await getWholeMenu (theApp);
		const theKeys = {};
		theMenus.forEach (function (theMenu) {
			theMenu.items.forEach (function (item) {
				if (item.accelerator !== undefined) {
					const theKey = normalizeKey (item.accelerator), theName = theMenu.label + " > " + item.label;
					harness.assert (theKeys [theKey] === undefined, item.accelerator + " is the key of two commands: " + theKeys [theKey] + " and " + theName + ".");
					theKeys [theKey] = theName;
					if ((item.role === undefined) || (item.role === "")) { //the Edit menu's own items, Quit and Minimize have those keys by right
						harness.assert (keysOfTheTextAndSystem.indexOf (theKey) === -1, theName + " has " + item.accelerator + ", a key that belongs to the text or to the system.");
						}
					}
				});
			});
		harness.assert (Object.keys (theKeys).length >= 35, "the menu bar should have its keys, the app's and the features'; it has " + Object.keys (theKeys).length + ".");
		const theCommands = await harness.evaluate (theApp, function () { //what the features put in the three-dots menu
			const theList = [];
			document.querySelectorAll (".divMoreMenuFeatureItem").forEach (function (theItem) {
				theList.push (theItem.textContent);
				});
			return (theList);
			});

		//3. THE MENUS. In groups, a line between, no group longer than four; and the three-dots menu is short, with nothing in it that has a button beside it
		function getGroups (labelMenu) {
			const theGroups = [[]];
			theMenus.find (function (theMenu) {
				return (theMenu.label === labelMenu);
				}).items.forEach (function (item) {
					if (item.type === "separator") {
						theGroups.push ([]);
						}
					else {
						theGroups [theGroups.length - 1].push (item.label);
						}
					});
			return (theGroups);
			}
		["File", "View", "Feeds"].forEach (function (labelMenu) {
			getGroups (labelMenu).forEach (function (theGroup) {
				harness.assert ((theGroup.length > 0) && (theGroup.length <= 4), "the " + labelMenu + " menu should be in groups of four commands at most with one line between: " + JSON.stringify (getGroups (labelMenu)));
				});
			});
		const fileGroups = getGroups ("File"), viewGroups = getGroups ("View");
		harness.assert (JSON.stringify (fileGroups [0]) === JSON.stringify (["New Tab", "Close Tab"]), "the File menu should start with the tabs: " + JSON.stringify (fileGroups));
		harness.assert (JSON.stringify (fileGroups [fileGroups.length - 1]) === JSON.stringify (["Open Data Folder"]), "the File menu should end with Open Data Folder: " + JSON.stringify (fileGroups));
		harness.assert (fileGroups.some (function (theGroup) {
			return (JSON.stringify (theGroup) === JSON.stringify (["Print...", "Save as PDF..."]));
			}), "Print and Save as PDF should be a group of the File menu: " + JSON.stringify (fileGroups));
		harness.assert (JSON.stringify (viewGroups [1]) === JSON.stringify (["Bigger", "Smaller", "Actual Size"]), "the sizes should be together, second in the View menu: " + JSON.stringify (viewGroups));
		harness.assert (JSON.stringify (viewGroups [viewGroups.length - 1]) === JSON.stringify (["View Source", "Developer Tools"]), "the View menu should end with the developer's two: " + JSON.stringify (viewGroups));
		harness.assert (theCommands.length <= 7, "the three-dots menu should have seven of the features' commands at most, not " + theCommands.length + ": " + JSON.stringify (theCommands));
		harness.assert (theCommands.indexOf ("River of News") === -1, "River of News has a button in the address bar, so it shouldn't be in the three-dots menu too.");

		//4. THE ADDRESS BAR, at two widths: one row, nothing off the edge, and room for an address
		await harness.openUrl (theApp, "/2026/11/09/longread.md", {text: "longread-top-marker"});
		async function getBar () {
			return (await harness.evaluate (theApp, function () {
				const divAddressBar = document.querySelector (".divAddressBar");
				const theTops = [];
				var ctButtons = 0;
				Array.from (divAddressBar.children).forEach (function (theChild) {
					const theRect = theChild.getBoundingClientRect ();
					if ((theRect.width > 0) && (theChild.matches ("i, .divNavButtons, .divAddressField"))) {
						theTops.push (Math.round (theRect.top + (theRect.height / 2)));
						ctButtons += (theChild.matches ("i")) ? 1 : 0;
						}
					});
				return ({
					widthAddress: Math.round (document.querySelector (".inputAddress").getBoundingClientRect ().width),
					ctButtons,
					spread: Math.max.apply (null, theTops) - Math.min.apply (null, theTops), //how far apart the middles of the things in the bar are, top to bottom: a few pixels when they're in one row
					sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
					rightMost: Math.round (document.querySelector (".buttonMore").getBoundingClientRect ().right),
					widthWindow: window.innerWidth
					});
				}));
			}
		await setWindowSize (theApp, 1000, 800);
		var theBar = await getBar ();
		harness.assert ((theBar.spread <= 6) && (theBar.sideways === 0) && (theBar.rightMost <= theBar.widthWindow), "at 1000 wide the address bar should be one row inside the window: " + JSON.stringify (theBar));
		harness.assert (theBar.widthAddress >= 400, "at 1000 wide the address should have 400 pixels at least, not " + theBar.widthAddress + ".");
		harness.assert (theBar.ctButtons <= 6, "on a page of the web the address bar should have six buttons at most beside the address, not " + theBar.ctButtons + "."); //the feed, the river, the speaker, Markdown, the A, the three dots; the pen only on a file
		await harness.screenshot (theApp, pathTool.join (folderShots, "allFeatures-1000.png"));
		await setWindowSize (theApp, 700, 800);
		theBar = await getBar ();
		harness.assert ((theBar.spread <= 6) && (theBar.sideways === 0) && (theBar.rightMost <= theBar.widthWindow), "at 700 wide the address bar should be one row inside the window: " + JSON.stringify (theBar));
		harness.assert (theBar.widthAddress >= 240, "at 700 wide the address should have 240 pixels at least, not " + theBar.widthAddress + ".");
		await harness.screenshot (theApp, pathTool.join (folderShots, "allFeatures-700.png"));
		await setWindowSize (theApp, 1100, 800);

		//5. THE SIDEBAR with five panels: the calendar, the outline, the site's contents, the pages that link here and the notes. Five switches, five pictures, one row
		await harness.setPref (theApp, "toc-tree.flOn", true);
		await harness.setPref (theApp, "backlinks.flSidebar", true);
		await harness.openUrl (theApp, "/about.md", {text: "Colophon"}); //it links to the home page
		await harness.openUrl (theApp, "/", {text: "That's the end of the home page."});
		harness.assert (await selectInPage (theApp, "Welcome to the BonBon test site"), "the home page's first words should be there to select.");
		harness.assert (await harness.runCommand (theApp, "highlights.highlightSelection"), "Highlight Selection should run.");
		await thePage.waitForFunction (function () {
			return (document.querySelectorAll (".divSidebar .spanSidebarSwitch").length === 5);
			}, undefined, {timeout: 8000}).catch (function () {
				});
		const theSwitches = await harness.evaluate (theApp, function () {
			const theList = Array.from (document.querySelectorAll (".divSidebar .spanSidebarSwitch"));
			return ({
				titles: theList.map (function (theSwitch) {
					return (theSwitch.title);
					}),
				icons: theList.map (function (theSwitch) {
					const theIcon = theSwitch.querySelector ("i");
					return ((theIcon === null) ? theSwitch.textContent : theIcon.className);
					}),
				ctRows: new Set (theList.map (function (theSwitch) {
					return (Math.round (theSwitch.getBoundingClientRect ().top));
					})).size
				});
			});
		harness.assert (theSwitches.titles.length === 5, "with all five panels on there should be five switches over the sidebar: " + JSON.stringify (theSwitches));
		harness.assert (new Set (theSwitches.icons).size === 5, "each switch over the sidebar should have its own picture: " + JSON.stringify (theSwitches.icons));
		harness.assert (theSwitches.ctRows === 1, "the five switches should fit in one row: " + JSON.stringify (theSwitches));
		for (var i = 0; i < 5; i++) { //each one shows its panel
			await thePage.locator (".divSidebar .spanSidebarSwitch").nth (i).click ();
			harness.assert ((await thePage.locator (".divSidebar .divSidebarPanel").count ()) === 1, "a click on the switch for " + theSwitches.titles [i] + " should show one panel.");
			}
		await harness.screenshot (theApp, pathTool.join (folderShots, "allFeatures-sidebar.png"));
		await harness.setPref (theApp, "toc-tree.flOn", false);
		await harness.setPref (theApp, "backlinks.flSidebar", false);
		await harness.evaluate (theApp, function () { //the outline is the panel in front from here on
			bonbon.showSidebarPanel ("outline");
			});

		//6. PREFERENCES, every section: General first, the look of the page next, Privacy last; each section once; and it scrolls
		await harness.evaluate (theApp, function () {
			bonbon.showPreferences ();
			});
		const thePrefs = await harness.evaluate (theApp, function () {
			const divPrefsBody = document.querySelector (".divPrefsBody");
			return ({
				sections: Array.from (document.querySelectorAll (".divPrefsSectionTitle")).map (function (theTitle) {
					return (theTitle.textContent);
					}),
				ctPrefs: document.querySelectorAll (".divPref").length,
				ctNoLabel: Array.from (document.querySelectorAll (".divPref")).filter (function (divPref) {
					const theLabel = divPref.querySelector (".labelPref");
					return ((theLabel === null) || (theLabel.textContent.trim ().length === 0) || (theLabel.textContent === divPref.dataset.key));
					}).length,
				scrollHeight: divPrefsBody.scrollHeight,
				clientHeight: divPrefsBody.clientHeight,
				overflow: getComputedStyle (divPrefsBody).overflowY,
				bottomBox: document.querySelector (".divPrefsBox").getBoundingClientRect ().bottom,
				heightWindow: window.innerHeight
				});
			});
		const theSections = thePrefs.sections;
		harness.assert (new Set (theSections).size === theSections.length, "each section of Preferences should be there once: " + JSON.stringify (theSections));
		harness.assert (theSections.length >= 17, "Preferences should have a section for every feature that has prefs, not " + theSections.length + ": " + JSON.stringify (theSections));
		harness.assert ((theSections [0] === "General") && (theSections [1] === "Text size") && (theSections [2] === "Stylesheet"), "Preferences should start with General, Text size and Stylesheet: " + JSON.stringify (theSections));
		harness.assert (theSections.indexOf ("Reading position") < theSections.indexOf ("Pages that link here"), "the reading sections should come before the ones about what's kept: " + JSON.stringify (theSections));
		harness.assert (theSections [theSections.length - 1] === "Privacy", "Privacy should be the last section: " + JSON.stringify (theSections));
		harness.assert (thePrefs.ctNoLabel === 0, "every preference should have a label in words.");
		harness.assert ((thePrefs.scrollHeight > thePrefs.clientHeight) && ((thePrefs.overflow === "auto") || (thePrefs.overflow === "scroll")) && (thePrefs.bottomBox <= thePrefs.heightWindow), "with " + thePrefs.ctPrefs + " preferences the panel should scroll, inside the window: " + JSON.stringify (thePrefs));
		const scrollTopEnd = await harness.evaluate (theApp, function () {
			const divPrefsBody = document.querySelector (".divPrefsBody");
			divPrefsBody.scrollTop = divPrefsBody.scrollHeight;
			const theLast = document.querySelectorAll (".divPref");
			return ({scrollTop: divPrefsBody.scrollTop, bottomLast: theLast [theLast.length - 1].getBoundingClientRect ().bottom, bottomBody: divPrefsBody.getBoundingClientRect ().bottom});
			});
		harness.assert ((scrollTopEnd.scrollTop > 0) && (scrollTopEnd.bottomLast <= scrollTopEnd.bottomBody + 1), "the last preference should be reachable by scrolling: " + JSON.stringify (scrollTopEnd));
		await harness.screenshot (theApp, pathTool.join (folderShots, "allFeatures-prefs.png"));
		await harness.evaluate (theApp, function () {
			bonbon.hidePreferences ();
			});

		//7. ZOOM, THE OUTLINE AND THE READING POSITION. At 150% a click on a row of the Outline puts its heading just under the chrome, as at 100%, and that row is the one marked; and a page left at 150% opens again at the same words
		await harness.openUrl (theApp, "/2026/11/09/longread.md", {text: "longread-top-marker"});
		async function clickOutlineRow (ixRow) { //answers how far under the chrome the heading ended up, and which row the outline marks
			const theTitle = (await thePage.locator (".aOutlineItem").nth (ixRow).textContent ()).trim ();
			await thePage.locator (".aOutlineItem").nth (ixRow).click ();
			await thePage.waitForFunction (function (theTitle) {
				const theCurrent = document.querySelector (".outlineCurrent");
				return ((theCurrent !== null) && (theCurrent.textContent.trim () === theTitle));
				}, theTitle, {timeout: 5000}).catch (function () {
					});
			await sleep (900); //the scroll is a smooth one
			return (await harness.evaluate (theApp, function (theTitle) {
				const chromeHeight = parseFloat (getComputedStyle (document.documentElement).getPropertyValue ("--chromeHeight"));
				const theHeading = Array.from (document.querySelectorAll (".divPage h1, .divPage h2, .divPage h3, .divPage h4, .divPage h5, .divPage h6")).find (function (item) {
					return (item.textContent.trim () === theTitle);
					});
				const theCurrent = document.querySelector (".outlineCurrent");
				return ({title: theTitle, underChrome: Math.round (theHeading.getBoundingClientRect ().top - chromeHeight), current: (theCurrent === null) ? undefined : theCurrent.textContent.trim ()});
				}, theTitle));
			}
		harness.assert ((await thePage.locator (".aOutlineItem").count ()) > 10, "the long read should have its outline in the sidebar.");
		const atActualSize = await clickOutlineRow (6);
		harness.assert ((atActualSize.underChrome >= 0) && (atActualSize.underChrome <= 30) && (atActualSize.current === atActualSize.title), "at 100% a click in the Outline should put the heading just under the chrome and mark its row: " + JSON.stringify (atActualSize));
		for (var i = 0; i < 5; i++) {
			harness.assert (await harness.runCommand (theApp, "zoom.bigger"), "Bigger should run on a page.");
			}
		await thePage.waitForFunction (function () {
			return (getComputedStyle (document.documentElement).getPropertyValue ("--zoomFactor").trim () === "1.5");
			}, undefined, {timeout: 5000});
		await sleep (500);
		const atBigSize = await clickOutlineRow (10);
		harness.assert (Math.abs (atBigSize.underChrome - atActualSize.underChrome) <= 3, "at 150% a click in the Outline should put the heading where it goes at 100%, " + atActualSize.underChrome + " pixels under the chrome, not " + atBigSize.underChrome + ".");
		harness.assert (atBigSize.current === atBigSize.title, "at 150% the Outline should mark the row that was clicked, " + atBigSize.title + ", not " + atBigSize.current + ".");
		function getTopBlock () { //the words at the top of the reading area
			return (harness.evaluate (theApp, function () {
				const chromeHeight = parseFloat (getComputedStyle (document.documentElement).getPropertyValue ("--chromeHeight"));
				const theBlock = Array.from (document.querySelectorAll (".divPage p, .divPage h1, .divPage h2, .divPage h3, .divPage h4, .divPage h5, .divPage h6, .divPage li")).find (function (item) {
					return (item.getBoundingClientRect ().bottom > chromeHeight + 1);
					});
				return ({ixBlock: Array.from (document.querySelectorAll (".divPage *")).indexOf (theBlock), top: Math.round (theBlock.getBoundingClientRect ().top - chromeHeight)});
				}));
			}
		await harness.scrollPage (theApp, 3000);
		await sleep (1200); //the place is noted a moment after the scrolling stops
		const placeBefore = await getTopBlock ();
		await harness.openUrl (theApp, "/about.md", {text: "Colophon"});
		await harness.openUrl (theApp, "/2026/11/09/longread.md", {text: "longread-top-marker"});
		await sleep (600);
		const placeAfter = await getTopBlock ();
		harness.assert ((placeAfter.ixBlock === placeBefore.ixBlock) && (Math.abs (placeAfter.top - placeBefore.top) <= 4), "at 150% the page should open again where it was left, " + JSON.stringify (placeBefore) + ", not at " + JSON.stringify (placeAfter) + ".");
		harness.assert ((await harness.evaluate (theApp, function () {
			return (document.documentElement.scrollWidth - document.documentElement.clientWidth);
			})) === 0, "at 150% with the outline beside the page the window shouldn't scroll sideways.");
		harness.assert (await harness.runCommand (theApp, "zoom.actualSize"), "Actual Size should run.");

		//8. FOCUS MODE AND THE ESCAPE KEY. One Escape, one thing: it closes what's up, and focus mode stays; the next one leaves
		await installSynth (theApp);
		await harness.openUrl (theApp, "/", {text: "That's the end of the home page."});
		harness.assert (await harness.runCommand (theApp, "focus-mode.toggle"), "Focus Mode should run.");
		harness.assert (await isFocusModeOn (theApp), "focus mode should be on.");
		async function escapeCloses (theWhat, open, isClosed) {
			await open ();
			await sleep (300);
			harness.assert (!(await harness.evaluate (theApp, isClosed)), theWhat + " should be up before the Escape.");
			await thePage.keyboard.press ("Escape");
			await sleep (300);
			harness.assert (await harness.evaluate (theApp, isClosed), "Escape should close " + theWhat + ".");
			harness.assert (await isFocusModeOn (theApp), "the Escape that closed " + theWhat + " shouldn't leave focus mode too.");
			}
		function blur () { //the focus isn't in a field: the key is typed at the window, as after a click on the panel's own words
			return (harness.evaluate (theApp, function () {
				if (document.activeElement !== null) {
					document.activeElement.blur ();
					}
				}));
			}
		await escapeCloses ("the library", async function () {
			await harness.runCommand (theApp, "library.show");
			await thePage.waitForSelector (".divLibraryPanel");
			await blur ();
			}, function () {
				return (document.querySelector (".divLibraryPanel") === null);
				});
		await escapeCloses ("the search palette", async function () {
			await harness.runCommand (theApp, "library-search.open");
			await thePage.waitForSelector (".divLibrarySearchPalette");
			await blur ();
			}, function () {
				return (document.querySelector (".divLibrarySearchPalette") === null);
				});
		await escapeCloses ("the page handlers", async function () {
			await harness.runCommand (theApp, "handler-gallery.show");
			await thePage.waitForSelector (".handlerGalleryPanel");
			await blur ();
			}, function () {
				return (document.querySelector (".handlerGalleryPanel") === null);
				});
		await escapeCloses ("Preferences", async function () {
			await harness.evaluate (theApp, function () {
				bonbon.showPreferences ();
				});
			}, function () {
				return (document.querySelector (".divPrefsPanel") === null);
				});
		await escapeCloses ("a link's preview", async function () {
			await thePage.mouse.move (4, 400);
			await thePage.hover (".divPage a[href$='about.md']");
			await thePage.waitForSelector (".divLinkPreview", {timeout: 5000});
			}, function () {
				return (document.querySelector (".divLinkPreview") === null);
				});
		await thePage.mouse.move (4, 400);
		await escapeCloses ("the reading aloud", async function () {
			await harness.runCommand (theApp, "read-aloud.toggle");
			await thePage.waitForFunction (function () {
				return (readAloudFlReading === true);
				}, undefined, {timeout: 5000});
			}, function () {
				return ((readAloudFlReading !== true) && (document.querySelector (".divReadAloudBar.showing") === null));
				});
		await thePage.keyboard.press ("Escape"); //nothing's up now
		await thePage.waitForFunction (function () {
			return (bonbon.prefs.get ("focus-mode.flOn") !== true);
			}, undefined, {timeout: 5000}).catch (function () {
				throw new Error ("with nothing else up, Escape should leave focus mode.");
				});

		//9. THE ARROW KEYS. They turn the page (paging), but not behind something that's up over it
		await harness.openUrl (theApp, "/2026/11/09/longread.md", {text: "longread-top-marker"});
		const urlLongread = await getUrl (theApp);
		async function arrowStays (theWhat, open, close) {
			await open ();
			await sleep (300);
			await thePage.keyboard.press ("ArrowRight");
			await sleep (700);
			harness.assert ((await getUrl (theApp)) === urlLongread, "the right arrow key shouldn't turn the page behind " + theWhat + "; the tab went to " + (await getUrl (theApp)) + ".");
			await close ();
			await sleep (200);
			}
		function pressEscape () {
			return (thePage.keyboard.press ("Escape"));
			}
		await arrowStays ("Preferences", function () {
			return (harness.evaluate (theApp, function () {
				bonbon.showPreferences ();
				}));
			}, pressEscape);
		await arrowStays ("the library", async function () {
			await harness.runCommand (theApp, "library.show");
			await thePage.waitForSelector (".divLibraryPanel");
			await blur ();
			}, pressEscape);
		await arrowStays ("the search palette", async function () {
			await harness.runCommand (theApp, "library-search.open");
			await thePage.waitForSelector (".divLibrarySearchPalette");
			await thePage.keyboard.type ("read"); //in its field the arrows move in the text
			}, async function () {
				await thePage.keyboard.press ("ArrowLeft");
				await sleep (400);
				harness.assert ((await getUrl (theApp)) === urlLongread, "the left arrow key in the search palette's field shouldn't turn the page.");
				await blur ();
				await thePage.keyboard.press ("ArrowRight");
				await sleep (700);
				harness.assert ((await getUrl (theApp)) === urlLongread, "the right arrow key shouldn't turn the page behind the search palette when its field hasn't the focus.");
				await pressEscape ();
				});
		await arrowStays ("the page handlers", async function () {
			await harness.runCommand (theApp, "handler-gallery.show");
			await thePage.waitForSelector (".handlerGalleryPanel");
			await blur ();
			}, pressEscape);
		await arrowStays ("the box over a selection", async function () {
			harness.assert (await selectInPage (theApp, "longread-top-marker"), "the marker should be there to select.");
			await thePage.waitForFunction (function () {
				const thePopover = document.querySelector (".divHighlightsPopover");
				return ((thePopover !== null) && (thePopover.getClientRects ().length > 0));
				}, undefined, {timeout: 5000});
			}, async function () {
				await pressEscape ();
				await harness.evaluate (theApp, function () {
					window.getSelection ().removeAllRanges ();
					});
				});
		await harness.scrollPage (theApp, 0);
		await thePage.keyboard.press ("ArrowRight"); //and with nothing up, it does turn the page: the test above would pass if the key did nothing at all
		await thePage.waitForFunction (function (urlBefore) {
			return (currentTab ().url !== urlBefore);
			}, urlLongread, {timeout: 5000}).catch (function () {
				throw new Error ("with nothing up over the page the right arrow key should go to the next page.");
				});
		await harness.waitForPage (theApp, {text: "marker"});

		//10. THREE KINDS OF PAINT ON ONE PAGE: a highlight, the find bar's marks, the block being read aloud. Each is there with the others, and the page's words are what they were
		await harness.openUrl (theApp, "/2026/11/02/welcome.md", {text: "welcome-aboard-marker"});
		const textBefore = await harness.getPageText (theApp);
		const thePhrase = (await harness.evaluate (theApp, function () {
			return (document.querySelector (".divPage p").textContent);
			})).split (" ").slice (1, 7).join (" ");
		harness.assert (await selectInPage (theApp, thePhrase), "the first paragraph's words should be there to select.");
		harness.assert (await harness.runCommand (theApp, "highlights.highlightSelection"), "Highlight Selection should run.");
		await thePage.waitForFunction (function () {
			return (CSS.highlights.has ("highlights-yellow") && (CSS.highlights.get ("highlights-yellow").size === 1));
			}, undefined, {timeout: 5000});
		await harness.pressAccelerator (theApp, "CmdOrCtrl+F");
		await thePage.keyboard.type (thePhrase.split (" ") [2]); //a word inside the highlight: the find bar wraps it in an element, which splits the text the highlight is on
		await thePage.waitForSelector (".divPage mark.markFind", {timeout: 5000});
		await sleep (300);
		var thePainted = await getPainted (theApp);
		harness.assert ((thePainted ["highlights-yellow"] !== undefined) && (thePainted ["highlights-yellow"].length === 1) && (thePainted ["highlights-yellow"] [0] === thePhrase), "with a find mark inside it the highlight should still be painted over its words: " + JSON.stringify (thePainted));
		harness.assert (await harness.runCommand (theApp, "read-aloud.toggle"), "Read Aloud should run with the find bar open.");
		await thePage.waitForFunction (function () {
			return (readAloudFlReading === true);
			}, undefined, {timeout: 5000});
		await harness.evaluate (theApp, function () { //on to the paragraph the highlight and the mark are in
			window.fakeSynth.finish ();
			});
		await thePage.waitForFunction (function (thePhrase) {
			const theCurrent = document.querySelector (".divPage .readAloudCurrent");
			return ((theCurrent !== null) && (theCurrent.textContent.indexOf (thePhrase) !== -1));
			}, thePhrase, {timeout: 5000}).catch (function () {
				throw new Error ("the reading should go on to the paragraph with the highlight in it, with the find bar open.");
				});
		thePainted = await getPainted (theApp);
		const ctMarks = await thePage.locator (".divPage mark.markFind").count ();
		harness.assert ((thePainted ["highlights-yellow"].length === 1) && (thePainted ["highlights-yellow"] [0] === thePhrase) && (ctMarks >= 1), "the highlight, the find mark and the block being read should all show at once: " + JSON.stringify (thePainted) + ", " + ctMarks + " marks.");
		await harness.screenshot (theApp, pathTool.join (folderShots, "allFeatures-paint.png"));
		await thePage.click (".buttonFindClose");
		await thePage.waitForSelector (".divPage mark.markFind", {state: "detached", timeout: 5000});
		harness.assert ((await harness.evaluate (theApp, function () {
			return ((readAloudFlReading === true) && (document.querySelector (".divPage .readAloudCurrent") !== null));
			})), "closing the find bar shouldn't stop the reading or lose its place.");
		harness.assert (await harness.runCommand (theApp, "read-aloud.toggle"), "Read Aloud should stop.");
		await sleep (300);
		thePainted = await getPainted (theApp);
		harness.assert ((thePainted ["highlights-yellow"].length === 1) && (thePainted ["highlights-yellow"] [0] === thePhrase), "when the find bar and the reading are gone the highlight should be as it was: " + JSON.stringify (thePainted));
		harness.assert ((await harness.getPageText (theApp)) === textBefore, "the page's text should be what it was before the highlight, the find and the reading.");

		//11. THE EDITOR. Cmd-S typed in the text saves the file; the menu's command with that key, Save Page Offline, is off on a file, so the key can't do anything else there. The arrow keys don't turn the page while a file is being edited, in the text or out of it
		const urlFileOne = urlTool.pathToFileURL (pathFileOne).href;
		await harness.openUrl (theApp, urlFileOne, {text: "file-one-marker"});
		harness.assert (await thePage.isVisible (".buttonFeature[data-name='editor']"), "on a file from the disk the pen should be in the address bar.");
		var theSaveItem;
		for (var i = 0; i < 30; i++) { //the menu bar hears of it a moment after the page is shown
			theSaveItem = (await harness.getMenuItems (theApp, "File")).find (function (item) {
				return (item.label === "Save Page Offline");
				});
			if ((theSaveItem !== undefined) && (theSaveItem.enabled === false)) {
				break;
				}
			await sleep (100);
			}
		harness.assert ((theSaveItem !== undefined) && (normalizeKey (theSaveItem.accelerator) === "cmdorctrl+s") && (theSaveItem.enabled === false), "on a file Save Page Offline, the menu's CmdOrCtrl+S, should be off: " + JSON.stringify (theSaveItem));
		harness.assert (await harness.runCommand (theApp, "editor.edit"), "Edit This Page should run on a file.");
		await thePage.waitForSelector (".divEditorPane.showing", {timeout: 5000});
		await harness.evaluate (theApp, function () {
			const theTextarea = document.querySelector (".textareaEditor");
			theTextarea.focus ();
			theTextarea.setSelectionRange (theTextarea.value.length, theTextarea.value.length);
			});
		await thePage.keyboard.type ("Typed-in-the-editor.");
		await thePage.keyboard.press ("ArrowLeft");
		await thePage.keyboard.press ("ArrowRight");
		await sleep (500);
		harness.assert ((await getUrl (theApp)) === urlFileOne, "the arrow keys in the editor's text shouldn't turn the page.");
		await thePage.keyboard.press ((process.platform === "darwin") ? "Meta+s" : "Control+s");
		for (var i = 0; (i < 50) && (fs.readFileSync (pathFileOne).toString ().indexOf ("Typed-in-the-editor.") === -1); i++) {
			await sleep (100);
			}
		harness.assert (fs.readFileSync (pathFileOne).toString ().indexOf ("Typed-in-the-editor.") !== -1, "Cmd-S or Ctrl-S typed in the editor's text should save the file.");
		harness.assert ((await harness.evaluate (theApp, function () {
			const theStatus = document.querySelector (".divLibraryStatus");
			return ((theStatus === null) || (theStatus.getClientRects ().length === 0) || (theStatus.textContent.length === 0));
			})), "the editor's save shouldn't bring up the library's word about saving for offline.");
		await blur (); //the focus is out of the text, on the window
		await thePage.keyboard.press ("ArrowRight");
		await sleep (700);
		harness.assert ((await getUrl (theApp)) === urlFileOne, "while a file is being edited the right arrow key shouldn't go to the page its front matter names as next.");
		harness.assert (await harness.runCommand (theApp, "editor.edit"), "Edit This Page should close the editor.");
		await thePage.waitForSelector (".divEditorPane.showing", {state: "detached", timeout: 5000}).catch (function () {
			});
		await thePage.waitForFunction (function () {
			return (!document.querySelector (".divEditorPane").classList.contains ("showing"));
			}, undefined, {timeout: 5000});

		//12. FIFTY PAGES IN ONE TAB. Every feature listens for a page and draws something for it; none may leave a listener or an element behind each time
		const theSession = await thePage.context ().newCDPSession (thePage);
		await theSession.send ("Performance.enable");
		async function getCounts () {
			await theSession.send ("HeapProfiler.collectGarbage");
			await sleep (300);
			await theSession.send ("HeapProfiler.collectGarbage");
			const theMetrics = {};
			(await theSession.send ("Performance.getMetrics")).metrics.forEach (function (item) {
				theMetrics [item.name] = item.value;
				});
			const ctElements = await thePage.evaluate (function () {
				return (document.querySelectorAll ("*").length);
				});
			return ({ctListeners: theMetrics.JSEventListeners, ctNodes: theMetrics.Nodes, ctElements, heapKB: Math.round (theMetrics.JSHeapUsedSize / 1024)});
			}
		const thePaths = ["/2026/11/09/longread.md", "/", "/2026/11/16/formatting.md", "/about.md", "/2026/11/02/welcome.md"];
		const theMarkers = ["longread-top-marker", "That's the end of the home page.", "formatting-tour-marker", "Colophon", "welcome-aboard-marker"];
		async function loadSome (ixFirst, ct) {
			for (var i = ixFirst; i < ixFirst + ct; i++) {
				await loadUrl (theApp, theOrigin + thePaths [i % thePaths.length], theMarkers [i % thePaths.length]);
				await thePage.evaluate (function () {
					window.scrollTo (0, 500);
					});
				await sleep (100);
				}
			await sleep (1200); //what's done a moment after a page is shown
			}
		await loadSome (0, 10);
		const countsBefore = await getCounts ();
		await loadSome (10, 50);
		const countsAfter = await getCounts ();
		console.log ("all features: after 10 page loads " + JSON.stringify (countsBefore) + ", after 60 " + JSON.stringify (countsAfter) + ".");
		harness.assert (countsAfter.ctListeners <= countsBefore.ctListeners + 5, "fifty page loads shouldn't leave listeners behind: " + countsBefore.ctListeners + " before, " + countsAfter.ctListeners + " after.");
		harness.assert (countsAfter.ctElements <= countsBefore.ctElements + 5, "fifty page loads shouldn't leave elements in the window: " + countsBefore.ctElements + " before, " + countsAfter.ctElements + " after.");
		harness.assert (countsAfter.ctNodes <= countsBefore.ctNodes + 50, "fifty page loads shouldn't leave nodes in memory: " + countsBefore.ctNodes + " before, " + countsAfter.ctNodes + " after.");
		harness.assert (countsAfter.heapKB <= countsBefore.heapKB + 2048, "fifty page loads shouldn't take two megabytes more of the window's memory: " + countsBefore.heapKB + "K before, " + countsAfter.heapKB + "K after.");

		//and through all of it nothing threw
		harness.assert (theApp.pageErrors.length === 0, "nothing should have thrown in the window: " + JSON.stringify (theApp.pageErrors));
		}
	finally {
		await harness.close (theApp);
		fs.rmSync (folderFiles, {recursive: true, force: true});
		}
	});
