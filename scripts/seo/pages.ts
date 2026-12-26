/**
 * After `vite build`: writes what search engines and answer engines read. Everything comes from the lineup itself
 * (src/config), so a new act gets its page, its place in the sitemap and in llms.txt by itself.
 *
 *   dist/index.html      the main page, with the homepage's own markup already in it
 *   dist/<act>.html      the same page with that act on, at neverdawn.live/<act>
 *   dist/about.html      questions and answers
 *   dist/robots.txt, sitemap.xml, llms.txt
 *
 * Link previews: public/og/<act>.jpg (1200x630), or og/neverdawn.jpg where an act has none.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { CATEGORIES, SPOTIFY_ARTISTS, categoryOf, type SpotifyArtist } from '../../src/config/spotify';
import { ORIGIN, TITLE } from '../../src/config/site';
import { slug } from '../../src/config/slug';
import { homeMarkup, lineUp } from '../../src/ui/homeMarkup';

const DIST = new URL('../../dist/', import.meta.url);
const read = (f: string) => readFileSync(new URL(f, DIST), 'utf8');
const write = (f: string, text: string) => writeFileSync(new URL(f, DIST), text);
/** the built file of one of the site's fonts (src/fonts) */
const font = (name: string) => { const f = readdirSync(new URL('assets/', DIST)).find((x) => x.startsWith(`${name}-`) && x.endsWith('.woff2')); if (!f) throw new Error(`no ${name} font in the build`); return f; };
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const and = (l: string[]) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l[0]);
const day = new Date().toISOString().slice(0, 10);

/** the Wikipedia article on each act: tells a search engine which "Queen" or "Drake" a page is about */
const WIKI: Record<string, string> = { Queen: 'Queen_(band)', Drake: 'Drake_(musician)', '2Pac': 'Tupac_Shakur', 'JAY-Z': 'Jay-Z', 'Fred again..': 'Fred_Again', "Guns N' Roses": "Guns_N%27_Roses" };
const wiki = (a: SpotifyArtist) => `https://en.wikipedia.org/wiki/${WIKI[a.name] ?? encodeURI(a.name.replace(/ /g, '_'))}`;
/** other names people search for */
const AKA: Record<string, string[]> = { Eminem: ['Slim Shady', 'Marshall Mathers'], 'JAY-Z': ['Jay Z', 'Shawn Carter'], '2Pac': ['Tupac', 'Tupac Shakur'], 'The Notorious B.I.G.': ['Biggie', 'Biggie Smalls', 'Notorious BIG'], 'AC/DC': ['ACDC'], "Guns N' Roses": ['Guns and Roses', 'GNR'], 'Red Hot Chili Peppers': ['RHCP'], Tiësto: ['Tiesto'], Avicii: ['Tim Bergling'], 'Fred again..': ['Fred again'], Marshmello: ['DJ Marshmello'], '50 Cent': ['Fifty Cent'] };

const at = (a: SpotifyArtist) => `${ORIGIN}/${slug(a.name)}`;
const picture = (s: string) => `${ORIGIN}/og/${existsSync(new URL(`og/${s}.jpg`, DIST)) ? s : 'neverdawn'}.jpg`;
/** acts whose songs mostly have timed words, so Sing along really works there */
const sings = (a: SpotifyArtist) => {
  const f = `scores/${slug(a.name)}.json`;
  if (!existsSync(new URL(f, DIST))) return false;
  const s = JSON.parse(read(f)) as Record<string, { v?: number[] }>;
  return a.songs.filter(([id]) => s[id]?.v?.length).length > a.songs.length / 2;
};

/** three best-known songs for a one-line description: without what stands in brackets, and none with a starred-out title */
const best = (a: SpotifyArtist) => a.songs.map(([, t]) => t.replace(/(.)\s*\(.*\)$/, '$1').replace(/\.$/, '')).filter((t) => !t.includes('**')).slice(0, 3);

interface Page { path: string; title: string; about: string; picture: string; alt: string; data: object[]; type?: string }
const head = (p: Page) => `<title>${esc(p.title)}</title>
<meta name="description" content="${esc(p.about)}" />
<link rel="canonical" href="${ORIGIN}/${p.path}" />
<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />
<meta property="og:site_name" content="Neverdawn" />
<meta property="og:type" content="website" />
<meta property="og:url" content="${ORIGIN}/${p.path}" />
<meta property="og:title" content="${esc(p.title)}" />
<meta property="og:description" content="${esc(p.about)}" />
<meta property="og:image" content="${p.picture}" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta property="og:image:alt" content="${esc(p.alt)}" />
<meta name="twitter:card" content="summary_large_image" />
<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': p.data }).replace(/</g, '\\u003c')}</script>`;

