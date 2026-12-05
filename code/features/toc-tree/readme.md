# Contents

The site's table of contents, `/.well-known/toc.opml`, as an outline in the sidebar: the whole site, not only the page's neighbors.

* It's off until you turn it on: **Table of Contents** in the View menu or the three-dots menu, or the checkbox in Preferences, under General beside the calendar's. A site with no table of contents has no panel. When the calendar is on too, the two share the sidebar and the small switches above choose.
* A wedge opens and closes a line. The page you're on is marked, the lines above it are opened and it's scrolled into view.
* Click a line that has a page to go there; Cmd-click or Ctrl-click opens it in a new tab behind. A line with no page opens and closes when it's clicked.
* Keys, when the tree has the keyboard (click in it, or Tab to it): up and down move, right opens a line or goes to its first child, left closes it or goes to its parent, Return goes to the page (with Cmd or Ctrl, in a new tab), Home and End. Up from the top line is the filter box; down or Return from the box is the tree.
* The filter box narrows the tree to the lines with all the words you typed, with the lines above them. A line that was found can be opened to see what's under it. Esc empties the box.
* The lines you opened are remembered for each site, in prefs.json, `sites[origin]["toc-tree.expanded"]`, the newest 500. Lines opened only to show where you are aren't remembered, and neither is what you open while filtering.

## How it stays fast

A line's children become elements when the line is opened, and are taken out when it's closed, so the window only holds what's showing. A line with more than 300 children shows them 300 at a time, with a "more lines..." line at the end. The outline is walked once per site to give every line an id (the names above it and its own) and to find the pages; the filter looks there, and shows the first 200 matches.

An include node (a folder with its own outline) is a line with the included outline under it; it has no page of its own.

The outline's text is untrusted: it's put in the window as text, HTML tags in a line's text are dropped and its entities read (by a parser that runs no script and loads no pictures), and only http, https and file addresses become links.

Test: `code/test/toc-tree.js`.
