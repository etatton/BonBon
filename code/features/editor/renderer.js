/*  editor/renderer.js -- 12/5/26 by CC

	EDIT THIS PAGE. A page opened from the reader's own disk (Open local
	file...) can be edited where it's read: the pen in the address bar,
	or Edit This Page in the File menu, opens the file's text at the left
	of the window and leaves the page at the right, drawn again a moment
	after each change.

	The page at the right is the tab's own page. The text goes to the
	app, which converts it with the code that converts every page
	(main.js here, "render"), and comes back to the tab through
	bonbon.setPage, so the front matter, the macros, the captioned and
	floated pictures and the stripping of HTML are exactly what they
	are when the file is read. Nothing in the text gets to run.

	What's being edited is kept on the tab, tab.editorSession, so each
	tab has its own text and a switch of tabs loses nothing. The file is
	read and written by main.js, which only touches the file the tab in
	front is showing.

	Unsaved changes are marked with a dot before the file's name, and
	the reader is asked before they'd be lost: closing the editor or the
	tab, going to another page, reloading (bonbon.addLeaveGuard), and
	closing the window or quitting (the window's beforeunload).

	Save is Cmd-S or Ctrl-S typed in the text. It's a key of the text
	box and not of the menu bar, because that key in the menu bar is
	another feature's.  */

const editorMsecsRender = 150; //how long after the last change the page is drawn again
const editorMsecsScrollEcho = 150; //after one side is scrolled to follow the other, how long its own scroll events are passed over
const editorWhyNot = "Only files on your disk can be edited";

var editorTabShown; //the tab whose text is in the text box
var editorUrlToEdit; //a file New Markdown File... just made: the editor opens when its page is drawn
var editorDialogResolve; //the dialog that's up, if one is: called with the name of the button chosen
var editorFlClosingWindow = false; //the reader was asked about the unsaved changes and the window is going
var editorFlAskingAboutWindow = false;
var editorIgnorePageScrollUntil = 0, editorIgnoreTextScrollUntil = 0;
var editorTimerStatus;
var editorCanEditBefore;

//the pane: built once, hidden until a tab is being edited

const editorPane = document.createElement ("div");
const editorHeader = document.createElement ("div");
const editorDirty = document.createElement ("span");
const editorName = document.createElement ("span");
const editorStatus = document.createElement ("span");
const editorSaveButton = document.createElement ("i");
const editorCloseButton = document.createElement ("i");
const editorTextarea = document.createElement ("textarea");
const editorDivider = document.createElement ("div");

function editorBuildPane () {
	editorPane.className = "divEditorPane";
	editorPane.dataset.bonbonPanel = "editor"; //12/5/26 by CC -- while a file is being edited the arrow keys don't turn the page, wherever the focus is; see isPanelOpen in featureApi.js
	editorHeader.className = "divEditorHeader";
	editorDirty.className = "spanEditorDirty";
	editorDirty.textContent = "●";
	editorDirty.title = "There are changes that aren't saved";
	editorName.className = "spanEditorName";
	editorStatus.className = "spanEditorStatus";
	editorSaveButton.className = "fas fa-save buttonEditorSave";
	editorSaveButton.title = "Save (" + ((navigator.platform.startsWith ("Mac")) ? "Cmd" : "Ctrl") + "-S)";
	editorCloseButton.className = "fas fa-times buttonEditorClose";
	editorCloseButton.title = "Close the editor";
	editorTextarea.className = "textareaEditor";
	editorTextarea.spellcheck = false;
	editorTextarea.wrap = "soft";
	editorTextarea.setAttribute ("autocomplete", "off");
	editorTextarea.setAttribute ("autocapitalize", "off");
	editorTextarea.setAttribute ("aria-label", "The page's Markdown");
	editorDivider.className = "divEditorDivider";
	editorDivider.title = "Drag to change the width";
	editorHeader.appendChild (editorDirty);
	editorHeader.appendChild (editorName);
	editorHeader.appendChild (editorStatus);
	editorHeader.appendChild (editorSaveButton);
	editorHeader.appendChild (editorCloseButton);
	editorPane.appendChild (editorHeader);
	editorPane.appendChild (editorTextarea);
	editorPane.appendChild (editorDivider);
	document.body.appendChild (editorPane);
	}

//what can be edited

function editorIsLocalUrl (theUrl) {
	return ((typeof theUrl === "string") && (theUrl.toLowerCase ().indexOf ("file://") === 0));
	}