const site = { '@type': 'WebSite', '@id': `${ORIGIN}/#site`, url: `${ORIGIN}/`, name: 'Neverdawn', alternateName: ['neverdawn.live', 'Never Dawn'], inLanguage: 'en', publisher: { '@id': `${ORIGIN}/#org` } };
const org = { '@type': 'Organization', '@id': `${ORIGIN}/#org`, name: 'Neverdawn', url: `${ORIGIN}/`, logo: `${ORIGIN}/icon-512.png` };
const app = {
  '@type': 'WebApplication', '@id': `${ORIGIN}/#app`, name: 'Neverdawn', url: `${ORIGIN}/`, applicationCategory: 'EntertainmentApplication', operatingSystem: 'Any with a web browser', browserRequirements: 'JavaScript and WebGL', isAccessibleForFree: true,
  offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' }, image: picture('neverdawn'), publisher: { '@id': `${ORIGIN}/#org` },
};
const group = (a: SpotifyArtist) => ({ '@type': 'MusicGroup', name: a.name, ...(AKA[a.name] ? { alternateName: AKA[a.name] } : {}), genre: a.genre, sameAs: wiki(a) });
const time = (s?: number) => (s ? { duration: `PT${Math.floor(s / 60)}M${Math.round(s % 60)}S` } : {});

const named = (k: string) => SPOTIFY_ARTISTS.filter((a) => categoryOf(a) === k).map((a) => a.name);
const total = SPOTIFY_ARTISTS.reduce((n, a) => n + a.songs.length, 0);

const main: Page = {
  path: '', title: TITLE, picture: picture('neverdawn'), alt: 'The Neverdawn stage at night, over the heads of the crowd',
  about: `Walk into a 3D festival in your browser. Eminem, Linkin Park, Queen, Martin Garrix and ${SPOTIFY_ARTISTS.length - 4} more: pick a DJ, band or rapper. Free, no sign-up.`,
  data: [site, org, app, { '@type': 'ItemList', name: 'The lineup', numberOfItems: SPOTIFY_ARTISTS.length, itemListElement: SPOTIFY_ARTISTS.map((a, i) => ({ '@type': 'ListItem', position: i + 1, name: a.name, url: at(a) })) }],
};

