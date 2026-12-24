Summary: the entry module of a Worker exports its handlers and nothing else; run a new Worker once in the local Workers runtime before its pull request, because unit tests in Node and a dry-run deploy do not find this.

The graph Worker's entry module (`workers/graph/src/index.js`) first exported three numbers beside its default
export, so that tests could read them. All unit tests passed in Node, and `wrangler deploy --dry-run` accepted the
bundle. `wrangler dev` did not start it:

    Uncaught TypeError: Incorrect type for map entry 'DEFAULT_CACHE_SECONDS': the provided value is not of type
    'function or ExportedHandler'.

The Workers runtime reads every export of the entry module as a handler. The same Worker would not have started
after a deploy.

How to apply:
- Keep the entry module to `export default { fetch, scheduled }`. Put constants and functions that tests import in
  another module (`workers/graph/src/service.js`).
- Test it: `Object.keys(await import('…/index.js'))` is `['default']` (`tests/graph-worker.test.js`).
- Before the pull request of a new Worker, run it once with `wrangler dev -c <its toml> --var NAME:value` and ask
  each endpoint with `curl`. This is a local run; it deploys nothing. Remove the `.wrangler/` folder that it leaves.
- On a loaded machine `wrangler dev` itself can take seconds for one request; time the Worker's code in Node before
  you read that as a defect (`shared-machine-load.md`).
