/*  read-aloud.js -- 12/5/26 by CC

	The read-aloud feature (features/read-aloud), in the real app. A
	machine that runs tests has no voices and nobody listening, so the
	first part checks what the reader is told when the system has no
	voices, and the rest puts a synthesizer of the test's own in the
	feature's place (readAloudSetSynth): it says nothing, writes down
	what it was asked to say, and ends an utterance when the test tells
	it to. So the order of the blocks, the mark in the page, the bar's
	controls and what stops the reading are all tested; sound isn't.
	The site is a copy of the fixtures in a temporary folder, so the
	test can change a page and have the app reload it, as a site's
	update socket does when a writer saves.
	Run it from the code folder:

		xvfb-run -a node test/read-aloud.js  */

const fs = require ("fs");
const os = require ("os");
const pathTool = require ("path");
const harness = require ("./harness.js");

const folderShots = (process.env.BONBON_TEST_SHOTS === undefined) ? pathTool.join (__dirname, "output") : process.env.BONBON_TEST_SHOTS;
const urlPage = "/read-aloud/page.md";
const firstTexts = ["Reading test", "First paragraph, with bold words and a link home.", "A list", "Apples", "Pears", "Nested pear", "Plums", "A quoted line.", "Picture: A red badge.", "After the picture.", "The long part"];

function installFake (theApp, theVoices) { //the test's synthesizer, in the shell as window.fakeSynth
	return (harness.evaluate (theApp, function (theVoices) {
		window.fakeSynth = {
			log: [], //{op, text, rate, voice}
			callbacks: [], //every utterance's callback, the ended ones too
			getVoices: function () {
				return (theVoices);
				},
			speak: function (theText, theOptions, callback) {
				this.log.push ({op: "speak", text: theText, rate: theOptions.rate, voice: theOptions.voice});
				this.callbacks.push (callback);
				this.live = callback;
				},
			cancel: function () {
				this.log.push ({op: "cancel"});
				this.live = undefined;
				},
			pause: function () {
				this.log.push ({op: "pause"});
				},
			resume: function () {
				this.log.push ({op: "resume"});
				},
			finish: function (err) { //the utterance being said ends
				const callback = this.live;
				this.live = undefined;
				callback (err);
				}
			};
		readAloudSetSynth (window.fakeSynth);
		}, theVoices));
	}
function getReading (theApp) { //what the reader sees and what the synthesizer was last asked
	return (harness.evaluate (theApp, function () {
		const theMarked = document.querySelectorAll (".readAloudCurrent");
		const theBar = document.querySelector (".divReadAloudBar");
		const theSpeaks = window.fakeSynth.log.filter (function (theItem) {
			return (theItem.op === "speak");
			});
		const theRect = (theMarked.length === 0) ? undefined : theMarked [0].getBoundingClientRect ();
		const theButton = document.querySelector (".buttonFeature[data-name=\"read-aloud\"]");
		return ({
			ctMarked: theMarked.length,
			markedText: (theMarked.length === 0) ? undefined : theMarked [0].innerText.trim ().substr (0, 60),
			markedTag: (theMarked.length === 0) ? undefined : theMarked [0].tagName,
			markedTop: (theRect === undefined) ? undefined : theRect.top,
			markedBottom: (theRect === undefined) ? undefined : theRect.bottom,
			chromeHeight: parseFloat (getComputedStyle (document.documentElement).getPropertyValue ("--chromeHeight")),
			innerHeight: window.innerHeight,
			flBar: (theBar !== null) && (getComputedStyle (theBar).display !== "none"),
			count: (theBar === null) ? undefined : theBar.querySelector (".spanReadAloudCount").textContent,
			message: (theBar === null) ? undefined : theBar.querySelector (".divReadAloudMessage").textContent,
			playClass: (theBar === null) ? undefined : theBar.querySelector (".buttonReadAloudPlay").className,
			flButtonCurrent: theButton.classList.contains ("current"),
			flButtonDisabled: theButton.classList.contains ("disabled"),
			flBodyClass: document.body.classList.contains ("readAloudReading"),
			ctSpeaks: theSpeaks.length,
			lastSpeak: theSpeaks [theSpeaks.length - 1],
			lastOp: (window.fakeSynth.log.length === 0) ? undefined : window.fakeSynth.log [window.fakeSynth.log.length - 1].op,
			flLive: window.fakeSynth.live !== undefined
			});
		}));
	}
function finish (theApp) {
	return (harness.evaluate (theApp, function () {
		window.fakeSynth.finish ();
		}));
	}
async function waitForReading (theApp, flReading) { //starting waits for the voices, so it isn't immediate
	await theApp.page.waitForFunction (function (flReading) {
		return (readAloudFlReading === flReading);
		}, flReading, {timeout: 5000});
	}
async function start (theApp) {
	harness.assert (await harness.runCommand (theApp, "read-aloud.toggle"), "the Read Aloud command should run on a Markdown page.");
	await waitForReading (theApp, true);
	}
async function stop (theApp) {
	await theApp.page.click (".buttonReadAloudClose");
	const theReading = await getReading (theApp);
	harness.assert (!theReading.flBar && (theReading.ctMarked === 0) && !theReading.flButtonCurrent && !theReading.flBodyClass, "the x should stop the reading and take the bar and the mark away: " + JSON.stringify (theReading));
	}
function writeLivePage (folderSite, theLines) { //the page the live reload part reads, as it is now
	fs.writeFileSync (pathTool.join (folderSite, "read-aloud", "live.md"), "---\ntitle: Live page\n---\n\n" + theLines.join ("\n\n") + "\n");
	}
