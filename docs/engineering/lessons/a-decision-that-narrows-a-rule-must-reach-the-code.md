# A decision that narrows a rule must reach the code of the rule

Summary: when a decision makes an exception smaller, change the rule and its test in the same commit; a repair of the two known cases by hand leaves the third one open.

**What happened.** Decision D135 said that hair which was made into something, a wig or a bundle of extensions, is not the remains of a person. The word rule in `tools/ingest/lib/flags.ts` counted a braid among
these things. Later we looked at two loose braids from graves and decided (D308) that they are the hair of a person and stand behind the notice. We flagged the two by hand in `schema/media-review/met.json`. The rule
and its test still said "a braid is no human remains". When 6,000 later objects came in, a third braid came with them, and the rule let it through. A list of looks at 195 pixels missed it too. It was open on the
live museum until a reviewer found it.

**What to do.** A review list holds single cases. A decision about a kind of thing belongs in the rule, with a line in `tests/flags.test.ts` that has the real words of a real object. Then look through all records for other
things of the same kind: here the search for "hair", "bone", "skull" and "skin" in the whole collection took ten seconds and showed that no fourth one is open.

See decisions D135, D308 and D357.
