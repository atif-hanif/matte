#!/usr/bin/env node

/**
 * Matte multilingual build
 * ------------------------
 * Run from the site root (the folder that holds index.html, assets/, etc.):
 *
 *     node build.js
 *
 * What it does
 *  1. Reads every *.html file in the root (English = source of truth).
 *  2. For each language (ru, fr, zh) writes a translated copy into /ru/, /fr/, /zh/.
 *  3. Translations come from i18n/<lang>.json  ( "English text": "Translated text" ).
 *     Any English string not yet translated is added to that file with an empty
 *     value "" and stays English on the page until you fill it in.
 *  4. Replaces the language <select> in the header so it jumps to the same page
 *     in the chosen language, and adds canonical + hreflang tags to <head>.
 *  5. Writes sitemap.xml listing every page in every language.
 *
 * Safe to re-run any time. Commit to git before the first run, because it
 * updates the English pages in place (only the language <select> and a
 * marked hreflang block in <head>).
 * No npm install needed - plain Node.js, no dependencies.
 */

const fs = require('fs');
const path = require('path');

// ---------------------------------------------------------------- config
const BASE_URL = 'https://atif-hanif.github.io/matte/'; // must end with /
const SOURCE_LANG = 'en';
const LANGS = [{
        code: 'en',
        label: 'EN'
    },
    {
        code: 'ru',
        label: 'RU'
    },
    {
        code: 'zh',
        label: 'ZH'
    },
    {
        code: 'fr',
        label: 'FR'
    },
];

const EXCLUDE = []; // e.g. ['404.html']
const TEXT_ATTRS = ['placeholder', 'title', 'alt', 'aria-label'];
const TRANSLATE_META = ['description', 'keywords', 'og:title', 'og:description'];
const ROOT = path.resolve(__dirname, '..');
const I18N_DIR = path.join(ROOT, 'i18n');

