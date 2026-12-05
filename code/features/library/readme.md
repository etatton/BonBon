# Library

Every Markdown page you read is kept on your disk, so it can be read again when the network or the server is gone. The library-search feature searches the words of all of it.

## What the reader sees

* A page that can't be fetched, and was read before, is shown from the copy, with a line above it: "Offline copy saved Dec 5, 2026, 1:40 PM." and Retry. The line's tool tip says why the page didn't come. A page that was never read fails as it always did. The copy is shown at the address you asked for, a heading's `#fragment` too, so a link to a section still lands on it.
* **File > Save Page Offline** (CmdOrCtrl+S) saves the page as it is now and pins it: it's never evicted, and its pictures are kept too, so they show offline.
* **File > Save This Site Offline...** saves every page in the site's table of contents (`/.well-known/toc.opml`, includes followed, as the arrows and the calendar read it). A box in the corner shows how far along it is, with Cancel. Two requests at a time, a pause after each. A site of more than 500 pages is only saved after you say yes; more than 10,000 isn't. The pages are pinned; their pictures aren't fetched. It doesn't start, and stops, when the pages you've saved take twice the size set in Preferences.
* **File > Library...** (and the three-dots menu): what's kept, by site, newest first, with a box that finds a page by its title, what each takes on disk, a pin to keep a page or let it go, and ways to remove a page, a site or everything. It says when the pages you saved are, by themselves, past the size set in Preferences.
* Preferences, under Library: Keep the pages I read (on), Keep at most (2,000 pages), Use at most (250 MB), Don't save pages from these sites.

## Rules

* Only Markdown pages from http and https are kept. Never a file on your disk, a page of search results (the site's `urlSearch`), a feed, a picture, a PDF or a download.
* The caps apply to what's kept as you read. When either is passed, the pages read longest ago go first. Pinned pages don't count and stay.
* The copy is served when the page can't be had: no network, no answer, the server's own errors (500 and up), or its "not now" (408, 429). When the server says the page isn't there (404, 403 and the like) the copy isn't served, and you're told, as always: a page that was taken down doesn't look alive because a copy is kept.
* A page is kept under the address of the file the server says it sent (`Content-Location`, when it's on the same site), so a folder's address and its `index.md` are one entry. Offline, either address gets the copy.
* The caps don't limit what you saved yourself. Save This Site Offline has its own limit, twice the size set in Preferences; a single page saved with Save Page Offline is always saved.
* A page's text is untrusted. It's stored as it came and goes back to the window the way a fetched page does. Kept pictures are checked by their bytes (PNG, JPEG, GIF, WebP; no SVG) and come back as `data:` addresses, which the window's Content Security Policy allows for pictures.

## Where it's kept

`<data folder>/features/library/`: `index.json`, one entry per page (`id`, `url`, `title`, `site`, `when`, `size`, `flPinned`, `ctImages`, `hash`, `urlsAsked`, `urlsAnswered`); `pages/<id>.json`, the page as fetched (`url`, `urlAnswered`, `title`, `when`, `frontMatter`, `html`, `source`, `images`), where the id is the first 20 hex digits of the SHA-1 of the address; `pages/<id>-<hash>.img`, a picture.

## For other features

`require ("../library/main.js").api` in a feature's main.js: `on (function (name, data))` hears `"saved" {entry, page}`, `"removed" {id}` and `"cleared"`; `getEntries ()` is the index; `getPage (id)` reads a page file. The library-search feature is built on it.

The test is `code/test/library.js`.
