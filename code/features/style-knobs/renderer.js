/*  style-knobs -- 12/5/26 by CC

	A little say over the stylesheet the reader chose: how wide the
	column is, how far apart the lines are, which font the text is in,
	and whether it's justified. The controls are under the pills in the
	stylesheets panel (the A in the address bar), and in Preferences.

	A knob that hasn't been touched isn't there at all: the stylesheet's
	own value shows. One that has is a class and a CSS variable on the
	page column (.divPageColumn), and the rules in style.css read them.
	Those rules weigh what a stylesheet's own .page rule weighs and come
	after it, so they win over the stylesheet; the reader's own CSS
	(urlUserCss) comes after them, so it wins over the knobs. Nothing is
	set outside the column: the chrome keeps its own look.

	The panel is emptied and filled with pills each time it opens
	(showStylesheetsPanel in index.js), so the knobs are put back each
	time, when the shell says stylesheetsPanelShown.

	12/5/26 by CC -- after the review. The reader's own CSS that sets the
	font or the line height on the body, where the stylesheets set them,
	used to lose to a knob, which sits on .page, nearer the text. Now
	it's read (styleKnobsGetUserCssSets) and the knob steps aside; the
	panel says so. Over a listing or a picture, where the knobs have
	nothing to turn, the panel says that too. And Justify gives the page
	a language, which hyphens need.  */

const styleKnobsWidthMin = 24, styleKnobsWidthMax = 80, styleKnobsWidthStep = 2; //rem, the unit the stylesheets set .page's max-width in
const styleKnobsLineHeightMin = 1.1, styleKnobsLineHeightMax = 2.4, styleKnobsLineHeightStep = 0.05;
const styleKnobsKeys = ["style-knobs.width", "style-knobs.lineHeight", "style-knobs.font", "style-knobs.flJustify"];
const styleKnobsOwnLabel = "The stylesheet's own";

const styleKnobsFonts = [ //fname: the file in the stylesheets folder's fonts folder with the font's faces, for the four that come with the app
	{value: "", label: styleKnobsOwnLabel},
	{value: "eb-garamond", label: "EB Garamond", family: "\"EB Garamond\", Garamond, Georgia, serif", fname: "eb-garamond.css"},
	{value: "source-serif-4", label: "Source Serif", family: "\"Source Serif 4\", Georgia, \"Times New Roman\", serif", fname: "source-serif-4.css"},
	{value: "libre-franklin", label: "Libre Franklin", family: "\"Libre Franklin\", \"Helvetica Neue\", Arial, sans-serif", fname: "libre-franklin.css"},
	{value: "ibm-plex-mono", label: "IBM Plex Mono", family: "\"IBM Plex Mono\", ui-monospace, Menlo, Consolas, monospace", fname: "ibm-plex-mono.css"},
	{value: "serif", label: "System serif", family: "ui-serif, Georgia, \"Times New Roman\", Times, serif"},
	{value: "sans", label: "System sans-serif", family: "system-ui, -apple-system, \"Segoe UI\", Roboto, Helvetica, Arial, sans-serif"},
	{value: "mono", label: "System monospace", family: "ui-monospace, \"SF Mono\", Menlo, Consolas, monospace"}
	];

function styleKnobsRound (theNumber) { //two places, so 1.1 plus eleven steps of 0.05 is 1.65 and not 1.6500000000000001
	return (Math.round (theNumber * 100) / 100);
	}
function styleKnobsGetNumber (theKey, theMin, theMax) { //the pref when it's a number the slider could have made, otherwise 0: the stylesheet's own
	const theValue = bonbon.prefs.get (theKey);
	if ((typeof theValue !== "number") || !isFinite (theValue) || (theValue < theMin) || (theValue > theMax)) {
		return (0);
		}
	return (styleKnobsRound (theValue));
	}
function styleKnobsGetFont (theValue) { //the font with this name in the list, or the first, the stylesheet's own
	var theFont = styleKnobsFonts [0];
	styleKnobsFonts.forEach (function (item) {
		if (item.value === theValue) {
			theFont = item;
			}
		});
	return (theFont);
	}