async function liveReload (theApp) { //what the update socket does when the site says the page changed (watchForUpdates in index.js), and wait until the new page is in the window
	const ctShown = await harness.evaluate (theApp, function () {
		if (window.readAloudTestCtShown === undefined) {
			window.readAloudTestCtShown = 0;
			bonbon.on ("pageShown", function () {
				window.readAloudTestCtShown++;
				});
			}
		const theTab = currentTab ();
		theTab.scrollY = window.scrollY;
		loadUrl (theTab, theTab.url, true, true);
		return (window.readAloudTestCtShown);
		});
	await theApp.page.waitForFunction (function (ctShown) {
		return (window.readAloudTestCtShown > ctShown);
		}, ctShown, {timeout: 10000});
	}
function getOwnWords (theApp) { //how a block with blocks inside it is marked
	return (harness.evaluate (theApp, function () {
		const theElement = document.querySelector (".readAloudCurrent");
		const theHighlight = CSS.highlights.get ("read-aloud-current");
		return ({
			tag: (theElement === null) ? undefined : theElement.tagName,
			flOwnWords: (theElement !== null) && theElement.classList.contains ("readAloudOwnWords"),
			background: (theElement === null) ? undefined : getComputedStyle (theElement).backgroundColor,
			shadow: (theElement === null) ? undefined : getComputedStyle (theElement).boxShadow,
			highlighted: (theHighlight === undefined) ? undefined : Array.from (theHighlight).map (function (theRange) {
				return (theRange.toString ().trim ());
				})
			});
		}));
	}
function getCommandItem (theItems) {
	return (theItems.find (function (theItem) {
		return (theItem.label === "Read Aloud");
		}));
	}

