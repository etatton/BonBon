/*  The opml handler -- 12/5/26 by CC

	Draws an .opml file as an outline: nested lists, one line for each
	node. A node with an address is a link: url (a link node, or an
	include node, which names another outline), or htmlUrl, a feed's
	web site. A feed's xmlUrl gets a small link of its own after the
	line, "feed".

	A handler has no DOMParser (see docs/handlers.md), so the file is
	read here by a small reader of its own that knows what an outline
	needs: tags, attributes and the five entities. A node's text can
	have HTML in it, which is how outliners write bold and links; the
	tags are dropped and the words kept. When the file isn't an
	outline, it's shown as the XML it is.

	The site's table of contents, /.well-known/toc.opml, is read by
	the app itself and doesn't come through here; this is only for an
	.opml address opened as a page. View Source still shows the XML.

	This folder is BonBon's: it's replaced every time the app starts.
	To change this handler, copy the opml folder from handlers/system
	to handlers/user and edit the copy. The one in user wins.  */

function encodeHtml (theText) {
	return (theText.replace (/&/g, "&amp;").replace (/</g, "&lt;").replace (/>/g, "&gt;").replace (/"/g, "&quot;"));
	}

function decodeEntities (theText) {
	return (theText.replace (/&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g, function (theMatch, theName) {
		switch (theName) {
			case "amp": return ("&");
			case "lt": return ("<");
			case "gt": return (">");
			case "quot": return ("\"");
			case "apos": return ("'");
			}
		const theCode = (theName [1] === "x") ? parseInt (theName.substr (2), 16) : parseInt (theName.substr (1), 10);
		try {
			return (String.fromCodePoint (theCode));
			}
		catch (err) {
			return ("");
			}
		}));
	}

function getAttributes (attstext) {
	const theAtts = {};
	const thePattern = /([A-Za-z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
	var theMatch;
	while ((theMatch = thePattern.exec (attstext)) !== null) {
		theAtts [theMatch [1]] = decodeEntities ((theMatch [2] === undefined) ? theMatch [3] : theMatch [2]);
		}
	return (theAtts);
	}

function stripMarkup (theText) { //a node's text with its HTML tags dropped and the entities inside it read
	return (decodeEntities (theText.replace (/<\/?[A-Za-z][^>]*>/g, "")));
	}

function isLinkable (theUrl) { //an http or https address, or one with no scheme, which is relative to the outline's
	if (typeof theUrl !== "string") {
		return (false);
		}
	theUrl = theUrl.trim ();
	return ((theUrl.length > 0) && (/^https?:\/\//i.test (theUrl) || !/^[A-Za-z][A-Za-z0-9+.-]*:/.test (theUrl)));
	}

function getNodeHtml (theAtts) {
	var theText = (typeof theAtts.text === "string") ? stripMarkup (theAtts.text).trim () : "";
	if ((theText.length === 0) && (typeof theAtts.title === "string")) {
		theText = theAtts.title.trim ();
		}
	var theUrl; //where the line goes: url, or the feed's web site, or the feed itself when that's all there is
	[theAtts.url, theAtts.htmlUrl, theAtts.xmlUrl].forEach (function (item) {
		if ((theUrl === undefined) && isLinkable (item)) {
			theUrl = item.trim ();
			}
		});
	if (theText.length === 0) {
		theText = (theUrl === undefined) ? "" : theUrl;
		}
	var htmltext = encodeHtml (theText);
	if (theUrl !== undefined) {
		htmltext = "<a href=\"" + encodeHtml (theUrl) + "\">" + htmltext + "</a>";
		if (theAtts.type === "include") {
			htmltext += " <small>(another outline)</small>";
			}
		}
	if (isLinkable (theAtts.xmlUrl) && (theAtts.xmlUrl.trim () !== theUrl)) {
		htmltext += " <small><a href=\"" + encodeHtml (theAtts.xmlUrl.trim ()) + "\">feed</a></small>";
		}
	return (htmltext);
	}

function handler (options, callback) {
	const xmltext = options.pagetext.replace (/<!--[\s\S]*?-->/g, "").replace (/<\?[\s\S]*?\?>/g, "");
	if (!/<opml[\s>]/.test (xmltext)) { //not an outline: the listing it would have been without this handler
		callback (undefined, {htmltext: "<pre><code class=\"language-xml\">" + encodeHtml (options.pagetext) + "</code></pre>"});
		return;
		}
	var theTitle;
	const theTitleMatch = /<head[\s>][\s\S]*?<title[^>]*>([\s\S]*?)<\/title>/.exec (xmltext);
	if (theTitleMatch !== null) {
		theTitle = decodeEntities (theTitleMatch [1].replace (/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")).trim ();
		if (theTitle.length === 0) {
			theTitle = undefined;
			}
		}

	/*  The lists are written as the tags go by, with no tree kept and no
		function calling itself, so an outline a thousand levels deep is
		no harder than a flat one. theStack has one entry for each node
		that's open: true once a list has been started inside it.  */

	const theParts = [], theStack = [];
	var ctNodes = 0, flListAtTop = false;
	const thePattern = /<(\/?)outline\b((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
	var theMatch;
	function closeNode () {
		if (theStack.length > 0) {
			theParts.push ((theStack.pop ()) ? "</ul></li>" : "</li>");
			}
		}
	while ((theMatch = thePattern.exec (xmltext)) !== null) {
		if (theMatch [1] === "/") {
			closeNode ();
			}
		else {
			if (theStack.length === 0) {
				if (!flListAtTop) {
					theParts.push ("<ul>");
					flListAtTop = true;
					}
				}
			else if (!theStack [theStack.length - 1]) {
				theParts.push ("<ul>");
				theStack [theStack.length - 1] = true;
				}
			theParts.push ("<li>" + getNodeHtml (getAttributes (theMatch [2])));
			theStack.push (false);
			ctNodes++;
			if (theMatch [3] === "/") {
				closeNode ();
				}
			}
		}
	while (theStack.length > 0) { //a file that ends early
		closeNode ();
		}
	if (flListAtTop) {
		theParts.push ("</ul>");
		}
	if (ctNodes === 0) {
		theParts.push ("<p>This outline is empty.</p>");
		}
	var htmltext = theParts.join ("");
	if (theTitle !== undefined) {
		htmltext = "<h1>" + encodeHtml (theTitle) + "</h1>" + htmltext;
		}
	callback (undefined, {htmltext, title: theTitle});
	}
