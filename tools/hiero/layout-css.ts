// Prints the layout classes of hieroglyphic text. tools/fonts/subset-hiero.py puts the output into
// site/styles/hiero.css after the @font-face rules.  Use: node tools/hiero/layout-css.ts '<font-family value>'
import { hieroLayoutCss } from '../../site/lib/hiero/css.ts';

process.stdout.write(hieroLayoutCss(process.argv[2] ?? '"Egypt Museum Hieroglyphs"'));
