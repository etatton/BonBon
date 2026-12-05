/*  feedParser.js -- 12/5/26 by CC

	FEEDS: the text of an RSS 2.0 or Atom feed, in; a plain structure,
	out. It's the feeds feature's, and runs in the app, not the window.

	A feed is someone else's text, so this is written to be hard to
	hurt. The XML reader below is small and reads only what a feed
	needs: elements, attributes, text, CDATA, the five entities XML
	defines and the numeric ones. A DOCTYPE is skipped, not read, so
	a feed can't define entities of its own (no billion laughs), and
	there are limits on how deep and how big. Nothing here trusts an
	item's HTML: getTextFromHtml takes the tags out and answers the
	words, and the feature escapes those again when it draws them.

	Nothing here needs Electron, so it can be run by itself.  */

const maxFeedChars = 5 * 1024 * 1024; //a feed bigger than this isn't read
const maxDepth = 64, maxNodes = 200000;
const maxItemsPerFeed = 200;

const htmlEntities = { //the ones that turn up in feeds, besides XML's five
	amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'",
	nbsp: " ", mdash: "—", ndash: "–", hellip: "…",
	lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”",
	copy: "©", reg: "®", trade: "™", middot: "·", bull: "•",
	laquo: "«", raquo: "»", deg: "°", eacute: "é", egrave: "è"
	};

function decodeEntities (theText, flHtml) { //XML's five and the numeric ones; with flHtml, the common named ones of HTML too. One that isn't known stays as it was written
	if (theText.indexOf ("&") === -1) {
		return (theText);
		}
	return (theText.replace (/&(#x[0-9a-fA-F]{1,6}|#[0-9]{1,7}|[A-Za-z][A-Za-z0-9]{1,10});/g, function (theMatch, theName) {
		if (theName.charAt (0) === "#") {
			const theCode = (theName.charAt (1).toLowerCase () === "x") ? parseInt (theName.substr (2), 16) : parseInt (theName.substr (1), 10);
			if (isNaN (theCode) || (theCode > 0x10ffff) || (theCode === 0) || ((theCode >= 0xd800) && (theCode <= 0xdfff))) {
				return ("");
				}
			return (String.fromCodePoint (theCode));
			}
		if (["amp", "lt", "gt", "quot", "apos"].indexOf (theName) !== -1) {
			return (htmlEntities [theName]);
			}
		if (flHtml && Object.prototype.hasOwnProperty.call (htmlEntities, theName)) {
			return (htmlEntities [theName]);
			}
		return (theMatch);
		}));
	}

