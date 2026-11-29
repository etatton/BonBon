const myVersion = "0.4.1", myProductName = "mdVaultRead";

/*  The MIT License (MIT)
	Copyright (c) 2026 Dave Winer

	Permission is hereby granted, free of charge, to any person obtaining a copy
	of this software and associated documentation files (the "Software"), to deal
	in the Software without restriction, including without limitation the rights
	to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
	copies of the Software, and to permit persons to whom the Software is
	furnished to do so, subject to the following conditions:

	The above copyright notice and this permission notice shall be included in all
	copies or substantial portions of the Software.

	THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
	IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
	FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
	AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
	LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
	OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
	SOFTWARE.
	*/

/*  What this is
	An Obsidian vault is a folder of Markdown files. Many people keep theirs in a public repo on GitHub.
	You give this app the GitHub address of a vault, in the url parameter.
	With the address of the vault, or a folder in it, it answers with a page that lists the files, each a link.
	With the address of a file, it answers with the file's Markdown, with the [[links]] turned into real links.
	Those links come back through this app, so the next page gets the same treatment.
	Nothing is saved. There's no database. A vault's list of files is remembered for an hour, GitHub limits how often we can ask for it.
	It's the sibling of mdFeedRead, which does this for RSS feeds.
	Written by Claude, working with Dave Winer, 11/28/26.
	*/

/*  0.4.1, 11/29/26, the rest of what Obsidian's own Help vault and kepano's vault use
	![[picture.png]] becomes a picture. ![[movie.mp4]] becomes a link to the file.
	![[Page]], ![[Page#Heading]] and ![[Page#^block]] put that page, section or paragraph here, as Obsidian does.
	![[Movies.base]] and ![[Movies.base#Favorites]] become a table. A base is a query over the notes' front matter; see "bases" below.
	A callout, > [!tip] Title, becomes a quote with its title in bold.
	%% comments %% are taken out. ==highlights== become bold. The ^block marks at the ends of paragraphs are taken out.
	A [[link]] that uses one of a page's aliases, from its front matter, finds the page.
	Aliases and bases need every note's front matter, so the first time a vault needs them we read all its notes, and remember them as long as the list of files.
	*/

const utils = require ("daveutils");
const davehttp = require ("davehttp");
const request = require ("request");
const yaml = require ("js-yaml");
const pathTool = require ("path").posix; //the paths here are a repo's, always with forward slashes

var config = {
	port: undefined, //PagePark gives us the port, in PORT
	flAllowAccessFromAnywhere: true,
	flLogToConsole: false,
	urlDefaultVault: "https://github.com/obsidianmd/obsidian-help/tree/master/en", //the vault we show when the address doesn't name one
	cacheMinutes: 60, //how long we remember a vault's list of files, and its notes
	maxNotesToRead: 1000, //aliases and bases need every note in the vault; a vault with more notes than this goes without them
	ctReadsAtOnce: 10, //how many notes we ask GitHub for at a time
	maxEmbedDepth: 4, //a page inside a page inside a page, this deep and no deeper
	userAgent: myProductName + "/" + myVersion,
	timeoutSecs: 20
	};

var theVaults = {}; //the lists of files we remember, one per repo and branch: {whenRead, thePaths, pathsByName, flTruncated, obsidianRoots, notesByRoot, theTexts}

const tokenStart = "\uE000", tokenEnd = "\uE001"; //two private use characters; they mark the place in a page where an embedded page or table goes
const pictureExtensions = [".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp", ".bmp", ".avif"];

function nowString () {
	return (new Date ().toLocaleTimeString ());
	}
function getYamlString (theString) { //a string for a line of front matter, in double quotes
	return (JSON.stringify (String (theString)));
	}
function getLinkText (theString) { //text that can sit between the brackets of a link
	return (String (theString).replace (/([\[\]])/g, "\\$1"));
	}
function getEncodedPath (thePath) { //a path for an address, each part encoded, the slashes kept
	var encodedPath = "";
	thePath.split ("/").forEach (function (thePart) {
		if (encodedPath.length > 0) {
			encodedPath += "/";
			}
		encodedPath += encodeURIComponent (thePart);
		});
	return (encodedPath);
	}
function getDecoded (theString) { //decodeURIComponent that can't throw
	try {
		return (decodeURIComponent (theString));
		}
	catch (err) {
		return (theString);
		}
	}
function isMarkdownPath (thePath) {
	const lowerPath = thePath.toLowerCase ();
	return (utils.endsWith (lowerPath, ".md") || utils.endsWith (lowerPath, ".markdown"));
	}
function getNameFromPath (thePath) { //"en/Getting started/Create a vault.md" gives "Create a vault", what Obsidian shows as the page's title
	return (pathTool.basename (thePath).replace (/\.(md|markdown)$/i, ""));
	}
function getHeadingId (theHeading) { //the id a heading gets when the Markdown is drawn, so a link can go to it
	return (utils.trimWhitespace (theHeading).toLowerCase ().replace (/[^a-z0-9 \-_]/g, "").replace (/ /g, "-"));
	}

function getPlaceFromUrl (theUrl) { //takes a GitHub address apart: {owner, repo, branch, path, kind}, kind is "folder" or "file"; undefined if it isn't one
	var urlParts;
	try {
		urlParts = new URL (theUrl);
		}
	catch (err) {
		return (undefined);
		}
	if ((urlParts.protocol !== "https:") && (urlParts.protocol !== "http:")) {
		return (undefined);
		}
	var theParts = [];
	urlParts.pathname.split ("/").forEach (function (thePart) {
		if (thePart.length > 0) {
			theParts.push (getDecoded (thePart));
			}
		});
	const theHost = urlParts.hostname.toLowerCase ();
	if ((theHost === "github.com") || (theHost === "www.github.com")) {
		if (theParts.length < 2) {
			return (undefined);
			}
		if (theParts.length === 2) { //github.com/owner/repo, the whole repo
			return ({owner: theParts [0], repo: theParts [1].replace (/\.git$/, ""), branch: "HEAD", path: "", kind: "folder"});
			}
		if ((theParts.length >= 4) && ((theParts [2] === "tree") || (theParts [2] === "blob") || (theParts [2] === "raw"))) {
			return ({owner: theParts [0], repo: theParts [1], branch: theParts [3], path: theParts.slice (4).join ("/"), kind: (theParts [2] === "tree") ? "folder" : "file"});
			}
		return (undefined);
		}
	if (theHost === "raw.githubusercontent.com") { //raw.githubusercontent.com/owner/repo/branch/path
		if (theParts.length < 4) {
			return (undefined);
			}
		return ({owner: theParts [0], repo: theParts [1], branch: theParts [2], path: theParts.slice (3).join ("/"), kind: "file"});
		}
	return (undefined);
	}
function getGitHubUrl (thePlace, thePath, kind) { //the address on GitHub of a file or folder in the same repo
	var theUrl = "https://github.com/" + encodeURIComponent (thePlace.owner) + "/" + encodeURIComponent (thePlace.repo);
	if ((thePath.length > 0) || (thePlace.branch !== "HEAD") || (kind === "file")) {
		theUrl += ((kind === "file") ? "/blob/" : "/tree/") + encodeURIComponent (thePlace.branch);
		if (thePath.length > 0) {
			theUrl += "/" + getEncodedPath (thePath);
			}
		}
	return (theUrl);
	}
function getRawUrl (thePlace, thePath) { //where GitHub gives us the file itself
	return ("https://raw.githubusercontent.com/" + encodeURIComponent (thePlace.owner) + "/" + encodeURIComponent (thePlace.repo) + "/" + encodeURIComponent (thePlace.branch) + "/" + getEncodedPath (thePath));
	}
function getOurUrl (thePlace, thePath, kind, theHeading) { //a link that comes back through us; it starts with a slash so it works wherever we're running
	var theUrl = "/?url=" + encodeURIComponent (getGitHubUrl (thePlace, thePath, kind));
	if ((theHeading !== undefined) && (theHeading.length > 0)) {
		theUrl += "#" + getHeadingId (theHeading);
		}
	return (theUrl);
	}

function httpRead (theUrl, callback) { //calls back with (err, theText)
	const theRequest = {
		url: theUrl,
		headers: {"User-Agent": config.userAgent},
		timeout: config.timeoutSecs * 1000
		};
	request (theRequest, function (err, response, body) {
		if (err) {
			callback (err);
			}
		else {
			if ((response.statusCode >= 200) && (response.statusCode <= 299)) {
				callback (undefined, body);
				}
			else {
				var message = "the answer was " + response.statusCode;
				if ((response.statusCode === 403) || (response.statusCode === 429)) {
					if (String (response.headers ["x-ratelimit-remaining"]) === "0") {
						message = "we've asked GitHub too many times this hour, try again in a while";
						}
					}
				if (response.statusCode === 404) {
					message = "GitHub says it isn't there";
					}
				callback ({message, statusCode: response.statusCode});
				}
			}
		});
	}

function getVault (thePlace, callback) { //the list of files in the repo, from GitHub or from what we remember; calls back with (err, theVault)
	const theKey = (thePlace.owner + "/" + thePlace.repo + "/" + thePlace.branch).toLowerCase ();
	const theVault = theVaults [theKey];
	if ((theVault !== undefined) && (utils.secondsSince (theVault.whenRead) < (config.cacheMinutes * 60))) {
		callback (undefined, theVault);
		}
	else {
		const urlTree = "https://api.github.com/repos/" + encodeURIComponent (thePlace.owner) + "/" + encodeURIComponent (thePlace.repo) + "/git/trees/" + encodeURIComponent (thePlace.branch) + "?recursive=1";
		httpRead (urlTree, function (err, theText) {
			if (err) {
				callback (err);
				}
			else {
				var jstruct;
				try {
					jstruct = JSON.parse (theText);
					}
				catch (err) {
					callback (err);
					return;
					}
				if (!Array.isArray (jstruct.tree)) {
					const message = "Can't list the files in " + thePlace.owner + "/" + thePlace.repo + " because GitHub's answer has no list of files in it.";
					callback ({message});
					}
				else {
					var newVault = {whenRead: new Date (), thePaths: [], pathsByName: {}, flTruncated: jstruct.truncated === true, obsidianRoots: [], notesByRoot: {}, theTexts: {}};
					jstruct.tree.forEach (function (theEntry) {
						if (theEntry.type === "blob") {
							const theName = pathTool.basename (theEntry.path).toLowerCase ();
							const ixObsidian = ("/" + theEntry.path).indexOf ("/.obsidian/"); //a folder with .obsidian in it is the top of a vault
							if (ixObsidian !== -1) {
								const theRoot = theEntry.path.substr (0, ixObsidian);
								if (newVault.obsidianRoots.indexOf (theRoot) === -1) {
									newVault.obsidianRoots.push (theRoot);
									}
								}
							newVault.thePaths.push (theEntry.path);
							if (newVault.pathsByName [theName] === undefined) {
								newVault.pathsByName [theName] = [];
								}
							newVault.pathsByName [theName].push (theEntry.path);
							}
						});
					theVaults [theKey] = newVault;
					console.log (nowString () + ": read the list of files for " + theKey + ", " + newVault.thePaths.length + " files.");
					callback (undefined, newVault);
					}
				}
			});
		}
	}

function findFile (theVault, linkPath, pagePath) { //Obsidian's rule: a link names a file anywhere in the vault, by its name or by the end of its path; with more than one match we take the one nearest the page the link is on
	var bestPath, bestScore = -1;
	const folderOfPage = pathTool.dirname (pagePath) + "/";
	function tryName (theName) {
		const lowerName = theName.toLowerCase ().replace (/^\/+/, "");
		const thePaths = theVault.pathsByName [pathTool.basename (lowerName)];
		if (thePaths !== undefined) {
			thePaths.forEach (function (thePath) {
				const lowerPath = thePath.toLowerCase ();
				if ((lowerPath === lowerName) || utils.endsWith (lowerPath, "/" + lowerName)) {
					var ctSame = 0; //how much of its path it shares with the page's folder
					while ((ctSame < folderOfPage.length) && (ctSame < thePath.length) && (folderOfPage [ctSame] === thePath [ctSame])) {
						ctSame++;
						}
					const theScore = (ctSame * 1000) - thePath.length; //nearest first, then the shortest path
					if ((bestPath === undefined) || (theScore > bestScore)) {
						bestPath = thePath;
						bestScore = theScore;
						}
					}
				});
			}
		}
	tryName (linkPath); //as written, [[picture.png]] or a name that has its extension
	if (bestPath === undefined) {
		tryName (linkPath + ".md");
		}
	return (bestPath);
	}

