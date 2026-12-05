/*  dataSafety.js -- 12/5/26 by CC

	What the app remembers is safe from a crash in the middle of a write,
	and from a second copy of the app. See ALL OF A FILE OR NONE OF IT
	and PREFS.JSON, NOT AT EVERY TICK OF A SLIDER in featureLoader.js,
	and ONE COPY OF THE APP in main.js. It checks:

	* a prefs.json cut short, as a crash leaves one, is renamed
	  prefs.json.corrupt-<date> at startup, with what was left of it
	  still in it, and the next pref set doesn't replace it;
	* the same for a feature's JSON file read with context.readJson, and
	  for the feeds' subscriptions.opml: a Subscribe after a damaged
	  list doesn't write a list of one over it;
	* context.writeFileAtomic writes a file whole, through a temporary
	  file that's gone afterwards, and leaves the old file when it
	  can't;
	* a pref set alone is in the file when its promise resolves; fifty
	  set in a burst, as a slider being dragged does, are a few writes
	  and not fifty, and the last value is in the file when the promises
	  resolve; one set and not waited for is written when the app quits;
	* the app started a second time on the same data folder quits, and
	  the copy that's running opens the bon:// address it was started
	  with in a new tab.

	Run it from the code folder:

		xvfb-run -a node test/dataSafety.js  */

const fs = require ("fs");
const os = require ("os");
const pathTool = require ("path");
const childProcess = require ("child_process");
const harness = require ("./harness.js");

const slug = "safetyfeature";
const mainText = `
const fs = require ("fs");
const pathTool = require ("path");
module.exports = function (context) {
	const theNotes = context.readJson ("notes.json", {flDefault: true});
	context.handle ("getNotes", function () {
		return (theNotes);
		});
	context.handle ("writeNotes", function (jstruct) {
		return (context.writeJson ("notes.json", jstruct));
		});
	context.handle ("writeText", function (fname, theText) {
		fs.mkdirSync (context.dataFolder, {recursive: true});
		context.writeFileAtomic (pathTool.join (context.dataFolder, fname), theText);
		return (fs.readdirSync (context.dataFolder));
		});
	context.handle ("writeWhereItCant", function (theText) { //a folder is in the way of the file
		try {
			context.writeFileAtomic (pathTool.join (context.dataFolder, "nofolder", "deeper", "a.txt"), theText);
			return ("written");
			}
		catch (err) {
			return ("threw");
			}
		});
	context.handle ("countPrefsWrites", function (flStart) { //how many times prefs.json was put in place since the count was started
		if (flStart) {
			global.safetyCtWrites = 0;
			if (global.safetyRename === undefined) {
				global.safetyRename = fs.renameSync;
				fs.renameSync = function (pathFrom, pathTo) {
					if (pathTool.basename (pathTo) === "prefs.json") {
						global.safetyCtWrites++;
						}
					return (global.safetyRename.apply (fs, arguments));
					};
				}
			}
		return (global.safetyCtWrites);
		});
	};
`;

function sleep (ctMs) {
	return (new Promise (function (resolve) {
		setTimeout (resolve, ctMs);
		}));
	}
function getAsideFiles (theFolder, fname) { //the files a damaged fname was renamed to
	return (fs.readdirSync (theFolder).filter (function (theName) {
		return (theName.indexOf (fname + ".corrupt-") === 0);
		}));
	}
function getTempFiles (theFolder) { //temporary files left anywhere under the folder
	const theList = [];
	function visit (folder) {
		fs.readdirSync (folder, {withFileTypes: true}).forEach (function (theEntry) {
			const thePath = pathTool.join (folder, theEntry.name);
			if (theEntry.isDirectory ()) {
				if (["features", "handlers", "stylesheets"].indexOf (pathTool.relative (theFolder, thePath).split (pathTool.sep) [0]) !== -1) { //the app's own; the rest is Chromium's
					visit (thePath);
					}
				}
			else if (theEntry.name.endsWith (".tmp")) {
				theList.push (thePath);
				}
			});
		}
	visit (theFolder);
	return (theList);
	}

