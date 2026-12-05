/*  editor.js -- 12/5/26 by CC

	EDIT THIS PAGE, features/editor. The app is started on the fixture
	site, a Markdown file is written in a temporary folder and opened by
	its file: address, and the editor is used as a reader would: the pen,
	typing, the keys, saving, the questions about unsaved changes. What
	the app's side refuses is asked for directly. Run it from the code
	folder:

		xvfb-run -a node test/editor.js

	The pictures go in test/output, or where BONBON_TEST_SHOTS says.  */

const fs = require ("fs");
const os = require ("os");
const pathTool = require ("path");
const urlTool = require ("url");
const harness = require ("./harness.js");

const folderShots = (process.env.BONBON_TEST_SHOTS === undefined) ? pathTool.join (__dirname, "output") : process.env.BONBON_TEST_SHOTS;
const whyNot = "Only files on your disk can be edited";

function getStartingText () { //a page with everything the reading path does to one: front matter, a macro, a captioned picture, a floated one, HTML to strip, a list
	var theText = "---\ntitle: The harbor notes\nauthor: A. Reader\n---\n\n# {{page.title}}\n\nNotes kept by {{page.author}}. editor-start-marker\n\n![The harbor at dawn](harbor.png)\n\n![](badge.png) A picture at the head of a paragraph floats beside it, as it does when the file is read.\n\n<div class=\"evil\">html-inside-marker</div>\n\n## Things to do\n\n- mend the nets\n- paint the hull\n";
	for (var i = 1; i <= 40; i++) {
		theText += "\nParagraph " + i + " of the long part, there so both sides have something to scroll through.\n";
		}
	return (theText + "\neditor-end-marker\n");
	}

