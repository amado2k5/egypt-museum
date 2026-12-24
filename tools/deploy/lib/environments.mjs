// The two places the museum is deployed to, by name. Everything a deploy tool touches comes from this table, so a
// tool cannot be pointed at another bucket or another host by an option. The configuration files of the two Workers
// (workers/site/wrangler.*.toml, workers/graph/wrangler.*.toml) say the same; tests/deploy/guard.test.js fails if
// they ever differ.
//
// Together with PREFIX in workers/site/src/route.js, the four wrangler files and the workflows, this file is where
// the hosting of one country's museum is named. A museum of another country changes these places and no tool.

/** The name that every HTTP client of this museum's tools gives. */
export const USER_AGENT = 'islam.museum research (https://islam.museum)';

/** The repository that holds the media packs and the tile archives as assets of one release. */
export const REPOSITORY = 'amado2k5/egypt-museum';
/** The tag of that release. */
export const MEDIA_RELEASE = 'media-packs';

export const ENVIRONMENTS = Object.freeze({
  production: Object.freeze({
    name: 'production',
    bucket: 'islam-museum-search',
    host: 'egypt.islam.museum',
    origin: 'https://egypt.islam.museum',
    worker: 'egypt-museum-site',
    config: 'workers/site/wrangler.production.toml',
    graphWorker: 'egypt-museum-graph',
    graphConfig: 'workers/graph/wrangler.production.toml',
    robots: 'allow',
  }),
  uat: Object.freeze({
    name: 'uat',
    bucket: 'islam-museum-uat',
    host: 'uat-egypt.islam.museum',
    origin: 'https://uat-egypt.islam.museum',
    worker: 'egypt-museum-site-uat',
    config: 'workers/site/wrangler.uat.toml',
    graphWorker: 'egypt-museum-graph-uat',
    graphConfig: 'workers/graph/wrangler.uat.toml',
    robots: 'noindex',
  }),
});

export const BUCKETS = Object.freeze(Object.values(ENVIRONMENTS).map((e) => e.bucket));

/** The environment of a name, or an error that says which names exist. */
export function environment(name) {
  if (!Object.hasOwn(ENVIRONMENTS, name)) {
    throw Object.assign(new Error(`unknown environment "${name}": the museum has ${Object.keys(ENVIRONMENTS).join(' and ')}`), { usage: true });
  }
  return ENVIRONMENTS[name];
}

/** The one host that is ever announced to search engines. */
export const PRODUCTION_ORIGIN = ENVIRONMENTS.production.origin;
