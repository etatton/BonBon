/*  handler-gallery -- 12/5/26 by CC

	PAGE HANDLERS, IN A PANEL. A page handler draws a kind of file that
	isn't Markdown (docs/handlers.md). They were folders in the data
	folder and nothing in the app said they were there. Tools > Page
	Handlers... lists them: the reader's own first, each with the
	extension it handles, where it came from, a checkbox to turn it off
	and on, and Uninstall; then the ones that come with BonBon, and
	which of those the reader's are used in place of. Open Handlers
	Folder is at the bottom, and Install Handler from URL...

	INSTALLING. A handler is a program the reader is choosing to run. So
	the address is one the reader types or pastes here, in this panel,
	and nowhere else: no link, page or command can start an install or
	hand this panel an address. Get It fetches the file through the app
	(main.js) and nothing is written. The reader is shown where it came
	from, its size and SHA-256, the extension it will handle, the whole
	program in a box that scrolls, a plain warning and what a handler
	can and can't reach; only a click on Install, a real one, installs
	it, and what's installed is the bytes that were shown, kept by the
	app meanwhile. Changing the address after that starts over.

	Everything fetched is drawn with textContent. The panel is the
	Preferences panel's shape: a box over the window, closed by its x,
	Escape, or a click outside. It draws nothing until it's opened and
	touches no page.

	THE LOOK HAS TO BE THE WHOLE PROGRAM. The program's box wraps its
	lines, so nothing is off to the right behind a few hundred spaces:
	scrolling down gets to every character. A character that draws
	nothing, or turns the text around it right to left, or ends a line
	for JavaScript and not for the window, is drawn as its number,
	<U+202E>, where it is, and the panel says how many there are (the
	app counts them, main.js).

	ONE PANEL OVER THE WINDOW. Opening this one closes Preferences.
	While it's open, Preferences opening, or the typing going anywhere
	outside it (the find bar, the address box), closes this one, and a
	handler that was being looked over is put away.  */

var handlerGalleryPanel; //the panel's element while it's open, undefined when it isn't
var handlerGalleryBody; //the part of the box under its header, filled by whichever view is showing
var handlerGalleryNote; //one line said at the top of the list the next time it's drawn: "Installed." say
var handlerGalleryFetched; //what the app answered for the address in the box, while the reader looks it over: {ticket, url, urlActual, code, ...}

function handlerGalleryMake (theTag, theClass, theText) { //an element, with its class and its text
	const theElement = document.createElement (theTag);
	if (theClass !== undefined) {
		theElement.className = theClass;
		}
	if (theText !== undefined) {
		theElement.textContent = theText;
		}
	return (theElement);
	}
function handlerGalleryMakeButton (theText, theClass, theFunction) {
	const theButton = handlerGalleryMake ("button", "handlerGalleryButton" + ((theClass === undefined) ? "" : " " + theClass), theText);
	theButton.type = "button";
	theButton.addEventListener ("click", theFunction);
	return (theButton);
	}

function handlerGalleryGetSizeString (ctBytes) { //"1.2 KB (1,234 bytes)"
	const theBytes = ctBytes.toLocaleString ("en-US") + ((ctBytes === 1) ? " byte" : " bytes");
	if (ctBytes < 1024) {
		return (theBytes);
		}
	return ((Math.round (ctBytes / 102.4) / 10) + " KB (" + theBytes + ")");
	}
function handlerGalleryGetHost (theUrl) {
	try {
		return (new URL (theUrl).host);
		}
	catch (err) {
		return (theUrl);
		}
	}
function handlerGalleryGetDateString (theWhen) { //December 5, 2026; undefined when it isn't a date
	const theDate = new Date (theWhen);
	if ((theWhen === undefined) || isNaN (theDate.getTime ())) {
		return (undefined);
		}
	return (theDate.toLocaleDateString ("en-US", {year: "numeric", month: "long", day: "numeric"}));
	}

const handlerGalleryInvisibles = /[\u00AD\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B-\u200F\u2028-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0]|\uDB40[\uDC00-\uDDEF]|\r(?!\n)/g; //the same list as invisibleCharacters in main.js, which says what's in it
var handlerGalleryObserver; //watches for another panel being put over the window while this one is open

