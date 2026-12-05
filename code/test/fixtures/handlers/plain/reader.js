/*  A handler whose address doesn't say what it's for (the file isn't named handler.js in a folder named for an extension), so the reader has to say. For test/handler-gallery.js.  */

function handler (options, callback) {
	callback (undefined, {htmltext: "<p>plain-handler-marker</p>"});
	}
