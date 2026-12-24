Summary: a speech model writes sentences where there is only noise or music; compare two models, and never publish a draft that nobody read against the sound.

# Speech models write words where there are none

**What happened (24 December 2026).** The captions of the films were drafted with two speech models. For films with
street noise, wind or music, the first model wrote whole sentences that nobody says: the credit line of a German broadcaster, and a
request in Arabic to subscribe to a channel. These lines come from the material that the model learned from. They
have times and look like good captions.

**The approach that worked.**

- Two different models hear the same sound, and a tool prints every place where they do not agree
  (`tools/media/transcribe.py`).
- A program that names sounds says whether there is speech at all. Where it hears none, there is no transcript, only a
  caption such as "[Wind and water]".
- A passage where the models differ is cut out and heard again alone. When it stays unclear, the caption says `[unclear]`.
- A printed text of the speech, where one exists, decides.

**How to apply.** Do this for every new film and sound. Do not believe a fluent sentence because it is fluent.
