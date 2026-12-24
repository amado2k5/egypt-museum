---
title: Accessibility
desc: The museum aims to meet WCAG 2.2 at level AA. This page says what was done, what is tested, and what is still limited.
---

Last updated: 24 December 2026.

The museum aims to meet the Web Content Accessibility Guidelines (WCAG) 2.2 at level AA.

## What was done

- **Every page can be read without JavaScript.** Some things need a script: the search, the map that you can move, the explorer of connections, the choice that Today and Surprise me make for you, and the switches for the theme and for Room mode. Without a script, the pages of the search, the map, the explorer, Today and Surprise me show lists or links that lead to the same records, and the theme follows your device.
- **Structure.** Each page has one main heading, headings in order, named regions, and a "Skip to content" link as its first link.
- **Keyboard.** Every link and control can be reached and used with a keyboard. The focus is always visible.
- **Colour.** There are two complete themes: Black Land (dark) and Papyrus (light). The page follows the setting of your device, and you can switch. Colour never carries meaning alone: links are underlined, and the current chapter and reach are named in words.
- **Text size.** Sizes follow your browser's settings. Pages reflow to one column on a narrow screen and when text is enlarged.
- **Other scripts.** A name in Arabic or another language is marked with its language, so that a screen reader can choose the right voice, and so that mixed text keeps its order.
- **Motion.** Nothing moves for decoration. With "reduce motion" set on your device, page changes are instant.
- **Room mode** gives large type and simple layouts for a television or a projector, and lets the arrow keys move earlier, later, upstream and downstream.
- **Pictures** have a text alternative. Human remains are behind a notice and are opened only by choice.

## How it is tested

Automated checks run on every change to the museum. They are in the public repository under [tools/check]({{repo}}/tree/main/tools/check). Automated checks do not find every barrier.

## Known limits

- Text alternatives of object pictures come from the catalogue descriptions of the museums that hold the objects. Some are short.
- Screen readers differ in how they read Egyptian hieroglyphs. For this reason every sign has its catalogue number, and {{n:signs-in-words}} of the {{n:sign}} signs have a description in words. For the others the source has none. Every name in hieroglyphs has its code in letters (the Manuel de Codage). The names of rulers also have a reading in English letters, and a meaning, wherever their source gives one: {{n:royal-readings}} of {{n:royal-kinds}} names. For the others the page says that there is no reading.
- Some records hold only a few facts. They are complete as pages, and short.

## Tell us about a barrier

If something does not work for you, please [tell us](/about/report/). Say which page, and which browser and assistive technology you use.
