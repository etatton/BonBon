/*  The toml handler -- 12/5/26 by CC

	Draws a .toml file as tables of names and values: the settings at
	the top of the file first, then a heading and a table for each
	[section].

	It reads names and values, text in either kind of quotes, text
	that runs over several lines between three quotes, numbers, dates,
	true and false, lists in brackets (over several lines too), and
	comments. A list is drawn as a list; a list inside a list, or a
	table written in braces, is shown as it's written. When a line is
	none of those nothing is guessed at: the file is shown as a
	listing, as it was before this handler.

	This folder is BonBon's: it's replaced every time the app starts.
	To change this handler, copy the toml folder from handlers/system
	to handlers/user and edit the copy. The one in user wins.  */

function encodeHtml (theText) {
	return (theText.replace (/&/g, "&amp;").replace (/</g, "&lt;").replace (/>/g, "&gt;").replace (/"/g, "&quot;"));
	}

function unquoteBasic (theText) { //what's between two double quotes
	return (theText.replace (/\\(u[0-9a-fA-F]{4}|U[0-9a-fA-F]{8}|.)/g, function (theMatch, theCode) {
		switch (theCode [0]) {
			case "n": return ("\n");
			case "t": return ("\t");
			case "r": return ("\r");
			case "b": case "f": return ("");
			case "u": case "U":
				if (theCode.length > 1) {
					try {
						return (String.fromCodePoint (parseInt (theCode.substr (1), 16)));
						}
					catch (err) {
						return ("");
						}
					}
			}
		return (theCode);
		}));
	}

function scan (theText, visit) { //walks theText a character at a time, knowing when it's inside quotes; visit (ch, ix) is called for each character outside them, and can answer false to stop. Answers true when the text ended outside any quotes
	var chQuote;
	for (var ix = 0; ix < theText.length; ix++) {
		const ch = theText [ix];
		if (chQuote !== undefined) {
			if ((ch === "\\") && (chQuote === "\"")) {
				ix++;
				}
			else if (ch === chQuote) {
				chQuote = undefined;
				}
			}
		else if ((ch === "\"") || (ch === "'")) {
			chQuote = ch;
			}
		else if (visit (ch, ix) === false) {
			return (true);
			}
		}
	return (chQuote === undefined);
	}

function stripComment (theText) { //the line without the # and what follows it, when the # isn't in quotes
	var ixComment = -1;
	scan (theText, function (ch, ix) {
		if (ch === "#") {
			ixComment = ix;
			return (false);
			}
		});
	return (((ixComment === -1) ? theText : theText.substr (0, ixComment)).trim ());
	}

function getBracketDepth (theText) { //how many brackets and braces are still open at the end of theText; undefined when a quote is
	var ctOpen = 0;
	const flQuotesClosed = scan (theText, function (ch) {
		if ((ch === "[") || (ch === "{")) {
			ctOpen++;
			}
		else if ((ch === "]") || (ch === "}")) {
			ctOpen--;
			}
		});
	return ((flQuotesClosed) ? ctOpen : undefined);
	}

function parseSimpleValue (theText) { //a string in quotes loses them; anything else is kept as it's written
	var theMatch = /^"((?:[^"\\]|\\.)*)"$/.exec (theText);
	if (theMatch !== null) {
		return (unquoteBasic (theMatch [1]));
		}
	theMatch = /^'([^']*)'$/.exec (theText);
	if (theMatch !== null) {
		return (theMatch [1]);
		}
	if ((theText [0] === "\"") || (theText [0] === "'") || (theText.length === 0)) {
		throw new Error ("a value that can't be read");
		}
	return (theText);
	}

function parseList (theText) { //[a, "b", 3] -> {flList: true, items}; what's inside a list in the list stays as it's written
	const theItems = [];
	const theInside = theText.substr (1, theText.length - 2);
	var ixStart = 0, ctOpen = 0;
	function addItem (ixEnd) {
		const theItem = theInside.substring (ixStart, ixEnd).trim ();
		if (theItem.length > 0) {
			theItems.push (((theItem [0] === "[") || (theItem [0] === "{")) ? {flRaw: true, text: theItem} : parseSimpleValue (theItem));
			}
		ixStart = ixEnd + 1;
		}
	scan (theInside, function (ch, ix) {
		if ((ch === "[") || (ch === "{")) {
			ctOpen++;
			}
		else if ((ch === "]") || (ch === "}")) {
			ctOpen--;
			}
		else if ((ch === ",") && (ctOpen === 0)) {
			addItem (ix);
			}
		});
	addItem (theInside.length);
	return ({flList: true, items: theItems});
	}