function parseXml (xmltext) { //answers the root element, {name, prefix, local, atts, subs, text, allText}; throws when the text isn't XML we can read

	/*  One pass over the text, a stack of open elements. An element's
		text is the text directly inside it, CDATA included, run
		together; allText has the text of the elements inside it too,
		for Atom's xhtml, where the words are in a div. Names keep their prefix, source:markdown, and local
		is the part after the colon.  */

	if (typeof xmltext !== "string") {
		throw new Error ("there's no text to read.");
		}
	if (xmltext.length > maxFeedChars) {
		throw new Error ("it's too big.");
		}
	if (xmltext.charCodeAt (0) === 0xfeff) {
		xmltext = xmltext.substr (1);
		}
	const theLength = xmltext.length;
	const theStack = [];
	var theRoot, ix = 0, ctNodes = 0;
	function fail (theMessage) {
		throw new Error (theMessage);
		}
	function addText (theText) {
		if (theStack.length > 0) {
			theStack [theStack.length - 1].text += theText;
			theStack.forEach (function (theNode) { //and every element it's inside has it in allText, in the order of the file
				theNode.allText += theText;
				});
			}
		}
	function isNameChar (ch) {
		return (/[A-Za-z0-9_:.\-À-￿]/.test (ch));
		}
	function isSpace (ch) {
		return ((ch === " ") || (ch === "\n") || (ch === "\t") || (ch === "\r"));
		}
	function readName () {
		const ixStart = ix;
		while ((ix < theLength) && isNameChar (xmltext.charAt (ix))) {
			ix++;
			}
		if (ix === ixStart) {
			fail ("it isn't well-formed XML.");
			}
		return (xmltext.substring (ixStart, ix));
		}
	function skipSpace () {
		while ((ix < theLength) && isSpace (xmltext.charAt (ix))) {
			ix++;
			}
		}
	function skipTo (theString) { //past the next theString; the end of the text when there isn't one
		const ixFound = xmltext.indexOf (theString, ix);
		const ixBefore = ix;
		ix = (ixFound === -1) ? theLength : ixFound + theString.length;
		return (xmltext.substring (ixBefore, (ixFound === -1) ? theLength : ixFound));
		}
	while (ix < theLength) {
		const ixTag = xmltext.indexOf ("<", ix);
		if (ixTag === -1) {
			addText (decodeEntities (xmltext.substr (ix), false));
			break;
			}
		if (ixTag > ix) {
			addText (decodeEntities (xmltext.substring (ix, ixTag), false));
			}
		ix = ixTag;
		if (xmltext.startsWith ("<!--", ix)) {
			ix += 4;
			skipTo ("-->");
			}
		else if (xmltext.startsWith ("<![CDATA[", ix)) {
			ix += 9;
			addText (skipTo ("]]>"));
			}
		else if (xmltext.startsWith ("<?", ix)) {
			ix += 2;
			skipTo ("?>");
			}
		else if (xmltext.startsWith ("<!", ix)) { //a DOCTYPE: skipped whole, with whatever it declares between its brackets
			var ctBrackets = 0;
			ix += 2;
			while (ix < theLength) {
				const ch = xmltext.charAt (ix++);
				if (ch === "[") {
					ctBrackets++;
					}
				else if (ch === "]") {
					ctBrackets--;
					}
				else if ((ch === ">") && (ctBrackets <= 0)) {
					break;
					}
				}
			}
		else if (xmltext.startsWith ("</", ix)) {
			ix += 2;
			const theName = readName ();
			skipSpace ();
			if (xmltext.charAt (ix) !== ">") {
				fail ("it isn't well-formed XML.");
				}
			ix++;
			if ((theStack.length === 0) || (theStack [theStack.length - 1].name !== theName)) {
				fail ("it isn't well-formed XML: </" + theName + "> closes nothing.");
				}
			theStack.pop ();
			if (theStack.length === 0) { //the root is closed; what follows isn't ours to read
				break;
				}
			}
		else {
			ix++;
			const theName = readName ();
			const ixColon = theName.indexOf (":");
			const theNode = {
				name: theName,
				prefix: (ixColon === -1) ? "" : theName.substr (0, ixColon),
				local: (ixColon === -1) ? theName : theName.substr (ixColon + 1),
				atts: Object.create (null),
				subs: [],
				text: "",
				allText: ""
				};
			var flEmpty = false;
			while (true) {
				skipSpace ();
				if (ix >= theLength) {
					fail ("it ends in the middle of a tag.");
					}
				const ch = xmltext.charAt (ix);
				if (ch === ">") {
					ix++;
					break;
					}
				if (ch === "/") {
					if (xmltext.charAt (ix + 1) !== ">") {
						fail ("it isn't well-formed XML.");
						}
					ix += 2;
					flEmpty = true;
					break;
					}
				const attName = readName ();
				skipSpace ();
				if (xmltext.charAt (ix) !== "=") {
					fail ("it isn't well-formed XML: the " + attName + " attribute has no value.");
					}
				ix++;
				skipSpace ();
				const theQuote = xmltext.charAt (ix);
				if ((theQuote !== "\"") && (theQuote !== "'")) {
					fail ("it isn't well-formed XML: the " + attName + " attribute's value isn't in quotes.");
					}
				const ixEnd = xmltext.indexOf (theQuote, ix + 1);
				if (ixEnd === -1) {
					fail ("it ends in the middle of a tag.");
					}
				theNode.atts [attName] = decodeEntities (xmltext.substring (ix + 1, ixEnd), false);
				ix = ixEnd + 1;
				}
			if (++ctNodes > maxNodes) {
				fail ("it has too many elements.");
				}
			if (theStack.length === 0) {
				if (theRoot !== undefined) {
					fail ("it isn't well-formed XML.");
					}
				theRoot = theNode;
				}
			else {
				theStack [theStack.length - 1].subs.push (theNode);
				}
			if (!flEmpty) {
				if (theStack.length >= maxDepth) {
					fail ("its elements are nested too deep.");
					}
				theStack.push (theNode);
				}
			else if (theStack.length === 0) {
				break;
				}
			}
		}
	if (theRoot === undefined) {
		fail ("it isn't XML.");
		}
	if (theStack.length > 0) {
		fail ("it isn't well-formed XML: <" + theStack [theStack.length - 1].name + "> is never closed.");
		}
	return (theRoot);
	}

function getSub (theNode, theName) { //the first element directly inside with this whole name, "title" or "source:markdown"
	return (theNode.subs.find (function (item) {
		return (item.name === theName);
		}));
	}
function getSubs (theNode, theName) {
	return (theNode.subs.filter (function (item) {
		return (item.name === theName);
		}));
	}