function getCodeLineFlags (theLines) { //for each line, true if it's in a code block or is one of the block's fence lines; a code block can be inside a quote or a list
	var theFlags = [], flInCodeBlock = false, theFence;
	theLines.forEach (function (theLine) {
		const theMatch = /^[\s>]*(`{3,}|~{3,})(.*)$/.exec (theLine);
		if (flInCodeBlock) {
			theFlags.push (true);
			if ((theMatch !== null) && (theMatch [1] [0] === theFence [0]) && (theMatch [1].length >= theFence.length) && (utils.trimWhitespace (theMatch [2]).length === 0)) {
				flInCodeBlock = false;
				}
			}
		else {
			if ((theMatch !== null) && ((theMatch [1] [0] === "~") || (theMatch [2].indexOf ("`") === -1))) { //```code``` on one line is a code span, not the start of a block
				flInCodeBlock = true;
				theFence = theMatch [1];
				theFlags.push (true);
				}
			else {
				theFlags.push (false);
				}
			}
		});
	return (theFlags);
	}
function forEachLineOutsideCode (theText, processLine) { //runs processLine on each line that isn't in a code block, and puts it all back together
	var theLines = theText.split ("\n");
	const theFlags = getCodeLineFlags (theLines);
	theLines.forEach (function (theLine, ixLine) {
		if (!theFlags [ixLine]) {
			theLines [ixLine] = processLine (theLine);
			}
		});
	return (theLines.join ("\n"));
	}
function forEachPieceOutsideCode (theText, processPiece) { //runs processPiece on the text that isn't in a code block or a code span, and puts it all back together
	return (forEachLineOutsideCode (theText, function (theLine) {
		var thePieces = theLine.split (/(``.*?``|`[^`]*`)/), newLine = ""; //the odd-numbered pieces are code spans
		thePieces.forEach (function (thePiece, ixPiece) {
			if ((ixPiece % 2) === 0) {
				newLine += processPiece (thePiece);
				}
			else {
				newLine += thePiece;
				}
			});
		return (newLine);
		}));
	}

function parseWikiInside (theInside) { //takes apart what's between the brackets: Name, Name|other words, Name#Heading, Name#^block, folder/Name
	const ixBar = theInside.search (/\\?\|/); //in a table the bar is written \|
	var theTarget = theInside, theWords;
	if (ixBar !== -1) {
		theTarget = theInside.substr (0, ixBar);
		theWords = utils.trimWhitespace (theInside.substr (ixBar).replace (/^\\?\|/, ""));
		}
	var theName = theTarget, theFragment;
	const ixPound = theTarget.indexOf ("#");
	if (ixPound !== -1) {
		theName = theTarget.substr (0, ixPound);
		theFragment = utils.trimWhitespace (theTarget.substr (ixPound + 1));
		}
	return ({theTarget: utils.trimWhitespace (theTarget), theName: utils.trimWhitespace (theName), theFragment, theWords});
	}
function getWikiRefs (theText) { //every [[link]] and ![[embed]] in the text, taken apart
	var theRefs = [];
	forEachPieceOutsideCode (theText, function (thePiece) {
		thePiece.replace (/(!?)\[\[([^\[\]]+)\]\]/g, function (theMatch, theBang, theInside) {
			var theRef = parseWikiInside (theInside);
			theRef.flEmbed = theBang === "!";
			theRefs.push (theRef);
			return (theMatch);
			});
		return (thePiece);
		});
	return (theRefs);
	}
function findTarget (theVault, theNotes, linkPath, pagePath) { //the file a link names: by its name, and when we have the vault's notes, by one of its aliases
	var thePath = findFile (theVault, linkPath, pagePath);
	if ((thePath === undefined) && (theNotes !== undefined)) {
		thePath = theNotes.pathsByAlias [utils.trimWhitespace (linkPath).toLowerCase ()];
		}
	return (thePath);
	}

function removeComments (theText) { //%% a comment %%, on one line or over several; Obsidian doesn't show them
	var flInComment = false;
	const newText = forEachLineOutsideCode (theText, function (theLine) {
		if (!flInComment && (theLine.indexOf ("%%") === -1)) {
			return (theLine);
			}
		var thePieces = theLine.split (/(``.*?``|`[^`]*`)/), newLine = "";
		thePieces.forEach (function (thePiece, ixPiece) {
			if ((ixPiece % 2) === 1) { //a code span
				if (!flInComment) {
					newLine += thePiece;
					}
				}
			else {
				var ixStart = 0, flDone = false;
				while (!flDone) {
					const ixMark = thePiece.indexOf ("%%", ixStart);
					if (ixMark === -1) {
						if (!flInComment) {
							newLine += thePiece.substr (ixStart);
							}
						flDone = true;
						}
					else {
						if (!flInComment) {
							newLine += thePiece.substring (ixStart, ixMark);
							}
						flInComment = !flInComment;
						ixStart = ixMark + 2;
						}
					}
				}
			});
		return (newLine);
		});
	if (flInComment) { //a %% that never closes; it wasn't a comment, leave the page as it was
		return (theText);
		}
	else {
		return (newText);
		}
	}
function getCalloutName (theType) { //"tip" gives "Tip", what Obsidian shows when a callout has no title of its own
	const lowerType = utils.trimWhitespace (theType.split ("|") [0]).toLowerCase ();
	if (lowerType === "faq") {
		return ("FAQ");
		}
	if (lowerType === "tldr") {
		return ("TL;DR");
		}
	return (lowerType.substr (0, 1).toUpperCase () + lowerType.substr (1));
	}
function fixCalloutLine (theLine) { //> [!tip] Title, the first line of a callout, becomes the title in bold, in the quote
	const theMatch = /^(\s*(?:>\s*)+)\[!([^\]]+)\][+-]?[ \t]*(.*)$/.exec (theLine);
	if (theMatch === null) {
		return (theLine);
		}
	else {
		var theTitle = utils.trimWhitespace (theMatch [3]);
		if (theTitle.length === 0) {
			theTitle = getCalloutName (theMatch [2]);
			}
		if (theTitle.indexOf ("**") === -1) {
			theTitle = "**" + theTitle + "**";
			}
		return (theMatch [1] + theTitle + "\n" + theMatch [1].replace (/\s+$/, "")); //the line after it, a bare >, keeps the title a paragraph of its own
		}
	}
function fixPictureSizes (theText) { //![300](address) and ![words|300](address): in Obsidian the number is the picture's width, which Markdown has no way to say
	return (theText.replace (/!\[([^\]]*)\]\(/g, function (theMatch, theAlt) {
		if (/^\d+(x\d+)?$/.test (theAlt)) {
			return ("![](");
			}
		return ("![" + theAlt.replace (/\\?\|\d+(x\d+)?$/, "") + "](");
		}));
	}
function getHeadingKey (theHeading) { //two headings are the same if their letters and numbers are
	return (utils.trimWhitespace (theHeading.toLowerCase ().replace (/[^\p{L}\p{N}]+/gu, " ")));
	}
function getSection (theBody, theFragment) { //the part of a page an embed asks for: a heading and everything under it, or the paragraph marked ^block; undefined if it isn't there
	const theLines = theBody.split ("\n");
	const theFlags = getCodeLineFlags (theLines);
	var ixFirst, ixLast;
	if (utils.beginsWith (theFragment, "^")) {
		const theMark = theFragment.toLowerCase ();
		var ixMark;
		theLines.forEach (function (theLine, ixLine) {
			if ((ixMark === undefined) && !theFlags [ixLine]) {
				const theMatch = /(^|\s)(\^[A-Za-z0-9-]+)\s*$/.exec (theLine);
				if ((theMatch !== null) && (theMatch [2].toLowerCase () === theMark)) {
					ixMark = ixLine;
					}
				}
			});
		if (ixMark === undefined) {
			return (undefined);
			}
		function isBlank (ixLine) {
			return (utils.trimWhitespace (theLines [ixLine]).length === 0);
			}
		if (utils.trimWhitespace (theLines [ixMark]).toLowerCase () === theMark) { //the mark is on a line of its own; it's for the block above it, a list, a quote or a table
			ixLast = ixMark - 1;
			while ((ixLast >= 0) && isBlank (ixLast)) {
				ixLast--;
				}
			if (ixLast < 0) {
				return (undefined);
				}
			ixFirst = ixLast;
			while ((ixFirst > 0) && !isBlank (ixFirst - 1)) {
				ixFirst--;
				}
			}
		else {
			const theItemMatch = /^(\s*)([-*+]|\d+[.)])\s/.exec (theLines [ixMark]);
			if (theItemMatch !== null) { //an item in a list, with whatever is indented under it
				ixFirst = ixMark;
				ixLast = ixMark;
				while (((ixLast + 1) < theLines.length) && !isBlank (ixLast + 1) && (/^\s*/.exec (theLines [ixLast + 1]) [0].length > theItemMatch [1].length)) {
					ixLast++;
					}
				}
			else { //a paragraph
				ixFirst = ixMark;
				ixLast = ixMark;
				while ((ixFirst > 0) && !isBlank (ixFirst - 1)) {
					ixFirst--;
					}
				}
			}
		}
	else {
		const theParts = theFragment.split ("#"); //Page#Heading#Subheading, the last one is the one meant
		const theKey = getHeadingKey (theParts [theParts.length - 1]);
		var theLevel;
		theLines.forEach (function (theLine, ixLine) {
			if (!theFlags [ixLine] && (ixLast === undefined)) {
				const theMatch = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec (theLine);
				if (theMatch !== null) {
					if (ixFirst === undefined) {
						if (getHeadingKey (theMatch [2]) === theKey) {
							ixFirst = ixLine;
							theLevel = theMatch [1].length;
							}
						}
					else {
						if (theMatch [1].length <= theLevel) { //the next heading at its level or above ends the section
							ixLast = ixLine - 1;
							}
						}
					}
				}
			});
		if (ixFirst === undefined) {
			return (undefined);
			}
		if (ixLast === undefined) {
			ixLast = theLines.length - 1;
			}
		}
	return (utils.trimWhitespace (theLines.slice (ixFirst, ixLast + 1).join ("\n")));
	}

function fixRelativeLinks (theText, thePlace, theVault) { //a page is served from our address, not its place in the repo, so its relative links and pictures have to be made whole
	const folderOfPage = pathTool.dirname (thePlace.path);
	return (theText.replace (/(!?)\[([^\]]*)\]\(([^)\s]+)((?:\s+"[^"]*")?)\)/g, function (theMatch, theBang, theLinkText, theHref, theTitle) {
		if (/^([a-z][a-z0-9+.\-]*:|\/|#)/i.test (theHref)) { //already whole: has a scheme, starts at the root, or points within the page
			return (theMatch);
			}
		var theHeading, hrefPath = theHref;
		const ixPound = theHref.indexOf ("#");
		if (ixPound !== -1) {
			theHeading = getDecoded (theHref.substr (ixPound + 1));
			hrefPath = theHref.substr (0, ixPound);
			}
		var thePath = pathTool.normalize (pathTool.join (folderOfPage, getDecoded (hrefPath)));
		if (utils.beginsWith (thePath, "../")) { //it points outside the repo
			return (theMatch);
			}
		if (theVault.pathsByName [pathTool.basename (thePath).toLowerCase ()] === undefined) { //not where it says; look for it the way a [[link]] is looked for
			const foundPath = findFile (theVault, getDecoded (hrefPath), thePlace.path);
			if (foundPath !== undefined) {
				thePath = foundPath;
				}
			}
		var newHref;
		if ((theBang === "!") || !isMarkdownPath (thePath)) {
			newHref = getRawUrl (thePlace, thePath);
			}
		else {
			newHref = getOurUrl (thePlace, thePath, "file", theHeading);
			}
		return (theBang + "[" + theLinkText + "](" + newHref + theTitle + ")");
		}));
	}
