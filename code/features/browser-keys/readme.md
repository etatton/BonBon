# browser-keys

The keys a browser has that BonBon was missing.

* File: Open Location... (CmdOrCtrl+L), Print... (CmdOrCtrl+P), Save as PDF...
* Tab menu: Next Tab (Cmd+Option+Right on the Mac, Ctrl+PageDown elsewhere, and Ctrl+Tab), Previous Tab (Cmd+Option+Left on the Mac, Ctrl+PageUp elsewhere, and Ctrl+Shift+Tab), Reopen Closed Tab (CmdOrCtrl+Shift+T), Select Last Tab (CmdOrCtrl+9). CmdOrCtrl+1 to 8 select the first eight tabs; they're keys only, with no menu items.

The last 25 closed tabs are remembered (address and scroll place, not saved between runs); Reopen Closed Tab opens the newest at its old place in the strip. Print and Save as PDF are dimmed on an empty tab, a PDF or a download. Printing uses the window itself: `style.css` has an `@media print` section that hides the chrome and lets the page flow over the sheets, black on white, with link addresses after the words (a preference turns that off). Save as PDF takes its file name from the page's title.