function handlerGalleryFillCode (preCode, theText) { //the text into the box, every character of it something the reader can see: one that draws nothing is drawn as its number, in a span. Only text nodes and textContent
	var ixLast = 0, theMatch;
	preCode.textContent = "";
	handlerGalleryInvisibles.lastIndex = 0;
	while ((theMatch = handlerGalleryInvisibles.exec (theText)) !== null) {
		const theCharacter = theMatch [0];
		if (theMatch.index > ixLast) {
			preCode.appendChild (document.createTextNode (theText.slice (ixLast, theMatch.index)));
			}
		const spanMark = handlerGalleryMake ("span", "handlerGalleryInvisible", "<U+" + theCharacter.codePointAt (0).toString (16).toUpperCase ().padStart (4, "0") + ">");
		spanMark.title = "A character that can't be seen";
		preCode.appendChild (spanMark);
		if ((theCharacter === "\r") || (theCharacter === "\u2028") || (theCharacter === "\u2029")) { //JavaScript starts a new line here, so the box does too: what comes after a comment's end isn't in the comment
			preCode.appendChild (document.createTextNode ("\n"));
			}
		ixLast = theMatch.index + theCharacter.length;
		}
	if (ixLast < theText.length) {
		preCode.appendChild (document.createTextNode (theText.slice (ixLast)));
		}
	}
function handlerGalleryGetInvisibleNote (ctInvisible, theName) { //what the panel says about a file with characters that can't be seen in it
	return (theName + " has " + ctInvisible.toLocaleString ("en-US") + ((ctInvisible === 1) ? " character" : " characters") + " that can't be seen, or that change the order the text is drawn in. " + ((ctInvisible === 1) ? "It's" : "Each is") + " shown below as its number, like <U+202E>. A program has little reason to have them, apart from an emoji's.");
	}

function handlerGalleryHide () {
	if (handlerGalleryObserver !== undefined) {
		handlerGalleryObserver.disconnect ();
		handlerGalleryObserver = undefined;
		}
	if (handlerGalleryPanel !== undefined) {
		handlerGalleryPanel.remove ();
		handlerGalleryPanel = undefined;
		handlerGalleryBody = undefined;
		handlerGalleryNote = undefined;
		if (handlerGalleryFetched !== undefined) { //a handler that was looked at and not installed isn't kept
			handlerGalleryFetched = undefined;
			bonbon.invoke ("handler-gallery.forget");
			}
		}
	}

function handlerGalleryGetRow (theHandler, flOverridden) { //one handler's row in the list
	const divRow = handlerGalleryMake ("div", "handlerGalleryRow");
	divRow.dataset.extension = theHandler.extension;
	divRow.dataset.where = theHandler.where;
	const divText = handlerGalleryMake ("div", "handlerGalleryRowText");
	const divName = handlerGalleryMake ("div", "handlerGalleryRowName", "." + theHandler.extension);
	divText.appendChild (divName);
	var theFacts;
	if (theHandler.where === "user") {
		if (theHandler.urlFrom !== undefined) {
			const theDate = handlerGalleryGetDateString (theHandler.whenInstalled);
			theFacts = "Installed from " + handlerGalleryGetHost (theHandler.urlFrom) + ((theDate === undefined) ? "" : " on " + theDate) + ".";
			if (theHandler.flChanged === true) {
				theFacts += " Changed since.";
				}
			}
		else {
			theFacts = "Yours, from the handlers folder.";
			}
		if (!theHandler.flOn) {
			theFacts += " Off.";
			}
		else if (flOverridden) {
			theFacts += " Used in place of BonBon's.";
			}
		}
	else {
		theFacts = (theHandler.flInUse) ? "Comes with BonBon." : "Comes with BonBon. Yours is used in its place.";
		}
	const divFacts = handlerGalleryMake ("div", "handlerGalleryRowFacts", theFacts);
	if (theHandler.urlFrom !== undefined) {
		divFacts.title = theHandler.urlFrom;
		}
	divText.appendChild (divFacts);
	divRow.appendChild (divText);
	divRow.classList.toggle ("handlerGalleryRowOff", !theHandler.flInUse);
	if (theHandler.where === "user") {
		const divControls = handlerGalleryMake ("div", "handlerGalleryRowControls");
		const labelOn = handlerGalleryMake ("label", "handlerGalleryLabelOn");
		const inputOn = handlerGalleryMake ("input", "handlerGalleryInputOn");
		inputOn.type = "checkbox";
		inputOn.checked = theHandler.flOn;
		inputOn.title = (theHandler.flOn) ? "Turn this handler off" : "Turn this handler on";
		inputOn.addEventListener ("change", function () {
			bonbon.invoke ("handler-gallery.setOn", theHandler.extension, inputOn.checked).then (function (theAnswer) {
				handlerGalleryNote = (theAnswer.flOk) ? undefined : theAnswer.message;
				handlerGalleryShowList ();
				});
			});
		labelOn.appendChild (inputOn);
		labelOn.appendChild (document.createTextNode (" On"));
		divControls.appendChild (labelOn);
		const buttonUninstall = handlerGalleryMakeButton ("Uninstall", "handlerGalleryButtonUninstall", function () { //asked twice, in the row: the button turns into the question
			divControls.textContent = "";
			divControls.appendChild (handlerGalleryMake ("div", "handlerGalleryAsk", "Remove it?"));
			divControls.appendChild (handlerGalleryMakeButton ("Remove", "handlerGalleryButtonRemove", function () {
				bonbon.invoke ("handler-gallery.uninstall", theHandler.extension).then (function (theAnswer) {
					if (!theAnswer.flOk) {
						handlerGalleryNote = theAnswer.message;
						}
					else {
						handlerGalleryNote = "The ." + theHandler.extension + " handler was " + ((theAnswer.flTrashed === true) ? "moved to the trash." : "removed.");
						}
					handlerGalleryShowList ();
					});
				}));
			divControls.appendChild (handlerGalleryMakeButton ("Keep", "handlerGalleryButtonKeep", handlerGalleryShowList));
			});
		divControls.appendChild (buttonUninstall);
		divRow.appendChild (divControls);
		}
	return (divRow);
	}