function getEmbedMarkdown (theRef, thePlace, theVault, theNotes, embedResults) { //![[picture.png]], ![[Page#Heading]], ![[Movies.base]]: something placed inside this page
	const theWords = getLinkText ((theRef.theWords === undefined) ? theRef.theTarget.replace (/#\^?/g, " > ").replace (/^ > /, "") : theRef.theWords);
	const thePath = (theRef.theName.length === 0) ? thePlace.path : findTarget (theVault, theNotes, theRef.theName, thePlace.path);
	if (thePath === undefined) { //it isn't in the vault; we show the words
		return (theWords);
		}
	const theExtension = pathTool.extname (thePath).toLowerCase ();
	if (pictureExtensions.indexOf (theExtension) !== -1) {
		var theAlt = theRef.theWords;
		if ((theAlt === undefined) || /^\d+(x\d+)?$/.test (theAlt)) { //![[picture.png|300]] is the picture's width, which Markdown has no way to say
			theAlt = pathTool.basename (thePath, pathTool.extname (thePath));
			}
		return ("![" + getLinkText (theAlt) + "](" + getRawUrl (thePlace, thePath) + ")");
		}
	const theResult = embedResults.byTarget [theRef.theTarget.toLowerCase ()];
	if (theResult !== undefined) { //a page, a part of one, or a table; it goes in after everything else is done, so nothing here works on it twice
		embedResults.theTexts.push (theResult);
		return (tokenStart + (embedResults.theTexts.length - 1) + tokenEnd);
		}
	if (isMarkdownPath (thePath)) { //we couldn't put it here, link to it
		var theHeading = theRef.theFragment;
		if ((theHeading !== undefined) && utils.beginsWith (theHeading, "^")) {
			theHeading = undefined;
			}
		return ("[" + theWords + "](" + getOurUrl (thePlace, thePath, "file", theHeading) + ")");
		}
	if (theExtension === ".base") {
		return ("[" + getLinkText (pathTool.basename (thePath)) + "](" + getGitHubUrl (thePlace, thePath, "file") + ")");
		}
	return ("[" + getLinkText (pathTool.basename (thePath)) + "](" + getRawUrl (thePlace, thePath) + ")"); //a movie, a sound, a PDF
	}
function fixWikiLinks (theText, thePlace, theVault, theNotes, embedResults) { //[[Name]], [[Name|other words]], [[Name#Heading]], [[folder/Name]], and the same with a ! in front
	return (theText.replace (/(!?)\[\[([^\[\]]+)\]\]/g, function (theMatch, theBang, theInside) {
		const theRef = parseWikiInside (theInside);
		if (theBang === "!") {
			return (getEmbedMarkdown (theRef, thePlace, theVault, theNotes, embedResults));
			}
		var theHeading = theRef.theFragment;
		if (theHeading !== undefined) {
			if (utils.beginsWith (theHeading, "^")) { //a link to a block, which we can't point at; go to the page
				theHeading = undefined;
				}
			else {
				const theParts = theHeading.split ("#");
				theHeading = theParts [theParts.length - 1];
				}
			}
		var theWords = theRef.theWords;
		if (theWords === undefined) {
			theWords = theRef.theTarget.replace (/#\^?/g, " > ").replace (/^ > /, "");
			}
		theWords = getLinkText (theWords);
		if (theRef.theName.length === 0) { //[[#Heading]], a heading on this page
			if (theHeading === undefined) {
				return (theWords);
				}
			else {
				return ("[" + theWords + "](#" + getHeadingId (theHeading) + ")");
				}
			}
		const thePath = findTarget (theVault, theNotes, theRef.theName, thePlace.path);
		if (thePath === undefined) { //Obsidian lets you link to a page that hasn't been written; we show the words
			return (theWords);
			}
		else {
			if (isMarkdownPath (thePath)) {
				return ("[" + theWords + "](" + getOurUrl (thePlace, thePath, "file", theHeading) + ")");
				}
			else {
				return ("[" + theWords + "](" + getRawUrl (thePlace, thePath) + ")");
				}
			}
		}));
	}
function putEmbedsIn (theText, theTexts) { //puts each embedded page or table where its mark is
	if (theTexts.length === 0) {
		return (theText);
		}
	var theLines = theText.split ("\n");
	const wholeLinePattern = new RegExp ("^([\\s>]*)" + tokenStart + "(\\d+)" + tokenEnd + "\\s*$");
	const tokenPattern = new RegExp (tokenStart + "(\\d+)" + tokenEnd, "g");
	theLines.forEach (function (theLine, ixLine) {
		if (theLine.indexOf (tokenStart) !== -1) {
			const theMatch = wholeLinePattern.exec (theLine);
			if (theMatch === null) { //in the middle of a line
				theLines [ixLine] = theLine.replace (tokenPattern, function (theToken, ixText) {
					return (utils.trimWhitespace (theTexts [Number (ixText)]));
					});
				}
			else { //alone on its line, maybe in a quote or a list; every line of what goes in gets the same start
				const theStart = theMatch [1], bareStart = theMatch [1].replace (/\s+$/, "");
				var newLines = bareStart;
				theTexts [Number (theMatch [2])].split ("\n").forEach (function (embeddedLine) {
					newLines += "\n" + ((embeddedLine.length === 0) ? bareStart : theStart + embeddedLine);
					});
				theLines [ixLine] = newLines + "\n" + bareStart;
				}
			}
		});
	return (theLines.join ("\n"));
	}
function fixWikiLinksWithCode (theText, thePlace, theVault, theNotes, embedResults) { //[[Functions#hasTag|`hasTag`]], a link with a code span inside it; the pass that skips code spans would see it in pieces, so these go first
	return (forEachLineOutsideCode (theText, function (theLine) {
		if ((theLine.indexOf ("`") === -1) || (theLine.indexOf ("[[") === -1)) {
			return (theLine);
			}
		var theSpans = [], theMatch;
		const spanPattern = /``.*?``|`[^`]*`/g;
		while ((theMatch = spanPattern.exec (theLine)) !== null) {
			theSpans.push ({ixStart: theMatch.index, ixEnd: theMatch.index + theMatch [0].length});
			}
		return (theLine.replace (/!?\[\[[^\[\]]*`[^\[\]]*\]\]/g, function (theLink, ixLink) {
			var flInSpan = false;
			theSpans.forEach (function (theSpan) {
				if ((ixLink > theSpan.ixStart) && (ixLink < theSpan.ixEnd)) { //the [[ is itself in a code span, it's an example, not a link
					flInSpan = true;
					}
				});
			if (flInSpan) {
				return (theLink);
				}
			else {
				return (fixWikiLinks (theLink, thePlace, theVault, theNotes, embedResults));
				}
			}));
		}));
	}
function processText (theBody, thePlace, theVault, theNotes, embedResults) { //everything we do to a page's text once we have what goes inside it
	theBody = fixWikiLinksWithCode (theBody, thePlace, theVault, theNotes, embedResults);
	theBody = forEachPieceOutsideCode (theBody, function (thePiece) {
		thePiece = fixPictureSizes (thePiece);
		thePiece = fixRelativeLinks (thePiece, thePlace, theVault);
		thePiece = fixWikiLinks (thePiece, thePlace, theVault, theNotes, embedResults);
		thePiece = thePiece.replace (/==([^=\n]+)==/g, "**$1**"); //a highlight
		return (thePiece);
		});
	theBody = forEachLineOutsideCode (theBody, function (theLine) {
		return (fixCalloutLine (theLine.replace (/(^|\s)\^[A-Za-z0-9-]+\s*$/, ""))); //the ^block mark at the end of a paragraph is there for links to find, not for readers
		});
	return (putEmbedsIn (theBody, embedResults.theTexts));
	}

//the vault's notes; aliases and bases need the front matter of every note in the vault

function isHiddenPath (thePath) { //.obsidian, .github and the like
	var flHidden = false;
	thePath.split ("/").forEach (function (thePart) {
		if (utils.beginsWith (thePart, ".")) {
			flHidden = true;
			}
		});
	return (flHidden);
	}
function getVaultRoot (theVault, pagePath) { //the folder that's the top of the vault the page is in: the nearest folder above it with .obsidian in it; when there's none, the whole repo if it's small, else the page's top folder
	var theRoot;
	theVault.obsidianRoots.forEach (function (obsidianRoot) {
		if ((obsidianRoot.length === 0) || utils.beginsWith (pagePath, obsidianRoot + "/")) {
			if ((theRoot === undefined) || (obsidianRoot.length > theRoot.length)) {
				theRoot = obsidianRoot;
				}
			}
		});
	if (theRoot === undefined) {
		var ctNotes = 0;
		theVault.thePaths.forEach (function (thePath) {
			if (isMarkdownPath (thePath) && !isHiddenPath (thePath)) {
				ctNotes++;
				}
			});
		const ixSlash = pagePath.indexOf ("/");
		if ((ctNotes <= config.maxNotesToRead) || (ixSlash === -1)) {
			theRoot = "";
			}
		else {
			theRoot = pagePath.substr (0, ixSlash);
			}
		}
	return (theRoot);
	}
function makeLink (theInside, fromPath) { //a link as a value, the kind a base's filter can ask about
	const theRef = parseWikiInside (theInside);
	return ({kind: "link", target: theRef.theName, words: theRef.theWords, fromPath});
	}
function isUnquotedLink (theValue) { //artist: [[Paul Chambers]] without quotes is, to YAML, a list in a list
	return (Array.isArray (theValue) && (theValue.length === 1) && Array.isArray (theValue [0]) && (theValue [0].length === 1) && (typeof theValue [0] [0] === "string"));
	}
function getPropertyValue (theValue, theFile) { //a value from front matter, its "[[links]]" made into links
	if ((theValue === null) || (theValue === undefined)) {
		return (undefined);
		}
	if (isUnquotedLink (theValue)) {
		const theLink = makeLink (theValue [0] [0], theFile.path);
		theFile.links.push (theLink);
		return (theLink);
		}
	if (typeof theValue === "string") {
		const theMatch = /^\s*\[\[([^\[\]]+)\]\]\s*$/.exec (theValue);
		if (theMatch === null) {
			return (theValue);
			}
		else {
			const theLink = makeLink (theMatch [1], theFile.path);
			theFile.links.push (theLink);
			return (theLink);
			}
		}
	if (Array.isArray (theValue)) {
		var theList = [];
		theValue.forEach (function (theItem) {
			const itemValue = getPropertyValue (theItem, theFile);
			if (itemValue !== undefined) {
				theList.push (itemValue);
				}
			});
		return (theList);
		}
	return (theValue);
	}
function readNoteText (theFile, theNotes, theText) { //fills in a note's record from its text: front matter, aliases, tags, links
	theText = String (theText).replace (/\r\n/g, "\n");
	theFile.text = theText;
	var theBody = theText;
	const theMatch = /^---\n([\s\S]*?)\n---[ \t]*(\n|$)/.exec (theText);
	if (theMatch !== null) {
		theBody = theText.substr (theMatch [0].length);
		var jstruct;
		try {
			jstruct = yaml.load (theMatch [1]);
			}
		catch (err) { //a template's front matter, {{date}} and the like, isn't YAML
			}
		if ((typeof jstruct === "object") && (jstruct !== null) && !Array.isArray (jstruct)) {
			for (var x in jstruct) {
				theFile.properties [x] = getPropertyValue (jstruct [x], theFile);
				}
			}
		}
	function addTag (theTag) {
		theTag = utils.trimWhitespace (String (theTag)).replace (/^#/, "");
		if ((theTag.length > 0) && (theFile.tags.indexOf (theTag) === -1)) {
			theFile.tags.push (theTag);
			}
		}
	function addAlias (theAlias) {
		const lowerAlias = utils.trimWhitespace (String (theAlias)).toLowerCase ();
		if ((lowerAlias.length > 0) && (theNotes.pathsByAlias [lowerAlias] === undefined)) {
			theNotes.pathsByAlias [lowerAlias] = theFile.path;
			}
		}
	function forEachOf (theValue, splitPattern, processItem) { //the value can be a list, or one string with several in it
		if (Array.isArray (theValue)) {
			theValue.forEach (processItem);
			}
		else {
			if (typeof theValue === "string") {
				theValue.split (splitPattern).forEach (processItem);
				}
			}
		}
	forEachOf (theFile.properties.tags, /[,\s]+/, addTag);
	forEachOf (theFile.properties.tag, /[,\s]+/, addTag);
	forEachOf (theFile.properties.aliases, /,/, addAlias);
	forEachOf (theFile.properties.alias, /,/, addAlias);
	forEachPieceOutsideCode (theBody, function (thePiece) {
		thePiece.replace (/(^|\s)#([\p{L}\p{N}_\/-]*[\p{L}_\/-][\p{L}\p{N}_\/-]*)/gu, function (theMatch, theStart, theTag) {
			addTag (theTag);
			return (theMatch);
			});
		thePiece.replace (/(!?)\[\[([^\[\]]+)\]\]/g, function (theMatch, theBang, theInside) {
			const theLink = makeLink (theInside, theFile.path);
			theFile.links.push (theLink);
			if (theBang === "!") {
				theFile.embeds.push (theLink);
				}
			return (theMatch);
			});
		return (thePiece);
		});
	}
