/*  library.js -- 12/5/26 by CC

	The two features that keep what the reader reads: library (every
	Markdown page visited is saved on disk, and served when the page
	can't be fetched) and library-search (the words of all of it,
	searched from a box in the middle of the window).

	First the index by itself, searchIndex.js, with no app: how it
	ranks, and how long it takes with ten thousand made-up pages. The
	numbers are printed.

	Then the real app, on the fixture site behind a small server of our
	own that can be switched off, so a page can fail to come: pages are
	saved as they're read and search results and other kinds of page
	aren't; a saved page is served with its line above it, and Retry
	gets the real one back; Save Page Offline pins a page and keeps its
	pictures; the caps evict the oldest and leave what's pinned; the
	sites the reader names aren't saved; Save This Site Offline walks
	the table of contents two requests at a time, asks before a big
	site, and can be cancelled; the Library lists, finds and removes;
	the palette finds, ranks, opens and lights the match; and all of it
	is still there when the app is started again. An empty tab and a
	page that isn't Markdown come to no harm.

	12/5/26 by CC -- and what the review found: a copy is served at the
	address that was asked for, #fragment and folder's address too; a
	404 isn't answered with the copy; a folder and its index.md are one
	entry; an id that isn't one is refused; the search index's file
	isn't written for a page read again, nor for every page; an index
	file that can't be read is made again, a few hundred pages at a
	turn; what's in a script isn't a page's words; and Save This Site
	Offline stops when what the reader saved is past twice the library's
	size. Run it from the code folder:

		xvfb-run -a node test/library.js

	Pictures go in test/output, or where BONBON_TEST_SHOTS says.  */

const crypto = require ("crypto");
const fs = require ("fs");
const http = require ("http");
const os = require ("os");
const pathTool = require ("path");
const harness = require ("./harness.js");
const searchIndex = require ("../features/library-search/searchIndex.js");

const folderShots = (process.env.BONBON_TEST_SHOTS === undefined) ? pathTool.join (__dirname, "output") : process.env.BONBON_TEST_SHOTS;

function sleep (ms) {
	return (new Promise (function (resolve) {
		setTimeout (resolve, ms);
		}));
	}
function getMs (whenStarted) {
	return (Number (process.hrtime.bigint () - whenStarted) / 1000000);
	}

//the index by itself

function testRanking () {
	const theIndex = searchIndex.createIndex ();
	const theTexts = {
		a: "A long piece about boats. The harbor master keeps a log of every arrival. Nothing here about birds.",
		b: "Notes from a walk. We saw the harbor at noon, and the master of a fishing boat waved.",
		c: "Harbor master is the phrase, right here: the harbor master. Twice.",
		d: "A page about cafés, and the résumé of a barista.",
		e: "Notes from a walk. We saw the harbor at noon, and the master of a fishing boat waved.",
		f: "Harboring a grudge is a different thing altogether."
		};
	function add (id, theTitle, theWhen) {
		theIndex.addDoc ({id, url: "http://example.com/" + id, title: theTitle, site: "http://example.com", when: theWhen, hash: id + "1", text: theTexts [id]});
		}
	add ("a", "Boats", "2026-01-01T00:00:00.000Z");
	add ("b", "A walk, older", "2026-02-01T00:00:00.000Z");
	add ("c", "The Harbor", "2026-01-15T00:00:00.000Z");
	add ("d", "Coffee", "2026-03-01T00:00:00.000Z");
	add ("e", "A walk, newer", "2026-04-01T00:00:00.000Z");
	add ("f", "Grudges", "2026-03-15T00:00:00.000Z");
	function getIds (theText) {
		return (theIndex.search (theText, {limit: 10, getText: function (id) {
			return (theTexts [id]);
			}}).results.map (function (theResult) {
				return (theResult.id);
				}).join (","));
		}
	harness.assert (getIds ("harbor ").indexOf ("c") === 0, "a page with the word in its title should be first, got " + getIds ("harbor ") + ".");
	harness.assert (getIds ("harbor ").split (",").sort ().join (",") === "a,b,c,e", "the whole word harbor is in four pages, got " + getIds ("harbor ") + ".");
	harness.assert (getIds ("harbor").split (",").sort ().join (",") === "a,b,c,e,f", "the last word, still being typed, should match the words that start with it (harboring), got " + getIds ("harbor") + ".");
	harness.assert (getIds ("harb").split (",").length === 5, "a prefix of the last word should match, got " + getIds ("harb") + ".");
	harness.assert (getIds ("harb master").length === 0, "only the last word is a prefix, got " + getIds ("harb master") + ".");
	harness.assert (getIds ("master harbor ").split (",").sort ().join (",") === "a,b,c,e", "two words: every page that has both, got " + getIds ("master harbor ") + ".");
	harness.assert (getIds ("\"harbor master\"").split (",").sort ().join (",") === "a,c", "a quoted phrase: only where the words are side by side, got " + getIds ("\"harbor master\"") + ".");
	harness.assert (getIds ("harbor birds ") === "a", "harbor and birds are both only in one page, got " + getIds ("harbor birds ") + ".");
	harness.assert (getIds ("harbor zebra ").length === 0, "a word that's nowhere means no page.");
	const idsNoon = getIds ("harbor noon ").split (",");
	harness.assert ((idsNoon.length === 2) && (idsNoon [0] === "e") && (idsNoon [1] === "b"), "two pages with the same words come newest first, got " + idsNoon.join (",") + ".");
	const idsUnquoted = getIds ("harbor master ").split (",");
	harness.assert ((idsUnquoted [0] === "c") && (idsUnquoted [1] === "a"), "words side by side as typed rank above the same words apart, after the title match: got " + idsUnquoted.join (",") + ".");
	harness.assert (getIds ("cafes resume ") === "d", "accents are folded, got " + getIds ("cafes resume ") + ".");
	const theResult = theIndex.search ("fishing boa", {getText: function (id) {
		return (theTexts [id]);
		}}).results [0];
	const theHits = theResult.snippetParts.filter (function (thePart) {
		return (thePart.flHit);
		}).map (function (thePart) {
			return (thePart.text);
			});
	harness.assert (theHits.join (",") === "fishing,boat", "the snippet should mark the matched words, got " + JSON.stringify (theResult.snippetParts) + ".");
	theIndex.removeDoc ("c");
	harness.assert (getIds ("\"harbor master\"") === "a", "a removed page isn't found.");
	theIndex.addDoc ({id: "a", url: "http://example.com/a", title: "Boats", site: "http://example.com", when: "2026-05-01T00:00:00.000Z", hash: "a2", text: "Rewritten: only ships now."});
	harness.assert ((getIds ("harbor ").indexOf ("a") === -1) && (getIds ("ships ") === "a"), "a page saved again with other words is found by the new ones only.");
	const theCopy = searchIndex.createIndex ();
	harness.assert (theCopy.load (theIndex.serialize ()), "the index should load from what it wrote.");
	harness.assert (theCopy.search ("harbor noon ", {}).results.map (function (theResult) {
		return (theResult.id);
		}).join (",") === "e,b", "the index read back from its file answers the same.");
	harness.assert (!searchIndex.createIndex ().load (Buffer.from ("not an index at all")), "a file that isn't an index is refused, not crashed on.");
	const theWords = searchIndex.htmlToText ("<p>The evil page <script>window.pwned=1</script>with <STYLE media=\"all\">p {color: red}</STYLE><!-- a hidden-comment --><template><b>stencil</b></template> unique-zebra-word &amp; more.</p><script>never closed"); //12/5/26 by CC
	harness.assert (theWords === "The evil page with unique-zebra-word & more.", "what's in a script, a style, a template or a comment isn't the page's words: " + JSON.stringify (theWords));
	}

