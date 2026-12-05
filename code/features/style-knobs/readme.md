# style-knobs

12/5/26 by CC

Column width, line height, font and justification, over whichever stylesheet the reader chose.

### Where

* Click the A in the address bar. Under the pills: Width and Line height (sliders), Font (a menu), Justify (a checkbox) and Reset.
* Preferences, under Stylesheet: the same four, as menus, each with "The stylesheet's own" at the top.

A slider that hasn't been moved sits where the stylesheet has it, with its number in gray. Reset takes all four back to the stylesheet's own; it only shows when there's something to reset.

Over a listing (the Markdown button, an XML file), a picture or a PDF the knobs have nothing to turn: the controls are dimmed, and a line under them says they're for a page. They still work, for the next page.

### The fonts

The stylesheet's own; the four that come with the app in the stylesheets folder's `fonts` folder (EB Garamond, Source Serif, Libre Franklin, IBM Plex Mono); and the system's serif, sans-serif and monospace. The list is in `renderer.js`, `styleKnobsFonts`; a font added to the fonts folder isn't found by itself.

The font is the text's. In a stylesheet whose headings are in the font of its text (`--font-head` the same as `--font-body`: Basic, Book, Mono) the headings change with it. Classic and Newsprint have a heading font of their own, and keep it. Code keeps the stylesheet's code font.

### How

A knob that's set is a class and a CSS variable on `.divPageColumn` (`styleKnobsWidth` and `--styleKnobsWidth`, and so on), and the rules in `style.css` apply them to `.page` inside it. Nothing is set on the body or the root, so the chrome isn't touched.

Every rule weighs what the stylesheet's own rule weighs (the column's name is inside `:where ()`), and a feature's CSS comes after the stylesheet and before the reader's own CSS (urlUserCss). So a knob wins over the stylesheet, and the reader's own CSS wins over a knob when it sets the same thing on the same element: `.page {max-width: 31rem}` beats the width knob.

The stylesheets set the font and line height on `body`, and the knobs set them on `.page`, which is nearer the text. So own CSS that sets them on the body, as a stylesheet does, would lose to a knob though it comes last. It doesn't: the feature reads the reader's CSS (`styleKnobsGetUserCssSets`), and when a rule for `body`, `html` or `:root` sets `font-family` (or `font`, or `--font-body`) or `line-height`, that knob steps aside. Its control in the panel is dimmed and locked, with a line saying "set by your own CSS"; the pref is kept, and is back on the page when the rule is gone. Rules inside an `@media` count only while it matches. The reader's CSS is looked at again each time the shell puts it in the head (startup, a reload).

A listing (the Markdown button, an XML file), a picture and a PDF have the whole window, as before; the shell's rules for those weigh more.

Justify sets `text-align: justify` and `hyphens: auto` on the page's paragraphs and list items. Hyphens need a language, and the shell's page has none, so while Justify is on `.divPage` gets a `lang`: the front matter's `lang` or `language` if it's shaped like one (`en`, `pt-BR`), otherwise the reader's own (`navigator.language`). It's taken away when Justify goes off. Hyphens also need a dictionary: the Mac has the system's; the Electron that the tests run on Linux has none, and there words still aren't broken.

### Prefs

`style-knobs.width` (rem, 24 to 80), `style-knobs.lineHeight` (1.1 to 2.4), `style-knobs.font` (a name from the list), `style-knobs.flJustify`. A pref that's missing, or isn't one of those, is the stylesheet's own.

### The hook

The panel is emptied and filled each time it opens. The shell says so with an event, `stylesheetsPanelShown`, `{element}`, after the pills are in and before it places the panel under the A (one line in `showStylesheetsPanel` in index.js; it's in docs/features.md). The feature adds its controls then, so the panel is centered at its final width. It was a MutationObserver on the panel and a call to the shell's own `positionStylesheetsPanel`.

### Test

`code/test/style-knobs.js`.
