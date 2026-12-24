// Reads a command line of the form "--name value --flag". Every deploy tool uses it, so they all refuse the same
// mistakes: an unknown option, an option with no value, a word that belongs to no option.
import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/**
 * `values` lists the options that take a value, `flags` the ones that take none. Returns an object keyed by option
 * name. Throws an error with `usage: true` for anything else, so a typing mistake never changes what a tool does.
 */
export function parseArgs(argv, { values = [], flags = [] } = {}) {
  const fail = (message) => {
    throw Object.assign(new Error(message), { usage: true });
  };
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) fail(`unexpected argument "${arg}"`);
    const name = arg.slice(2);
    if (name in options) fail(`--${name} is given twice`);
    if (flags.includes(name)) options[name] = true;
    else if (values.includes(name)) {
      if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) fail(`--${name} needs a value`);
      options[name] = argv[++i];
    } else fail(`unknown option --${name}`);
  }
  return options;
}

/** A whole number of at least `min` from an option, or `fallback` when the option is absent. */
export function wholeNumber(value, name, { fallback, min = 0 } = {}) {
  if (value === undefined || value === '') return fallback;
  if (!/^\d+$/.test(String(value)) || Number(value) < min || !Number.isSafeInteger(Number(value))) {
    throw Object.assign(new Error(`--${name} must be a whole number of at least ${min}, got "${value}"`), { usage: true });
  }
  return Number(value);
}

/** True when this module file is the program that Node was started with. */
export function isMain(metaUrl) {
  if (!process.argv[1]) return false;
  try {
    return pathToFileURL(realpathSync(process.argv[1])).href === metaUrl;
  } catch {
    return false;
  }
}