function testTenThousandPages () { //answers the numbers, for the report
	const ctPages = 10000;
	var theSeed = 20261205;
	function random () { //the same corpus every run
		theSeed = (theSeed * 1103515245 + 12345) & 0x7fffffff;
		return (theSeed / 0x7fffffff);
		}
	const theSyllables = ["ba", "ke", "li", "mo", "nu", "ra", "se", "ti", "vo", "xu", "da", "fe", "gi", "ho", "ju", "ka", "le", "mi", "no", "pu", "qua", "ris", "tem", "und", "wy"];
	const theVocabulary = [], theSeen = new Set ();
	while (theVocabulary.length < 40000) { //forty thousand made-up words; the low numbers are the common ones
		var theWord = "";
		const ctSyllables = 1 + Math.floor (random () * 4);
		for (var i = 0; i < ctSyllables; i++) {
			theWord += theSyllables [Math.floor (random () * theSyllables.length)];
			}
		if (theSeen.has (theWord)) {
			theWord += theVocabulary.length;
			}
		theSeen.add (theWord);
		theVocabulary.push (theWord);
		}
	function getWord () {
		return (theVocabulary [Math.floor (Math.pow (random (), 4) * theVocabulary.length)]); //a few words most of the time, as in writing
		}
	const theTexts = [];
	var ctWords = 0;
	for (var ixPage = 0; ixPage < ctPages; ixPage++) {
		const ctWordsInPage = 300 + Math.floor (random () * 900);
		const theWords = [];
		for (var i = 0; i < ctWordsInPage; i++) {
			theWords.push (getWord ());
			}
		if ((ixPage % 1000) === 7) { //ten pages have the phrase
			theWords.splice (100, 0, "the", "quick", "brown", "fox");
			}
		if ((ixPage % 500) === 3) { //twenty have its words, apart
			theWords.splice (50, 0, "brown");
			theWords.splice (150, 0, "quick");
			theWords.splice (250, 0, "fox");
			}
		ctWords += ctWordsInPage;
		theTexts.push (theWords.join (" ") + ".");
		}
	const theIndex = searchIndex.createIndex ();
	var whenStarted = process.hrtime.bigint ();
	theTexts.forEach (function (theText, ixPage) {
		theIndex.addDoc ({id: "p" + ixPage, url: "http://example.com/" + ixPage + ".md", title: "Page " + ixPage + " " + theVocabulary [ixPage] + (((ixPage % 2500) === 7) ? " quick fox" : ""), site: "http://example.com", when: new Date (1700000000000 + (ixPage * 60000)).toISOString (), hash: "h" + ixPage, text: theText});
		});
	const msIndexing = getMs (whenStarted);
	const theStats = theIndex.getStats ();
	harness.assert (theStats.ctPages === ctPages, "all " + ctPages + " pages should be in the index.");

	whenStarted = process.hrtime.bigint ();
	const theFile = theIndex.serialize ();
	const msSerialize = getMs (whenStarted);
	whenStarted = process.hrtime.bigint ();
	const theLoaded = searchIndex.createIndex ();
	harness.assert (theLoaded.load (theFile), "the big index should load from its file.");
	const msLoad = getMs (whenStarted);

	whenStarted = process.hrtime.bigint ();
	theLoaded.addDoc ({id: "new", url: "http://example.com/new.md", title: "One more page", site: "http://example.com", when: new Date ().toISOString (), hash: "new", text: theTexts [0] + " zyzzyva"});
	const msAddOne = getMs (whenStarted);
	harness.assert (theLoaded.search ("zyzzyva ", {}).results.length === 1, "a page added to the loaded index is found.");
	theLoaded.removeDoc ("new");
	harness.assert (theLoaded.search ("zyzzyva ", {}).results.length === 0, "and not after it's removed.");

	const theOptions = {limit: 30, getText: function (id) {
		return (theTexts [Number (id.substr (1))]);
		}};
	const theQueries = [
		{name: "a rare word", text: theVocabulary [6000] + " "},
		{name: "the commonest word", text: theVocabulary [0] + " "},
		{name: "two common words", text: theVocabulary [1] + " " + theVocabulary [2] + " "},
		{name: "three words", text: "quick brown fox "},
		{name: "a quoted phrase", text: "\"the quick brown fox\""},
		{name: "a prefix of two letters", text: "ba"},
		{name: "a word and a prefix", text: theVocabulary [3] + " qu"}
		];
	const theTimes = [];
	theQueries.forEach (function (theQuery) {
		var msBest = Infinity, theAnswer;
		for (var i = 0; i < 5; i++) {
			const whenAsked = process.hrtime.bigint ();
			theAnswer = theLoaded.search (theQuery.text, theOptions);
			msBest = Math.min (msBest, getMs (whenAsked));
			}
		theTimes.push ({name: theQuery.name, ms: msBest, ctMatches: theAnswer.ctMatches});
		theQuery.answer = theAnswer;
		});
	const thePhrase = theQueries [4].answer, theThree = theQueries [3].answer;
	harness.assert (thePhrase.ctMatches === 10, "the phrase is in ten of the ten thousand pages, the search found " + thePhrase.ctMatches + ".");
	harness.assert (theThree.ctMatches === 30, "the three words are all in thirty pages, the search found " + theThree.ctMatches + ".");
	const idsTitled = theThree.results.slice (0, 2).map (function (theResult) {
		return (theResult.id);
		}).join (",");
	harness.assert (idsTitled === "p5007,p7", "the two matching pages with two of the words in their titles should lead, the one read last first: got " + idsTitled + ".");
	const idsNext = theThree.results.slice (2, 10).map (function (theResult) {
		return (Number (theResult.id.substr (1)) % 1000);
		}).join (",");
	harness.assert (idsNext === "7,7,7,7,7,7,7,7", "then the pages with the words side by side, before the ones with them apart: got " + idsNext + ".");
	theTimes.forEach (function (theTime) {
		harness.assert (theTime.ms < 1000, "a search for " + theTime.name + " took " + Math.round (theTime.ms) + " ms in 10,000 pages, too long for typing.");
		});
	harness.assert (msIndexing < 120000, "indexing 10,000 pages took " + Math.round (msIndexing / 1000) + " seconds.");

	console.log ("library-search, 10,000 synthetic pages (" + ctWords.toLocaleString () + " words, " + theStats.ctWords.toLocaleString () + " different):");
	console.log ("    indexing: " + Math.round (msIndexing) + " ms in all, " + (msIndexing / ctPages).toFixed (3) + " ms a page; one more page added to the full index: " + msAddOne.toFixed (2) + " ms");
	console.log ("    index file: " + (theFile.length / (1024 * 1024)).toFixed (1) + " MB; written in " + Math.round (msSerialize) + " ms, read in " + Math.round (msLoad) + " ms");
	theTimes.forEach (function (theTime) {
		console.log ("    query, " + theTime.name + ": " + theTime.ms.toFixed (1) + " ms (" + theTime.ctMatches.toLocaleString () + " pages matched, the best 30 returned with snippets)");
		});
	}

//the app

function startSwitchableServer (theFolder) { //the harness's server behind one of ours that can be told to fail: {origin, urlHome, requests, state, close}; state.flDown makes every answer a 503 (or state.statusDown), state.gone is the paths that are answered with a 404, state.maxActivePages is the most .md requests seen at once

	/*  The harness's server picks its own port and can't be made to
		answer with an error, and a server that's closed can't come back
		on the same port. So the app talks to this one, which passes
		each request on, and writes its own address where the inner
		server wrote its own (the table of contents has whole
		addresses).  */

	return (harness.startServer ((theFolder === undefined) ? undefined : {folder: theFolder}).then (function (theInner) {
		const theState = {flDown: false, statusDown: 503, gone: [], ctActivePages: 0, maxActivePages: 0};
		const theRequests = [];
		var theOrigin;
		const theServer = http.createServer (function (req, res) {
			const flPage = req.url.split ("?") [0].endsWith (".md");
			theRequests.push ({method: req.method, path: req.url, accept: req.headers.accept});
			if (theState.flDown) {
				res.writeHead (theState.statusDown, {"Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store"});
				res.end ("The test's server is switched off.");
				return;
				}
			if (theState.gone.indexOf (req.url.split ("?") [0]) !== -1) { //12/5/26 by CC -- the page was taken down
				res.writeHead (404, {"Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store"});
				res.end ("The test's server has no such page any more.");
				return;
				}
			if (flPage) {
				theState.ctActivePages++;
				theState.maxActivePages = Math.max (theState.maxActivePages, theState.ctActivePages);
				}
			function done () {
				if (flPage) {
					theState.ctActivePages--;
					}
				}
			http.get (theInner.origin + req.url, {headers: (req.headers.accept === undefined) ? {} : {accept: req.headers.accept}}, function (theResponse) {
				const theChunks = [];
				theResponse.on ("data", function (theChunk) {
					theChunks.push (theChunk);
					});
				theResponse.on ("end", function () {
					var theBody = Buffer.concat (theChunks);
					const theHeaders = {};
					["content-type", "content-location", "cache-control"].forEach (function (theName) {
						if (theResponse.headers [theName] !== undefined) {
							theHeaders [theName] = theResponse.headers [theName];
							}
						});
					if (/markdown|opml|json|xml|text\//.test (String (theResponse.headers ["content-type"]))) {
						theBody = Buffer.from (theBody.toString ().split (theInner.origin).join (theOrigin));
						}
					theHeaders ["content-length"] = theBody.length;
					setTimeout (function () { //a server takes a moment; long enough that two requests at once are seen to be two
						res.writeHead (theResponse.statusCode, theHeaders);
						res.end (theBody);
						done ();
						}, (flPage) ? 15 : 0);
					});
				}).on ("error", function (err) {
					res.writeHead (502, {"Content-Type": "text/plain"});
					res.end (err.message);
					done ();
					});
			});
		return (new Promise (function (resolve, reject) {
			theServer.on ("error", reject);
			theServer.listen (0, "127.0.0.1", function () {
				theOrigin = "http://localhost:" + theServer.address ().port;
				resolve ({
					origin: theOrigin,
					urlHome: theOrigin + "/",
					requests: theRequests,
					state: theState,
					close: function () {
						return (new Promise (function (resolveClose) {
							theServer.close (function () {
								theInner.close ().then (resolveClose);
								});
							theServer.closeAllConnections ();
							}));
						}
					});
				});
			}));
		}));
	}