function editorGetUrlKey (theUrl) { //the address without what follows a # or a ?, for telling whether two addresses are the same file
	try {
		const theParsed = new URL (theUrl);
		theParsed.hash = "";
		theParsed.search = "";
		return (theParsed.href);
		}
	catch (err) {
		return (theUrl);
		}
	}
function editorCanEdit (theInfo) { //a Markdown page from the reader's disk
	return ((theInfo.kind === "markdown") && editorIsLocalUrl (theInfo.url));
	}
function editorIsDirty (theSession) {
	return ((theSession !== undefined) && (theSession.text !== theSession.textSaved));
	}

//a small dialog of the editor's own: a question and a button for each answer

function editorAsk (theMessage, theButtons) { //theButtons: [{name, label, flDefault}]; a promise for the name of the one chosen, "cancel" for Escape
	return (new Promise (function (resolve) {
		const divEditorDialog = document.createElement ("div");
		divEditorDialog.className = "divEditorDialog";
		divEditorDialog.dataset.bonbonPanel = "editor"; //12/5/26 by CC
		const divEditorDialogBox = document.createElement ("div");
		divEditorDialogBox.className = "divEditorDialogBox";
		const divEditorDialogMessage = document.createElement ("div");
		divEditorDialogMessage.className = "divEditorDialogMessage";
		divEditorDialogMessage.textContent = theMessage;
		const divEditorDialogButtons = document.createElement ("div");
		divEditorDialogButtons.className = "divEditorDialogButtons";
		var theDefaultButton;
		function keyDown (event) { //heard on the document, first, while the question is up: Escape works wherever the focus went, Tab stays among the buttons, and no key reaches the text behind
			const theDialogButtons = Array.from (divEditorDialogButtons.querySelectorAll ("button"));
			const ixFocus = theDialogButtons.indexOf (document.activeElement);
			event.stopPropagation ();
			if (event.key === "Escape") {
				event.preventDefault ();
				choose ("cancel");
				}
			else if (event.key === "Tab") {
				event.preventDefault ();
				const ixNext = (ixFocus === -1) ? 0 : (ixFocus + ((event.shiftKey) ? -1 : 1) + theDialogButtons.length) % theDialogButtons.length;
				theDialogButtons [ixNext].focus ();
				}
			else if (ixFocus === -1) { //the focus got out: it comes back, and the key isn't typed anywhere
				event.preventDefault ();
				focusDefault ();
				}
			}
		function focusDefault () {
			const theButton = (theDefaultButton !== undefined) ? theDefaultButton : divEditorDialogButtons.querySelector ("button");
			if (theButton !== null) {
				theButton.focus ();
				}
			}
		function choose (theName) {
			document.removeEventListener ("keydown", keyDown, true);
			divEditorDialog.remove ();
			editorDialogResolve = undefined;
			if (editorPane.classList.contains ("showing")) {
				editorTextarea.focus ();
				}
			resolve (theName);
			}
		theButtons.forEach (function (theButton) {
			const buttonEditorDialog = document.createElement ("button");
			buttonEditorDialog.type = "button";
			buttonEditorDialog.className = "buttonEditorDialog" + ((theButton.flDefault) ? " default" : "");
			buttonEditorDialog.dataset.name = theButton.name;
			buttonEditorDialog.textContent = theButton.label;
			buttonEditorDialog.addEventListener ("click", function () {
				choose (theButton.name);
				});
			if (theButton.flDefault) {
				theDefaultButton = buttonEditorDialog;
				}
			divEditorDialogButtons.appendChild (buttonEditorDialog);
			});
		document.addEventListener ("keydown", keyDown, true);
		divEditorDialog.addEventListener ("mousedown", function (event) { //a click on the dimmed window, or on the question's words, doesn't take the focus from the buttons
			if (event.target.closest (".buttonEditorDialog") === null) {
				event.preventDefault ();
				if (!divEditorDialog.contains (document.activeElement)) {
					focusDefault ();
					}
				}
			});
		divEditorDialog.addEventListener ("click", function (event) {
			event.stopPropagation ();
			});
		divEditorDialogBox.appendChild (divEditorDialogMessage);
		divEditorDialogBox.appendChild (divEditorDialogButtons);
		divEditorDialog.appendChild (divEditorDialogBox);
		document.body.appendChild (divEditorDialog);
		editorDialogResolve = choose;
		focusDefault ();
		}));
	}
function editorTell (theMessage) { //something the reader has to know, with an OK
	return (editorAsk (theMessage, [{name: "ok", label: "OK", flDefault: true}]));
	}

