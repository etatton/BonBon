# Focus mode

View > Focus Mode (CmdOrCtrl+Shift+F, also in the three-dots menu) hides the tab strip, address bar, bookmarks bar, sidebar and link status and leaves the page text, centered. Move the mouse to the top edge of the window and the chrome slides back in while the mouse is over it. Escape leaves; an Escape that closed something else first (the find bar, a panel, a link's preview, the reading aloud) doesn't, the next one does. "Esc to leave" shows for two seconds when you go in (a preference turns that off).

Pref keys: `focus-mode.flOn` (remembered between launches), `focus-mode.flHint`.

How: a `focusmodeOn` class on the body. It sets `--chromeHeight` on the body, which beats the value the shell measures on the root, and the chrome is moved off the top with a transform, so peeking at it never moves the page. Animations are off under prefers-reduced-motion. On the Mac the traffic lights stay where they are, over the page's top left corner; the window can still be closed, and dragged by the tab strip when it's peeked in.
