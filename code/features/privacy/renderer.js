/*  privacy -- 12/5/26 by CC

	THE HIT COUNTER, WHERE THE READER CAN SEE IT. Each time BonBon starts
	it tells a counter of Dave's that it did, one request, see THE HIT
	COUNTER in index.js's startup. It was in the code and in config.json
	and nowhere a reader would look. Here it's a checkbox in Preferences,
	under Privacy, on unless the reader turns it off (the owner's
	decision), with a description that says what is sent and to whom.

	What is sent is worked out here from the same two values in
	config.json the request is made from, urlHitCounterServer and
	urlForHitCounter, the way hitCounter in vendor/basic/code.js puts
	them together, so the description can't drift from the request. The
	request is a GET made by the window: no cookie goes with it, and
	like any request it shows the server the reader's IP address and the
	engine's user-agent line.

	The pref is privacy.flHitCounter. index.js reads it at startup, after
	the prefs are in; when it's false no request is made. Turning it off
	doesn't take back the hit this run already sent.  */

function privacyGetCounterHost () { //the host the counter's request goes to; undefined when config.json names none this copy can read
	const theConfig = bonbon.getConfig ();
	var urlServer = theConfig.urlHitCounterServer;
	if (typeof urlServer !== "string") {
		urlServer = "https://counters.scripting.com/hello"; //hitCounter's own default, in vendor/basic/code.js
		}
	try {
		return (new URL (urlServer, "https://localhost/").host);
		}
	catch (err) {
		return (undefined);
		}
	}

function privacyGetCounterDescription () {
	const theConfig = bonbon.getConfig ();
	const theHost = privacyGetCounterHost ();
	if ((theConfig.urlForHitCounter === undefined) || (theHost === undefined)) {
		return ("This copy of BonBon isn't set up to tell a counter anything, so nothing is sent either way.");
		}
	return ("One request to " + theHost + " when the app starts, and no other. It says group=scripting and url=" + theConfig.urlForHitCounter + ", the same words from every copy of BonBon: nothing about you, the pages you read or your bookmarks, and no cookie. As with any request, the server can see your IP address and the name and version of the app's engine and your system.");
	}

bonbon.addPreference ({
	section: "Privacy",
	key: "privacy.flHitCounter",
	label: "Tell the developer's counter each time BonBon starts",
	description: privacyGetCounterDescription (),
	type: "checkbox",
	default: true
	});
