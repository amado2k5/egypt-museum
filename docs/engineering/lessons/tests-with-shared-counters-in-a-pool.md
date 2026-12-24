Summary: a test that injects failures by counting all requests is flaky when uploads run in a pool; count for each file instead.

On 24 December 2026 the publisher test "a failure that passes does not stop a run" failed once after it had
passed many times. It made every second upload request fail, six times in all. The uploads run several at once,
so the order of the requests depends on timing, and in one run a single file met three failures in a row, which
is the publisher's limit. The publisher was right to stop; the test was wrong to depend on the order.

How to apply:
- In a test of code that runs jobs at once, decide the injected failure from the job itself (its key, its attempt
  number), never from a counter that all jobs share.
- When a test fails once and passes on the next run, read it before running it again. A second green run proves
  nothing about a race.
- The fix kept the test as strict: six injected failures, and it now also asserts that three files needed three
  attempts.
