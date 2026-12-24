Summary: a tool that finds nothing because its input is not there must stop and say so; "no second copy found" and "I could not look" are not the same answer.

# A tool without its input must stop

The picture linker leaves out the second copy of a picture. It compares fingerprints, and it read them from the small image files in
the work folder. In a run on another work folder the files were not there. The tool did what its document said, "no fingerprint is
read and no second copy is found", and wrote its links. It found 18 copies in place of 144, all checks passed, and some pages would have shown
one picture twice. A helper saw it because the two runs gave two numbers.

**Now:** the fingerprints are derived data and stand in the repository (`derived/picture-prints.json`), so every run gives the same
answer. When a picture needs a fingerprint and has none, the tool stops and names the folder that it needs.

**For the next tool:** a missing file is an error, not an empty list. If a tool may go on without it, it says so in its last line, with the number.