function getOneLine (theText) { //a title or a name: on one line, trimmed; undefined when there's nothing
	if (typeof theText !== "string") {
		return (undefined);
		}
	theText = theText.replace (/\s+/g, " ").trim ();
	return ((theText.length === 0) ? undefined : theText);
	}
function getSubText (theNode, theName) {
	const theSub = getSub (theNode, theName);
	return ((theSub === undefined) ? undefined : getOneLine (theSub.text));
	}

function getTextFromHtml (htmltext) { //the words of a piece of HTML, paragraphs apart by a blank line; no tag survives

	/*  An item's description is HTML, from anyone. We don't draw HTML
		from the network (the charter), so the description is read as
		text: script and style go with what's in them, a paragraph or a
		break becomes a line, every other tag is dropped, and the
		entities are read last, so &lt;b&gt; comes out as the five
		characters it stands for and not as a tag. What's answered is
		text, and is escaped as text when it's drawn.  */

	if (typeof htmltext !== "string") {
		return ("");
		}
	var theText = htmltext;
	theText = theText.replace (/<!--[\s\S]*?(-->|$)/g, " ");
	theText = theText.replace (/<(script|style|head|title|iframe|object|noscript|template|svg|math)\b[\s\S]*?(<\/\1\s*>|$)/gi, " ");
	theText = theText.replace (/[\r\n\t ]+/g, " "); //HTML's own white space means nothing
	theText = theText.replace (/<br\b[^>]*>/gi, "\n");
	theText = theText.replace (/<\/?(p|div|li|ul|ol|h[1-6]|blockquote|pre|table|tr|section|article|figure|figcaption|hr)\b[^>]*>/gi, "\n\n");
	theText = theText.replace (/<\/?[A-Za-z!?][^>]*>/g, "");
	theText = decodeEntities (theText, true);
	theText = theText.replace (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
	theText = theText.split ("\n").map (function (theLine) {
		return (theLine.replace (/[  ]+/g, " ").trim ());
		}).join ("\n");
	theText = theText.replace (/\n{3,}/g, "\n\n").trim ();
	return (theText);
	}

function getWebUrl (theUrl, urlBase) { //the address made whole against urlBase, when it's an http or https address; otherwise undefined
	if ((typeof theUrl !== "string") || (theUrl.trim ().length === 0)) {
		return (undefined);
		}
	try {
		const theParsed = new URL (theUrl.trim (), urlBase);
		return (((theParsed.protocol === "http:") || (theParsed.protocol === "https:")) ? theParsed.href : undefined);
		}
	catch (err) {
		return (undefined);
		}
	}
function getDate (theText) { //an ISO string, or undefined when it isn't a date
	if (typeof theText !== "string") {
		return (undefined);
		}
	const when = new Date (theText.trim ());
	return ((isNaN (when.getTime ())) ? undefined : when.toISOString ());
	}

function getRssFeed (theRoot, urlFeed) {
	const theChannel = getSub (theRoot, "channel");
	if (theChannel === undefined) {
		throw new Error ("it has no channel.");
		}
	var theItems = getSubs (theChannel, "item");
	if (theItems.length === 0) { //RSS 1.0 keeps its items beside the channel
		theItems = getSubs (theRoot, "item");
		}
	const theFeed = {
		format: "rss",
		title: getSubText (theChannel, "title"),
		link: getWebUrl (getSubText (theChannel, "link"), urlFeed),
		description: getSubText (theChannel, "description"),
		items: []
		};
	theItems.slice (0, maxItemsPerFeed).forEach (function (theNode) {
		const theGuid = getSub (theNode, "guid");
		const guidText = (theGuid === undefined) ? undefined : getOneLine (theGuid.text);
		var theLink = getWebUrl (getSubText (theNode, "link"), urlFeed);
		if ((theLink === undefined) && (guidText !== undefined) && (theGuid.atts.isPermaLink !== "false")) { //a guid is the post's address unless it says it isn't
			theLink = getWebUrl (guidText, urlFeed);
			}
		const theMarkdown = getSub (theNode, "source:markdown"); //the post as its writer wrote it, as Dave Winer's feeds carry it
		const theDescription = getSub (theNode, "description");
		const theEncoded = getSub (theNode, "content:encoded");
		var whenText = getSubText (theNode, "pubDate");
		if (whenText === undefined) {
			whenText = getSubText (theNode, "dc:date");
			}
		theFeed.items.push ({
			guid: guidText,
			title: getOneLine (getTextFromHtml (getSubText (theNode, "title"))),
			link: theLink,
			when: getDate (whenText),
			markdown: ((theMarkdown === undefined) || (theMarkdown.text.trim ().length === 0)) ? undefined : theMarkdown.text.trim (),
			text: getTextFromHtml ((theDescription !== undefined) ? theDescription.text : ((theEncoded !== undefined) ? theEncoded.text : ""))
			});
		});
	return (theFeed);
	}

function getAtomFeed (theRoot, urlFeed) {
	const thePrefix = (theRoot.prefix.length === 0) ? "" : theRoot.prefix + ":"; //the feed's own elements are named as the root is, atom:entry under atom:feed
	function getAtomText (theNode) { //a title, summary or content: text, html (as text in the XML) or xhtml (as elements); answers words
		if (theNode === undefined) {
			return ("");
			}
		const theType = (theNode.atts.type === undefined) ? "text" : theNode.atts.type.toLowerCase ();
		if (theType === "xhtml") {
			return (getTextFromHtml (theNode.allText.replace (/&/g, "&amp;").replace (/</g, "&lt;")));
			}
		if ((theType === "html") || (theType === "text/html")) {
			return (getTextFromHtml (theNode.text));
			}
		return (theNode.text.replace (/\r/g, "").replace (/[ \t]+/g, " ").replace (/\n{3,}/g, "\n\n").trim ());
		}
	function getAtomLink (theNode) { //the link that's the thing itself: rel alternate, or no rel
		var theLink;
		getSubs (theNode, thePrefix + "link").forEach (function (item) {
			const theRel = (item.atts.rel === undefined) ? "alternate" : item.atts.rel.toLowerCase ();
			if ((theLink === undefined) && (theRel === "alternate")) {
				theLink = getWebUrl (item.atts.href, urlFeed);
				}
			});
		return (theLink);
		}
	const theFeed = {
		format: "atom",
		title: getOneLine (getAtomText (getSub (theRoot, thePrefix + "title"))),
		link: getAtomLink (theRoot),
		description: getOneLine (getAtomText (getSub (theRoot, thePrefix + "subtitle"))),
		items: []
		};
	getSubs (theRoot, thePrefix + "entry").slice (0, maxItemsPerFeed).forEach (function (theNode) {
		const theSummary = getSub (theNode, thePrefix + "summary"), theContent = getSub (theNode, thePrefix + "content");
		const theMarkdown = getSub (theNode, "source:markdown");
		var whenText = getSubText (theNode, thePrefix + "published"); //when it was written, which is when it's news; updated is when it was last touched
		if (whenText === undefined) {
			whenText = getSubText (theNode, thePrefix + "updated");
			}
		var theText = getAtomText (theSummary);
		if (theText.length === 0) {
			theText = getAtomText (theContent);
			}
		theFeed.items.push ({
			guid: getSubText (theNode, thePrefix + "id"),
			title: getOneLine (getAtomText (getSub (theNode, thePrefix + "title"))),
			link: getAtomLink (theNode),
			when: getDate (whenText),
			markdown: ((theMarkdown === undefined) || (theMarkdown.text.trim ().length === 0)) ? undefined : theMarkdown.text.trim (),
			text: theText
			});
		});
	return (theFeed);
	}

function parseFeed (xmltext, urlFeed) { //{format, title, link, description, items: [{guid, title, link, when, markdown, text}]}; throws an Error whose message finishes the sentence "Can't read the feed because ..."
	const theRoot = parseXml (xmltext);
	if ((theRoot.local === "rss") || (theRoot.name === "rdf:RDF")) {
		return (getRssFeed (theRoot, urlFeed));
		}
	if (theRoot.local === "feed") {
		return (getAtomFeed (theRoot, urlFeed));
		}
	throw new Error ("it isn't an RSS or Atom feed.");
	}

function looksLikeFeed (theText) { //a quick look at the top of a file: is its first element rss, rdf:RDF or feed? The shell has the same test, for an XML file shown in a tab
	if (typeof theText !== "string") {
		return (false);
		}
	const theTop = theText.substr (0, 4000).replace (/<\?[\s\S]*?\?>/g, "").replace (/<!--[\s\S]*?-->/g, "").replace (/<!DOCTYPE[^\[>]*(\[[\s\S]*?\])?[^>]*>/gi, "");
	return (/^\s*<(rss|rdf:RDF|([A-Za-z0-9]+:)?feed)[\s>]/.test (theTop));
	}

exports.parseXml = parseXml;
exports.parseFeed = parseFeed;
exports.getTextFromHtml = getTextFromHtml;
exports.getWebUrl = getWebUrl;
exports.looksLikeFeed = looksLikeFeed;
exports.maxFeedChars = maxFeedChars;