function makeBigSite () { //a folder with a site of 520 pages: 510 in the root's table of contents and 10 in a folder's, which the root's includes
	const theFolder = fs.mkdtempSync (pathTool.join (os.tmpdir (), "bonbon-library-site-"));
	fs.mkdirSync (pathTool.join (theFolder, ".well-known"), {recursive: true});
	fs.mkdirSync (pathTool.join (theFolder, "p"), {recursive: true});
	fs.mkdirSync (pathTool.join (theFolder, "sub", ".well-known"), {recursive: true});
	fs.writeFileSync (pathTool.join (theFolder, "index.md"), "---\ntitle: Big Site Home\n---\n\n# {{page.title}}\n\nA site with a great many pages. big-site-home-marker\n");
	var opmltext = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<opml version=\"2.0\">\n\t<head><title>Big Site</title></head>\n\t<body>\n";
	for (var i = 1; i <= 510; i++) {
		fs.writeFileSync (pathTool.join (theFolder, "p", i + ".md"), "---\ntitle: Big page " + i + "\n---\n\n# {{page.title}}\n\nThis is page number " + i + " of the big site.\n");
		opmltext += "\t\t<outline text=\"Page " + i + "\" url=\"[%origin%]/p/" + i + ".md\"/>\n";
		}
	opmltext += "\t\t<outline text=\"The folder\" type=\"include\" url=\"[%origin%]/sub/.well-known/toc.opml\"/>\n\t\t</body>\n\t</opml>\n";
	fs.writeFileSync (pathTool.join (theFolder, ".well-known", "toc.opml"), opmltext);
	var subtext = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<opml version=\"2.0\">\n\t<head><title>The folder</title></head>\n\t<body>\n";
	for (var i = 1; i <= 10; i++) {
		fs.writeFileSync (pathTool.join (theFolder, "sub", "s" + i + ".md"), "---\ntitle: Folder page " + i + "\n---\n\nIn the folder, page " + i + ".\n");
		subtext += "\t\t<outline text=\"Folder page " + i + "\" url=\"[%origin%]/sub/s" + i + ".md\"/>\n";
		}
	subtext += "\t\t</body>\n\t</opml>\n";
	fs.writeFileSync (pathTool.join (theFolder, "sub", ".well-known", "toc.opml"), subtext);
	return (theFolder);
	}

function getList (theApp) {
	return (harness.evaluate (theApp, function () {
		return (bonbon.invoke ("library.getList"));
		}));
	}
function findPage (theList, urlEnd) {
	return (theList.pages.find (function (thePage) {
		return (thePage.url.endsWith (urlEnd));
		}));
	}
async function waitForList (theApp, isSo, theMessage) { //until the library's list is as isSo says; answers the list
	const whenStarted = Date.now ();
	var theList;
	while ((Date.now () - whenStarted) < 15000) {
		theList = await getList (theApp);
		if (isSo (theList)) {
			return (theList);
			}
		await sleep (100);
		}
	throw new Error ("Assertion failed: " + theMessage + " The library has " + JSON.stringify (theList.pages.map (function (thePage) {
		return (thePage.url.replace (/^https?:\/\/[^\/]+/, "") + ((thePage.flPinned) ? " (pinned)" : ""));
		})) + ".");
	}
function waitForText (theApp, theSelector, theText, theTimeout) {
	return (theApp.page.waitForFunction (function (theParams) {
		const theElement = document.querySelector (theParams.selector);
		return ((theElement !== null) && (theElement.textContent.indexOf (theParams.text) !== -1));
		}, {selector: theSelector, text: theText}, {timeout: (theTimeout === undefined) ? 15000 : theTimeout}).catch (function (err) {
			throw new Error ("waited for \"" + theText + "\" in " + theSelector + " and it didn't come.");
			}));
	}
function search (theApp, theText) {
	return (harness.evaluate (theApp, function (theText) {
		return (bonbon.invoke ("library-search.search", theText));
		}, theText));
	}
function getPagesFolder (dataFolder) {
	return (pathTool.join (dataFolder, "features", "library", "pages"));
	}