function handlerGalleryShowList () { //the panel's first view: what's installed
	if (handlerGalleryPanel === undefined) {
		return (Promise.resolve ());
		}
	const thePanel = handlerGalleryPanel;
	return (bonbon.invoke ("handler-gallery.list").then (function (theHandlers) {
		if ((handlerGalleryPanel !== thePanel) || (handlerGalleryBody === undefined)) { //closed while we waited
			return;
			}
		handlerGalleryPanel.querySelector (".handlerGalleryTitle").textContent = "Page Handlers";
		handlerGalleryBody.textContent = "";
		handlerGalleryBody.className = "handlerGalleryBody handlerGalleryList";
		if (handlerGalleryNote !== undefined) {
			handlerGalleryBody.appendChild (handlerGalleryMake ("div", "handlerGalleryNote", handlerGalleryNote));
			handlerGalleryNote = undefined;
			}
		handlerGalleryBody.appendChild (handlerGalleryMake ("div", "handlerGalleryIntro", "A page handler draws a kind of file that isn't Markdown, by the extension at the end of its address. When you have one for an extension, it's used and not BonBon's."));
		const theScroller = handlerGalleryMake ("div", "handlerGalleryScroller");
		const userHandlers = theHandlers.filter (function (item) {
			return (item.where === "user");
			});
		const systemHandlers = theHandlers.filter (function (item) {
			return (item.where === "system");
			});
		theScroller.appendChild (handlerGalleryMake ("div", "handlerGallerySectionTitle", "Yours"));
		if (userHandlers.length === 0) {
			theScroller.appendChild (handlerGalleryMake ("div", "handlerGalleryNone", "None yet. Install one from an address, or put one in the handlers folder."));
			}
		userHandlers.forEach (function (theHandler) {
			theScroller.appendChild (handlerGalleryGetRow (theHandler, systemHandlers.some (function (item) {
				return (item.extension === theHandler.extension);
				})));
			});
		theScroller.appendChild (handlerGalleryMake ("div", "handlerGallerySectionTitle", "BonBon's"));
		systemHandlers.forEach (function (theHandler) {
			theScroller.appendChild (handlerGalleryGetRow (theHandler, false));
			});
		handlerGalleryBody.appendChild (theScroller);
		const divFooter = handlerGalleryMake ("div", "handlerGalleryFooter");
		divFooter.appendChild (handlerGalleryMakeButton ("Open Handlers Folder", "handlerGalleryButtonFolder", function () {
			bonbon.invoke ("handler-gallery.openFolder").then (function (theAnswer) {
				if (!theAnswer.flOk) {
					handlerGalleryNote = theAnswer.message;
					handlerGalleryShowList ();
					}
				});
			}));
		divFooter.appendChild (handlerGalleryMakeButton ("Install Handler from URL...", "handlerGalleryButtonInstallFromUrl", handlerGalleryShowInstall));
		handlerGalleryBody.appendChild (divFooter);
		}));
	}

