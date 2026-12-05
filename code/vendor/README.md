# vendor

12/5/26 by CC

Everything the window loads that isn't BonBon's own code. These files used to be fetched each time the app started, from s3.amazonaws.com, cdnjs.cloudflare.com and fonts.googleapis.com. Now they're in the app, so it starts with no network, and nothing that runs in the window comes from a server. `index.html` links them, and its Content Security Policy allows script from nowhere else. `test/offline.js` checks both.

DOMPurify is not here; it's an npm package, loaded from `node_modules/dompurify`.

To update a file, get the new copy from its origin, below, and put it in the same place. Four files are changed from their originals, the changes are listed with them.

## jquery

* `jquery/jquery-1.9.1.min.js` -- https://s3.amazonaws.com/scripting.com/code/includes/jquery-1.9.1.min.js **changed**

jQuery 1.9.1, (c) 2005, 2012 jQuery Foundation, Inc. MIT license, https://jquery.org/license

The change to jquery-1.9.1.min.js, 12/5/26: one test jQuery makes of the browser when it loads. To learn whether submit, change and focusin events bubble, it gave a scrap element an `onsubmit="t"` attribute, then `onchange` and `onfocusin`, a trick for old Internet Explorer. The Chromium in Electron 45 counts each of those as inline script the moment it's set, the window's Content Security Policy refuses it, and three errors were in the console every time the app started. The test now only asks whether the window has the event, `(c="on"+f)in e` in place of `d.setAttribute(c="on"+f,"t"),...=c in e||d.attributes[c].expando===!1`, which in Chromium gives the same three answers the original did (true, true, false). Nothing else is different.

## bootstrap

* `bootstrap/css/bootstrap.css` -- https://s3.amazonaws.com/scripting.com/code/includes/bootstrap.css
* `bootstrap/js/bootstrap.min.js` -- https://s3.amazonaws.com/scripting.com/code/includes/bootstrap.min.js
* `bootstrap/img/glyphicons-halflings.png` -- https://raw.githubusercontent.com/twbs/bootstrap/v2.3.1/img/glyphicons-halflings.png
* `bootstrap/img/glyphicons-halflings-white.png` -- https://raw.githubusercontent.com/twbs/bootstrap/v2.3.1/img/glyphicons-halflings-white.png
* `bootstrap/LICENSE` -- https://raw.githubusercontent.com/twbs/bootstrap/v2.3.1/LICENSE

Bootstrap 2.3.1, Copyright 2012 Twitter, Inc. Apache License 2.0. The two pictures are the ones bootstrap.css asks for at `../img/`; they weren't on s3 at that address (403), so they come from Bootstrap's own repository, the same version. They're Glyphicons Halflings, https://glyphicons.com, free with Bootstrap.

## basic

Dave Winer's utilities and dialogs, the ones his apps include.

* `basic/code.js` -- https://s3.amazonaws.com/scripting.com/code/includes/basic/code.js **changed**
* `basic/styles.css` -- https://s3.amazonaws.com/scripting.com/code/includes/basic/styles.css
* `basic/alert.gif` -- https://s3.amazonaws.com/static.scripting.com/larryKing/images/2013/04/13/alert.gif
* `basic/questionMarkIcon.gif` -- https://s3.amazonaws.com/static.scripting.com/larryKing/images/2013/03/16/questionMarkIcon.gif
* `basic/beep.wav` -- https://s3.amazonaws.com/scripting.com/code/includes/beep.wav
* `basic/click.mp3` -- https://s3.amazonaws.com/scripting.com/code/includes/click.mp3

The change to code.js: the six places it names the two pictures (alertDialog, askDialog, confirmDialog) and the two sounds (speakerBeep, speakerClick) by their addresses on s3 now name the copies here, `vendor/basic/alert.gif` and so on, relative to index.html. Nothing else is different. code.js includes jBeep, by Everton (www.ultraduz.com.br), MIT license, and a strftime from http://dren.ch/strftime/.

Left as they are, because BonBon doesn't call them: code.js's own getFavicon (google.com), httpReadUrl (httpproxy.scripting.com) and the default hit counter address. BonBon's hit counter is called with the address in config.json.

## bookmarksmenu

Dave Winer's bookmarks menu and the outliner (Concord) it edits in.

* `bookmarksmenu/includes.js` -- https://s3.amazonaws.com/scripting.com/code/bookmarksmenu/includes.js
* `bookmarksmenu/includes.css` -- https://s3.amazonaws.com/scripting.com/code/bookmarksmenu/includes.css **changed**
* `bookmarksmenu/bookmarks.js` -- https://s3.amazonaws.com/scripting.com/code/bookmarksmenu/bookmarks.js

The change to includes.css: the background picture of `.icon-wordpress`, at http://static.smallpicture.com/concord-assets/wordpress128.png, is commented out, as the other pictures from that site already were in the original. The site no longer answers, so there's no copy to keep.

## fontawesome

* `fontawesome/css/all.css` -- npm, `@fortawesome/fontawesome-free@5.12.0`, `css/all.css`
* `fontawesome/webfonts/fa-solid-900.woff2`, `fa-regular-400.woff2`, `fa-brands-400.woff2` -- the same package, `webfonts/`
* `fontawesome/LICENSE.txt` -- the same package

Font Awesome Free 5.12.0 by @fontawesome, https://fontawesome.com. Icons: CC BY 4.0, fonts: SIL OFL 1.1, code: MIT.

**This is a change, and it's Dave's to decide.** The app used to load https://s3.amazonaws.com/scripting.com/code/fontawesome/5.12.0/css/all.css, which is Font Awesome *Pro* 5.12.0, under a commercial license that doesn't allow the files to be put in a public repository. So what's here is the Free set, the same version. Every icon the app draws is in it (the toolbar, the tabs, the find bar, the arrows, the bookmark and caret icons in the outline). What's missing is the Pro-only part: the light and duotone styles (`fal`, `fad`), and most icons in the regular style (`far`), which the outliner uses for a headline's `icon` attribute; a bookmark given a Pro-only icon would show an empty space. To go back to Pro, put its `css/all.css` and `webfonts/*.woff2` in place of these.

Only the .woff2 fonts are here. all.css also names .eot, .woff, .ttf and .svg versions, for browsers that aren't Chromium; the app never asks for them.

## highlight

* `highlight/highlight.min.js` -- npm, `@highlightjs/cdn-assets@11.9.0`, `highlight.min.js`; was https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/highlight.min.js
* `highlight/github.min.css` -- the same package, `styles/github.min.css`; was https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/styles/github.min.css
* `highlight/LICENSE` -- the same package

highlight.js 11.9.0, Copyright (c) 2006, Ivan Sagalaev. BSD 3-Clause license.

## ubuntu

* `ubuntu/files/ubuntu-*-{300,400,500,700}-{normal,italic}.woff2` -- npm, `@fontsource/ubuntu@5.3.0`, `files/`; 48 files, the six ranges of characters (latin, latin-ext, cyrillic, cyrillic-ext, greek, greek-ext) in four weights, upright and italic
* `ubuntu/ubuntu.css` -- made from the same package's `300.css`, `300-italic.css`, ... `700-italic.css`, one after the other, with the .woff fallbacks taken out
* `ubuntu/LICENSE` -- the same package

The Ubuntu font, by Canonical Ltd. Ubuntu Font Licence 1.0. It takes the place of https://fonts.googleapis.com/css2?family=Ubuntu:ital,wght@0,300;0,400;0,500;0,700;1,300;1,400;1,500;1,700, the same weights and styles. A font file is only read when the window has text that needs it.