harness.runTest ("library", async function () {
	testRanking ();
	testTenThousandPages ();

	const theServer = await startSwitchableServer ();
	const dataFolder = fs.mkdtempSync (pathTool.join (os.tmpdir (), "bonbon-library-data-"));
	const folderBigSite = makeBigSite ();
	var theBigServer;
	var theApp = await harness.launchApp ({server: theServer, dataFolder});
	const theOrigin = theServer.origin;
	try {
		await harness.waitForPage (theApp, {text: "Welcome to the BonBon test site"});

		//a page that's read is kept, as it was fetched

		var theList = await waitForList (theApp, function (theList) {
			return (theList.pages.length === 1);
			}, "the home page should be saved a moment after it's read.");
		var theHome = theList.pages [0];
		harness.assert ((theHome.url === theOrigin + "/index.md") && (theHome.title === "Fixture Home") && (theHome.site === theOrigin) && !theHome.flPinned && (theHome.size > 500), "the home page's entry should have its address, title, site and size: " + JSON.stringify (theHome));
		const theHomeFile = JSON.parse (fs.readFileSync (pathTool.join (getPagesFolder (dataFolder), theHome.id + ".json")).toString ());
		harness.assert ((theHomeFile.source.indexOf ("title: Fixture Home") !== -1) && (theHomeFile.html.indexOf ("<h1") !== -1) && (theHomeFile.frontMatter.author === "Test Author") && (theHomeFile.frontMatter.pubDate.libraryDate === "2026-11-01T09:00:00.000Z") && !isNaN (new Date (theHomeFile.when).getTime ()), "the page's file should hold its source, html, front matter and the time it was fetched.");
		await sleep (500); //index.json is written a little after
		const theIndexFile = JSON.parse (fs.readFileSync (pathTool.join (dataFolder, "features", "library", "index.json")).toString ());
		harness.assert (theIndexFile.pages [theHome.id].url === theHome.url, "index.json should list the page.");

		//12/5/26 by CC -- an id that isn't a page's is refused, whatever it is

		const theRefusals = await harness.evaluate (theApp, async function () {
			return ([await bonbon.invoke ("library.setPinned", "__proto__", true), await bonbon.invoke ("library.removePage", "__proto__"), await bonbon.invoke ("library.setPinned", "constructor", true), await bonbon.invoke ("library.removePage", {toString: "x"}), await bonbon.invoke ("library.removeSite", {}), await bonbon.invoke ("library.removeSite", undefined)]);
			});
		harness.assert (JSON.stringify (theRefusals) === "[false,false,false,false,0,0]", "setPinned, removePage and removeSite should refuse what isn't an id or a site: " + JSON.stringify (theRefusals));
		theList = await getList (theApp);
		harness.assert ((theList.pages.length === 1) && !theList.pages [0].flPinned, "and the library is as it was.");

		//the commands are where the spec says, with its keys and no others

		const theFileMenu = await harness.getMenuItems (theApp, "File");
		const itemSavePage = theFileMenu.find (function (theItem) {
			return (theItem.label === "Save Page Offline");
			});
		const itemSaveSite = theFileMenu.find (function (theItem) {
			return (theItem.label === "Save This Site Offline...");
			});
		harness.assert ((itemSavePage !== undefined) && (itemSavePage.accelerator === "CmdOrCtrl+S") && itemSavePage.enabled, "File should have Save Page Offline, CmdOrCtrl+S, enabled on a Markdown page.");
		harness.assert ((itemSaveSite !== undefined) && (itemSaveSite.accelerator === undefined), "File should have Save This Site Offline..., with no key.");
		const itemSearch = (await harness.getMenuItems (theApp, "History")).find (function (theItem) {
			return (theItem.label === "Search Everything I've Read");
			});
		harness.assert ((itemSearch !== undefined) && (itemSearch.accelerator === "CmdOrCtrl+K"), "History should have Search Everything I've Read, CmdOrCtrl+K.");

		//search results aren't kept, nor what isn't a Markdown page; and nothing is harmed on those, or an empty tab

		await harness.openUrl (theApp, "/search?q=harbor", {text: "Welcome aboard"});
		await harness.openUrl (theApp, "/rss.xml", {text: "rss"});
		harness.assert ((await harness.runCommand (theApp, "library.savePage")) === false, "Save Page Offline should be disabled on an XML file.");
		harness.assert ((await harness.runCommand (theApp, "library.saveSite")) === false, "Save This Site Offline should be disabled on an XML file.");
		harness.assert ((await theApp.page.locator (".divLibraryBanner").count ()) === 0, "there's no offline line on an XML file.");
		await harness.openUrl (theApp, "/images/harbor.png");
		await theApp.page.waitForSelector (".imgView");
		harness.assert ((await harness.runCommand (theApp, "library.savePage")) === false, "Save Page Offline should be disabled on a picture.");
		await harness.evaluate (theApp, function () {
			bonbon.newTab ();
			});
		await sleep (300); //the menu bar hears a moment later
		harness.assert ((await harness.runCommand (theApp, "library.savePage")) === false, "Save Page Offline should be disabled in an empty tab.");
		harness.assert ((await harness.runCommand (theApp, "library.saveSite")) === false, "Save This Site Offline should be disabled in an empty tab.");
		harness.assert ((await harness.getMenuItems (theApp, "File")).find (function (theItem) {
			return (theItem.label === "Save Page Offline");
			}).enabled === false, "and gray in the menu.");
		harness.assert ((await harness.pressAccelerator (theApp, "CmdOrCtrl+K")) === "Search Everything I've Read", "CmdOrCtrl+K should be the search.");
		await theApp.page.waitForSelector (".divLibrarySearchPalette .inputLibrarySearch");
		await theApp.page.keyboard.type ("harbor");
		await theApp.page.waitForSelector (".divLibrarySearchRow");
		await harness.pressKey (theApp, "Escape");
		harness.assert ((await theApp.page.locator (".divLibrarySearchPalette").count ()) === 0, "Escape should close the search box.");
		harness.assert ((await harness.runCommand (theApp, "library.show")) === true, "the Library should open in an empty tab.");
		await theApp.page.waitForSelector (".divLibraryRow");
		await harness.pressKey (theApp, "Escape");
		harness.assert ((await theApp.page.locator (".divLibraryPanel").count ()) === 0, "Escape should close the Library.");
		harness.assert ((await harness.getState (theApp)).url === undefined, "the empty tab should still be empty.");
		await harness.evaluate (theApp, function () {
			bonbon.closeTab ();
			});
		await harness.openUrl (theApp, "/2026/11/02/welcome.md", {text: "welcome-aboard-marker"});
		await harness.openUrl (theApp, "/2026/11/09/longread.md", {text: "longread-bottom-marker"});
		theList = await waitForList (theApp, function (theList) {
			return (findPage (theList, "/longread.md") !== undefined);
			}, "the long read should be saved.");
		harness.assert (theList.pages.length === 3, "three Markdown pages were read, and the search results, the feed and the picture aren't kept: the library has " + theList.pages.length + ".");
		harness.assert (!theList.pages.some (function (thePage) {
			return ((thePage.url.indexOf ("/search") !== -1) || (thePage.url.indexOf ("rss.xml") !== -1) || (thePage.url.indexOf (".png") !== -1));
			}), "no search results, feed or picture in the library.");

		//the server goes away: the copy is served, with its line; a page never read still fails

		theServer.state.flDown = true;
		await harness.openUrl (theApp, "/2026/11/02/welcome.md", {text: "welcome-aboard-marker"});
		await waitForText (theApp, ".divLibraryBanner", "Offline copy saved ");
		harness.assert ((await theApp.page.locator (".divLibraryBanner .divLibraryBannerRetry").textContent ()) === "Retry", "the line should have Retry.");
		harness.assert ((await theApp.page.getAttribute (".divLibraryBanner", "title")).indexOf ("switched off") !== -1, "the line's tool tip should say why the page didn't come, in the server's words.");
		harness.assert ((await harness.getPageText (theApp)).indexOf ("Offline copy") === -1, "the line is above the page, not in it.");
		harness.assert ((await harness.getState (theApp)).title === "Welcome aboard", "the copy's front matter should name the tab.");
		await harness.screenshot (theApp, pathTool.join (folderShots, "13-14-library-offline-copy.png"));

		//12/5/26 by CC -- the copy is answered at the address that was asked for: a heading's, and the folder's

		const urlHeading = theOrigin + "/2026/11/09/longread.md#a-level-four-heading";
		await harness.openUrl (theApp, urlHeading, {text: "longread-bottom-marker"});
		await waitForText (theApp, ".divLibraryBanner", "Offline copy saved ");
		await theApp.page.waitForFunction (function () {
			return (window.scrollY > 500);
			}, undefined, {timeout: 5000}).catch (function () {
				});
		var theState = await harness.getState (theApp);
		harness.assert (theState.url === urlHeading, "the copy should be at the address that was asked for, its #fragment too, the tab is on " + theState.url + ".");
		harness.assert (theState.scrollY > 500, "and the page should be scrolled to the heading, as it is when it comes from the server: scrollY is " + theState.scrollY + ".");
		await harness.openUrl (theApp, "/", {text: "Welcome to the BonBon test site"});
		await waitForText (theApp, ".divLibraryBanner", "Offline copy saved ");
		theState = await harness.getState (theApp);
		harness.assert (theState.url === theOrigin + "/", "the site's root, read as the root, should be answered as the root from the copy kept under index.md: the tab is on " + theState.url + ".");
		harness.assert ((await harness.evaluate (theApp, function () {
			return (currentTab ().urlContentLocation);
			})) === theOrigin + "/index.md", "with the file's address beside it, as the server says it.");
		await harness.openUrl (theApp, "/index.md", {text: "Welcome to the BonBon test site"});
		await waitForText (theApp, ".divLibraryBanner", "Offline copy saved ");
		harness.assert ((await harness.getState (theApp)).url === theOrigin + "/index.md", "and index.md is the same copy, at its own address.");
		harness.assert ((await getList (theApp)).pages.length === 3, "the root and index.md are one entry in the library.");
		await harness.openUrl (theApp, "/2026/11/02/welcome.md", {text: "welcome-aboard-marker"});
		await waitForText (theApp, ".divLibraryBanner", "Offline copy saved ");

		await theApp.page.fill (".inputAddress", theOrigin + "/2026/11/16/formatting.md"); //never read, so there's no copy: the app's own dialog, and the tab stays where it was
		await theApp.page.press (".inputAddress", "Enter");
		await theApp.page.waitForSelector ("#idAlertDialogOkButton", {state: "visible"});
		harness.assert ((await theApp.page.locator (".divAlertDialog .divPrompt").first ().textContent ()).length > 0, "a page that was never read fails as it always did, with a dialog.");
		await theApp.page.click ("#idAlertDialogOkButton");
		await theApp.page.waitForSelector (".divAlertDialog", {state: "hidden"});
		harness.assert ((await harness.getState (theApp)).url.endsWith ("/welcome.md"), "and the tab stays on the page it had.");
		await theApp.page.click (".divLibraryBannerRetry"); //still down: the copy again
		await sleep (600);
		await waitForText (theApp, ".divLibraryBanner", "Offline copy saved ");
		theServer.state.flDown = false;
		await theApp.page.click (".divLibraryBannerRetry"); //back: the page itself, and no line
		await theApp.page.waitForSelector (".divLibraryBanner", {state: "detached"});
		harness.assert ((await harness.getPageText (theApp)).indexOf ("welcome-aboard-marker") !== -1, "Retry should bring the real page back.");

		//12/5/26 by CC -- a page the server says is gone isn't answered with its copy: the reader is told, as always. A server that says "not now" is

		theServer.state.gone.push ("/2026/11/09/longread.md");
		await theApp.page.fill (".inputAddress", theOrigin + "/2026/11/09/longread.md");
		await theApp.page.press (".inputAddress", "Enter");
		await theApp.page.waitForSelector ("#idAlertDialogOkButton", {state: "visible"});
		harness.assert ((await theApp.page.locator (".divAlertDialog .divPrompt").first ().textContent ()).length > 0, "a page that's gone from the server (404) should fail with the app's dialog, though the library has a copy.");
		await theApp.page.click ("#idAlertDialogOkButton");
		await theApp.page.waitForSelector (".divAlertDialog", {state: "hidden"});
		harness.assert ((await harness.getState (theApp)).url.endsWith ("/welcome.md") && ((await theApp.page.locator (".divLibraryBanner").count ()) === 0), "the tab stays on the page it had, and nothing says offline copy.");
		harness.assert (findPage (await getList (theApp), "/longread.md") !== undefined, "the copy is still in the library.");
		theServer.state.gone.length = 0;
		theServer.state.flDown = true;
		theServer.state.statusDown = 429;
		await harness.openUrl (theApp, "/2026/11/09/longread.md", {text: "longread-bottom-marker"});
		await waitForText (theApp, ".divLibraryBanner", "Offline copy saved ");
		theServer.state.statusDown = 503;
		theServer.state.flDown = false;
		await harness.openUrl (theApp, "/2026/11/02/welcome.md", {text: "welcome-aboard-marker"});
		await theApp.page.waitForSelector (".divLibraryBanner", {state: "detached"});

		//Save Page Offline pins the page and keeps its pictures

		harness.assert ((await harness.pressAccelerator (theApp, "CmdOrCtrl+S")) === "Save Page Offline", "CmdOrCtrl+S should be Save Page Offline.");
		await waitForText (theApp, ".divLibraryStatus", "Saved for reading offline, with its picture.");
		theList = await getList (theApp);
		var theWelcome = findPage (theList, "/welcome.md");
		harness.assert (theWelcome.flPinned && (theWelcome.ctImages === 1), "the saved page should be pinned and have its one picture: " + JSON.stringify (theWelcome));
		const theImages = fs.readdirSync (getPagesFolder (dataFolder)).filter (function (fname) {
			return (fname.endsWith (".img") && (fname.indexOf (theWelcome.id) === 0));
			});
		harness.assert (theImages.length === 1, "the picture should be a file of its own beside the page's.");
		harness.assert (fs.readFileSync (pathTool.join (getPagesFolder (dataFolder), theImages [0])).equals (fs.readFileSync (pathTool.join (harness.folderFixtures, "images", "harbor.png"))), "and be the picture, byte for byte.");
		theServer.state.flDown = true;
		await harness.evaluate (theApp, function () {
			document.documentElement.dataset.theme = "dark"; //the stylesheet's dark variant, for the picture of the line in a dark page
			bonbon.reload ();
			});
		await waitForText (theApp, ".divLibraryBanner", "Offline copy saved ");
		const thePicture = await harness.evaluate (theApp, function () {
			const theImage = document.querySelector (".divPage img");
			return ({src: theImage.src.substr (0, 22), width: theImage.naturalWidth, flComplete: theImage.complete});
			});
		harness.assert ((thePicture.src === "data:image/png;base64,") && (thePicture.width > 0), "offline, the saved page's picture should come from the library as a data: address and draw: " + JSON.stringify (thePicture));
		await harness.screenshot (theApp, pathTool.join (folderShots, "13-14-library-offline-copy-dark.png"));
		await harness.evaluate (theApp, function () {
			delete document.documentElement.dataset.theme;
			});
		theServer.state.flDown = false;

		//the caps: the oldest goes, a pinned page stays

		await harness.setPref (theApp, "library.maxPages", 1);
		theList = await waitForList (theApp, function (theList) {
			return (theList.pages.length === 2);
			}, "with room for one page, the newest unpinned one and the pinned one should be left.");
		harness.assert ((findPage (theList, "/welcome.md") !== undefined) && (findPage (theList, "/longread.md") !== undefined), "the pinned page and the page read last should be the two.");
		harness.assert (!fs.existsSync (pathTool.join (getPagesFolder (dataFolder), theHome.id + ".json")), "the evicted page's file should be gone.");
		await harness.openUrl (theApp, "/about.md", {text: "Colophon"});
		theList = await waitForList (theApp, function (theList) {
			return ((findPage (theList, "/about.md") !== undefined) && (theList.pages.length === 2));
			}, "a page read when the library is full should push out the oldest unpinned one.");
		harness.assert ((findPage (theList, "/welcome.md") !== undefined) && (findPage (theList, "/longread.md") === undefined), "the pinned page should still be there, and the long read gone.");
		await harness.setPref (theApp, "library.maxPages", 2000);

		//the reader's prefs: sites not to save, and off

		await harness.evaluate (theApp, function () {
			bonbon.showPreferences ();
			});
		harness.assert ((await theApp.page.locator (".divPref[data-key='library.flOn'], .divPref[data-key='library.maxPages'], .divPref[data-key='library.maxMegabytes'], .divPref[data-key='library.sitesNotSaved']").count ()) === 4, "the Preferences panel should have the library's four.");
		harness.assert (await theApp.page.isChecked (".inputPref[data-key='library.flOn']"), "keeping pages should be on to start with.");
		await theApp.page.fill (".inputPref[data-key='library.sitesNotSaved']", "example.com, LOCALHOST");
		await theApp.page.dispatchEvent (".inputPref[data-key='library.sitesNotSaved']", "change");
		await harness.evaluate (theApp, function () {
			bonbon.hidePreferences ();
			});
		await harness.openUrl (theApp, "/2026/12/01/macros.md", {text: "Macros"});
		await sleep (1200);
		harness.assert (findPage (await getList (theApp), "/macros.md") === undefined, "a page from a site the reader named shouldn't be saved.");
		await harness.setPref (theApp, "library.sitesNotSaved", "");
		await harness.setPref (theApp, "library.flOn", false);
		await harness.openUrl (theApp, "/2026/11/23/feeds.md", {text: "Feeds"});
		await sleep (1200);
		harness.assert (findPage (await getList (theApp), "/feeds.md") === undefined, "nothing should be saved while the library is off.");
		await harness.setPref (theApp, "library.flOn", true);

		//Save This Site Offline: the table of contents, two at a time

		await harness.openUrl (theApp, "/", {text: "Welcome to the BonBon test site"});
		theServer.state.maxActivePages = 0;
		const ctRequestsBefore = theServer.requests.length;
		await harness.clickMenuItem (theApp, "File", "Save This Site Offline...");
		await waitForText (theApp, ".divLibraryStatus", "Saved 7 pages from " + theOrigin.substr (7) + " for reading offline.");
		theList = await getList (theApp);
		harness.assert (theList.pages.length === 7, "the library should have the site's seven pages, the home page once though it was read at the site's root and saved as index.md: it has " + theList.pages.length + "."); //12/5/26 by CC -- it was eight
		const theTocPages = ["/index.md", "/welcome.md", "/longread.md", "/formatting.md", "/feeds.md", "/macros.md", "/about.md"];
		theTocPages.forEach (function (urlEnd) {
			const thePage = findPage (theList, urlEnd);
			harness.assert ((thePage !== undefined) && thePage.flPinned, "the site's " + urlEnd + " should be saved, and pinned.");
			});
		harness.assert ((theServer.state.maxActivePages >= 1) && (theServer.state.maxActivePages <= 2), "the site should be asked for two pages at a time at most, it saw " + theServer.state.maxActivePages + ".");
		const ctPageRequests = theServer.requests.slice (ctRequestsBefore).filter (function (theRequest) {
			return (theRequest.path.endsWith (".md"));
			}).length;
		harness.assert (ctPageRequests === 7, "seven pages, seven requests: there were " + ctPageRequests + ".");

		//the palette

		await harness.pressAccelerator (theApp, "CmdOrCtrl+K");
		await theApp.page.waitForSelector (".divLibrarySearchPalette .inputLibrarySearch");
		await waitForText (theApp, ".divLibrarySearchFooter", "pages you've read");
		harness.assert ((await theApp.page.locator (".divLibrarySearchRow").count ()) === 0, "with nothing typed nothing is listed.");
		await theApp.page.keyboard.type ("welcome");
		await waitForText (theApp, ".divLibrarySearchRow.selected .divLibrarySearchTitle", "Welcome aboard");
		var theRows = await harness.evaluate (theApp, function () {
			return (Array.from (document.querySelectorAll (".divLibrarySearchRow")).map (function (theRow) {
				return ({
					title: theRow.querySelector (".divLibrarySearchTitle").textContent,
					facts: theRow.querySelector (".divLibrarySearchFacts").textContent,
					snippet: (theRow.querySelector (".divLibrarySearchSnippet") === null) ? "" : theRow.querySelector (".divLibrarySearchSnippet").textContent,
					hits: Array.from (theRow.querySelectorAll (".bLibrarySearchHit")).map (function (theHit) {
						return (theHit.textContent);
						}),
					flSelected: theRow.classList.contains ("selected")
					});
				}));
			});
		harness.assert ((theRows.length >= 2) && (theRows [0].title === "Welcome aboard") && theRows [0].flSelected, "the page with the word in its title should be first, and selected: " + JSON.stringify (theRows.map (function (theRow) {
			return (theRow.title);
			})));
		harness.assert (theRows.some (function (theRow) {
			return (theRow.title === "Fixture Home");
			}), "the home page has the word in its text, so it's listed too.");
		harness.assert (theRows.filter (function (theRow) {
			return (theRow.title === "Fixture Home");
			}).length === 1, "once: the site's root and its index.md are one page."); //12/5/26 by CC
		harness.assert (theRows [0].snippet.indexOf ("Welcome aboard") !== 0, "a page that starts with its title as a heading shouldn't say it again in the snippet: " + theRows [0].snippet);
		harness.assert ((theRows [0].facts.indexOf (theOrigin.substr (7)) === 0) && (theRows [0].facts.indexOf ("read ") !== -1), "a result should say its site and when it was read: " + theRows [0].facts);
		harness.assert ((theRows [0].hits.length >= 1) && theRows [0].hits.every (function (theHit) {
			return (theHit.toLowerCase () === "welcome");
			}), "the matched words should be marked: " + JSON.stringify (theRows [0].hits));
		harness.assert (theRows [1].snippet.toLowerCase ().indexOf ("welcome") !== -1, "a result should show a piece of the page around the match: " + theRows [1].snippet);
		await harness.screenshot (theApp, pathTool.join (folderShots, "13-14-library-search-palette.png"));
		await harness.pressKey (theApp, "ArrowDown");
		harness.assert ((await theApp.page.locator (".divLibrarySearchRow.selected .divLibrarySearchTitle").textContent ()) === theRows [1].title, "the down arrow should move to the second result.");
		await harness.pressKey (theApp, "ArrowUp");
		harness.assert ((await theApp.page.locator (".divLibrarySearchRow.selected .divLibrarySearchTitle").textContent ()) === "Welcome aboard", "the up arrow should move back.");

		await theApp.page.fill (".inputLibrarySearch", "\"middle marker\" longr"); //a phrase, and a word still being typed
		await waitForText (theApp, ".divLibrarySearchRow.selected .divLibrarySearchTitle", "The long read");
		harness.assert ((await theApp.page.locator (".divLibrarySearchRow").count ()) === 1, "only the long read has that phrase.");
		await harness.evaluate (theApp, function () {
			document.documentElement.dataset.theme = "dark"; //the match is lit in the page, so it's pictured in a dark one
			});
		await harness.pressKey (theApp, "Enter");
		await harness.waitForPage (theApp, {url: "/2026/11/09/longread.md", text: "longread-middle-marker"});
		await theApp.page.waitForFunction (function () {
			return (CSS.highlights.has ("library-search-hit"));
			});
		const theHit = await harness.evaluate (theApp, function () {
			const theRange = Array.from (CSS.highlights.get ("library-search-hit")) [0];
			const theRect = theRange.getBoundingClientRect ();
			return ({text: theRange.toString (), top: theRect.top, bottom: theRect.bottom, scrollY: window.scrollY, innerHeight: window.innerHeight, chromeHeight: document.querySelector (".divChrome").getBoundingClientRect ().bottom});
			});
		harness.assert (theHit.text === "middle marker", "the first match in the opened page should be lit, the phrase: " + JSON.stringify (theHit.text));
		harness.assert ((theHit.scrollY > 500) && (theHit.top > theHit.chromeHeight) && (theHit.bottom < theHit.innerHeight), "the page should be scrolled so the match is in view under the chrome: " + JSON.stringify (theHit));
		harness.assert ((await theApp.page.locator (".divLibrarySearchPalette").count ()) === 0, "opening a result closes the box.");
		await harness.screenshot (theApp, pathTool.join (folderShots, "13-14-library-search-match-dark.png"));
		await theApp.page.waitForFunction (function () {
			return (!CSS.highlights.has ("library-search-hit"));
			}, undefined, {timeout: 6000});
		harness.assert ((await theApp.page.locator (".divPage mark").count ()) === 0, "lighting the match shouldn't have added anything to the page.");
		await harness.evaluate (theApp, function () {
			delete document.documentElement.dataset.theme;
			});

		const ctTabsBefore = (await harness.getState (theApp)).ctTabs; //Cmd-Return, or Ctrl: a new tab
		await harness.pressAccelerator (theApp, "CmdOrCtrl+K");
		await theApp.page.waitForSelector (".inputLibrarySearch");
		await theApp.page.keyboard.type ("colophon");
		await waitForText (theApp, ".divLibrarySearchRow.selected .divLibrarySearchTitle", "About");
		await harness.pressKey (theApp, (process.platform === "darwin") ? "Meta+Enter" : "Control+Enter");
		await harness.waitForPage (theApp, {url: "/about.md", text: "Colophon"});
		harness.assert ((await harness.getState (theApp)).ctTabs === ctTabsBefore + 1, "Cmd-Return should open the result in a new tab.");
		await harness.evaluate (theApp, function () {
			bonbon.closeTab ();
			});

		var theAnswer = await search (theApp, "nosuchwordanywhere ");
		harness.assert ((theAnswer.results.length === 0) && (theAnswer.ctPages === 7), "a word that's nowhere finds nothing; seven pages are indexed, the index says " + theAnswer.ctPages + ".");
		theAnswer = await search (theApp, "harbor");
		harness.assert ((theAnswer.results.length === 1) && (theAnswer.results [0].title === "Fixture Home"), "harbor is in the words of the home page, and the home page is in the library once: " + theAnswer.results.length + "."); //12/5/26 by CC -- there were two, the root and index.md
		console.log ("library-search, in the app, 7 pages: a search with snippets read from disk took " + theAnswer.ms.toFixed (1) + " ms.");

		//12/5/26 by CC -- the index's file is written when there's enough to write, not for every page, and never for a page read again with the words it had

		await harness.evaluate (theApp, function () {
			return (bonbon.invoke ("library-search.flush"));
			});
		const pathIndexFile = pathTool.join (dataFolder, "features", "library-search", "index.bin");
		const theIndexFileBefore = fs.statSync (pathIndexFile);
		const whenWelcomeBefore = findPage (await getList (theApp), "/welcome.md").when;
		await harness.openUrl (theApp, "/2026/11/02/welcome.md", {text: "welcome-aboard-marker"});
		await waitForList (theApp, function (theList) {
			return (findPage (theList, "/welcome.md").when !== whenWelcomeBefore);
			}, "the page read again should be saved again.");
		await sleep (2600); //longer than the index ever waited to write
		var theSearchStats = await harness.evaluate (theApp, function () {
			return (bonbon.invoke ("library-search.getStats"));
			});
		harness.assert (theSearchStats.ctUnwritten === 0, "a page read again with the same words changes nothing in the index: " + JSON.stringify (theSearchStats));
		harness.assert (fs.statSync (pathIndexFile).mtimeMs === theIndexFileBefore.mtimeMs, "and the index's file shouldn't be written again.");
		theAnswer = await search (theApp, "welcome aboard ");
		harness.assert (theAnswer.results [0].when !== whenWelcomeBefore, "though the search knows the page was read just now.");

		//the Library: what's kept, found by title, removed

		harness.assert ((await harness.runCommand (theApp, "library.show")) === true, "Library... should run.");
		await theApp.page.waitForSelector (".divLibraryRow");
		harness.assert ((await theApp.page.locator (".divLibraryRow").count ()) === 7, "the Library should list the seven pages.");
		harness.assert ((await theApp.page.locator (".divLibrarySiteName").textContent ()) === theOrigin.substr (7), "under their site.");
		harness.assert (/^7 pages, [0-9.]+ (KB|MB) on disk$/.test (await theApp.page.locator (".divLibrarySummary").textContent ()), "with what they take on disk: " + (await theApp.page.locator (".divLibrarySummary").textContent ()));
		harness.assert ((await theApp.page.locator (".divLibraryRow .buttonLibraryPin.pinned").count ()) === 7, "all seven pinned, since the site was saved.");
		await harness.screenshot (theApp, pathTool.join (folderShots, "13-14-library-view.png"));
		await theApp.page.fill (".inputLibraryFilter", "long re");
		harness.assert ((await theApp.page.locator (".divLibraryRow").count ()) === 1, "the box should find one page by its title.");
		harness.assert ((await theApp.page.locator (".divLibraryRow .aLibraryTitle").textContent ()) === "The long read", "the long read.");
		await theApp.page.fill (".inputLibraryFilter", "zzz");
		harness.assert ((await theApp.page.locator (".divLibraryRow").count ()) === 0, "and none when no title has it.");
		await theApp.page.fill (".inputLibraryFilter", "long re");
		await theApp.page.click (".divLibraryRow .buttonLibraryRemove");
		theList = await waitForList (theApp, function (theList) {
			return (theList.pages.length === 6);
			}, "the x should remove the page.");
		harness.assert (findPage (theList, "/longread.md") === undefined, "the long read should be gone from the library.");
		theAnswer = await search (theApp, "longread ");
		harness.assert (theAnswer.results.length === 0, "and from the search index, as soon as it's removed.");
		await sleep (2600);
		theSearchStats = await harness.evaluate (theApp, function () {
			return (bonbon.invoke ("library-search.getStats"));
			});
		harness.assert ((theSearchStats.ctUnwritten === 1) && (fs.statSync (pathIndexFile).mtimeMs === theIndexFileBefore.mtimeMs), "one page's change is remembered, and the whole file isn't written for it: " + JSON.stringify (theSearchStats)); //12/5/26 by CC
		await theApp.page.fill (".inputLibraryFilter", "");
		await theApp.page.waitForFunction (function () {
			return (document.querySelectorAll (".divLibraryRow").length === 6);
			});
		await theApp.page.locator (".divLibraryRow .aLibraryTitle", {hasText: "Macros"}).click (); //a title opens the page
		await harness.waitForPage (theApp, {url: "/2026/12/01/macros.md", text: "Macros"});
		harness.assert ((await theApp.page.locator (".divLibraryPanel").count ()) === 0, "opening a page closes the Library.");

		//started again: the library and the index are on disk

		await harness.evaluate (theApp, function () {
			return (bonbon.invoke ("library-search.flush"));
			});
		harness.assert (fs.statSync (pathTool.join (dataFolder, "features", "library-search", "index.bin")).size > 1000, "the search index should be in its file.");
		await sleep (1500); //the tabs are saved a second after they change
		await theApp.electronApp.close ();
		theServer.state.flDown = true; //and the network is gone when it comes back
		theApp = await harness.launchApp ({server: theServer, dataFolder});
		await harness.waitForPage (theApp, {text: "Macros"}); //the tab from before, from the library
		await waitForText (theApp, ".divLibraryBanner", "Offline copy saved ");
		const theStats = await harness.evaluate (theApp, function () {
			return (bonbon.invoke ("library-search.getStats"));
			});
		harness.assert ((theStats.ctPages === 6) && theStats.lastSync.flFromFile && (theStats.lastSync.ctAdded === 0) && (theStats.lastSync.ctRemoved === 0), "the index should come from its file, with nothing to catch up on: " + JSON.stringify (theStats));
		theAnswer = await search (theApp, "\"front matter\" macr");
		harness.assert ((theAnswer.results.length >= 1) && (theAnswer.results [0].title === "Macros"), "and answer as before.");
		theServer.state.flDown = false;

		//12/5/26 by CC -- an index file that can't be read: the index is made again from the library, and written

		await theApp.electronApp.close ();
		fs.writeFileSync (pathIndexFile, "this was an index once");
		theApp = await harness.launchApp ({server: theServer, dataFolder});
		await harness.waitForPage (theApp, {text: "Macros"});
		theAnswer = await search (theApp, "\"front matter\" macr");
		harness.assert ((theAnswer.results.length >= 1) && (theAnswer.results [0].title === "Macros") && (theAnswer.ctPages === 6), "the search should answer from an index made again: " + theAnswer.ctPages + " pages.");
		theSearchStats = await harness.evaluate (theApp, function () {
			return (bonbon.invoke ("library-search.getStats"));
			});
		harness.assert (!theSearchStats.lastSync.flFromFile && (theSearchStats.lastSync.ctAdded === 6) && theSearchStats.lastSync.flDone, "all six pages indexed from the library: " + JSON.stringify (theSearchStats));
		const whenWaited = Date.now ();
		while ((fs.readFileSync (pathIndexFile).toString ("latin1", 0, 13) !== "BONBON-SEARCH") && ((Date.now () - whenWaited) < 8000)) {
			await sleep (200);
			}
		harness.assert (fs.readFileSync (pathIndexFile).toString ("latin1", 0, 13) === "BONBON-SEARCH", "and the index's file should be written again, soon.");

		//Remove Site and Clear All ask first

		await harness.runCommand (theApp, "library.show");
		await theApp.page.waitForSelector (".divLibraryRow");
		await theApp.page.click (".buttonLibraryRemoveSite");
		await waitForText (theApp, ".divLibraryConfirmText", "Remove every page from " + theOrigin.substr (7));
		await theApp.page.click (".buttonLibraryCancel");
		await sleep (300);
		harness.assert ((await getList (theApp)).pages.length === 6, "Cancel should leave the site.");
		await theApp.page.click (".buttonLibraryRemoveSite");
		await theApp.page.click (".buttonLibraryOk");
		await waitForList (theApp, function (theList) {
			return (theList.pages.length === 0);
			}, "Remove Site should remove the site's pages.");
		await waitForText (theApp, ".divLibraryEmpty", "Nothing's here yet.");
		harness.assert (fs.readdirSync (getPagesFolder (dataFolder)).length === 0, "and their files, pictures too: " + fs.readdirSync (getPagesFolder (dataFolder)).join (", "));
		harness.assert ((await search (theApp, "macros ")).ctPages === 0, "and the index is empty.");
		await harness.pressKey (theApp, "Escape");

		//a big site: asked first, and it can be stopped

		theBigServer = await startSwitchableServer (folderBigSite);
		await harness.openUrl (theApp, theBigServer.urlHome, {text: "big-site-home-marker"});
		await waitForList (theApp, function (theList) {
			return (theList.pages.length === 1);
			}, "the big site's home page should be saved as it's read.");
		await harness.clickMenuItem (theApp, "File", "Save This Site Offline...");
		await waitForText (theApp, ".divLibraryConfirmText", "has 520 pages"); //510 in the outline and 10 in the one it includes
		await theApp.page.click (".buttonLibraryCancel");
		await sleep (600);
		harness.assert ((await getList (theApp)).pages.length === 1, "when the reader says no, nothing is fetched.");
		harness.assert (!theBigServer.requests.some (function (theRequest) {
			return (theRequest.path.indexOf ("/p/") === 0);
			}), "not one page of it.");
		await harness.clickMenuItem (theApp, "File", "Save This Site Offline...");
		await waitForText (theApp, ".buttonLibraryOk", "Save 520 Pages");
		await theApp.page.click (".buttonLibraryOk");
		await waitForText (theApp, ".divLibraryStatus", "of 520 pages");
		await theApp.page.waitForSelector (".divLibraryStatusBarFill");
		await theApp.page.waitForFunction (function () {
			const theMatch = /: ([0-9]+) of 520 pages/.exec (document.querySelector (".divLibraryStatus").textContent);
			return ((theMatch !== null) && (Number (theMatch [1]) >= 6));
			});
		await harness.screenshot (theApp, pathTool.join (folderShots, "13-14-library-saving-site.png"));
		await theApp.page.click (".buttonLibraryStatus"); //Cancel
		await waitForText (theApp, ".divLibraryStatus", "Stopped.");
		const ctSavedWhenStopped = (await getList (theApp)).pages.length;
		const ctRequestsWhenStopped = theBigServer.requests.length;
		harness.assert ((ctSavedWhenStopped >= 6) && (ctSavedWhenStopped < 100), "some of the site was saved before Cancel, and most wasn't: " + ctSavedWhenStopped + ".");
		harness.assert (theBigServer.state.maxActivePages <= 2, "two requests at a time at most, the big site saw " + theBigServer.state.maxActivePages + ".");
		await sleep (800);
		harness.assert (theBigServer.requests.length === ctRequestsWhenStopped, "after Cancel the site isn't asked for anything more.");

		//12/5/26 by CC -- what the reader saved has a limit, twice the library's size: at it, a site isn't started, and one that's being saved stops

		await harness.setPref (theApp, "library.maxMegabytes", 0.0001); //a hundred bytes or so
		await sleep (500);
		await harness.clickMenuItem (theApp, "File", "Save This Site Offline...");
		await waitForText (theApp, ".divLibraryStatus", "The pages you've saved already take");
		await sleep (500);
		harness.assert (theBigServer.requests.length === ctRequestsWhenStopped, "a site isn't started when what's saved is at its limit.");
		await harness.evaluate (theApp, function () {
			return (bonbon.invoke ("library.clearAll"));
			});
		await harness.setPref (theApp, "library.maxMegabytes", 0.004); //four thousand bytes or so, so eight thousand of saved pages
		await sleep (500);
		await harness.clickMenuItem (theApp, "File", "Save This Site Offline...");
		await waitForText (theApp, ".buttonLibraryOk", "Save 520 Pages");
		await theApp.page.click (".buttonLibraryOk");
		await waitForText (theApp, ".divLibraryStatus", "Stopped: the pages you've saved take");
		theList = await getList (theApp);
		harness.assert ((theList.pages.length >= 2) && (theList.pages.length < 100) && (theList.sizePinned >= theList.maxBytes * 2) && (theList.sizePinned < theList.maxBytes * 3), "the site should stop being saved when what's saved passes twice the library's size: " + theList.pages.length + " pages, " + theList.sizePinned + " bytes saved, " + theList.maxBytes + " allowed.");
		const ctRequestsWhenFull = theBigServer.requests.length;
		await sleep (800);
		harness.assert (theBigServer.requests.length === ctRequestsWhenFull, "and the site isn't asked for anything more.");

		await harness.runCommand (theApp, "library.show");
		await theApp.page.waitForSelector (".divLibraryRow");
		harness.assert ((await theApp.page.locator (".divLibrarySummary").textContent ()).indexOf ("The pages you saved take ") !== -1, "the Library should say when the saved pages alone are past the size in Preferences: " + (await theApp.page.locator (".divLibrarySummary").textContent ()));
		await theApp.page.click (".buttonLibraryClear");
		await waitForText (theApp, ".divLibraryConfirmText", "Remove everything");
		await harness.pressKey (theApp, "Enter");
		await waitForList (theApp, function (theList) {
			return ((theList.pages.length === 0) && (theList.size === 0));
			}, "Clear All should empty the library.");
		harness.assert (fs.readdirSync (getPagesFolder (dataFolder)).length === 0, "and its folder.");
		await harness.pressKey (theApp, "Escape");
		await harness.setPref (theApp, "library.maxMegabytes", 250);

		harness.assert (theApp.pageErrors.length === 0, "the shell shouldn't have thrown: " + theApp.pageErrors.join ("; "));

		//12/5/26 by CC -- a library with no index, bigger than one turn's worth: it's indexed a couple of hundred pages at a time, all of it

		await sleep (600); //the library's index.json is written
		await theApp.electronApp.close ();
		const ctMadeUp = 450;
		const theMadeUpIndex = {version: 1, pages: {}};
		fs.mkdirSync (getPagesFolder (dataFolder), {recursive: true});
		for (var i = 0; i < ctMadeUp; i++) {
			const theUrl = "http://made-up.example/" + i + ".md";
			const id = crypto.createHash ("sha1").update (theUrl).digest ("hex").substr (0, 20);
			const thePage = {url: theUrl, title: "Made-up page " + i, when: new Date (1790000000000 + (i * 1000)).toISOString (), frontMatter: {title: "Made-up page " + i}, html: "<h1>{{page.title}}</h1>\n<p>The words of made-up page number" + i + ", with a madeupmarker in every one.</p>", source: "", images: []};
			const jsontext = JSON.stringify (thePage);
			fs.writeFileSync (pathTool.join (getPagesFolder (dataFolder), id + ".json"), jsontext);
			theMadeUpIndex.pages [id] = {id, url: theUrl, title: thePage.title, site: "http://made-up.example", when: thePage.when, size: jsontext.length, sizeImages: 0, ctImages: 0, flPinned: false, hash: "h" + i, urlsAsked: []};
			}
		fs.writeFileSync (pathTool.join (dataFolder, "features", "library", "index.json"), JSON.stringify (theMadeUpIndex));
		fs.rmSync (pathIndexFile, {force: true});
		theApp = await harness.launchApp ({server: theServer, dataFolder});
		await theApp.page.waitForFunction (function () {
			return ((typeof bonbon === "object") && (typeof bonbon.invoke === "function"));
			});
		const whenAsked = Date.now ();
		do {
			theSearchStats = await harness.evaluate (theApp, function () {
				return (bonbon.invoke ("library-search.getStats"));
				});
			} while (!theSearchStats.lastSync.flDone && ((Date.now () - whenAsked) < 10000));
		harness.assert (theSearchStats.lastSync.flDone && !theSearchStats.flCatchingUp && (theSearchStats.ctPages === ctMadeUp) && (theSearchStats.lastSync.ctAdded === ctMadeUp), "all " + ctMadeUp + " pages should be indexed, over more than one turn: " + JSON.stringify (theSearchStats));
		theAnswer = await search (theApp, "madeupmarker ");
		harness.assert ((theAnswer.ctMatches === ctMadeUp) && (theAnswer.indexing === undefined), "and found: " + theAnswer.ctMatches + ".");
		theAnswer = await search (theApp, "number449 ");
		harness.assert ((theAnswer.results.length === 1) && (theAnswer.results [0].title === "Made-up page 449") && (theAnswer.results [0].snippetParts.map (function (thePart) {
			return (thePart.text);
			}).join ("").indexOf ("The words of made-up page") === 0), "the last of them too, its snippet without the heading that says its title again: " + JSON.stringify (theAnswer.results));

		harness.assert (theApp.pageErrors.length === 0, "the shell shouldn't have thrown: " + theApp.pageErrors.join ("; "));
		const theComplaints = theApp.consoleMessages.filter (function (theMessage) {
			return ((theMessage.indexOf ("feature") !== -1) && (theMessage.indexOf ("failed") !== -1));
			});
		harness.assert (theComplaints.length === 0, "no feature's function should have failed: " + theComplaints.join ("; "));
		}
	finally {
		await harness.close (theApp);
		await theServer.close ();
		if (theBigServer !== undefined) {
			await theBigServer.close ();
			}
		fs.rmSync (dataFolder, {recursive: true, force: true});
		fs.rmSync (folderBigSite, {recursive: true, force: true});
		}
	});
