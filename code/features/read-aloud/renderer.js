/*  read-aloud -- 12/5/26 by CC -- the page read to you, a block at a time

	A button in the address bar and Read Aloud in the View menu. The page
	is taken apart into blocks: headings, paragraphs, list items, quotes,
	the rows of a table, pictures (their alt text, as "Picture: ...") and,
	when the pref says so, code. Each block is one thing said; the one
	being said is marked in the page and kept in the window. A small bar
	at the bottom of the window has the controls.

	The speaking is done through readAloudSynth, a small object over
	window.speechSynthesis, so a test (or another way of speaking) can be
	put in its place with readAloudSetSynth. Nothing here reads the page's
	HTML as HTML: the words come from text nodes and alt attributes, and
	what's drawn is made with createElement and textContent.  */

const readAloudBlockSelector = "h1, h2, h3, h4, h5, h6, p, li, blockquote, dt, dd, tr, pre, .divInlineImage";
const readAloudRates = [0.75, 1, 1.25, 1.5, 1.75, 2];
const readAloudVoiceOptions = [{value: "", label: "The system's voice"}]; //the Preferences panel reads this each time it's drawn; the voices are added when the system says what they are

var readAloudUtterance; //the system's utterance being said; kept here so it isn't garbage collected before it ends, which Chromium does, and then its end never comes

var readAloudFlReading = false, readAloudFlPaused = false, readAloudFlStarting = false;
var readAloudTab; //the tab being read
var readAloudBlocks = []; //{element, text}
var readAloudIxBlock = 0;
var readAloudIdLive; //the utterance we're waiting on; undefined when there's none
var readAloudCtUtterances = 0;
var readAloudStateSent; //what the menu bar was last told
var readAloudBar; //the elements of the control bar, made the first time it's needed
var readAloudCtStarts = 0; //12/5/26 by CC -- counts the starts and the stops, so a wait for the voices that was called off knows it was
var readAloudFlReloading = false, readAloudFlKeepPlace = false; //12/5/26 by CC -- the tab being read asked for its own page again; and it was a live reload, so the reading goes on in the new page, see readAloudKeepPlace

//the synthesizer

function readAloudGetSystemSynth () { //window.speechSynthesis, as the five calls the rest of this file makes
	const theSystem = window.speechSynthesis;
	function getSystemVoices () {
		try {
			return ((theSystem === undefined) ? [] : theSystem.getVoices ());
			}
		catch (err) {
			return ([]);
			}
		}
	return ({
		flSystem: true, //a synthesizer put in its place doesn't have this, and the system's voices are none of its business
		getVoices: function () { //[{id, name, lang}]
			return (getSystemVoices ().map (function (theVoice) {
				return ({id: theVoice.voiceURI, name: theVoice.name, lang: theVoice.lang});
				}));
			},
		speak: function (theText, theOptions, callback) { //callback (err) when it's been said, or couldn't be; not called for one that was canceled
			const theUtterance = new SpeechSynthesisUtterance (theText);
			theUtterance.rate = theOptions.rate;
			const theVoice = getSystemVoices ().find (function (theVoice) {
				return (theVoice.voiceURI === theOptions.voice);
				});
			if (theVoice !== undefined) {
				theUtterance.voice = theVoice;
				theUtterance.lang = theVoice.lang;
				}
			theUtterance.onend = function () {
				callback ();
				};
			theUtterance.onerror = function (event) {
				if ((event.error !== "interrupted") && (event.error !== "canceled")) { //those two are our own cancel
					callback (new Error (event.error));
					}
				};
			readAloudUtterance = theUtterance;
			theSystem.speak (theUtterance);
			},
		cancel: function () {
			if (theSystem !== undefined) {
				theSystem.cancel ();
				theSystem.resume (); //canceled while paused, Chromium stays paused and the next thing is never said
				}
			readAloudUtterance = undefined;
			},
		pause: function () {
			theSystem.pause ();
			},
		resume: function () {
			theSystem.resume ();
			}
		});
	}