//the chrome: the pen, the command, the pane

function editorShowStatus (theText) { //a word beside the file's name, for a couple of seconds; "" takes it away now
	editorStatus.textContent = theText;
	if (editorTimerStatus !== undefined) {
		clearTimeout (editorTimerStatus);
		editorTimerStatus = undefined;
		}
	if (theText.length > 0) {
		editorTimerStatus = setTimeout (function () {
			editorTimerStatus = undefined;
			editorStatus.textContent = "";
			}, 2000);
		}
	}
function editorUpdateDirty () {
	const theSession = (editorTabShown === undefined) ? undefined : editorTabShown.editorSession;
	const flDirty = editorIsDirty (theSession);
	editorDirty.classList.toggle ("showing", flDirty);
	editorSaveButton.classList.toggle ("disabled", !flDirty);
	}
function editorStash () { //the text box's place and selection go back on the tab they belong to
	if ((editorTabShown !== undefined) && (editorTabShown.editorSession !== undefined)) {
		const theSession = editorTabShown.editorSession;
		theSession.scrollTop = editorTextarea.scrollTop;
		theSession.selectionStart = editorTextarea.selectionStart;
		theSession.selectionEnd = editorTextarea.selectionEnd;
		}
	}
function editorUpdate () { //the pen, the command and the pane say what the tab in front is doing
	const theTab = bonbon.currentTab ();
	if (theTab === undefined) {
		return;
		}
	const theInfo = bonbon.getPageInfo (theTab);
	const theSession = theTab.editorSession;
	const flCanEdit = (theSession !== undefined) || editorCanEdit (theInfo);
	editorButton.classList.toggle ("disabled", !flCanEdit);
	editorButton.classList.toggle ("current", theSession !== undefined);
	editorButton.title = (theSession !== undefined) ? "Close the editor" : ((flCanEdit) ? "Edit this page" : editorWhyNot);
	if (flCanEdit !== editorCanEditBefore) { //the menu bar is rebuilt when a command changes, so only then
		editorCanEditBefore = flCanEdit;
		bonbon.setCommandState ("editor.edit", {enabled: flCanEdit});
		}
	if (theSession === undefined) {
		if (editorTabShown !== undefined) {
			editorStash ();
			editorTabShown = undefined;
			}
		editorPane.classList.remove ("showing");
		document.body.classList.remove ("editorShowing");
		return;
		}
	if (editorTabShown !== theTab) {
		editorStash ();
		editorTabShown = theTab;
		editorShowStatus ("");
		editorTextarea.value = theSession.text;
		editorTextarea.setSelectionRange (theSession.selectionStart, theSession.selectionEnd);
		editorPane.classList.add ("showing");
		document.body.classList.add ("editorShowing");
		editorTextarea.scrollTop = theSession.scrollTop;
		}
	editorName.textContent = theSession.fname;
	editorName.title = theSession.path;
	editorUpdateDirty ();
	}

//drawing the page from the text

function editorRender (theTab) { //a promise, settled when the page the text makes is in the tab
	const theSession = theTab.editorSession;
	if (theSession === undefined) {
		return (Promise.resolve ());
		}
	if (theSession.timerRender !== undefined) {
		clearTimeout (theSession.timerRender);
		theSession.timerRender = undefined;
		}
	const theText = theSession.text;
	return (bonbon.invoke ("editor.render", theText).then (function (thePage) {
		if ((theTab.editorSession === theSession) && (theSession.text === theText)) { //still what's being edited, and nothing typed since
			editorIgnorePageScrollUntil = Date.now () + editorMsecsScrollEcho; //the page is put back where it was, which is a scroll
			bonbon.setPage (theTab, thePage);
			}
		}).catch (function (err) {
			console.log ("%cCan't draw the page from the editor's text because " + err.message, "color: red");
			}));
	}
function editorRenderSoon (theTab) {
	const theSession = theTab.editorSession;
	if (theSession.timerRender !== undefined) {
		clearTimeout (theSession.timerRender);
		}
	theSession.timerRender = setTimeout (function () {
		theSession.timerRender = undefined;
		editorRender (theTab);
		}, editorMsecsRender);
	}

//opening, saving, closing

