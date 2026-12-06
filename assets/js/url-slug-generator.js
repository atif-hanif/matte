(function() {
	'use strict';

	const $ = (id) => document.getElementById(id);

	// Common English words that add length but no meaning to a link
	const STOP = new Set('a an the and or but nor of in on at to for from by with as is are was were be been your you our my its it this that these those how what why when where which who do does can will into about vs'.split(' '));

	// Letters that do not split into a base letter plus accent
	const SPECIAL = { 'ß': 'ss', 'ẞ': 'SS', 'æ': 'ae', 'Æ': 'AE', 'œ': 'oe', 'Œ': 'OE', 'ø': 'o', 'Ø': 'O', 'đ': 'd', 'Đ': 'D', 'ł': 'l', 'Ł': 'L', 'þ': 'th', 'Þ': 'TH', 'ð': 'd', 'Ð': 'D', 'ı': 'i', 'ħ': 'h', 'Ħ': 'H' };

	const inEl = $('slIn'),
		baseIn = $('slBase'),
		optSep = $('slSep'),
		optMax = $('slMax'),
		optLower = $('slLower'),
		optStop = $('slStop'),
		optAnd = $('slAnd'),
		optUnicode = $('slUnicode'),
		listEl = $('slList'),
		statusEl = $('slStatus'),
		countEl = $('slCount'),
		errBox = $('slErr'),
		copyBtn = $('slCopyBtn'),
		copyLabel = $('slCopyLabel'),
		csvBtn = $('slCsvBtn');

	let results = [];

	/* ---------- Slugify ---------- */

	function slugify(title) {
		let t = title.trim();
		if(optAnd.checked) t = t.replace(/\s*&\s*/g, ' and ');
		t = t.replace(/[ßẞæÆœŒøØđĐłŁþÞðÐıħĦ]/g, (c) => SPECIAL[c]);
		// é → e, ü → u, ñ → n … only on Latin letters, so Urdu, Arabic and other scripts keep their marks (آ stays آ)
		t = t.normalize('NFKD').replace(/([A-Za-z])\p{M}+/gu, '$1').normalize('NFC');
		// don't → dont, rather than don-t
		t = t.replace(/(\p{L})['’‘`](\p{L})/gu, '$1$2');
		if(optLower.checked) t = t.toLowerCase();

		const hadNonLatin = /[^\x00-\x7F]/.test(t.replace(/[\p{P}\p{S}\p{Z}]/gu, ''));
		const split = optUnicode.checked ? /[^\p{L}\p{N}]+/u : /[^A-Za-z0-9]+/;
		let words = t.split(split).filter(Boolean);

		const removed = [];
		if(optStop.checked && words.length > 2) {
			const kept = words.filter((w) => {
				const drop = STOP.has(w.toLowerCase());
				if(drop) removed.push(w.toLowerCase());
				return !drop;
			});
			// never strip a title down to almost nothing
			if(kept.length >= 2) words = kept;
			else removed.length = 0;
		}

		const sep = optSep.value;
		const max = +optMax.value;
		let truncated = false;
		if(max) {
			const out = [];
			for(const w of words) {
				const next = out.concat(w).join(sep);
				if(next.length > max) {
					truncated = true;
					break;
				}
				out.push(w);
			}
			// a single very long word: cut it rather than return nothing
			if(!out.length && words.length) {
				out.push(words[0].slice(0, max));
				truncated = true;
			}
			// don't end a shortened slug on a word like "to" or "the"
			while(truncated && out.length > 2 && STOP.has(out[out.length - 1].toLowerCase())) out.pop();
			words = out;
		}
		return {
			slug: words.join(sep),
			words: words.length,
			removed,
			truncated,
			droppedNonLatin: hadNonLatin && !optUnicode.checked
		};
	}

	/* ---------- Render ---------- */

	function baseUrl() {
		let b = baseIn.value.trim();
		if(!b) return '';
		if(!/^https?:\/\//i.test(b)) b = 'https://' + b;
		return b.replace(/\/*$/, '/');
	}

	function esc(s) {
		return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
	}

	function badges(r) {
		const out = [];
		const n = r.slug.length;
		if(!n) {
			out.push(['bad', r.droppedNonLatin ? 'No Latin letters: tick “Keep non-Latin letters”' : 'Nothing left to use']);
			return out;
		}
		out.push([n <= 60 ? 'good' : n <= 75 ? 'warn' : 'bad', n + ' characters']);
		out.push([r.words <= 6 ? 'good' : 'warn', r.words + (r.words === 1 ? ' word' : ' words')]);
		if(r.dupe) out.push(['warn', 'Same as another title: -' + r.dupe + ' added']);
		if(/(^|[^0-9])(19|20)\d{2}([^0-9]|$)/.test(r.slug)) out.push(['warn', 'Has a year: it will look old next year']);
		if(r.truncated) out.push(['warn', 'Shortened to fit']);
		if(r.removed.length) out.push(['', 'Removed: ' + [...new Set(r.removed)].join(', ')]);
		if(r.droppedNonLatin) out.push(['warn', 'Non-Latin letters removed']);
		if(optUnicode.checked && /[^\x00-\x7F]/.test(r.slug)) out.push(['', 'Browsers show it as typed; links encode it as %XX']);
		if(optSep.value === '_') out.push(['warn', 'Google recommends hyphens over underscores']);
		return out;
	}

	function render() {
		errBox.classList.remove('show');
		const lines = inEl.value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 1000);
		const seen = new Map();
		results = lines.map((title) => {
			const r = slugify(title);
			r.title = title;
			if(r.slug) {
				// keep every slug unique: second copy gets -2, then -3 …
				const n = (seen.get(r.slug) || 0) + 1;
				seen.set(r.slug, n);
				if(n > 1) {
					r.dupe = n;
					r.slug = r.slug + (optSep.value || '-') + n;
				}
			}
			return r;
		});

		listEl.innerHTML = '';
		if(!results.length) {
			listEl.innerHTML = '<li class="sl-empty">Your slugs appear here</li>';
			statusEl.textContent = 'Type a title to get its slug';
			countEl.textContent = '';
			copyBtn.disabled = csvBtn.disabled = true;
			copyLabel.textContent = 'Copy slug';
			return;
		}

		const base = baseUrl();
		const frag = document.createDocumentFragment();
		results.forEach((r, i) => {
			const li = document.createElement('li');
			li.className = 'sl-item';
			li.innerHTML = '<div class="sl-body">' +
				'<div class="sl-slug">' + (r.slug ? esc(r.slug) : '<span style="color:#b3261e">(empty)</span>') + '</div>' +
				(base && r.slug ? '<div class="sl-url">' + esc(base + r.slug) + '</div>' : '') +
				(results.length > 1 ? '<div class="sl-from" title="' + esc(r.title) + '">' + esc(r.title) + '</div>' : '') +
				'<div class="sl-badges">' + badges(r).map(([c, t]) => '<span class="sl-badge ' + c + '">' + esc(t) + '</span>').join('') + '</div>' +
				'</div>' +
				(r.slug ? '<button type="button" class="sl-copy" data-i="' + i + '"><i class="fa-regular fa-copy me-1"></i>Copy</button>' : '');
			frag.appendChild(li);
		});
		listEl.appendChild(frag);

		const ok = results.filter((r) => r.slug).length;
		const long = results.filter((r) => r.slug.length > 60).length;
		countEl.textContent = results.length > 1 ? results.length + ' slugs' : '';
		statusEl.textContent = results.length === 1 ?
			(results[0].slug ? 'Slug ready · ' + results[0].slug.length + ' characters' : 'No slug could be made from this title') :
			(ok === results.length ? ok + ' slugs ready' : ok + ' of ' + results.length + ' slugs ready · ' + (results.length - ok) + ' title' + (results.length - ok === 1 ? ' has' : 's have') + ' nothing to use') +
			(long ? ' · ' + long + ' longer than 60 characters' : '') + (seen.size < ok ? ' · repeats numbered' : '');
		copyBtn.disabled = csvBtn.disabled = !ok;
		copyLabel.textContent = results.length > 1 ? 'Copy all' : 'Copy slug';
	}

	/* ---------- Copy & CSV ---------- */

	function copyText(text, btn, msg) {
		const done = () => {
			if(btn && btn.classList.contains('sl-copy')) {
				btn.classList.add('done');
				btn.innerHTML = '<i class="fa-solid fa-check me-1"></i>Copied';
				setTimeout(() => {
					btn.classList.remove('done');
					btn.innerHTML = '<i class="fa-regular fa-copy me-1"></i>Copy';
				}, 1400);
			}
			const prev = statusEl.textContent;
			statusEl.textContent = msg;
			setTimeout(() => (statusEl.textContent = prev), 1400);
		};
		if(navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, () => fallback(text) && done());
		else if(fallback(text)) done();
	}

	function fallback(text) {
		const ta = document.createElement('textarea');
		ta.value = text;
		ta.style.position = 'fixed';
		ta.style.opacity = '0';
		document.body.appendChild(ta);
		ta.select();
		let ok = false;
		try {
			ok = document.execCommand('copy');
		} catch (e) {}
		ta.remove();
		if(!ok) {
			errBox.textContent = 'Your browser blocked copying. Select the slug and press Ctrl+C (Cmd+C on Mac).';
			errBox.classList.add('show');
		}
		return ok;
	}

	listEl.addEventListener('click', (e) => {
		const b = e.target.closest('.sl-copy');
		if(!b) return;
		const r = results[+b.dataset.i];
		copyText(r.slug, b, 'Copied ' + r.slug);
	});

	copyBtn.addEventListener('click', () => {
		const list = results.filter((r) => r.slug).map((r) => r.slug);
		if(list.length) copyText(list.join('\n'), null, list.length > 1 ? 'Copied ' + list.length + ' slugs' : 'Slug copied');
	});

	csvBtn.addEventListener('click', () => {
		const base = baseUrl();
		const q = (s) => '"' + String(s).replace(/"/g, '""') + '"';
		const rows = ['title,slug' + (base ? ',url' : '')].concat(results.filter((r) => r.slug).map((r) => [r.title, r.slug].concat(base ? [base + r.slug] : []).map(q).join(',')));
		const a = document.createElement('a');
		a.href = URL.createObjectURL(new Blob(['﻿' + rows.join('\r\n') + '\r\n'], { type: 'text/csv' }));
		a.download = 'url-slugs.csv';
		document.body.appendChild(a);
		a.click();
		a.remove();
		setTimeout(() => URL.revokeObjectURL(a.href), 1000);
	});

	$('slClearBtn').addEventListener('click', () => {
		inEl.value = '';
		render();
		inEl.focus();
	});

	/* ---------- Events ---------- */

	inEl.addEventListener('input', render);
	baseIn.addEventListener('input', render);
	[optSep, optMax, optLower, optStop, optAnd, optUnicode].forEach((el) => el.addEventListener('change', render));

	render();
})();
