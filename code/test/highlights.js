/*  highlights.js -- 12/5/26 by CC

	The highlights feature, code/features/highlights: words selected in
	a page are highlighted from the box that comes up, from the menu's
	key, in a color; a highlight gets a note, a new color, is deleted;
	they're kept as a Markdown file for the page and read back from it,
	a hand edit included; they're found again after a reload, another
	stylesheet, a redraw, find-in-page, and an edit to the page, and
	listed as orphaned when the words are gone. The sidebar's panel, the
	list of all of them, the folder and the clipboard. And that none of
	it happens on a page that isn't Markdown, or in an empty tab, or in
	a highlights file itself. A file whose front matter was broken by
	hand keeps its highlights and stays the page's one file.

	The site is a copy of the fixtures in a temporary folder, with one
	more page that the test rewrites.

		xvfb-run -a node test/highlights.js  */

const fs = require ("fs");
const os = require ("os");
const pathTool = require ("path");
const harness = require ("./harness.js");

const folderShots = (process.env.BONBON_TEST_SHOTS === undefined) ? pathTool.join (__dirname, "output") : process.env.BONBON_TEST_SHOTS;

const theSentence = "The quick brown fox jumps over the lazy dog";
function getEditablePage (theMiddle, theTop) {
	return ("---\ntitle: The editable page\n---\n\n# The editable page\n\n" + ((theTop === undefined) ? "" : theTop + "\n\n") + "The first paragraph stays put, whatever happens under it. editable-marker.\n\n" + theMiddle + "\n\nA closing paragraph that never changes, so there are words after it too.\n");
	}

function selectInPage (theApp, thePhrase, ixOccurrence) { //select the nth place the phrase is in the page, as a drag of the mouse would, and let the mouse up; answers how far into the page's text it starts, or -1
	return (theApp.page.evaluate (function (theParam) {
		const theWalker = document.createTreeWalker (document.querySelector (".divPage"), NodeFilter.SHOW_TEXT);
		var ct = 0, ctBefore = 0;
		while (theWalker.nextNode ()) {
			const theNode = theWalker.currentNode;
			var ix = theNode.nodeValue.indexOf (theParam.phrase);
			while (ix !== -1) {
				if (ct++ === theParam.ix) {
					const theRange = document.createRange ();
					theRange.setStart (theNode, ix);
					theRange.setEnd (theNode, ix + theParam.phrase.length);
					theNode.parentNode.scrollIntoView ({block: "center"});
					window.getSelection ().removeAllRanges ();
					window.getSelection ().addRange (theRange);
					theNode.parentNode.dispatchEvent (new MouseEvent ("mouseup", {bubbles: true}));
					return (ctBefore + ix);
					}
				ix = theNode.nodeValue.indexOf (theParam.phrase, ix + 1);
				}
			ctBefore += theNode.nodeValue.length;
			}
		return (-1);
		}, {phrase: thePhrase, ix: (ixOccurrence === undefined) ? 0 : ixOccurrence}));
	}
function getPainted (theApp) { //what's painted in the page: [{color, text, offset, flNoted}], in the page's order
	return (theApp.page.evaluate (function () {
		const divPage = document.querySelector (".divPage");
		function getOffset (theRange) { //how far into the page's text the range starts
			const theWalker = document.createTreeWalker (divPage, NodeFilter.SHOW_TEXT);
			var ctBefore = 0;
			while (theWalker.nextNode ()) {
				if (theWalker.currentNode === theRange.startContainer) {
					return (ctBefore + theRange.startOffset);
					}
				ctBefore += theWalker.currentNode.nodeValue.length;
				}
			return (-1);
			}
		const theList = [], notedOffsets = [];
		if (CSS.highlights.has ("highlights-noted")) {
			CSS.highlights.get ("highlights-noted").forEach (function (theRange) {
				notedOffsets.push (getOffset (theRange));
				});
			}
		["yellow", "green", "blue", "pink"].forEach (function (theColor) {
			if (CSS.highlights.has ("highlights-" + theColor)) {
				CSS.highlights.get ("highlights-" + theColor).forEach (function (theRange) {
					const theRects = theRange.getClientRects ();
					theList.push ({color: theColor, text: theRange.toString ().replace (/\s+/g, " "), offset: getOffset (theRange), flNoted: notedOffsets.indexOf (getOffset (theRange)) !== -1, ctRects: theRects.length});
					});
				}
			});
		theList.sort (function (a, b) {
			return (a.offset - b.offset);
			});
		return (theList);
		}));
	}
async function waitForPainted (theApp, ct, theWhy) {
	try {
		await theApp.page.waitForFunction (function (ct) {
			var ctPainted = 0;
			["yellow", "green", "blue", "pink"].forEach (function (theColor) {
				if (CSS.highlights.has ("highlights-" + theColor)) {
					ctPainted += CSS.highlights.get ("highlights-" + theColor).size;
					}
				});
			return (ctPainted === ct);
			}, ct, {timeout: 5000});
		}
	catch (err) {
		throw new Error ("there should be " + ct + " highlights painted " + theWhy + ", there are " + JSON.stringify (await getPainted (theApp)));
		}
	return (getPainted (theApp));
	}