function editorOpen () { //a promise for true when the tab in front is being edited
	const theTab = bonbon.currentTab ();
	const theInfo = bonbon.getPageInfo (theTab);
	if (theTab.editorSession !== undefined) {
		editorTextarea.focus ();
		return (Promise.resolve (true));
		}
	if (!editorCanEdit (theInfo)) {
		return (Promise.resolve (false));
		}
	const theUrl = theInfo.url;
	return (bonbon.invoke ("editor.read", theUrl).then (function (theResult) {
		if (!theResult.flOk) {
			editorTell (theResult.message);
			return (false);
			}
		if ((bonbon.currentTab () !== theTab) || (theTab.url !== theUrl) || (theTab.editorSession !== undefined)) { //the reader moved on while the file was read
			return (false);
			}
		const flCrlf = theResult.text.indexOf ("\r\n") !== -1; //a text box keeps only \n; the file gets its own line ends back when it's saved
		const theText = theResult.text.replace (/\r\n/g, "\n");
		theTab.editorSession = {
			url: theUrl,
			urlKey: editorGetUrlKey (theUrl),
			fname: theResult.fname,
			path: theResult.path,
			baseline: theResult.baseline, //the file as it was read, its time and hash: what the app checks the disk against when this tab saves, and this tab's alone
			flCrlf,
			text: theText,
			textSaved: theText,
			scrollTop: 0,
			selectionStart: 0,
			selectionEnd: 0,
			timerRender: undefined
			};
		editorUpdate ();
		editorTextarea.focus ();
		if ((typeof theTab.source !== "string") || (theTab.source.replace (/\r\n/g, "\n") !== theText)) { //the file isn't what the tab read, it changed on the disk: the page catches up with the text
			editorRender (theTab);
			}
		return (true);
		}));
	}
function editorEnd (theTab, flRevert) { //the tab isn't being edited any more; flRevert: the page goes back to the text that was saved. A promise
	const theSession = theTab.editorSession;
	if (theSession === undefined) {
		return (Promise.resolve ());
		}
	if (theSession.timerRender !== undefined) {
		clearTimeout (theSession.timerRender);
		}
	var thePromise = Promise.resolve ();
	if (flRevert && editorIsDirty (theSession)) {
		theSession.text = theSession.textSaved;
		thePromise = editorRender (theTab);
		}
	return (thePromise.then (function () {
		delete theTab.editorSession;
		editorUpdate ();
		}));
	}
function editorSave (theTab, flOverwrite) { //a promise for true when the file is written
	const theSession = theTab.editorSession;
	if (theSession === undefined) {
		return (Promise.resolve (false));
		}
	const theText = theSession.text;
	const theFileText = (theSession.flCrlf) ? theText.replace (/\n/g, "\r\n") : theText;
	return (bonbon.invoke ("editor.save", theSession.url, theFileText, flOverwrite === true, theSession.baseline).then (function (theResult) {
		if (theResult.flOk) {
			theSession.textSaved = theText;
			theSession.baseline = theResult.baseline;
			editorUpdateDirty ();
			if (theTab === editorTabShown) {
				editorShowStatus ("Saved");
				}
			return (true);
			}
		if (theResult.flChanged) { //another program, or another tab, wrote the file since it was read
			return (editorAsk (theResult.message + " Save your text over it?", [
				{name: "cancel", label: "Cancel", flDefault: true},
				{name: "overwrite", label: "Save Over It"}
				]).then (function (theAnswer) {
					return ((theAnswer === "overwrite") ? editorSave (theTab, true) : false);
					}));
			}
		return (editorTell (theResult.message).then (function () {
			return (false);
			}));
		}, function (err) {
			return (editorTell ("Can't save " + theSession.fname + " because " + err.message).then (function () {
				return (false);
				}));
			}));
	}
function editorSaveCommand () {
	const theTab = bonbon.currentTab ();
	if ((theTab.editorSession !== undefined) && (editorDialogResolve === undefined)) {
		editorSave (theTab);
		}
	}
function editorAskToSave (theTab) { //the tab's changes are about to be lost; a promise for true when they're saved or the reader said to drop them, false for Cancel. The session is over when it's true
	const theSession = theTab.editorSession;
	if (!editorIsDirty (theSession)) {
		return (editorEnd (theTab, false).then (function () {
			return (true);
			}));
		}
	return (editorAsk ("Save the changes you made to " + theSession.fname + "?", [
		{name: "discard", label: "Don't Save"},
		{name: "cancel", label: "Cancel"},
		{name: "save", label: "Save", flDefault: true}
		]).then (function (theAnswer) {
			if (theAnswer === "save") {
				return (editorSave (theTab).then (function (flSaved) {
					if (!flSaved) {
						return (false);
						}
					return (editorEnd (theTab, false).then (function () {
						return (true);
						}));
					}));
				}
			if (theAnswer === "discard") {
				return (editorEnd (theTab, true).then (function () {
					return (true);
					}));
				}
			return (false);
			}));
	}