function getLinkPath (theLink, theVault, theNotes) { //the file a link value points to, looked up once
	if (!theLink.flLookedUp) {
		theLink.path = (theLink.target.length === 0) ? theLink.fromPath : findTarget (theVault, theNotes, theLink.target, theLink.fromPath);
		theLink.flLookedUp = true;
		}
	return (theLink.path);
	}
function readNotes (thePlace, theVault, theNotes, callback) { //reads every note under the vault's top folder, ctReadsAtOnce at a time
	const thePrefix = (theNotes.theRoot.length === 0) ? "" : theNotes.theRoot + "/";
	var theQueue = [];
	theVault.thePaths.forEach (function (thePath) {
		if (utils.beginsWith (thePath, thePrefix) && !isHiddenPath (thePath.substr (thePrefix.length))) {
			const flNote = isMarkdownPath (thePath);
			const theExtension = pathTool.extname (thePath).replace (/^\./, "").toLowerCase ();
			const theFile = {
				kind: "file",
				path: thePath,
				name: flNote ? getNameFromPath (thePath) : pathTool.basename (thePath),
				ext: theExtension,
				folder: (pathTool.dirname (thePath) === ".") ? "" : pathTool.dirname (thePath),
				flNote,
				text: "",
				properties: {},
				tags: [],
				links: [],
				embeds: [],
				backlinks: []
				};
			theNotes.theFiles.push (theFile);
			theNotes.filesByPath [thePath] = theFile;
			if (flNote) {
				theQueue.push (theFile);
				}
			}
		});
	if (theQueue.length > config.maxNotesToRead) {
		console.log (nowString () + ": not reading the notes under \"" + theNotes.theRoot + "\" in " + thePlace.owner + "/" + thePlace.repo + ", there are " + theQueue.length + ".");
		theNotes.flTooBig = true;
		theNotes.theFiles = [];
		theNotes.filesByPath = {};
		callback ();
		return;
		}
	const ctNotes = theQueue.length, whenStart = new Date ();
	var ctRunning = 0, ctErrors = 0, flCalledBack = false;
	function finish () {
		theNotes.theFiles.forEach (function (theFile) { //who links to whom
			theFile.links.forEach (function (theLink) {
				const linkedFile = theNotes.filesByPath [getLinkPath (theLink, theVault, theNotes)];
				if ((linkedFile !== undefined) && (linkedFile !== theFile) && (linkedFile.backlinks.indexOf (theFile) === -1)) {
					linkedFile.backlinks.push (theFile);
					}
				});
			});
		console.log (nowString () + ": read " + ctNotes + " notes under \"" + theNotes.theRoot + "\" in " + thePlace.owner + "/" + thePlace.repo + ", " + utils.secondsSince (whenStart) + " secs, " + ctErrors + " errors.");
		callback ();
		}
	function readNext () {
		if ((theQueue.length === 0) && (ctRunning === 0)) {
			if (!flCalledBack) {
				flCalledBack = true;
				finish ();
				}
			}
		else {
			while ((theQueue.length > 0) && (ctRunning < config.ctReadsAtOnce)) {
				const theFile = theQueue.shift ();
				ctRunning++;
				httpRead (getRawUrl (thePlace, theFile.path), function (err, theText) {
					ctRunning--;
					if (err) {
						ctErrors++;
						}
					else {
						readNoteText (theFile, theNotes, theText);
						}
					readNext ();
					});
				}
			}
		}
	readNext ();
	}
function getNotes (thePlace, theVault, pagePath, callback) { //every file in the page's vault, the notes with their front matter, links and tags; calls back with (theNotes), undefined when the vault has too many notes to read
	const theRoot = getVaultRoot (theVault, pagePath);
	var theNotes = theVault.notesByRoot [theRoot];
	function callBackWith (theCallback) {
		theCallback (theNotes.flTooBig ? undefined : theNotes);
		}
	if (theNotes === undefined) {
		theNotes = {theRoot, flReady: false, flTooBig: false, theCallbacks: [callback], theFiles: [], filesByPath: {}, pathsByAlias: {}};
		theVault.notesByRoot [theRoot] = theNotes;
		readNotes (thePlace, theVault, theNotes, function () {
			const theCallbacks = theNotes.theCallbacks;
			theNotes.flReady = true;
			theNotes.theCallbacks = [];
			theCallbacks.forEach (callBackWith);
			});
		}
	else {
		if (theNotes.flReady) {
			callBackWith (callback);
			}
		else { //someone else asked first and the reading isn't done; wait with them
			theNotes.theCallbacks.push (callback);
			}
		}
	}
function getFileText (thePlace, theVault, theNotes, thePath, callback) { //the text of another file in the vault, from the notes we've read, from what we remember, or from GitHub; calls back with (err, theText)
	if ((theNotes !== undefined) && (theNotes.filesByPath [thePath] !== undefined) && theNotes.filesByPath [thePath].flNote && (theNotes.filesByPath [thePath].text.length > 0)) {
		callback (undefined, theNotes.filesByPath [thePath].text);
		}
	else {
		if (theVault.theTexts [thePath] !== undefined) {
			callback (undefined, theVault.theTexts [thePath]);
			}
		else {
			httpRead (getRawUrl (thePlace, thePath), function (err, theText) {
				if (err) {
					callback (err);
					}
				else {
					theVault.theTexts [thePath] = String (theText);
					callback (undefined, theVault.theTexts [thePath]);
					}
				});
			}
		}
	}

/*  bases
	A .base file is a query, in YAML: filters that say which of the vault's files are in it, formulas, the names of the columns, and one or more views.
	A filter or a formula is an expression in a small language of Obsidian's: categories.contains(link("Movies")), rating > 6, list(genre).contains(this).
	We read the expression into a tree (parseExpression) and work it out for each file (evalNode).
	The values: a string, a number, true or false, a date, a list, a link, a file, a length of time, and undefined for nothing.
	"this" is the page the base is embedded in.
	What's here is what kepano's vault uses and what's near it, not all of Obsidian's functions. An expression we can't work out leaves its file out, and the table says so below it.
	*/

var theExpressions = {}; //the trees we've made, by the expression's text

function getExpressionTokens (theSource) { //breaks an expression into its words, numbers, strings and marks
	var theTokens = [], ixChar = 0;
	const twoCharMarks = ["==", "!=", ">=", "<=", "&&", "||"];
	while (ixChar < theSource.length) {
		const theChar = theSource [ixChar];
		if (/\s/.test (theChar)) {
			ixChar++;
			}
		else {
			if ((theChar === "\"") || (theChar === "'")) {
				var theString = "", ixEnd = ixChar + 1;
				while ((ixEnd < theSource.length) && (theSource [ixEnd] !== theChar)) {
					if ((theSource [ixEnd] === "\\") && ((ixEnd + 1) < theSource.length)) {
						ixEnd++;
						}
					theString += theSource [ixEnd];
					ixEnd++;
					}
				if (ixEnd >= theSource.length) {
					throw ({message: "a string in it has no closing quote"});
					}
				theTokens.push ({type: "string", value: theString});
				ixChar = ixEnd + 1;
				}
			else {
				const restOfSource = theSource.substr (ixChar);
				const numberMatch = /^\d+(\.\d+)?/.exec (restOfSource);
				const nameMatch = /^[\p{L}_$][\p{L}\p{N}_$]*/u.exec (restOfSource);
				if (numberMatch !== null) {
					theTokens.push ({type: "number", value: Number (numberMatch [0])});
					ixChar += numberMatch [0].length;
					}
				else {
					if (nameMatch !== null) {
						theTokens.push ({type: "name", value: nameMatch [0]});
						ixChar += nameMatch [0].length;
						}
					else {
						if (twoCharMarks.indexOf (restOfSource.substr (0, 2)) !== -1) {
							theTokens.push ({type: "mark", value: restOfSource.substr (0, 2)});
							ixChar += 2;
							}
						else {
							if ("()[],.!<>+-*/%".indexOf (theChar) !== -1) {
								theTokens.push ({type: "mark", value: theChar});
								ixChar++;
								}
							else {
								throw ({message: "it has a " + theChar + " where we don't expect one"});
								}
							}
						}
					}
				}
			}
		}
	return (theTokens);
	}
function parseExpression (theSource) { //the expression as a tree; throws {message} if it can't be read
	const theTokens = getExpressionTokens (theSource);
	var ixToken = 0;
	function isMark (theMark) {
		return ((ixToken < theTokens.length) && (theTokens [ixToken].type === "mark") && (theTokens [ixToken].value === theMark));
		}
	function expectMark (theMark) {
		if (isMark (theMark)) {
			ixToken++;
			}
		else {
			throw ({message: "it needs a " + theMark + " that isn't there"});
			}
		}
	function parseArgs () { //after the (, up to and including the )
		var theArgs = [];
		if (isMark (")")) {
			ixToken++;
			}
		else {
			var flDone = false;
			while (!flDone) {
				theArgs.push (parseOr ());
				if (isMark (",")) {
					ixToken++;
					}
				else {
					expectMark (")");
					flDone = true;
					}
				}
			}
		return (theArgs);
		}
	function parsePrimary () {
		if (ixToken >= theTokens.length) {
			throw ({message: "it ends before it's finished"});
			}
		const theToken = theTokens [ixToken];
		ixToken++;
		if ((theToken.type === "string") || (theToken.type === "number")) {
			return ({type: "literal", value: theToken.value});
			}
		if (theToken.type === "name") {
			if (theToken.value === "true") {
				return ({type: "literal", value: true});
				}
			if (theToken.value === "false") {
				return ({type: "literal", value: false});
				}
			if (theToken.value === "null") {
				return ({type: "literal", value: undefined});
				}
			return ({type: "name", name: theToken.value});
			}
		if (theToken.value === "(") {
			const theNode = parseOr ();
			expectMark (")");
			return (theNode);
			}
		if (theToken.value === "[") { //a list written out
			var theItems = [];
			if (isMark ("]")) {
				ixToken++;
				}
			else {
				var flDone = false;
				while (!flDone) {
					theItems.push (parseOr ());
					if (isMark (",")) {
						ixToken++;
						}
					else {
						expectMark ("]");
						flDone = true;
						}
					}
				}
			return ({type: "list", theItems});
			}
		throw ({message: "it has a " + theToken.value + " where we don't expect one"});
		}
	function parsePostfix () { //file.name, file.hasLink (this), list [0]
		var theNode = parsePrimary (), flDone = false;
		while (!flDone) {
			if (isMark (".")) {
				ixToken++;
				if ((ixToken >= theTokens.length) || (theTokens [ixToken].type !== "name")) {
					throw ({message: "there's no name after a dot"});
					}
				theNode = {type: "member", theObject: theNode, name: theTokens [ixToken].value};
				ixToken++;
				}
			else {
				if (isMark ("(")) {
					ixToken++;
					theNode = {type: "call", theCallee: theNode, theArgs: parseArgs ()};
					}
				else {
					if (isMark ("[")) {
						ixToken++;
						const theIndex = parseOr ();
						expectMark ("]");
						theNode = {type: "index", theObject: theNode, theIndex};
						}
					else {
						flDone = true;
						}
					}
				}
			}
		return (theNode);
		}
	function parseUnary () {
		if (isMark ("!") || isMark ("-")) {
			const theOp = theTokens [ixToken].value;
			ixToken++;
			return ({type: "unary", op: theOp, theOperand: parseUnary ()});
			}
		return (parsePostfix ());
		}
	function parseBinary (theMarks, parseNext) { //one level of a + b - c, the marks all bind the same
		var theNode = parseNext ();
		while ((ixToken < theTokens.length) && (theTokens [ixToken].type === "mark") && (theMarks.indexOf (theTokens [ixToken].value) !== -1)) {
			const theOp = theTokens [ixToken].value;
			ixToken++;
			theNode = {type: "binary", op: theOp, left: theNode, right: parseNext ()};
			}
		return (theNode);
		}
	function parseTimes () {
		return (parseBinary (["*", "/", "%"], parseUnary));
		}
	function parsePlus () {
		return (parseBinary (["+", "-"], parseTimes));
		}
	function parseCompare () {
		return (parseBinary (["==", "!=", ">=", "<=", ">", "<"], parsePlus));
		}
	function parseAnd () {
		return (parseBinary (["&&"], parseCompare));
		}
	function parseOr () {
		return (parseBinary (["||"], parseAnd));
		}
	const theTree = parseOr ();
	if (ixToken < theTokens.length) {
		throw ({message: "there's more after its end, starting at " + theTokens [ixToken].value});
		}
	return (theTree);
	}

