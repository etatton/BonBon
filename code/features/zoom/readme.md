# zoom

The reader changes the size of the page's text. Only the page: the tabs, the address bar, the bookmarks bar and the sidebar stay the size they are.

## How the reader does it

* A pinch on the trackpad, or Ctrl or Cmd with the mouse wheel, over the page.
* Two fingers on a touchscreen.
* **Bigger** (CmdOrCtrl+=, and CmdOrCtrl+Plus), **Smaller** (CmdOrCtrl+-) and **Actual Size** (CmdOrCtrl+0) in the View menu. They go by tens. Actual Size is always 100%, the stylesheet's own size, whatever the Text size in the Preferences panel is. The number pad's plus, minus and zero work too.
* **Text size** in the Preferences panel, the size a page has when nothing else says.

The size is a percent of the stylesheet's own, 50 to 300. A small badge in the lower right corner says what it is while it changes. The text under the fingers, or at the top of the view for a menu command, stays where it is.

It applies to a page, to the Markdown button's source view, to View Source and to a code listing. A picture, a PDF and an empty tab are left alone, and the three commands are gray there.

## How it works

The stylesheets set the body's size in px and what's inside the column in rem, so no single font-size carries everything. The column, `.page`, is given the CSS `zoom` property in `style.css`, from `--zoomFactor`, a variable `renderer.js` sets on the root element (and removes at 100%). Everything in the column scales together: text, headings, code, pictures, margins, and the column's `max-width`, so a line holds the same words until the column reaches the edge of the window, and from there the text wraps to fit. The reader's own CSS can override the rule.

Two things keep the big sizes tidy. The column's parent gets a gutter that grows with the size (none at 100%), so the text and the link icon beside a heading stay clear of the window's edge. And a table that's too wide for the column at the size it's at gets the class `zoomTableWide` and scrolls sideways inside the column, as a code block does, so the window never scrolls sideways; a table that fits is left as the stylesheet lays it out.

A pinch is drawn once a frame, however many events arrive, and is saved when the events stop for a moment.

## Prefs

* `zoom.percent` -- a number, 100 when it isn't set.

## For another feature

Two events, fired with an object a listener may change:

* `zoom.getPercent`, `{url, percent}` -- the size is wanted for a page at `url`; `percent` is the reader's default. Set `percent` to answer with another.
* `zoom.percentChosen`, `{url, percent, flSaved}` -- the reader chose a size while on `url`; `percent` is always a number, 100 for Actual Size. Set `flSaved` to true if you kept it, and `zoom.percent` isn't changed.
* `zoom.sizeChanged`, `{percent}` -- the page in the window was drawn at another size and scrolled so the text under the reader's fingers (or at the top of the view) stayed put. Fired at each step of a pinch, and for a command. Not when a page is shown at its site's size.

The page in the window is sized again whenever a pref changes, so a listener that keeps sizes in prefs needs nothing more. `site-memory` is the one that does this. A tab has `zoomPercent`, the size it was last shown at.

## Test

`code/test/zoom.js` (this feature and site-memory together).
