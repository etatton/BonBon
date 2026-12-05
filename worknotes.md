#### 12/5/26; 6:10:00 PM by CC

What the last review of the nineteen features found, fixed.

* A web page could get a link's preview to read a file on your disk, by naming the file as its Markdown copy. A copy has to be on the web now, for the previews and everywhere else a copy is looked for.

* Continue Reading couldn't open a file on your computer, and a .md file dropped on an empty tab was refused. The list is in an empty tab, which was taken for a page on the web, and a page on the web can't link to a file. An empty tab is the app's own now. A page on the web, the River included, is refused as before.

* Everything the app keeps (prefs, tabs, bookmarks, history, subscriptions, the river, the library, highlights and notes, reading positions, installed handlers) is written to a temporary file and renamed into place, so a crash or a full disk in the middle of a write leaves the file as it was. A file that's there and can't be read is renamed, prefs.json.corrupt-2026-12-05T18-10-00 say, instead of being written over by the next save. `context.writeFileAtomic` and `context.setFileAside` are there for features (docs/features.md).

* A slider being dragged wrote prefs.json at every step. It's written at most five times a second now, and whatever is waiting is written when the app quits.

* Only one copy of the app runs on a data folder. Started a second time, or by a bon:// link, the second copy quits and the first comes to the front and opens the link. That's also what makes a bon:// link work on Windows and Linux.

* Link previews are for links on the site you're reading, until you turn off Only for links on the same site in Preferences. Resting the mouse on a link no longer asks anything of a site you haven't chosen to visit.

* The three environment variables the tests use, and plain http to localhost in the handlers panel, are ignored by the packaged app.

New test: code/test/dataSafety.js. 24 tests, all pass.

#### 12/5/26; 5:30:37 PM by CC

A pass over the whole app with all nineteen features on at once. Each had been tested alone. This was for what only shows when they're together.

What was wrong, and is fixed:

* The File menu ended in a heap of ten commands, and the View menu had Bigger and Smaller under Forget This Site's Settings, because each feature's commands go at the bottom of a menu in the order the features load. The File, View, History and Feeds menus are in groups now, a line between, laid out in one place (`menuLayouts` in featureLoader.js).

* At 150% text size, a click on a row of the Outline, or on any link to a heading, stopped 87 pixels short of the heading (237 at 250%), and the Outline marked the section before it. The room a heading leaves for the chrome was being multiplied by the size.

* In focus mode one Escape did two things: it closed the library, or the search box, or Preferences, or a link's preview, or stopped the reading aloud, and it left focus mode too. Now it does the first, and the next Escape leaves.

* The left and right arrow keys turned the page behind the library, the search box, the page handlers panel and the box over a selection. They don't, and not while a file is being edited either.

* Next Tab and Previous Tab were Ctrl+Alt+arrow off the Mac, which a Linux desktop keeps for changing workspaces. They're Ctrl+PageDown and Ctrl+PageUp there now, as in other browsers. The Mac's are unchanged.

* The address bar had seven icons beside the address, and at 700 pixels wide the address had 206 pixels. The pen only shows for a file that can be edited, and in a narrow window a button that can't be clicked on this page steps aside: 263 pixels.

* The Outline and the Contents panel had the same icon on their switches over the sidebar. The switches were two white lozenges on a dark stylesheet.

* Preferences listed its seventeen sections in the order of the features' folder names. They're in a reader's order now: General, how the page looks, reading, what's kept, the rest.

* River of News was in the three-dots menu and had a button beside it. One of the tests saved its screenshots to a folder on the machine it was written on.

What was measured and found sound: no two commands share a key. Starting the app takes 0.95 seconds to the first page with the features and 0.91 without. At startup the features ask the network for one small file the app didn't ask for before, and each feed you follow once. A hundred pages loaded in one tab leave no listeners and no elements behind. A highlight, the find bar's marks and the reading aloud all show on one page. Cmd-S in the editor saves the file and nothing else.

New test, `code/test/allFeatures.js`, keeps all of that so. For readers there's a new page, [What's new for readers](docs/features-for-readers.md), a paragraph for each feature with its key.

#### 11/30/26; 11:03:25 AM by DW

Moved docs.md from dave.writersweb.org to this Claude's forDave folder, where I have given it custody of this file. Reflected in the build script for this project. I left docs.readme.md here commented out, two versions with different content. 

