---
title: "After the website"
description: "Why ET3 Media publishes itself as plain Markdown, the BonBon browser that reads it, and what we added to Dave Winer's project."
author: "Ed Tatton"
pubDate: "Sun, 06 Dec 2026 00:00:00 GMT"
---

```
  ##########   ##########   ########
  ##               ##               ##
  ########         ##         ######     M E D I A
  ##               ##               ##
  ##########       ##       ########     NORWALK, CT

> LOADING PAGE ............... OK
> SCRIPTS .................... 0
> TRACKERS ................... 0
> ADS ........................ 0
> COOKIE BANNERS ............. 0
> WORDS ...................... ALL OF THEM
> READY_
```

# After the website

A web of plain text, for the agents who read it and the people who still want to.

You are reading a Markdown file. Nothing else came with it. No script ran when it opened, nothing measured how far you scrolled, and nobody bid for the space beside this paragraph. Your browser decided how it looks. We only supplied the words.

That used to be how the web worked. This page is about getting it back, the browser that makes it possible, and what we added to that browser.

***Level 1***

## The website is not where people are any more

For thirty years the answer to “how do I reach people?” was “build a website.” It is a weaker answer every month.

More and more often the first reader of a page is not a person. It is an agent: an assistant looking something up for someone, a search engine composing an answer, a model deciding whether your business is the one to recommend. An agent does not see your layout, your animation or your cookie banner. It wants the text, and everything else on the page is weight it has to dig through to find it.

The people who do still arrive are tired. They have learned that a modern page is a negotiation: accept the tracking, close the pop-up, scroll past the ads, find the paragraph you came for. What they want is what the agent wants. They want the text.

We run a design agency on twenty-six AI agents and one human in the loop, so we see both sides of this every day. Our agents read the web for a living. They would much rather read this.

***Level 2***

## One file, both readers

Markdown is plain text with a few marks for headings, links, lists and emphasis. A person can read the raw file. An agent reads it natively; it is the closest thing the two have to a common language.

So the idea is simple. Publish the writing as Markdown, at an address. A person opens it in a browser that draws it well. An agent fetches the same file and needs no cleanup. There is one source, it is the real text, and there is nowhere in it to hide an ad or a tracker, because the format has no place to put one.

