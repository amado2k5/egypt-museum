Summary: other jobs run on this Mac (OCR workers, harvesters); they are not ours, so leave them alone and size our own work around them.

On 24 December 2026 the load average was 25 to 43 on 16 cores from jobs started before this session: OCR workers
(`ocr_queue.py 8`), `met.py`, `commons.py`, `books.py egypt-r5`, and `unattended.sh watchdog`.

How to apply:
- Stop only processes that this session started, by their process id.
- Expect builds and tests to run slower than on an idle machine; do not read a slow run as a defect before
  checking the load (`uptime`).
- Start heavy jobs of our own (OCR, image derivatives, tile rendering) with a limited number of workers.