function editorClose () { //the x in the editor's header, and the pen or the command when the editor is open
	const theTab = bonbon.currentTab ();
	if ((theTab.editorSession !== undefined) && (editorDialogResolve === undefined)) {
		editorAskToSave (theTab);
		}
	}
function editorToggle () {
	if (editorDialogResolve !== undefined) {
		return;
		}
	if (bonbon.currentTab ().editorSession === undefined) {
		editorOpen ();
		}
	else {
		editorClose ();
		}
	}

function editorNewFile () { //New Markdown File... in the File menu: the system's dialog asks where, the file is made with a little front matter, and it opens in the editor
	bonbon.invoke ("editor.newFile").then (function (theResult) {
		if (theResult.flOk) {
			editorUrlToEdit = editorGetUrlKey (theResult.url);
			bonbon.loadUrl (theResult.url, {newTab: bonbon.currentTab ().url !== undefined}); //in this tab when it's empty, as Open local file... does
			}
		else if (theResult.flCanceled !== true) {
			editorTell (theResult.message);
			}
		}).catch (function (err) {
			editorTell ("Can't make a new file because " + err.message);
			});
	}

//typing

function editorInsertText (theText) { //in place of the selection, as if typed, so Undo takes it back
	editorTextarea.focus ();
	var flDone = false;
	try {
		flDone = (theText.length === 0) ? document.execCommand ("delete") : document.execCommand ("insertText", false, theText);
		}
	catch (err) {
		}
	if (!flDone) {
		editorTextarea.setRangeText (theText, editorTextarea.selectionStart, editorTextarea.selectionEnd, "end");
		editorTextarea.dispatchEvent (new Event ("input", {bubbles: true}));
		}
	}
function editorWrapSelection (theMark) { //Cmd-B and Cmd-I: the mark goes on both sides of the selection, or comes off when it's there already
	const theValue = editorTextarea.value, ixStart = editorTextarea.selectionStart, ixEnd = editorTextarea.selectionEnd;
	const ctMark = theMark.length;
	const theSelection = theValue.substring (ixStart, ixEnd);
	function countStars (ix, theDirection) { //how many asterisks run from there
		var ct = 0;
		while (theValue.charAt (ix) === "*") {
			ct++;
			ix += theDirection;
			}
		return (ct);
		}
	const ctBefore = countStars (ixStart - 1, -1), ctAfter = countStars (ixEnd, 1);
	const flWrapped = (theMark === "*") ? ((ctBefore % 2 === 1) && (ctAfter % 2 === 1)) : ((ctBefore >= 2) && (ctAfter >= 2)); //*x* and ***x*** are italic, **x** isn't
	if (flWrapped) {
		editorTextarea.setSelectionRange (ixStart - ctMark, ixEnd + ctMark);
		editorInsertText (theSelection);
		editorTextarea.setSelectionRange (ixStart - ctMark, ixEnd - ctMark);
		}
	else {
		editorInsertText (theMark + theSelection + theMark);
		editorTextarea.setSelectionRange (ixStart + ctMark, ixEnd + ctMark);
		}
	}
function editorInsertLink () { //Cmd-K: the selection becomes a link's text, with the address ready to be typed; an address selected becomes the link's address
	const ixStart = editorTextarea.selectionStart;
	const theSelection = editorTextarea.value.substring (ixStart, editorTextarea.selectionEnd);
	if (/^(https?:\/\/|mailto:)\S+$/i.test (theSelection)) {
		const theWords = "text";
		editorInsertText ("[" + theWords + "](" + theSelection + ")");
		editorTextarea.setSelectionRange (ixStart + 1, ixStart + 1 + theWords.length);
		}
	else {
		const theAddress = "url";
		editorInsertText ("[" + theSelection + "](" + theAddress + ")");
		const ixAddress = ixStart + theSelection.length + 3;
		editorTextarea.setSelectionRange (ixAddress, ixAddress + theAddress.length);
		}
	}
