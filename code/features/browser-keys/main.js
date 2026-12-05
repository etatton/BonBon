/*  browserKeys -- 12/5/26 by CC -- Print and Save as PDF, which only the main process can do  */

const {dialog} = require ("electron");
const fs = require ("fs");
const pathTool = require ("path");

module.exports = function (context) {
	var folderLastSaved; //where Save as PDF starts, for this run of the app

	function getFileName (theTitle) { //the page's title, made safe to be a file's name
		var theName = (typeof theTitle === "string") ? theTitle : "";
		theName = theName.replace (/[\u0000-\u001f\/\\:*?"<>|]/g, " ").replace (/\s+/g, " ").trim ().replace (/^\.+/, "").substr (0, 100).trim ();
		return ((theName.length === 0) ? "Untitled" : theName) + ".pdf";
		}

	context.handle ("print", function () { //the system's print dialog; the window's print stylesheet (style.css) leaves only the page
		const theWindow = context.getMainWindow ();
		if (theWindow === undefined) {
			return (false);
			}
		theWindow.webContents.print ({silent: false, printBackground: false});
		return (true);
		});

	context.handle ("savePdf", async function (theTitle) { //answers the path of the file written, or undefined when the reader cancelled
		const theWindow = context.getMainWindow ();
		if (theWindow === undefined) {
			return (undefined);
			}
		const theResult = await dialog.showSaveDialog (theWindow, {
			title: "Save as PDF",
			defaultPath: pathTool.join ((folderLastSaved === undefined) ? context.app.getPath ("documents") : folderLastSaved, getFileName (theTitle)),
			filters: [{name: "PDF", extensions: ["pdf"]}]
			});
		if (theResult.canceled || (theResult.filePath === undefined) || (theResult.filePath.length === 0)) {
			return (undefined);
			}
		try { //12/5/26 by CC -- a PDF that couldn't be made or written is said out loud
			const theData = await theWindow.webContents.printToPDF ({printBackground: false, preferCSSPageSize: true});
			fs.writeFileSync (theResult.filePath, theData);
			}
		catch (err) {
			dialog.showErrorBox ("Save as PDF", err.message);
			return (undefined);
			}
		folderLastSaved = pathTool.dirname (theResult.filePath);
		return (theResult.filePath);
		});
	};