function styleKnobsGetSettings () { //what the prefs say, with anything that isn't a setting read as the stylesheet's own
	return ({
		width: styleKnobsGetNumber ("style-knobs.width", styleKnobsWidthMin, styleKnobsWidthMax),
		lineHeight: styleKnobsGetNumber ("style-knobs.lineHeight", styleKnobsLineHeightMin, styleKnobsLineHeightMax),
		font: styleKnobsGetFont (bonbon.prefs.get ("style-knobs.font")),
		flJustify: bonbon.prefs.get ("style-knobs.flJustify") === true
		});
	}

function styleKnobsSetVariable (theColumn, theClass, theVariable, theValue) { //one knob on the column: the class says it's set, the variable says to what; undefined takes both away
	theColumn.classList.toggle (theClass, theValue !== undefined);
	if (theValue === undefined) {
		theColumn.style.removeProperty (theVariable);
		}
	else {
		theColumn.style.setProperty (theVariable, theValue);
		}
	}
function styleKnobsLinkFont (theFont) { //the faces of one of the app's fonts, from the fonts folder beside the stylesheet in use; a stylesheet that doesn't use the font never linked them
	const linkStylesheet = document.querySelector (".linkStylesheet");
	var linkFont = document.querySelector (".linkStyleKnobsFont"), urlFont;
	if ((theFont.fname !== undefined) && (linkStylesheet !== null) && linkStylesheet.href) {
		try {
			urlFont = new URL ("fonts/" + theFont.fname, linkStylesheet.href.split ("?") [0]).href;
			}
		catch (err) {
			}
		}
	if (urlFont === undefined) {
		if (linkFont !== null) {
			linkFont.remove ();
			}
		return;
		}
	if (linkFont === null) {
		linkFont = document.createElement ("link");
		linkFont.rel = "stylesheet";
		linkFont.className = "linkStyleKnobsFont";
		document.head.insertBefore (linkFont, document.head.firstChild); //only @font-face rules, so where it is doesn't matter; first, so the reader's own CSS stays last
		}
	if (linkFont.href !== urlFont) {
		linkFont.href = urlFont;
		}
	}
function styleKnobsGetUserCssSets () { //12/5/26 by CC -- {flFont, flLineHeight}: what the reader's own CSS (urlUserCss) sets on the body or the root, where the stylesheets set them. A knob is on .page, nearer the text, and would win over that though it comes first; the reader's CSS is supposed to win, so the knob steps aside. Own CSS that names .page wins by itself, coming last
	const theSets = {flFont: false, flLineHeight: false}, styleUserCss = document.querySelector (".styleUserCss");
	function isRootSelector (theSelector) {
		return ((theSelector === "body") || (theSelector === "html") || (theSelector === ":root") || (theSelector === "html body"));
		}
	function visit (theRules) {
		Array.prototype.forEach.call (theRules, function (theRule) {
			if (theRule.media !== undefined) { //@media: only when it's so now (dark, a narrow window)
				if (!window.matchMedia (theRule.media.mediaText).matches) {
					return;
					}
				}
			if ((theRule.selectorText !== undefined) && (theRule.style !== undefined)) {
				if (theRule.selectorText.split (",").some (function (item) {
					return (isRootSelector (item.trim ().toLowerCase ()));
					})) {
					if ((theRule.style.fontFamily !== "") || (theRule.style.getPropertyValue ("--font-body") !== "")) { //font-family, the font shorthand, or the stylesheets' variable
						theSets.flFont = true;
						}
					if (theRule.style.lineHeight !== "") {
						theSets.flLineHeight = true;
						}
					}
				}
			if ((theRule.cssRules !== undefined) && (theRule.cssRules !== null) && (theRule.cssRules.length > 0)) { //@media, @supports, @layer
				visit (theRule.cssRules);
				}
			});
		}
	try {
		if ((styleUserCss !== null) && (styleUserCss.sheet !== null)) {
			visit (styleUserCss.sheet.cssRules);
			}
		}
	catch (err) { //CSS we can't read is CSS we don't step aside for
		}
	return (theSets);
	}
