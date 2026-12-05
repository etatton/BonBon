# reading-position

Remember where I stopped, and a Continue reading list.

## What the reader sees

* A page opened again, by a link, a bookmark, a typed address or a tab that came back from the last run, opens where they stopped reading it.
* A link to a place in the page (`#name`) goes to that place. Back, forward and reload open the page at its top, as they did.
* A page read to its end is finished, and opens at the top.
* An empty new tab lists **Continue reading**, the pages that aren't finished, the newest first, each with its title, its site, a thin bar and "x% read"; and **Recently finished**. A click opens the page in the tab; the x takes it off the list and forgets its place. The x is a button: Tab gets to it, Return or the space bar presses it.
* Preferences, under Reading position: "Remember where I stopped reading" (on to start with), and "Clear reading positions".

## How a place is kept

Two ways at once: a fraction of the way down the page, and a text anchor, the first block in view (which one, counting from the top, the 80 characters it starts with, and how far into it the top of the window is). The anchor is used when it's found, so the place is the same words in a window of another size or another stylesheet. If the page was edited and the block moved, its words find it; if they're gone, the fraction is used.

A place is noted when the reader scrolls (measured at the first scroll and then four times a second at the most, with one more after the scrolling stops; the app is told every two seconds), when the tab goes to another page or closes, and when the window closes. Only a Markdown page drawn as a page has one: not the Markdown view, an XML file, a picture, a PDF. A page that fits in the window has none. A page opened and left without scrolling keeps the place it had. A reader back at the very top of an unfinished page has no place in it, and it comes off the list.

A tab that only comes back to the front, at the place the list already has, isn't noted again: its time doesn't change and nothing is written.

## When the page is laid out again

Each tab has the place the reader is at in its page (`tab.readingPositionPlace`: the anchor, and the stylesheet and column width it was measured in). When the reader picks another stylesheet, or the page's column changes width (the window, the sidebar), the page in front is scrolled so the same words are at the top, and that scroll isn't taken for the reader's, so the place that's kept stays theirs. A tab that was behind at the time goes to its words when it comes to the front. The place isn't measured again in the new layout, so it doesn't creep from one stylesheet to the next. A window whose top was in the space above a paragraph comes back with that paragraph at its top, a few pixels off.

When the reader changes the size of the text, the zoom feature holds the page where their fingers are and says so (`zoom.sizeChanged`); the place is measured again where the window is then, and the page isn't moved a second time.

With the find bar open and a match in the page, a page opens at the match the bar shows, not at the kept place; the place stays as it was.

## Where it's kept

`<data folder>/features/reading-position/positions.json`, `{pages: [{url, title, fraction, ixBlock, snippet, blockOffset, flFinished, when}]}`, written by `main.js`: a few seconds after a change, and at once when a tab or the window closes. No more than 2000 pages; the ones read longest ago are dropped. The window has the whole list in memory (`reading-position.load` at startup), so drawing a page never waits for the app.

The pref is `reading-position.flOn`.

## Notes

* The Clear row in the Preferences panel is added by this feature's renderer.js, because `bonbon.addPreference` has no type for a button. If it gets one, the row should move to it.
* Titles and addresses came from pages: they're put in the list as text, and an address is only made a link when it's http, https or a file.
* The test is `code/test/reading-position.js`; its pages are in `code/test/fixtures/reading/`.