function editorContinueList () { //Return in a list item starts the next one; in an empty item it ends the list. True when it was handled
	const theValue = editorTextarea.value, ixCaret = editorTextarea.selectionStart;
	if (ixCaret !== editorTextarea.selectionEnd) {
		return (false);
		}
	const ixLineStart = theValue.lastIndexOf ("\n", ixCaret - 1) + 1;
	var ixLineEnd = theValue.indexOf ("\n", ixCaret);
	if (ixLineEnd === -1) {
		ixLineEnd = theValue.length;
		}
	const theMatch = /^([ \t]*)(?:([-*+])|(\d{1,9})([.)]))([ \t]+)(\[[ xX]\][ \t]+)?(.*)$/.exec (theValue.substring (ixLineStart, ixCaret));
	if (theMatch === null) {
		return (false);
		}
	if ((theMatch [7].length === 0) && (theValue.substring (ixCaret, ixLineEnd).trim ().length === 0)) { //an item with nothing in it: the marker goes and the list is over, with an empty line after it so what's typed next isn't taken for more of the last item
		editorTextarea.setSelectionRange (ixLineStart, ixLineEnd);
		editorInsertText ("\n");
		return (true);
		}
	const theMarker = (theMatch [2] !== undefined) ? theMatch [2] : (Number (theMatch [3]) + 1) + theMatch [4];
	editorInsertText ("\n" + theMatch [1] + theMarker + theMatch [5] + ((theMatch [6] === undefined) ? "" : "[ ] "));
	return (true);
	}
function editorUnindent () { //Shift-Tab: a tab at the head of the line comes off
	const theValue = editorTextarea.value, ixStart = editorTextarea.selectionStart, ixEnd = editorTextarea.selectionEnd;
	const ixLineStart = theValue.lastIndexOf ("\n", ixStart - 1) + 1;
	if (theValue.charAt (ixLineStart) === "\t") {
		editorTextarea.setSelectionRange (ixLineStart, ixLineStart + 1);
		editorInsertText ("");
		editorTextarea.setSelectionRange (Math.max (ixLineStart, ixStart - 1), Math.max (ixLineStart, ixEnd - 1));
		}
	}