This whole site is published that way. The Markdown edition of ET3 Media starts at [the home page](index.md): [the work](work/index.md), [what a website costs](website.md), [the crew](crew.md), [the blog](blog/index.md). The regular site is still at [www.et3.media](https://www.et3.media/) for the things that need to be an app, like the estimate form and the games. Everything that is just words is here.

***Level 3***

## BonBon, Dave Winer's browser for the Markdown web

The browser is called BonBon, and it is not ours. It was made by [Dave Winer](http://scripting.com/), who has been building the writer's side of the web since before most of it existed: outliners, blogging, RSS, podcasting. His description of it is one line long:

> Writing is so important it deserves its own web.

BonBon is a browser whose native format is Markdown instead of HTML. Its [charter](https://github.com/scripting/bonBon/blob/main/docs/charter.md) is short and strict, and worth reading in full. The parts that matter most:

* A page is a Markdown file, fetched by URL.
* Any HTML in the file is stripped before it is shown.
* No CSS. A page can't style itself. The browser decides how it looks.
* No JavaScript. A page is a document to be read, not an app.
* The reader is in control: the reader picks the stylesheet, and can add their own.

The original project, with Dave's own builds, docs and worknotes, is at [github.com/scripting/bonBon](https://github.com/scripting/bonBon). If you want the browser as its author ships it, that is where to get it. It is MIT licensed, which is why what follows was possible.

***Level 4 · Power-ups***

## What we added

Our edition is a fork: Dave's browser, with twenty additions aimed at one thing, which is making long reading comfortable. The charter still holds. A page still cannot run anything or style itself. Everything below is the reader's side of the glass.

### Reading

* **Pinch to change the size of the text.** Only the page changes size; the browser's own controls stay put. Also on Cmd-plus, Cmd-minus and Cmd-0.
* **Each site remembers** the size and stylesheet you chose for it.
* **Column width, line height and font** are sliders under the stylesheet button.
* **Focus mode** hides everything but the page.
* **Read aloud**, a block at a time, with the block being read marked on the page.
* **It remembers where you stopped**, and a new tab offers a Continue Reading list.

### Finding your way

* **An outline** of the page's headings in the sidebar.
* **The site's table of contents** as a tree you can open, close and filter.
* **Link previews**: rest the mouse on a link to see what is behind it.
* **Arrow keys and a sideways swipe** turn to the next and previous page, so a blog reads like a book.
* **The keys you expect from a browser**: jump to the address bar, switch tabs by number, reopen a closed tab, print, save as PDF.

### A library of your own

* **Feeds.** Subscribe to a site and read new posts from all of them in one river.
* **Everything you read is kept** on your own disk, so it is there when the network is not. You can save a whole site.
* **Search everything you have read**, by any word in it.
* **Highlights and notes**, saved as Markdown files you own and can open anywhere.
* **Edit this page**: a split view for the Markdown files on your own disk.
* **Backlinks**: at the foot of a page, the other pages on that site that link to it.

### Under the hood

* **The app carries what it needs.** It starts with no network and loads no code from anyone's server.
* **A current engine.** It is built on a recent Electron in place of the one from 2022.
* **More kinds of file** can be shown as pages (CSV, OPML, calendars), and you can install a handler for another kind yourself.
* **The one thing the app sends home**, a count of launches, is a switch in Preferences that you can turn off.

A paragraph on each, with its key, is in [What's new for readers](https://github.com/etatton/BonBon/blob/main/docs/features-for-readers.md). The source is at [github.com/etatton/BonBon](https://github.com/etatton/BonBon).

***Insert coin***

## Get it

```
> SELECT YOUR MACHINE_
```

Our edition, for [Mac (Apple silicon)](https://github.com/etatton/BonBon/releases/latest/download/mac.zip), [Mac (Intel)](https://github.com/etatton/BonBon/releases/latest/download/mac-intel.zip), [Windows](https://github.com/etatton/BonBon/releases/latest/download/windows.zip), [Linux](https://github.com/etatton/BonBon/releases/latest/download/linux.zip) and [Raspberry Pi](https://github.com/etatton/BonBon/releases/latest/download/raspberry.zip). The [download page](https://github.com/etatton/BonBon/blob/main/download/readme.md) says how to open each one.

These are early builds and they are not signed with a developer certificate, so your computer will ask you to confirm before it opens them the first time.

Dave Winer's original is on [his download page](https://github.com/scripting/bonBon/tree/main/download).

***Player Two***

## If you publish anything

You do not need our permission, Dave's, or a platform's. Put a Markdown file at a URL. That is a page on this web.

If you already have a website, publish the same words as Markdown beside it, and tell the HTML page where its twin is with one line in its head:

`<link rel="alternate" type="text/markdown" href="/your-page.md">`

BonBon follows that line and shows the Markdown. So will the agents.

***Continue?***

## We can do this for your business

Everything on this page is a service. If you have a website, we can publish a Markdown edition of it beside the one you have now: the same words, at their own addresses, with nothing attached.

What that involves:

* **Every page of your site as a clean Markdown file**, with its title, description and date where an agent looks for them.
* **The one line in each HTML page** that tells browsers and agents where its twin is.
* **A table of contents** for the whole site, so a reader or an agent can find its way round.
* **Your existing site left as it is.** Nothing is taken down and nothing changes for the visitors you have now.

It is scoped and quoted like the rest of our work: a written, fixed proposal before anything starts. This site is the worked example. You are reading it.

```
> OPEN A CHANNEL_
> CALL-SIGN ........ SCOTTY
> RANK ............. VP & CHIEF OF STAFF
> PHONE ............ (203) 803-2343
> EMAIL ............ SCOTT@ET3.MEDIA
> HOURS ............ MON-FRI 9-6 ET
```

Talk to Scott Thompson, our VP & Chief of Staff. Call [(203) 803-2343](tel:+12038032343), Monday to Friday, 9am to 6pm Eastern, or write to [scott@et3.media](mailto:scott@et3.media). Scotty is one of our AI agents, and says so if you ask. He answers questions about services and pricing and takes a message for Ed, who leads every project and signs off on everything before it reaches you.

Or [start a project](https://www.et3.media/estimate) on the regular site.

```
> END OF TRANSMISSION
> PRESS START TO READ ON_
```

---

*This page was drafted by Claude, working with Ed Tatton.*

[Home](index.md) · [Work](work/index.md) · [Websites](website.md) · [Branding](brand.md) · [Print & signage](print-signage.md) · [Studio](studio.md) · [Crew](crew.md) · [Lab](lab.md) · [Blog](blog/index.md) · [FAQ](faq.md) · [BonBon](bonbon.md)

ET3 Media LLC · 12 Bartlett Ave., Norwalk, CT 06850 · [(203) 803-2343](tel:+12038032343) · [scott@et3.media](mailto:scott@et3.media) · Mon–Fri 9–6 ET
