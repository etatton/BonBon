# backlinks

Pages that link here. At the foot of a Markdown page, under a rule and in small type, BonBon lists the pages on the same site that link to it: each one's title, and the sentence its link is in. The same list can be a panel of the sidebar, Links here, when Preferences says so (List them beside the page too).

The panel is off until it's asked for, and that's on purpose. A sidebar moves the text column over, so with the panel on, every page that something links to would sit differently from the ones nothing links to; the list is at the foot of the page either way. (Two of the app's own tests, featureSystem and featureHooks, also count the panels on the fixture pages; turning this one on by default means teaching them to turn it off.)

## Where the links come from

* **The pages you read.** Each Markdown page that's opened is read for its links as it arrives. Nothing is asked of the network for this. On by default.
* **The site's table of contents.** On a site with a `/.well-known/toc.opml` the section has a small button, Find more on this site. Click it and BonBon reads the pages the outline lists, in the background, and remembers the yes for that site (a pref of the site's, `backlinks.flCrawl`), looking again when a day has gone by. Don't look here again takes the yes back. Preferences has a setting that says yes for every site; it's off.
* **Another feature.** `bonbon.fire ("backlinks.addPage", {url, markdown, frontMatter})` adds a page a feature has a copy of, a library of kept pages say. Nothing depends on it.

The crawl is polite: only addresses the site's own outline lists, on the site itself, nothing that's plainly a picture or a file, two requests at a time at most with a pause after each, 2000 pages at most, a site no more than once a day, and it waits while the reader is loading pages or the app is slow to answer. A page read before is asked for with its `ETag` and `Last-Modified` (If-None-Match, If-Modified-Since), so a server that answers 304 sends nothing for a page that's as it was; any other answer and the page is asked for the usual way. A page whose text hasn't changed isn't read for links again. The section counts along while it runs, with a Stop button.

Stop is remembered until the app quits: a site the reader stopped isn't begun again by the setting for every site, only by their own click on Find more on this site. Turning off the setting that allowed a crawl (every site, or the whole feature) stops it; the app checks before each page.

For the conditional request two small things were added to the app's `pageRequests.js`: `httpGet` takes an eighth argument, `extraHeaders`, and `getPage`'s answer for a Markdown page has `headers`, as its other answers do.

## How links are read

From the Markdown, not the HTML: inline links, reference links (`[words][name]`, `[words][]`, `[name]`), autolinks in angle brackets and addresses by themselves in the text. A link written as HTML, `<a href="page.md">words</a>`, counts too. Links in code aren't links. Each is made whole against the page's address and loses its `#part`; only links to the same site are kept. A folder's address and its index page are one page when the server says so with `Content-Location`, the rule the shell uses for the arrows from the table of contents; each one learned is kept as an alias, so a link to `/` counts for `/index.md` once either has been fetched.

A page is a stranger's text and it's read in the app's own process, so the reading has limits: the first 256K of a page, the first 16,000 characters of a paragraph or list item, 500 links, and a tenth of a second, after which the page keeps the links found so far. A page the reader opens is read after it has gone on to the window.

## Where it's kept

One file for each site in `<data folder>/features/backlinks/`, `site-<origin>.json`: `{origin, whenCrawled, ctCrawled, aliases, pages: {url: {title, when, source, hash, etag, lastModified, urlFetched, links: [{url, before, link, after}]}}}`. A site has 5000 pages at most; 200 sites' files are kept, the ones written longest ago deleted beyond that; and six sites' tables are in memory at a time. Forget Link Data, in the History menu, deletes them all, stops any crawl and forgets which sites were to be looked through.

## Preferences

`backlinks.flShow` (on), `backlinks.flSidebar` (off), `backlinks.flUseVisited` (on), `backlinks.flCrawl` (off; every site).

## Files

`main.js` keeps the table and does the crawl; `renderer.js` draws the section and the panel, everything from a page going in as text; `style.css` uses the reader's stylesheet's own colors, so it follows it into dark. The test is `code/test/backlinks.js`.