// --------------------------------------------------------------- helpers
const norm = (s) => s.replace(/\s+/g, ' ').trim();
const hasLetters = (s) => /\p{L}/u.test(s.replace(/&[#\w]+;/g, ''));

// relative link from a page in language `from` to the same page in `to`
function href(from, to, name) {
    if (from === to) return name;
    const up = from === SOURCE_LANG ? '' : '../';
    const down = to === SOURCE_LANG ? '' : to + '/';
    return up + down + name;
}
const absUrl = (lang, name) =>
    BASE_URL + (lang === SOURCE_LANG ? '' : lang + '/') + name;

// assets/…, favicon etc. need "../" inside a language folder; .html links stay as they are
function fixPath(v) {
    if (v === '' || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#|\/)/i.test(v)) return v;
    if (/\.html?$/i.test(v.split(/[?#]/)[0])) return v;
    return '../' + v;
}

function switcher(lang, name) {
    const opts = LANGS.map(
        (l) =>
        `<option value="${href(lang, l.code, name)}"${l.code === lang ? ' selected' : ''}>${l.label}</option>`
    ).join('');
    return `<select class="form-select" aria-label="Language" onchange="location.href=this.value">${opts}</select>`;
}

function seoBlock(lang, name, eol) {
    const lines = ['<!-- i18n:start -->', `<link rel="canonical" href="${absUrl(lang, name)}">`];
    LANGS.forEach((l) =>
        lines.push(`<link rel="alternate" hreflang="${l.code}" href="${absUrl(l.code, name)}">`)
    );
    lines.push(
        `<link rel="alternate" hreflang="x-default" href="${absUrl(SOURCE_LANG, name)}">`,
        '<!-- i18n:end -->'
    );
    return '\t' + lines.join(eol + '\t') + eol;
}

// ------------------------------------------------------ HTML translation
// Whole sentences are translated as one unit, including inline tags such as
// <b>, <a>, <kbd>, so word order can change in other languages.
const TOKEN = /<!--[\s\S]*?-->|<(script|style|textarea|pre)\b[\s\S]*?<\/\1\s*>|<[^>]+>|[^<]+|</gi;
const ATTR = /(\s)([\w:-]+)(\s*=\s*)("([^"]*)"|'([^']*)')/g;
const INLINE = new Set([
    'a', 'b', 'strong', 'i', 'em', 'u', 's', 'kbd', 'code', 'span', 'mark', 'small',
    'sub', 'sup', 'abbr', 'br', 'q', 'cite', 'var', 'samp', 'del', 'ins',
]);
const ICON = '<i\\b[^>]*>\\s*<\\/i>'; // empty <i class="fa-..."></i> icons are kept out of the text
const EDGE_LEAD = new RegExp('^(?:\\s|' + ICON + '|<br\\s*\\/?>)*', 'i');
const EDGE_TRAIL = new RegExp('(?:\\s|' + ICON + '|<br\\s*\\/?>)*$', 'i');
const WRAP = /^(<(a|span|b|strong|em|u|mark|small)\b[^>]*>)([\s\S]*)(<\/\2\s*>)$/i;

function processTag(tag, ctx, translate = true) {
    const isMeta = /^<meta\b/i.test(tag);
    const key = isMeta ? (tag.match(/\b(?:name|property)\s*=\s*["']([^"']+)["']/i) || [])[1] : null;
    const metaOk = key && TRANSLATE_META.includes(key.toLowerCase());

    return tag.replace(ATTR, (m, sp, name, eq, quoted, dq, sq) => {
        const val = dq !== undefined ? dq : sq;
        const q = quoted[0];
        const n = name.toLowerCase();
        let out = val;
        if (['href', 'src', 'data-src', 'poster'].includes(n)) out = fixPath(val);
        else if (translate && (TEXT_ATTRS.includes(n) || (n === 'content' && metaOk))) out = ctx.tr(val);
        return sp + name + eq + q + out + q;
    });
}

const procTags = (str, ctx, translate) =>
    str.replace(/<[^>]+>/g, (t) => processTag(t, ctx, translate));

function translateRun(raw, ctx) {
    if (!hasLetters(raw.replace(/<[^>]*>/g, ''))) return procTags(raw, ctx, true);

    let lead = raw.match(EDGE_LEAD)[0];
    let rest = raw.slice(lead.length);
    let trail = rest.match(EDGE_TRAIL)[0];
    let core = rest.slice(0, rest.length - trail.length);

    // peel a wrapper such as <a href="x.html"><i class="fa"></i> Download</a>
    for (let m;
        (m = core.match(WRAP)) && !new RegExp('<' + m[2] + '\\b', 'i').test(m[3]);) {
        const l2 = m[3].match(EDGE_LEAD)[0];
        const inner = m[3].slice(l2.length);
        const t2 = inner.match(EDGE_TRAIL)[0];
        lead += m[1] + l2;
        trail = t2 + m[4] + trail;
        core = inner.slice(0, inner.length - t2.length);
    }

    if (!hasLetters(core.replace(/<[^>]*>/g, ''))) return procTags(raw, ctx, true);
    return procTags(lead, ctx, true) + procTags(ctx.tr(core), ctx, false) + procTags(trail, ctx, true);
}

function translateHtml(html, ctx) {
    const tokens = html.match(TOKEN) || [];
    let out = '';
    let run = [];
    const flush = () => {
        if (run.length) out += translateRun(run.join(''), ctx);
        run = [];
    };
    for (const tok of tokens) {
        if (tok.startsWith('<!--')) {
            flush();
            out += tok;
            continue;
        }
        if (/^<(script|style|textarea|pre)\b/i.test(tok)) {
            flush();
            // only the opening tag is touched (src path / placeholder); inner code is left alone
            out += tok.replace(/^<(?:script|style|textarea|pre)\b[^>]*>/i, (o) => processTag(o, ctx, true));
            continue;
        }
        if (tok.length > 1 && tok.startsWith('<')) {
            const name = (tok.match(/^<\/?([a-zA-Z][\w:-]*)/) || [])[1];
            if (name && INLINE.has(name.toLowerCase())) {
                run.push(tok);
                continue;
            }
            flush();
            out += processTag(tok, ctx, true);
            continue;
        }
        run.push(tok); // text
    }
    flush();
    return out;
}

// ------------------------------------------------------------------ main
function main() {
    const pages = fs
        .readdirSync(ROOT)
        .filter((f) => /\.html$/i.test(f) && !f.startsWith('_') && !EXCLUDE.includes(f));
    if (!pages.length) return console.error('No .html files found in', ROOT);
    fs.mkdirSync(I18N_DIR, {
        recursive: true
    });

    // clean sources: remove old hreflang block, swap the language <select> for a placeholder
    const sources = {};
    const eols = {};
    for (const f of pages) {
        let s = fs.readFileSync(path.join(ROOT, f), 'utf8');
        eols[f] = s.includes('\r\n') ? '\r\n' : '\n';
        s = s.replace(/\s*<!-- i18n:start -->[\s\S]*?<!-- i18n:end -->/g, '');
        if (/<select[^>]*>\s*<option[^>]*>\s*EN\s*<\/option>/i.test(s)) {
            s = s.replace(/<select[^>]*>\s*<option[^>]*>\s*EN\s*<\/option>[\s\S]*?<\/select>/i, '<!--LANGSWITCH-->');
        } else {
            console.warn(`  ! ${f}: language dropdown not found (skipped switcher)`);
        }
        sources[f] = s;
    }

    for (const L of LANGS) {
        const isSource = L.code === SOURCE_LANG;
        const outDir = isSource ? ROOT : path.join(ROOT, L.code);
        const dictFile = path.join(I18N_DIR, `${L.code}.json`);
        let dict = {};
        if (!isSource) {
            if (fs.existsSync(dictFile)) dict = JSON.parse(fs.readFileSync(dictFile, 'utf8'));
            fs.rmSync(outDir, {
                recursive: true,
                force: true
            });
            fs.mkdirSync(outDir, {
                recursive: true
            });
        }
        const missing = new Set();
        const ctx = {
            lang: L.code,
            tr(text) {
                if (isSource) return text;
                const key = norm(text);
                if (!key || !hasLetters(key)) return text;
                const t = dict[key];
                if (t) {
                    const m = text.match(/^(\s*)[\s\S]*?(\s*)$/);
                    return m[1] + t + m[2];
                }
                missing.add(key);
                return text;
            },
        };

        for (const f of pages) {
            const eol = eols[f];
            let out = isSource ? sources[f] : translateHtml(sources[f], ctx);
            out = out.replace('<!--LANGSWITCH-->', switcher(L.code, f));
            out = out.replace(/<\/head>/i, seoBlock(L.code, f, eol) + '</head>');
            if (!isSource) out = out.replace(/(<html[^>]*?\s)lang="[^"]*"/i, `$1lang="${L.code}"`);

            const target = path.join(outDir, f);
            if (isSource) {
                if (fs.readFileSync(target, 'utf8') !== out) fs.writeFileSync(target, out);
            } else {
                fs.writeFileSync(target, out);
            }
        }

        if (!isSource) {
            for (const k of missing)
                if (!(k in dict)) dict[k] = '';
            fs.writeFileSync(dictFile, JSON.stringify(dict, null, 2) + '\n');
            const total = Object.keys(dict).length;
            const empty = Object.values(dict).filter((v) => !v).length;
            console.log(`${L.code}: ${pages.length} pages written | ${total - empty}/${total} strings translated, ${empty} still empty`);
        }
    }

    // sitemap.xml with hreflang alternates
    const urls = [];
    for (const f of pages) {
        for (const L of LANGS) {
            const alts = LANGS.map(
                (a) => `    <xhtml:link rel="alternate" hreflang="${a.code}" href="${absUrl(a.code, f)}"/>`
            ).join('\n');
            urls.push(`  <url>\n    <loc>${absUrl(L.code, f)}</loc>\n${alts}\n  </url>`);
        }
    }
    fs.writeFileSync(
        path.join(ROOT, 'sitemap.xml'),
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join('\n')}\n</urlset>\n`
    );
    console.log(`sitemap.xml written (${urls.length} URLs)`);
}

main();