harness.runTest ("read-aloud", async function () {
	const folderSite = fs.mkdtempSync (pathTool.join (os.tmpdir (), "bonbon-read-aloud-"));
	fs.cpSync (harness.folderFixtures, folderSite, {recursive: true});
	const theServer = await harness.startServer ({folder: folderSite});
	const theApp = await harness.launchApp ({server: theServer});
	try {
		await harness.waitForPage (theApp, {text: "Welcome to the BonBon test site"});

		//the button, the command and its key
		harness.assert (await harness.evaluate (theApp, function () {
			const theButton = document.querySelector (".buttonFeature[data-name=\"read-aloud\"]");
			return ((theButton !== null) && theButton.classList.contains ("fa-volume-up"));
			}), "there should be a speaker button in the address bar.");
		var theItem = getCommandItem (await harness.getMenuItems (theApp, "View"));
		harness.assert ((theItem !== undefined) && (theItem.accelerator === "CmdOrCtrl+Shift+A") && theItem.enabled && !theItem.checked, "the View menu should have Read Aloud, with its key: " + JSON.stringify (theItem));
		harness.assert (await harness.evaluate (theApp, function () {
			const theBar = document.querySelector (".divReadAloudBar");
			return ((theBar === null) || (getComputedStyle (theBar).display === "none"));
			}), "the bar shouldn't show until something's read.");

		//the system as it is: when it has no voices the reader is told, in the bar
		const ctSystemVoices = await harness.evaluate (theApp, function () {
			return ((window.speechSynthesis === undefined) ? 0 : window.speechSynthesis.getVoices ().length);
			});
		if (ctSystemVoices === 0) {
			await theApp.page.click (".buttonFeature[data-name=\"read-aloud\"]");
			await theApp.page.waitForFunction (function () { //first it says it's looking for them
				const theMessage = document.querySelector (".divReadAloudMessage");
				return ((theMessage !== null) && (theMessage.textContent.indexOf ("no voices") !== -1));
				}, undefined, {timeout: 5000});
			const theMessage = await harness.evaluate (theApp, function () {
				return ({
					text: document.querySelector (".divReadAloudMessage").innerText,
					flControls: getComputedStyle (document.querySelector (".divReadAloudControls")).display !== "none",
					flReading: readAloudFlReading,
					ctMarked: document.querySelectorAll (".readAloudCurrent").length
					});
				});
			harness.assert ((theMessage.text.indexOf ("no voices") !== -1) && !theMessage.flControls && !theMessage.flReading && (theMessage.ctMarked === 0), "with no voices the bar should say so and read nothing: " + JSON.stringify (theMessage));
			await harness.screenshot (theApp, pathTool.join (folderShots, "05-read-aloud-no-voices.png"));
			await theApp.page.click (".buttonReadAloudClose");
			harness.assert (await theApp.page.isHidden (".divReadAloudBar"), "the x should close the message.");
			}
		else {
			console.log ("read-aloud: this machine has " + ctSystemVoices + " voices, so the no-voices message wasn't tested with the system's own synthesizer.");
			}

		//a synthesizer with no voices, whatever the machine has: the same message
		await installFake (theApp, []);
		await harness.pressAccelerator (theApp, "CmdOrCtrl+Shift+A");
		harness.assert (await theApp.page.waitForFunction (function () { //12/5/26 by CC -- waited for, not looked at once: the command comes from the menu by way of the main process, and with more features in the window it can arrive a moment after pressAccelerator returns
			const theBar = document.querySelector (".divReadAloudBar"), theMessage = document.querySelector (".divReadAloudMessage");
			return ((theBar !== null) && (getComputedStyle (theBar).display !== "none") && (theMessage !== null) && (theMessage.textContent.indexOf ("Looking for voices") === 0));
			}, undefined, {timeout: 1200}).then (function () {
				return (true);
				}, function () {
				return (false);
				}), "while it waits for the voices the bar should say it's looking for them.");
		await theApp.page.waitForFunction (function () {
			return (document.querySelector (".divReadAloudMessage").textContent.indexOf ("no voices") !== -1);
			}, undefined, {timeout: 5000});
		harness.assert ((await theApp.page.innerText (".divReadAloudMessage")).indexOf ("no voices") !== -1, "a synthesizer with no voices should get the message.");
		harness.assert ((await getReading (theApp)).ctSpeaks === 0, "nothing should be said when there are no voices.");
		await harness.pressAccelerator (theApp, "CmdOrCtrl+Shift+A"); //the command again closes it
		harness.assert (await theApp.page.waitForSelector (".divReadAloudBar", {state: "hidden", timeout: 2000}).then (function () { //12/5/26 by CC -- waited for, as above
			return (true);
			}, function () {
			return (false);
			}), "the command again should close the message.");

		//the command again while it's still looking for voices calls the start off: no message a second later
		await harness.pressAccelerator (theApp, "CmdOrCtrl+Shift+A");
		await theApp.page.waitForTimeout (300);
		harness.assert (await theApp.page.isVisible (".divReadAloudBar") && ((await theApp.page.innerText (".divReadAloudMessage")).indexOf ("Looking for voices") === 0), "300 ms in it should still be looking for voices.");
		await harness.pressAccelerator (theApp, "CmdOrCtrl+Shift+A");
		harness.assert (await theApp.page.waitForSelector (".divReadAloudBar", {state: "hidden", timeout: 2000}).then (function () { //12/5/26 by CC -- waited for, as above
			return (true);
			}, function () {
			return (false);
			}), "the command again during the wait should take the bar away.");
		await theApp.page.waitForTimeout (1800); //past the end of the wait
		harness.assert (await theApp.page.isHidden (".divReadAloudBar") && !(await harness.evaluate (theApp, function () {
			return (readAloudFlStarting || readAloudFlReading);
			})), "a start that was called off shouldn't come back with a message when the wait is over.");
		await theApp.page.click (".buttonFeature[data-name=\"read-aloud\"]"); //and Escape calls it off too
		await theApp.page.waitForTimeout (200);
		await harness.pressKey (theApp, "Escape");
		harness.assert (await theApp.page.isHidden (".divReadAloudBar"), "Escape during the wait should take the bar away.");
		await theApp.page.waitForTimeout (1800);
		harness.assert (await theApp.page.isHidden (".divReadAloudBar"), "and it shouldn't come back.");

		//from here on, two voices
		await installFake (theApp, [{id: "voice-ada", name: "Ada", lang: "en-GB"}, {id: "voice-bo", name: "Bo", lang: "en-US"}]);
		await harness.openUrl (theApp, urlPage, {text: "The last paragraph."});

		//the blocks, in order; code only when the pref says so
		var theTexts = await harness.evaluate (theApp, function () {
			return (readAloudGetBlocks (bonbon.getPageElement ()).map (function (theBlock) {
				return (theBlock.text);
				}));
			});
		harness.assert (JSON.stringify (theTexts.slice (0, firstTexts.length)) === JSON.stringify (firstTexts), "the blocks should be the headings, paragraphs, list items, the quote and the picture, in order, without the code: " + JSON.stringify (theTexts.slice (0, 12)));
		harness.assert ((theTexts.length === firstTexts.length + 25) && (theTexts [theTexts.length - 1] === "The last paragraph."), "there should be 36 blocks, ending with the last paragraph, not " + theTexts.length + ".");
		await harness.setPref (theApp, "read-aloud.flReadCode", true);
		theTexts = await harness.evaluate (theApp, function () {
			return (readAloudGetBlocks (bonbon.getPageElement ()).map (function (theBlock) {
				return (theBlock.text);
				}));
			});
		harness.assert ((theTexts [8] === "kettle-code-sample") && (theTexts.length === firstTexts.length + 26), "with the pref on the code block should be read, after the quote: " + JSON.stringify (theTexts.slice (6, 10)));
		await harness.setPref (theApp, "read-aloud.flReadCode", false);

		//start at the top: the first block is said and marked
		await harness.pressAccelerator (theApp, "CmdOrCtrl+Shift+A");
		await waitForReading (theApp, true);
		var theReading = await getReading (theApp);
		harness.assert (theReading.flBar && (theReading.message === "") && (theReading.count === "1 of 36"), "the bar should show, at 1 of 36: " + JSON.stringify (theReading));
		harness.assert ((theReading.ctSpeaks === 1) && (theReading.lastSpeak.text === "Reading test") && (theReading.lastSpeak.rate === 1) && (theReading.lastSpeak.voice === ""), "the heading should be said first, at the usual speed in the system's voice: " + JSON.stringify (theReading.lastSpeak));
		harness.assert ((theReading.ctMarked === 1) && (theReading.markedTag === "H1") && theReading.flButtonCurrent && theReading.flBodyClass, "the heading should be marked, and the button on: " + JSON.stringify (theReading));
		theItem = getCommandItem (await harness.getMenuItems (theApp, "View"));
		harness.assert (theItem.checked, "the menu item should be checked while reading.");

		//an utterance ends, the next block is said, and only it is marked
		await finish (theApp);
		theReading = await getReading (theApp);
		harness.assert ((theReading.ctSpeaks === 2) && (theReading.lastSpeak.text === firstTexts [1]) && (theReading.ctMarked === 1) && (theReading.markedTag === "P") && (theReading.count === "2 of 36"), "when a block ends the next should be said and marked: " + JSON.stringify (theReading));
		await harness.screenshot (theApp, pathTool.join (folderShots, "05-read-aloud-reading.png"));

		//next and previous
		await theApp.page.click (".buttonReadAloudNext");
		await theApp.page.click (".buttonReadAloudNext");
		theReading = await getReading (theApp);
		harness.assert ((theReading.lastSpeak.text === "Apples") && (theReading.markedTag === "LI") && (theReading.count === "4 of 36"), "next twice should be at the first list item: " + JSON.stringify (theReading));
		await theApp.page.click (".buttonReadAloudPrevious");
		theReading = await getReading (theApp);
		harness.assert ((theReading.lastSpeak.text === "A list") && (theReading.ctMarked === 1), "previous should go back a block: " + JSON.stringify (theReading));

		//an edge: the end of an utterance that was cut off must not move the reading on
		const ctBefore = theReading.ctSpeaks;
		await harness.evaluate (theApp, function () {
			window.fakeSynth.callbacks [0] (); //the heading's, long since cut off
			window.fakeSynth.callbacks [window.fakeSynth.callbacks.length - 2] ();
			});
		theReading = await getReading (theApp);
		harness.assert ((theReading.ctSpeaks === ctBefore) && (theReading.count === "3 of 36"), "a late end from an utterance that was cut off should be ignored: " + JSON.stringify (theReading));

		//pause; next while paused moves the mark and says nothing; play says the block it's on
		await theApp.page.click (".buttonReadAloudPlay");
		theReading = await getReading (theApp);
		harness.assert ((theReading.lastOp === "pause") && (theReading.playClass.indexOf ("fa-play") !== -1), "pause should pause the synthesizer and turn the button into play: " + JSON.stringify (theReading));
		await theApp.page.click (".buttonReadAloudPlay");
		theReading = await getReading (theApp);
		harness.assert ((theReading.lastOp === "resume") && (theReading.ctSpeaks === ctBefore) && (theReading.playClass.indexOf ("fa-pause") !== -1), "play should go on with the same utterance: " + JSON.stringify (theReading));
		await theApp.page.click (".buttonReadAloudPlay");
		await theApp.page.click (".buttonReadAloudNext");
		theReading = await getReading (theApp);
		harness.assert ((theReading.ctSpeaks === ctBefore) && (theReading.markedText === "Apples") && (theReading.count === "4 of 36"), "next while paused should move the mark and say nothing: " + JSON.stringify (theReading));
		await theApp.page.click (".buttonReadAloudPlay");
		theReading = await getReading (theApp);
		harness.assert ((theReading.ctSpeaks === ctBefore + 1) && (theReading.lastSpeak.text === "Apples"), "play after moving should say the block the mark is on: " + JSON.stringify (theReading));

		//the nested list: the outer item is its own words, the inner one a block of its own
		await finish (theApp);
		theReading = await getReading (theApp);
		harness.assert (theReading.lastSpeak.text === "Pears", "an item with a list inside is said without the list: " + JSON.stringify (theReading.lastSpeak));
		var theOwnWords = await getOwnWords (theApp); //and only its own words are washed, not the list inside it
		harness.assert ((theOwnWords.tag === "LI") && theOwnWords.flOwnWords && (theOwnWords.background === "rgba(0, 0, 0, 0)") && (theOwnWords.shadow === "none"), "an item with a list inside shouldn't be washed as a whole: " + JSON.stringify (theOwnWords));
		harness.assert (JSON.stringify (theOwnWords.highlighted) === JSON.stringify (["Pears"]), "its own words should be highlighted, and only they: " + JSON.stringify (theOwnWords));
		await theApp.page.mouse.move (700, 500);
		await harness.screenshot (theApp, pathTool.join (folderShots, "05-read-aloud-nested-list.png"));
		await finish (theApp);
		harness.assert ((await getReading (theApp)).lastSpeak.text === "Nested pear", "then the item inside it.");
		theOwnWords = await getOwnWords (theApp);
		harness.assert ((theOwnWords.tag === "LI") && !theOwnWords.flOwnWords && (theOwnWords.highlighted === undefined) && (theOwnWords.background !== "rgba(0, 0, 0, 0)"), "an ordinary item is washed as a whole, and the highlight is gone: " + JSON.stringify (theOwnWords));

		//a click on a paragraph goes there, the page scrolls to keep it in the window, and reading goes on from it
		await theApp.page.click (".divPage p:has-text(\"Filler paragraph 12.\")", {position: {x: 30, y: 8}});
		theReading = await getReading (theApp);
		harness.assert ((theReading.lastSpeak.text.indexOf ("Filler paragraph 12.") === 0) && (theReading.markedText.indexOf ("Filler paragraph 12.") === 0) && (theReading.ctMarked === 1), "a click on a paragraph should read from it: " + JSON.stringify (theReading));
		for (var i = 13; i <= 20; i++) {
			await finish (theApp);
			}
		await theApp.page.waitForFunction (function () { //the scroll is smooth
			const theRect = document.querySelector (".readAloudCurrent").getBoundingClientRect ();
			const chromeHeight = parseFloat (getComputedStyle (document.documentElement).getPropertyValue ("--chromeHeight"));
			return ((theRect.top >= chromeHeight) && (theRect.bottom <= window.innerHeight));
			}, undefined, {timeout: 5000}).catch (function () {
				});
		theReading = await getReading (theApp);
		harness.assert (theReading.markedText.indexOf ("Filler paragraph 20.") === 0, "eight blocks on it should be at paragraph 20: " + JSON.stringify (theReading));
		harness.assert ((theReading.markedTop >= theReading.chromeHeight) && (theReading.markedBottom <= theReading.innerHeight), "the block being read should be kept in the window, under the chrome: " + JSON.stringify (theReading));

		//a click on a link is still a link, and going to another page stops the reading
		await theApp.page.click (".buttonReadAloudPrevious"); //anything, so the last thing asked of the synthesizer isn't a cancel yet
		await harness.scrollPage (theApp, 0);
		await theApp.page.click (".divPage a:has-text(\"link home\")");
		await harness.waitForPage (theApp, {text: "Welcome to the BonBon test site"});
		theReading = await getReading (theApp);
		harness.assert (!theReading.flBar && (theReading.ctMarked === 0) && !theReading.flButtonCurrent && (theReading.lastOp === "cancel") && !theReading.flBodyClass, "following a link should stop the reading: " + JSON.stringify (theReading));
		harness.assert (!(await harness.evaluate (theApp, function () {
			return (readAloudFlReading);
			})), "and it shouldn't be reading.");
		theItem = getCommandItem (await harness.getMenuItems (theApp, "View"));
		harness.assert (!theItem.checked && theItem.enabled, "the menu item should be unchecked again.");

		//speed and voice, from the bar: the block is said again the new way, and the prefs are kept
		await harness.openUrl (theApp, urlPage, {text: "The last paragraph."});
		await start (theApp);
		await theApp.page.selectOption (".selectReadAloudRate", "1.5");
		theReading = await getReading (theApp);
		harness.assert ((theReading.lastSpeak.text === "Reading test") && (theReading.lastSpeak.rate === 1.5) && (theReading.ctSpeaks >= 2), "a new speed should say the block again at that speed: " + JSON.stringify (theReading.lastSpeak));
		await theApp.page.selectOption (".selectReadAloudVoice", "voice-bo");
		theReading = await getReading (theApp);
		harness.assert ((theReading.lastSpeak.voice === "voice-bo") && (theReading.lastSpeak.rate === 1.5), "a new voice should say the block again in that voice: " + JSON.stringify (theReading.lastSpeak));
		var thePrefs = (await harness.getPrefs (theApp)).prefs;
		harness.assert ((thePrefs ["read-aloud.rate"] === 1.5) && (thePrefs ["read-aloud.voice"] === "voice-bo"), "the speed and the voice should be in prefs.json: " + JSON.stringify (thePrefs));
		harness.assert ((await theApp.page.locator (".selectReadAloudRate option").allInnerTexts ()).join (" ") === "0.75x 1x 1.25x 1.5x 1.75x 2x", "the speeds should run from 0.75x to 2x.");

		//the end of the page: after the last block it stops by itself
		await theApp.page.click (".divPage p:has-text(\"The last paragraph.\")");
		theReading = await getReading (theApp);
		harness.assert ((theReading.lastSpeak.text === "The last paragraph.") && (theReading.count === "36 of 36"), "a click on the last paragraph should read it: " + JSON.stringify (theReading));
		await finish (theApp);
		theReading = await getReading (theApp);
		harness.assert (!theReading.flBar && (theReading.ctMarked === 0) && !theReading.flButtonCurrent && !theReading.flLive, "after the last block the reading should be over: " + JSON.stringify (theReading));

		//it starts at the first block that shows in the window
		await harness.evaluate (theApp, function () {
			const theParagraph = Array.from (document.querySelectorAll (".divPage p")).find (function (theParagraph) {
				return (theParagraph.innerText.indexOf ("Filler paragraph 10.") === 0);
				});
			const chromeHeight = parseFloat (getComputedStyle (document.documentElement).getPropertyValue ("--chromeHeight"));
			window.scrollTo (0, window.scrollY + theParagraph.getBoundingClientRect ().top - chromeHeight - 10);
			});
		await harness.scrollPage (theApp, await harness.evaluate (theApp, function () {
			return (window.scrollY);
			}));
		await start (theApp);
		theReading = await getReading (theApp);
		harness.assert (theReading.lastSpeak.text.indexOf ("Filler paragraph 10.") === 0, "reading should start at the first block in the window, paragraph 10: " + JSON.stringify (theReading.lastSpeak));
		await stop (theApp);

		//or at the selection, when there is one
		await harness.scrollPage (theApp, 0);
		await harness.evaluate (theApp, function () {
			const theParagraph = Array.from (document.querySelectorAll (".divPage p")).find (function (theParagraph) {
				return (theParagraph.innerText.indexOf ("After the picture.") === 0);
				});
			const theRange = document.createRange ();
			theRange.selectNodeContents (theParagraph);
			window.getSelection ().removeAllRanges ();
			window.getSelection ().addRange (theRange);
			});
		await start (theApp);
		theReading = await getReading (theApp);
		harness.assert (theReading.lastSpeak.text === "After the picture.", "reading should start at the selection: " + JSON.stringify (theReading.lastSpeak));
		await harness.evaluate (theApp, function () {
			window.getSelection ().removeAllRanges ();
			});

		//the picture is marked as one block and said as its alt text
		await theApp.page.click (".buttonReadAloudPrevious");
		theReading = await getReading (theApp);
		harness.assert ((theReading.lastSpeak.text === "Picture: A red badge.") && (theReading.ctMarked === 1), "the picture should be said as its alt text: " + JSON.stringify (theReading));

		//dark, for the picture book
		await theApp.page.emulateMedia ({colorScheme: "dark"});
		await theApp.page.click (".divPage p:has-text(\"First paragraph\")", {position: {x: 5, y: 5}});
		await theApp.page.mouse.move (700, 500);
		await harness.screenshot (theApp, pathTool.join (folderShots, "05-read-aloud-dark.png"));
		await theApp.page.emulateMedia ({colorScheme: "light"});

		//the Markdown button redraws the page as its source: nothing to read there, so it stops, and the button goes gray
		await theApp.page.click (".buttonSource");
		theReading = await getReading (theApp);
		harness.assert (!theReading.flBar && (theReading.ctMarked === 0) && theReading.flButtonDisabled, "showing the source should stop the reading and gray the button: " + JSON.stringify (theReading));
		harness.assert (!(await harness.runCommand (theApp, "read-aloud.toggle")), "the command should be off while the source shows.");
		await theApp.page.click (".buttonSource");
		theReading = await getReading (theApp);
		harness.assert (!theReading.flButtonDisabled, "back on the page the button should be on again.");

		//another tab coming to the front stops it; an empty tab has nothing to read
		await start (theApp);
		var ctSpeaks = (await getReading (theApp)).ctSpeaks;
		await harness.evaluate (theApp, function () {
			bonbon.newTab ();
			});
		theReading = await getReading (theApp);
		harness.assert (!theReading.flBar && (theReading.lastOp === "cancel") && theReading.flButtonDisabled, "a new tab should stop the reading, and the button should be gray in it: " + JSON.stringify (theReading));
		harness.assert (!(await harness.runCommand (theApp, "read-aloud.toggle")), "the command should be off in an empty tab.");
		await theApp.page.click (".buttonFeature[data-name=\"read-aloud\"]");
		await harness.evaluate (theApp, function () {
			readAloudStart (); //past the gray button and the disabled command, the feature itself
			});
		await theApp.page.waitForTimeout (300);
		theReading = await getReading (theApp);
		harness.assert (!theReading.flBar && (theReading.ctSpeaks === ctSpeaks) && (theReading.ctMarked === 0), "nothing should happen in an empty tab: " + JSON.stringify (theReading));
		theItem = getCommandItem (await harness.getMenuItems (theApp, "View"));
		harness.assert (!theItem.enabled, "the menu item should be disabled in an empty tab.");

		//a page that isn't Markdown, in that tab: the same
		await harness.openUrl (theApp, "/files/data.json");
		theReading = await getReading (theApp);
		harness.assert (theReading.flButtonDisabled, "the button should be gray on a JSON file: " + JSON.stringify (theReading));
		await theApp.page.click (".buttonFeature[data-name=\"read-aloud\"]");
		await harness.evaluate (theApp, function () {
			readAloudStart ();
			});
		await theApp.page.waitForTimeout (300);
		theReading = await getReading (theApp);
		harness.assert (!theReading.flBar && (theReading.ctSpeaks === ctSpeaks) && (theReading.ctMarked === 0), "nothing should happen on a page that isn't Markdown: " + JSON.stringify (theReading));

		//a Markdown page with nothing to say (a rule and a code block): a message, no reading
		await harness.openUrl (theApp, "/read-aloud/empty.md", {text: "kettle-code-only"});
		await theApp.page.click (".buttonFeature[data-name=\"read-aloud\"]");
		await theApp.page.waitForSelector (".divReadAloudBar.showing", {timeout: 5000});
		theReading = await getReading (theApp);
		harness.assert ((theReading.message.indexOf ("nothing on this page to read") !== -1) && (theReading.ctSpeaks === ctSpeaks), "a page with no words should get a message: " + JSON.stringify (theReading));
		await theApp.page.click (".buttonReadAloudClose");

		//closing the tab that's being read stops it
		await harness.openUrl (theApp, urlPage, {text: "The last paragraph."});
		await start (theApp);
		await harness.evaluate (theApp, function () {
			bonbon.closeTab ();
			});
		theReading = await getReading (theApp);
		harness.assert (!theReading.flBar && (theReading.lastOp === "cancel") && (theReading.ctMarked === 0) && !theReading.flLive, "closing the tab should stop the reading: " + JSON.stringify (theReading));
		harness.assert (!(await harness.evaluate (theApp, function () {
			return (readAloudFlReading);
			})), "and it shouldn't be reading.");

		//the synthesizer giving up is said in the bar
		await harness.waitForPage (theApp, {text: "The last paragraph."}); //the first tab, back in front
		await start (theApp);
		await harness.evaluate (theApp, function () {
			window.fakeSynth.finish (new Error ("synthesis-failed"));
			});
		theReading = await getReading (theApp);
		harness.assert (theReading.flBar && (theReading.message.indexOf ("speech stopped") !== -1) && (theReading.ctMarked === 0) && !theReading.flButtonCurrent, "when the system's speech fails the bar should say so: " + JSON.stringify (theReading));
		await theApp.page.click (".buttonReadAloudClose");

		//the bar from the keyboard: the icons are buttons that Tab reaches, Return and the space bar press them, Escape stops
		await start (theApp);
		const theButtons = await harness.evaluate (theApp, function () {
			return (Array.from (document.querySelectorAll (".divReadAloudBar i")).map (function (theButton) {
				return ({tabIndex: theButton.tabIndex, role: theButton.getAttribute ("role"), label: theButton.getAttribute ("aria-label"), title: theButton.title});
				}));
			});
		harness.assert ((theButtons.length === 4) && theButtons.every (function (theButton) {
			return ((theButton.tabIndex === 0) && (theButton.role === "button") && (theButton.label === theButton.title) && (theButton.label.length > 0));
			}), "the bar's four icons should be buttons with names, in the tab order: " + JSON.stringify (theButtons));
		harness.assert (JSON.stringify (theButtons.map (function (theButton) {
			return (theButton.label);
			})) === JSON.stringify (["Back one paragraph", "Pause", "Ahead one paragraph", "Stop reading"]), "with these names: " + JSON.stringify (theButtons));
		await theApp.page.focus (".buttonReadAloudNext");
		await harness.pressKey (theApp, "Enter");
		theReading = await getReading (theApp);
		harness.assert ((theReading.count === "2 of 36") && (theReading.lastSpeak.text === firstTexts [1]), "Return on the next button should go ahead a block: " + JSON.stringify (theReading));
		await harness.pressKey (theApp, "Tab"); //to the speed, past the count
		harness.assert (await harness.evaluate (theApp, function () {
			return (document.activeElement.classList.contains ("selectReadAloudRate"));
			}), "Tab from the next button should be on the speed.");
		await harness.pressKey (theApp, "Escape"); //in a menu Escape is the menu's
		harness.assert ((await getReading (theApp)).flBar, "Escape typed in the speed menu shouldn't stop the reading.");
		await theApp.page.focus (".buttonReadAloudPlay");
		const yBefore = (await harness.getState (theApp)).scrollY;
		await harness.pressKey (theApp, "Space");
		theReading = await getReading (theApp);
		harness.assert ((theReading.lastOp === "pause") && (theReading.playClass.indexOf ("fa-play") !== -1) && ((await harness.getState (theApp)).scrollY === yBefore), "the space bar on the pause button should pause, and not scroll the page: " + JSON.stringify (theReading));
		harness.assert (await harness.evaluate (theApp, function () {
			const theButton = document.querySelector (".buttonReadAloudPlay");
			return ((theButton.getAttribute ("aria-label") === "Go on reading") && (document.activeElement === theButton) && (document.querySelector (".buttonReadAloudPrevious").getAttribute ("aria-disabled") === "false"));
			}), "paused, the button's name should say what it does now, and it should still have the focus.");
		await theApp.page.focus (".buttonReadAloudPrevious");
		await harness.pressKey (theApp, "Space");
		theReading = await getReading (theApp);
		harness.assert ((theReading.count === "1 of 36") && (theReading.markedTag === "H1"), "the space bar on the previous button should go back a block: " + JSON.stringify (theReading));
		harness.assert (await harness.evaluate (theApp, function () {
			return (document.querySelector (".buttonReadAloudPrevious").getAttribute ("aria-disabled") === "true");
			}), "at the first block the previous button should say it's disabled.");
		await theApp.page.focus (".inputAddress"); //Escape in the address bar is the address bar's
		await harness.pressKey (theApp, "Escape");
		harness.assert ((await getReading (theApp)).flBar, "Escape typed in the address bar shouldn't stop the reading.");
		await harness.evaluate (theApp, function () {
			document.activeElement.blur ();
			});
		await harness.pressKey (theApp, "Escape");
		theReading = await getReading (theApp);
		harness.assert (!theReading.flBar && (theReading.ctMarked === 0) && !theReading.flButtonCurrent && (theReading.lastOp === "cancel"), "Escape should stop the reading and take the bar away: " + JSON.stringify (theReading));
		await start (theApp); //and from one of the bar's own buttons
		await theApp.page.focus (".buttonReadAloudClose");
		await harness.pressKey (theApp, "Escape");
		harness.assert (!(await getReading (theApp)).flBar, "Escape with the focus on one of the bar's buttons should stop the reading too.");

		//a live reload, the page changing under the reader: the reading keeps its place
		const liveLines = ["# Live page", "Alpha paragraph.", "Bravo paragraph.", "Charlie paragraph.", "Delta paragraph."];
		writeLivePage (folderSite, liveLines);
		await harness.openUrl (theApp, "/read-aloud/live.md", {text: "Delta paragraph."});
		await start (theApp);
		await theApp.page.click (".divPage p:has-text(\"Charlie paragraph.\")");
		theReading = await getReading (theApp);
		harness.assert ((theReading.lastSpeak.text === "Charlie paragraph.") && (theReading.count === "4 of 5"), "reading the live page from Charlie: " + JSON.stringify (theReading));
		ctSpeaks = theReading.ctSpeaks;
		await liveReload (theApp); //nothing changed
		theReading = await getReading (theApp);
		harness.assert (theReading.flBar && theReading.flButtonCurrent && (theReading.ctMarked === 1) && (theReading.markedText === "Charlie paragraph.") && (theReading.count === "4 of 5"), "after a live reload the same block should be marked, in the new page: " + JSON.stringify (theReading));
		harness.assert ((theReading.ctSpeaks === ctSpeaks) && (theReading.lastOp === "speak") && theReading.flLive, "and what was being said shouldn't be cut off or said again: " + JSON.stringify (theReading));
		liveLines.splice (1, 0, "A new paragraph, written above.", "And another."); //the writer adds two paragraphs above
		writeLivePage (folderSite, liveLines);
		await liveReload (theApp);
		theReading = await getReading (theApp);
		harness.assert ((theReading.markedText === "Charlie paragraph.") && (theReading.count === "6 of 7") && (theReading.ctSpeaks === ctSpeaks) && theReading.flLive, "when blocks are added above, the reading should follow its block by its words: " + JSON.stringify (theReading));
		await finish (theApp); //and it goes on from there, in the new page
		theReading = await getReading (theApp);
		harness.assert ((theReading.lastSpeak.text === "Delta paragraph.") && (theReading.markedText === "Delta paragraph.") && (theReading.count === "7 of 7"), "the reading should go on in the new page: " + JSON.stringify (theReading));
		liveLines [liveLines.length - 1] = "Delta paragraph, rewritten."; //the block being said is the one that changed
		liveLines.push ("Echo paragraph.");
		writeLivePage (folderSite, liveLines);
		await liveReload (theApp);
		theReading = await getReading (theApp);
		harness.assert ((theReading.lastSpeak.text === "Delta paragraph, rewritten.") && (theReading.ctSpeaks === ctSpeaks + 2) && (theReading.markedText === "Delta paragraph, rewritten.") && (theReading.count === "7 of 8") && theReading.flLive, "when the block being said changed, the one in its place should be said from its start: " + JSON.stringify (theReading));
		await theApp.page.click (".buttonReadAloudPlay"); //paused, it stays paused
		liveLines.splice (1, 2);
		writeLivePage (folderSite, liveLines);
		await liveReload (theApp);
		theReading = await getReading (theApp);
		harness.assert ((theReading.markedText === "Delta paragraph, rewritten.") && (theReading.count === "5 of 6") && (theReading.ctSpeaks === ctSpeaks + 2) && (theReading.playClass.indexOf ("fa-play") !== -1) && (theReading.lastOp === "pause"), "paused, a live reload should leave it paused on its block: " + JSON.stringify (theReading));
		await theApp.page.click (".buttonReadAloudPlay");
		await finish (theApp);
		theReading = await getReading (theApp);
		harness.assert ((theReading.lastSpeak.text === "Echo paragraph.") && (theReading.count === "6 of 6"), "and go on when the reader says to: " + JSON.stringify (theReading));
		writeLivePage (folderSite, ["```\nkettle-code-only\n```"]); //everything to read is gone
		await liveReload (theApp);
		theReading = await getReading (theApp);
		harness.assert (!theReading.flBar && (theReading.ctMarked === 0) && !theReading.flButtonCurrent && (theReading.lastOp === "cancel"), "a live reload that leaves nothing to read should stop the reading: " + JSON.stringify (theReading));

		//a reload the reader asks for is a navigation: it stops
		writeLivePage (folderSite, liveLines);
		await harness.openUrl (theApp, "/read-aloud/live.md", {text: "Echo paragraph."});
		await start (theApp);
		await harness.evaluate (theApp, function () {
			bonbon.reload ();
			});
		await waitForReading (theApp, false);
		theReading = await getReading (theApp);
		harness.assert (!theReading.flBar && (theReading.ctMarked === 0) && (theReading.lastOp === "cancel"), "the reader's own reload should stop the reading: " + JSON.stringify (theReading));
		await harness.waitForPage (theApp, {text: "Echo paragraph."});

		//Preferences has the voice, with the voices there are, the speed and the code blocks
		await harness.evaluate (theApp, function () {
			bonbon.showPreferences ();
			});
		const thePanel = await harness.evaluate (theApp, function () {
			const theVoice = document.querySelector (".inputPref[data-key=\"read-aloud.voice\"]");
			const theRate = document.querySelector (".divPref[data-key=\"read-aloud.rate\"] input");
			return ({
				voices: (theVoice === null) ? undefined : Array.from (theVoice.options).map (function (theOption) {
					return (theOption.textContent);
					}),
				voice: (theVoice === null) ? undefined : theVoice.value,
				rate: (theRate === null) ? undefined : theRate.value,
				rateMin: (theRate === null) ? undefined : theRate.min,
				rateMax: (theRate === null) ? undefined : theRate.max,
				flCode: document.querySelector (".divPref[data-key=\"read-aloud.flReadCode\"]") !== null
				});
			});
		harness.assert ((thePanel.voices !== undefined) && (thePanel.voices.join ("|") === "The system's voice|Ada (en-GB)|Bo (en-US)") && (thePanel.voice === "voice-bo"), "Preferences should list the voices, with the chosen one chosen: " + JSON.stringify (thePanel));
		harness.assert ((thePanel.rate === "1.5") && (thePanel.rateMin === "0.75") && (thePanel.rateMax === "2") && thePanel.flCode, "Preferences should have the speed, 0.75 to 2, and the code blocks: " + JSON.stringify (thePanel));
		await theApp.page.locator (".divPref[data-key=\"read-aloud.voice\"]").scrollIntoViewIfNeeded ();
		await harness.screenshot (theApp, pathTool.join (folderShots, "05-read-aloud-preferences.png"));
		await harness.evaluate (theApp, function () {
			bonbon.hidePreferences ();
			});

		harness.assert (theApp.pageErrors.length === 0, "nothing should have thrown in the shell: " + JSON.stringify (theApp.pageErrors));
		const theComplaints = theApp.consoleMessages.filter (function (theMessage) {
			return ((theMessage.indexOf ("error:") === 0) && (theMessage.indexOf ("read-aloud") !== -1));
			});
		harness.assert (theComplaints.length === 0, "the console should have no errors about read-aloud: " + JSON.stringify (theComplaints));
		}
	finally {
		await harness.close (theApp);
		await theServer.close ();
		fs.rmSync (folderSite, {recursive: true, force: true});
		}
	});
