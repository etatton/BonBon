/*  The yaml handler -- 12/5/26 by CC

	Draws a .yaml file as a table of names and values, the way a page's
	front matter reads: a name at the left, what it's set to at the
	right. A value that has names of its own is a table inside the
	table, and a list is a list.

	It reads the YAML people write by hand in a settings file: names
	and values, nesting by indentation, lists with dashes, quoted
	text, text that runs over several lines after a | or a >, a short
	list in brackets on one line, comments. It doesn't read all of
	YAML. When the file uses something else (anchors, tags, two
	documents in one file) nothing is guessed at: the file is shown as
	a listing, colored, as it was before this handler.

	The folder named yml beside this one has the same file in it, for
	addresses that end in .yml. A handler is found by its extension,
	so there are two. THE TWO FILES MUST STAY THE SAME, byte for byte:
	a change made to yaml/handler.js is made to yml/handler.js, by
	copying the file over. The handler-gallery test checks.

	This folder is BonBon's: it's replaced every time the app starts.
	To change this handler, copy the folder from handlers/system to
	handlers/user and edit the copy. The one in user wins.  */

const maxDepth = 30;

function encodeHtml (theText) {
	return (theText.replace (/&/g, "&amp;").replace (/</g, "&lt;").replace (/>/g, "&gt;").replace (/"/g, "&quot;"));
	}

function parseYaml (yamltext) { //answers a string, {flMap: true, items: [{key, value}]} or {flList: true, items: [...]}; throws when the file has something this doesn't read
	const theLines = yamltext.split (/\r\n|\n|\r/);
	var ixLine = 0, ctMarkers = 0, flEnded = false;
	function cant (theReason) {
		throw new Error (theReason);
		}
	function getIndent (theLine) {
		const theMatch = /^[ \t]*/.exec (theLine) [0];
		if (theMatch.indexOf ("\t") !== -1) {
			cant ("a tab in the indentation");
			}
		return (theMatch.length);
		}
	function isBlank (theLine) {
		return (/^\s*(#.*)?$/.test (theLine));
		}
	function peek () { //the next line with something on it: {indent, text}; undefined at the end
		while (ixLine < theLines.length) {
			const theLine = theLines [ixLine];
			if (isBlank (theLine)) {
				ixLine++;
				}
			else if (/^(---|\.\.\.)\s*(#.*)?$/.test (theLine)) { //the lines that open and close a document, as around front matter
				ixLine++;
				ctMarkers++;
				if ((theLine.indexOf ("...") === 0) || (ctMarkers > 1)) {
					flEnded = true;
					}
				}
			else {
				if (flEnded) {
					cant ("more than one document");
					}
				if (ctMarkers === 0) {
					ctMarkers = 1; //a file with no opening line; the next --- closes it
					}
				return ({indent: getIndent (theLine), text: theLine.trim ()});
				}
			}
		return (undefined);
		}
	function unquoteDouble (theText) {
		return (theText.replace (/\\(u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|.)/g, function (theMatch, theCode) {
			switch (theCode [0]) {
				case "n": return ("\n");
				case "t": return ("\t");
				case "r": return ("\r");
				case "0": return ("");
				case "u": case "x":
					if (theCode.length > 1) {
						return (String.fromCharCode (parseInt (theCode.substr (1), 16)));
						}
				}
			return (theCode);
			}));
		}
	function parseQuoted (theText) { //"..." or '...' with nothing after but a comment; undefined when theText isn't that
		var theMatch = /^"((?:[^"\\]|\\.)*)"\s*(#.*)?$/.exec (theText);
		if (theMatch !== null) {
			return (unquoteDouble (theMatch [1]));
			}
		theMatch = /^'((?:[^']|'')*)'\s*(#.*)?$/.exec (theText);
		if (theMatch !== null) {
			return (theMatch [1].replace (/''/g, "'"));
			}
		return (undefined);
		}
	function parseScalar (theText) {
		const ch = theText [0];
		if ((ch === "\"") || (ch === "'")) {
			const theString = parseQuoted (theText);
			if (theString === undefined) {
				cant ("a quote that isn't closed on its line");
				}
			return (theString);
			}
		if ((ch === "&") || (ch === "*") || (ch === "!") || (ch === "|") || (ch === ">") || (ch === "@") || (ch === "`") || (ch === "%")) {
			cant ("an anchor, an alias or a tag");
			}
		theText = theText.replace (/\s+#.*$/, "").trim (); //a comment starts with a space and a #
		if (ch === "[") { //a short list on one line: [a, b, c]
			const theMatch = /^\[([^\[\]{}"']*)\]$/.exec (theText);
			if (theMatch !== null) {
				const theItems = [];
				if (theMatch [1].trim ().length > 0) {
					theMatch [1].split (",").forEach (function (item) {
						theItems.push (item.trim ());
						});
					}
				return ({flList: true, items: theItems});
				}
			}
		if (((ch === "[") || (ch === "{")) && !/[\]}]$/.test (theText)) {
			cant ("a list or a table in brackets that runs over more than one line");
			}
		if ((theText === "~") || (theText === "null")) {
			return ("");
			}
		return (theText);
		}
	function parseBlockText (indentParent, flFolded) { //the lines after a | or a >, as far as they're indented more than the name
		const theBlock = [];
		var indentBlock;
		while (ixLine < theLines.length) {
			const theLine = theLines [ixLine];
			if (theLine.trim ().length === 0) {
				theBlock.push ("");
				ixLine++;
				continue;
				}
			const theIndent = getIndent (theLine);
			if (theIndent <= indentParent) {
				break;
				}
			if (indentBlock === undefined) {
				indentBlock = theIndent;
				}
			theBlock.push (theLine.substr (Math.min (theIndent, indentBlock)));
			ixLine++;
			}
		while ((theBlock.length > 0) && (theBlock [theBlock.length - 1].length === 0)) {
			theBlock.pop ();
			}
		if (flFolded) { //a >: the lines are one paragraph, an empty line starts another
			return (theBlock.join ("\n").replace (/([^\n])\n(?!\n)/g, "$1 ").replace (/\n+/g, "\n"));
			}
		return (theBlock.join ("\n"));
		}
	const patternKey = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^\s"'#?&*!|>{}\[\]@`%,-][^#]*?)\s*:(?:\s+(.*))?$/; //name: value, or name: alone on its line
	function isItem (theText) {
		return ((theText === "-") || (theText.indexOf ("- ") === 0));
		}
	function parseValueAfter (theRest, indentParent, ctDepth, flListMayAlign) { //what follows a name's colon or a list's dash
		theRest = (theRest === undefined) ? "" : theRest.trim ();
		if ((theRest.length === 0) || (theRest [0] === "#")) {
			const theNext = peek ();
			if ((theNext !== undefined) && (theNext.indent > indentParent)) {
				return (parseNode (theNext.indent, ctDepth + 1));
				}
			if (flListMayAlign && (theNext !== undefined) && (theNext.indent === indentParent) && isItem (theNext.text)) { //a list under a name is often written at the name's own indentation
				return (parseList (indentParent, ctDepth + 1));
				}
			return ("");
			}
		const theBlockMatch = /^([|>])[+-]?[0-9]?\s*(#.*)?$/.exec (theRest);
		if (theBlockMatch !== null) {
			return (parseBlockText (indentParent, theBlockMatch [1] === ">"));
			}
		const theValue = parseScalar (theRest);
		const theNext = peek ();
		if ((theNext !== undefined) && (theNext.indent > indentParent)) {
			cant ("a value that goes on to the next line");
			}
		return (theValue);
		}
	function parseMap (theIndent, ctDepth) {
		const theMap = {flMap: true, items: []};
		while (true) {
			const theLine = peek ();
			if ((theLine === undefined) || (theLine.indent < theIndent)) {
				break;
				}
			if (theLine.indent > theIndent) {
				cant ("a line indented more than the ones around it");
				}
			const theMatch = patternKey.exec (theLine.text);
			if (theMatch === null) {
				cant ("a line that isn't a name and a value");
				}
			ixLine++;
			var theKey = parseQuoted (theMatch [1]);
			if (theKey === undefined) {
				theKey = theMatch [1].trim ();
				}
			theMap.items.push ({key: theKey, value: parseValueAfter (theMatch [2], theIndent, ctDepth, true)});
			}
		return (theMap);
		}
	function parseList (theIndent, ctDepth) {
		const theList = {flList: true, items: []};
		while (true) {
			const theLine = peek ();
			if ((theLine === undefined) || (theLine.indent !== theIndent) || !isItem (theLine.text)) {
				if ((theLine !== undefined) && (theLine.indent > theIndent)) {
					cant ("a line indented more than the ones around it");
					}
				break;
				}
			const theRest = theLine.text.substr (1);
			const indentRest = theIndent + 1 + (theRest.length - theRest.trimStart ().length);
			if ((theRest.trim ().length > 0) && (isItem (theRest.trim ()) || (patternKey.test (theRest.trim ()) && (parseQuoted (theRest.trim ()) === undefined)))) { //"- name: value": a table that starts on the dash's line. The line is read again as if the dash were a space
				theLines [ixLine] = " ".repeat (indentRest) + theRest.trim ();
				theList.items.push (parseNode (indentRest, ctDepth + 1));
				}
			else {
				ixLine++;
				theList.items.push (parseValueAfter (theRest, theIndent, ctDepth, false));
				}
			}
		return (theList);
		}
	function parseNode (theIndent, ctDepth) {
		if (ctDepth > maxDepth) {
			cant ("too many levels");
			}
		const theLine = peek ();
		return ((isItem (theLine.text)) ? parseList (theIndent, ctDepth) : parseMap (theIndent, ctDepth));
		}
	const theFirst = peek ();
	if (theFirst === undefined) {
		return ("");
		}
	const theValue = parseNode (theFirst.indent, 0);
	if (peek () !== undefined) {
		cant ("lines that don't belong to what's above them");
		}
	return (theValue);
	}

function getValueHtml (theValue, flTop) {
	if (typeof theValue === "string") {
		if (/^https?:\/\/[^\s<>"]+$/i.test (theValue)) { //a value that is an address is a link
			return ("<a href=\"" + encodeHtml (theValue) + "\">" + encodeHtml (theValue) + "</a>");
			}
		return (encodeHtml (theValue).replace (/\n/g, "<br>"));
		}
	if (theValue.flList) {
		if (theValue.items.length === 0) {
			return ("");
			}
		return ("<ul>" + theValue.items.map (function (item) {
			return ("<li>" + getValueHtml (item, false) + "</li>");
			}).join ("") + "</ul>");
		}
	var htmltext = "<table>" + ((flTop) ? "<thead><tr><th>Name</th><th>Value</th></tr></thead>" : "") + "<tbody>";
	theValue.items.forEach (function (item) {
		htmltext += "<tr><td><strong>" + encodeHtml (item.key) + "</strong></td><td>" + getValueHtml (item.value, false) + "</td></tr>";
		});
	return (htmltext + "</tbody></table>");
	}

function handler (options, callback) {
	var yamltext = options.pagetext;
	if (yamltext.charCodeAt (0) === 0xFEFF) {
		yamltext = yamltext.substr (1);
		}
	var theValue;
	try {
		theValue = parseYaml (yamltext);
		}
	catch (err) { //something this handler doesn't read: the listing, as before
		theValue = undefined;
		}
	if ((theValue === undefined) || (typeof theValue === "string")) {
		callback (undefined, {htmltext: "<pre><code class=\"language-yaml\">" + encodeHtml (options.pagetext) + "</code></pre>"});
		return;
		}
	var theTitle;
	if (theValue.flMap) {
		theValue.items.forEach (function (item) {
			if ((item.key === "title") && (typeof item.value === "string") && (item.value.length > 0)) {
				theTitle = item.value;
				}
			});
		}
	callback (undefined, {htmltext: getValueHtml (theValue, true), title: theTitle});
	}
