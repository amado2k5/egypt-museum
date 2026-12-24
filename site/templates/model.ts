// A record with a 3D model: the still picture with the button of the viewer, and what the page says about the model.
// Without JavaScript the visitor sees the still and a link to the file. Viewer: site/scripts/model.js.
// Design: docs/engineering/13-media.md, section 11.
import { h, num, raw, type Raw } from '../lib/html.ts';
import type { R, Store } from '../lib/store.ts';
import { t } from '../lib/strings.ts';

/** The size of a file in words: "490 kB", "17.9 MB". A kilobyte is 1,000 bytes. */
export function fileSize(n: number): string {
  return n < 1e6 ? `${Math.max(1, Math.round(n / 1000))} kB` : `${(n / 1e6).toFixed(1)} MB`;
}

const BUTTONS = ['left', 'right', 'up', 'down', 'in', 'out', 'reset', 'close'];

/** The figure of a model. `still` is the link with the picture, and `caption` the caption, as every figure has them. */
export function modelFigure(m: R, still: Raw, caption: Raw, lead: boolean): Raw {
  const file = `/media/${m.play!.key}`, size = fileSize(m.play!.n);
  return h`<figure class="fig model${lead ? ' lead' : ''}" data-model="${file}"><div class="model-view"><div class="model-still">${still}</div>
<div class="model-bar"><button type="button" class="model-start" hidden>${t('av.model.start')} <span class="n">${size}</span></button><a href="${file}" download>${t('av.model.file', size)}</a></div>
<p class="model-say" role="status" data-wait="${t('av.model.wait')}" data-none="${t('av.model.none')}" data-ready="${t('av.model.ready')}" data-fail="${t('av.model.fail')}"></p>
<template><div class="model-ui"><div class="model-stage"><canvas tabindex="0" role="application" aria-label="${t('av.model.name', m.label)}" aria-describedby="model-help"></canvas></div>
<div class="model-tools" role="group" aria-label="${t('av.model.tools')}">${BUTTONS.map((b) => h`<button type="button" data-do="${b}">${t(`av.model.${b}`)}</button>`)}</div>
<p class="model-help" id="model-help">${t('av.model.help')}</p></div></template></div>${caption}</figure>`;
}

const mm = (x: number) => (x < 0.1 ? x.toFixed(3) : x.toFixed(2));

/** What a visitor must know about a model: what it holds, what it does not hold, and how much smaller it is. */
export function modelSection(store: Store, r: R): Raw | '' {
  const m = (r.img ?? []).map((id) => store.byId.get(id)).find((x) => x?.kind === 'model' && x.play);
  if (!m) return '';
  const x = m.x ?? {};
  const scan = m.facts?.find((f) => f.k === 'triangles of the scan')?.v;
  const method = m.facts?.find((f) => f.k === 'method')?.v;
  const page = typeof r.x?.record_url === 'string' ? r.x.record_url : '';
  const refs = Array.isArray(r.x?.refs) ? (r.x.refs as [string, string][]) : [];
  return h`<section class="about-model" aria-labelledby="h-model"><h2 id="h-model">${t('av.model.about')}</h2>
<p>${t('av.model.shape')}</p><p>${x.repaired ? t('av.model.gaps.repaired') : t('av.model.gaps')}</p>
${typeof scan === 'number' && typeof x.triangles === 'number' ? h`<p>${t('av.model.small', num(x.triangles), num(scan), mm(Number(x.p95_mm)), mm(Number(x.max_mm)))}</p>` : ''}
${typeof method === 'string' ? h`<p>${x.repaired ? t('av.model.repaired') : t('av.model.raw')} <q>${method}</q></p>` : ''}
${page || refs.length ? h`<h3>${t('av.model.read')}</h3><ul>${page ? h`<li><a href="${page}" rel="external">${t('av.model.record')}</a></li>` : ''}${refs.map(([label, url]) => h`<li><a href="${url}" rel="external">${label}</a></li>`)}</ul>` : ''}
<p class="more"><a href="/collection/film-sound-shapes/#h-shapes">${t('av.model.all')}</a></p></section>`;
}

/** The style and the script of the viewer, for a page that shows a model. */
export const MODEL_CSS = '/assets/av.css', MODEL_JS = '/assets/model.js';
export const hasModel = (body: Raw): boolean => body.s.includes(' data-model="');
export const AV_HEAD = raw(`<link rel="stylesheet" href="${MODEL_CSS}">`);
