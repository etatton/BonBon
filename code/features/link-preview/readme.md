# Link previews

Rest the mouse on a link in a page for a moment (400 milliseconds) and a small card comes up beside it:

* the linked page's title, from its front matter, or else its first heading;
* its author and date, when the front matter has them;
* its description, or else its first forty words;
* its first picture, small, in the corner.

A link to a place in the page being read shows the heading there and the words under it. A link to a place in another page shows that page's title and the words at that place. A link whose address says it's an HTML page gets a card with its address and "Opens in your other browser"; so does one a server answers with HTML. On a site that holds the Markdown copy of another (`urlMirrorOf` in its bonbon.json), a link to the other site shows the copy, the page a click opens.

A date in the front matter with no time (`pubDate: 2026-11-02`) is shown as that day wherever the reader is; one with a time is shown as the reader's clock has it.

The card is never over the link: it's under it, or over it when there's no room under, and always inside the window. It goes when the mouse leaves, on a scroll, a click or Escape. The mouse can move into the card.

## What it asks the network for

Hovering causes a request to the linked site, which a reader who hasn't clicked didn't ask for. So:

* Nothing is asked until the mouse has rested for the whole delay. Leaving sooner cancels it.
* The page is asked for by the app (main.js, with `context.pageRequests.getPage`), the request a click would make. An address that ends in `.md` is one request.
* **A link that doesn't end in `.md` may be asked about too, to find out what it is.** Most links on the web are like that (`https://example.com/`, `https://github.com/someone`), and resting on one sends that site a request. It's a smaller one than a click's: only the headers are read, and for an HTML page its first 64K, where the line naming its Markdown copy would be. An HTML page with no copy gets the "other browser" note and nothing more is asked (one request; two when the server refuses to be asked for Markdown, as GitHub does). A Markdown page, or a copy, is then asked for with getPage, one more request.
* Never for a place in this page, `mailto:`, `file:` or anything that isn't http or https, nor for an address that ends like a picture, a download, a feed or an HTML page.
* No more than two requests are out at once. Answers are kept in memory, forty of them, for ten minutes (one minute for a page that didn't come), and forgotten when the app quits. What's kept of a page is what a card could show, its title, its first words and the words at each place a link could point into it (200 places at most), not the page.
* The card's picture is loaded by the window from the linked page's address for it, without a referrer.

Preferences, under Link previews:

* **Show a preview when the mouse rests on a link** (`link-preview.flOn`, on).
* **Only for links on the same site** (`link-preview.flSameSiteOnly`, on): a link to another site gets no card and nothing is asked of that site; a card's picture is only shown when it's on the linked page's own site. It's on until the reader turns it off, so resting the mouse on a link never sends a request to a site the reader hasn't chosen to visit. A link to a site the one being read holds the Markdown copy of (`urlMirrorOf`) still gets its card, since the copy is here.
* A page can name its Markdown copy (`<link rel="alternate" type="text/markdown">`), and the card is the copy's. The copy has to be at http or https: one that names a file on the reader's disk is no copy (`pageRequests.getMarkdownTwinUrl`, and again in `getMarkdownPreview`).

## What's in the card

Text. The fetched page is parsed into a document of its own (DOMParser), where nothing runs and nothing loads, the words are read out of it, and the card is built with `textContent`. Markup in a title shows as it was typed.

## Not done

* A request that's out can't be called back, getPage has no way to; leaving the link only means its answer isn't shown (it's kept). A server that never answers stops counting against the two after fifteen seconds.
* So while two slow requests are out, resting on a third link shows nothing until one of them is answered, even when the mouse has left both of their links; then the card comes, if the mouse is still there. Giving the third link a slot when the mouse leaves would put a third request on the network, and two is the promise.
* A Markdown page at an address with no extension (a folder's, say) costs two requests where a click costs one: the look at its headers, then getPage's own.
* Links in the chrome, the sidebar and listings get no card, only links in a Markdown page.

The test is `code/test/link-preview.js`; its pages are in `code/test/fixtures/link-preview/`.

## One line outside this folder

`bonbon.getMirrorUrl (tab, url)` in `code/featureApi.js`, a wrapper for the shell's own function, so the card for a link on a mirror site shows the page a click opens. main.js also uses three of `context.pageRequests`' functions that docs/features.md doesn't list, `isMarkdownPage`, `getPageKind` and `getMarkdownTwinUrl`; they're the module's own exports.
