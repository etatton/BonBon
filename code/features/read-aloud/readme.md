# Read aloud

12/5/26 by CC

The page, read to you by the system's voice (`window.speechSynthesis`). The speaker button in the address bar, or View > Read Aloud (CmdOrCtrl+Shift+A), starts it; either one again stops it.

## How it reads

* A block at a time: headings, paragraphs, list items, quotes, the rows of a table. A picture is said as "Picture: " and its alt text. Code blocks are skipped unless the pref says to read them.
* It begins at the first block that shows in the window, or at the selection when there is one in the page.
* The block being read is marked in the page and kept in the window. A list item that holds a list is marked by its own words only (a CSS highlight over ranges), since the items inside it are blocks of their own.
* While it's reading, a click on a paragraph reads from there. A click on a link is still a link.
* A small bar at the bottom of the window: back a block, pause or go on, ahead a block, where it is ("3 of 27"), the speed (0.75x to 2x), the voice, and an x that stops it. The four icons are buttons from the keyboard too: Tab reaches them, Return or the space bar presses them. Escape stops the reading, unless it's typed in a field or a menu.
* It stops at the end of the page, when the tab goes to another page or the reader reloads it, when another tab comes to the front, when the tab closes, and when the Markdown button shows the source.
* A live reload, the page changing on the site while it's being read, doesn't stop it. When the new page is in, the reading finds its block again by its words (the nearest one, when several say the same thing) and goes on; what's being said isn't interrupted. If the block itself changed, the one now in its place is said from its start.
* On anything that isn't a Markdown page (an empty tab, a JSON file, a picture, the source) the button is gray and the command is off.

The system's voices can take a moment to arrive, up to a second and a half; the bar says "Looking for voices" meanwhile, and the button, the command or Escape calls it off. When the system has no voices, which is usual on a Linux machine without speech-dispatcher, the bar says so. It says so too when the system's speech fails partway, and when a page has no words to read.

## Prefs

In Preferences, under Read aloud: `read-aloud.voice` (the voice's voiceURI, empty for the system's own), `read-aloud.rate` (0.75 to 2) and `read-aloud.flReadCode`. The bar's two menus write the first two.

## For a test, or another way of speaking

Everything is said through one small object, and `readAloudSetSynth (theSynth)` puts another in its place:

	{
		getVoices: function () {...}, //[{id, name, lang}]
		speak: function (theText, {rate, voice}, callback) {...}, //callback (err) when it's been said or couldn't be; not for one that was canceled
		cancel: function () {...},
		pause: function () {...},
		resume: function () {...}
		}

`test/read-aloud.js` uses one that says nothing and writes down what it was asked. Nobody has heard this feature speak on the machine it was written on, which has no voices: the order, the mark, the controls and the stopping are tested, the sound is not.

## What it doesn't do

* It doesn't mark the word being spoken, only the block.
* It doesn't pick a voice by the page's language; the reader picks the voice.
* Changing the speed or the voice says the current block again from its start.
