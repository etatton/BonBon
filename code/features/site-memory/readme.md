# site-memory

The size of the text and the stylesheet are remembered for each site.

When the reader changes the size (the zoom feature) or picks a stylesheet with the A in the address bar while reading a site, that site keeps it. Every other site keeps the defaults: the Text size in the Preferences panel, and the stylesheet named there. Going from one site to another, in a tab or between tabs, puts the right ones in place before the page is seen.

## In the app

* Preferences, under Sites: **Remember size and stylesheet for each site** (on to start with), and **Stylesheet for the other sites**. With the checkbox off there's one size and one stylesheet everywhere; what the sites had is kept for when it's turned on again.
* View menu: **Forget This Site's Settings**, gray when the site in front has none.
* Actual Size, the zoom feature's command, is 100% for the site, kept like any other size. To give a site the default size again, use Forget This Site's Settings.
* **Stylesheet for the other sites** lists the stylesheets in the reader's folder as they are when the panel opens.
* A stylesheet picked in an empty tab, where there's no site, is the one for the other sites.

A site is an address's origin, `https://example.com`; every file on the reader's disk is one site.

## Prefs

* `site-memory.flRemember` -- true when it isn't set.
* `site-memory.stylesheet` -- the name of the stylesheet for a site with none of its own. Until it's set it's the stylesheet the reader had when the app started; it's written down the first time a site gets one of its own.
* For a site (`bonbon.prefs.getForSite`): `site-memory.stylesheet` and `site-memory.percent`.

## How it works

It listens for `stylesheetChanged`, and keeps the name for the site when the reader made the change (not when `flByFeature` says a feature did). When a page arrives for the tab in front (`pageLoaded`) and when a page is shown (`pageShown`) it calls `bonbon.setStylesheet` if the page's site wants another one; that blanks the column until the stylesheet and its fonts are in. The size is the zoom feature's to draw: this one answers its `zoom.getPercent` event and keeps what `zoom.percentChosen` says. Without the zoom feature the stylesheet is still remembered.

`bonbon.getStylesheets` and `bonbon.setStylesheet` were added to `featureApi.js` for this.

## Test

`code/test/zoom.js`.
