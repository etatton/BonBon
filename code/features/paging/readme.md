# paging

Left and Right arrow keys go to the previous and next page, the same places the arrows above the page go. A two-finger sideways swipe on a trackpad and a swipe on a touchscreen do the same. A chevron slides in from the side for a moment; when the page has no neighbor in that direction it only bumps.

Nothing happens while focus is in an input, textarea, select or editable element, with Shift, Ctrl, Alt or Cmd held, while a panel or dialog is open (find bar, stylesheets, preferences, the three-dots menu, and anything another feature has up over the page: the library, the search palette, the page handlers, the box beside a selection, the editor; it asks `bonbon.isPanelOpen ()`), on anything but a Markdown page, or when the window or the element under the pointer scrolls sideways (a wide code block). A swipe has to be mostly sideways and long enough, and counts once per gesture. Space and Shift+Space are left to the window.

Preferences (section Paging): `paging.flKeys`, `paging.flSwipe`, both on.