var readAloudSynth = readAloudGetSystemSynth (); //what speaks
function readAloudSetSynth (theSynth) { //for a test, or another voice: an object with getVoices, speak, cancel, pause and resume, as above
	readAloudStop ();
	readAloudSynth = theSynth;
	readAloudNoteVoices ();
	}
function readAloudNoteVoices () { //the voices are known, or changed: the Preferences panel's list, and the bar's
	const theVoices = readAloudSynth.getVoices ();
	readAloudVoiceOptions.length = 1;
	theVoices.forEach (function (theVoice) {
		readAloudVoiceOptions.push ({value: theVoice.id, label: theVoice.name + ((theVoice.lang) ? " (" + theVoice.lang + ")" : "")});
		});
	if (readAloudBar !== undefined) {
		readAloudFillBar ();
		}
	return (theVoices);
	}
function readAloudWaitForVoices (callback) { //the system's voices can arrive a moment after they're first asked for; give them a second and a half
	const whenStarted = Date.now ();
	function check () {
		const theVoices = readAloudNoteVoices ();
		if ((theVoices.length > 0) || ((Date.now () - whenStarted) >= 1500)) {
			callback (theVoices);
			}
		else {
			setTimeout (check, 100);
			}
		}
	check ();
	}

//the page, as blocks

function readAloudGetText (theElement, flReadCode) { //the words of one block: its own text, not the text of the blocks inside it; a picture is its alt text
	var theText = "";
	function addPicture (theImage) {
		const theAlt = (theImage === null) ? null : theImage.getAttribute ("alt");
		if ((theAlt !== null) && (theAlt.trim ().length > 0)) {
			theText += " Picture: " + theAlt.trim () + ". ";
			}
		}
	function visit (theNode) {
		theNode.childNodes.forEach (function (theChild) {
			if (theChild.nodeType === Node.TEXT_NODE) {
				theText += theChild.nodeValue;
				}
			else if (theChild.nodeType === Node.ELEMENT_NODE) {
				if (theChild.tagName === "IMG") {
					addPicture (theChild);
					}
				else if (theChild.tagName === "BR") {
					theText += " ";
					}
				else if (theChild.matches (readAloudBlockSelector) || theChild.matches (".aHeadingLink, .spPermaLink, script, style")) { //a block of its own, or the shell's own marks
					}
				else {
					visit (theChild);
					if ((theChild.tagName === "TD") || (theChild.tagName === "TH")) {
						theText += ", ";
						}
					}
				}
			});
		}
	if (theElement.classList.contains ("divInlineImage")) { //a captioned picture, see captionImages in index.js: the caption under it is the alt text again, said once
		addPicture (theElement.querySelector ("img"));
		}
	else if (theElement.tagName === "PRE") {
		theText = (flReadCode) ? theElement.textContent : "";
		}
	else {
		visit (theElement);
		}
	return (theText.replace (/\s+/g, " ").replace (/[\s,]+$/, "").replace (/\.\s*\.$/, ".").trim ());
	}
function readAloudGetBlocks (thePage) { //[{element, text}], in the order they're read
	const flReadCode = bonbon.prefs.get ("read-aloud.flReadCode") === true;
	const theBlocks = [];
	if (thePage) {
		thePage.querySelectorAll (readAloudBlockSelector).forEach (function (theElement) {
			const theText = readAloudGetText (theElement, flReadCode);
			if (/[\p{L}\p{N}]/u.test (theText)) { //something to say, not just a rule or a bullet
				theBlocks.push ({element: theElement, text: theText});
				}
			});
		}
	return (theBlocks);
	}
function readAloudGetChromeHeight () {
	const theHeight = parseFloat (getComputedStyle (document.documentElement).getPropertyValue ("--chromeHeight"));
	return ((isNaN (theHeight)) ? 0 : theHeight);
	}
