/*  The ics handler -- 12/5/26 by CC

	Draws an .ics file, a calendar, as a list of its events in the
	order they happen: a heading for each day, and under it each
	event's time, name, place and notes.

	Times are shown as the file has them. One written in UTC says UTC
	and one written for a time zone names the zone; nothing is moved
	to the reader's own clock, since a handler can't be sure of it. An
	event that repeats is listed once, on its first day, with a word
	about how often; the later ones aren't worked out.

	This folder is BonBon's: it's replaced every time the app starts.
	To change this handler, copy the ics folder from handlers/system
	to handlers/user and edit the copy. The one in user wins.  */

const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function encodeHtml (theText) {
	return (theText.replace (/&/g, "&amp;").replace (/</g, "&lt;").replace (/>/g, "&gt;").replace (/"/g, "&quot;"));
	}

function getLines (icstext) { //the file's lines, each long one put back together: a line that starts with a space or a tab is the rest of the line before it
	const theLines = [];
	icstext.split (/\r\n|\n|\r/).forEach (function (theLine) {
		if (((theLine [0] === " ") || (theLine [0] === "\t")) && (theLines.length > 0)) {
			theLines [theLines.length - 1] += theLine.substr (1);
			}
		else if (theLine.length > 0) {
			theLines.push (theLine);
			}
		});
	return (theLines);
	}

function parseLine (theLine) { //NAME;PARAM=value:the value -> {name, params, value}; undefined for a line that isn't one
	var ixColon = -1, flInQuotes = false;
	for (var ix = 0; ix < theLine.length; ix++) {
		if (theLine [ix] === "\"") {
			flInQuotes = !flInQuotes;
			}
		else if ((theLine [ix] === ":") && !flInQuotes) {
			ixColon = ix;
			break;
			}
		}
	if (ixColon === -1) {
		return (undefined);
		}
	const theParts = theLine.substr (0, ixColon).split (";");
	const theParams = {};
	theParts.slice (1).forEach (function (thePart) {
		const ixEquals = thePart.indexOf ("=");
		if (ixEquals !== -1) {
			theParams [thePart.substr (0, ixEquals).toUpperCase ()] = thePart.substr (ixEquals + 1).replace (/^"|"$/g, "");
			}
		});
	return ({name: theParts [0].toUpperCase (), params: theParams, value: theLine.substr (ixColon + 1)});
	}

function unescapeText (theText) { //the format writes a line end as \n, and puts a backslash before a comma, a semicolon and a backslash
	return (theText.replace (/\\([nN,;\\])/g, function (theMatch, ch) {
		return (((ch === "n") || (ch === "N")) ? "\n" : ch);
		}));
	}

function parseDate (theProperty) { //20261207 or 20261207T093000 or 20261207T093000Z -> {year, month, day, hour, minute, flAllDay, zone, sortKey}; undefined when it isn't a date
	const theMatch = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec (theProperty.value.trim ());
	if (theMatch === null) {
		return (undefined);
		}
	const theDate = {
		year: Number (theMatch [1]),
		month: Number (theMatch [2]),
		day: Number (theMatch [3]),
		flAllDay: theMatch [4] === undefined,
		hour: (theMatch [4] === undefined) ? 0 : Number (theMatch [4]),
		minute: (theMatch [5] === undefined) ? 0 : Number (theMatch [5]),
		zone: (theMatch [7] === "Z") ? "UTC" : theProperty.params.TZID
		};
	if ((theDate.month < 1) || (theDate.month > 12) || (theDate.day < 1) || (theDate.day > 31) || (theDate.hour > 23) || (theDate.minute > 59)) {
		return (undefined);
		}
	theDate.sortKey = theMatch [1] + theMatch [2] + theMatch [3] + ((theDate.flAllDay) ? "0000" : theMatch [4] + theMatch [5]);
	return (theDate);
	}

function getDayString (theDate) { //Monday, December 7, 2026
	const theDay = new Date (Date.UTC (theDate.year, theDate.month - 1, theDate.day)).getUTCDay (); //only to learn the day of the week
	return (dayNames [theDay] + ", " + monthNames [theDate.month - 1] + " " + theDate.day + ", " + theDate.year);
	}

function getTimeString (theDate) { //9:30 AM
	const theHour = (theDate.hour % 12 === 0) ? 12 : theDate.hour % 12;
	return (theHour + ":" + ((theDate.minute < 10) ? "0" : "") + theDate.minute + ((theDate.hour < 12) ? " AM" : " PM"));
	}

function isSameDay (a, b) {
	return ((a.year === b.year) && (a.month === b.month) && (a.day === b.day));
	}

function getDayBefore (theDate) { //an all-day event's end is the day after its last day
	const theDay = new Date (Date.UTC (theDate.year, theDate.month - 1, theDate.day - 1));
	return ({year: theDay.getUTCFullYear (), month: theDay.getUTCMonth () + 1, day: theDay.getUTCDate ()});
	}

function getWhenString (theEvent) { //what goes at the head of the event's line, after the day's heading
	const theStart = theEvent.start, theEnd = theEvent.end;
	var s;
	if (theStart.flAllDay) {
		s = "All day";
		if ((theEnd !== undefined) && theEnd.flAllDay) {
			const theLastDay = getDayBefore (theEnd);
			if (!isSameDay (theLastDay, theStart) && (theEnd.sortKey > theStart.sortKey)) {
				s = "Through " + getDayString (theLastDay);
				}
			}
		return (s);
		}
	s = getTimeString (theStart);
	if ((theEnd !== undefined) && !theEnd.flAllDay && (theEnd.sortKey > theStart.sortKey)) {
		s += " to " + ((isSameDay (theStart, theEnd)) ? getTimeString (theEnd) : getDayString (theEnd) + ", " + getTimeString (theEnd));
		}
	if (theStart.zone !== undefined) {
		s += " (" + theStart.zone + ")";
		}
	return (s);
	}

function getRepeatString (theRule) { //FREQ=WEEKLY;BYDAY=MO -> "Repeats every week"
	const theMatch = /(?:^|;)FREQ=([A-Za-z]+)/.exec (theRule);
	const theWords = {DAILY: "day", WEEKLY: "week", MONTHLY: "month", YEARLY: "year"};
	const theWord = (theMatch === null) ? undefined : theWords [theMatch [1].toUpperCase ()];
	if (theWord === undefined) {
		return ("Repeats");
		}
	const theIntervalMatch = /(?:^|;)INTERVAL=(\d+)/.exec (theRule);
	const ctInterval = (theIntervalMatch === null) ? 1 : Number (theIntervalMatch [1]);
	return ((ctInterval > 1) ? "Repeats every " + ctInterval + " " + theWord + "s" : "Repeats every " + theWord);
	}

function handler (options, callback) {
	const theLines = getLines (options.pagetext);
	if ((theLines.length === 0) || (theLines [0].trim ().toUpperCase () !== "BEGIN:VCALENDAR")) {
		callback ({message: "the file isn't a calendar: it doesn't start with BEGIN:VCALENDAR"});
		return;
		}
	const theEvents = [];
	var theEvent, theCalendarName, ctDeep = 0; //ctDeep: how far inside an event we are; an alarm inside one has lines of its own, which aren't the event's
	theLines.forEach (function (theLine) {
		const theProperty = parseLine (theLine);
		if (theProperty === undefined) {
			return;
			}
		if (theProperty.name === "BEGIN") {
			if (theEvent !== undefined) {
				ctDeep++;
				}
			else if (theProperty.value.trim ().toUpperCase () === "VEVENT") {
				theEvent = {};
				ctDeep = 1;
				}
			}
		else if (theProperty.name === "END") {
			if (theEvent !== undefined) {
				ctDeep--;
				if (ctDeep === 0) {
					if (theEvent.start !== undefined) { //an event with no day can't be listed
						theEvents.push (theEvent);
						}
					theEvent = undefined;
					}
				}
			}
		else if (theEvent === undefined) {
			if (theProperty.name === "X-WR-CALNAME") {
				theCalendarName = unescapeText (theProperty.value).trim ();
				}
			}
		else if (ctDeep === 1) {
			switch (theProperty.name) {
				case "DTSTART":
					theEvent.start = parseDate (theProperty);
					break;
				case "DTEND":
					theEvent.end = parseDate (theProperty);
					break;
				case "SUMMARY":
					theEvent.summary = unescapeText (theProperty.value).trim ();
					break;
				case "LOCATION":
					theEvent.location = unescapeText (theProperty.value).trim ();
					break;
				case "DESCRIPTION":
					theEvent.description = unescapeText (theProperty.value).trim ();
					break;
				case "URL":
					theEvent.url = theProperty.value.trim ();
					break;
				case "RRULE":
					theEvent.repeats = getRepeatString (theProperty.value);
					break;
				case "STATUS":
					theEvent.flCancelled = theProperty.value.trim ().toUpperCase () === "CANCELLED";
					break;
				}
			}
		});
	theEvents.sort (function (a, b) {
		return ((a.start.sortKey < b.start.sortKey) ? -1 : ((a.start.sortKey > b.start.sortKey) ? 1 : 0));
		});
	const theParts = [];
	if ((theCalendarName !== undefined) && (theCalendarName.length > 0)) {
		theParts.push ("<h1>" + encodeHtml (theCalendarName) + "</h1>");
		}
	else {
		theCalendarName = undefined;
		}
	if (theEvents.length === 0) {
		theParts.push ("<p>This calendar has no events in it.</p>");
		}
	var theDayBefore;
	theEvents.forEach (function (item) {
		if ((theDayBefore === undefined) || !isSameDay (theDayBefore, item.start)) {
			if (theDayBefore !== undefined) {
				theParts.push ("</ul>");
				}
			theParts.push ("<h3>" + encodeHtml (getDayString (item.start)) + "</h3><ul>");
			theDayBefore = item.start;
			}
		var theName = ((item.summary === undefined) || (item.summary.length === 0)) ? "(no name)" : item.summary;
		var htmltext = "<li><strong>" + encodeHtml (getWhenString (item)) + "</strong> &nbsp;";
		if ((item.url !== undefined) && /^https?:\/\//i.test (item.url)) {
			htmltext += "<a href=\"" + encodeHtml (item.url) + "\">" + encodeHtml (theName) + "</a>";
			}
		else {
			htmltext += encodeHtml (theName);
			}
		if (item.flCancelled === true) {
			htmltext += " <em>(cancelled)</em>";
			}
		if (item.repeats !== undefined) {
			htmltext += " <em>(" + encodeHtml (item.repeats.toLowerCase ()) + ")</em>";
			}
		if ((item.location !== undefined) && (item.location.length > 0)) {
			htmltext += "<br>" + encodeHtml (item.location).replace (/\n/g, ", ");
			}
		if ((item.description !== undefined) && (item.description.length > 0)) {
			htmltext += "<br><small>" + encodeHtml (item.description).replace (/\n/g, "<br>") + "</small>";
			}
		theParts.push (htmltext + "</li>");
		});
	if (theDayBefore !== undefined) {
		theParts.push ("</ul>");
		}
	callback (undefined, {htmltext: theParts.join (""), title: theCalendarName});
	}