function styleKnobsSetLanguage (flJustify) { //12/5/26 by CC -- hyphens: auto does nothing in a page with no language, and the shell's has none. While Justify is on the page gets one: the front matter's lang or language, or else the reader's own. Taken away again when Justify is off; a language someone else put there is left alone
	const thePage = bonbon.getPageElement ();
	if ((thePage === null) || (thePage === undefined)) {
		return;
		}
	if (flJustify) {
		if (thePage.hasAttribute ("lang") && (thePage.dataset.styleKnobsLang === undefined)) {
			return;
			}
		const theInfo = bonbon.getPageInfo (), theFrontMatter = ((theInfo === undefined) || (theInfo.frontMatter === undefined) || (theInfo.frontMatter === null)) ? {} : theInfo.frontMatter;
		var theLanguage = (typeof theFrontMatter.lang === "string") ? theFrontMatter.lang : theFrontMatter.language;
		if ((typeof theLanguage !== "string") || !(/^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test (theLanguage.trim ()))) { //the front matter is the page's, not ours: only something shaped like en or pt-BR
			theLanguage = navigator.language;
			}
		thePage.lang = theLanguage.trim ();
		thePage.dataset.styleKnobsLang = "true";
		}
	else {
		if (thePage.dataset.styleKnobsLang !== undefined) {
			thePage.removeAttribute ("lang");
			delete thePage.dataset.styleKnobsLang;
			}
		}
	}
function styleKnobsHeadingsFollow () { //true when the stylesheet sets its headings in the font of its text (Basic, Book, Mono): then they change with it. Classic and Newsprint have a font of their own for headings, and keep it
	const theStyle = window.getComputedStyle (document.documentElement);
	const fontBody = theStyle.getPropertyValue ("--font-body").trim (), fontHead = theStyle.getPropertyValue ("--font-head").trim ();
	return ((fontBody.length > 0) && (fontBody === fontHead));
	}

function styleKnobsApply () { //the prefs, onto the page column and into the panel if it's open
	const theColumn = bonbon.getPageColumn ();
	if ((theColumn === null) || (theColumn === undefined)) {
		return;
		}
	const theSettings = styleKnobsGetSettings (), theUserCssSets = styleKnobsGetUserCssSets (); //12/5/26 by CC -- a knob the reader's own CSS has spoken for isn't put on the page; the pref stays
	const theFont = (theUserCssSets.flFont) ? styleKnobsFonts [0] : theSettings.font;
	styleKnobsSetVariable (theColumn, "styleKnobsWidth", "--styleKnobsWidth", (theSettings.width === 0) ? undefined : theSettings.width + "rem");
	styleKnobsSetVariable (theColumn, "styleKnobsLineHeight", "--styleKnobsLineHeight", ((theSettings.lineHeight === 0) || theUserCssSets.flLineHeight) ? undefined : String (theSettings.lineHeight));
	styleKnobsSetVariable (theColumn, "styleKnobsFont", "--styleKnobsFont", theFont.family);
	theColumn.classList.toggle ("styleKnobsFontHead", (theFont.family !== undefined) && styleKnobsHeadingsFollow ());
	theColumn.classList.toggle ("styleKnobsJustify", theSettings.flJustify);
	styleKnobsLinkFont (theFont);
	styleKnobsSetLanguage (theSettings.flJustify);
	styleKnobsUpdatePanel ();
	}

//the controls in the stylesheets panel

