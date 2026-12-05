# Search everything I've read

Full-text search of the library, the pages kept by the library feature (which this one needs).

**History > Search Everything I've Read** (CmdOrCtrl+K, and the three-dots menu) opens a box in the middle of the window. Type, and the pages that have those words are listed, best first: title, site, the day it was read, and a piece of the text around the first match with the matched words marked. The arrows move, Return opens the page in the tab, Cmd-Return (Ctrl off the Mac) in a new tab, Escape closes. The opened page is scrolled to the first match, which is lit for a couple of seconds.

## What matches, and in what order

* Every word typed has to be in the page.
* Words in "quotes" have to be side by side, in that order.
* The last word, while there's no space after it, stands for every word that starts that way (the commonest 64 of them).
* Words are runs of letters and digits, lower case, accents off: `cafes` finds `cafés`.
* Order: pages with more of the words in the title first; then a quoted phrase in the title; then the words side by side as typed; then how much of the text the words are, rarer words counting for more. Pages that come out even are newest first.

## How it's kept

`searchIndex.js` is an inverted index with word positions, in the main process: one small buffer of variable-length numbers for each word. A page saved by the library is added to it, a page evicted or removed is marked gone, and the ghosts are written out when they're a quarter of the index. It's saved in `<data folder>/features/library-search/index.bin`. At startup the file is read and compared with the library's list, so whatever changed while the file was stale is caught up. No packages.

The file is the whole index, so it isn't written for every page read: it's written when the app quits, when 200 pages have changed since it was, or ten minutes after a change; and not at all for a page read again with the same words. What the file is missing is indexed from the library at the next start, a third of a millisecond a page. When there's no file, or it can't be read, the whole library is indexed 200 pages at a time with the app's other work in between; a search meanwhile is answered from what's indexed so far, and the box says "Indexing… 400 of 10,000 pages."

A page's words are the text of its HTML as the reader sees it: nothing from inside a `<script>`, `<style>`, `<template>` or a comment, and not the heading at the top when it only repeats the title.

With 10,000 made-up pages of 300 to 1,200 words (the test builds them and prints the numbers; these are from the machine it was written on): 4 seconds to index them all, 0.4 ms a page; a 39 MB file, written and read in about 50 ms; a search takes from under 1 ms for a rare word or a phrase to 25 ms for the commonest words and short prefixes.

## Limits

Text with no spaces between words (Chinese, Japanese) is indexed as whole runs, so only a run's beginning is found. The match that's lit in the page is found again in the page as drawn; when the words are only in the front matter's title and nowhere in the text, the page opens at the top.

The test is in `code/test/library.js`, with the library's.