function parseToml (tomltext) { //answers the sections, [{name, items: [{key, value}]}], the first one the file's top with no name; throws for a line it can't read
	const theLines = tomltext.split (/\r\n|\n|\r/);
	const theSections = [{name: undefined, items: []}];
	const patternKey = /^((?:"[^"]*"|'[^']*'|[A-Za-z0-9_-]+)(?:\s*\.\s*(?:"[^"]*"|'[^']*'|[A-Za-z0-9_-]+))*)\s*=\s*(.*)$/;
	for (var ixLine = 0; ixLine < theLines.length; ixLine++) {
		const theLine = theLines [ixLine].trim ();
		if ((theLine.length === 0) || (theLine [0] === "#")) {
			continue;
			}
		var theMatch = /^\[\[\s*([^\[\]]+?)\s*\]\]\s*(#.*)?$/.exec (theLine);
		if (theMatch === null) {
			theMatch = /^\[\s*([^\[\]]+?)\s*\]\s*(#.*)?$/.exec (theLine);
			}
		if (theMatch !== null) {
			theSections.push ({name: theMatch [1], items: []});
			continue;
			}
		theMatch = patternKey.exec (theLine);
		if (theMatch === null) {
			throw new Error ("a line that isn't a name and a value");
			}
		const theKey = theMatch [1].replace (/^["']|["']$/g, "");
		var theRest = theMatch [2], theValue;
		const theDelimiter = ((theRest.indexOf ("\"\"\"") === 0) || (theRest.indexOf ("'''") === 0)) ? theRest.substr (0, 3) : undefined;
		if (theDelimiter !== undefined) { //text over several lines, between three quotes
			var theText = theRest.substr (3), ixEnd = theText.indexOf (theDelimiter);
			while ((ixEnd === -1) && (ixLine + 1 < theLines.length)) {
				ixLine++;
				theText += "\n" + theLines [ixLine];
				ixEnd = theText.indexOf (theDelimiter);
				}
			if (ixEnd === -1) {
				throw new Error ("text that's never closed");
				}
			theText = theText.substr (0, ixEnd).replace (/^\n/, ""); //a line end right after the opening quotes isn't part of the text
			theValue = (theDelimiter === "\"\"\"") ? unquoteBasic (theText.replace (/\\\n\s*/g, "")) : theText;
			}
		else {
			theRest = stripComment (theRest);
			if ((theRest [0] === "[") || (theRest [0] === "{")) { //a list or a table in braces; a list can run over several lines
				var ctOpen = getBracketDepth (theRest);
				while ((ctOpen !== undefined) && (ctOpen > 0) && (ixLine + 1 < theLines.length)) {
					ixLine++;
					theRest += " " + stripComment (theLines [ixLine]);
					ctOpen = getBracketDepth (theRest);
					}
				if (ctOpen !== 0) {
					throw new Error ("a list that's never closed");
					}
				theValue = (theRest [0] === "[") ? parseList (theRest) : {flRaw: true, text: theRest};
				}
			else {
				theValue = parseSimpleValue (theRest);
				}
			}
		theSections [theSections.length - 1].items.push ({key: theKey, value: theValue});
		}
	return (theSections);
	}

function getValueHtml (theValue) {
	if (typeof theValue === "string") {
		if (/^https?:\/\/[^\s<>"]+$/i.test (theValue)) { //a value that is an address is a link
			return ("<a href=\"" + encodeHtml (theValue) + "\">" + encodeHtml (theValue) + "</a>");
			}
		return (encodeHtml (theValue).replace (/\n/g, "<br>"));
		}
	if (theValue.flRaw) {
		return ("<code>" + encodeHtml (theValue.text) + "</code>");
		}
	if (theValue.items.length === 0) {
		return ("");
		}
	return ("<ul>" + theValue.items.map (function (item) {
		return ("<li>" + getValueHtml (item) + "</li>");
		}).join ("") + "</ul>");
	}

function handler (options, callback) {
	var tomltext = options.pagetext;
	if (tomltext.charCodeAt (0) === 0xFEFF) {
		tomltext = tomltext.substr (1);
		}
	var theSections;
	try {
		theSections = parseToml (tomltext);
		}
	catch (err) { //something this handler doesn't read: the listing, as before
		callback (undefined, {htmltext: "<pre><code class=\"language-toml\">" + encodeHtml (options.pagetext) + "</code></pre>"});
		return;
		}
	const theParts = [];
	var theTitle, ctItems = 0;
	theSections.forEach (function (theSection, ixSection) {
		if (theSection.name !== undefined) {
			theParts.push ("<h3>" + encodeHtml (theSection.name) + "</h3>");
			}
		if (theSection.items.length > 0) {
			theParts.push ("<table><thead><tr><th>Name</th><th>Value</th></tr></thead><tbody>");
			theSection.items.forEach (function (item) {
				if ((ixSection === 0) && (item.key === "title") && (typeof item.value === "string") && (item.value.length > 0)) {
					theTitle = item.value;
					}
				theParts.push ("<tr><td><strong>" + encodeHtml (item.key) + "</strong></td><td>" + getValueHtml (item.value) + "</td></tr>");
				ctItems++;
				});
			theParts.push ("</tbody></table>");
			}
		});
	if ((ctItems === 0) && (theSections.length === 1)) {
		theParts.push ("<p>This file has no settings in it.</p>");
		}
	callback (undefined, {htmltext: theParts.join (""), title: theTitle});
	}
