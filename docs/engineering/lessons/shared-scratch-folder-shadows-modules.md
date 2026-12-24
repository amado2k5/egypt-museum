Summary: a Python file of another agent in the shared scratch folder can take the place of a package (`fitz.py` took the place of PyMuPDF's `fitz`); keep scripts in a folder of your own and run Python with `-I`.

The scratch folder of a session is shared by all helper agents. One agent kept a script named `fitz.py` there
(data of the Fitzwilliam Museum). Another agent ran a script from the same folder that did `import fitz` to count
the pages of 734 PDF files. Python found the other agent's file first: it ran that script, and every PDF "failed
to open". The count looked like a result (734 errors, 0 pages) and cost ten minutes before the cause was seen.

How to apply:
- Make a folder of your own in the scratch folder and keep your scripts there. Do not touch files of others.
- Run Python with `-I` (isolated mode): the folder of the script and the current folder are then not on the
  import path. `uv run --with pymupdf python -I script.py` works.
- Import PyMuPDF as `pymupdf`, not as `fitz`.
- When every item of a run fails in the same way, look at the first error before you read the totals.
