# What's new for readers

*This page was written by Claude.*

Written 12/5/26, for the BonBon that follows 0.6.59.

Nineteen things were added to BonBon at once. Each is small, and each can be turned off or left alone; Preferences (in the BonBon menu, or the three dots) has a section for most of them. This page says what each one is for, in the order you're likely to meet them, and its key. Where it says Cmd, that's the Command key on a Mac and Ctrl everywhere else.

### The size of the text

Pinch the page on a trackpad, or hold Cmd and turn the mouse wheel, and the text gets bigger or smaller. Only the page changes; the tabs and the address bar stay the size they are. **Cmd-=** is Bigger, **Cmd--** is Smaller, **Cmd-0** is Actual Size, all in the View menu.

### Each site keeps its own look

The size you chose and the stylesheet you picked while reading a site stay with that site. Go to another and it has its own, or the ones you set in Preferences for everywhere else. View > Forget This Site's Settings gives a site the defaults again. No key.

### Width, line height, font

Click the A in the address bar. Under the stylesheets there are now four controls: how wide the column of text is, how far apart the lines are, the font, and whether the text is justified. They work over whichever stylesheet you're using, and Reset puts it back as its designer made it. No key.

### Focus mode

**Cmd-Shift-F**, or View > Focus Mode. The tabs, the address bar, the bookmarks and the sidebar go away and leave the page. Move the mouse to the top of the window and they slide back for as long as it's there. Escape leaves.

### Read aloud

**Cmd-Shift-A**, or the speaker in the address bar. The page is read to you by your system's voice, a paragraph at a time, with the paragraph being read marked in the page. A small bar at the bottom of the window pauses, skips, and sets the speed and the voice. Click a paragraph to read from there. Escape stops.

### Where you stopped

Open a long page again and it opens where you stopped reading, at the same words, even if the window is another size now. An empty new tab lists the pages you haven't finished, under Continue reading. Nothing to press.

### Outline

**Cmd-Shift-O**, or View > Outline. The headings of the page you're reading, in the sidebar. Click one to go there. The one you're in is marked, and follows you as you scroll. It's on to begin with, in a window wide enough for it.

### Table of contents

View > Table of Contents. For a site that has a table of contents, the whole site as an outline in the sidebar, with the page you're on marked. Click a line to go there; the arrow keys work when you've clicked in it, and a box at the top narrows it to the lines with the words you type. It's off until you turn it on. No key.

### Link previews

Rest the mouse on a link for a moment and a small card says where it goes: the page's title, its author and date, and how it starts. A link to a web page that isn't Markdown says it will open in your other browser. Nothing to press, and Preferences can turn it off. It's for links to pages on the site you're reading; to have it for links to other sites too, which means asking those sites for the page while you're only pointing, turn off Only for links on the same site in Preferences.

### Turning pages

The **Left** and **Right arrow keys** go to the page before and the page after, where the two arrows above the page go. A two-finger swipe sideways does the same. Not while you're typing, and not while a panel is open.

### The keys other browsers have

**Cmd-L** puts you in the address bar. **Cmd-P** prints the page, without the browser around it, and File > Save as PDF makes a file of it. **Cmd-Shift-T** reopens the tab you just closed. **Cmd-1** to **Cmd-8** go to a tab by its place, **Cmd-9** to the last one. Next and previous tab are **Cmd-Option-Right** and **Left** on a Mac, **Ctrl-PageDown** and **PageUp** elsewhere, and **Ctrl-Tab** everywhere.

### Feeds, and the River of News

When a site has a feed, the feed icon in the address bar goes dark; click it to subscribe. **Cmd-Shift-N**, or the button beside it, opens the River of News: the new posts from every feed you follow, newest first, on one page. The button wears the count of the ones you haven't read. The Feeds menu imports and exports your list as OPML.

### The library

Every page you read is kept on your disk. If the network is gone, or the site is, a page you've read before still opens, with a line saying it's the copy and when it was made. **Cmd-S** keeps the page in front for good, with its pictures; File > Save This Site Offline keeps a whole site. File > Library shows what's kept and lets you remove any of it.

### Search everything you've read

**Cmd-K**. A box in the middle of the window. Type a few words and the pages you've read that have them are listed, best first, with the words in their place. Return opens one, at the first match.

### Highlights and notes

Select some words and a small box offers Highlight, in four colors, and Add Note. **Cmd-Shift-L** highlights the selection without the box. A page's highlights are listed in the sidebar, under Notes. They're saved as Markdown files, one for each page, in a folder you can open (File > Open Highlights Folder), and File > All Highlights lists every page that has some.

### Edit this page

A Markdown file on your own disk (File > Open local file) can be edited where you read it. **Cmd-E**, or the pen that shows in the address bar for such a file, opens its text at the left; the page at the right is drawn again as you type. **Cmd-S** in the text saves. File > New Markdown File starts one.

### Pages that link here

At the foot of a page, in small type, the other pages on the same site that link to it, each with the sentence the link is in. BonBon learns them from the pages you read; a button there, Find more on this site, lets it read the rest of the site's table of contents for more. Nothing to press.

### Page handlers

Tools > Page Handlers. A page handler teaches BonBon to show a kind of file that isn't Markdown. The panel lists the ones you have, turns one off, removes it, and installs one from an address, after showing you what it is. No key.

### Privacy

Preferences > Privacy. When BonBon starts it tells a counter of the developer's that a copy of BonBon started, and nothing else. Now there's a checkbox that turns that off.

## What BonBon asks the network for by itself

With all of this on, starting BonBon asks your home page's site for one more small file than it did before, the site's `bonbon.json`, a second time, to see whether the site has a feed. If you've subscribed to feeds, each is read once when the app starts, and then every half hour (Preferences > Feeds). A link you rest the mouse on is asked for, for its preview. Nothing else is fetched that you didn't open: the library keeps what you read and doesn't go looking, and the pages that link here are only looked for across a site when you click the button that says to.