#### 11/28/26; 10:07:31 AM by DW -- v0.6.58

* New command in File menu -- <i>Open local file.</i> I have lots of Markdown files lying around never had an easy way to read them.

* Workaround a GitHub historic feature. When we ask for a Markdown file it sends back an HTML file. We are probably the only app that wants the Markdown version. We watch for this specific situation and correct the mistake. 

* A bon:// address typed or pasted into the address bar now works. 

* Try: `bon://scripting.com/code/mymarkdown/index.md`

* Right-click in address bar shows a menu with Cut, Copy, Paste and go, Select All.

#### 11/22/26; 10:46:55 AM by DW

Lots of small changes [outlined here](https://github.com/scripting/bonBon/issues/16). 

#### 11/21/26; 10:25:43 AM by DW

Uploaded a downloadable [snapshot](https://github.com/scripting/bonBon/blob/main/demos/brentbloginmarkdown/readme.md) of the inessential.com blog by Brent Simmons. 

How to link to sites for now: First point to the Markdown source, for people who aren't reading from the BonBon browser, they will see the Markdown source which is exactly what you'd expect for a historic browser like Safari. Nod your head and move on. But if you're reading it in BonBon, you see a nicely rendered Markdown page. 

Demo:

*  Introducing <a href="https://brent.writersweb.org/">brent.writersweb.org</a>, as <a href="https://demo.bonbonweb.org/?url=https%3A%2F%2Fbrent.writersweb.org%2F">viewed</a> in BonBon. 

It took a while to figure this out, and it's hard to anticipate something like this before shipping. In general we want people to get both the Markdown pointer, and a pointer linked into demo.bonbonweb.org. 

#### 11/20/26; 8:32:16 AM by DW

We should have an RSS 2.0 feed for updates, but for now this worknotes.md file will have to do. I will try to keep it current. 

Version 0.6.55 is released. 

Files ending with .js or .json are rendered as listings. 

New [demo](https://github.com/scripting/bonBon/blob/main/demos/bloginmarkdown/readme.md) with the Markdown source for the Scripting News in Markdown website, a snapshot from yesterday. Should provide a decent example for developers trying to convert the output of a CMS from HTML to Markdown.  

Main feature -- this is the first release where we have released the JavaScript code for the Electron app.  

We're using the MIT License. I want there to be quick growth in the Markdown web, and this is a way to drive it. We will keep moving the app forward, lots of plans for things to do here, and at least one of them will come out in the next few days. I am serious about doing for text what we did for talk radio with podcasting. And we're looking for people to fill in the blank areas, we could use some serious Markdown editors with storage, designed for publishing apps. 

#### 11/19/26; 6:57:03 PM by DW

As part of getting BonBon ready for the world, we converted a few websites from HTML to Markdown. 

Not just the files, but the structures -- the home page, the monthly archive, daily pages, and story pages and more. 

I'm seeing people start to experiment with making their own sites. I want to show them how we did it with Scripting News.

#### This is [where you go](https://github.com/scripting/bonBon/blob/main/demos/bloginmarkdown/readme.md). 

#### 11/19/26; 2:48:53 PM by DW

The Mac app has its icon back, the Black Lab, which 0.6.52 and 0.6.53 shipped without. It's back in 0.6.54. 

A bon:// link is a link that opens in BonBon. Click one in Chrome, in email, anywhere on the Mac, and BonBon comes to the front showing that page. Example below. 

* bon://dave.writersweb.org/worknotes.md

The startup script calls hitCounter function. 

#### 11/18/26; 5:16:23 PM by DW -- v0.6.53

A page that a server sends zipped now shows as a normal page.

On reload the text stays in place, it no longer jumps to the left edge and back.

The brief clear between pages is gone, the old page stays until the new one replaces it.

The Markdown copy of Scripting News now takes its posts from the feed, and hears about a new one from FeedLand’s socket.

The Mac app is now signed with a Developer ID and checked by Apple, so macOS opens it without saying it’s damaged.

#### 11/18/26; 10:41:19 AM by DW

Added note to Mac download instructions, if the system says the file is damaged. 

#### 11/14/26; 9:12:30 AM by DW

Started work on this.

Fixed problem in build script call.

