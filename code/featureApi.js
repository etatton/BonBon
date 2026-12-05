/*  featureApi.js -- 12/5/26 by CC

	FEATURES, the shell's side: window.bonbon, the one global a feature's
	renderer.js uses. It's loaded before index.js, and index.js calls it
	at a handful of places (a page drawn, a tab closed, the stylesheet
	changed), so a feature hears about what happens in the shell and
	adds its commands, buttons, panels and preferences without editing
	index.js, index.html or index.css. The app's side is
	featureLoader.js; the contract a feature is written to, with a
	worked example, is docs/features.md. When this file changes, that
	one does too.

	Everything is inside one function so its names don't run into
	index.js's, whose functions and variables it calls by name: tabs,
	currentTab, loadUrl and the rest are the shell's own.  */

function startFeatureApi () {
	const configKeysInPrefs = ["flBookmarksBar", "flCalendar", "flOpenPdfsInSystemViewer"]; //the values in config.json that are the reader's to set in the Preferences panel; the same list is in featureLoader.js
	const keySidebarPanel = "sidebar.panel"; //the pref that remembers which panel of the sidebar the reader chose
	var theListeners = {}; //event name -> [functions]
	var theCommands = [], commandFunctions = {}; //what addCommand was given, in order; name -> fn
	var timerSendCommands;
	var theSidebarPanels = [];
	var thePrefs = {prefs: Object.create (null), sites: Object.create (null)}; //prefs.json, as the app has it; assigned by start. The tables have no prototype, so a pref named constructor isn't found where it wasn't set
	var tabDrawn, htmlDrawn; //the tab whose page is in the window, and the page's HTML when it was put there; assigned by pageDrawn
	var prefListeners = [];
	var thePreferences = []; //what addPreference was given, in order
	var divPrefsPanel, flSettingFromPanel = false;
	var theLinkHovered = null;
	var theInternalPages = []; //12/5/26 by CC -- the names given to addInternalPage: bonbon://name is a page a feature supplies

	function reportError (theWhat, err) { //a feature that throws doesn't take the shell down with it; the console says which and why
		console.log ("%c" + theWhat + ": " + err.message, "color: red");
		}

	//events

	function on (theName, theFunction) {
		if (theListeners [theName] === undefined) {
			theListeners [theName] = [];
			}
		theListeners [theName].push (theFunction);
		}
	function off (theName, theFunction) {
		if (theListeners [theName] !== undefined) {
			theListeners [theName] = theListeners [theName].filter (function (item) {
				return (item !== theFunction);
				});
			}
		}
	function fire (theName, theData) { //called by index.js, and by a feature that has events of its own
		if (theListeners [theName] !== undefined) {
			theListeners [theName].slice ().forEach (function (theFunction) {
				try {
					theFunction (theData);
					}
				catch (err) {
					reportError ("A feature's " + theName + " function failed", err);
					}
				});
			}
		}

	function getPageInfo (theTab) { //what pageShown and pageLoaded give: the tab and what's in it
		if (theTab === undefined) {
			theTab = currentTab ();
			}
		var theKind = theTab.kind; //"html", "xml", "text", "image", "pdf", "file" or "handler" when the tab holds something that isn't a Markdown page
		if (theTab.url === undefined) {
			theKind = "empty"; //a new tab
			}
		else if (theTab.url.indexOf (prefixViewSource) === 0) {
			theKind = "viewSource";
			}
		else if (theTab.html.length === 0) {
			theKind = "loading"; //the page hasn't arrived, or didn't come
			}
		else if (theKind === undefined) {
			theKind = "markdown";
			}
		return ({
			tab: theTab,
			url: theTab.url,
			title: theTab.title,
			kind: theKind,
			frontMatter: (theKind === "markdown") ? theTab.frontMatter : undefined,
			markdown: (theKind === "markdown") ? theTab.source : undefined, //the page's text as the server sent it, front matter included
			flShowSource: theTab.flShowSource && (theTab.source !== undefined), //the Markdown button is on: the element holds the text, not the page
			flCurrent: theTab === currentTab (),
			element: (isPageDrawn (theTab)) ? divPage : undefined //only when it's this tab's page that's in there
			});
		}
	function isPageDrawn (theTab) {

		/*  The window holds one page, the last one showCurrentTab put
			there. It isn't always the page of the tab being asked about:
			a tab in the background has a page that isn't drawn, and when
			a page arrives for the tab in front (pageLoaded), or is on
			its way, the window still shows the page before it. A feature
			that read the element then would be reading the wrong page,
			and nothing would tell it.  */

		return ((theTab === tabDrawn) && (theTab === currentTab ()) && (theTab.html === htmlDrawn));
		}
	function pageDrawn (theTab) { //index.js, in showCurrentTab, when the tab's page has been put in the window
		tabDrawn = theTab;
		htmlDrawn = theTab.html;
		}
	function pageShown (theTab) { //index.js, at the end of showCurrentTab
		fire ("pageShown", getPageInfo (theTab));
		}
	function pageLoaded (theTab, flFromHistory, flKeepPlace) { //index.js, in loadUrl, when a page has arrived in a tab and is about to be drawn, if the tab is the one in front
		noteHistoryPlace (theTab); //12/5/26 by CC -- see guardLeaving
		const theInfo = getPageInfo (theTab);
		theInfo.flFromHistory = flFromHistory === true; //back, forward, reload or a tab restored at startup
		theInfo.flKeepPlace = flKeepPlace === true; //a reload the site's update socket asked for
		fire ("pageLoaded", theInfo);
		}
	function pageWillUnload (theTab, urlNext) { //index.js: the tab is about to ask for another page, or close
		if (theTab.url !== undefined) {
			const theInfo = getPageInfo (theTab);
			theInfo.urlNext = urlNext; //undefined when the tab is closing
			theInfo.scrollY = (theInfo.flCurrent) ? window.scrollY : theTab.scrollY;
			fire ("pageWillUnload", theInfo);
			}
		}
	function pageLoadFailed (theTab, urlAsked, theResult, flToBrowser) { //index.js, in loadUrl: the page that pageWillUnload said was coming didn't, or it went to the reader's other browser or the system's PDF viewer; the tab is back on what it had
		const theInfo = getPageInfo (theTab);
		theInfo.urlAsked = urlAsked;
		theInfo.flOpenedOutside = flToBrowser === true;
		theInfo.status = (theResult.flOk) ? undefined : theResult.status;
		theInfo.message = (theResult.flOk) ? undefined : theResult.message;
		fire ("pageLoadFailed", theInfo);
		}
	function windowWillClose () { //the window is going: the app is quitting, the window was closed, or the last tab was, off the Mac
		const theTab = (ixCurrentTab >= 0) ? currentTab () : undefined;
		fire ("windowWillClose", {tabs, ixCurrentTab, tab: theTab, scrollY: window.scrollY});
		}
	function linkHovered (theLink) { //index.js, as the mouse moves; features hear only the changes
		if (theLink !== theLinkHovered) {
			theLinkHovered = theLink;
			fire ("linkHover", theLink);
			}
		}

	//commands

	function sendCommands () { //the app rebuilds the menu bar from the list; once for a burst of registrations
		if (timerSendCommands === undefined) {
			timerSendCommands = setTimeout (function () {
				timerSendCommands = undefined;
				if (window.mdBrowser.setFeatureCommands !== undefined) {
					window.mdBrowser.setFeatureCommands (theCommands);
					}
				}, 0);
			}
		}
	function getCommand (theName) {
		return (theCommands.find (function (item) {
			return (item.name === theName);
			}));
		}
	function addMoreMenuItem (theClass, theLabel, theFunction, elementBefore) { //an item in the three-dots menu; before elementBefore, or at the end
		const divMoreMenuItem = document.createElement ("div");
		divMoreMenuItem.className = "divMoreMenuItem " + theClass;
		divMoreMenuItem.textContent = theLabel;
		divMoreMenuItem.addEventListener ("click", function () {
			divMoreMenu.classList.remove ("showing");
			theFunction ();
			});
		const theMenu = document.querySelector (".divMoreMenu");
		theMenu.insertBefore (divMoreMenuItem, (elementBefore === undefined) ? null : elementBefore);
		return (divMoreMenuItem);
		}
	function addCommand (theCommand) { //{name, label, accelerator, menu, flMoreMenu, type, checked, enabled, fn}
		if ((typeof theCommand.name !== "string") || (typeof theCommand.fn !== "function")) {
			throw new Error ("addCommand needs a name and a fn.");
			}
		if (commandFunctions [theCommand.name] !== undefined) {
			throw new Error ("There's already a command named " + theCommand.name + ".");
			}
		commandFunctions [theCommand.name] = theCommand.fn;
		const theRecord = {
			name: theCommand.name,
			label: (theCommand.label === undefined) ? theCommand.name : theCommand.label,
			accelerator: theCommand.accelerator,
			menu: theCommand.menu,
			type: theCommand.type,
			checked: theCommand.checked === true,
			enabled: theCommand.enabled !== false
			};
		theCommands.push (theRecord);
		if (theCommand.flMoreMenu === true) {
			const theMenu = document.querySelector (".divMoreMenu");
			if (theMenu.querySelector (".divMoreMenuFeatureItem") === null) { //the features' items are a group of their own at the bottom
				const divMoreMenuSeparator = document.createElement ("div");
				divMoreMenuSeparator.className = "divMoreMenuSeparator";
				theMenu.appendChild (divMoreMenuSeparator);
				}
			addMoreMenuItem ("divMoreMenuFeatureItem", theRecord.label, function () {
				runCommand (theCommand.name);
				}).dataset.featureCommand = theCommand.name;
			}
		sendCommands ();
		}
	function setCommandState (theName, theState) { //{checked, enabled, label}: what the menu bar shows for the command, and the three-dots menu
		const theRecord = getCommand (theName);
		if (theRecord === undefined) {
			throw new Error ("There's no command named " + theName + ".");
			}
		["checked", "enabled", "label"].forEach (function (x) {
			if (theState [x] !== undefined) {
				theRecord [x] = theState [x];
				}
			});
		document.querySelectorAll (".divMoreMenuFeatureItem").forEach (function (divMoreMenuItem) {
			if (divMoreMenuItem.dataset.featureCommand === theName) {
				divMoreMenuItem.textContent = theRecord.label;
				divMoreMenuItem.classList.toggle ("checked", theRecord.checked);
				divMoreMenuItem.classList.toggle ("disabled", !theRecord.enabled);
				}
			});
		sendCommands ();
		}
	function runCommand (theName, theParam) { //answers false when there's no such command, or it's disabled
		const theRecord = getCommand (theName);
		if ((theRecord === undefined) || !theRecord.enabled) {
			return (false);
			}
		try {
			commandFunctions [theName] (theParam);
			}
		catch (err) {
			reportError ("The " + theName + " command failed", err);
			}
		return (true);
		}
	function handleAppCommand (theCommand, theParam) { //index.js, for a command from the app that isn't one of its own
		switch (theCommand) {
			case "featureCommand": //chosen in the menu bar, or its key pressed
				runCommand (theParam);
				break;
			case "featureMessage": //a feature's main.js, context.send
				fire (theParam.name, theParam.data);
				break;
			case "prefChanged": //a feature's main.js, context.setPref
				prefChanged (theParam.key, theParam.value, undefined);
				break;
			case "preferences":
				showPreferences ();
				break;
			}
		}

	//the toolbar

	function addToolbarButton (theButton) { //{name, icon, title, onClick}: an icon in the address bar, left of the Markdown button; answers the element, so the feature can give it the classes current and disabled
		const iButton = document.createElement ("i");
		iButton.className = theButton.icon + " buttonFeature";
		iButton.dataset.name = theButton.name;
		if (theButton.title !== undefined) {
			iButton.title = theButton.title;
			}
		iButton.addEventListener ("click", function (event) {
			if (!iButton.classList.contains ("disabled") && (theButton.onClick !== undefined)) {
				try {
					theButton.onClick (event, iButton);
					}
				catch (err) {
					reportError ("The " + theButton.name + " button failed", err);
					}
				}
			});
		const theSourceButton = document.querySelector (".buttonSource");
		theSourceButton.parentNode.insertBefore (iButton, theSourceButton);
		return (iButton);
		}

	//the sidebar

	function addSidebarPanel (thePanel) { //{name, title, icon, width, isAvailable (tab), render (container, tab)}
		theSidebarPanels.push (thePanel);
		}
	function drawSidebar (theTab) { //index.js, when the current tab is drawn; a feature calls refreshSidebar

		/*  The sidebar is the column at the right of the page. It used to
			be the calendar; now the calendar is one panel, and a feature
			can add another. One panel shows at a time: the one the reader
			chose last, when it has something for this tab, otherwise the
			first that does. A panel has something when its isAvailable
			says so (or it has none) and its render doesn't answer false.
			With no panel to show there's no sidebar, and the text is
			centered as it always was; with two or more, a small row of
			switches sits above the panel.  */

		const theSidebar = document.querySelector (".divSidebar");
		if (theTab === undefined) {
			theTab = currentTab ();
			}
		var thePanels = theSidebarPanels.filter (function (thePanel) {
			try {
				return ((thePanel.isAvailable === undefined) || (thePanel.isAvailable (theTab) === true));
				}
			catch (err) {
				reportError ("The " + thePanel.name + " panel's isAvailable failed", err);
				return (false);
				}
			});
		const nameChosen = getPref (keySidebarPanel);
		var divSidebarPanel, thePanelShown;
		const elementFocused = theSidebar.contains (document.activeElement) ? document.activeElement : undefined; //12/5/26 by CC -- what had the keyboard in the panel that's about to be drawn again, and whose panel it was. It goes with everything else in the sidebar, so the panel is told, and can give the keyboard to what it draws in its place; see render in docs/features.md. One feature's refreshSidebar took the keyboard from another's panel
		const namePanelFocused = (elementFocused === undefined) ? undefined : (elementFocused.closest (".divSidebarPanel") || {dataset: {}}).dataset.name;
		theSidebar.innerHTML = "";
		theSidebar.style.width = "";
		document.body.classList.add ("sidebarShowing"); //so a panel is in the window, and can measure itself, while it draws
		function tryPanel (thePanel) {
			if ((thePanelShown === undefined) && (thePanel !== undefined)) {
				divSidebarPanel = document.createElement ("div");
				divSidebarPanel.className = "divSidebarPanel";
				divSidebarPanel.dataset.name = thePanel.name;
				theSidebar.style.width = (thePanel.width === undefined) ? "" : thePanel.width + "px";
				theSidebar.appendChild (divSidebarPanel);
				var flDrawn = false;
				try {
					flDrawn = thePanel.render (divSidebarPanel, theTab, {elementFocused: (thePanel.name === namePanelFocused) ? elementFocused : undefined}) !== false;
					}
				catch (err) {
					reportError ("The " + thePanel.name + " panel's render failed", err);
					}
				if (flDrawn) {
					thePanelShown = thePanel;
					}
				else { //nothing to show after all
					divSidebarPanel.remove ();
					thePanels = thePanels.filter (function (item) {
						return (item !== thePanel);
						});
					}
				}
			}
		tryPanel (thePanels.find (function (thePanel) {
			return (thePanel.name === nameChosen);
			}));
		thePanels.slice ().forEach (tryPanel);
		if (thePanelShown === undefined) {
			theSidebar.style.width = "";
			document.body.classList.remove ("sidebarShowing");
			return;
			}
		if (thePanels.length > 1) {
			const divSidebarSwitcher = document.createElement ("div");
			divSidebarSwitcher.className = "divSidebarSwitcher";
			thePanels.forEach (function (thePanel) {
				const spanSidebarSwitch = document.createElement ("span");
				spanSidebarSwitch.className = "spanSidebarSwitch";
				spanSidebarSwitch.dataset.name = thePanel.name;
				spanSidebarSwitch.title = (thePanel.title === undefined) ? thePanel.name : thePanel.title;
				if (thePanel.icon === undefined) {
					spanSidebarSwitch.textContent = spanSidebarSwitch.title;
					}
				else {
					const iSidebarSwitch = document.createElement ("i");
					iSidebarSwitch.className = thePanel.icon;
					spanSidebarSwitch.appendChild (iSidebarSwitch);
					}
				spanSidebarSwitch.classList.toggle ("current", thePanel === thePanelShown);
				spanSidebarSwitch.addEventListener ("click", function () {
					showSidebarPanel (thePanel.name);
					});
				divSidebarSwitcher.appendChild (spanSidebarSwitch);
				});
			theSidebar.insertBefore (divSidebarSwitcher, divSidebarPanel);
			}
		}
	function refreshSidebar () {
		if (ixCurrentTab >= 0) {
			drawSidebar (currentTab ());
			}
		}
	function showSidebarPanel (theName) { //the reader's choice, remembered
		setPref (keySidebarPanel, theName);
		refreshSidebar ();
		}

	//prefs

	function getSiteKey (theUrl) { //prefs kept per site are kept by origin, https://example.com; every local file is one site
		try {
			if (theUrl.indexOf (prefixViewSource) === 0) {
				theUrl = theUrl.substr (prefixViewSource.length);
				}
			const theOrigin = new URL (theUrl).origin;
			return ((theOrigin === "null") ? new URL (theUrl).protocol + "//" : theOrigin);
			}
		catch (err) {
			return (undefined);
			}
		}
	function getPreference (theKey) {
		return (thePreferences.find (function (item) {
			return (item.key === theKey);
			}));
		}
	function getPref (theKey, theDefault) { //the default given, or else the one the pref was registered with
		var theValue = (configKeysInPrefs.indexOf (theKey) !== -1) ? config [theKey] : thePrefs.prefs [theKey];
		if (theValue === undefined) {
			const thePreference = getPreference (theKey);
			theValue = ((theDefault === undefined) && (thePreference !== undefined)) ? thePreference.default : theDefault;
			}
		return (theValue);
		}
	function prefChanged (theKey, theValue, theUrl) { //the pref is changed here, and the listeners told; the app has it already, or is being told
		const theSite = (theUrl === undefined) ? undefined : getSiteKey (theUrl);
		if (theUrl === undefined) {
			if (configKeysInPrefs.indexOf (theKey) !== -1) {
				config [theKey] = theValue;
				applyConfigValue (theKey);
				}
			else if (theValue === undefined) {
				delete thePrefs.prefs [theKey];
				}
			else {
				thePrefs.prefs [theKey] = theValue;
				}
			}
		else {
			if (thePrefs.sites [theSite] === undefined) {
				thePrefs.sites [theSite] = Object.create (null);
				}
			if (theValue === undefined) {
				delete thePrefs.sites [theSite] [theKey];
				}
			else {
				thePrefs.sites [theSite] [theKey] = theValue;
				}
			}
		prefListeners.slice ().forEach (function (theFunction) {
			try {
				theFunction (theKey, theValue, theSite);
				}
			catch (err) {
				reportError ("A feature's prefs.onChange function failed", err);
				}
			});
		if ((divPrefsPanel !== undefined) && !flSettingFromPanel) {
			fillPreferences ();
			}
		}
	function isPrefKey (theKey) { //the app refuses the same ones, see setPref in featureLoader.js
		return ((typeof theKey === "string") && (theKey.length > 0) && (["__proto__", "constructor", "prototype"].indexOf (theKey) === -1));
		}
	function setPref (theKey, theValue) { //a promise, resolved when the app has saved it
		if (!isPrefKey (theKey)) {
			return (Promise.reject (new Error ("A pref can't be named " + theKey + ".")));
			}
		prefChanged (theKey, theValue, undefined);
		if (configKeysInPrefs.indexOf (theKey) !== -1) {
			return ((window.mdBrowser.setConfigValue === undefined) ? Promise.resolve () : window.mdBrowser.setConfigValue (theKey, theValue));
			}
		return ((window.mdBrowser.setPref === undefined) ? Promise.resolve () : window.mdBrowser.setPref (theKey, theValue));
		}
	function getPrefForSite (theUrl, theKey, theDefault) {
		const theTable = thePrefs.sites [getSiteKey (theUrl)];
		return (((theTable === undefined) || (theTable [theKey] === undefined)) ? theDefault : theTable [theKey]);
		}
	function setPrefForSite (theUrl, theKey, theValue) {
		const theSite = getSiteKey (theUrl);
		if (theSite === undefined) {
			return (Promise.reject (new Error ("Can't keep a pref for " + theUrl + " because it isn't an address.")));
			}
		if (!isPrefKey (theKey)) {
			return (Promise.reject (new Error ("A pref can't be named " + theKey + ".")));
			}
		prefChanged (theKey, theValue, theUrl);
		return ((window.mdBrowser.setPref === undefined) ? Promise.resolve () : window.mdBrowser.setPref (theKey, theValue, theSite));
		}
	function applyConfigValue (theKey) { //one of config.json's values changed in the Preferences panel: the window catches up
		switch (theKey) {
			case "flBookmarksBar":
				divBookmarksBar.classList.toggle ("hidden", !config.flBookmarksBar);
				setPageTop ();
				break;
			case "flCalendar":
				refreshSidebar ();
				break;
			}
		}

	//the Preferences panel

	function addPreference (thePreference) { //{section, key, label, description, type, options, min, max, step, default}
		if (typeof thePreference.key !== "string") {
			throw new Error ("addPreference needs a key.");
			}
		if (getPreference (thePreference.key) !== undefined) {
			throw new Error ("There's already a preference with the key " + thePreference.key + ".");
			}
		thePreferences.push (thePreference);
		if (divPrefsPanel !== undefined) {
			fillPreferences ();
			}
		}
	function setFromPanel (theKey, theValue) {
		flSettingFromPanel = true; //the panel isn't redrawn under the reader's hand
		try {
			setPref (theKey, theValue);
			}
		finally {
			flSettingFromPanel = false;
			}
		}
	function getPreferenceControl (thePreference) {
		const theValue = getPref (thePreference.key);
		var theControl;
		switch (thePreference.type) {
			case "select":
				theControl = document.createElement ("select");
				(thePreference.options || []).forEach (function (theOption) { //a string, or {value, label}
					const optionPref = document.createElement ("option");
					const optionValue = (typeof theOption === "object") ? theOption.value : theOption;
					optionPref.value = String (optionValue);
					optionPref.textContent = (typeof theOption === "object") ? ((theOption.label === undefined) ? theOption.value : theOption.label) : theOption;
					optionPref.selected = optionValue === theValue;
					theControl.appendChild (optionPref);
					});
				theControl.addEventListener ("change", function () {
					const theOption = (thePreference.options || []) [theControl.selectedIndex];
					setFromPanel (thePreference.key, (typeof theOption === "object") ? theOption.value : theOption); //the option's own value, a number stays a number
					});
				break;
			case "range":
				theControl = document.createElement ("span");
				theControl.className = "spanPrefRange";
				const inputRange = document.createElement ("input"), spanPrefRangeValue = document.createElement ("span");
				inputRange.type = "range";
				inputRange.min = (thePreference.min === undefined) ? 0 : thePreference.min;
				inputRange.max = (thePreference.max === undefined) ? 100 : thePreference.max;
				inputRange.step = (thePreference.step === undefined) ? 1 : thePreference.step;
				inputRange.value = (theValue === undefined) ? inputRange.min : theValue;
				spanPrefRangeValue.className = "spanPrefRangeValue";
				spanPrefRangeValue.textContent = inputRange.value;
				inputRange.addEventListener ("input", function () {
					spanPrefRangeValue.textContent = inputRange.value;
					setFromPanel (thePreference.key, Number (inputRange.value));
					});
				theControl.appendChild (inputRange);
				theControl.appendChild (spanPrefRangeValue);
				break;
			case "text":
				theControl = document.createElement ("input");
				theControl.type = "text";
				theControl.spellcheck = false;
				theControl.value = (theValue === undefined) ? "" : theValue;
				theControl.addEventListener ("change", function () {
					setFromPanel (thePreference.key, theControl.value);
					});
				break;
			default: //checkbox
				theControl = document.createElement ("input");
				theControl.type = "checkbox";
				theControl.checked = theValue === true;
				theControl.addEventListener ("change", function () {
					setFromPanel (thePreference.key, theControl.checked);
					});
				break;
			}
		const theInput = (thePreference.type === "range") ? theControl.querySelector ("input") : theControl;
		theInput.classList.add ("inputPref");
		theInput.dataset.key = thePreference.key;
		theInput.id = "idPref-" + thePreference.key.replace (/[^A-Za-z0-9_-]/g, "-");
		return (theControl);
		}
	const prefsSectionOrder = [ //12/5/26 by CC -- the order the Preferences panel is read in. The features register in the order of their folders' names, which put Pages that link here second and Text size last; with every section there the panel reads better from how the page looks, to reading it, to what's kept, to the rest. A section that isn't named here comes after these, in the order it was registered
		"General",
		"Text size", "Stylesheet", "Sites", //how the page looks
		"Reading position", "Paging", "Outline", "Focus mode", "Read aloud", "Link previews", "Highlights", //reading it
		"Pages that link here", "Feeds", "Library", //what's found and kept
		"Editor", "Tabs and printing", "Privacy"
		];
	function fillPreferences () { //the registered preferences, by section: the sections in prefsSectionOrder first, then the rest in the order they first appeared
		const divPrefsBody = divPrefsPanel.querySelector (".divPrefsBody");
		var theSections = [];
		thePreferences.forEach (function (thePreference) {
			const theSection = (thePreference.section === undefined) ? "General" : thePreference.section;
			if (theSections.indexOf (theSection) === -1) {
				theSections.push (theSection);
				}
			});
		theSections = prefsSectionOrder.filter (function (theSection) { //12/5/26 by CC
			return (theSections.indexOf (theSection) !== -1);
			}).concat (theSections.filter (function (theSection) {
				return (prefsSectionOrder.indexOf (theSection) === -1);
				}));
		divPrefsBody.innerHTML = "";
		theSections.forEach (function (theSection) {
			const divPrefsSection = document.createElement ("div");
			divPrefsSection.className = "divPrefsSection";
			const divPrefsSectionTitle = document.createElement ("div");
			divPrefsSectionTitle.className = "divPrefsSectionTitle";
			divPrefsSectionTitle.textContent = theSection;
			divPrefsSection.appendChild (divPrefsSectionTitle);
			thePreferences.forEach (function (thePreference) {
				if (((thePreference.section === undefined) ? "General" : thePreference.section) === theSection) {
					const divPref = document.createElement ("div");
					divPref.className = "divPref divPref-" + ((thePreference.type === undefined) ? "checkbox" : thePreference.type);
					divPref.dataset.key = thePreference.key;
					const theControl = getPreferenceControl (thePreference);
					const divPrefText = document.createElement ("div");
					divPrefText.className = "divPrefText";
					const labelPref = document.createElement ("label");
					labelPref.className = "labelPref";
					labelPref.htmlFor = ((thePreference.type === "range") ? theControl.querySelector ("input") : theControl).id;
					labelPref.textContent = (thePreference.label === undefined) ? thePreference.key : thePreference.label;
					divPrefText.appendChild (labelPref);
					if (thePreference.description !== undefined) {
						const divPrefDescription = document.createElement ("div");
						divPrefDescription.className = "divPrefDescription";
						divPrefDescription.textContent = thePreference.description;
						divPrefText.appendChild (divPrefDescription);
						}
					const divPrefControl = document.createElement ("div");
					divPrefControl.className = "divPrefControl";
					divPrefControl.appendChild (theControl);
					divPref.appendChild (divPrefText);
					divPref.appendChild (divPrefControl);
					divPrefsSection.appendChild (divPref);
					}
				});
			divPrefsBody.appendChild (divPrefsSection);
			});
		}
	function hidePreferences () {
		if (divPrefsPanel !== undefined) {
			divPrefsPanel.remove ();
			divPrefsPanel = undefined;
			}
		}
	function showPreferences () { //Preferences... in the app's menu and the three-dots menu

		/*  A panel over the window, the look of the three-dots menu and the
			stylesheets panel, in the dialogs' font. There's no Save button:
			a change is the reader's as it's made, the way the stylesheet
			pills work. Escape, the x, or a click outside closes it.  */

		if (divPrefsPanel !== undefined) {
			return;
			}
		document.querySelector (".divMoreMenu").classList.remove ("showing"); //12/5/26 by CC -- asked for from the menu bar while the three-dots menu was open: the menu doesn't stay open under the panel
		divPrefsPanel = document.createElement ("div");
		divPrefsPanel.className = "divPrefsPanel";
		const divPrefsBox = document.createElement ("div");
		divPrefsBox.className = "divPrefsBox";
		const divPrefsHeader = document.createElement ("div");
		divPrefsHeader.className = "divPrefsHeader";
		const spanPrefsTitle = document.createElement ("span");
		spanPrefsTitle.className = "spanPrefsTitle";
		spanPrefsTitle.textContent = "Preferences";
		const iPrefsClose = document.createElement ("i");
		iPrefsClose.className = "fas fa-times buttonPrefsClose";
		iPrefsClose.title = "Close";
		iPrefsClose.addEventListener ("click", hidePreferences);
		divPrefsHeader.appendChild (spanPrefsTitle);
		divPrefsHeader.appendChild (iPrefsClose);
		const divPrefsBody = document.createElement ("div");
		divPrefsBody.className = "divPrefsBody";
		divPrefsBox.appendChild (divPrefsHeader);
		divPrefsBox.appendChild (divPrefsBody);
		divPrefsPanel.appendChild (divPrefsBox);
		divPrefsPanel.addEventListener ("click", function (event) {
			if (event.target === divPrefsPanel) { //outside the box
				hidePreferences ();
				}
			event.stopPropagation ();
			});
		document.body.appendChild (divPrefsPanel);
		fillPreferences ();
		}

	//getting around

	function apiLoadUrl (theUrl, theOptions) { //{newTab, background}
		if ((theOptions !== undefined) && (theOptions.newTab === true)) {
			openUrlInNewTab (theUrl, theOptions.background === true);
			}
		else {
			loadUrl (currentTab (), theUrl);
			}
		}
	function apiFollowLink (theUrl, theOptions) { //as if the reader had clicked a link to it: an HTML page goes to their other browser, a mirrored site's page comes from the mirror. {newTab}: behind this tab, a cmd-click
		followLink (currentTab (), theUrl, (theOptions !== undefined) && (theOptions.newTab === true));
		}

	function getNeighbors (theTab) { //{urlPrev, urlNext}, whole addresses: the pages the arrows above the page go to, from the page's front matter or else the site's table of contents; either can be undefined
		if (theTab === undefined) {
			theTab = currentTab ();
			}
		const theFrontMatter = (theTab.frontMatter === undefined) ? {} : theTab.frontMatter;
		var theNeighbors = {urlPrev: theFrontMatter.urlPrev, urlNext: theFrontMatter.urlNext}; //as fillPageHeader in index.js chooses them
		if ((theNeighbors.urlPrev === undefined) && (theNeighbors.urlNext === undefined) && (theTab.tocNeighbors !== undefined)) {
			theNeighbors = theTab.tocNeighbors;
			}
		function getWholeUrl (theUrl) {
			if (theUrl === undefined) {
				return (undefined);
				}
			try {
				return (new URL (theUrl, theTab.url).href);
				}
			catch (err) {
				return (theUrl);
				}
			}
		return ({urlPrev: getWholeUrl (theNeighbors.urlPrev), urlNext: getWholeUrl (theNeighbors.urlNext)});
		}
	function goNeighbor (theDirection) { //"prev" or "next": as a click on that arrow; false when the page has no neighbor there
		const theTab = currentTab ();
		if (theTab.url === undefined) {
			return (false);
			}
		const theNeighbors = getNeighbors (theTab);
		const theUrl = (theDirection === "prev") ? theNeighbors.urlPrev : theNeighbors.urlNext;
		if (theUrl === undefined) {
			return (false);
			}
		followLink (theTab, theUrl, false);
		return (true);
		}
	function apiMoveTab (ixFrom, ixTo) { //as a tab dragged along the strip; false when there's no such place
		if (!Number.isInteger (ixFrom) || !Number.isInteger (ixTo) || (ixFrom < 0) || (ixFrom >= tabs.length) || (ixTo < 0) || (ixTo >= tabs.length)) {
			return (false);
			}
		if (ixFrom !== ixTo) {
			moveTab (ixFrom, ixTo);
			}
		return (true);
		}

	function getStylesheets () { //12/5/26 by CC -- the stylesheets in the reader's folder, as the panel last listed them: [{name, title}]
		return (theStylesheets.map (function (item) {
			return ({name: item.name, title: item.title});
			}));
		}
	function setStylesheet (theName) { //12/5/26 by CC -- a feature chooses the stylesheet, as a pill in the panel does but with no fade: a promise, true when it's in, false when there's none by that name

		/*  For a feature that picks the stylesheet by where the reader
			is, when a page is shown. The column is blank from the call
			until the stylesheet and its fonts are in, the way it is for
			a pill, so the page is drawn once, in the new one. A file on
			the reader's disk doesn't send the load event, so the link's
			sheet is watched too; see switchStylesheet in index.js.  */

		if (getStylesheet (theName) === undefined) {
			return (Promise.resolve (false));
			}
		if (theName === nameStylesheet) {
			return (Promise.resolve (true));
			}
		const theOldSheet = linkStylesheet.sheet;
		nameStylesheet = theName;
		document.body.classList.add ("stylesheetSwitching");
		applyStylesheet (false);
		return (new Promise (function (resolve) {
			var flLoaded = false, flShown = false;
			function showPage () {
				if (!flShown) {
					flShown = true;
					if (nameStylesheet === theName) { //no other was chosen while this one loaded; the last one asked for shows the page
						document.body.classList.remove ("stylesheetSwitching");
						fire ("stylesheetChanged", {name: theName, flByFeature: true});
						}
					resolve (true);
					}
				}
			function stylesheetLoaded () {
				if (!flLoaded) {
					flLoaded = true;
					clearInterval (theWatcher);
					balancePageArrows ();
					requestAnimationFrame (function () {
						document.fonts.ready.then (showPage);
						});
					}
				}
			const theWatcher = setInterval (function () {
				const theSheet = linkStylesheet.sheet;
				if ((theSheet !== null) && (theSheet !== theOldSheet)) {
					stylesheetLoaded ();
					}
				}, 10);
			linkStylesheet.addEventListener ("load", stylesheetLoaded, {once: true});
			linkStylesheet.addEventListener ("error", stylesheetLoaded, {once: true});
			setTimeout (function () {
				clearInterval (theWatcher);
				showPage ();
				}, 3000);
			}));
		}

	function addInternalPage (theName) { //12/5/26 by CC -- bonbon://name becomes an address of the app's own, a page a feature supplies; answers the address

		/*  A feature can't take the window to a page of its own (see The
			window stays put in docs/features.md), and shouldn't want to:
			a page of its own belongs in a tab, with the tab's history,
			like any page. The address is all the shell has to know
			about. Everything that loads a page goes through fixUrl in
			index.js, which puts http:// before anything it doesn't know;
			here it learns to leave a registered bonbon:// address alone.
			The page itself comes from the feature's main.js, which
			answers for the address in context.onPageFetched.  */

		if ((typeof theName !== "string") || !/^[a-z][a-z0-9-]*$/.test (theName)) {
			throw new Error ("addInternalPage needs a name of lower case letters, digits and dashes.");
			}
		if (theInternalPages.length === 0) {
			const fixUrlBefore = window.fixUrl;
			window.fixUrl = function (theUrl) {
				const theMatch = /^bonbon:\/\/([a-z0-9-]+)/i.exec (String (theUrl).trim ());
				if ((theMatch !== null) && (theInternalPages.indexOf (theMatch [1].toLowerCase ()) !== -1)) {
					return (String (theUrl).trim ());
					}
				return (fixUrlBefore (theUrl));
				};
			}
		if (theInternalPages.indexOf (theName) === -1) {
			theInternalPages.push (theName);
			}
		return ("bonbon://" + theName);
		}

	function setPage (theTab, thePage) { //12/5/26 by CC -- a feature puts a page it had the app convert in a tab, in place of the one there: thePage is {frontMatter, html, source}, the shape getPage answers with. It goes through what a loaded page goes through, the macros and, when the tab is in front, showCurrentTab, so pictures are captioned and floated and pageShown fires. The address and the history stay as they are. For an editor's preview
		if ((theTab === undefined) || (theTab.url === undefined) || (thePage === undefined) || (thePage === null) || (typeof thePage.html !== "string")) {
			return (false);
			}
		const theFrontMatter = ((typeof thePage.frontMatter === "object") && (thePage.frontMatter !== null)) ? thePage.frontMatter : {};
		theTab.html = expandMacros (thePage.html, theFrontMatter, theTab.url);
		theTab.source = thePage.source;
		theTab.frontMatter = theFrontMatter;
		theTab.kind = undefined;
		theTab.title = (theFrontMatter.title !== undefined) ? theFrontMatter.title : theTab.url; //as loadUrl names it
		if (theTab === currentTab ()) {
			theTab.scrollY = window.scrollY; //the reader stays where they were
			showCurrentTab ();
			}
		else {
			buildTabBar ();
			}
		return (true);
		}

	var theLeaveGuards = []; //12/5/26 by CC -- what addLeaveGuard was given
	function addLeaveGuard (theFunction) { //12/5/26 by CC -- theFunction ({tab, urlNext, flClosing, flFromHistory}, proceed) is asked before a tab with a page in it loads another (a reload too) or closes. When it answers true the tab stays as it is, and the feature calls proceed () later if the reader says to go on (unsaved changes, say). Not asked when the window closes: that's the window's own beforeunload
		theLeaveGuards.push (theFunction);
		}
	function mayLeave (theTab, urlNext, flFromHistory, proceed) { //false when a guard is holding the tab
		if ((theTab === undefined) || (theTab.url === undefined)) {
			return (true);
			}
		const theInfo = {tab: theTab, urlNext, flClosing: urlNext === undefined, flFromHistory: flFromHistory === true};
		return (!theLeaveGuards.some (function (theFunction) {
			try {
				return (theFunction (theInfo, proceed) === true);
				}
			catch (err) {
				reportError ("A feature's leave guard failed", err);
				return (false);
				}
			}));
		}
	var theHistoryPlaces = new WeakMap (); //12/5/26 by CC -- tab -> the ixHistory of the page it's showing, noted here because Back and Forward move ixHistory before they ask for the page
	function noteHistoryPlace (theTab) {
		if ((typeof theTab === "object") && (theTab !== null)) {
			theHistoryPlaces.set (theTab, theTab.ixHistory);
			}
		}
	function guardLeaving () { //start: the shell's loadUrl and closeTab ask the guards first. Done here, around the shell's own functions, so index.js isn't edited; every caller there reaches them by these names
		const loadUrlUnguarded = loadUrl, closeTabUnguarded = closeTab;
		loadUrl = function (theTab, theUrl, flFromHistory, ...theRest) {

			/*  12/5/26 by CC -- goBack and goForward change the tab's
				ixHistory and then call this. If a guard holds the tab,
				and the reader says Cancel, the tab would be left showing
				one page with its history pointing at another: the arrows
				wrong, the next Back skipping a page, and tabs.json saying
				to reopen the wrong one. So while the guards are asked
				ixHistory is put back to the page that's showing, and it
				moves again only when the load goes ahead.  */

			const flTab = (typeof theTab === "object") && (theTab !== null);
			const ixAsked = (flTab) ? theTab.ixHistory : undefined, ixShown = (flTab) ? theHistoryPlaces.get (theTab) : undefined;
			const flMoved = (flFromHistory === true) && (ixShown !== undefined) && (ixShown !== ixAsked);
			function proceed () {
				if (flMoved) {
					theTab.ixHistory = ixAsked;
					}
				loadUrlUnguarded (theTab, theUrl, flFromHistory, ...theRest);
				noteHistoryPlace (theTab);
				}
			if (theLeaveGuards.length === 0) {
				proceed ();
				return;
				}
			if (flMoved) {
				theTab.ixHistory = ixShown;
				}
			if (mayLeave (theTab, fixUrl (String (theUrl)), flFromHistory, proceed)) {
				proceed ();
				}
			};
		closeTab = function (ix) {
			const theTab = tabs [ix];
			function proceed () {
				const ixNow = tabs.indexOf (theTab); //the tabs may have moved while the reader was asked
				if (ixNow !== -1) {
					closeTabUnguarded (ixNow);
					}
				}
			if ((theLeaveGuards.length === 0) || mayLeave (theTab, undefined, false, proceed)) {
				closeTabUnguarded (ix);
				}
			};
		}

	function catchUnwiredLinks () {

		/*  A link in the shell is supposed to be wired, wireLinks in
			index.js, so a click on it loads its page in the tab. One
			that isn't, a link a feature drew in a panel and forgot to
			pass to bonbon.wireLinks, would send the whole window to its
			address. The app stops that, see NO NAVIGATION in main.js;
			this is so it never gets that far, and the link does what
			the reader meant. The click is seen here on its way down,
			and a function is put on the link that runs after the
			link's own: if nothing has taken the click by then, it's
			followed as a wired link is, a cmd-click in a new tab
			behind. The Download link on a file's page is left alone,
			its click is the browser's, and so is a link that goes
			nowhere, to a place in the shell itself.  */

		document.addEventListener ("click", function (event) {
			const theLink = ((event.target === null) || (event.target.closest === undefined)) ? null : event.target.closest ("a[href]");
			if (theLink === null) {
				return;
				}
			theLink.addEventListener ("click", function (event) {
				const theUrl = theLink.href;
				if (event.defaultPrevented || theLink.classList.contains ("aPageDownload")) {
					return;
					}
				if (!/^(https?|file):/i.test (theUrl) || (urlWithoutHash (theUrl) === urlWithoutHash (window.location.href))) {
					return;
					}
				event.preventDefault ();
				followLink (currentTab (), theUrl, event.metaKey);
				}, {once: true});
			}, true);
		}

	//startup

	function copyTable (theTable) { //a table of prefs as the app sent it, without a prototype
		const theCopy = Object.create (null);
		if ((typeof theTable === "object") && (theTable !== null)) {
			Object.keys (theTable).forEach (function (x) {
				theCopy [x] = theTable [x];
				});
			}
		return (theCopy);
		}

	function loadFeature (theFeature) { //a promise, settled when the feature's renderer.js has run; its stylesheet is linked on the way
		return (new Promise (function (resolve) {
			if (theFeature.urlStyle !== undefined) {
				const linkFeature = document.createElement ("link");
				linkFeature.rel = "stylesheet";
				linkFeature.className = "linkFeature";
				linkFeature.dataset.feature = theFeature.slug;
				linkFeature.href = theFeature.urlStyle;
				document.head.appendChild (linkFeature);
				}
			if (theFeature.urlRenderer === undefined) {
				resolve ();
				}
			else {
				const scriptFeature = document.createElement ("script");
				scriptFeature.className = "scriptFeature";
				scriptFeature.dataset.feature = theFeature.slug;
				scriptFeature.async = false; //they run in order, by name
				scriptFeature.addEventListener ("load", resolve);
				scriptFeature.addEventListener ("error", function () {
					console.log ("%cCan't load the " + theFeature.slug + " feature's renderer.js.", "color: red");
					resolve ();
					});
				scriptFeature.src = theFeature.urlRenderer;
				document.body.appendChild (scriptFeature);
				}
			}));
		}
	function start () { //index.js, at startup, when it has the config and the reader's stylesheet is linked: a promise, settled when every feature's renderer.js has run

		/*  The features' stylesheets go in the head after the reader's
			stylesheet and before the reader's own CSS (urlUserCss), which
			is added after this and stays last. So a feature's rule beats
			the page stylesheet's when they weigh the same, and the
			reader's own CSS beats both.  */

		if (window.mdBrowser.getFeatures === undefined) { //the demo, a page in someone's browser, has no features
			return (Promise.resolve ());
			}
		addMoreMenuItem ("divMoreMenuPreferences", "Preferences...", showPreferences, document.querySelector (".divMoreMenuItem[data-command='openDataFolder']"));
		document.addEventListener ("keydown", function (event) {
			if ((event.key === "Escape") && (divPrefsPanel !== undefined)) {
				hidePreferences ();
				event.preventDefault (); //12/5/26 by CC -- the Escape is used, see isPanelOpen
				}
			});
		catchUnwiredLinks ();
		guardLeaving (); //12/5/26 by CC -- see addLeaveGuard
		window.addEventListener ("beforeunload", windowWillClose); //the shell never goes to another page, see NO NAVIGATION in main.js, so this is the window closing
		return (window.mdBrowser.getPrefs ().then (function (jstruct) {
			thePrefs = {prefs: copyTable (jstruct.prefs), sites: copyTable (jstruct.sites)};
			Object.keys (thePrefs.sites).forEach (function (theSite) {
				thePrefs.sites [theSite] = copyTable (thePrefs.sites [theSite]);
				});
			return (window.mdBrowser.getFeatures ());
			}).then (function (theFeatures) {
				api.features = theFeatures.map (function (theFeature) {
					return (theFeature.slug);
					});
				return (Promise.all (theFeatures.map (loadFeature)));
				}));
		}

	function isPanelOpen () { //12/5/26 by CC -- is something up that the keys belong to, and not the page under it?

		/*  With every feature on there are a dozen things that can be
			over the page: the shell's find bar, menus and Preferences,
			and the features' own panels, palettes and questions. A
			feature that listens for a key on the whole window (the
			arrow keys that turn the page, say) has to leave it alone
			while one is up, and can't know every other feature's class
			names. So: a feature gives what it draws over the page the
			attribute data-bonbon-panel, and asks here.

			The Escape key has a rule to go with it. Whoever uses an
			Escape, to close a panel or stop something, calls
			event.preventDefault (); a listener that would do something
			bigger with it (leave focus mode) listens on the window, so
			it hears the key last, and passes over one that's been used.
			One Escape, one thing.  */

		if (document.querySelector (".divFindBar.showing, .divSearchBar.showing, .divStylesheetsPanel.showing, .divMoreMenu.showing, .divTypeahead.showing, .divPrefsPanel, .modal.in") !== null) { //the shell's own
			return (true);
			}
		return (Array.from (document.querySelectorAll ("[data-bonbon-panel]")).some (function (theElement) { //a feature's, when it's in the window and not display: none
			return (theElement.getClientRects ().length > 0);
			}));
		}

	addPreference ({section: "General", key: "flBookmarksBar", label: "Show the bookmarks bar", description: "The row of bookmarks under the address bar.", type: "checkbox"});
	addPreference ({section: "General", key: "flCalendar", label: "Show the calendar", description: "Beside the page, on a site whose table of contents is laid out by date.", type: "checkbox"});
	addPreference ({section: "General", key: "flOpenPdfsInSystemViewer", label: "Open PDFs in the system's PDF viewer", description: "Otherwise a PDF shows in the tab.", type: "checkbox"});

	const api = {
		features: [], //the slugs of the features that were found, assigned by start
		on, off, fire,
		addCommand, setCommandState, runCommand,
		addToolbarButton,
		addSidebarPanel, refreshSidebar, showSidebarPanel,
		prefs: {
			get: getPref,
			set: setPref,
			getForSite: getPrefForSite,
			setForSite: setPrefForSite,
			onChange: function (theFunction) { //theFunction (key, value, site): site is the origin for a pref kept per site, undefined otherwise
				prefListeners.push (theFunction);
				}
			},
		addPreference, showPreferences, hidePreferences,
		isPanelOpen, //12/5/26 by CC
		currentTab: function () {
			return (currentTab ());
			},
		setAnchor: function (theTab, theId) { //12/5/26 by CC -- the tab's address gets #theId, the way a link to a place in the page does it: the address bar, the saved tabs, anchorFollowed. The caller scrolls
			if (theTab.url !== undefined) {
				theTab.url = urlWithoutHash (theTab.url) + "#" + theId;
				if (theTab === currentTab ()) {
					inputAddress.value = theTab.url;
					}
				saveTabs ();
				fire ("anchorFollowed", {tab: theTab, url: theTab.url});
				}
			},
		getTabs: function () { //the shell's own list, in the order of the tab strip; look, don't reorder
			return (tabs);
			},
		getPageInfo, getNeighbors,
		getPageElement: function () { //.divPage, what came from the Markdown; it's filled again each time a page is shown
			return (divPage);
			},
		getPageColumn: function () { //.divPageColumn, the header the browser draws and the page under it
			return (divPageColumn);
			},
		getConfig: function () {
			return (config);
			},
		getStylesheetName: function () { //"basic", "book"...
			return (nameStylesheet);
			},
		getStylesheets, setStylesheet, //12/5/26 by CC
		loadUrl: apiLoadUrl,
		followLink: apiFollowLink,
		getMirrorUrl: function (theTab, theUrl) { //12/5/26 by CC -- for link-preview: where a click on a link to theUrl really goes when the tab's site holds the Markdown copy of the linked one; undefined when it doesn't
			return (getMirrorUrl ((theTab === undefined) ? currentTab () : theTab, theUrl));
			},
		goBack: function () { //the tab's own history, as the arrows in the address bar
			goBack ();
			},
		goForward: function () {
			goForward ();
			},
		goNeighbor,
		reload: function () {
			reload ();
			},
		newTab: function () { //an empty tab, in front, as Cmd-T; answers it
			openNewTab ();
			return (currentTab ());
			},
		moveTab: apiMoveTab,
		addInternalPage,
		setPage, addLeaveGuard, //12/5/26 by CC
		switchToTab: function (ix) {
			switchToTab (ix);
			},
		closeTab: function (ix) {
			closeTab ((ix === undefined) ? ixCurrentTab : ix);
			},
		redrawPage: function () { //the current tab's page, put in the window again; pageShown fires
			showCurrentTab ();
			},
		updateChromeHeight: function () { //after a feature shows, hides or adds to the chrome: --chromeHeight is measured again, and the page starts under it
			setPageTop ();
			},
		wireLinks: function (theContainer) { //the links in something a feature drew load in the tab, as the page's do
			wireLinks (theContainer);
			},
		invoke: function (theChannel, ...theArgs) { //the feature's own main.js: "slug.name", what context.handle (name) registered
			return (window.mdBrowser.featureInvoke (theChannel, ...theArgs));
			},
		start, pageDrawn, pageShown, pageLoaded, pageLoadFailed, pageWillUnload, linkHovered, drawSidebar, handleAppCommand //for index.js, not for features
		};
	return (api);
	}

window.bonbon = startFeatureApi ();