async function clickPainted (theApp, ixPainted) { //a real click of the mouse in the middle of a highlight's first line
	const thePoint = await theApp.page.evaluate (function (ix) {
		const theRanges = [];
		["yellow", "green", "blue", "pink"].forEach (function (theColor) {
			if (CSS.highlights.has ("highlights-" + theColor)) {
				CSS.highlights.get ("highlights-" + theColor).forEach (function (theRange) {
					theRanges.push (theRange);
					});
				}
			});
		theRanges.sort (function (a, b) {
			return (a.compareBoundaryPoints (Range.START_TO_START, b));
			});
		theRanges [ix].startContainer.parentNode.scrollIntoView ({block: "center"});
		const theRect = theRanges [ix].getClientRects () [0];
		return ({x: theRect.left + (theRect.width / 2), y: theRect.top + (theRect.height / 2)});
		}, ixPainted);
	await theApp.page.evaluate (function () {
		window.getSelection ().removeAllRanges ();
		});
	await theApp.page.mouse.click (thePoint.x, thePoint.y);
	}
function waitFor (theApp, theFunction, theParam, theWhy) {
	return (theApp.page.waitForFunction (theFunction, theParam, {timeout: 5000}).catch (function () {
		throw new Error (theWhy);
		}));
	}
async function waitForFile (getAnswer, theWhy) { //until getAnswer () is true, or what it promises is; the app writes when it's told to, a moment after the click
	const whenStart = Date.now ();
	while (Date.now () - whenStart < 5000) {
		if (await getAnswer ()) {
			return;
			}
		await new Promise (function (resolve) {
			setTimeout (resolve, 50);
			});
		}
	throw new Error (theWhy);
	}

