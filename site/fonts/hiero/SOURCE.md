# The hieroglyphic font files

The `hiero-*.woff2` files are subsets of **NewGardiner** (Version 3.10) by Mark-Jan Nederhof,
from <https://github.com/nederhof/newgardiner>, under the SIL Open Font License 1.1
(`OFL-NewGardiner.txt` in this folder).

`tools/fonts/subset-hiero.py` makes them. It changes four things, as the licence allows:

- each file holds the glyphs of one block of signs only, without the layout tables and the hinting
  of the original;
- each sign has a second glyph, its mirror image, which the feature `ss01` selects;
- the ascent is one em and the descent and the line gap are zero;
- the family name is "Museum Hieroglyphs", because "NewGardiner" is a Reserved Font Name.

`OFL-NewGardiner.txt` is the licence file of the font, word for word, with Unix line ends.

Do not edit the files by hand. Run `tools/fonts/fetch-hiero.py`, then the subset tool.
