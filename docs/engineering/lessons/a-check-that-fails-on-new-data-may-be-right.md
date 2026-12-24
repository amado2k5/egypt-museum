Summary: when a check that passed for weeks fails on new data, first ask what the check protects; the search check failed 21,547 times on the objects, and it was right: 4,162 amulets under one name cannot each be found.

# A check that fails on new data may be right

The check `search` tests that every record is among the first results for its own name. It passed for 40,000
records. With 77,640 museum objects it failed 21,547 times: "object … is result 201 for its own name 'Jar'".

The fast answers were all wrong: raise the limit, leave the objects out of the check, or leave them out of the
search. The check protects a promise to the visitor (what the museum holds can be found by its name), and the
new data broke the promise, not the check.

The fix changed the design: a name that more than 50 objects share is one entry that leads to a list of them,
and every object is found by its museum number (decision D75). The check was then made stricter for these
names, not weaker: the group entry must be among the first ten results, and the built list must hold the
object.

What to do:

- Read ten of the failures before you touch the check. Ask: is the visitor's need met for this record?
- If the need is not met, the data or the design is wrong. Fix that.
- If you change the check, the change must test more, or test the same promise in a better way. Write the
  reason into the check and into a decision.
