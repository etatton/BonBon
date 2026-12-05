# Edit this page

A page opened from your own disk (File > Open local file...) can be edited where you read it.

* The pen in the address bar, or File > Edit This Page (CmdOrCtrl+E), opens the file's Markdown at the left of the window. The page stays at the right and is drawn again a moment after each change, by the same code that draws every page, so the front matter, the macros, the pictures and the stripping of HTML are what they'll be when the file is read. The front matter is part of the text.
* In the text: Tab types a tab (Shift-Tab takes one off the head of the line), Cmd/Ctrl-B and Cmd/Ctrl-I put the selection in bold and italic, Cmd/Ctrl-K makes it a link, Return in a list starts the next item, and in an empty item ends the list.
* Cmd/Ctrl-S, typed in the text, saves. So does the disk icon above the text. A dot before the file's name means there are changes that aren't saved.
* The line between the two sides drags; a double-click puts it back in the middle. The two sides scroll together.
* File > New Markdown File... asks where, makes a file with a little front matter, and opens it in the editor. It never replaces a file that's there: if the name is taken it says so, and nothing is written.
* On a page from the web there's no pen, and Edit This Page is gray: only files on your disk can be edited. (The pen was there, gray, until the whole-app pass of 12/5/26: with every feature's button in the address bar it was one icon too many to show on pages it can't do anything for.)

Preferences > Editor has the scrolling, the size of the text and the width.

## How it's built

* `renderer.js` -- the pane, the keys, the questions. What's being edited is kept on the tab, `tab.editorSession`.
* `main.js` -- reads the file, converts the text (`frontMatter.js` and `markdownConverter.js`, the calls `pageRequests.getPage` makes), writes the file, makes a new one. It asks the shell itself which page the tab in front is showing, and reads or writes only that file, only when it's a `file:` address with a Markdown name. A save goes to a temporary file beside the real one and is renamed over it. If the file on the disk isn't the one that was read (its time and then its hash are compared), nothing is written until the reader says to save over it. The time and hash are kept with each tab's editing (`tab.editorSession.baseline`), not by path, so when one file is open in two tabs a save in one is a change on the disk to the other.
* The window closing is caught with the window's own `beforeunload`.

## The two hooks it added to featureApi.js

They aren't in `docs/features.md`, which a feature doesn't edit; these two lines are for its Getting around list when the branch is merged.

* `bonbon.setPage (tab, {frontMatter, html, source})` -- puts a page your main.js converted in the tab, in place of the one there, drawn as a loaded page is (macros, captions, `pageShown`); the address and the history stay. False for an empty tab. For an editor's preview.
* `bonbon.addLeaveGuard (function ({tab, urlNext, flClosing, flFromHistory}, proceed) {...})` -- asked before a tab with a page in it loads another (a reload too) or closes. Answer true to hold the tab as it is, and call `proceed ()` later if the reader says to go on. Not asked when the window closes. Back and Forward move the tab's `ixHistory` before they ask for the page; while the guards are asked it's back on the page that's showing, and it moves again only when the load goes ahead, so a held tab's history is right.

The test is `code/test/editor.js`.
