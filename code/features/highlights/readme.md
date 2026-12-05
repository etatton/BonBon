# Highlights

Highlights and notes on the pages you read, saved as Markdown.

## Using it

* Select some words in a page. A small box comes up beside them: **Highlight** (in your usual color), four colors, and **Add Note**. Or choose Highlight Selection in the Edit menu, CmdOrCtrl+Shift+L.
* Click a highlight to see its note, change the note, change the color, or delete it. A highlight with a note has a dotted line under it.
* The **Notes** panel in the sidebar lists the page's highlights in the page's order. Click one to go to it. The first highlight on a page brings the panel up; it stays, empty if need be, while the tab is on that page, so the text doesn't move back when the last one is deleted. Copy as Markdown, there and in the Edit menu, puts the page's quotes and notes on the clipboard, escaped as they are in the file.
* **All Highlights**, in the File menu and the three-dots menu, opens a page that lists every page with highlights. **Open Highlights Folder** is under it in the File menu.

In Preferences: the usual color, whether the box comes up when words are selected, and whether the Notes panel shows.

## The files

One Markdown file for each page, in the data folder's `features/highlights/`, named for the page's host and path (`example.com-2026-11-09-longread.md`). Two addresses that come to the same name get `-2`, `-3`; the `url` in the front matter says whose file it is.

	---
	title: 'Highlights: The long read'
	url: http://example.com/2026/11/09/longread.md
	created: '2026-12-05T10:00:00.000Z'
	updated: '2026-12-05T10:05:00.000Z'
	anchors:
	  - {id: k3j2h1, color: yellow, created: '2026-12-05T10:00:00.000Z', position: 1234, quote: 3f2a9c1b04, prefix: 'the words just before ', suffix: ' the words just after'}
	---

	# The long read

	Highlights from <http://example.com/2026/11/09/longread.md>

	> the words that were highlighted

	The note, as ordinary paragraphs.

The body is yours to edit, in BonBon's own folder or any editor: a quote, and under it its note. The file is read again each time its page is loaded and when it changes on disk, so an edited note shows in the open page.

* Change a note, or add one under a quote that has none.
* Put the quotes in another order, or delete one (its line under `anchors` goes at the next save).
* Type a new quote, `> some words from the page`: it's a highlight, found in the page by its words.
* What's above the first quote is kept as you leave it.
* A line of a note that begins with `>` is written `\>`, or it would be the next quote.

`anchors` is how a highlight is found again: the 32 characters before and after it and how far into the page it was, the W3C Web Annotation model's quote and position selectors. `quote` is a fingerprint of the quoted words (the start of their SHA-1), which is how a line knows its quote. If you edit a quote's words its line no longer matches and the quote is looked for by its words alone, in the default color.

If an edit breaks the front matter (the quotes taken off a title with a colon in it, say, so it isn't YAML any more) the file is read a line at a time: each line under `anchors` that still reads keeps its highlight's place and color, a quote whose line doesn't is found by its words, and the file is still the page's file, by its `url` line or else by the address in the body's "Highlights from" line. The next save writes it whole again. The reason is in the app's console.

`index.md` in the same folder is written by the app each time a highlight is saved and when All Highlights is chosen; don't edit it. The folder is read once for it, then a save changes only its own file's line; All Highlights reads the folder afresh.

A highlights file opened in BonBon is a page to read, not to highlight: nothing is offered or saved for a file in this folder.

## Finding them again

Each time the page is drawn the quote is looked for in its text, white space evened out. When the words are there more than once, the place whose neighbors match best wins, then the nearest to where it was. When the quote itself was changed a little but the words on both sides still stand, what's between them is highlighted and the box says the words have changed. When nothing is found the highlight is kept, in its file and in the panel under Orphaned, where it can still be read, noted or deleted; if the words come back, so does the highlight.

## How it's drawn

With the CSS Custom Highlight API. Nothing is added to the page's HTML, so find-in-page's marks and anything else that reads or wraps the page's text are undisturbed; when they change the page, the highlights are found again. A find match inside a highlight keeps find's color.

Nothing is drawn, offered or saved for a page that isn't Markdown, for the Markdown button's view of the text, or in an empty tab.
