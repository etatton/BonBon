# Feeds

Subscribe to a site's feed, and read what's new in every feed you follow on one page, the River of News. It does in the app what `utils/mdFeedRead` does on a server.

## Using it

* **The feed button** (the RSS icon in the address bar) is gray when the page has no feed, dark when it has one, green when you're subscribed. A click subscribes, another unsubscribes. A page has a feed when it is one (an RSS or Atom file, shown as XML), when its front matter says so (`feed:` or `rss:`, an address, which can be relative to the page), or when its site says so (`urlFeed` in `/.well-known/bonbon.json`, see docs/readme.md).
* **Feeds > Subscribe to a Feed...** takes an address. If it's the address of a page and not a feed, the site's `urlFeed` is used.
* **View > River of News** (CmdOrCtrl+Shift+N, and the button beside the feed button) shows the posts, newest first, a heading for each day and under it each feed that posted that day. An unread post has a dot in the margin and a bolder title. Clicking through to a post marks it read, in this tab or, with a middle click, a new one; **Mark all read** does them all. The button carries the count of unread posts. The river is a page, `bonbon://river`, in a tab with a history like any other, and the Markdown button shows it as Markdown.
* **Feeds > Import Subscriptions...** and **Export Subscriptions...** read and write an OPML subscription list. Import adds the feeds you don't have; folders in the file are read through, and not kept.
* **What's unread when you subscribe.** The river is of what's new, and a feed you've just subscribed to can list years of posts. They all go in the river, where their dates put them, and only the newest 10 are unread. It's by count and not by age, so a site that last posted a month ago still shows you its latest. The same goes for each feed of an imported list.
* Preferences: whether the feeds are checked, how many minutes between checks, whether the app looks for a site's feed, and whether the count shows. Looking for a site's feed is one request to the site you're reading, for its `/.well-known/bonbon.json`, once per site each time the app runs; with it off the feed button lights only for a page that is a feed or whose front matter names one, and Subscribe to a Feed... still works.

## What's kept

In `features/feeds/` in the data folder:

* `subscriptions.opml` -- the feeds, a standard OPML subscription list: one `outline` per feed, `type="rss"`, with `xmlUrl`, `htmlUrl`, `title` and `text`. Other feed readers can read it. It's read when the app starts, so you can edit it by hand while the app isn't running.
* `feeds.json` -- for each feed, the `ETag` and `Last-Modified` its server sent, when it was last read, and what went wrong if something did.
* `river.json` -- the posts, and which are read. A feed's current posts are all kept, and the 200 newest it no longer lists. Of those it no longer lists, a post that's been read goes 30 days after its date, and when there are more than 5000 posts in all the oldest go. The river shows the newest 300. Marking a post read is written to the file a second or two later, or when the app quits, so a run of clicks is one write.

## How it works

`main.js` reads the feeds, in the app: when it starts and then every so many minutes. A feed is asked for with `If-None-Match` and `If-Modified-Since`, so one that hasn't changed answers 304. `feedParser.js` reads RSS 2.0 (and RSS 1.0's shape) and Atom with a small XML reader of its own: no DOCTYPE is read, so no entities but XML's, and there are limits on size (5 MB), depth and count.

A feed is untrusted, like a page. An item's HTML is never drawn: it's reduced to its words, which are escaped when they go in the page. When an item has a `source:markdown` element, as Dave Winer's feeds do, that's what's shown, through the app's own Markdown converter, which takes HTML out; its links and pictures are kept only when they come out as http or https addresses.

The river page is made in `main.js` and handed to the shell through `context.onPageFetched`, for the address `bonbon.addInternalPage ("river")` registered. `renderer.js` adds what depends on the reader, each time the page is shown: the bar under the title, the unread marks, an Unsubscribe button beside each feed.

`code/test/feeds.js` tests it, with the fixtures in `code/test/fixtures/feeds/`.