harness.runTest ("dataSafety", async function () {
	const dataFolder = fs.mkdtempSync (pathTool.join (os.tmpdir (), "bonbon-safety-data-"));
	const featuresFolder = fs.mkdtempSync (pathTool.join (os.tmpdir (), "bonbon-safety-features-"));
	fs.mkdirSync (pathTool.join (featuresFolder, slug));
	fs.writeFileSync (pathTool.join (featuresFolder, slug, "main.js"), mainText);
	const theServer = await harness.startServer ();
	const pathPrefs = pathTool.join (dataFolder, "prefs.json");
	const folderFeature = pathTool.join (dataFolder, "features", slug), folderFeeds = pathTool.join (dataFolder, "features", "feeds");
	const textCutPrefs = "{\n\t\"prefs\": {\n\t\t\"zoom.percent\": 125,\n\t\t\"kept-in-what-is-left\": tr"; //as a write that stopped in the middle leaves it
	const textCutNotes = "{\"notes\": [\"a-note-that-took-an-hour\", \"and-anoth";
	const textCutOpml = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<opml version=\"2.0\">\n\t<head>\n\t\t<title>Subscriptions</title>\n\t\t</head>\n\t<body>\n\t\t<outline text=\"A feed the reader had\" type=\"rss\" xmlUrl=\"https://example.com/kept-feed.xml\"/>\n\t\t<outline text=\"Another\" type=\"rss\" xmlU";
	fs.mkdirSync (folderFeature, {recursive: true});
	fs.mkdirSync (folderFeeds, {recursive: true});
	fs.writeFileSync (pathPrefs, textCutPrefs);
	fs.writeFileSync (pathTool.join (folderFeature, "notes.json"), textCutNotes);
	fs.writeFileSync (pathTool.join (folderFeeds, "subscriptions.opml"), textCutOpml);
	var theApp, theSecond;
	try {
		theApp = await harness.launchApp ({server: theServer, dataFolder, featuresFolder});
		await harness.waitForPage (theApp, {text: "Welcome to the BonBon test site"});

		//damaged files are kept, under another name
		var theAside = getAsideFiles (dataFolder, "prefs.json");
		harness.assert (theAside.length === 1, "a prefs.json that can't be read should be renamed prefs.json.corrupt-<date>: " + fs.readdirSync (dataFolder).join (", "));
		harness.assert (/^prefs\.json\.corrupt-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}$/.test (theAside [0]), "its name should have the date and time, not " + theAside [0] + ".");
		harness.assert (fs.readFileSync (pathTool.join (dataFolder, theAside [0])).toString () === textCutPrefs, "and it should hold what was left of the file.");
		harness.assert (Object.keys ((await harness.getPrefs (theApp)).prefs).length === 0, "the app should start with no prefs.");
		await harness.setPref (theApp, "safetyfeature.first", "one");
		harness.assert (JSON.parse (fs.readFileSync (pathPrefs).toString ()).prefs ["safetyfeature.first"] === "one", "a pref set alone should be in prefs.json when its promise resolves.");
		harness.assert (fs.readFileSync (pathTool.join (dataFolder, theAside [0])).toString () === textCutPrefs, "and the damaged file should still be as it was.");

		harness.assert ((await harness.evaluate (theApp, function () {
			return (bonbon.invoke ("safetyfeature.getNotes"));
			})).flDefault === true, "a feature's file that can't be read should read as the default.");
		theAside = getAsideFiles (folderFeature, "notes.json");
		harness.assert ((theAside.length === 1) && (fs.readFileSync (pathTool.join (folderFeature, theAside [0])).toString () === textCutNotes), "and be renamed, with what was left in it: " + fs.readdirSync (folderFeature).join (", "));
		harness.assert ((await harness.evaluate (theApp, function () {
			return (bonbon.invoke ("safetyfeature.writeNotes", {notes: ["new"]}));
			})) === true, "writeJson should write the new file.");
		harness.assert (JSON.parse (fs.readFileSync (pathTool.join (folderFeature, "notes.json")).toString ()).notes [0] === "new", "and it should be there, whole.");
		harness.assert (fs.readFileSync (pathTool.join (folderFeature, theAside [0])).toString () === textCutNotes, "beside the damaged one, untouched.");

		theAside = getAsideFiles (folderFeeds, "subscriptions.opml");
		harness.assert ((theAside.length === 1) && (fs.readFileSync (pathTool.join (folderFeeds, theAside [0])).toString () === textCutOpml), "a subscriptions.opml that can't be read should be renamed, with what was left in it: " + fs.readdirSync (folderFeeds).join (", "));
		const theSubscribed = await harness.evaluate (theApp, function (urlFeed) {
			return (bonbon.invoke ("feeds.subscribe", urlFeed));
			}, theServer.origin + "/rss.xml");
		const textOpmlNow = (fs.existsSync (pathTool.join (folderFeeds, "subscriptions.opml"))) ? fs.readFileSync (pathTool.join (folderFeeds, "subscriptions.opml")).toString () : "";
		harness.assert (textOpmlNow.indexOf ("/rss.xml") !== -1, "a Subscribe after that should write a new list: " + JSON.stringify (theSubscribed) + " " + textOpmlNow);
		harness.assert (fs.readFileSync (pathTool.join (folderFeeds, theAside [0])).toString ().indexOf ("kept-feed.xml") !== -1, "and the feeds the reader had should still be in the file that was put aside.");

		//a file is written whole, through a temporary one that's gone afterwards
		const theBigText = "a line of a feature's file\n".repeat (20000);
		var theNames = await harness.evaluate (theApp, function (theText) {
			return (bonbon.invoke ("safetyfeature.writeText", "big.txt", theText));
			}, theBigText);
		harness.assert (fs.readFileSync (pathTool.join (folderFeature, "big.txt")).toString () === theBigText, "writeFileAtomic should write the file.");
		theNames = await harness.evaluate (theApp, function () {
			return (bonbon.invoke ("safetyfeature.writeText", "big.txt", "shorter"));
			});
		harness.assert (fs.readFileSync (pathTool.join (folderFeature, "big.txt")).toString () === "shorter", "and write over it.");
		harness.assert ((await harness.evaluate (theApp, function () {
			return (bonbon.invoke ("safetyfeature.writeWhereItCant", "x"));
			})) === "threw", "writeFileAtomic should throw when it can't write, as fs.writeFileSync does.");
		harness.assert (getTempFiles (dataFolder).length === 0, "no temporary file should be left: " + getTempFiles (dataFolder).join (", "));

		//fifty prefs in a burst, as a slider dragged: a few writes, and the last value in the file when the promises resolve
		await sleep (300);
		await harness.evaluate (theApp, function () {
			return (bonbon.invoke ("safetyfeature.countPrefsWrites", true));
			});
		await harness.evaluate (theApp, function () {
			const thePromises = [];
			for (var i = 1; i <= 50; i++) {
				thePromises.push (bonbon.prefs.set ("safetyfeature.slider", i));
				}
			return (Promise.all (thePromises).then (function () {
				}));
			});
		harness.assert (JSON.parse (fs.readFileSync (pathPrefs).toString ()).prefs ["safetyfeature.slider"] === 50, "when the promises resolve the last value should be in prefs.json.");
		const ctWrites = await harness.evaluate (theApp, function () {
			return (bonbon.invoke ("safetyfeature.countPrefsWrites", false));
			});
		harness.assert ((ctWrites >= 1) && (ctWrites <= 3), "fifty prefs set at once should be a write or two of prefs.json, not " + ctWrites + ".");
		await sleep (300);
		await harness.setPref (theApp, "safetyfeature.alone", "a");
		harness.assert (JSON.parse (fs.readFileSync (pathPrefs).toString ()).prefs ["safetyfeature.alone"] === "a", "after a quiet moment a pref is written as it's set.");

		//the app started again on the same data folder: that copy quits, and this one opens what it was asked to
		const theEnv = {};
		for (var x in process.env) {
			if (x !== "NODE_OPTIONS") {
				theEnv [x] = process.env [x];
				}
			}
		theEnv.BONBON_DATA_FOLDER = dataFolder;
		theEnv.BONBON_HOME_URL = theServer.urlHome;
		const folderCode = pathTool.join (__dirname, "..");
		const theArgs = [folderCode].concat ((process.platform === "linux") ? ["--no-sandbox"] : []).concat (["bon://" + theServer.origin.substr ("http://".length) + "/about.md"]);
		const prefsBefore = fs.readFileSync (pathPrefs).toString ();
		theSecond = childProcess.spawn (require (pathTool.join (folderCode, "node_modules", "electron")), theArgs, {cwd: folderCode, env: theEnv, stdio: "ignore"});
		const theExit = await new Promise (function (resolve) {
			const theTimer = setTimeout (function () {
				resolve ("still running");
				}, 20000);
			theSecond.on ("exit", function (theCode) {
				clearTimeout (theTimer);
				resolve ("exited");
				});
			});
		harness.assert (theExit === "exited", "a second copy of the app on the same data folder should quit.");
		theSecond = undefined;
		var urlsOfTabs;
		for (var ctTries = 0; ctTries < 50; ctTries++) { //the tab opens behind, as a bon:// link's always has
			urlsOfTabs = await harness.evaluate (theApp, function () {
				return (tabs.map (function (theTab) {
					return (theTab.url);
					}));
				});
			if (urlsOfTabs.length === 2) {
				break;
				}
			await sleep (200);
			}
		harness.assert ((urlsOfTabs.length === 2) && (urlsOfTabs [1] === theServer.origin + "/about.md"), "the copy that's running should open the second's bon:// address in a new tab: " + JSON.stringify (urlsOfTabs));
		harness.assert (fs.readFileSync (pathPrefs).toString () === prefsBefore, "the second copy shouldn't have written prefs.json.");
		harness.assert (JSON.parse (fs.readFileSync (pathTool.join (dataFolder, "tabs.json")).toString ()) !== undefined, "tabs.json should be whole.");

		//a pref set and not waited for is written as the app quits
		await harness.evaluate (theApp, function () {
			bonbon.prefs.set ("safetyfeature.atQuit", 1);
			bonbon.prefs.set ("safetyfeature.atQuit", 2);
			bonbon.prefs.set ("safetyfeature.atQuit", 3);
			});
		await theApp.electronApp.close ();
		theApp = undefined;
		harness.assert (JSON.parse (fs.readFileSync (pathPrefs).toString ()).prefs ["safetyfeature.atQuit"] === 3, "what was waiting to be written should be in prefs.json after the app has quit.");
		harness.assert (getTempFiles (dataFolder).length === 0, "and no temporary file left: " + getTempFiles (dataFolder).join (", "));
		}
	finally {
		if (theSecond !== undefined) {
			theSecond.kill ();
			}
		if (theApp !== undefined) {
			await harness.close (theApp);
			}
		await theServer.close ();
		fs.rmSync (dataFolder, {recursive: true, force: true});
		fs.rmSync (featuresFolder, {recursive: true, force: true});
		}
	});