function isLink (theValue) {
	return ((typeof theValue === "object") && (theValue !== null) && (theValue.kind === "link"));
	}
function isFile (theValue) {
	return ((typeof theValue === "object") && (theValue !== null) && (theValue.kind === "file"));
	}
function isDuration (theValue) {
	return ((typeof theValue === "object") && (theValue !== null) && (theValue.kind === "duration"));
	}
function isDate (theValue) {
	return (theValue instanceof Date);
	}
function isEmptyValue (theValue) {
	if ((theValue === undefined) || (theValue === null)) {
		return (true);
		}
	if ((typeof theValue === "string") || Array.isArray (theValue)) {
		return (theValue.length === 0);
		}
	return (false);
	}
function isTruthy (theValue) {
	if (isEmptyValue (theValue) || (theValue === false) || (theValue === 0)) {
		return (false);
		}
	if ((typeof theValue === "number") && isNaN (theValue)) {
		return (false);
		}
	return (true);
	}
function getDateString (theDate) { //2023-09-12, with the time when there is one; front matter dates have no time zone, so we show them as written
	if (isNaN (theDate.getTime ())) {
		return ("");
		}
	const isoString = theDate.toISOString ();
	if (utils.endsWith (isoString, "T00:00:00.000Z")) {
		return (isoString.substr (0, 10));
		}
	else {
		return (isoString.substr (0, 10) + " " + isoString.substr (11, 5));
		}
	}
function getDuration (theValue) { //"60d", "1 year", "2 weeks" as a length of time; undefined if it isn't one
	if (isDuration (theValue)) {
		return (theValue);
		}
	if (typeof theValue !== "string") {
		return (undefined);
		}
	const theMatch = /^\s*(-?\d+(?:\.\d+)?)\s*([a-zA-Z]+)\s*$/.exec (theValue);
	if (theMatch === null) {
		return (undefined);
		}
	const ctSecs = {y: 31536000, year: 31536000, years: 31536000, M: 2629800, mo: 2629800, month: 2629800, months: 2629800, w: 604800, week: 604800, weeks: 604800, d: 86400, day: 86400, days: 86400, h: 3600, hour: 3600, hours: 3600, m: 60, min: 60, minute: 60, minutes: 60, s: 1, sec: 1, second: 1, seconds: 1};
	var theUnit = theMatch [2];
	if (theUnit.length > 1) {
		theUnit = theUnit.toLowerCase ();
		}
	if (ctSecs [theUnit] === undefined) {
		return (undefined);
		}
	return ({kind: "duration", ms: Number (theMatch [1]) * ctSecs [theUnit] * 1000});
	}
function getLinkName (theLink) { //"folder/Kyoto.md" is "Kyoto"
	return (pathTool.basename (theLink.target).replace (/\.(md|markdown)$/i, ""));
	}
function getValueText (theValue) { //any value as words
	if ((theValue === undefined) || (theValue === null)) {
		return ("");
		}
	if (typeof theValue === "string") {
		return (theValue);
		}
	if (typeof theValue === "number") {
		return (String (Math.round (theValue * 100) / 100));
		}
	if (isDate (theValue)) {
		return (getDateString (theValue));
		}
	if (isLink (theValue)) {
		return ((theValue.words === undefined) ? getLinkName (theValue) : theValue.words);
		}
	if (isFile (theValue)) {
		return (theValue.name);
		}
	if (isDuration (theValue)) {
		return (Math.round (theValue.ms / 86400000) + " days");
		}
	if (Array.isArray (theValue)) {
		var theText = "";
		theValue.forEach (function (theItem) {
			if (theText.length > 0) {
				theText += ", ";
				}
			theText += getValueText (theItem);
			});
		return (theText);
		}
	if (typeof theValue === "object") {
		return (JSON.stringify (theValue));
		}
	return (String (theValue));
	}
function getValuePath (theValue, context) { //the file a file or a link is
	if (isFile (theValue)) {
		return (theValue.path);
		}
	return (getLinkPath (theValue, context.theVault, context.theNotes));
	}
