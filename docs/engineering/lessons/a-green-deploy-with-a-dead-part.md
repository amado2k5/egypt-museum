Summary: a smoke test proves only what it asks for; list what the site promises to a visitor and ask for each of them, with the request that the browser makes.

The deploy workflows would have ended green while the atlas had no land and the explorer had no service. Nothing was
wrong in the code of either. No workflow brought the files or deployed the Worker, and the smoke test did not ask.

How to apply:
- For each part of the site write one check that fails when the part is absent: a range of the map file, one question to
  the service, one film, one model, one search in the texts.
- Decide for each part whether its absence is red or a warning, and write the reason down. A database that rests is a
  warning. A Worker without its password is red.
- Put no condition around the check ("if the file exists"): the condition hides the case that matters.