function actPage(a: SpotifyArtist): Page {
  const s = slug(a.name), top = best(a), more = a.songs.length - top.length;
  const title = `${a.name} ${a.tribute ? 'tribute: a 3D concert' : 'in 3D: a concert'} in your browser | Neverdawn`;
  const about = `${a.name}: ${a.tribute ? 'a 3D tribute show' : 'an animated 3D show'} in your browser, free. ${top.join(', ')}${more > 0 ? ` and ${more} more` : ''}${sings(a) ? ', with sing-along lyrics' : ''}.`;
  const kind = CATEGORIES.find((c) => c.id === categoryOf(a))!;
  return {
    path: s, title, about, picture: picture(s), alt: `${a.name}'s show on the Neverdawn stage, played by digital performers`,
    data: [site, org,
      { '@type': 'WebPage', '@id': `${at(a)}#page`, url: at(a), name: title, description: about, isPartOf: { '@id': `${ORIGIN}/#site` }, primaryImageOfPage: picture(s), about: group(a), mainEntity: { '@id': `${at(a)}#set` } },
      { '@type': 'MusicPlaylist', '@id': `${at(a)}#set`, name: `${a.name} on Neverdawn`, numTracks: a.songs.length, genre: a.genre, track: a.songs.map(([, t, len]) => ({ '@type': 'MusicRecording', name: t, byArtist: { '@type': 'MusicGroup', name: a.name }, ...time(len) })) },
      { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Neverdawn', item: `${ORIGIN}/` }, { '@type': 'ListItem', position: 2, name: `${kind.label}: ${a.name}`, item: at(a) }] }],
  };
}

const links = (k: string) => SPOTIFY_ARTISTS.filter((a) => categoryOf(a) === k).map((a) => `<a href="${slug(a.name)}">${esc(a.name)}</a>`);
/** [question, answer as text, answer as markup where it differs] */
const QA: [string, string, string?][] = [
  ['What is Neverdawn?', 'Neverdawn is a 3D music festival that runs in a web browser. You pick a DJ, a band or a rapper, walk into the crowd, and their songs play while performers, lights, lasers and the crowd move in time.'],
  ['Is it free? Do I need an account?', "It's free, and there is no sign-up and nothing to install. The songs play from YouTube, so YouTube may show its adverts."],
  ['Who is on the lineup?',
    `DJs: ${and(named('dj'))}. Bands: ${and(named('rock'))}. Rap: ${and(named('rap'))}. That is ${SPOTIFY_ARTISTS.length} acts and ${total} songs.`,
    `DJs: ${and(links('dj'))}.</p><p>Bands: ${and(links('rock'))}.</p><p>Rap: ${and(links('rap'))}.</p><p>That is ${SPOTIFY_ARTISTS.length} acts and ${total} songs.`],
  ['Are the real artists performing?', "No. The people on stage are digital performers dressed in each artist's style, with faces that are made up. The songs are the artists' own recordings. The bands' and rappers' line-ups follow a real show or tour, such as Queen in Montreal in 1981 or Eminem in Abu Dhabi in 2024."],
  ['Can I sing along?', "Yes. Turn on Sing along in the player and the words appear in time with the song, for the songs that have timed lyrics."],
  ['Which cameras are there?', 'You can look around freely, or switch to the cinema camera, the eagle view, the front row or the booth.'],
  ['What do I need to run it?', 'A phone, tablet or computer with an up-to-date browser. On a phone, hold it sideways.'],
];
const about: Page = {
  path: 'about', title: 'Questions and answers | Neverdawn', picture: picture('neverdawn'), alt: main.alt,
  about: 'What Neverdawn is, what it costs, who is on the lineup and how to sing along: short answers about the 3D festival in your browser.',
  data: [site, org, { '@type': 'FAQPage', '@id': `${ORIGIN}/about#faq`, url: `${ORIGIN}/about`, isPartOf: { '@id': `${ORIGIN}/#site` }, mainEntity: QA.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }],
};

// ---- the pages
const built = read('index.html');
const HEAD = /<!--head-->[\s\S]*?<!--\/head-->/, BODY = /<div id="root">[\s\S]*?<\/div><!--\/root-->/;
if (!HEAD.test(built) || !BODY.test(built)) throw new Error('index.html has lost its <!--head--> or root markers');
// (without JavaScript every list shows)
const EVERY = '<noscript><style>[data-bill][hidden] { display: flex !important; }</style></noscript>';
const text = `<link rel="preload" as="font" type="font/woff2" crossorigin href="./assets/${font('instrument-sans')}" />`;
const page = (p: Page, body: string, then = '') => built.replace(HEAD, () => `${head(p)}\n${text}`).replace(BODY, () => `<div id="root">${body}</div>${then}${EVERY}`);
// the main page opens with the kind of act picked on an earlier visit, before it's first drawn
write('index.html', page(main, homeMarkup(), '<script>ndKind()</script>'));
SPOTIFY_ARTISTS.forEach((a, i) => write(`${slug(a.name)}.html`, page(actPage(a), homeMarkup(i))));

const shell = built.slice(built.indexOf('<link rel="icon"'), built.indexOf('<!--/icons-->'));
const face = (name: string, weight: string, file: string) => `@font-face{font-family:'${name}';font-weight:${weight};font-display:swap;src:url(assets/${file}) format('woff2')}`;
write('about.html', `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
${head(about)}
${shell}<style>
${face('Big Shoulders Display', '100 900', font('big-shoulders'))}${face('Instrument Sans', '400 700', font('instrument-sans'))}
body{margin:0;background:#07061a;color:#ece9ff;font:17px/1.6 'Instrument Sans',system-ui,sans-serif}
main,header{max-width:66ch;margin:0 auto;padding:0 20px}
header{padding-top:24px}
header a{font:900 24px/1 'Big Shoulders Display','Arial Narrow',Impact,sans-serif;text-transform:uppercase;text-decoration:none;color:#ece9ff}
h1{margin:56px 0 8px;font:900 clamp(44px,9vw,76px)/.95 'Big Shoulders Display','Arial Narrow',Impact,sans-serif;text-transform:uppercase}
h2{margin:40px 0 6px;font-size:20px;line-height:1.3}
p{margin:0 0 8px;color:#c9c5e6}
a{color:#ffb35c;text-underline-offset:3px}
.go{margin:48px 0 80px}
</style>
</head>
<body>
<header><a href="./">Never<span style="color:#ffb35c">dawn</span></a></header>
<main>
<h1>Questions and answers</h1>
${QA.map(([q, a, m]) => `<h2>${esc(q)}</h2>\n<p>${m ?? esc(a)}</p>`).join('\n')}
<p class="go"><a href="./">Go to the festival</a></p>
</main>
</body>
</html>
`);

// ---- for the crawlers
write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${ORIGIN}/sitemap.xml\n`);
const pages = [main, ...SPOTIFY_ARTISTS.map(actPage), about];
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${pages.map((p) => `<url><loc>${ORIGIN}/${p.path}</loc><lastmod>${day}</lastmod>${p === about ? '' : `<image:image><image:loc>${p.picture}</image:loc></image:image>`}</url>`).join('\n')}
</urlset>
`);
write('llms.txt', `# Neverdawn

> ${QA[0][1]}

${QA.slice(1).filter(([q]) => !q.startsWith('Who')).map(([q, a]) => `- ${q} ${a}`).join('\n')}

${CATEGORIES.map((c) => `## ${c.label}\n\n${SPOTIFY_ARTISTS.filter((a) => categoryOf(a) === c.id).map((a) => `- [${a.name}](${at(a)}): ${a.genre}, ${a.songs.length} songs, among them ${and(best(a))}. On stage: ${lineUp(a)}.${a.band ? ` Line-up from ${a.band.basis}.` : ''}`).join('\n')}`).join('\n\n')}

## More

- [Main page](${ORIGIN}/)
- [Questions and answers](${ORIGIN}/about)
`);
console.log(`${pages.length} pages, sitemap, robots, llms.txt`);