function sameValue (value1, value2, context) { //are they the same thing; a link is the same as the file it points to
	const flPlace1 = isFile (value1) || isLink (value1), flPlace2 = isFile (value2) || isLink (value2);
	if (flPlace1 && flPlace2) {
		const path1 = getValuePath (value1, context), path2 = getValuePath (value2, context);
		if ((path1 !== undefined) && (path2 !== undefined)) {
			return (path1 === path2);
			}
		return (getValueText (isLink (value1) ? getLinkName (value1) : value1).toLowerCase () === getValueText (isLink (value2) ? getLinkName (value2) : value2).toLowerCase ());
		}
	if (flPlace1 || flPlace2) { //a link and a string: the same if the string is the page's name
		const thePlace = flPlace1 ? value1 : value2, theOther = flPlace1 ? value2 : value1;
		if (typeof theOther !== "string") {
			return (false);
			}
		return ((isLink (thePlace) ? getLinkName (thePlace) : thePlace.name).toLowerCase () === theOther.toLowerCase ());
		}
	if (isDate (value1) || isDate (value2)) {
		return (getValueText (value1) === getValueText (value2));
		}
	if ((typeof value1 === "string") && (typeof value2 === "string")) {
		return (value1.replace (/^#/, "") === value2.replace (/^#/, "")); //a tag is the same with or without its #
		}
	if ((typeof value1 === "number") || (typeof value2 === "number")) {
		return (Number (value1) === Number (value2));
		}
	if (isEmptyValue (value1) && isEmptyValue (value2)) {
		return (true);
		}
	return (value1 === value2);
	}
function compareValues (value1, value2) { //below zero, zero or above, the way sort wants it; undefined if they can't be compared
	if (isEmptyValue (value1) || isEmptyValue (value2)) {
		return (undefined);
		}
	if (isDate (value1) || isDate (value2)) {
		const time1 = isDate (value1) ? value1.getTime () : new Date (getValueText (value1)).getTime ();
		const time2 = isDate (value2) ? value2.getTime () : new Date (getValueText (value2)).getTime ();
		if (isNaN (time1) || isNaN (time2)) {
			return (undefined);
			}
		return (time1 - time2);
		}
	if (isDuration (value1) || isDuration (value2)) {
		const duration1 = getDuration (value1), duration2 = getDuration (value2);
		if ((duration1 === undefined) || (duration2 === undefined)) {
			return (undefined);
			}
		return (duration1.ms - duration2.ms);
		}
	if (((typeof value1 === "number") || (typeof value2 === "number")) && !isNaN (Number (value1)) && !isNaN (Number (value2)) && (typeof value1 !== "object") && (typeof value2 !== "object")) {
		return (Number (value1) - Number (value2));
		}
	return (getValueText (value1).toLowerCase ().localeCompare (getValueText (value2).toLowerCase ()));
	}
function getFileProperty (theFile, propertyName) { //a note's front matter value, by its name
	if (theFile.properties [propertyName] !== undefined) {
		return (theFile.properties [propertyName]);
		}
	const lowerName = propertyName.toLowerCase (); //Obsidian doesn't care about the case of a property's name
	var theValue;
	for (var x in theFile.properties) {
		if ((theValue === undefined) && (x.toLowerCase () === lowerName)) {
			theValue = theFile.properties [x];
			}
		}
	return (theValue);
	}
function getMember (theObject, memberName, context) { //what's after the dot
	if ((theObject === undefined) || (theObject === null)) {
		return ((memberName === "length") ? 0 : undefined);
		}
	if (isLink (theObject)) { //a link stands for its file
		const linkedFile = context.theNotes.filesByPath [getLinkPath (theObject, context.theVault, context.theNotes)];
		if (linkedFile === undefined) {
			return ((memberName === "name") ? getLinkName (theObject) : undefined);
			}
		theObject = linkedFile;
		}
	if (isFile (theObject)) {
		switch (memberName) {
			case "file":
				return (theObject);
			case "name": case "basename":
				return (theObject.name);
			case "path":
				return (theObject.path);
			case "folder":
				return (theObject.folder);
			case "ext":
				return (theObject.ext);
			case "tags":
				return (theObject.tags);
			case "links":
				return (theObject.links);
			case "embeds":
				return (theObject.embeds);
			case "backlinks":
				return (theObject.backlinks);
			case "properties":
				return ({kind: "note", theFile: theObject});
			case "size": case "ctime": case "mtime": //GitHub's list of files doesn't tell us these
				return (undefined);
			}
		return (getFileProperty (theObject, memberName)); //this.topics is the embedding page's topics
		}
	if (theObject.kind === "note") {
		return (getFileProperty (theObject.theFile, memberName));
		}
	if (theObject.kind === "formulas") {
		return (getFormulaValue (memberName, context));
		}
	if (Array.isArray (theObject) || (typeof theObject === "string")) {
		return ((memberName === "length") ? theObject.length : undefined);
		}
	if (isDuration (theObject)) {
		const ctSecs = {years: 31536000, months: 2629800, weeks: 604800, days: 86400, hours: 3600, minutes: 60, seconds: 1};
		if (ctSecs [memberName] !== undefined) {
			return (theObject.ms / (ctSecs [memberName] * 1000));
			}
		return ((memberName === "milliseconds") ? theObject.ms : undefined);
		}
	if (isDate (theObject)) {
		switch (memberName) {
			case "year":
				return (theObject.getUTCFullYear ());
			case "month":
				return (theObject.getUTCMonth () + 1);
			case "day":
				return (theObject.getUTCDate ());
			case "hour":
				return (theObject.getUTCHours ());
			case "minute":
				return (theObject.getUTCMinutes ());
			case "second":
				return (theObject.getUTCSeconds ());
			}
		return (undefined);
		}
	if (typeof theObject === "object") {
		return (theObject [memberName]);
		}
	return (undefined);
	}
function getFormulaValue (formulaName, context) { //formula.Related: another expression, named in the base
	if (context.formulaValues [formulaName] !== undefined) {
		return (context.formulaValues [formulaName].value);
		}
	const theSource = context.theFormulas [formulaName];
	if (theSource === undefined) {
		throw ({message: "there's no formula named " + formulaName});
		}
	if (context.formulaStack.indexOf (formulaName) !== -1) {
		throw ({message: "the formula " + formulaName + " uses itself"});
		}
	context.formulaStack.push (formulaName);
	var theValue;
	try {
		theValue = evalExpression (String (theSource), context);
		}
	finally {
		context.formulaStack.pop ();
		}
	context.formulaValues [formulaName] = {value: theValue};
	return (theValue);
	}
function getNameValue (theName, context) { //a name standing alone: file, note, formula, this, or one of the note's properties
	if (context.theLocals [theName] !== undefined) {
		return (context.theLocals [theName].value);
		}
	switch (theName) {
		case "file":
			return (context.theFile);
		case "note":
			return ({kind: "note", theFile: context.theFile});
		case "formula":
			return ({kind: "formulas"});
		case "this":
			return (context.thisFile);
		}
	return (getFileProperty (context.theFile, theName));
	}
function getFlatList (theValues) { //containsAny ("a", "b") and containsAny (aList) are both allowed
	var theList = [];
	theValues.forEach (function (theValue) {
		if (Array.isArray (theValue)) {
			theValue.forEach (function (theItem) {
				theList.push (theItem);
				});
			}
		else {
			theList.push (theValue);
			}
		});
	return (theList);
	}
function listContains (theList, theValue, context) {
	var flFound = false;
	theList.forEach (function (theItem) {
		if (sameValue (theItem, theValue, context)) {
			flFound = true;
			}
		});
	return (flFound);
	}
function callFunction (functionName, theArgNodes, context) { //link ("Movies"), list (genre), now (), if (a, b, c)
	function getArg (ixArg) {
		return ((ixArg < theArgNodes.length) ? evalNode (theArgNodes [ixArg], context) : undefined);
		}
	switch (functionName) {
		case "if":
			return (isTruthy (getArg (0)) ? getArg (1) : getArg (2));
		case "link":
			var theLink = makeLink (getValueText (isLink (getArg (0)) ? getArg (0).target : getArg (0)), (context.thisFile === undefined) ? context.theFile.path : context.thisFile.path);
			if (theArgNodes.length > 1) {
				theLink.words = getValueText (getArg (1));
				}
			return (theLink);
		case "list":
			const theValue = getArg (0);
			if (Array.isArray (theValue)) {
				return (theValue);
				}
			return (isEmptyValue (theValue) ? [] : [theValue]);
		case "now":
			return (new Date ());
		case "today":
			return (new Date (new Date ().toISOString ().substr (0, 10) + "T00:00:00.000Z"));
		case "not":
			return (!isTruthy (getArg (0)));
		case "empty":
			return (isEmptyValue (getArg (0)));
		case "date":
			const theDate = isDate (getArg (0)) ? getArg (0) : new Date (getValueText (getArg (0)));
			return (isNaN (theDate.getTime ()) ? undefined : theDate);
		case "number":
			const theNumber = Number (isDate (getArg (0)) ? getArg (0).getTime () : getArg (0));
			return (isNaN (theNumber) ? undefined : theNumber);
		case "duration":
			return (getDuration (getArg (0)));
		case "min": case "max":
			var theBest;
			theArgNodes.forEach (function (theArgNode) {
				const theNumber = Number (evalNode (theArgNode, context));
				if (!isNaN (theNumber)) {
					if ((theBest === undefined) || ((functionName === "min") ? (theNumber < theBest) : (theNumber > theBest))) {
						theBest = theNumber;
						}
					}
				});
			return (theBest);
		}
	throw ({message: "we don't know the function " + functionName});
	}
function callMethod (theReceiver, methodName, theArgNodes, context) { //categories.contains (...), file.hasLink (...), rating.isEmpty ()
	if ((methodName === "filter") || (methodName === "map")) { //the one argument is worked out once for each item, with the item as "value"
		var newList = [];
		const theList = Array.isArray (theReceiver) ? theReceiver : (isEmptyValue (theReceiver) ? [] : [theReceiver]);
		theList.forEach (function (theItem, ixItem) {
			var itemContext = Object.assign ({}, context);
			itemContext.theLocals = Object.assign ({}, context.theLocals, {value: {value: theItem}, index: {value: ixItem}});
			const theResult = (theArgNodes.length === 0) ? theItem : evalNode (theArgNodes [0], itemContext);
			if (methodName === "map") {
				newList.push (theResult);
				}
			else {
				if (isTruthy (theResult)) {
					newList.push (theItem);
					}
				}
			});
		return (newList);
		}
	var theArgs = [];
	theArgNodes.forEach (function (theArgNode) {
		theArgs.push (evalNode (theArgNode, context));
		});
	switch (methodName) { //the ones every value has
		case "isEmpty":
			return (isEmptyValue (theReceiver));
		case "isTruthy":
			return (isTruthy (theReceiver));
		case "toString":
			return (getValueText (theReceiver));
		}
	if ((theReceiver === undefined) || (theReceiver === null)) { //nothing contains nothing, has no links, starts with nothing
		return (false);
		}
	if (isLink (theReceiver)) {
		const linkedFile = context.theNotes.filesByPath [getLinkPath (theReceiver, context.theVault, context.theNotes)];
		switch (methodName) {
			case "asFile":
				return (linkedFile);
			case "linksTo":
				return (sameValue (theReceiver, theArgs [0], context));
			case "contains": case "containsAny": case "containsAll":
				const theOthers = getFlatList (theArgs);
				if ((theOthers.length > 0) && (isFile (theOthers [0]) || isLink (theOthers [0]))) { //a property with one link in it, asked if it contains a page
					return (listContains (theOthers, theReceiver, context));
					}
				break;
			case "hasLink": case "hasTag": case "hasProperty": case "inFolder":
				if (linkedFile === undefined) {
					return (false);
					}
				theReceiver = linkedFile;
				break;
			}
		if (isLink (theReceiver)) { //otherwise a link is its name
			theReceiver = getLinkName (theReceiver);
			}
		}
	if (isFile (theReceiver)) {
		switch (methodName) {
			case "hasLink":
				return (listContains (theReceiver.links, theArgs [0], context));
			case "hasTag":
				var flHasTag = false;
				getFlatList (theArgs).forEach (function (theTag) {
					const bareTag = getValueText (theTag).replace (/^#/, "").toLowerCase ();
					theReceiver.tags.forEach (function (fileTag) {
						const lowerTag = fileTag.toLowerCase ();
						if ((lowerTag === bareTag) || utils.beginsWith (lowerTag, bareTag + "/")) { //a tag includes the tags under it, travel includes travel/japan
							flHasTag = true;
							}
						});
					});
				return (flHasTag);
			case "hasProperty":
				return (getFileProperty (theReceiver, getValueText (theArgs [0])) !== undefined);
			case "inFolder":
				const theFolder = getValueText (theArgs [0]).replace (/^\/+|\/+$/g, "");
				return ((theReceiver.folder === theFolder) || utils.beginsWith (theReceiver.folder, theFolder + "/") || utils.endsWith (theReceiver.folder, "/" + theFolder) || (theReceiver.folder.indexOf ("/" + theFolder + "/") !== -1));
			case "asLink":
				return ({kind: "link", target: theReceiver.path, words: (theArgs.length > 0) ? getValueText (theArgs [0]) : theReceiver.name, fromPath: theReceiver.path, path: theReceiver.path, flLookedUp: true});
			}
		theReceiver = theReceiver.name;
		}
	if (Array.isArray (theReceiver)) {
		switch (methodName) {
			case "contains":
				return (listContains (theReceiver, theArgs [0], context));
			case "containsAny":
				var flAny = false;
				getFlatList (theArgs).forEach (function (theArg) {
					if (listContains (theReceiver, theArg, context)) {
						flAny = true;
						}
					});
				return (flAny);
			case "containsAll":
				var flAll = true;
				getFlatList (theArgs).forEach (function (theArg) {
					if (!listContains (theReceiver, theArg, context)) {
						flAll = false;
						}
					});
				return (flAll);
			case "unique":
				var uniqueList = [];
				theReceiver.forEach (function (theItem) {
					if (!listContains (uniqueList, theItem, context)) {
						uniqueList.push (theItem);
						}
					});
				return (uniqueList);
			case "join":
				var theText = "";
				theReceiver.forEach (function (theItem, ixItem) {
					theText += ((ixItem > 0) ? ((theArgs.length > 0) ? getValueText (theArgs [0]) : ", ") : "") + getValueText (theItem);
					});
				return (theText);
			case "sort":
				return (theReceiver.slice ().sort (function (item1, item2) {
					const theOrder = compareValues (item1, item2);
					return ((theOrder === undefined) ? 0 : theOrder);
					}));
			case "reverse":
				return (theReceiver.slice ().reverse ());
			case "flat":
				return (getFlatList (theReceiver));
			case "slice":
				return (theReceiver.slice (theArgs [0], theArgs [1]));
			}
		throw ({message: "we don't know what " + methodName + " does to a list"});
		}
	if (typeof theReceiver === "number") {
		switch (methodName) {
			case "round":
				const theFactor = Math.pow (10, (theArgs.length > 0) ? Number (theArgs [0]) : 0);
				return (Math.round (theReceiver * theFactor) / theFactor);
			case "floor":
				return (Math.floor (theReceiver));
			case "ceil":
				return (Math.ceil (theReceiver));
			case "abs":
				return (Math.abs (theReceiver));
			case "toFixed":
				return (theReceiver.toFixed ((theArgs.length > 0) ? Number (theArgs [0]) : 0));
			}
		theReceiver = String (theReceiver);
		}
	if (isDate (theReceiver)) {
		switch (methodName) {
			case "date":
				return (new Date (theReceiver.toISOString ().substr (0, 10) + "T00:00:00.000Z"));
			case "format": case "relative": case "time":
				return (getDateString (theReceiver));
			}
		theReceiver = getDateString (theReceiver);
		}
	if (typeof theReceiver === "string") {
		switch (methodName) {
			case "contains":
				return (theReceiver.indexOf (getValueText (theArgs [0])) !== -1);
			case "containsAny":
				var flAnyIn = false;
				getFlatList (theArgs).forEach (function (theArg) {
					if (theReceiver.indexOf (getValueText (theArg)) !== -1) {
						flAnyIn = true;
						}
					});
				return (flAnyIn);
			case "containsAll":
				var flAllIn = true;
				getFlatList (theArgs).forEach (function (theArg) {
					if (theReceiver.indexOf (getValueText (theArg)) === -1) {
						flAllIn = false;
						}
					});
				return (flAllIn);
			case "startsWith":
				return (utils.beginsWith (theReceiver, getValueText (theArgs [0])));
			case "endsWith":
				return (utils.endsWith (theReceiver, getValueText (theArgs [0])));
			case "lower":
				return (theReceiver.toLowerCase ());
			case "upper":
				return (theReceiver.toUpperCase ());
			case "trim":
				return (utils.trimWhitespace (theReceiver));
			case "title":
				return (theReceiver.replace (/(^|\s)(\S)/g, function (theMatch, theSpace, theLetter) {
					return (theSpace + theLetter.toUpperCase ());
					}));
			case "replace":
				return (theReceiver.split (getValueText (theArgs [0])).join (getValueText (theArgs [1])));
			case "split":
				return (theReceiver.split (getValueText (theArgs [0])));
			case "slice":
				return (theReceiver.slice (theArgs [0], theArgs [1]));
			case "reverse":
				return (theReceiver.split ("").reverse ().join (""));
			}
		}
	throw ({message: "we don't know the function " + methodName});
	}
function evalNode (theNode, context) { //works out a tree's value for one file
	switch (theNode.type) {
		case "literal":
			return (theNode.value);
		case "name":
			return (getNameValue (theNode.name, context));
		case "list":
			var theList = [];
			theNode.theItems.forEach (function (itemNode) {
				theList.push (evalNode (itemNode, context));
				});
			return (theList);
		case "member":
			return (getMember (evalNode (theNode.theObject, context), theNode.name, context));
		case "index":
			const theObject = evalNode (theNode.theObject, context), theIndex = evalNode (theNode.theIndex, context);
			if (Array.isArray (theObject) || (typeof theObject === "string")) {
				return (theObject [Number (theIndex)]);
				}
			return (getMember (theObject, getValueText (theIndex), context));
		case "call":
			if (theNode.theCallee.type === "name") {
				return (callFunction (theNode.theCallee.name, theNode.theArgs, context));
				}
			if (theNode.theCallee.type === "member") {
				return (callMethod (evalNode (theNode.theCallee.theObject, context), theNode.theCallee.name, theNode.theArgs, context));
				}
			throw ({message: "it calls something that isn't a function"});
		case "unary":
			const theOperand = evalNode (theNode.theOperand, context);
			if (theNode.op === "!") {
				return (!isTruthy (theOperand));
				}
			return (-Number (theOperand));
		case "binary":
			if (theNode.op === "&&") {
				return (isTruthy (evalNode (theNode.left, context)) && isTruthy (evalNode (theNode.right, context)));
				}
			if (theNode.op === "||") {
				return (isTruthy (evalNode (theNode.left, context)) || isTruthy (evalNode (theNode.right, context)));
				}
			const theLeft = evalNode (theNode.left, context), theRight = evalNode (theNode.right, context);
			switch (theNode.op) {
				case "==":
					return (sameValue (theLeft, theRight, context));
				case "!=":
					return (!sameValue (theLeft, theRight, context));
				case ">": case "<": case ">=": case "<=":
					const theOrder = compareValues (theLeft, theRight);
					if (theOrder === undefined) { //nothing isn't more or less than anything
						return (false);
						}
					switch (theNode.op) {
						case ">":
							return (theOrder > 0);
						case "<":
							return (theOrder < 0);
						case ">=":
							return (theOrder >= 0);
						}
					return (theOrder <= 0);
				case "+": case "-":
					const theSign = (theNode.op === "+") ? 1 : -1;
					if (isDate (theLeft)) {
						if (isDate (theRight) && (theNode.op === "-")) { //two dates apart
							return ({kind: "duration", ms: theLeft.getTime () - theRight.getTime ()});
							}
						const theDuration = getDuration (theRight);
						if (theDuration === undefined) {
							return (undefined);
							}
						return (new Date (theLeft.getTime () + (theSign * theDuration.ms)));
						}
					if (isDuration (theLeft) && isDuration (theRight)) {
						return ({kind: "duration", ms: theLeft.ms + (theSign * theRight.ms)});
						}
					if ((theNode.op === "+") && ((typeof theLeft === "string") || (typeof theRight === "string"))) {
						return (getValueText (theLeft) + getValueText (theRight));
						}
					if (isEmptyValue (theLeft) || isEmptyValue (theRight)) {
						return (undefined);
						}
					return (Number (theLeft) + (theSign * Number (theRight)));
				case "*":
					return (Number (theLeft) * Number (theRight));
				case "/":
					return (Number (theLeft) / Number (theRight));
				case "%":
					return (Number (theLeft) % Number (theRight));
				}
		}
	throw ({message: "there's a part of it we don't know how to work out"});
	}
function evalExpression (theSource, context) { //throws {message} if the expression can't be read or worked out
	if (theExpressions [theSource] === undefined) {
		try {
			theExpressions [theSource] = {theTree: parseExpression (theSource)};
			}
		catch (err) {
			theExpressions [theSource] = {err};
			}
		}
	if (theExpressions [theSource].err !== undefined) {
		throw (theExpressions [theSource].err);
		}
	return (evalNode (theExpressions [theSource].theTree, context));
	}
function passesFilter (theFilter, context) { //a filter is an expression, or and:, or:, not: with a list of filters under it
	if ((theFilter === undefined) || (theFilter === null)) {
		return (true);
		}
	if (typeof theFilter === "string") {
		try {
			return (isTruthy (evalExpression (theFilter, context)));
			}
		catch (err) {
			const message = "Can't work out the filter " + theFilter + " because " + ((err.message === undefined) ? String (err) : err.message) + ".";
			if (context.theErrors.indexOf (message) === -1) {
				context.theErrors.push (message);
				}
			return (false);
			}
		}
	var flPasses = true;
	function checkList (theList, kind) {
		var ctTrue = 0;
		theList.forEach (function (subFilter) {
			if (passesFilter (subFilter, context)) {
				ctTrue++;
				}
			});
		if (kind === "and") {
			return (ctTrue === theList.length);
			}
		if (kind === "or") {
			return ((ctTrue > 0) || (theList.length === 0));
			}
		return (ctTrue === 0); //not: none of them
		}
	if (Array.isArray (theFilter)) {
		return (checkList (theFilter, "and"));
		}
	if (typeof theFilter === "object") {
		["and", "or", "not"].forEach (function (kind) {
			if (Array.isArray (theFilter [kind])) {
				if (!checkList (theFilter [kind], kind)) {
					flPasses = false;
					}
				}
			});
		}
	return (flPasses);
	}

function getColumnId (theId) { //rating and note.rating are the same column
	theId = String (theId);
	if (utils.beginsWith (theId, "file.") || utils.beginsWith (theId, "formula.") || utils.beginsWith (theId, "note.")) {
		return (theId);
		}
	return ("note." + theId);
	}
function getColumnValue (theId, context) { //the value in one column for one file
	const columnId = getColumnId (theId);
	if (utils.beginsWith (columnId, "note.")) {
		return (getFileProperty (context.theFile, columnId.substr (5)));
		}
	if (utils.beginsWith (columnId, "formula.")) {
		return (getFormulaValue (columnId.substr (8), context));
		}
	if ((columnId === "file.file") || (columnId === "file.name")) { //the name column is the file itself, so the table shows it as a link to the page
		return (context.theFile);
		}
	return (getMember (context.theFile, columnId.substr (5), context));
	}
function getCellMarkdown (theValue, thePlace, context) { //a value as it goes in a table: a link is a link, a list has commas
	function getPlaceMarkdown (thePath, theWords) {
		const theUrl = isMarkdownPath (thePath) ? getOurUrl (thePlace, thePath, "file") : getRawUrl (thePlace, thePath);
		return ("[" + getLinkText (theWords) + "](" + theUrl + ")");
		}
	var theText;
	if (isFile (theValue)) {
		theText = getPlaceMarkdown (theValue.path, theValue.name);
		}
	else {
		if (isLink (theValue)) {
			const linkPath = getLinkPath (theValue, context.theVault, context.theNotes);
			theText = (linkPath === undefined) ? getValueText (theValue) : getPlaceMarkdown (linkPath, getValueText (theValue));
			}
		else {
			if (Array.isArray (theValue)) {
				theText = "";
				theValue.forEach (function (theItem) {
					if (theText.length > 0) {
						theText += ", ";
						}
					theText += getCellMarkdown (theItem, thePlace, context);
					});
				return (theText); //each item has had its bars seen to
				}
			else {
				theText = getValueText (theValue);
				}
			}
		}
	return (theText.replace (/\s*\n\s*/g, " ").replace (/\|/g, "\\|"));
	}
function getBaseMarkdown (thePlace, theVault, theNotes, basePath, baseText, viewName, thisFile) { //a base as a Markdown table: the files that pass its filters, one to a row
	var jstruct;
	try {
		jstruct = yaml.load (baseText);
		}
	catch (err) {
		return ("*Can't show " + pathTool.basename (basePath) + " because it isn't YAML: " + utils.trimWhitespace (String (err.message).split ("\n") [0]) + "*");
		}
	if ((typeof jstruct !== "object") || (jstruct === null)) {
		jstruct = {};
		}
	var theViews = Array.isArray (jstruct.views) ? jstruct.views : [];
	var theView = theViews [0];
	if ((viewName !== undefined) && (viewName.length > 0)) { //![[Movies.base#Favorites]] asks for one view by name
		theView = undefined;
		theViews.forEach (function (aView) {
			if ((theView === undefined) && (typeof aView === "object") && (aView !== null) && (String (aView.name).toLowerCase () === viewName.toLowerCase ())) {
				theView = aView;
				}
			});
		if (theView === undefined) {
			return ("*Can't show the view " + viewName + " because " + pathTool.basename (basePath) + " has no view with that name.*");
			}
		}
	if ((typeof theView !== "object") || (theView === null)) {
		theView = {};
		}
	const theFormulas = ((typeof jstruct.formulas === "object") && (jstruct.formulas !== null)) ? jstruct.formulas : {};
	var theErrors = [], theRows = [];
	theNotes.theFiles.forEach (function (theFile) {
		const context = {theFile, thisFile, theVault, theNotes, theFormulas, formulaValues: {}, formulaStack: [], theLocals: {}, theErrors};
		if (passesFilter (jstruct.filters, context) && passesFilter (theView.filters, context)) {
			theRows.push (context);
			}
		});

	function getValueOrNothing (theId, context) { //a column that can't be worked out is empty
		try {
			return (getColumnValue (theId, context));
			}
		catch (err) {
			return (undefined);
			}
		}
	var theSorts = [];
	if (Array.isArray (theView.sort)) {
		theView.sort.forEach (function (theSort) {
			if ((typeof theSort === "object") && (theSort !== null) && (theSort.property !== undefined)) {
				theSorts.push ({theId: theSort.property, theSign: (String (theSort.direction).toUpperCase () === "DESC") ? -1 : 1});
				}
			});
		}
	theSorts.push ({theId: "file.name", theSign: 1}); //when everything else is the same, or there's no sort, by name
	theRows.sort (function (context1, context2) {
		var theOrder = 0;
		theSorts.forEach (function (theSort) {
			if (theOrder === 0) {
				const value1 = getValueOrNothing (theSort.theId, context1), value2 = getValueOrNothing (theSort.theId, context2);
				const flEmpty1 = isEmptyValue (value1), flEmpty2 = isEmptyValue (value2);
				if (flEmpty1 || flEmpty2) { //the empty ones go last, whichever way the sort runs
					theOrder = (flEmpty1 ? 1 : 0) - (flEmpty2 ? 1 : 0);
					}
				else {
					const valueOrder = compareValues (value1, value2);
					theOrder = ((valueOrder === undefined) ? 0 : valueOrder) * theSort.theSign;
					}
				}
			});
		return (theOrder);
		});
	if ((typeof theView.limit === "number") && (theView.limit > 0)) {
		theRows = theRows.slice (0, theView.limit);
		}

	var theColumns = [];
	if (Array.isArray (theView.order)) {
		theView.order.forEach (function (theId) {
			theColumns.push (String (theId));
			});
		}
	if (theColumns.length === 0) { //cards, or a view that doesn't say; the file's name is what there is to show
		theColumns.push ("file.name");
		}
	var displayNames = {};
	if ((typeof jstruct.properties === "object") && (jstruct.properties !== null)) {
		for (var x in jstruct.properties) {
			if ((typeof jstruct.properties [x] === "object") && (jstruct.properties [x] !== null) && (jstruct.properties [x].displayName !== undefined)) {
				displayNames [getColumnId (x)] = String (jstruct.properties [x].displayName);
				}
			}
		}
	var theText = "|", theRule = "|";
	theColumns.forEach (function (theId) {
		const columnId = getColumnId (theId);
		var theHeading = displayNames [columnId];
		if (theHeading === undefined) {
			theHeading = (columnId === "file.name") ? "Name" : columnId.substr (columnId.indexOf (".") + 1);
			}
		theText += " " + theHeading.replace (/\|/g, "\\|") + " |";
		theRule += " --- |";
		});
	theText += "\n" + theRule + "\n";
	theRows.forEach (function (context) {
		theText += "|";
		theColumns.forEach (function (theId) {
			theText += " " + getCellMarkdown (getValueOrNothing (theId, context), thePlace, context) + " |";
			});
		theText += "\n";
		});
	if (theErrors.length > 0) {
		theText += "\n*" + theErrors [0] + ((theErrors.length > 1) ? " And " + (theErrors.length - 1) + " more like it." : "") + "*\n";
		}
	return (theText);
	}

function renderFileBody (thePlace, theVault, thePath, theFileText, options, callback) { //calls back with (theBody): a file's text with its front matter off, its links made real and what it embeds put in; undefined if options.theFragment names a part that isn't there
	var theBody = String (theFileText).replace (/\r\n/g, "\n");
	const theMatch = /^---\n([\s\S]*?)\n---[ \t]*(\n|$)/.exec (theBody);
	if (theMatch !== null) {
		theBody = theBody.substr (theMatch [0].length);
		}
	if (options.theFragment !== undefined) {
		theBody = getSection (theBody, options.theFragment);
		if (theBody === undefined) {
			callback (undefined);
			return;
			}
		}
	theBody = removeComments (theBody);
	const placeOfFile = Object.assign ({}, thePlace, {path: thePath});
	var flNeedNotes = false, embedRefs = [];
	getWikiRefs (theBody).forEach (function (theRef) {
		if (theRef.theName.length > 0) {
			const foundPath = findFile (theVault, theRef.theName, thePath);
			if (foundPath === undefined) { //it may be one of a page's aliases
				flNeedNotes = true;
				}
			else {
				if (theRef.flEmbed && (pathTool.extname (foundPath).toLowerCase () === ".base")) {
					flNeedNotes = true;
					}
				}
			}
		if (theRef.flEmbed) {
			embedRefs.push (theRef);
			}
		});
	function withNotes (theNotes) {
		var embedResults = {byTarget: {}, theTexts: []}, theJobs = [], keysSeen = {};
		embedRefs.forEach (function (theRef) {
			const theKey = theRef.theTarget.toLowerCase ();
			if (keysSeen [theKey] === undefined) {
				keysSeen [theKey] = true;
				const embedPath = (theRef.theName.length === 0) ? thePath : findTarget (theVault, theNotes, theRef.theName, thePath);
				if (embedPath !== undefined) {
					const flBase = pathTool.extname (embedPath).toLowerCase () === ".base";
					const stackKey = embedPath + "#" + ((theRef.theFragment === undefined) ? "" : theRef.theFragment.toLowerCase ());
					if (flBase) {
						if (theNotes !== undefined) {
							theJobs.push ({theKey, theRef, embedPath, flBase});
							}
						}
					else {
						if (isMarkdownPath (embedPath) && (options.theStack.indexOf (stackKey) === -1) && (options.theStack.length < config.maxEmbedDepth)) { //not a page that's inside itself
							theJobs.push ({theKey, theRef, embedPath, flBase, stackKey});
							}
						}
					}
				}
			});
		function doNextJob () {
			if (theJobs.length === 0) {
				callback (processText (theBody, placeOfFile, theVault, theNotes, embedResults));
				}
			else {
				const theJob = theJobs.shift ();
				function gotText (err, embeddedText) {
					if (err) { //it stays a link
						doNextJob ();
						}
					else {
						if (theJob.flBase) {
							const thisFile = theNotes.filesByPath [options.thisPath];
							embedResults.byTarget [theJob.theKey] = getBaseMarkdown (thePlace, theVault, theNotes, theJob.embedPath, embeddedText, theJob.theRef.theFragment, thisFile);
							doNextJob ();
							}
						else {
							const embedOptions = {theFragment: theJob.theRef.theFragment, theStack: options.theStack.concat ([theJob.stackKey]), thisPath: options.thisPath};
							renderFileBody (thePlace, theVault, theJob.embedPath, embeddedText, embedOptions, function (embeddedBody) {
								if (embeddedBody !== undefined) {
									if (theJob.theRef.theFragment === undefined) { //a whole page; Obsidian shows its name above it
										embeddedBody = "**[" + getLinkText (getNameFromPath (theJob.embedPath)) + "](" + getOurUrl (thePlace, theJob.embedPath, "file") + ")**\n\n" + embeddedBody;
										}
									embedResults.byTarget [theJob.theKey] = utils.trimWhitespace (embeddedBody);
									}
								doNextJob ();
								});
							}
						}
					}
				if (theJob.embedPath === thePath) { //a part of this page placed in itself
					gotText (undefined, theFileText);
					}
				else {
					getFileText (thePlace, theVault, theNotes, theJob.embedPath, gotText);
					}
				}
			}
		doNextJob ();
		}
	if (flNeedNotes) {
		getNotes (thePlace, theVault, thePath, withNotes);
		}
	else {
		withNotes (undefined);
		}
	}

function getTrailLine (thePlace, flFile) { //the line at the bottom of every page: the way back up, folder by folder, and the same thing on GitHub
	var theLine = "[" + getLinkText (thePlace.repo) + "](" + getOurUrl (thePlace, "", "folder") + ")";
	var pathSoFar = "";
	const theParts = (thePlace.path.length === 0) ? [] : thePlace.path.split ("/");
	theParts.forEach (function (thePart, ixPart) {
		const flLast = ixPart === (theParts.length - 1);
		pathSoFar += ((pathSoFar.length > 0) ? "/" : "") + thePart;
		if (flLast) {
			theLine += " / " + getLinkText (flFile ? getNameFromPath (thePart) : thePart);
			}
		else {
			theLine += " / [" + getLinkText (thePart) + "](" + getOurUrl (thePlace, pathSoFar, "folder") + ")";
			}
		});
	theLine += " · [on GitHub](" + getGitHubUrl (thePlace, thePlace.path, flFile ? "file" : "folder") + ")"; //middle dot
	return ("---\n\n*" + theLine + "*\n");
	}
function getMarkdownForFile (thePlace, theVault, theFileText, callback) { //a page of the vault, its links made real and what it embeds put in; calls back with (theText)
	const theName = getNameFromPath (thePlace.path);
	var theFrontMatter = "";
	const theMatch = /^---\n([\s\S]*?)\n---[ \t]*(\n|$)/.exec (String (theFileText).replace (/\r\n/g, "\n"));
	if (theMatch !== null) {
		theFrontMatter = theMatch [1];
		}
	if (!/^title\s*:/m.test (theFrontMatter)) { //in Obsidian the file's name is the page's title
		theFrontMatter = "title: " + getYamlString (theName) + ((theFrontMatter.length > 0) ? "\n" : "") + theFrontMatter;
		}
	theFrontMatter += "\ngenerator: " + getYamlString (myProductName + " v" + myVersion);

	renderFileBody (thePlace, theVault, thePlace.path, theFileText, {theStack: [thePlace.path + "#"], thisPath: thePlace.path}, function (theBody) {
		var theText = "---\n" + theFrontMatter + "\n---\n\n";
		if (!/^\s*# /.test (theBody)) { //Obsidian draws the file's name above the page; the file itself usually has no headline
			theText += "# " + theName + "\n\n";
			}
		theText += utils.trimWhitespace (theBody) + "\n\n";
		theText += getTrailLine (thePlace, true);
		callback (theText);
		});
	}
function getMarkdownForFolder (thePlace, theVault) { //the home page: the Markdown files in the folder and the folders under it, each a link
	const thePrefix = (thePlace.path.length === 0) ? "" : thePlace.path + "/";
	const theTitle = (thePlace.path.length === 0) ? thePlace.repo : thePlace.repo + " / " + thePlace.path.split ("/").join (" / "); //"obsidian-help / en"
	var theFolders = [], foldersByName = {}, ctFiles = 0;
	theVault.thePaths.forEach (function (thePath) {
		if (utils.beginsWith (thePath, thePrefix) && isMarkdownPath (thePath)) {
			const pathInFolder = thePath.substr (thePrefix.length);
			var flHidden = false;
			pathInFolder.split ("/").forEach (function (thePart) {
				if (utils.beginsWith (thePart, ".")) { //.obsidian, .github and the like
					flHidden = true;
					}
				});
			if (!flHidden) {
				var folderName = pathTool.dirname (pathInFolder);
				if (folderName === ".") {
					folderName = "";
					}
				if (foldersByName [folderName] === undefined) {
					foldersByName [folderName] = {folderName, thePaths: []};
					theFolders.push (foldersByName [folderName]);
					}
				foldersByName [folderName].thePaths.push (thePath);
				ctFiles++;
				}
			}
		});
	theFolders.sort (function (folder1, folder2) { //the files at the top level first, then the folders by name
		return (folder1.folderName.toLowerCase ().localeCompare (folder2.folderName.toLowerCase ()));
		});

	var theText = "---\n";
	theText += "title: " + getYamlString (theTitle) + "\n";
	theText += "generator: " + getYamlString (myProductName + " v" + myVersion) + "\n";
	theText += "---\n\n";
	theText += "# " + theTitle + "\n\n";
	if (ctFiles === 0) {
		theText += "There's nothing to show because there are no Markdown files in this folder.\n\n";
		}
	else {
		theText += ctFiles + " page" + ((ctFiles === 1) ? "" : "s") + ".\n\n";
		theFolders.forEach (function (theFolder) {
			if (theFolder.folderName.length > 0) {
				theText += "## [" + getLinkText (theFolder.folderName) + "](" + getOurUrl (thePlace, thePrefix + theFolder.folderName, "folder") + ")\n\n";
				}
			theFolder.thePaths.sort (function (path1, path2) {
				return (path1.toLowerCase ().localeCompare (path2.toLowerCase ()));
				});
			theFolder.thePaths.forEach (function (thePath) {
				theText += "- [" + getLinkText (getNameFromPath (thePath)) + "](" + getOurUrl (thePlace, thePath, "file") + ")\n";
				});
			theText += "\n";
			});
		}
	if (theVault.flTruncated) {
		theText += "This repo has more files than GitHub will list at once, so some may be missing here.\n\n";
		}
	theText += getTrailLine (thePlace, false);
	return (theText);
	}
function getMarkdownForError (urlVault, message) { //a page that says what went wrong, in plain words
	var theText = "---\n";
	theText += "title: " + getYamlString ("Can't show the page") + "\n";
	theText += "generator: " + getYamlString (myProductName + " v" + myVersion) + "\n";
	theText += "---\n\n";
	theText += "# Can't show the page\n\n";
	theText += message + "\n\n";
	if ((typeof urlVault === "string") && (utils.beginsWith (urlVault, "http://") || utils.beginsWith (urlVault, "https://"))) {
		theText += "[The address we tried](" + urlVault + ")\n";
		}
	return (theText);
	}

function readVaultToMarkdown (urlVault, callback) { //calls back with (theText, urlRedirect): a page of Markdown, a folder's list or a file or what went wrong; or the place to go for a file that isn't Markdown
	const thePlace = getPlaceFromUrl (urlVault);
	if (thePlace === undefined) {
		const message = "Can't read the vault at " + String (urlVault).replace (/\s+/g, " ") + " because that isn't the address of a repo, a folder or a file on GitHub. It has to look like https://github.com/owner/repo.";
		callback (getMarkdownForError (urlVault, message));
		}
	else {
		if ((thePlace.kind === "file") && !isMarkdownPath (thePlace.path)) { //a picture, a PDF; send them to the file itself
			callback (undefined, getRawUrl (thePlace, thePlace.path));
			}
		else {
			getVault (thePlace, function (err, theVault) {
				if (err) {
					const message = "Can't list the files in " + thePlace.owner + "/" + thePlace.repo + " because " + utils.trimWhitespace (String (err.message)).replace (/\.$/, "") + ".";
					console.log (nowString () + ": " + message);
					callback (getMarkdownForError (urlVault, message));
					}
				else {
					if (thePlace.kind === "folder") {
						callback (getMarkdownForFolder (thePlace, theVault));
						}
					else {
						httpRead (getRawUrl (thePlace, thePlace.path), function (err, theFileText) {
							if (err) {
								const message = "Can't read " + thePlace.path + " in " + thePlace.owner + "/" + thePlace.repo + " because " + utils.trimWhitespace (String (err.message)).replace (/\.$/, "") + ".";
								console.log (nowString () + ": " + message);
								callback (getMarkdownForError (urlVault, message));
								}
							else {
								getMarkdownForFile (thePlace, theVault, String (theFileText), callback);
								}
							});
						}
					}
				});
			}
		}
	}

function handleHttpRequest (theRequest) {
	const params = theRequest.params;
	function returnMarkdown (theText) {
		theRequest.httpReturn (200, "text/markdown; charset=utf-8", theText);
		}
	function returnRedirect (url) {
		theRequest.httpReturn (302, "text/plain", "302 REDIRECT", {location: url});
		}
	switch (theRequest.lowermethod) {
		case "get":
			switch (theRequest.lowerpath) {
				case "/":
					if (params.url === undefined) { //no vault named, show the default one
						returnRedirect ("/?url=" + encodeURIComponent (config.urlDefaultVault));
						}
					else {
						readVaultToMarkdown (params.url, function (theText, urlRedirect) {
							if (urlRedirect === undefined) {
								returnMarkdown (theText);
								}
							else {
								returnRedirect (urlRedirect);
								}
							});
						}
					return (true);
				case "/now":
					theRequest.httpReturn (200, "text/plain", myProductName + " v" + myVersion + ", " + new Date ().toString ());
					return (true);
				}
			break;
		}
	theRequest.httpReturn (404, "text/plain", "Can't find " + theRequest.path + " because " + myProductName + " has one page, at /, and it needs a url parameter."); //everything gets an answer; a browser asks for a table of contents and a favicon and waits for them
	return (true);
	}

function startup () {
	utils.readConfig ("config.json", config, function () {
		if (process.env.PORT !== undefined) { //PagePark's port wins over the file's
			config.port = process.env.PORT;
			}
		console.log ("\n" + myProductName + " v" + myVersion + ", config == " + utils.jsonStringify (config) + "\n");
		if (config.port === undefined) {
			console.log ("Can't start " + myProductName + " because there is no port. PagePark sets it in PORT.");
			}
		else {
			davehttp.start (config, handleHttpRequest);
			}
		});
	}

if (require.main === module) {
	startup ();
	}
else { //for testing the pages without a server
	module.exports = {readVaultToMarkdown, getPlaceFromUrl, getMarkdownForFile, findFile, getSection, parseExpression, evalExpression, processText};
	}
