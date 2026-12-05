/*  The csv handler -- 12/5/26 by CC

	Draws a .csv file as a table, its first row as the headings.

	It reads the whole format and not just the commas: a field in
	quotes can have commas and line ends in it, and a quote in such a
	field is written twice. When the first row has no comma in it but
	has semicolons or tabs, those are what separates the fields, the
	way a spreadsheet in Europe writes the file.

	This folder is BonBon's: it's replaced every time the app starts.
	To change this handler, copy the csv folder from handlers/system
	to handlers/user and edit the copy. The one in user wins.

	In the config.json beside this file: flHeaderRow, false for a file
	whose first row is data like the rest; maxRows, how many rows are
	drawn of a very long file (the page says when there were more).  */

function encodeHtml (theText) {
	return (theText.replace (/&/g, "&amp;").replace (/</g, "&lt;").replace (/>/g, "&gt;").replace (/"/g, "&quot;"));
	}

function getDelimiter (csvtext) { //a comma, unless the first row, outside its quotes, has none and has semicolons or tabs
	const theCounts = {",": 0, ";": 0, "\t": 0};
	var flInQuotes = false;
	for (var ix = 0; ix < csvtext.length; ix++) {
		const ch = csvtext [ix];
		if (ch === "\"") {
			flInQuotes = !flInQuotes;
			}
		else if (!flInQuotes) {
			if ((ch === "\n") || (ch === "\r")) {
				break;
				}
			if (theCounts [ch] !== undefined) {
				theCounts [ch]++;
				}
			}
		}
	if (theCounts [","] > 0) {
		return (",");
		}
	if (theCounts [";"] > 0) {
		return (";");
		}
	if (theCounts ["\t"] > 0) {
		return ("\t");
		}
	return (",");
	}

function parseCsv (csvtext, theDelimiter) { //the rows, each a list of fields
	const theRows = [];
	var theRow = [], theField = "", flInQuotes = false, flQuoted = false;
	function endField () {
		theRow.push (theField);
		theField = "";
		flQuoted = false;
		}
	function endRow () {
		endField ();
		if ((theRow.length > 1) || (theRow [0].length > 0)) { //an empty line isn't a row
			theRows.push (theRow);
			}
		theRow = [];
		}
	for (var ix = 0; ix < csvtext.length; ix++) {
		const ch = csvtext [ix];
		if (flInQuotes) {
			if (ch === "\"") {
				if (csvtext [ix + 1] === "\"") { //a quote written twice is one quote
					theField += "\"";
					ix++;
					}
				else {
					flInQuotes = false;
					}
				}
			else {
				theField += ch;
				}
			}
		else if ((ch === "\"") && (theField.length === 0) && !flQuoted) { //a quote only opens a field at its start
			flInQuotes = true;
			flQuoted = true;
			}
		else if (ch === theDelimiter) {
			endField ();
			}
		else if (ch === "\n") {
			endRow ();
			}
		else if (ch === "\r") {
			if (csvtext [ix + 1] !== "\n") { //an old Mac's line end
				endRow ();
				}
			}
		else {
			theField += ch;
			}
		}
	if ((theField.length > 0) || flQuoted || (theRow.length > 0)) { //a last row with no line end after it
		endRow ();
		}
	return (theRows);
	}

function handler (options, callback) {
	var csvtext = options.pagetext;
	if (csvtext.charCodeAt (0) === 0xFEFF) { //the mark a spreadsheet puts at the top of the file
		csvtext = csvtext.substr (1);
		}
	const theRows = parseCsv (csvtext, getDelimiter (csvtext));
	if (theRows.length === 0) {
		callback (undefined, {htmltext: "<p>This file has no rows in it.</p>"});
		return;
		}
	const flHeaderRow = options.config.flHeaderRow !== false;
	const maxRows = ((typeof options.config.maxRows === "number") && (options.config.maxRows > 0)) ? options.config.maxRows : 2000;
	var ctColumns = 0;
	theRows.forEach (function (theRow) {
		ctColumns = Math.max (ctColumns, theRow.length);
		});
	function getRowHtml (theRow, theTag) { //a short row is filled out, so the table's lines are whole
		var htmltext = "<tr>";
		for (var ixColumn = 0; ixColumn < ctColumns; ixColumn++) {
			htmltext += "<" + theTag + ">" + encodeHtml ((theRow [ixColumn] === undefined) ? "" : theRow [ixColumn]).replace (/\r\n|\n|\r/g, "<br>") + "</" + theTag + ">"; //a line end inside a field is a line end in the cell
			}
		return (htmltext + "</tr>");
		}
	const theParts = ["<table>"];
	var ixFirst = 0;
	if (flHeaderRow) {
		theParts.push ("<thead>" + getRowHtml (theRows [0], "th") + "</thead>");
		ixFirst = 1;
		}
	const ctDataRows = theRows.length - ixFirst, ctShown = Math.min (ctDataRows, maxRows);
	theParts.push ("<tbody>");
	for (var ixRow = ixFirst; ixRow < ixFirst + ctShown; ixRow++) {
		theParts.push (getRowHtml (theRows [ixRow], "td"));
		}
	theParts.push ("</tbody></table>");
	if (ctShown < ctDataRows) {
		theParts.push ("<p>The first " + ctShown + " of " + ctDataRows + " rows.</p>");
		}
	callback (undefined, {htmltext: theParts.join ("")});
	}