function handlerGalleryShowReview (divReview, theFetched) { //the fetched handler, for the reader to look over before anything is installed

	/*  Everything here came from the network, and all of it is put in
		the window as text: the program in a pre with textContent, the
		addresses and the hash the same way. Install is only answered for
		a real click (isTrusted), so a script in the window calling
		click () on the button installs nothing.  */

	divReview.textContent = "";
	divReview.appendChild (handlerGalleryMake ("div", "handlerGalleryWarning", "This is a program. Install it only if you trust where it came from."));
	const dlFacts = handlerGalleryMake ("dl", "handlerGalleryFacts");
	function addFact (theName, theValue, theClass) {
		dlFacts.appendChild (handlerGalleryMake ("dt", undefined, theName));
		const ddFact = handlerGalleryMake ("dd", theClass, (typeof theValue === "string") ? theValue : undefined);
		if (typeof theValue !== "string") {
			ddFact.appendChild (theValue);
			}
		dlFacts.appendChild (ddFact);
		return (ddFact);
		}
	addFact ("From", theFetched.urlActual, "handlerGalleryFactFrom");
	if (theFetched.urlActual !== theFetched.url) {
		addFact ("Asked for", theFetched.url, "handlerGalleryFactAsked");
		}
	addFact ("Size", handlerGalleryGetSizeString (theFetched.ctBytes), "handlerGalleryFactSize");
	addFact ("SHA-256", theFetched.sha256, "handlerGalleryFactHash");
	const divHandles = handlerGalleryMake ("div", "handlerGalleryHandles");
	divHandles.appendChild (document.createTextNode ("."));
	const inputExtension = handlerGalleryMake ("input", "handlerGalleryInputExtension");
	inputExtension.type = "text";
	inputExtension.spellcheck = false;
	inputExtension.maxLength = 32;
	inputExtension.placeholder = "csv";
	inputExtension.value = (theFetched.extension === undefined) ? "" : theFetched.extension;
	divHandles.appendChild (inputExtension);
	divHandles.appendChild (document.createTextNode (" files"));
	addFact ("Handles", divHandles);
	divReview.appendChild (dlFacts);
	const divEffect = handlerGalleryMake ("div", "handlerGalleryEffect");
	divReview.appendChild (divEffect);
	divReview.appendChild (handlerGalleryMake ("div", "handlerGalleryCodeTitle", "The program"));
	if (theFetched.ctInvisible > 0) {
		divReview.appendChild (handlerGalleryMake ("div", "handlerGalleryWarning handlerGalleryInvisibleNote", handlerGalleryGetInvisibleNote (theFetched.ctInvisible, "This file")));
		}
	const preCode = handlerGalleryMake ("pre", "handlerGalleryCode");
	handlerGalleryFillCode (preCode, theFetched.code);
	preCode.tabIndex = 0; //so the keyboard can scroll it
	divReview.appendChild (preCode);
	if (theFetched.configText !== undefined) {
		divReview.appendChild (handlerGalleryMake ("div", "handlerGalleryCodeTitle", "Its settings, config.json"));
		if (theFetched.ctConfigInvisible > 0) {
			divReview.appendChild (handlerGalleryMake ("div", "handlerGalleryWarning handlerGalleryInvisibleNote", handlerGalleryGetInvisibleNote (theFetched.ctConfigInvisible, "Its settings file")));
			}
		const preConfig = handlerGalleryMake ("pre", "handlerGalleryCode handlerGalleryConfig");
		handlerGalleryFillCode (preConfig, theFetched.configText);
		preConfig.tabIndex = 0;
		divReview.appendChild (preConfig);
		}
	divReview.appendChild (handlerGalleryMake ("div", "handlerGalleryReach", "Once installed it's given the text of every page of that kind you open, with the page's address and what the server said about it, and what it sends back is drawn as the page. It runs in a closed box: it can't read or write your files, and it can't reach the network itself. What it draws can have links and pictures in it, and a picture is fetched from wherever its address says. It's never updated on its own."));
	const divButtons = handlerGalleryMake ("div", "handlerGalleryFooter");
	const divError = handlerGalleryMake ("div", "handlerGalleryError");
	const buttonInstall = handlerGalleryMakeButton ("Install", "handlerGalleryButtonInstall handlerGalleryButtonPrimary", function (event) {
		if ((event.isTrusted !== true) || (handlerGalleryFetched !== theFetched)) {
			return;
			}
		buttonInstall.disabled = true;
		bonbon.invoke ("handler-gallery.install", theFetched.ticket, inputExtension.value).then (function (theAnswer) {
			if (theAnswer.flOk) {
				handlerGalleryFetched = undefined;
				handlerGalleryNote = "Installed. The next ." + theAnswer.extension + " page you open, or reload, is drawn by it.";
				handlerGalleryShowList ();
				}
			else {
				divError.textContent = theAnswer.message;
				buttonInstall.disabled = false;
				}
			});
		});
	function showEffect () { //what installing it for this extension would change
		const theExtension = inputExtension.value.trim ().toLowerCase ().replace (/^\./, "");
		var theEffect = "";
		if (theExtension.length === 0) {
			theEffect = "Say which files it's for: the extension at the end of their addresses.";
			}
		else if (theFetched.userExtensions.indexOf (theExtension) !== -1) {
			theEffect = "It replaces the ." + theExtension + " handler you have now.";
			}
		else if (theFetched.systemExtensions.indexOf (theExtension) !== -1) {
			theEffect = "It will be used in place of BonBon's own ." + theExtension + " handler.";
			}
		divEffect.textContent = theEffect;
		buttonInstall.disabled = theExtension.length === 0;
		divError.textContent = "";
		}
	inputExtension.addEventListener ("input", showEffect);
	divButtons.appendChild (handlerGalleryMakeButton ("Cancel", "handlerGalleryButtonCancel", function () {
		handlerGalleryFetched = undefined;
		bonbon.invoke ("handler-gallery.forget");
		handlerGalleryShowList ();
		}));
	divButtons.appendChild (buttonInstall);
	divReview.appendChild (divError);
	divReview.appendChild (divButtons);
	showEffect ();
	}