function styleKnobsMeasure () { //what the page has now, {width, lineHeight}, in the sliders' units; a value is undefined when there's nothing to measure, a picture or a listing say, where the column is the whole window
	const thePage = document.querySelector (".divPageColumn .page"), theMeasures = {width: undefined, lineHeight: undefined};
	if (thePage !== null) {
		const theStyle = window.getComputedStyle (thePage);
		const pxRem = parseFloat (window.getComputedStyle (document.documentElement).fontSize);
		const pxWidth = parseFloat (theStyle.maxWidth), pxLineHeight = parseFloat (theStyle.lineHeight), pxFont = parseFloat (theStyle.fontSize);
		if (!isNaN (pxWidth) && (pxRem > 0)) {
			theMeasures.width = styleKnobsRound (pxWidth / pxRem);
			}
		if (!isNaN (pxLineHeight) && (pxFont > 0)) {
			theMeasures.lineHeight = styleKnobsRound (pxLineHeight / pxFont);
			}
		}
	return (theMeasures);
	}
function styleKnobsUpdatePanel () { //the controls say what the prefs say; a slider that hasn't been set sits where the stylesheet has it, its number in gray
	const divStyleKnobs = document.querySelector (".divStylesheetsPanel .divStyleKnobs");
	if (divStyleKnobs === null) {
		return;
		}
	const theSettings = styleKnobsGetSettings (), theMeasures = styleKnobsMeasure (), theUserCssSets = styleKnobsGetUserCssSets ();
	function updateSlider (theName, theValue, theMeasure, getText, flUserCss) {
		const theInput = divStyleKnobs.querySelector (".inputStyleKnobs" + theName), spanValue = divStyleKnobs.querySelector (".spanStyleKnobs" + theName);
		const flSet = (theValue !== 0) && !flUserCss, theShown = (flSet) ? theValue : theMeasure; //12/5/26 by CC -- set by the reader's own CSS: the slider sits where that has it, and can't be moved
		theInput.disabled = flUserCss;
		if ((theShown !== undefined) && (Number (theInput.value) !== theShown)) {
			theInput.value = theShown;
			}
		spanValue.textContent = (theShown === undefined) ? "" : getText (theShown);
		spanValue.classList.toggle ("styleKnobsOwn", !flSet);
		}
	updateSlider ("Width", theSettings.width, theMeasures.width, function (theNumber) {
		return (theNumber + " rem");
		}, false);
	updateSlider ("LineHeight", theSettings.lineHeight, theMeasures.lineHeight, function (theNumber) {
		return (theNumber.toFixed (2));
		}, theUserCssSets.flLineHeight);
	const selectFont = divStyleKnobs.querySelector (".selectStyleKnobsFont");
	selectFont.value = theSettings.font.value;
	selectFont.disabled = theUserCssSets.flFont;
	divStyleKnobs.querySelector (".inputStyleKnobsJustify").checked = theSettings.flJustify;

	//12/5/26 by CC -- the line under the controls: why one of them does nothing just now
	const flInactive = document.body.classList.contains ("sourceShowing") || document.body.classList.contains ("imageShowing") || document.body.classList.contains ("pdfShowing"); //a listing, a picture, a PDF: the column is the whole window and the knobs have nothing to turn
	var theNote = "";
	if (flInactive) {
		theNote = "For a page. A listing or a picture has the whole window.";
		}
	else {
		if (theUserCssSets.flFont && theUserCssSets.flLineHeight) {
			theNote = "Line height and font are set by your own CSS.";
			}
		else {
			if (theUserCssSets.flFont) {
				theNote = "The font is set by your own CSS.";
				}
			if (theUserCssSets.flLineHeight) {
				theNote = "The line height is set by your own CSS.";
				}
			}
		}
	divStyleKnobs.classList.toggle ("styleKnobsInactive", flInactive);
	divStyleKnobs.classList.toggle ("styleKnobsUserCssFont", theUserCssSets.flFont && !flInactive);
	divStyleKnobs.classList.toggle ("styleKnobsUserCssLineHeight", theUserCssSets.flLineHeight && !flInactive);
	divStyleKnobs.querySelector (".divStyleKnobsNote").textContent = theNote;
	const flAnySet = (theSettings.width !== 0) || (theSettings.lineHeight !== 0) || (theSettings.font.family !== undefined) || theSettings.flJustify;
	divStyleKnobs.querySelector (".aStyleKnobsReset").classList.toggle ("styleKnobsIdle", !flAnySet); //out of sight, its place kept, so the panel doesn't change size
	}
