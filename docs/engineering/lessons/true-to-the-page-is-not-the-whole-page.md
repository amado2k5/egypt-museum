Summary: a citation checker proves that a sentence stands on its page; it does not see what the same page says and the text leaves out, so a reviewer must read whole pages on every sensitive topic.

# True to the page is not the whole page

**What happened (24 December 2026).** In chapters 13 to 26 a reviewer read 182 sentences drawn at random beside their
pages: 180 agreed. The chapters were still not ready. A sentence said that a town "was taken"; the page went on that
its people were killed. A sentence spoke of "a test of doctrine"; the page said which doctrine, and who was whipped.
The story of the patriarch Benjamin said that he had been in hiding and not why. The citation checker had passed all of it.

**Why.** The checker looks for the words of the sentence on the page. It cannot see an omission. The writers had kept
the chapters short and had cut the hard half of the page first.

**A second fault of the same kind.** The Arabic histories stood in the index, and the chapters rested on English books
that had read them. Two facts changed when the Arabic page was opened: a judge was whipped because he had forced a test
on others, not because he had refused it; and a report that an English author had found "in no early writer" stands in a
book of the ninth century.

**What to do.**

- For war, conquest, revolt, faith and slavery, read the whole cited page and the next one, then ask: who did it, who
  suffered it, who reports it. If the text does not answer, it is not finished.
- Use the same words for every side. Compare how the chapter tells of a killing by one party and by the other.
- Where a book of 1900 says what "the Arab writers" say, open the Arab writer.
- After a repair, check the sensitive sentences once more beside their pages, by someone who did not write them.

**Again, on 24 December 2026.** A fresh reader compared 43 new accounts with their pages. Every citation had passed the checker, 11 accounts
were right, and 5 had to be repaired before the launch. What was missing was nearly always the worst part of the page: the 4,000 dead of
Alexandria in 1365, the man who died under torture at Qena, the marchers killed in November 1968, the other side's version of a
shooting. A writer who wants to be calm and short leaves out the hard thing first. So ask of every account of a conflict: does the page
name dead, and do we? Does it give two versions, and do we?

`tools/cite/hard-facts.py` lists the texts that say nothing of killing or torture while the passage they cite does. It reads
all texts in two seconds. Its first list had 96 names. Most were harmless; nine were not, and were repaired the same day: Selim's
killing of the Mamluks, the Persian sack of Alexandria, torture under an Umayyad governor, a bishop tortured at Qasr Ibrim, the prisoners put to death at Mecca in 1183, the
dead of Port Said in 1956, of the summer of 1919, of June 1882 and of 14 August 2013. Run it after each large set of texts.

**A third time, the same evening.** A fresh reader found the fault in 11 of 40 accounts. The tool had looked only for killing and torture. It
now also looks for slavery and forced labour, for plunder, and for persecution (flogging, prison, expulsion, plague, famine). The wide search gave 325
places in 280 texts. All were read in one sitting; most were another sense of a word ("the slave of God", "executed repairs"). Twenty-eight
texts were truly silent and were repaired. The worst gap was in a chapter: it said that the first kings had their servants buried around them, and
not that these people were most likely killed for it, while a page that our account of the First Dynasty cites says so.

So the order is: write, check the citations, run the tool with all four kinds, read every line of its list, open the page where the line is not
plainly harmless. One sitting for the whole museum is cheaper than a third reviewer.

**A third time, the same evening.** Among 132 new accounts of rulers and scholars nine were silent in this way: the thieves who "confessed" had been beaten with a double rod, the plotters whose
plan "failed" were killed, "the sword killed her" hid whose sword it was. The rule stood in the brief of every writer, and the tool had been run. The tool was silent whenever a text spoke of any killing at all,
and it did not know the words "poison", "captives" or "beating". `tools/cite/hard-facts.py --deep` asks for each kind of deed by itself, knows more words in English and Arabic, and looks at the next page. It
found 513 passages in 968 texts that the first form had passed. When you read such a list, ask three questions: Who did it? A passive ("was killed") often hides the name that the page gives. How did they come to confess, to pay, to
move? And what does the page say in the next sentence?