function handlerGalleryShowInstall () { //the panel's second view: an address, and then the handler it named
	if (handlerGalleryPanel === undefined) {
		return;
		}
	handlerGalleryPanel.querySelector (".handlerGalleryTitle").textContent = "Install a Page Handler";
	handlerGalleryBody.textContent = "";
	handlerGalleryBody.className = "handlerGalleryBody handlerGalleryInstall";
	const labelUrl = handlerGalleryMake ("label", "handlerGalleryLabelUrl", "The address of a handler.js file");
	const divUrlRow = handlerGalleryMake ("div", "handlerGalleryUrlRow");
	const inputUrl = handlerGalleryMake ("input", "handlerGalleryInputUrl");
	inputUrl.type = "text";
	inputUrl.spellcheck = false;
	inputUrl.placeholder = "https://";
	inputUrl.id = "idHandlerGalleryUrl";
	labelUrl.htmlFor = inputUrl.id;
	const divStatus = handlerGalleryMake ("div", "handlerGalleryStatus", "It has to be an https address. Nothing is installed until you've looked at it and said so.");
	const divReview = handlerGalleryMake ("div", "handlerGalleryReview");
	var ctFetches = 0; //so an answer that comes back after the address was changed is dropped
	function startOver () {
		ctFetches++;
		if (handlerGalleryFetched !== undefined) {
			handlerGalleryFetched = undefined;
			bonbon.invoke ("handler-gallery.forget");
			}
		divReview.textContent = "";
		}
	function getIt () {
		const theUrl = inputUrl.value.trim ();
		if (theUrl.length === 0) {
			return;
			}
		startOver ();
		const ixFetch = ctFetches;
		divStatus.className = "handlerGalleryStatus";
		divStatus.textContent = "Getting it...";
		buttonGet.disabled = true;
		bonbon.invoke ("handler-gallery.fetch", theUrl).then (function (theAnswer) {
			return (theAnswer);
			}, function (err) {
				return ({flOk: false, message: "Can't get the handler because " + err.message + "."});
			}).then (function (theAnswer) {
				buttonGet.disabled = false;
				if ((ixFetch !== ctFetches) || (handlerGalleryPanel === undefined) || !divReview.isConnected) {
					return;
					}
				if (!theAnswer.flOk) {
					divStatus.className = "handlerGalleryStatus handlerGalleryError";
					divStatus.textContent = theAnswer.message;
					return;
					}
				divStatus.textContent = "Here it is. Nothing is installed yet.";
				handlerGalleryFetched = theAnswer;
				handlerGalleryShowReview (divReview, theAnswer);
				});
		}
	const buttonGet = handlerGalleryMakeButton ("Get It", "handlerGalleryButtonGet", getIt);
	inputUrl.addEventListener ("keydown", function (event) {
		if (event.key === "Enter") {
			event.preventDefault ();
			getIt ();
			}
		if (event.key !== "Escape") { //the keys typed here are the address's, not the shell's; Escape still closes the panel
			event.stopPropagation ();
			}
		});
	inputUrl.addEventListener ("input", function () { //a different address is a different handler: what was shown is put away
		if (handlerGalleryFetched !== undefined) {
			startOver ();
			divStatus.className = "handlerGalleryStatus";
			divStatus.textContent = "The address changed, so get it again.";
			}
		});
	divUrlRow.appendChild (inputUrl);
	divUrlRow.appendChild (buttonGet);
	handlerGalleryBody.appendChild (labelUrl);
	handlerGalleryBody.appendChild (divUrlRow);
	handlerGalleryBody.appendChild (divStatus);
	handlerGalleryBody.appendChild (divReview);
	const divBack = handlerGalleryMake ("div", "handlerGalleryBack");
	divBack.appendChild (handlerGalleryMakeButton ("Back to the List", "handlerGalleryButtonBack", function () {
		startOver ();
		handlerGalleryShowList ();
		}));
	handlerGalleryBody.appendChild (divBack);
	inputUrl.focus ();
	}

