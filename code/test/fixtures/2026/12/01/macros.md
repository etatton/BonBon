---
title: Macros
author: Test Author
pubDate: 2026-12-01T14:00:00.000Z
description: Front matter values, placed in the text by the writer.
color: lavender
source:
  title: The Charter
  url: https://example.com/charter
---

# {{page.title}}

By {{page.author}}, on {{page.pubDate}}.

*{{page.description}}*

A value the writer made up: the color is {{page.color}}. A value inside another: the source is {{page.source.title}}. A name the front matter doesn't have stays as it was typed: {{page.nosuchvalue}}.

Back to the [home page](../../../index.md), or on to [About this site](../../../about.md).

The marker for this page is: macros-marker.