harness.runTest ("editor", async function () {
	const folderFiles = fs.mkdtempSync (pathTool.join (os.tmpdir (), "bonbon-editor-"));
	const pathFile = pathTool.join (folderFiles, "harbor notes.md"), pathOther = pathTool.join (folderFiles, "other.md"), pathNew = pathTool.join (folderFiles, "brand-new");
	const urlFile = urlTool.pathToFileURL (pathFile).href, urlOther = urlTool.pathToFileURL (pathOther).href;
	fs.writeFileSync (pathFile, getStartingText ());
	fs.writeFileSync (pathOther, "# Another file\n\nother-file-marker\n");
	["harbor.png", "badge.png"].forEach (function (fname) {
		fs.copyFileSync (pathTool.join (__dirname, "fixtures", "images", fname), pathTool.join (folderFiles, fname));
		});
	const theApp = await harness.launchApp ();
	const thePage = theApp.page;
	function readFile () {
		return (fs.readFileSync (pathFile).toString ());
		}
	function getEditorState () {
		return (harness.evaluate (theApp, function () {
			const theButton = document.querySelector (".buttonFeature[data-name='editor']");
			const theTextarea = document.querySelector (".textareaEditor");
			const theDialog = document.querySelector (".divEditorDialog");
			return ({
				flButton: theButton !== null,
				flButtonDisabled: (theButton !== null) && theButton.classList.contains ("disabled"),
				flButtonCurrent: (theButton !== null) && theButton.classList.contains ("current"),
				titleButton: (theButton === null) ? undefined : theButton.title,
				flPane: getComputedStyle (document.querySelector (".divEditorPane")).display !== "none",
				flBodyClass: document.body.classList.contains ("editorShowing"),
				flDirty: document.querySelector (".spanEditorDirty").classList.contains ("showing"),
				name: document.querySelector (".spanEditorName").textContent,
				text: theTextarea.value,
				selection: theTextarea.value.substring (theTextarea.selectionStart, theTextarea.selectionEnd),
				dialog: (theDialog === null) ? undefined : theDialog.querySelector (".divEditorDialogMessage").textContent,
				marginPage: getComputedStyle (document.querySelector (".divPageArea")).marginLeft
				});
			}));
		}
	function setText (theText, ixStart, ixEnd) { //the text box's whole text, as a reader's paste would set it, and the selection
		return (harness.evaluate (theApp, function (theParams) {
			const theTextarea = document.querySelector (".textareaEditor");
			theTextarea.focus ();
			theTextarea.select ();
			document.execCommand ("insertText", false, theParams.text);
			theTextarea.setSelectionRange (theParams.ixStart, (theParams.ixEnd === undefined) ? theParams.ixStart : theParams.ixEnd);
			}, {text: theText, ixStart: (ixStart === undefined) ? theText.length : ixStart, ixEnd}));
		}
	function waitForPageText (theText) {
		return (thePage.waitForFunction (function (theText) {
			return (document.querySelector (".divPage").innerText.indexOf (theText) !== -1);
			}, theText, {timeout: 5000}));
		}
	function waitForDialog () {
		return (thePage.waitForSelector (".divEditorDialog", {timeout: 5000}));
		}
	async function answerDialog (theName) {
		await thePage.click (".divEditorDialog .buttonEditorDialog[data-name='" + theName + "']");
		await thePage.waitForSelector (".divEditorDialog", {state: "detached", timeout: 5000});
		}
	function invoke (theChannel, ...theArgs) {
		return (harness.evaluate (theApp, function (theParams) {
			return (bonbon.invoke (theParams.channel, ...theParams.args));
			}, {channel: theChannel, args: theArgs}));
		}
	try {
		await harness.waitForPage (theApp, {text: "Welcome to the BonBon test site"});

		//A PAGE FROM THE WEB: the pen is there, gray, and says why; the command is off; nothing opens; the app's side refuses the address
		var theState = await getEditorState ();
		harness.assert (theState.flButton && theState.flButtonDisabled && !theState.flButtonCurrent, "on a page from the web the pen should be there and disabled: " + JSON.stringify (theState));
		harness.assert (theState.titleButton === whyNot, "the disabled pen should say why, not " + JSON.stringify (theState.titleButton) + ".");
		harness.assert (!theState.flPane && !theState.flBodyClass && (theState.marginPage === "0px"), "with no editor open nothing should show and the page shouldn't be moved: " + JSON.stringify (theState));
		var theFileMenu = await harness.getMenuItems (theApp, "File");
		var theEditItem = theFileMenu.find (function (item) {return (item.label === "Edit This Page");});
		var theNewItem = theFileMenu.find (function (item) {return (item.label === "New Markdown File...");});
		harness.assert ((theEditItem !== undefined) && (theEditItem.accelerator === "CmdOrCtrl+E") && (theEditItem.enabled === false), "File > Edit This Page should be there with CmdOrCtrl+E, disabled on a web page: " + JSON.stringify (theEditItem));
		harness.assert ((theNewItem !== undefined) && (theNewItem.accelerator === undefined) && theNewItem.enabled, "File > New Markdown File... should be there, with no key: " + JSON.stringify (theNewItem));
		harness.assert (!theFileMenu.some (function (item) {return ((typeof item.accelerator === "string") && /\+S$/i.test (item.accelerator) && /edit|save the page|markdown file/i.test (item.label));}), "the editor's save key shouldn't be in the menu bar.");
		harness.assert ((await harness.runCommand (theApp, "editor.edit")) === false, "the Edit command shouldn't run on a web page.");
		harness.assert (!(await thePage.isVisible (".buttonFeature[data-name='editor']")), "on a page from the web the pen shouldn't take room in the address bar."); //12/5/26 by CC -- it's there, disabled, and not shown: see the whole-app pass in worknotes.md
		await thePage.dispatchEvent (".buttonFeature[data-name='editor']", "click"); //it has no box to click on, so the click is sent to it
		harness.assert (!(await getEditorState ()).flPane, "a click on the disabled pen shouldn't open the editor.");
		const urlHome = (await harness.getState (theApp)).url;
		var theAnswer = await invoke ("editor.read", urlHome);
		harness.assert ((theAnswer.flOk === false) && (theAnswer.message.indexOf (whyNot) === 0), "the app should refuse to read a web address for editing: " + JSON.stringify (theAnswer));
		theAnswer = await invoke ("editor.save", urlHome, "nothing", true);
		harness.assert (theAnswer.flOk === false, "the app should refuse to save to a web address: " + JSON.stringify (theAnswer));
		theAnswer = await invoke ("editor.save", urlFile, "written from a web page", true);
		harness.assert ((theAnswer.flOk === false) && (readFile () === getStartingText ()), "the app should refuse to write a file the tab isn't showing: " + JSON.stringify (theAnswer));

		//AN EMPTY TAB: the same
		await harness.evaluate (theApp, function () {
			bonbon.newTab ();
			});
		theState = await getEditorState ();
		harness.assert (theState.flButtonDisabled && !theState.flPane && (theState.titleButton === whyNot), "in an empty tab the pen should be disabled: " + JSON.stringify (theState));
		harness.assert ((await harness.runCommand (theApp, "editor.edit")) === false, "the Edit command shouldn't run in an empty tab.");
		theAnswer = await invoke ("editor.save", urlFile, "written from an empty tab", true);
		harness.assert ((theAnswer.flOk === false) && (readFile () === getStartingText ()), "the app should refuse to write a file from an empty tab: " + JSON.stringify (theAnswer));

		//A LOCAL FILE: the pen comes alive, and the app still won't write before the file was opened in the editor, or write its neighbor
		await harness.openUrl (theApp, urlFile, {text: "editor-start-marker"});
		theState = await getEditorState ();
		harness.assert (!theState.flButtonDisabled && (theState.titleButton === "Edit this page") && !theState.flPane, "on a local Markdown file the pen should be enabled and the editor closed: " + JSON.stringify (theState));
		theAnswer = await invoke ("editor.save", urlFile, "written before it was read", true);
		harness.assert ((theAnswer.flOk === false) && (readFile () === getStartingText ()), "the app should refuse to save a file that wasn't opened in the editor: " + JSON.stringify (theAnswer));
		theAnswer = await invoke ("editor.read", urlOther);
		harness.assert ((theAnswer.flOk === false) && (theAnswer.message.indexOf ("isn't the page this tab is showing") !== -1), "the app should refuse to read a file that isn't the tab's: " + JSON.stringify (theAnswer));

		//OPEN THE EDITOR, with the pen
		await thePage.click (".buttonFeature[data-name='editor']");
		await thePage.waitForSelector (".divEditorPane.showing");
		theState = await getEditorState ();
		harness.assert (theState.text === getStartingText (), "the editor should hold the file's text, front matter and all.");
		harness.assert (theState.flButtonCurrent && theState.flBodyClass && !theState.flDirty && (theState.name === "harbor notes.md"), "the editor should be open, clean and named for the file: " + JSON.stringify ({flButtonCurrent: theState.flButtonCurrent, flDirty: theState.flDirty, name: theState.name}));
		harness.assert (parseFloat (theState.marginPage) > 300, "the page should keep to the right of the editor, its margin is " + theState.marginPage + ".");
		harness.assert (await harness.evaluate (theApp, function () {
			return (document.activeElement === document.querySelector (".textareaEditor"));
			}), "the text box should have the focus.");
		const theLayout = await harness.evaluate (theApp, function () {
			const rectPane = document.querySelector (".divEditorPane").getBoundingClientRect (), rectPage = document.querySelector (".divPage").getBoundingClientRect (), rectChrome = document.querySelector (".divChrome").getBoundingClientRect ();
			const theStyle = getComputedStyle (document.querySelector (".textareaEditor"));
			return ({paneRight: rectPane.right, paneTop: rectPane.top, pageLeft: rectPage.left, chromeBottom: rectChrome.bottom, fontFamily: theStyle.fontFamily, whiteSpace: theStyle.whiteSpace});
			});
		harness.assert ((theLayout.pageLeft >= theLayout.paneRight - 1) && (Math.abs (theLayout.paneTop - theLayout.chromeBottom) <= 1), "the editor should sit under the chrome with the page beside it, not over it: " + JSON.stringify (theLayout));
		harness.assert (/mono|menlo|consolas/i.test (theLayout.fontFamily) && (theLayout.whiteSpace === "pre-wrap"), "the text should be monospaced and wrapped: " + JSON.stringify (theLayout));
		await harness.screenshot (theApp, pathTool.join (folderShots, "16-editor-split.png"));

		//TYPING: the page follows, through the app's own path, and the file isn't touched
		await thePage.keyboard.press ("Control+End");
		await thePage.keyboard.type ("\ntyped-live-marker <script>window.editorHacked = true;</script><b>bold-html</b>\n");
		await waitForPageText ("typed-live-marker");
		theState = await getEditorState ();
		harness.assert (theState.flDirty, "the dot should show when there are unsaved changes.");
		harness.assert (readFile () === getStartingText (), "typing shouldn't write the file.");
		var thePreview = await harness.evaluate (theApp, function () {
			const divPage = document.querySelector (".divPage");
			return ({
				ctScripts: divPage.querySelectorAll ("script").length,
				ctHtml: divPage.querySelectorAll ("b, .evil").length,
				flHacked: window.editorHacked !== undefined,
				flCaption: (divPage.querySelector (".divInlineImage") !== null) && (divPage.querySelector (".divInlineImage").textContent.indexOf ("The harbor at dawn") !== -1),
				flFloated: divPage.querySelector ("img.imgRightMargin") !== null,
				h1: divPage.querySelector ("h1").textContent,
				text: divPage.innerText,
				title: document.title,
				source: currentTab ().source
				});
			});
		harness.assert ((thePreview.ctScripts === 0) && (thePreview.ctHtml === 0) && !thePreview.flHacked, "HTML in the text should be stripped from the preview, and no script run: " + JSON.stringify ({ctScripts: thePreview.ctScripts, ctHtml: thePreview.ctHtml, flHacked: thePreview.flHacked}));
		harness.assert (thePreview.flCaption && thePreview.flFloated, "the preview's pictures should be captioned and floated as a read page's are.");
		harness.assert ((thePreview.h1.indexOf ("The harbor notes") !== -1) && (thePreview.text.indexOf ("{{page.") === -1) && (thePreview.text.indexOf ("Notes kept by A. Reader") !== -1), "the preview's macros should be filled in from the front matter.");
		harness.assert (thePreview.text.indexOf ("author: A. Reader") === -1, "the front matter shouldn't be drawn in the preview.");

		//THE FRONT MATTER is part of the text: a new title is in the heading, and names the tab
		var theText = (await getEditorState ()).text;
		var ixTitle = theText.indexOf ("The harbor notes");
		await harness.evaluate (theApp, function (theParams) {
			document.querySelector (".textareaEditor").setSelectionRange (theParams.ixStart, theParams.ixEnd);
			}, {ixStart: ixTitle, ixEnd: ixTitle + "The harbor notes".length});
		await thePage.keyboard.type ("Retitled in the editor");
		await thePage.waitForFunction (function () {
			return ((document.querySelector (".divPage h1").textContent.indexOf ("Retitled in the editor") !== -1) && (document.title === "Retitled in the editor"));
			}, undefined, {timeout: 5000});

		//THE KEYS: tab, bold, italic, link, lists
		await setText ("alpha beta", 0, 5);
		await thePage.keyboard.press ("Control+b");
		theState = await getEditorState ();
		harness.assert ((theState.text === "**alpha** beta") && (theState.selection === "alpha"), "Ctrl-B should put the selection in **: " + JSON.stringify (theState.text));
		await thePage.keyboard.press ("Control+b");
		harness.assert ((await getEditorState ()).text === "alpha beta", "Ctrl-B again should take the ** off.");
		await thePage.keyboard.press ("Control+i");
		theState = await getEditorState ();
		harness.assert ((theState.text === "*alpha* beta") && (theState.selection === "alpha"), "Ctrl-I should put the selection in *: " + JSON.stringify (theState.text));
		await setText ("alpha beta", 6, 10);
		await thePage.keyboard.press ("Control+k");
		theState = await getEditorState ();
		harness.assert ((theState.text === "alpha [beta](url)") && (theState.selection === "url"), "Ctrl-K should make the selection a link with the address selected: " + JSON.stringify (theState));
		await setText ("see https://example.com/a.md", 4, 28);
		await thePage.keyboard.press ("Control+k");
		theState = await getEditorState ();
		harness.assert ((theState.text === "see [text](https://example.com/a.md)") && (theState.selection === "text"), "Ctrl-K on an address should make it the link's address: " + JSON.stringify (theState));
		await setText ("x");
		await thePage.keyboard.press ("Tab");
		await thePage.keyboard.type ("y");
		theState = await getEditorState ();
		harness.assert (theState.text === "x\ty", "Tab should type a tab and leave the focus in the text: " + JSON.stringify (theState.text));
		await setText ("- one");
		await thePage.keyboard.press ("Enter");
		await thePage.keyboard.type ("two");
		harness.assert ((await getEditorState ()).text === "- one\n- two", "Return in a list should start the next item.");
		await thePage.keyboard.press ("Enter");
		await thePage.keyboard.press ("Enter");
		await thePage.keyboard.type ("after");
		harness.assert ((await getEditorState ()).text === "- one\n- two\n\nafter", "Return in an empty item should end the list: " + JSON.stringify ((await getEditorState ()).text));
		await setText ("  9. nine");
		await thePage.keyboard.press ("Enter");
		harness.assert ((await getEditorState ()).text === "  9. nine\n  10. ", "Return in a numbered list should count on, at the same indent: " + JSON.stringify ((await getEditorState ()).text));
		await setText ("- [x] done");
		await thePage.keyboard.press ("Enter");
		harness.assert ((await getEditorState ()).text === "- [x] done\n- [ ] ", "Return in a checklist should start an unchecked item.");
		await setText ("**bold** at the head of a line isn't a list");
		await thePage.keyboard.press ("Enter");
		harness.assert ((await getEditorState ()).text === "**bold** at the head of a line isn't a list\n", "Return on a line that isn't a list item should just be a Return.");
		await thePage.keyboard.press ("Control+z"); //the keys type as a reader does, so Undo takes them back
		harness.assert ((await getEditorState ()).text === "**bold** at the head of a line isn't a list", "Undo should take back what a key typed.");

		//SAVE, with the key, in the text: the file is written whole, and nothing is left beside it
		const textToSave = "---\ntitle: Saved from the editor\n---\n\n# {{page.title}}\n\nsaved-text-marker\n\n![The harbor at dawn](harbor.png)\n";
		await setText (textToSave);
		await waitForPageText ("saved-text-marker");
		harness.assert (readFile () === getStartingText (), "the file shouldn't be written before Save.");
		await thePage.keyboard.press ("Control+s");
		await thePage.waitForFunction (function () {
			return (!document.querySelector (".spanEditorDirty").classList.contains ("showing"));
			}, undefined, {timeout: 5000});
		harness.assert (readFile () === textToSave, "Ctrl-S in the text should write the file.");
		harness.assert (fs.readdirSync (folderFiles).sort ().join (",") === "badge.png,harbor notes.md,harbor.png,other.md", "saving should leave no temporary file behind: " + fs.readdirSync (folderFiles).join (","));
		harness.assert ((await harness.getState (theApp)).url === urlFile, "the tab should still be on the file.");

		//ONLY THE TAB'S FILE: the neighbor is refused while this one is open
		theAnswer = await invoke ("editor.save", urlOther, "written over the neighbor", true);
		harness.assert ((theAnswer.flOk === false) && (fs.readFileSync (pathOther).toString ().indexOf ("other-file-marker") !== -1), "the app should refuse to write another file than the tab's: " + JSON.stringify (theAnswer));
		theAnswer = await invoke ("editor.save", urlTool.pathToFileURL (pathTool.join (folderFiles, "harbor.png")).href, "not a picture", true);
		harness.assert (theAnswer.flOk === false, "the app should refuse to write a file that isn't Markdown.");

		//CHANGED ON THE DISK since it was read: asked before it's written over
		const textFromOutside = textToSave + "\nwritten-by-another-program\n";
		fs.writeFileSync (pathFile, textFromOutside);
		fs.utimesSync (pathFile, new Date (), new Date (Date.now () + 5000));
		await thePage.click (".textareaEditor");
		await thePage.keyboard.press ("Control+End");
		await thePage.keyboard.type ("mine-marker\n");
		await thePage.keyboard.press ("Control+s");
		await waitForDialog ();
		theState = await getEditorState ();
		harness.assert (theState.dialog.indexOf ("was changed on the disk") !== -1, "a file changed on the disk should be asked about, not " + JSON.stringify (theState.dialog) + ".");
		await harness.screenshot (theApp, pathTool.join (folderShots, "16-editor-changed-on-disk.png"));
		await answerDialog ("cancel");
		harness.assert (readFile () === textFromOutside, "Cancel should leave the other program's text on the disk.");
		harness.assert ((await getEditorState ()).flDirty, "after Cancel the changes are still unsaved.");
		await thePage.keyboard.press ("Control+s");
		await waitForDialog ();
		await answerDialog ("overwrite");
		await thePage.waitForFunction (function () {
			return (!document.querySelector (".spanEditorDirty").classList.contains ("showing"));
			}, undefined, {timeout: 5000});
		harness.assert (readFile () === textToSave + "mine-marker\n", "Save Over It should write the editor's text.");
		fs.utimesSync (pathFile, new Date (), new Date (Date.now () + 9000)); //the time moves and the text doesn't: that isn't a change
		await thePage.keyboard.type ("again-marker\n");
		await thePage.keyboard.press ("Control+s");
		await thePage.waitForFunction (function () {
			return (!document.querySelector (".spanEditorDirty").classList.contains ("showing"));
			}, undefined, {timeout: 5000});
		harness.assert (readFile () === textToSave + "mine-marker\nagain-marker\n", "a file whose time changed but whose text didn't should be saved without a question.");
		const textOnDisk = readFile ();

		//GOING TO ANOTHER PAGE with unsaved changes: asked; Cancel stays, Don't Save goes and the page isn't left with the dropped text
		await thePage.keyboard.type ("unsaved-marker\n");
		await waitForPageText ("unsaved-marker");
		await harness.evaluate (theApp, function (urlHome) {
			bonbon.loadUrl (urlHome);
			}, urlHome);
		await waitForDialog ();
		harness.assert ((await getEditorState ()).dialog === "Save the changes you made to harbor notes.md?", "leaving with unsaved changes should ask, not " + JSON.stringify ((await getEditorState ()).dialog) + ".");
		await thePage.mouse.click (5, 700); //12/5/26 by CC -- a click on the dimmed window: the focus stays on the question's buttons, Tab stays among them, nothing is typed in the text behind, and Escape still answers
		await thePage.keyboard.press ("Tab");
		await thePage.keyboard.press ("Tab");
		await thePage.keyboard.press ("Tab");
		await thePage.keyboard.press ("Tab");
		await thePage.keyboard.type ("q");
		var theFocus = await harness.evaluate (theApp, function () {
			return ({flInDialog: (document.activeElement !== null) && (document.activeElement.closest (".divEditorDialog") !== null), text: document.querySelector (".textareaEditor").value});
			});
		harness.assert (theFocus.flInDialog && (theFocus.text.indexOf ("unsaved-marker\nq") === -1) && (theFocus.text.indexOf ("unsaved-marker\n") !== -1), "while a question is up the focus should stay in it and no key should reach the text: " + JSON.stringify ({flInDialog: theFocus.flInDialog, tail: theFocus.text.slice (-30)}));
		await thePage.keyboard.press ("Escape");
		await thePage.waitForSelector (".divEditorDialog", {state: "detached"});
		theState = await getEditorState ();
		harness.assert (((await harness.getState (theApp)).url === urlFile) && theState.flPane && theState.flDirty && (theState.text.indexOf ("unsaved-marker") !== -1), "Escape should leave the tab on the file with the changes in the editor.");
		await harness.pressAccelerator (theApp, "CmdOrCtrl+R"); //a reload is a way to lose them too
		await waitForDialog ();
		harness.assert ((await getEditorState ()).dialog.indexOf ("Reload harbor notes.md") === 0, "a reload with unsaved changes should ask.");
		await answerDialog ("cancel");
		harness.assert ((await getEditorState ()).text.indexOf ("unsaved-marker") !== -1, "Cancel should keep the changes.");
		await harness.evaluate (theApp, function (urlHome) {
			bonbon.loadUrl (urlHome);
			}, urlHome);
		await waitForDialog ();
		await answerDialog ("discard");
		await harness.waitForPage (theApp, {url: urlHome, text: "Welcome to the BonBon test site"});
		theState = await getEditorState ();
		harness.assert (!theState.flPane && !theState.flBodyClass && theState.flButtonDisabled && (theState.marginPage === "0px"), "on the web page the editor should be gone and the pen disabled: " + JSON.stringify (theState));
		harness.assert (readFile () === textOnDisk, "Don't Save shouldn't write the file.");
		await harness.evaluate (theApp, function () {
			bonbon.goBack ();
			});
		await harness.waitForPage (theApp, {url: urlFile, text: "again-marker"});
		harness.assert ((await harness.getPageText (theApp)).indexOf ("unsaved-marker") === -1, "back on the file, the dropped text shouldn't be in the page.");

		//12/5/26 by CC -- FORWARD AND BACK with unsaved changes, then Cancel: the tab's place in its history is where it was, not where the arrow was going
		function getHistoryState () {
			return (harness.evaluate (theApp, function () {
				const theTab = currentTab ();
				return ({ixHistory: theTab.ixHistory, urlInHistory: theTab.pageHistory [theTab.ixHistory], url: theTab.url, ctHistory: theTab.pageHistory.length, flForwardDisabled: document.querySelector (".buttonForward").classList.contains ("disabled"), flBackDisabled: document.querySelector (".buttonBack").classList.contains ("disabled")});
				}));
			}
		const theHistoryBefore = await getHistoryState ();
		harness.assert ((theHistoryBefore.url === urlFile) && (theHistoryBefore.urlInHistory === urlFile) && (theHistoryBefore.ixHistory === theHistoryBefore.ctHistory - 2) && !theHistoryBefore.flForwardDisabled, "after Back the tab should be on the file with a page ahead of it: " + JSON.stringify (theHistoryBefore));
		harness.assert ((await harness.pressAccelerator (theApp, "CmdOrCtrl+E")) === "Edit This Page", "CmdOrCtrl+E should be Edit This Page.");
		await thePage.waitForSelector (".divEditorPane.showing");
		await thePage.keyboard.press ("Control+End");
		await thePage.keyboard.type ("history-marker\n");
		await thePage.click (".buttonForward"); //the arrow in the address bar
		await waitForDialog ();
		await answerDialog ("cancel");
		var theHistory = await getHistoryState ();
		harness.assert (JSON.stringify (theHistory) === JSON.stringify (theHistoryBefore), "Forward, then Cancel, should leave the tab's history where it was: " + JSON.stringify (theHistory) + ", it was " + JSON.stringify (theHistoryBefore));
		await harness.evaluate (theApp, function () {
			bonbon.goForward ();
			});
		await waitForDialog ();
		await thePage.keyboard.press ("Escape");
		await thePage.waitForSelector (".divEditorDialog", {state: "detached"});
		theHistory = await getHistoryState ();
		harness.assert (JSON.stringify (theHistory) === JSON.stringify (theHistoryBefore), "bonbon.goForward, then Escape, should leave the tab's history where it was: " + JSON.stringify (theHistory));
		await thePage.click (".buttonForward");
		await waitForDialog ();
		await answerDialog ("discard"); //and when the reader says to go on, it goes where the arrow pointed
		await harness.waitForPage (theApp, {url: urlHome, text: "Welcome to the BonBon test site"});
		theHistory = await getHistoryState ();
		harness.assert ((theHistory.ixHistory === theHistoryBefore.ixHistory + 1) && (theHistory.urlInHistory === urlHome) && theHistory.flForwardDisabled && (theHistory.ctHistory === theHistoryBefore.ctHistory), "Forward, then Don't Save, should go forward: " + JSON.stringify (theHistory));
		await thePage.click (".buttonBack");
		await harness.waitForPage (theApp, {url: urlFile, text: "again-marker"});
		theHistory = await getHistoryState ();
		harness.assert (JSON.stringify (theHistory) === JSON.stringify (theHistoryBefore), "Back with nothing unsaved should just go back: " + JSON.stringify (theHistory));
		harness.assert (readFile () === textOnDisk, "none of that should have written the file.");

		//THE COMMAND AND ITS KEY open it; closing a tab with unsaved changes asks; Save there saves and closes
		await harness.runCommand (theApp, "editor.edit");
		await thePage.waitForSelector (".divEditorPane.showing");
		await thePage.keyboard.press ("Control+End");
		await thePage.keyboard.type ("kept-on-close-marker\n");
		const ctTabsBefore = (await harness.getState (theApp)).ctTabs;
		await thePage.click (".divTabs .divTab.current .spanTabClose");
		await waitForDialog ();
		await answerDialog ("cancel");
		harness.assert ((await harness.getState (theApp)).ctTabs === ctTabsBefore, "Cancel should keep the tab.");
		await thePage.click (".divTabs .divTab.current .spanTabClose");
		await waitForDialog ();
		await answerDialog ("save");
		await thePage.waitForFunction (function (ctTabsBefore) {
			return (tabs.length === ctTabsBefore - 1);
			}, ctTabsBefore, {timeout: 5000});
		harness.assert (readFile () === textOnDisk + "kept-on-close-marker\n", "Save, asked as the tab closed, should write the file.");
		harness.assert (!(await getEditorState ()).flPane, "with the tab closed the editor should be gone.");

		//12/5/26 by CC -- ONE FILE IN TWO TABS: what one tab saved is a change on the disk to the other, which is asked before it writes over it
		async function waitForClean () {
			await thePage.waitForFunction (function () {
				return (!document.querySelector (".spanEditorDirty").classList.contains ("showing"));
				}, undefined, {timeout: 5000});
			}
		await harness.openUrl (theApp, urlOther, {text: "other-file-marker"});
		await thePage.click (".buttonFeature[data-name='editor']");
		await thePage.waitForSelector (".divEditorPane.showing");
		const ixFirstTab = (await harness.getState (theApp)).ixCurrentTab;
		await harness.evaluate (theApp, function (urlOther) {
			bonbon.loadUrl (urlOther, {newTab: true});
			}, urlOther);
		await thePage.waitForFunction (function (ixFirstTab) {
			return ((ixCurrentTab !== ixFirstTab) && (currentTab ().source !== undefined) && (document.querySelector (".divPage").innerText.indexOf ("other-file-marker") !== -1) && !document.querySelector (".buttonFeature[data-name='editor']").classList.contains ("disabled"));
			}, ixFirstTab, {timeout: 5000});
		await thePage.click (".buttonFeature[data-name='editor']");
		await thePage.waitForSelector (".divEditorPane.showing");
		const ixSecondTab = (await harness.getState (theApp)).ixCurrentTab;
		await setText ("# Another file\n\nfrom-the-second-tab\n");
		await thePage.keyboard.press ("Control+s");
		await waitForClean ();
		harness.assert (fs.readFileSync (pathOther).toString () === "# Another file\n\nfrom-the-second-tab\n", "the second tab's save should be on the disk.");
		await harness.evaluate (theApp, function (ixFirstTab) {
			bonbon.switchToTab (ixFirstTab);
			}, ixFirstTab);
		await thePage.waitForFunction (function () {
			return (document.querySelector (".textareaEditor").value.indexOf ("other-file-marker") !== -1);
			}, undefined, {timeout: 5000});
		await setText ("# Another file\n\nfrom-the-first-tab\n");
		await thePage.keyboard.press ("Control+s");
		await waitForDialog ();
		harness.assert ((await getEditorState ()).dialog.indexOf ("other.md was changed on the disk") === 0, "a save over what another tab saved should be asked about, not " + JSON.stringify ((await getEditorState ()).dialog) + ".");
		await answerDialog ("cancel");
		harness.assert (fs.readFileSync (pathOther).toString () === "# Another file\n\nfrom-the-second-tab\n", "Cancel should leave the second tab's text on the disk.");
		await thePage.keyboard.press ("Control+s");
		await waitForDialog ();
		await answerDialog ("overwrite");
		await waitForClean ();
		harness.assert (fs.readFileSync (pathOther).toString () === "# Another file\n\nfrom-the-first-tab\n", "Save Over It should write the first tab's text.");
		await thePage.keyboard.press ("Control+End");
		await thePage.keyboard.type ("more\n");
		await thePage.keyboard.press ("Control+s"); //its own save isn't a change to it
		await waitForClean ();
		harness.assert ((await getEditorState ()).dialog === undefined, "a tab's second save shouldn't be asked about.");
		await harness.evaluate (theApp, function (ixSecondTab) {
			bonbon.switchToTab (ixSecondTab);
			}, ixSecondTab);
		await thePage.waitForFunction (function () {
			return (document.querySelector (".textareaEditor").value.indexOf ("from-the-second-tab") !== -1);
			}, undefined, {timeout: 5000});
		await thePage.click (".textareaEditor");
		await thePage.keyboard.press ("Control+End");
		await thePage.keyboard.type ("second again\n");
		await thePage.keyboard.press ("Control+s"); //and the other way round
		await waitForDialog ();
		await answerDialog ("cancel");
		harness.assert (fs.readFileSync (pathOther).toString () === "# Another file\n\nfrom-the-first-tab\nmore\n", "the second tab shouldn't write over the first tab's save unasked.");
		await thePage.click (".divTabs .divTab.current .spanTabClose");
		await waitForDialog ();
		await answerDialog ("discard");
		await thePage.waitForFunction (function (ixFirstTab) {
			return ((ixCurrentTab === ixFirstTab) && document.querySelector (".divEditorPane").classList.contains ("showing"));
			}, ixFirstTab, {timeout: 5000});
		await thePage.click (".buttonEditorClose");
		await thePage.waitForSelector (".divEditorPane", {state: "hidden"});
		fs.writeFileSync (pathOther, "# Another file\n\nother-file-marker\n");

		//THE LINE BETWEEN THE SIDES drags, and the two sides scroll together; in a dark stylesheet the editor is dark too
		fs.writeFileSync (pathFile, getStartingText ());
		await harness.openUrl (theApp, urlFile, {text: "editor-end-marker"});
		await thePage.click (".buttonFeature[data-name='editor']");
		await thePage.waitForSelector (".divEditorPane.showing");
		const rectDivider = await harness.evaluate (theApp, function () {
			const theRect = document.querySelector (".divEditorDivider").getBoundingClientRect ();
			return ({x: theRect.left + theRect.width / 2, y: theRect.top + 200, width: window.innerWidth});
			});
		await thePage.mouse.move (rectDivider.x, rectDivider.y);
		await thePage.mouse.down ();
		await thePage.mouse.move (rectDivider.width * 0.35, rectDivider.y, {steps: 4});
		await thePage.mouse.up ();
		await thePage.waitForFunction (function () {
			return (bonbon.prefs.get ("editor.widthPercent") === 35);
			}, undefined, {timeout: 5000});
		const widthPane = await harness.evaluate (theApp, function () {
			return (document.querySelector (".divEditorPane").getBoundingClientRect ().width / window.innerWidth);
			});
		harness.assert (Math.abs (widthPane - 0.35) < 0.01, "dragging the line should make the editor 35% of the window, it's " + widthPane + ".");
		harness.assert ((await harness.getPrefs (theApp)).prefs ["editor.widthPercent"] === 35, "the width should be remembered in prefs.json.");
		await harness.setPref (theApp, "editor.widthPercent", 50);
		await harness.evaluate (theApp, function () { //12/5/26 by CC -- the page is laid out in the new width first. In the same frame as the width, reading-position puts the page back where the reader was, as it should, and the scroll below would be undone
			return (new Promise (function (resolve) {
				requestAnimationFrame (function () {
					requestAnimationFrame (resolve);
					});
				}));
			});
		var theScroll = await harness.evaluate (theApp, function () {
			return (new Promise (function (resolve) {
				const theTextarea = document.querySelector (".textareaEditor");
				theTextarea.scrollTop = theTextarea.scrollHeight;
				setTimeout (function () {
					resolve ({scrollY: window.scrollY, max: document.documentElement.scrollHeight - window.innerHeight, textMax: theTextarea.scrollHeight - theTextarea.clientHeight});
					}, 300);
				}));
			});
		harness.assert ((theScroll.textMax > 100) && (theScroll.max > 100) && (Math.abs (theScroll.scrollY - theScroll.max) <= 2), "scrolling the text to its end should take the page to its end: " + JSON.stringify (theScroll));
		theScroll = await harness.evaluate (theApp, function () {
			return (new Promise (function (resolve) {
				const theTextarea = document.querySelector (".textareaEditor");
				setTimeout (function () {
					window.scrollTo (0, Math.round ((document.documentElement.scrollHeight - window.innerHeight) / 2));
					setTimeout (function () {
						resolve ({ratio: theTextarea.scrollTop / (theTextarea.scrollHeight - theTextarea.clientHeight)});
						}, 300);
					}, 300);
				}));
			});
		harness.assert (Math.abs (theScroll.ratio - 0.5) < 0.02, "scrolling the page halfway should take the text halfway, it's at " + theScroll.ratio + ".");
		await thePage.emulateMedia ({colorScheme: "dark"});
		await harness.scrollPage (theApp, 0);
		await thePage.click (".textareaEditor");
		await thePage.keyboard.press ("Control+Home");
		const theColors = await harness.evaluate (theApp, function () {
			const theStyle = getComputedStyle (document.querySelector (".textareaEditor"));
			return ({color: theStyle.color, background: theStyle.backgroundColor, page: getComputedStyle (document.body).backgroundColor});
			});
		harness.assert (theColors.background === theColors.page, "the editor's background should be the page's, in a dark stylesheet too: " + JSON.stringify (theColors));
		await thePage.waitForTimeout (400);
		await harness.screenshot (theApp, pathTool.join (folderShots, "16-editor-dark.png"));
		await thePage.keyboard.type ("dark-question-marker "); //12/5/26 by CC -- the editor's question is dark there too
		await thePage.click (".buttonEditorClose");
		await waitForDialog ();
		const theDialogColors = await harness.evaluate (theApp, function () {
			const theBoxStyle = getComputedStyle (document.querySelector (".divEditorDialogBox")), theButtonStyle = getComputedStyle (document.querySelector (".buttonEditorDialog:not(.default)"));
			return ({box: theBoxStyle.backgroundColor, color: theBoxStyle.color, button: theButtonStyle.backgroundColor, pane: getComputedStyle (document.querySelector (".divEditorHeader")).backgroundColor, page: getComputedStyle (document.body).backgroundColor});
			});
		harness.assert ((theDialogColors.box === theDialogColors.pane) && (theDialogColors.box !== "rgb(255, 255, 255)") && (theDialogColors.button === theDialogColors.page) && (theDialogColors.color !== "rgb(34, 34, 34)"), "in a dark stylesheet the editor's question should take the stylesheet's colors: " + JSON.stringify (theDialogColors));
		await harness.screenshot (theApp, pathTool.join (folderShots, "16-editor-dark-question.png"));
		await answerDialog ("discard");
		await thePage.waitForSelector (".divEditorPane", {state: "hidden"});
		await thePage.emulateMedia ({colorScheme: "light"});
		await thePage.click (".buttonFeature[data-name='editor']");
		await thePage.waitForSelector (".divEditorPane.showing");
		await thePage.click (".buttonEditorClose"); //nothing unsaved: it just closes
		await thePage.waitForSelector (".divEditorPane", {state: "hidden"});
		harness.assert ((await getEditorState ()).dialog === undefined, "closing a clean editor shouldn't ask anything.");

		//12/5/26 by CC -- NEW MARKDOWN FILE... never replaces a file: not the one the dialog named, and not the one the name becomes when .md is added
		const textOther = fs.readFileSync (pathOther).toString ();
		const ctTabsBeforeNew = (await harness.getState (theApp)).ctTabs;
		for (const pathChosen of [pathTool.join (folderFiles, "other"), pathOther]) {
			await theApp.electronApp.evaluate (function (electron, pathChosen) {
				electron.dialog.showSaveDialog = function () {
					return (Promise.resolve ({canceled: false, filePath: pathChosen}));
					};
				}, pathChosen);
			await harness.clickMenuItem (theApp, "File", "New Markdown File...");
			await waitForDialog ();
			harness.assert ((await getEditorState ()).dialog.indexOf ("Can't make other.md because there's a file by that name.") === 0, "a new file with the name of one that's there should be refused, not " + JSON.stringify ((await getEditorState ()).dialog) + ".");
			await answerDialog ("ok");
			harness.assert (fs.readFileSync (pathOther).toString () === textOther, "the file that was there shouldn't be touched.");
			harness.assert ((await harness.getState (theApp)).ctTabs === ctTabsBeforeNew, "nothing should open when no file was made.");
			}

		//NEW MARKDOWN FILE..., with the system's dialog answered for it: the file is made with front matter and opens in the editor
		await theApp.electronApp.evaluate (function (electron, pathNew) {
			electron.dialog.showSaveDialog = function () {
				return (Promise.resolve ({canceled: false, filePath: pathNew}));
				};
			}, pathNew);
		await harness.clickMenuItem (theApp, "File", "New Markdown File...");
		await harness.waitForPage (theApp, {url: urlTool.pathToFileURL (pathNew + ".md").href, text: "Brand new"});
		await thePage.waitForSelector (".divEditorPane.showing");
		theState = await getEditorState ();
		const textNew = fs.readFileSync (pathNew + ".md").toString ();
		harness.assert (/^---\ntitle: "Brand new"\npubDate: \d{4}-\d\d-\d\dT[^\n]+\ndescription: \n---\n\n# \{\{page\.title\}\}\n\n$/.test (textNew), "the new file should start with front matter and a heading: " + JSON.stringify (textNew));
		harness.assert ((theState.text === textNew) && (theState.name === "brand-new.md") && !theState.flDirty, "the new file should be open in the editor: " + JSON.stringify (theState));
		await harness.screenshot (theApp, pathTool.join (folderShots, "16-editor-new-file.png"));

		harness.assert (theApp.pageErrors.length === 0, "the shell shouldn't have thrown: " + theApp.pageErrors.join ("; "));

		//CLOSING THE WINDOW with unsaved changes: it stays, and asks; Cancel keeps it, Don't Save lets it go
		thePage.on ("dialog", function () { //the test driver hears of the stopped close as a dialog and would try to answer one; the app shows none, so there's nothing to answer
			});
		await thePage.keyboard.press ("Control+End");
		await thePage.keyboard.type ("never-saved-marker\n");
		await harness.evaluate (theApp, function () {
			setTimeout (function () {
				window.close ();
				}, 0);
			});
		await waitForDialog ();
		harness.assert ((await getEditorState ()).dialog === "Save the changes you made to brand-new.md?", "closing the window with unsaved changes should ask.");
		await waitForPageText ("never-saved-marker");
		await harness.screenshot (theApp, pathTool.join (folderShots, "16-editor-unsaved.png"));
		await answerDialog ("cancel");
		await thePage.waitForTimeout (300);
		harness.assert ((await getEditorState ()).text.indexOf ("never-saved-marker") !== -1, "after Cancel the window and the text should still be there.");
		const whenClosed = new Promise (function (resolve) {
			theApp.electronApp.on ("close", resolve);
			});
		await harness.evaluate (theApp, function () {
			setTimeout (function () {
				window.close ();
				}, 0);
			});
		await waitForDialog ();
		await thePage.click (".divEditorDialog .buttonEditorDialog[data-name='discard']");
		await Promise.race ([whenClosed, new Promise (function (resolve, reject) {
			setTimeout (function () {
				reject (new Error ("the window didn't close after Don't Save."));
				}, 10000);
			})]);
		harness.assert (fs.readFileSync (pathNew + ".md").toString () === textNew, "Don't Save, as the window closed, shouldn't write the file.");
		}
	finally {
		await harness.evaluate (theApp, function () { //so a test that failed with unsaved changes doesn't hold the window open
			tabs.forEach (function (theTab) {
				delete theTab.editorSession;
				});
			}).catch (function () {
				});
		await harness.close (theApp);
		fs.rmSync (folderFiles, {recursive: true, force: true});
		}
	});
