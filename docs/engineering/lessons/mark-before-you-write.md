Summary: a job that can be killed must write down what it is about to do before it does it; notes written "when it fails" are not written when it is killed.

The publisher saved its progress after every 10,000 uploads and in its error handler. Tests covered a run that failed,
and passed. A cancelled GitHub run is not a failure that the program sees: it ends. After a kill, an earlier commit was
deployed, the plan said that nothing had changed, and the pages of the killed run stayed live.

How to apply:
- Before the first write, save the list of everything that is about to change, marked "in doubt".
- Test with a kill, not with an error: let the stand-in stop answering for ever at request 1, 2, 3 … to the last, with
  and without the last request landing. Then run the job again, forward and back, and compare every byte.
- Leaving a path out of the list is not the same as marking it. A new file that is in no list is never cleaned up.