function readAloudFindBlockAt (theNode) { //the block a node of the page is in, the innermost; -1 when it's in none
	var ixFound = -1;
	readAloudBlocks.forEach (function (theBlock, ix) {
		if (theBlock.element.contains (theNode)) {
			ixFound = ix; //a later one that contains it is inside the earlier one
			}
		});
	return (ixFound);
	}
function readAloudGetFirstBlock (thePage) { //where to begin: at the selection when there is one in the page, otherwise at the first block that shows in the window
	const theSelection = window.getSelection ();
	if ((theSelection.rangeCount > 0) && !theSelection.isCollapsed) {
		const theStart = theSelection.getRangeAt (0).startContainer;
		if (thePage.contains (theStart)) {
			const ixAt = readAloudFindBlockAt (theStart);
			if (ixAt !== -1) {
				return (ixAt);
				}
			for (var i = 0; i < readAloudBlocks.length; i++) { //the selection starts between blocks; the next one
				if ((theStart.compareDocumentPosition (readAloudBlocks [i].element) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0) {
					return (i);
					}
				}
			}
		}
	const yTop = readAloudGetChromeHeight () + 4;
	for (var i = 0; i < readAloudBlocks.length; i++) {
		if (readAloudBlocks [i].element.getBoundingClientRect ().bottom > yTop) {
			return (i);
			}
		}
	return (0);
	}

//the bar

function readAloudSetTitle (theButton, theTitle) { //12/5/26 by CC -- what the mouse is told and what a screen reader is told, the same words
	theButton.title = theTitle;
	theButton.setAttribute ("aria-label", theTitle);
	}
function readAloudMakeBar () {
	function makeElement (theTag, theClass, theParent, theTitle) {
		const theElement = document.createElement (theTag);
		theElement.className = theClass;
		if (theTitle !== undefined) {
			theElement.title = theTitle;
			}
		theParent.appendChild (theElement);
		return (theElement);
		}
	function makeButton (theClass, theParent, theTitle, fn) { //12/5/26 by CC -- an icon that's a button from the keyboard too: Tab reaches it, Return and the space bar press it, and a screen reader is told its name
		const theButton = makeElement ("i", theClass, theParent);
		theButton.tabIndex = 0;
		theButton.setAttribute ("role", "button");
		readAloudSetTitle (theButton, theTitle);
		theButton.addEventListener ("click", function () {
			fn ();
			});
		theButton.addEventListener ("keydown", function (event) {
			if ((event.key === "Enter") || (event.key === " ")) {
				event.preventDefault (); //the space bar would scroll the page
				fn ();
				}
			});
		return (theButton);
		}
	const divBar = makeElement ("div", "divReadAloudBar", document.body);
	divBar.setAttribute ("role", "toolbar");
	divBar.setAttribute ("aria-label", "Read aloud");
	const divControls = makeElement ("div", "divReadAloudControls", divBar);
	const theBar = {
		divBar,
		divControls,
		buttonPrevious: makeButton ("fas fa-step-backward buttonReadAloudPrevious", divControls, "Back one paragraph", function () {
			readAloudJump (readAloudIxBlock - 1);
			}),
		buttonPlay: makeButton ("fas fa-pause buttonReadAloudPlay", divControls, "Pause", readAloudTogglePause),
		buttonNext: makeButton ("fas fa-step-forward buttonReadAloudNext", divControls, "Ahead one paragraph", function () {
			readAloudJump (readAloudIxBlock + 1);
			}),
		spanCount: makeElement ("span", "spanReadAloudCount", divControls),
		selectRate: makeElement ("select", "selectReadAloudRate", divControls, "Speed"),
		selectVoice: makeElement ("select", "selectReadAloudVoice", divControls, "Voice"),
		divMessage: makeElement ("div", "divReadAloudMessage", divBar),
		buttonClose: makeButton ("fas fa-times buttonReadAloudClose", divBar, "Stop reading", readAloudStop)
		};
	theBar.selectRate.addEventListener ("change", function () {
		bonbon.prefs.set ("read-aloud.rate", Number (theBar.selectRate.value)); //heard by the onChange below, which says the block again at the new speed
		});
	theBar.selectVoice.addEventListener ("change", function () {
		bonbon.prefs.set ("read-aloud.voice", theBar.selectVoice.value);
		});
	return (theBar);
	}
function readAloudGetRate () { //the pref, held to what the bar offers
	const theRate = Number (bonbon.prefs.get ("read-aloud.rate"));
	return ((isNaN (theRate)) ? 1 : Math.min (2, Math.max (0.75, theRate)));
	}
function readAloudFillBar () { //the two menus, from the prefs and the voices there are
	function fillSelect (theSelect, theOptions, theValue) {
		theSelect.textContent = "";
		theOptions.forEach (function (theOption) {
			const theElement = document.createElement ("option");
			theElement.value = String (theOption.value);
			theElement.textContent = theOption.label;
			theSelect.appendChild (theElement);
			});
		theSelect.value = String (theValue);
		if (theSelect.selectedIndex === -1) { //a voice this computer doesn't have, say
			theSelect.selectedIndex = 0;
			}
		}
	const theRate = readAloudGetRate ();
	const theRates = readAloudRates.slice ();
	if (theRates.indexOf (theRate) === -1) {
		theRates.push (theRate);
		theRates.sort (function (a, b) {
			return (a - b);
			});
		}
	fillSelect (readAloudBar.selectRate, theRates.map (function (theRate) {
		return ({value: theRate, label: theRate + "x"});
		}), theRate);
	fillSelect (readAloudBar.selectVoice, readAloudVoiceOptions, bonbon.prefs.get ("read-aloud.voice"));
	}
function readAloudShowBar (theMessage) { //with a message it's only the message and the x
	if (readAloudBar === undefined) {
		readAloudBar = readAloudMakeBar ();
		}
	readAloudFillBar ();
	readAloudBar.divControls.style.display = (theMessage === undefined) ? "" : "none";
	readAloudBar.divMessage.style.display = (theMessage === undefined) ? "none" : "";
	readAloudBar.divMessage.textContent = (theMessage === undefined) ? "" : theMessage;
	readAloudSetTitle (readAloudBar.buttonClose, (theMessage === undefined) ? "Stop reading" : "Close");
	readAloudBar.divBar.classList.add ("showing");
	}
function readAloudIsBarShowing () {
	return ((readAloudBar !== undefined) && readAloudBar.divBar.classList.contains ("showing"));
	}
function readAloudUpdateBar () {
	if (readAloudBar !== undefined) {
		readAloudBar.buttonPlay.className = ((readAloudFlPaused) ? "fas fa-play" : "fas fa-pause") + " buttonReadAloudPlay";
		readAloudSetTitle (readAloudBar.buttonPlay, (readAloudFlPaused) ? "Go on reading" : "Pause");
		readAloudBar.spanCount.textContent = (readAloudIxBlock + 1) + " of " + readAloudBlocks.length;
		readAloudBar.buttonPrevious.classList.toggle ("disabled", readAloudIxBlock === 0);
		readAloudBar.buttonNext.classList.toggle ("disabled", readAloudIxBlock >= readAloudBlocks.length - 1);
		readAloudBar.buttonPrevious.setAttribute ("aria-disabled", String (readAloudIxBlock === 0));
		readAloudBar.buttonNext.setAttribute ("aria-disabled", String (readAloudIxBlock >= readAloudBlocks.length - 1));
		}
	}

//reading

function readAloudGetOwnRanges (theElement) { //12/5/26 by CC -- for a block with blocks inside it, a list item that holds a list say: its own words, as ranges over the runs of its children that aren't blocks and have none in them. They're what's said, so they're what's marked
	const theRanges = [];
	var theRange;
	theElement.childNodes.forEach (function (theChild) {
		if ((theChild.nodeType === Node.ELEMENT_NODE) && (theChild.matches (readAloudBlockSelector) || (theChild.querySelector (readAloudBlockSelector) !== null))) {
			theRange = undefined; //the run ends here
			}
		else if ((theChild.nodeType === Node.ELEMENT_NODE) || ((theChild.nodeType === Node.TEXT_NODE) && (theChild.nodeValue.trim ().length > 0))) {
			if (theRange === undefined) {
				theRange = document.createRange ();
				theRange.setStartBefore (theChild);
				theRanges.push (theRange);
				}
			theRange.setEndAfter (theChild);
			}
		});
	return (theRanges);
	}
function readAloudMarkCurrent () { //the block being read: marked, and brought into the window when it isn't all there
	const flHighlights = (window.Highlight !== undefined) && (window.CSS !== undefined) && (CSS.highlights !== undefined);
	document.querySelectorAll (".readAloudCurrent").forEach (function (theElement) {
		theElement.classList.remove ("readAloudCurrent", "readAloudOwnWords");
		});
	if (flHighlights) {
		CSS.highlights.delete ("read-aloud-current");
		}
	if (readAloudFlReading) {
		const theElement = readAloudBlocks [readAloudIxBlock].element;
		theElement.classList.add ("readAloudCurrent");
		var theRect = theElement.getBoundingClientRect ();
		if (flHighlights && (theElement.querySelector (readAloudBlockSelector) !== null)) { //12/5/26 by CC -- a block that holds other blocks: only its own words are washed, with a highlight, which is drawn over ranges and changes nothing in the page. The class would wash the blocks inside it too, which aren't being said
			const theRanges = readAloudGetOwnRanges (theElement);
			if (theRanges.length > 0) {
				theElement.classList.add ("readAloudOwnWords"); //no wash of its own, see style.css
				CSS.highlights.set ("read-aloud-current", new Highlight (...theRanges));
				theRect = {top: theRanges [0].getBoundingClientRect ().top, bottom: theRanges [theRanges.length - 1].getBoundingClientRect ().bottom};
				}
			}
		const yTop = readAloudGetChromeHeight () + 16, yBottom = window.innerHeight - 80; //under the chrome, over the bar
		if ((theRect.top < yTop) || (theRect.bottom > yBottom)) {
			const flSmooth = !window.matchMedia ("(prefers-reduced-motion: reduce)").matches;
			window.scrollTo ({top: Math.max (0, window.scrollY + theRect.top - yTop - 40), behavior: (flSmooth) ? "smooth" : "auto"});
			}
		}
	}
function readAloudCut () { //stop what's being said; its end, if it still comes, is ignored
	if (readAloudIdLive !== undefined) {
		readAloudIdLive = undefined;
		readAloudSynth.cancel ();
		}
	}
function readAloudSpeakCurrent () {
	const idUtterance = ++readAloudCtUtterances;
	readAloudIdLive = idUtterance;
	try {
		readAloudSynth.speak (readAloudBlocks [readAloudIxBlock].text, {rate: readAloudGetRate (), voice: bonbon.prefs.get ("read-aloud.voice")}, function (err) {
			if (idUtterance === readAloudIdLive) { //not one that was cut off
				readAloudIdLive = undefined;
				if (err) {
					readAloudFail (err);
					}
				else if (readAloudIxBlock >= readAloudBlocks.length - 1) { //the end of the page
					readAloudStop ();
					}
				else {
					readAloudIxBlock++;
					readAloudMarkCurrent ();
					readAloudUpdateBar ();
					readAloudSpeakCurrent ();
					}
				}
			});
		}
	catch (err) {
		readAloudIdLive = undefined;
		readAloudFail (err);
		}
	}
function readAloudFail (err) { //the system gave up; say so in the bar, in place of going quiet
	console.log ("read-aloud: " + err.message);
	readAloudStop ();
	readAloudShowBar ("The system's speech stopped, so the reading did too.");
	}
function readAloudJump (ixBlock) { //to another block: back, ahead, or the one clicked. Paused, it stays paused, and is said from its start when the reading goes on
	if (readAloudFlReading && (ixBlock >= 0) && (ixBlock < readAloudBlocks.length)) {
		readAloudCut ();
		readAloudIxBlock = ixBlock;
		readAloudMarkCurrent ();
		readAloudUpdateBar ();
		if (!readAloudFlPaused) {
			readAloudSpeakCurrent ();
			}
		}
	}
function readAloudTogglePause () {
	if (readAloudFlReading) {
		readAloudFlPaused = !readAloudFlPaused;
		if (readAloudFlPaused) {
			if (readAloudIdLive !== undefined) {
				readAloudSynth.pause ();
				}
			}
		else {
			if (readAloudIdLive !== undefined) {
				readAloudSynth.resume ();
				}
			else {
				readAloudSpeakCurrent ();
				}
			}
		readAloudUpdateBar ();
		}
	}
function readAloudRestartBlock () { //the speed or the voice changed: the block is said again, the new way
	if (readAloudFlReading) {
		readAloudCut ();
		if (!readAloudFlPaused) {
			readAloudSpeakCurrent ();
			}
		}
	}
function readAloudIsAvailable () { //there's a Markdown page in the window, drawn as a page
	if (bonbon.currentTab () === undefined) {
		return (false);
		}
	const theInfo = bonbon.getPageInfo ();
	return ((theInfo.kind === "markdown") && !theInfo.flShowSource && (theInfo.element !== undefined));
	}
function readAloudStart () {
	if (readAloudFlReading || readAloudFlStarting || !readAloudIsAvailable ()) {
		return;
		}
	const theTab = bonbon.currentTab ();
	const idStart = ++readAloudCtStarts;
	readAloudFlStarting = true;
	readAloudShowBar ("Looking for voices\u2026"); //12/5/26 by CC -- the wait can be a second and a half, and it was a silent one. When the voices are already there it's replaced before it's ever drawn
	readAloudWaitForVoices (function (theVoices) {
		if (idStart !== readAloudCtStarts) { //12/5/26 by CC -- called off while we waited: the reader pressed the button again, or went somewhere else (readAloudStop)
			return;
			}
		readAloudFlStarting = false;
		if ((bonbon.currentTab () !== theTab) || !readAloudIsAvailable ()) { //the reader went somewhere else while we waited
			readAloudStop ();
			return;
			}
		if (theVoices.length === 0) {
			readAloudShowBar ("This computer has no voices to read with, so the page can't be read aloud.");
			readAloudUpdateState ();
			return;
			}
		const thePage = bonbon.getPageElement ();
		readAloudBlocks = readAloudGetBlocks (thePage);
		if (readAloudBlocks.length === 0) {
			readAloudShowBar ("There's nothing on this page to read.");
			readAloudUpdateState ();
			return;
			}
		readAloudTab = theTab;
		readAloudIxBlock = readAloudGetFirstBlock (thePage);
		readAloudFlReading = true;
		readAloudFlPaused = false;
		document.body.classList.add ("readAloudReading");
		readAloudShowBar ();
		readAloudMarkCurrent ();
		readAloudUpdateBar ();
		readAloudUpdateState ();
		readAloudSpeakCurrent ();
		});
	}
function readAloudStop () { //quiet, the mark gone, the bar away; safe to call when nothing's being read
	readAloudCtStarts++; //12/5/26 by CC -- a start that's waiting for the voices is called off
	readAloudFlStarting = false;
	readAloudFlReloading = false;
	readAloudFlKeepPlace = false;
	if (readAloudFlReading) {
		readAloudFlReading = false; //first, so nothing below starts the next block
		if (readAloudIdLive !== undefined) {
			readAloudIdLive = undefined;
			}
		try {
			readAloudSynth.cancel ();
			}
		catch (err) {
			}
		}
	readAloudFlPaused = false;
	readAloudTab = undefined;
	readAloudBlocks = [];
	readAloudIxBlock = 0;
	document.body.classList.remove ("readAloudReading");
	readAloudMarkCurrent ();
	if (readAloudBar !== undefined) {
		readAloudBar.divBar.classList.remove ("showing");
		}
	readAloudUpdateState ();
	}
function readAloudKeepPlace () { //12/5/26 by CC -- the page being read was reloaded because it changed (the site's update socket) and has been drawn again: find the block we were on in the new page and go on from there, so someone listening to a draft while it's being written isn't cut off at every save
	const theText = readAloudBlocks [readAloudIxBlock].text, ixBefore = readAloudIxBlock;
	const theBlocks = readAloudGetBlocks (bonbon.getPageElement ());
	if (theBlocks.length === 0) {
		readAloudStop ();
		return;
		}
	var ixFound = -1;
	theBlocks.forEach (function (theBlock, ix) { //the block with the same words; when there's more than one, the nearest to where we were
		if ((theBlock.text === theText) && ((ixFound === -1) || (Math.abs (ix - ixBefore) < Math.abs (ixFound - ixBefore)))) {
			ixFound = ix;
			}
		});
	readAloudBlocks = theBlocks;
	if (ixFound !== -1) { //what's being said is still what the page says, so it isn't interrupted
		readAloudIxBlock = ixFound;
		}
	else { //the block itself changed, or is gone: the one in its place, from its start
		readAloudIxBlock = Math.min (ixBefore, theBlocks.length - 1);
		readAloudCut ();
		}
	readAloudMarkCurrent ();
	readAloudUpdateBar ();
	if ((readAloudIdLive === undefined) && !readAloudFlPaused) {
		readAloudSpeakCurrent ();
		}
	}
function readAloudToggle () {
	if (readAloudFlReading || readAloudFlStarting || readAloudIsBarShowing ()) { //12/5/26 by CC -- readAloudFlStarting: pressed again while it's looking for voices, which calls it off
		readAloudStop ();
		}
	else {
		readAloudStart ();
		}
	}

//the prefs, the button and the command

bonbon.addPreference ({section: "Read aloud", key: "read-aloud.voice", label: "Voice", description: "The voices are the ones your system has.", type: "select", options: readAloudVoiceOptions, default: ""});
bonbon.addPreference ({section: "Read aloud", key: "read-aloud.rate", label: "Speed", description: "1 is the voice's own pace.", type: "range", min: 0.75, max: 2, step: 0.25, default: 1});
bonbon.addPreference ({section: "Read aloud", key: "read-aloud.flReadCode", label: "Read code blocks too", type: "checkbox", default: false});

const readAloudButton = bonbon.addToolbarButton ({name: "read-aloud", icon: "fas fa-volume-up", title: "Read this page aloud", onClick: readAloudToggle});
bonbon.addCommand ({name: "read-aloud.toggle", label: "Read Aloud", accelerator: "CmdOrCtrl+Shift+A", menu: "View", type: "checkbox", checked: false, fn: readAloudToggle});

function readAloudUpdateState () { //the button and the menu item say what's so: reading or not, and whether there's a page to read
	const flAvailable = readAloudIsAvailable ();
	readAloudButton.classList.toggle ("current", readAloudFlReading);
	readAloudButton.classList.toggle ("disabled", !flAvailable);
	readAloudButton.title = (readAloudFlReading) ? "Stop reading" : "Read this page aloud";
	const theState = flAvailable + "," + readAloudFlReading;
	if (theState !== readAloudStateSent) { //only when it changed; the menu bar is rebuilt each time
		readAloudStateSent = theState;
		bonbon.setCommandState ("read-aloud.toggle", {enabled: flAvailable, checked: readAloudFlReading});
		}
	}

bonbon.prefs.onChange (function (theKey) {
	if ((theKey === "read-aloud.rate") || (theKey === "read-aloud.voice")) {
		if (readAloudBar !== undefined) {
			readAloudFillBar ();
			}
		readAloudRestartBlock ();
		}
	});

bonbon.on ("pageWillUnload", function (theInfo) { //going to another page, reloading, or the tab closing
	if (readAloudFlReading && (theInfo.tab === readAloudTab) && (theInfo.urlNext === theInfo.url)) { //12/5/26 by CC -- the same page again. It may be a live reload, which the reading lives through; pageLoaded says which it was. Until then the old page is still in the window and the reading goes on
		readAloudFlReloading = true;
		}
	else if ((theInfo.tab === readAloudTab) || (!readAloudFlReading && theInfo.flCurrent)) {
		readAloudStop ();
		}
	});
bonbon.on ("pageLoaded", function (theInfo) { //12/5/26 by CC -- the other end of that: a page the site says changed (flKeepPlace) is read on from the same place when it's drawn, see pageShown; a reload the reader asked for stops the reading, as going anywhere does
	if (readAloudFlReloading && (theInfo.tab === readAloudTab)) {
		readAloudFlReloading = false;
		if (theInfo.flKeepPlace && theInfo.flCurrent && (theInfo.kind === "markdown") && !theInfo.flShowSource) {
			readAloudFlKeepPlace = true;
			}
		else {
			readAloudStop ();
			}
		}
	});
bonbon.on ("pageLoadFailed", function (theInfo) { //12/5/26 by CC -- the reload didn't come; the tab still has the page being read
	if (theInfo.tab === readAloudTab) {
		readAloudFlReloading = false;
		}
	});
bonbon.on ("tabSwitched", readAloudStop);
bonbon.on ("tabClosed", function (theData) {
	if (theData.tab === readAloudTab) {
		readAloudStop ();
		}
	});
bonbon.on ("windowWillClose", readAloudStop);
bonbon.on ("pageShown", function (theInfo) { //the page was drawn again; when our blocks aren't in the window any more there's nothing to mark, so the reading stops
	if (readAloudFlReading) {
		if ((theInfo.tab !== readAloudTab) || !readAloudIsAvailable ()) {
			readAloudStop ();
			}
		else if (readAloudFlKeepPlace) { //12/5/26 by CC -- a live reload's page is in
			readAloudFlKeepPlace = false;
			readAloudKeepPlace ();
			}
		else if (!readAloudBlocks [readAloudIxBlock].element.isConnected) {
			readAloudStop ();
			}
		}
	else if (readAloudIsBarShowing ()) { //a message about another page
		readAloudStop ();
		}
	readAloudUpdateState ();
	});
bonbon.on ("startup", function () {
	if (window.speechSynthesis !== undefined) {
		window.speechSynthesis.addEventListener ("voiceschanged", function () { //they can come late, and change when the reader installs one
			if (readAloudSynth.flSystem === true) {
				readAloudNoteVoices ();
				}
			});
		}
	readAloudNoteVoices ();
	readAloudUpdateState ();
	});

document.addEventListener ("click", function (event) { //while reading, a click on a paragraph goes there; a link is still a link, and dragging out a selection isn't a click
	if (readAloudFlReading && (event.target instanceof Element) && bonbon.getPageElement ().contains (event.target)) {
		if ((event.target.closest ("a") === null) && window.getSelection ().isCollapsed) {
			const ixBlock = readAloudFindBlockAt (event.target);
			if (ixBlock !== -1) {
				readAloudJump (ixBlock);
				}
			}
		}
	});
document.addEventListener ("keydown", function (event) { //12/5/26 by CC -- Escape puts the bar away and stops the reading, as it closes the find bar; not when it's typed in a field, the find bar's or the address bar's, which have their own use for it
	if ((event.key === "Escape") && (readAloudFlStarting || readAloudIsBarShowing ())) {
		if (!((event.target instanceof Element) && (event.target.closest ("input, select, textarea, [contenteditable]") !== null))) {
			readAloudStop ();
			event.preventDefault (); //12/5/26 by CC -- the Escape is used: in focus mode it stops the reading and the next one leaves, see isPanelOpen in featureApi.js
			}
		}
	});