function handlerGalleryShow () { //Tools > Page Handlers...
	if (handlerGalleryPanel !== undefined) {
		return;
		}
	bonbon.hidePreferences (); //one panel over the window at a time
	handlerGalleryPanel = handlerGalleryMake ("div", "handlerGalleryPanel");
	handlerGalleryPanel.dataset.bonbonPanel = "handler-gallery"; //12/5/26 by CC -- the keys are the panel's while it's up, see isPanelOpen in featureApi.js
	const divBox = handlerGalleryMake ("div", "handlerGalleryBox");
	const divHeader = handlerGalleryMake ("div", "handlerGalleryHeader");
	divHeader.appendChild (handlerGalleryMake ("div", "handlerGalleryTitle", "Page Handlers"));
	const iClose = handlerGalleryMake ("i", "fas fa-times handlerGalleryClose");
	iClose.title = "Close";
	iClose.addEventListener ("click", handlerGalleryHide);
	divHeader.appendChild (iClose);
	handlerGalleryBody = handlerGalleryMake ("div", "handlerGalleryBody");
	divBox.appendChild (divHeader);
	divBox.appendChild (handlerGalleryBody);
	handlerGalleryPanel.appendChild (divBox);
	handlerGalleryPanel.addEventListener ("mousedown", function (event) { //outside the box. mousedown and not click, so a selection dragged out of the program's listing doesn't close the panel
		if (event.target === handlerGalleryPanel) {
			handlerGalleryHide ();
			}
		});
	handlerGalleryPanel.addEventListener ("click", function (event) { //a click in the panel isn't a click on the page under it
		event.stopPropagation ();
		});
	document.body.appendChild (handlerGalleryPanel);
	handlerGalleryObserver = new MutationObserver (function () { //Preferences was opened over this panel, by its key or its menu: this one closes
		if (document.querySelector (".divPrefsPanel") !== null) {
			handlerGalleryHide ();
			}
		});
	handlerGalleryObserver.observe (document.body, {childList: true});
	handlerGalleryShowList ();
	}

document.addEventListener ("keydown", function (event) {
	if ((event.key === "Escape") && (handlerGalleryPanel !== undefined)) {
		handlerGalleryHide ();
		event.preventDefault (); //12/5/26 by CC -- the Escape is used, see isPanelOpen in featureApi.js
		}
	});
document.addEventListener ("focusin", function (event) { //the typing went somewhere behind the panel, the find bar say: the reader should see where they're typing, so the panel closes
	if ((handlerGalleryPanel !== undefined) && (event.target instanceof Node) && !handlerGalleryPanel.contains (event.target)) {
		handlerGalleryHide ();
		}
	});

bonbon.addCommand ({
	name: "handler-gallery.show",
	label: "Page Handlers...",
	menu: "Tools",
	fn: function () { //no parameter is looked at: a command can open the panel, and can't hand it an address
		handlerGalleryShow ();
		}
	});
