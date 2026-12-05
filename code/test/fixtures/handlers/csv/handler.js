/*  A csv handler on the test's server, for Install Handler from URL... in test/handler-gallery.js. Its picture's address comes from the config.json beside it.  */

function handler (options, callback) {
	const ctLines = options.pagetext.split ("\n").length;
	callback (undefined, {
		htmltext: "<p>installed-handler-marker " + options.config.greeting + " " + ctLines + "</p><p><img src=\"" + options.config.urlPicture + "\"></p>"
		});
	}