function styleKnobsReset () { //every knob back to the stylesheet's own; the prefs are removed, not set to something
	styleKnobsKeys.forEach (function (theKey) {
		bonbon.prefs.set (theKey, undefined);
		});
	}
function styleKnobsGetPanelControls () { //the block under the pills: Width, Line height, Font, Justify and Reset
	const divStyleKnobs = document.createElement ("div");
	divStyleKnobs.className = "divStyleKnobs";
	function addLabel (theText, idControl) {
		const theLabel = document.createElement ("label");
		theLabel.className = "labelStyleKnobs";
		theLabel.htmlFor = idControl;
		theLabel.textContent = theText;
		divStyleKnobs.appendChild (theLabel);
		}
	function addSlider (theName, theText, theKey, theMin, theMax, theStep) {
		const theInput = document.createElement ("input"), spanValue = document.createElement ("span");
		addLabel (theText, "idStyleKnobs" + theName);
		theInput.type = "range";
		theInput.id = "idStyleKnobs" + theName;
		theInput.className = "inputStyleKnobs inputStyleKnobs" + theName;
		theInput.min = theMin;
		theInput.max = theMax;
		theInput.step = theStep;
		theInput.addEventListener ("input", function () { //live, as it's dragged
			bonbon.prefs.set (theKey, styleKnobsRound (Number (theInput.value)));
			});
		spanValue.className = "spanStyleKnobsValue spanStyleKnobs" + theName;
		divStyleKnobs.appendChild (theInput);
		divStyleKnobs.appendChild (spanValue);
		}
	addSlider ("Width", "Width", "style-knobs.width", styleKnobsWidthMin, styleKnobsWidthMax, styleKnobsWidthStep);
	addSlider ("LineHeight", "Line height", "style-knobs.lineHeight", styleKnobsLineHeightMin, styleKnobsLineHeightMax, styleKnobsLineHeightStep);

	const selectFont = document.createElement ("select");
	addLabel ("Font", "idStyleKnobsFont");
	selectFont.id = "idStyleKnobsFont";
	selectFont.className = "selectStyleKnobsFont";
	styleKnobsFonts.forEach (function (item) {
		const theOption = document.createElement ("option");
		theOption.value = item.value;
		theOption.textContent = item.label;
		selectFont.appendChild (theOption);
		});
	selectFont.addEventListener ("change", function () {
		bonbon.prefs.set ("style-knobs.font", (selectFont.value === "") ? undefined : selectFont.value);
		});
	divStyleKnobs.appendChild (selectFont);

	const divLastRow = document.createElement ("div"), labelJustify = document.createElement ("label"), inputJustify = document.createElement ("input"), aReset = document.createElement ("a");
	divLastRow.className = "divStyleKnobsLastRow";
	labelJustify.className = "labelStyleKnobs labelStyleKnobsJustify";
	inputJustify.type = "checkbox";
	inputJustify.className = "inputStyleKnobsJustify";
	inputJustify.addEventListener ("change", function () {
		bonbon.prefs.set ("style-knobs.flJustify", (inputJustify.checked) ? true : undefined);
		});
	labelJustify.appendChild (inputJustify);
	labelJustify.appendChild (document.createTextNode ("Justify"));
	aReset.className = "aStyleKnobsReset"; //no href: it isn't a link to anywhere, and the shell follows the ones that are
	aReset.textContent = "Reset";
	aReset.title = "Back to the stylesheet's own";
	aReset.tabIndex = 0;
	aReset.setAttribute ("role", "button");
	aReset.addEventListener ("click", styleKnobsReset);
	aReset.addEventListener ("keydown", function (event) {
		if ((event.key === "Enter") || (event.key === " ")) {
			event.preventDefault ();
			styleKnobsReset ();
			}
		});
	divLastRow.appendChild (labelJustify);
	divLastRow.appendChild (aReset);
	divStyleKnobs.appendChild (divLastRow);
	const divNote = document.createElement ("div"); //12/5/26 by CC -- empty, and so not there, unless a knob has nothing to turn
	divNote.className = "divStyleKnobsNote";
	divStyleKnobs.appendChild (divNote);
	return (divStyleKnobs);
	}