harness.runTest ("highlights", async function () {
	const folderSite = fs.mkdtempSync (pathTool.join (os.tmpdir (), "bonbon-highlights-site-"));
	fs.cpSync (harness.folderFixtures, folderSite, {recursive: true});
	fs.mkdirSync (pathTool.join (folderSite, "notes"));
	const pathEditable = pathTool.join (folderSite, "notes", "editable.md");
	fs.writeFileSync (pathEditable, getEditablePage (theSentence + " near the riverbank at dawn, as it always has."));
	fs.writeFileSync (pathTool.join (folderSite, "notes", "tricky (one).md"), "---\ntitle: \"Tricky [one]\"\n---\n\n# Tricky\n\nThen came 1) numbered start of things, and a\\*b\\_c\\[d\\] in the middle of them. tricky-marker.\n"); //12/5/26 by CC -- words that are Markdown when they're pasted, at an address that breaks a link
	const theServer = await harness.startServer ({folder: folderSite});
	const theApp = await harness.launchApp ({server: theServer});
	const folderHighlights = pathTool.join (theApp.dataFolder, "features", "highlights");
	function listFiles () {
		return (fs.existsSync (folderHighlights) ? fs.readdirSync (folderHighlights).filter (function (fname) {
			return (fname !== "index.md");
			}) : []);
		}
	function readFile (fname) {
		const thePath = pathTool.join (folderHighlights, fname);
		return (fs.existsSync (thePath) ? fs.readFileSync (thePath).toString () : "");
		}
	try {
		await harness.waitForPage (theApp, {text: "Welcome to the BonBon test site"});
		await theApp.electronApp.evaluate (function (electron) { //the folder isn't really opened in the system's file manager
			global.highlightsTestOpened = [];
			electron.shell.openPath = function (thePath) {
				global.highlightsTestOpened.push (thePath);
				return (Promise.resolve (""));
				};
			});

		//the commands are where the spec says, with the one key
		const editItems = await harness.getMenuItems (theApp, "Edit");
		const theItem = editItems.find (function (item) {
			return (item.label === "Highlight Selection");
			});
		harness.assert ((theItem !== undefined) && (theItem.accelerator === "CmdOrCtrl+Shift+L"), "Highlight Selection should be in the Edit menu with CmdOrCtrl+Shift+L.");
		harness.assert ((await harness.getMenuItems (theApp, "File")).some (function (item) {
			return (item.label === "All Highlights");
			}), "All Highlights should be in the File menu.");
		harness.assert ((await harness.getMenuItems (theApp, "File")).some (function (item) {
			return (item.label === "Open Highlights Folder");
			}), "Open Highlights Folder should be in the File menu.");

		//idle: nothing in the page, no box, no sidebar
		await harness.openUrl (theApp, "/2026/11/09/longread.md", {text: "longread-top-marker"});
		harness.assert (!(await theApp.page.isVisible (".divHighlightsPopover")), "the box shouldn't show when nothing is selected.");
		harness.assert ((await theApp.page.locator (".divSidebarPanel[data-name='highlights']").count ()) === 0, "the Notes panel shouldn't show for a page with no highlights.");
		const htmlBefore = await theApp.page.evaluate (function () {
			return (document.querySelector (".divPage").innerHTML);
			});

		//select, and highlight from the box, in green. The sentence is in the page many times: the third one
		const thePhrase = "A link is the whole interface a writer gets";
		const offsetThird = await selectInPage (theApp, thePhrase, 2);
		harness.assert (offsetThird > 0, "the phrase should be in the long read three times.");
		await theApp.page.waitForSelector (".divHighlightsPopover.showing[data-mode='selection']", {timeout: 5000});
		harness.assert ((await theApp.page.locator (".divHighlightsPopover .buttonHighlightsColor").count ()) === 4, "the box should offer four colors.");
		harness.assert ((await theApp.page.locator (".divHighlightsPopover .buttonHighlightsHighlight").innerText ()).trim () === "Highlight", "the box should have Highlight.");
		harness.assert ((await theApp.page.locator (".divHighlightsPopover .buttonHighlightsAddNote").innerText ()).trim () === "Add Note", "the box should have Add Note.");
		await harness.screenshot (theApp, pathTool.join (folderShots, "15-highlights-selection.png"));
		await theApp.page.click (".divHighlightsPopover .buttonHighlightsColor[data-color='green']");
		var thePainted = await waitForPainted (theApp, 1, "after Highlight in green");
		harness.assert ((thePainted [0].color === "green") && (thePainted [0].text === thePhrase), "the phrase should be painted green, not " + JSON.stringify (thePainted [0]));
		harness.assert (thePainted [0].offset === offsetThird, "the third of the phrases should be the one painted.");
		harness.assert (!(await theApp.page.isVisible (".divHighlightsPopover")), "the box should go when the highlight is made.");
		harness.assert ((await theApp.page.evaluate (function () {
			return (document.querySelector (".divPage").innerHTML);
			})) === htmlBefore, "a highlight shouldn't change the page's HTML.");

		await theApp.page.waitForSelector (".divSidebarPanel[data-name='highlights'] .divHighlightsItem", {timeout: 5000}); //12/5/26 by CC -- the page is dated, so the calendar has a panel too
		harness.assert ((await harness.getPrefs (theApp)).prefs ["sidebar.panel"] === "highlights", "the first highlight on a page should choose the Notes panel, so it's listed.");

		//it's a Markdown file, named for the host and the path
		await waitForFile (function () {
			return (listFiles ().length === 1);
			}, "there should be one file in the highlights folder.");
		const fnameLongread = listFiles () [0];
		harness.assert (/^localhost-\d+-2026-11-09-longread\.md$/.test (fnameLongread), "the file should be named for the host and path, not " + fnameLongread);
		var theText = readFile (fnameLongread);
		harness.assert (theText.indexOf ("---\ntitle: 'Highlights: The long read'\nurl: " + theServer.origin + "/2026/11/09/longread.md\ncreated: ") === 0, "the file should start with front matter: " + theText.substr (0, 200));
		harness.assert (theText.indexOf ("\n> " + thePhrase + "\n") !== -1, "the quote should be a blockquote in the file.");
		const ixBody = theText.indexOf ("\n---\n", 4);
		const theFrontMatter = theText.substr (0, ixBody), theBody = theText.substr (ixBody + 5);
		harness.assert (/\nanchors:\n  - \{id: \w+, color: green, created: .*, position: \d+, quote: \w+, prefix: .*, suffix: .*\}$/.test (theFrontMatter), "the highlight's place should be one line in the front matter: " + theFrontMatter);
		harness.assert (theBody.trim () === "# The long read\n\nHighlights from <" + theServer.origin + "/2026/11/09/longread.md>\n\n> " + thePhrase, "the body should be the title, the address and the quote, and nothing else: " + theBody);
		harness.assert (theText.indexOf ("<!--") === -1, "there shouldn't be an HTML comment in the file.");
		await waitForFile (function () {
			return (readFile ("index.md").indexOf (fnameLongread) !== -1);
			}, "the list should have the page as soon as it has a highlight: " + readFile ("index.md"));

		//the menu's key, in the default color; and Add Note from the box
		await harness.setPref (theApp, "highlights.color", "pink");
		await selectInPage (theApp, "longread-top-marker");
		harness.assert ((await harness.pressAccelerator (theApp, "CmdOrCtrl+Shift+L")) === "Highlight Selection", "CmdOrCtrl+Shift+L should be Highlight Selection.");
		thePainted = await waitForPainted (theApp, 2, "after the menu's key");
		harness.assert ((thePainted [0].color === "pink") && (thePainted [0].text === "longread-top-marker"), "the key should highlight in the color of the pref.");
		await selectInPage (theApp, "Scrolling is the most common thing a reader does");
		await theApp.page.click (".divHighlightsPopover .buttonHighlightsAddNote");
		await theApp.page.waitForSelector (".divHighlightsPopover.showing[data-mode='edit'] .textareaHighlightsNote:focus", {timeout: 5000});
		await theApp.page.keyboard.type ("Agreed.\n\n> not a second quote");
		await harness.screenshot (theApp, pathTool.join (folderShots, "15-highlights-note.png"));
		await theApp.page.click (".divHighlightsPopover .buttonHighlightsSave");
		thePainted = await waitForPainted (theApp, 3, "after Add Note");
		harness.assert (thePainted.filter (function (item) {
			return (item.flNoted);
			}).length === 1, "the one with a note should be marked as noted.");
		await waitForFile (function () {
			return (readFile (fnameLongread).indexOf ("\nAgreed.\n\n\\> not a second quote\n") !== -1);
			}, "the note should be in the file as paragraphs, with its > escaped: " + readFile (fnameLongread));

		//the sidebar lists them in the page's order; a click goes there
		await theApp.page.waitForSelector (".divSidebarPanel[data-name='highlights'] .divHighlightsItem", {timeout: 5000});
		harness.assert ((await theApp.page.locator (".divHighlightsPanelTitle").innerText ()) === "Notes", "the panel should be titled Notes.");
		var theItems = await theApp.page.locator (".divHighlightsItem .divHighlightsItemQuote").allInnerTexts ();
		harness.assert ((theItems.length === 3) && (theItems [0] === "longread-top-marker"), "the panel should list the three in the page's order: " + JSON.stringify (theItems));
		await harness.scrollPage (theApp, 0);
		await theApp.page.locator (".divHighlightsItem").nth (2).click ();
		await waitFor (theApp, function () {
			return (window.scrollY > 100);
			}, undefined, "a click in the panel should scroll to the highlight.");
		await theApp.page.waitForSelector (".divHighlightsPopover.showing[data-mode='highlight']", {timeout: 5000});
		await theApp.page.keyboard.press ("Escape");
		harness.assert (!(await theApp.page.isVisible (".divHighlightsPopover")), "Escape should close the box.");

		//a click on a highlight: its note, a new color
		await clickPainted (theApp, 1); //the one with the note; where it is among the three depends on the page, so find it
		thePainted = await getPainted (theApp);
		const ixNoted = thePainted.findIndex (function (item) {
			return (item.flNoted);
			});
		await theApp.page.keyboard.press ("Escape");
		await clickPainted (theApp, ixNoted);
		await theApp.page.waitForSelector (".divHighlightsPopover.showing[data-mode='highlight'] .divHighlightsNote", {timeout: 5000});
		harness.assert ((await theApp.page.locator (".divHighlightsPopover .divHighlightsNote").innerText ()).indexOf ("Agreed.") === 0, "a click on a highlight should show its note.");
		harness.assert ((await theApp.page.locator (".divHighlightsPopover .buttonHighlightsEditNote").innerText ()) === "Edit Note", "the box should offer Edit Note.");
		await theApp.page.emulateMedia ({colorScheme: "dark"}); //the bundled stylesheets go dark with the system
		await harness.screenshot (theApp, pathTool.join (folderShots, "15-highlights-dark.png"));
		await theApp.page.emulateMedia ({colorScheme: "light"});
		await theApp.page.click (".divHighlightsPopover .buttonHighlightsColor[data-color='blue']");
		await waitFor (theApp, function () {
			return (CSS.highlights.has ("highlights-blue") && (CSS.highlights.get ("highlights-blue").size === 1));
			}, undefined, "the highlight should turn blue.");
		await waitForFile (function () {
			return (readFile (fnameLongread).indexOf ("color: blue") !== -1);
			}, "the new color should be in the file.");
		await theApp.page.keyboard.press ("Escape");

		//they survive: a redraw, a reload, another stylesheet, find-in-page
		const paintedBefore = JSON.stringify (await getPainted (theApp));
		await harness.evaluate (theApp, function () {
			bonbon.redrawPage ();
			});
		harness.assert (JSON.stringify (await waitForPainted (theApp, 3, "after a redraw")) === paintedBefore, "a redraw should leave the highlights as they were.");
		await harness.evaluate (theApp, function () {
			bonbon.reload ();
			});
		await harness.waitForPage (theApp, {url: "/2026/11/09/longread.md", text: "longread-top-marker"});
		harness.assert (JSON.stringify (await waitForPainted (theApp, 3, "after a reload")) === paintedBefore, "a reload should leave the highlights as they were, the third phrase still the third.");
		const nameOther = await harness.evaluate (theApp, function () {
			const theName = theStylesheets.find (function (item) {
				return (item.name !== bonbon.getStylesheetName ());
				}).name;
			switchStylesheet (theName);
			return (theName);
			});
		await waitFor (theApp, function (theName) {
			return ((bonbon.getStylesheetName () === theName) && !document.body.classList.contains ("stylesheetSwitching"));
			}, nameOther, "the stylesheet should change.");
		thePainted = await waitForPainted (theApp, 3, "after another stylesheet");
		harness.assert (JSON.stringify (thePainted.map (function (item) {
			return ([item.color, item.text, item.offset]);
			})) === JSON.stringify (JSON.parse (paintedBefore).map (function (item) {
			return ([item.color, item.text, item.offset]);
			})), "another stylesheet should leave the highlights on the same words.");
		harness.assert (thePainted.every (function (item) {
			return (item.ctRects > 0);
			}), "every highlight should still be drawn somewhere.");

		await harness.evaluate (theApp, function () { //find-in-page wraps its matches in marks, in the middle of a highlight
			findCommand ();
			});
		await theApp.page.fill (".inputFind", "interface");
		await waitFor (theApp, function () {
			return (document.querySelectorAll (".divPage mark.markFind").length > 3);
			}, undefined, "find-in-page should mark its matches.");
		thePainted = await waitForPainted (theApp, 3, "with find-in-page's marks in the page");
		harness.assert (thePainted.some (function (item) {
			return ((item.text === thePhrase) && (item.offset === offsetThird));
			}), "the highlight should still be on its words with find's marks inside it: " + JSON.stringify (thePainted));
		harness.assert ((await theApp.page.evaluate (function () {
			return (getComputedStyle (document.querySelector (".divPage mark.markFind.current")).backgroundColor);
			})) === "rgb(255, 150, 50)", "find's current match should keep its own color.");
		await harness.evaluate (theApp, function () {
			closeFind ();
			});
		await waitFor (theApp, function () {
			return (document.querySelectorAll (".divPage mark.markFind").length === 0);
			}, undefined, "closing find should take its marks out.");
		harness.assert (JSON.stringify (await waitForPainted (theApp, 3, "after find-in-page closed")) === paintedBefore, "the highlights should be as they were when find closes.");

		//a note edited by hand in the file is the note
		theText = readFile (fnameLongread);
		fs.writeFileSync (pathTool.join (folderHighlights, fnameLongread), theText.replace ("\nAgreed.\n", "\nAgreed, and edited by hand.\n") + "\n> Every feature earns its place\n\nTyped into the file by hand.\n");
		await waitFor (theApp, function () {
			const theNotes = Array.from (document.querySelectorAll (".divHighlightsItemNote")).map (function (item) {
				return (item.textContent);
				});
			return (theNotes.some (function (theNote) {
				return (theNote.indexOf ("Agreed, and edited by hand.") === 0);
				}) && theNotes.some (function (theNote) {
				return (theNote === "Typed into the file by hand.");
				}));
			}, undefined, "a note edited in the file, and a quote added there, should show in the panel.");
		thePainted = await waitForPainted (theApp, 4, "with the one typed into the file");
		harness.assert (thePainted.some (function (item) {
			return (item.text === "Every feature earns its place");
			}), "a quote typed into the file should be found in the page by its words.");
		harness.assert (thePainted.some (function (item) {
			return ((item.text === thePhrase) && (item.offset === offsetThird) && (item.color === "green"));
			}), "the others should keep their places and colors when the file is edited by hand: " + JSON.stringify (thePainted));

		//12/5/26 by CC -- front matter broken by hand: a title with a colon and its quotes taken off isn't YAML. The highlights stay, with their colors, and the file stays the page's file
		theText = readFile (fnameLongread);
		harness.assert (theText.indexOf ("title: 'Highlights: The long read'\n") !== -1, "the title should be quoted in the file: " + theText.substr (0, 100));
		const anchorLines = theText.split ("\n").filter (function (theLine) {
			return (theLine.indexOf ("  - {id: ") === 0);
			});
		const pinkLine = anchorLines.find (function (theLine) {
			return (theLine.indexOf ("color: pink") !== -1);
			});
		harness.assert ((anchorLines.length === 3) && (pinkLine !== undefined), "there should be three lines under anchors, one of them pink: " + JSON.stringify (anchorLines));
		fs.writeFileSync (pathTool.join (folderHighlights, fnameLongread), theText.replace ("title: 'Highlights: The long read'\n", "title: Highlights: My long notes\n").replace (pinkLine, pinkLine.replace (/\}$/, ""))); //and one line under anchors broken too
		await waitFor (theApp, function () {
			return (CSS.highlights.has ("highlights-yellow") && (CSS.highlights.get ("highlights-yellow").size === 2));
			}, undefined, "the highlight whose line under anchors was broken should be found by its words, in the default color.");
		thePainted = await waitForPainted (theApp, 4, "with the front matter broken by hand");
		harness.assert (thePainted.some (function (item) {
			return ((item.text === thePhrase) && (item.offset === offsetThird) && (item.color === "green"));
			}) && thePainted.some (function (item) {
			return (item.color === "blue");
			}), "the lines under anchors that can still be read should keep their highlights' places and colors: " + JSON.stringify (thePainted));
		harness.assert ((await theApp.page.locator (".divHighlightsItem").count ()) === 4, "the panel should still list the four.");
		await harness.evaluate (theApp, function () {
			bonbon.reload ();
			});
		await harness.waitForPage (theApp, {url: "/2026/11/09/longread.md", text: "longread-top-marker"});
		await waitForPainted (theApp, 4, "after a reload with the front matter broken");
		await selectInPage (theApp, "longread-top-marker"); //a save: the same file, mended
		await theApp.page.click (".divHighlightsPopover .buttonHighlightsColor[data-color='pink']");
		await waitForFile (function () {
			return (/\ntitle: 'Highlights: The long read'\n/.test (readFile (fnameLongread)) && (readFile (fnameLongread).indexOf ("color: pink") !== -1));
			}, "the next save should write the file whole again: " + readFile (fnameLongread).substr (0, 300));
		harness.assert (listFiles ().length === 1, "a file with broken front matter is still the page's file, a second one shouldn't be started: " + JSON.stringify (listFiles ()));
		harness.assert (readFile (fnameLongread).indexOf ("Typed into the file by hand.") !== -1, "the notes should all still be in it.");
		harness.assert (readFile ("index.md").indexOf ("4 highlights, 2 notes") !== -1, "the list should count the mended file's highlights: " + readFile ("index.md"));

		theText = readFile (fnameLongread); //no url at all, and still not YAML: the body's line says whose file it is
		fs.writeFileSync (pathTool.join (folderHighlights, fnameLongread), theText.replace (/\nurl: .*\n/, "\n").replace ("title: 'Highlights: The long read'\n", "title: Highlights: My long notes\n"));
		await harness.evaluate (theApp, function () {
			bonbon.reload ();
			});
		await harness.waitForPage (theApp, {url: "/2026/11/09/longread.md", text: "longread-top-marker"});
		await waitForPainted (theApp, 4, "with no url in the front matter");
		await selectInPage (theApp, "Part 1");
		await theApp.page.click (".divHighlightsPopover .buttonHighlightsHighlight");
		await waitForPainted (theApp, 5, "with one more");
		await waitForFile (function () {
			return (readFile (fnameLongread).indexOf ("\nurl: " + theServer.origin + "/2026/11/09/longread.md\n") !== -1);
			}, "a save should put the url back: " + readFile (fnameLongread).substr (0, 300));
		harness.assert (listFiles ().length === 1, "and there should still be the one file: " + JSON.stringify (listFiles ()));
		await harness.evaluate (theApp, function () { //and the one more is taken out again
			const theItem = highlightsDrawn.items.find (function (item) {
				return (item.highlight.quote === "Part 1");
				});
			highlightsDelete (theItem.highlight.id);
			});
		await waitForPainted (theApp, 4, "with the one more deleted");

		//copy as Markdown
		harness.assert (await harness.runCommand (theApp, "highlights.copy"), "the copy command should run.");
		var theClip = "";
		await waitForFile (async function () {
			theClip = await theApp.electronApp.evaluate (function (electron) {
				return (electron.clipboard.readText ());
				});
			return (theClip.indexOf ("# Highlights from") === 0);
			}, "the clipboard should have the highlights.");
		harness.assert (theClip.indexOf ("# Highlights from [The long read](" + theServer.origin + "/2026/11/09/longread.md)\n\n> longread-top-marker\n") === 0, "the clipboard should have the page's highlights as Markdown: " + theClip.substr (0, 200));
		harness.assert ((theClip.indexOf ("Agreed, and edited by hand.") !== -1) && (theClip.indexOf ("anchors:") === -1), "the copy should have the notes and not the front matter.");

		//the page is edited: words added above, then the quote itself changed a little, then taken out
		await harness.openUrl (theApp, "/notes/editable.md", {text: "editable-marker"});
		await selectInPage (theApp, theSentence);
		await theApp.page.click (".divHighlightsPopover .buttonHighlightsHighlight");
		thePainted = await waitForPainted (theApp, 1, "in the editable page");
		await waitForFile (function () {
			return (listFiles ().length === 2);
			}, "the second page should have a file of its own.");
		const fnameEditable = listFiles ().find (function (fname) {
			return (fname !== fnameLongread);
			});
		fs.writeFileSync (pathEditable, getEditablePage (theSentence + " near the riverbank at dawn, as it always has.", "A new paragraph, written later, above everything. " + theSentence + "? No, not this one."));
		await harness.evaluate (theApp, function () {
			bonbon.reload ();
			});
		await harness.waitForPage (theApp, {url: "/notes/editable.md", text: "written later"});
		var paintedEdited = await waitForPainted (theApp, 1, "after words were added above it");
		harness.assert ((paintedEdited [0].text === theSentence) && (paintedEdited [0].offset > thePainted [0].offset + 60), "the highlight should be on the sentence where it was first, further down now, not on the copy above: " + JSON.stringify (paintedEdited));

		fs.writeFileSync (pathEditable, getEditablePage ("The quick red fox leaps over the lazy dog near the riverbank at dawn, as it always has."));
		await harness.evaluate (theApp, function () {
			bonbon.reload ();
			});
		await harness.waitForPage (theApp, {url: "/notes/editable.md", text: "quick red fox"});
		paintedEdited = await waitForPainted (theApp, 1, "after the quote was edited a little");
		harness.assert (paintedEdited [0].text === "The quick red fox leaps over the lazy dog", "an edited quote should be found by the words around it: " + JSON.stringify (paintedEdited));

		fs.writeFileSync (pathEditable, getEditablePage ("Something else entirely is here now."));
		await harness.evaluate (theApp, function () {
			bonbon.reload ();
			});
		await harness.waitForPage (theApp, {url: "/notes/editable.md", text: "Something else entirely"});
		await theApp.page.waitForSelector (".divHighlightsItem.orphaned", {timeout: 5000});
		await waitForPainted (theApp, 0, "when the words are gone");
		harness.assert ((await theApp.page.locator (".divHighlightsPanelSubtitle").innerText ()).toLowerCase () === "orphaned", "a highlight that can't be found should be listed as orphaned.");
		harness.assert (readFile (fnameEditable).indexOf ("\n> " + theSentence + "\n") !== -1, "an orphaned highlight should still be in its file.");
		await theApp.page.click (".divHighlightsItem.orphaned");
		await theApp.page.waitForSelector (".divHighlightsPopover.showing .divHighlightsStatus", {timeout: 5000});
		await harness.screenshot (theApp, pathTool.join (folderShots, "15-highlights-orphaned.png"));
		await theApp.page.click (".divHighlightsPopover .buttonHighlightsDelete"); //the last one deleted takes the file with it
		await waitForFile (function () {
			return (listFiles ().length === 1);
			}, "deleting a page's last highlight should delete its file.");
		await waitFor (theApp, function () { //12/5/26 by CC -- the panel stays while the tab is on the page, so the text doesn't jump back to the middle
			const divEmpty = document.querySelector (".divSidebarPanel[data-name='highlights'] .divHighlightsPanelEmpty");
			return ((divEmpty !== null) && (document.querySelectorAll (".divHighlightsItem").length === 0));
			}, undefined, "the panel should stay, empty, when the page's last highlight is deleted.");
		harness.assert (readFile ("index.md").indexOf (fnameEditable) === -1, "the list shouldn't have a page whose last highlight was deleted.");

		//12/5/26 by CC -- the clipboard gets what the file gets: words that would be Markdown are escaped, and the address too
		await harness.openUrl (theApp, "/notes/tricky%20(one).md", {text: "tricky-marker"});
		harness.assert ((await theApp.page.locator (".divSidebarPanel[data-name='highlights']").count ()) === 0, "the empty panel shouldn't follow the tab to another page.");
		await selectInPage (theApp, "1) numbered start");
		await theApp.page.click (".divHighlightsPopover .buttonHighlightsHighlight");
		await waitForPainted (theApp, 1, "in the tricky page");
		await selectInPage (theApp, "a*b_c[d]");
		await theApp.page.click (".divHighlightsPopover .buttonHighlightsAddNote");
		await theApp.page.waitForSelector (".divHighlightsPopover.showing[data-mode='edit'] .textareaHighlightsNote:focus", {timeout: 5000});
		await theApp.page.keyboard.type ("> a note that starts like a quote");
		await theApp.page.click (".divHighlightsPopover .buttonHighlightsSave");
		await waitForPainted (theApp, 2, "in the tricky page");
		harness.assert (await harness.runCommand (theApp, "highlights.copy"), "the copy command should run.");
		await waitForFile (async function () {
			theClip = await theApp.electronApp.evaluate (function (electron) {
				return (electron.clipboard.readText ());
				});
			return (theClip.indexOf ("Tricky") !== -1);
			}, "the clipboard should have the tricky page's highlights.");
		harness.assert (theClip === "# Highlights from [Tricky \\[one\\]](" + theServer.origin + "/notes/tricky%20%28one%29.md)\n\n> 1\\) numbered start\n\n> a\\*b\\_c\\[d\\]\n\n\\> a note that starts like a quote\n", "what's copied should be escaped as the file is: " + JSON.stringify (theClip));
		await waitForFile (function () {
			return (listFiles ().length === 2);
			}, "the tricky page should have a file.");
		await clickPainted (theApp, 0);
		await theApp.page.click (".divHighlightsPopover .buttonHighlightsDelete");
		await waitForPainted (theApp, 1, "with one deleted");
		await clickPainted (theApp, 0);
		await theApp.page.click (".divHighlightsPopover .buttonHighlightsDelete");
		await waitForFile (function () {
			return (listFiles ().length === 1);
			}, "the tricky page's file should go with its last highlight.");

		//the list of them all, a Markdown page with file: links
		const ctTabsBefore = (await harness.getState (theApp)).ctTabs;
		await harness.clickMenuItem (theApp, "File", "All Highlights");
		const urlIndex = await harness.waitForPage (theApp, {url: /^file:.*\/features\/highlights\/index\.md$/, text: "The long read"});
		harness.assert ((await harness.getState (theApp)).ctTabs === ctTabsBefore + 1, "All Highlights should open in a new tab.");
		harness.assert ((await harness.getPageText (theApp)).indexOf ("4 highlights, 2 notes") !== -1, "the list should count the page's highlights and notes: " + await harness.getPageText (theApp));
		harness.assert ((await harness.getPageText (theApp)).indexOf ("The editable page") === -1, "a page whose highlights were deleted shouldn't be listed.");
		const theHref = await theApp.page.locator (".divPage li a").first ().getAttribute ("href");
		harness.assert (/^file:\/\/\/.*longread\.md$/.test (theHref), "the list should link to the file by a file: address, not " + theHref);
		await theApp.page.locator (".divPage li a").first ().click ();
		await harness.waitForPage (theApp, {url: /^file:.*longread\.md$/, text: "Agreed, and edited by hand."});
		theText = await harness.getPageText (theApp);
		harness.assert ((theText.indexOf (thePhrase) !== -1) && (theText.indexOf ("The long read") !== -1), "the highlights file should read as a page in BonBon.");
		harness.assert ((await theApp.page.locator (".divPage blockquote").count ()) === 4, "each quote should be a blockquote in the page.");
		harness.assert ((await theApp.page.locator (".divPage pre, .divPage code").count ()) === 0, "there should be nothing but quotes and notes in the page, no blocks of data.");
		await harness.screenshot (theApp, pathTool.join (folderShots, "15-highlights-file.png"));

		//12/5/26 by CC -- a highlights file isn't highlighted: that would be a highlights file about a highlights file, in the list beside the real one
		const ctOwnBefore = fs.readdirSync (folderHighlights).length;
		harness.assert ((await selectInPage (theApp, "Typed into the file by hand.")) !== -1, "the note should be in the highlights file's page.");
		await harness.pressAccelerator (theApp, "CmdOrCtrl+Shift+L");
		await theApp.page.waitForTimeout (400);
		harness.assert (!(await theApp.page.isVisible (".divHighlightsPopover")), "the box shouldn't come up in a highlights file.");
		harness.assert ((await getPainted (theApp)).length === 0, "nothing should be painted in a highlights file.");
		harness.assert (fs.readdirSync (folderHighlights).length === ctOwnBefore, "nothing should be written for a highlights file: " + JSON.stringify (fs.readdirSync (folderHighlights)));
		harness.assert ((await harness.evaluate (theApp, function () {
			return (bonbon.invoke ("highlights.save", {url: bonbon.currentTab ().url, title: "x", highlights: [{id: "a", quote: "Agreed", color: "yellow"}]}).then (function () {
				return ("saved");
				}, function () {
				return ("refused");
				}));
			})) === "refused", "the app should refuse to save highlights for a highlights file.");
		harness.assert (fs.readdirSync (folderHighlights).length === ctOwnBefore, "and nothing should be written when it's asked.");

		await harness.clickMenuItem (theApp, "File", "Open Highlights Folder");
		var theOpened = [];
		await waitForFile (async function () {
			theOpened = await theApp.electronApp.evaluate (function () {
				return (global.highlightsTestOpened);
				});
			return (theOpened.length > 0);
			}, "Open Highlights Folder should ask the system to open a folder.");
		harness.assert ((theOpened.length === 1) && (pathTool.resolve (theOpened [0]) === pathTool.resolve (folderHighlights)), "Open Highlights Folder should open the folder: " + JSON.stringify (theOpened));

		//not on a page that isn't Markdown, nor in an empty tab
		const ctFilesBefore = fs.readdirSync (folderHighlights).length;
		await harness.openUrl (theApp, "/rss.xml", {text: "rss"});
		const kindXml = await harness.evaluate (theApp, function () {
			return (bonbon.getPageInfo ().kind);
			});
		harness.assert (kindXml !== "markdown", "the feed shouldn't be a Markdown page, it's " + kindXml);
		await theApp.page.evaluate (function () {
			const theRange = document.createRange ();
			theRange.selectNodeContents (document.querySelector (".divPage"));
			window.getSelection ().removeAllRanges ();
			window.getSelection ().addRange (theRange);
			document.querySelector (".divPage").dispatchEvent (new MouseEvent ("mouseup", {bubbles: true}));
			});
		await harness.pressAccelerator (theApp, "CmdOrCtrl+Shift+L");
		await harness.runCommand (theApp, "highlights.copy");
		await theApp.page.waitForTimeout (300);
		harness.assert (!(await theApp.page.isVisible (".divHighlightsPopover")), "the box shouldn't come up on a page that isn't Markdown.");
		harness.assert ((await getPainted (theApp)).length === 0, "nothing should be painted on a page that isn't Markdown.");
		await harness.evaluate (theApp, function () {
			bonbon.newTab ();
			});
		await theApp.page.evaluate (function () {
			document.dispatchEvent (new MouseEvent ("mouseup", {bubbles: true}));
			});
		await harness.pressAccelerator (theApp, "CmdOrCtrl+Shift+L");
		await harness.runCommand (theApp, "highlights.copy");
		await theApp.page.waitForTimeout (300);
		harness.assert (!(await theApp.page.isVisible (".divHighlightsPopover")), "the box shouldn't come up in an empty tab.");
		harness.assert ((await theApp.page.locator (".divSidebarPanel[data-name='highlights']").count ()) === 0, "the panel shouldn't show in an empty tab.");
		harness.assert (fs.readdirSync (folderHighlights).length === ctFilesBefore, "nothing should be written for a page that isn't Markdown or for an empty tab.");

		//the Markdown button: the text, not the page, so no paint; and back
		await harness.openUrl (theApp, "/2026/11/09/longread.md", {text: "longread-top-marker"});
		await waitForPainted (theApp, 4, "back on the long read");
		await theApp.page.click (".buttonSource");
		await waitForPainted (theApp, 0, "with the Markdown showing");
		await theApp.page.click (".buttonSource");
		await waitForPainted (theApp, 4, "with the page showing again");

		//the box can be turned off
		await harness.setPref (theApp, "highlights.flPopover", false);
		await selectInPage (theApp, "Part 1");
		await theApp.page.waitForTimeout (200);
		harness.assert (!(await theApp.page.isVisible (".divHighlightsPopover")), "the box shouldn't come up when the pref is off.");
		await harness.setPref (theApp, "highlights.flPanel", false);
		harness.assert ((await theApp.page.locator (".divSidebarPanel[data-name='highlights']").count ()) === 0, "the panel shouldn't show when the pref is off.");

		harness.assert (theApp.pageErrors.length === 0, "the shell shouldn't have thrown: " + theApp.pageErrors.join ("; "));
		const theComplaints = theApp.consoleMessages.filter (function (theMessage) {
			return (theMessage.indexOf ("highlights:") !== -1);
			});
		harness.assert (theComplaints.length === 0, "the feature shouldn't have complained: " + theComplaints.join ("; "));
		}
	finally {
		await harness.close (theApp);
		await theServer.close (); //ours, so close doesn't
		fs.rmSync (folderSite, {recursive: true, force: true});
		}
	});
