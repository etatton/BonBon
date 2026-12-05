# Outline

The headings of the page you're reading, as an indented outline in the sidebar. Click one and the page scrolls there and the address bar gets its `#`, as the heading's link icon does it. The one you're reading is darker, and the outline follows it. The little arrow folds a section. A page with fewer than two headings has no outline.

View > Outline (CmdOrCtrl+Shift+O) shows and hides it; Preferences has the same switch, and how deep the outline goes. Folds are kept for as long as the tab shows that page.

Page content is only read, with `textContent`; nothing from the page is run or put in as HTML.

The outline is on by default, but only in a window at least 900 px wide (a narrower one would squeeze the text beside a 200 px column); it comes and goes as the window crosses that width. If another panel (the calendar) is the one showing, View > Outline shows the outline and leaves the preference alone; when the outline is showing it turns it off.

Each row is a link to the page's own address plus the heading's `#`, so the status bar, a middle-click and a drag see the page. The fold arrows are buttons, reachable by keyboard.

It uses one small hook added to `featureApi.js`: `bonbon.setAnchor (tab, id)` puts the `#` on the tab's address (address bar, saved tabs, `anchorFollowed`), as a link to a place in the page does. The scrolling is the feature's own.