function styleKnobsPanelShown (theData) { //12/5/26 by CC -- the shell has filled the panel with pills and is about to place it under the A: the controls go under the pills. It was a MutationObserver on the panel and a call to the shell's positionStylesheetsPanel
	if ((theData === undefined) || (theData.element === undefined) || (theData.element === null)) {
		return;
		}
	if (theData.element.querySelector (".divStyleKnobs") === null) {
		theData.element.appendChild (styleKnobsGetPanelControls ());
		}
	styleKnobsUpdatePanel ();
	}
function styleKnobsWatchUserCss () { //12/5/26 by CC -- the reader's own CSS arrives after startup, and again with each reload; the shell puts it last in the head each time, and that's what's watched for
	new MutationObserver (function (theMutations) {
		if (theMutations.some (function (theMutation) {
			return (Array.prototype.some.call (theMutation.addedNodes, function (theNode) {
				return ((theNode.classList !== undefined) && theNode.classList.contains ("styleUserCss"));
				}));
			})) {
			styleKnobsApply ();
			}
		}).observe (document.head, {childList: true});
	}

//Preferences: the same four, as lists, since a slider there has no place for "the stylesheet's own"

function styleKnobsGetOptions (theMin, theMax, theStep, getLabel) {
	const theOptions = [{value: 0, label: styleKnobsOwnLabel}];
	for (var theNumber = theMin; theNumber <= theMax + (theStep / 2); theNumber += theStep) {
		theOptions.push ({value: styleKnobsRound (theNumber), label: getLabel (styleKnobsRound (theNumber))});
		}
	return (theOptions);
	}
bonbon.addPreference ({section: "Stylesheet", key: "style-knobs.width", label: "Column width", description: "How wide the text runs, in rem. Not for a listing or a picture, which have the whole window.", type: "select", default: 0, options: styleKnobsGetOptions (styleKnobsWidthMin, styleKnobsWidthMax, styleKnobsWidthStep, function (theNumber) {
	return (theNumber + " rem");
	})});
bonbon.addPreference ({section: "Stylesheet", key: "style-knobs.lineHeight", label: "Line height", description: "How far apart the lines of a paragraph are. Your own CSS (urlUserCss) wins, if it sets a line height.", type: "select", default: 0, options: styleKnobsGetOptions (styleKnobsLineHeightMin, styleKnobsLineHeightMax, styleKnobsLineHeightStep, function (theNumber) {
	return (theNumber.toFixed (2));
	})});
bonbon.addPreference ({section: "Stylesheet", key: "style-knobs.font", label: "Font", description: "The font of the text, in place of the stylesheet's. Your own CSS (urlUserCss) wins, if it sets a font.", type: "select", default: "", options: styleKnobsFonts.map (function (item) {
	return ({value: item.value, label: item.label});
	})});
bonbon.addPreference ({section: "Stylesheet", key: "style-knobs.flJustify", label: "Justify the text", description: "Both edges of a paragraph straight.", type: "checkbox", default: false});

bonbon.prefs.onChange (function (theKey, theValue, theSite) {
	if ((theSite === undefined) && (styleKnobsKeys.indexOf (theKey) !== -1)) {
		styleKnobsApply ();
		}
	});
bonbon.on ("startup", styleKnobsApply);
bonbon.on ("stylesheetChanged", styleKnobsApply); //the new one's fonts folder, and whether its headings follow its text
bonbon.on ("pageShown", styleKnobsApply); //a reload reads the stylesheet again, and the reader may have changed it
bonbon.on ("stylesheetsPanelShown", styleKnobsPanelShown); //12/5/26 by CC

styleKnobsWatchUserCss ();
styleKnobsApply (); //now, so the first page is drawn with the knobs where they were left
