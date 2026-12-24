Summary: the page number in the book index is the scan leaf counted from 1, not the printed page; page N is the leaf `n<N-1>` of the Internet Archive reader, and the text layer that the Internet Archive adds to an Arabic scan cannot be used.

The index (`books.sqlite`) takes its page numbers from `ocr_book.py`, which counts the pages of the PDF from 1.
The reader of the Internet Archive counts leaves from 0. Four books were checked on 23 December 2026: the page
image `https://archive.org/download/<identifier>/page/n<k>.jpg` was fetched, read with Apple Vision and compared
with the index. In each one the leaf `n<k>` was the index page `k+1` (share of common words, Jaccard: 0.92 to
1.00; the next best page had 0.08 to 0.14). Page 120 of volume 2 of Breasted's *Ancient Records* carries the printed number 91.

How to apply:
- A citation marker, a result of the checker and a hit of "In the library" carry the index page. Do not call it
  "page 121" of the book on the site; say "page 121 of the scan" or show only the link.
- The address of a page is `https://archive.org/details/<identifier>/page/n<page-1>`. An item with several PDF
  files has no such address for its second and later files: give the address of the item.
- Before the OCR of an Arabic book, leave the `…_text.pdf` out and use `--force-ocr` for an old print: on two
  pages of Ali Mubarak's *Khitat* the text layer of the `_text.pdf` shared 4 and 5 words of about 450 with the
  Vision text. A French, English or German scan needs the copy of `ocr_book.py` that has `--lang`
  (`10-library-and-citations.md`, section 8).