function editorKeyDown (event) {
	const flCommand = (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey;
	const theKey = event.key.toLowerCase ();
	var flHandled = true;
	if (flCommand && (theKey === "s")) { //the save key belongs to the text box, see the top of the file
		editorSaveCommand ();
		}
	else if (flCommand && (theKey === "b")) {
		editorWrapSelection ("**");
		}
	else if (flCommand && (theKey === "i")) {
		editorWrapSelection ("*");
		}
	else if (flCommand && (theKey === "k")) {
		editorInsertLink ();
		}
	else if ((event.key === "Tab") && !event.metaKey && !event.ctrlKey && !event.altKey) {
		if (event.shiftKey) {
			editorUnindent ();
			}
		else {
			editorInsertText ("\t");
			}
		}
	else if ((event.key === "Enter") && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey && !event.isComposing) {
		flHandled = editorContinueList ();
		}
	else {
		flHandled = false;
		}
	if (flHandled) {
		event.preventDefault ();
		event.stopPropagation ();
		}
	}
function editorTextChanged () {
	const theTab = editorTabShown;
	if ((theTab === undefined) || (theTab.editorSession === undefined)) {
		return;
		}
	theTab.editorSession.text = editorTextarea.value;
	editorUpdateDirty ();
	if (editorStatus.textContent.length > 0) { //it isn't saved any more
		editorShowStatus ("");
		}
	editorRenderSoon (theTab);
	}

//the two sides scroll together, each as far through itself as the other is

function editorGetPageScrollMax () {
	return (Math.max (0, document.documentElement.scrollHeight - window.innerHeight));
	}
function editorTextScrolled () {
	if (!bonbon.prefs.get ("editor.flScrollSync") || (Date.now () < editorIgnoreTextScrollUntil) || (editorTabShown === undefined)) {
		return;
		}
	const theMax = editorTextarea.scrollHeight - editorTextarea.clientHeight;
	if (theMax <= 0) {
		return;
		}
	editorIgnorePageScrollUntil = Date.now () + editorMsecsScrollEcho;
	window.scrollTo (0, Math.round ((editorTextarea.scrollTop / theMax) * editorGetPageScrollMax ()));
	}
function editorPageScrolled () {
	if ((editorTabShown === undefined) || !bonbon.prefs.get ("editor.flScrollSync") || (Date.now () < editorIgnorePageScrollUntil)) {
		return;
		}
	const theMax = editorGetPageScrollMax ();
	if (theMax <= 0) {
		return;
		}
	editorIgnoreTextScrollUntil = Date.now () + editorMsecsScrollEcho;
	editorTextarea.scrollTop = Math.round ((window.scrollY / theMax) * (editorTextarea.scrollHeight - editorTextarea.clientHeight));
	}

//the line between the two sides

function editorApplyPrefs () {
	document.documentElement.style.setProperty ("--editorWidth", bonbon.prefs.get ("editor.widthPercent") + "vw");
	document.documentElement.style.setProperty ("--editorFontSize", bonbon.prefs.get ("editor.fontSize") + "px");
	}
function editorStartDividerDrag (event) {
	if (event.button !== 0) {
		return;
		}
	event.preventDefault ();
	var thePercent = bonbon.prefs.get ("editor.widthPercent");
	editorDivider.setPointerCapture (event.pointerId);
	document.body.classList.add ("editorDragging");
	function moved (event) {
		thePercent = Math.min (80, Math.max (20, Math.round ((event.clientX / window.innerWidth) * 100)));
		document.documentElement.style.setProperty ("--editorWidth", thePercent + "vw");
		}
	function ended () {
		editorDivider.removeEventListener ("pointermove", moved);
		editorDivider.removeEventListener ("pointerup", ended);
		editorDivider.removeEventListener ("pointercancel", ended);
		document.body.classList.remove ("editorDragging");
		bonbon.prefs.set ("editor.widthPercent", thePercent);
		}
	editorDivider.addEventListener ("pointermove", moved);
	editorDivider.addEventListener ("pointerup", ended);
	editorDivider.addEventListener ("pointercancel", ended);
	}

//leaving: another page, a reload, a closed tab, a closed window

function editorGuardLeave (theInfo, proceed) { //bonbon.addLeaveGuard: true holds the tab until the reader has answered
	const theTab = theInfo.tab, theSession = theTab.editorSession;
	if (!editorIsDirty (theSession)) {
		return (false);
		}
	if (editorDialogResolve !== undefined) { //a question is up already; one at a time
		return (true);
		}
	if (theTab !== bonbon.currentTab ()) { //the reader sees what they're being asked about
		bonbon.switchToTab (bonbon.getTabs ().indexOf (theTab));
		}
	if (!theInfo.flClosing && (editorGetUrlKey (theInfo.urlNext) === theSession.urlKey)) { //a reload: the editor stays, with the file's text
		editorAsk ("Reload " + theSession.fname + " and lose the changes you made?", [
			{name: "cancel", label: "Cancel", flDefault: true},
			{name: "reload", label: "Reload"}
			]).then (function (theAnswer) {
				if (theAnswer === "reload") {
					theSession.text = theSession.textSaved;
					if (editorTabShown === theTab) {
						editorTextarea.value = theSession.text;
						}
					editorUpdateDirty ();
					proceed ();
					}
				});
		return (true);
		}
	editorAskToSave (theTab).then (function (flGoOn) {
		if (flGoOn) {
			proceed ();
			}
		});
	return (true);
	}
function editorPageLoaded (theInfo) { //a page arrived in a tab that's being edited: the same file read again (a reload), or another page
	const theTab = theInfo.tab, theSession = theTab.editorSession;
	if (theSession === undefined) {
		return;
		}
	if ((theInfo.kind !== "markdown") || (editorGetUrlKey (theInfo.url) !== theSession.urlKey)) {
		editorEnd (theTab, false);
		return;
		}
	if (!editorIsDirty (theSession)) { //the file as it is on the disk now
		bonbon.invoke ("editor.read", theSession.url).then (function (theResult) {
			if (theTab.editorSession !== theSession) {
				return;
				}
			if (!theResult.flOk) { //a tab in the background, say: it can be edited again when it's in front
				editorEnd (theTab, false);
				return;
				}
			const theText = theResult.text.replace (/\r\n/g, "\n");
			if (editorIsDirty (theSession)) { //typed in while the file was read: the text is checked against the file it came from, not this one
				return;
				}
			theSession.baseline = theResult.baseline;
			if (theText !== theSession.text) {
				theSession.flCrlf = theResult.text.indexOf ("\r\n") !== -1;
				theSession.text = theText;
				theSession.textSaved = theText;
				if (editorTabShown === theTab) {
					editorTextarea.value = theText;
					}
				editorUpdateDirty ();
				}
			});
		}
	}
function editorPageShown (theInfo) {
	editorUpdate ();
	if ((editorUrlToEdit !== undefined) && theInfo.flCurrent && (theInfo.kind === "markdown") && (editorGetUrlKey (theInfo.url) === editorUrlToEdit)) { //the file New Markdown File... made
		editorUrlToEdit = undefined;
		editorOpen ();
		}
	}
function editorAskAboutWindow () { //the window was closing with unsaved changes: each file in turn, and when none is left the window goes
	const theTab = bonbon.getTabs ().find (function (item) {
		return (editorIsDirty (item.editorSession));
		});
	if (theTab === undefined) {
		editorFlAskingAboutWindow = false;
		editorFlClosingWindow = true;
		bonbon.invoke ("editor.closeWindow");
		return;
		}
	if (theTab !== bonbon.currentTab ()) {
		bonbon.switchToTab (bonbon.getTabs ().indexOf (theTab));
		}
	editorAskToSave (theTab).then (function (flGoOn) {
		if (flGoOn) {
			editorAskAboutWindow ();
			}
		else {
			editorFlAskingAboutWindow = false;
			bonbon.invoke ("editor.stayOpen");
			}
		});
	}
function editorBeforeUnload (event) { //the window is closing or the app quitting; with unsaved changes it's stopped, and the reader asked
	if (editorFlClosingWindow) {
		return;
		}
	const flDirty = bonbon.getTabs ().some (function (item) {
		return (editorIsDirty (item.editorSession));
		});
	if (!flDirty) {
		return;
		}
	event.preventDefault ();
	event.returnValue = false;
	if (!editorFlAskingAboutWindow && (editorDialogResolve === undefined)) {
		editorFlAskingAboutWindow = true;
		setTimeout (editorAskAboutWindow, 0);
		}
	}

//startup

bonbon.addPreference ({section: "Editor", key: "editor.flScrollSync", label: "Scroll the page along with the text", description: "When you edit a page, each side follows the other.", type: "checkbox", default: true});
bonbon.addPreference ({section: "Editor", key: "editor.fontSize", label: "Size of the editor's text", type: "range", min: 11, max: 22, step: 1, default: 14});
bonbon.addPreference ({section: "Editor", key: "editor.widthPercent", label: "Width of the editor", description: "Percent of the window. Dragging the line between the text and the page changes it too.", type: "range", min: 20, max: 80, step: 1, default: 50});

editorBuildPane ();
const editorButton = bonbon.addToolbarButton ({name: "editor", icon: "fas fa-pen", title: editorWhyNot, onClick: editorToggle});
editorButton.classList.add ("disabled"); //until there's a page that can be edited
bonbon.addCommand ({name: "editor.edit", label: "Edit This Page", accelerator: "CmdOrCtrl+E", menu: "File", enabled: false, fn: editorToggle});
bonbon.addCommand ({name: "editor.newFile", label: "New Markdown File...", menu: "File", fn: editorNewFile});
editorCanEditBefore = false;

editorTextarea.addEventListener ("keydown", editorKeyDown);
editorTextarea.addEventListener ("input", editorTextChanged);
editorTextarea.addEventListener ("scroll", editorTextScrolled);
window.addEventListener ("scroll", editorPageScrolled);
new ResizeObserver (function () { //12/5/26 by CC -- the page's column is another width: the line was dragged, the window or the sidebar changed. Where the page goes then isn't the reader's doing (reading-position puts the words they were at back at the top), so the text doesn't follow it, and a scroll of the text just after isn't taken for an echo
	editorIgnorePageScrollUntil = Date.now () + editorMsecsScrollEcho;
	}).observe (bonbon.getPageColumn ());
window.addEventListener ("beforeunload", editorBeforeUnload);
editorSaveButton.addEventListener ("click", editorSaveCommand);
editorCloseButton.addEventListener ("click", editorClose);
editorDivider.addEventListener ("pointerdown", editorStartDividerDrag);
editorDivider.addEventListener ("dblclick", function () { //back to half and half
	bonbon.prefs.set ("editor.widthPercent", 50);
	});

bonbon.prefs.onChange (function (theKey) {
	if (theKey.indexOf ("editor.") === 0) {
		editorApplyPrefs ();
		}
	});
bonbon.addLeaveGuard (editorGuardLeave);
bonbon.on ("pageLoaded", editorPageLoaded);
bonbon.on ("pageShown", editorPageShown);
bonbon.on ("tabClosed", function (theInfo) {
	if ((theInfo.tab.editorSession !== undefined) && (theInfo.tab.editorSession.timerRender !== undefined)) {
		clearTimeout (theInfo.tab.editorSession.timerRender);
		}
	delete theInfo.tab.editorSession;
	});
bonbon.on ("startup", function () {
	editorApplyPrefs ();
	editorUpdate ();
	});
