---
title: Formatting tour
author: Test Author
pubDate: 2026-11-16T08:15:00.000Z
description: Every kind of Markdown the tests look at.
---

# {{page.title}}

A page with one of everything. Text can be **bold**, *italic*, ~~struck~~, or `inline code`.

## Code blocks

A fenced block with a language:

```javascript
function greet (name) {
	const greeting = "Hello, " + name + "!";
	console.log (greeting);
	return (greeting);
	}
greet ("BonBon");
```

A fenced block with no language:

```
plain text in a box
  with its indentation kept
```

And a block with a very long line, to see what happens at the edge of the column:

```bash
curl --silent --header "Accept: text/markdown, text/x-opml" http://localhost:1999/2026/11/16/formatting.md --output /tmp/a-rather-long-file-name-for-the-result.md
```

## A table

| Stylesheet | Typeface   | Width | Mood     |
|------------|------------|------:|----------|
| Basic      | System     |   680 | Plain    |
| Newsprint  | Serif      |   640 | Bookish  |
| Classic    | Georgia    |   700 | Familiar |
| Mono       | Monospace  |   720 | Terminal |
| Book       | Serif      |   600 | Quiet    |

## Lists

1. First
2. Second
	* A nested bullet
	* Another, with a [link home](../../../index.md)
3. Third

- [ ] A task not done
- [x] A task done

## A quote

> The source of truth is the web. When a question comes up about how the browser should behave, the answer is what the web does.

## Pictures

![Five bars of a chart](../../../images/chart.png)

![A badge](../../../images/badge.png) A paragraph that begins with a small image and goes on with text, so the image floats beside it rather than standing alone.

## HTML is stripped

<div style="color: red">This sentence was wrapped in a div with a style; only the words should survive.</div>

<script>document.title = "a page can't run script";</script>

---

The marker for this page is: formatting-tour-marker.
