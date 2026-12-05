/*  all.js -- 12/5/26 by CC

	Runs every test in this folder, one after another, each in a process
	of its own: every .js file here but this one and harness.js. So a
	new test is a new file, and nothing has to be told about it. It's
	what npm test runs:

		xvfb-run -a node test/all.js

	Name one or more to run only those: node test/all.js smoke offline.
	Each test says PASS or FAIL itself; the last line counts them, and
	the exit code is 1 when any failed.  */

const fs = require ("fs");
const pathTool = require ("path");
const childProcess = require ("child_process");

const fnamesNotTests = ["all.js", "harness.js"];

var theTests = fs.readdirSync (__dirname).filter (function (fname) {
	return (fname.endsWith (".js") && (fnamesNotTests.indexOf (fname) === -1));
	}).sort ();
if (process.argv.length > 2) {
	const theNames = process.argv.slice (2).map (function (theName) {
		return ((theName.endsWith (".js")) ? theName : theName + ".js");
		});
	theTests = theTests.filter (function (fname) {
		return (theNames.indexOf (fname) !== -1);
		});
	}

const theFailures = [];
theTests.forEach (function (fname) {
	const theResult = childProcess.spawnSync (process.execPath, [pathTool.join (__dirname, fname)], {cwd: pathTool.join (__dirname, ".."), stdio: "inherit"});
	if (theResult.status !== 0) {
		theFailures.push (fname);
		}
	});
if (theFailures.length === 0) {
	console.log (theTests.length + " tests, all passed.");
	}
else {
	console.log (theTests.length + " tests, " + theFailures.length + " failed: " + theFailures.join (", ") + ".");
	process.exitCode = 1;
	}
