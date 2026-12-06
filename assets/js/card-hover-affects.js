(function() {
	'use strict';

	/*
	 * The effects live in assets/js/card-effects/, one file per group, and are
	 * loaded when that group is opened. Every effect styles the same markup:
	 *   .card > .card__media + .card__body > .card__title, .card__text, .card__link
	 * --color-1 is the card, --color-2 the accent, --color-3 the text, --size scales
	 * it, --radius rounds its corners and --media is the picture.
	 */

	const $ = (id) => document.getElementById(id);
	const DATA_PATH = 'assets/js/card-effects/';
	const CAT_NAMES = { lift: 'Lift & shadow', image: 'Image', overlay: 'Overlay', border: 'Border & glow', motion: '3D & motion', content: 'Content' };
	const COLOR_NAMES = ['Card colour', 'Accent colour', 'Text colour'];
	const GALLERY_SCALE = 0.72;

	const catsBox = $('chCats'),
		bgIn = $('chBg'),
		playIn = $('chPlay'),
		gallery = $('chGallery'),
		stage = $('chStage'),
		preview = $('chPreview'),
		forceIn = $('chForce'),
		editor = $('chEditor'),
		titleIn = $('chTitle'),
		textIn = $('chText'),
		linkIn = $('chLink'),
		imgIn = $('chImg'),
		scaleIn = $('chScale'),
		radiusIn = $('chRadius'),
		colorsBox = $('chColors'),
		classIn = $('chClass'),
		htmlOut = $('chHtml'),
		cssOut = $('chCss'),
		statusEl = $('chStatus'),
		errBox = $('chErr');

	const galleryStyle = document.createElement('style');
	const previewStyle = document.createElement('style');
	document.head.append(galleryStyle, previewStyle);

	let cat = 'lift',
		item = null,
		colors = {},
		loading = {},
		playTimer = null;

	/* ---------- Data ---------- */

	function loadCategory(name) {
		window.MATTE_CARDS = window.MATTE_CARDS || {};
		if(window.MATTE_CARDS[name]) return Promise.resolve(window.MATTE_CARDS[name]);
		if(loading[name]) return loading[name];
		loading[name] = new Promise((resolve, reject) => {
			const s = document.createElement('script');
			s.src = DATA_PATH + name + '.js';
			s.onload = () => (window.MATTE_CARDS[name] ? resolve(window.MATTE_CARDS[name]) : reject(new Error('empty')));
			s.onerror = () => {
				delete loading[name];
				reject(new Error('missing'));
			};
			document.head.appendChild(s);
		});
		return loading[name];
	}

	/* ---------- CSS helpers ---------- */

	// rename .card / .card__part and the animations; "hoverAlso" adds extra triggers for the previews
	function scope(css, cls, prefix, hoverAlso) {
		const names = new Set([...css.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]));
		let out = css;
		if(hoverAlso) out = out.replace(/\.card:hover/g, ':is(.card:hover, ' + hoverAlso + ')');
		out = out.replace(/\.card__/g, '.' + cls + '__').replace(/\.card(?![\w-])/g, '.' + cls);
		if(names.size) {
			out = out.replace(/@keyframes\s+([\w-]+)/g, (m, n) => '@keyframes ' + prefix + n);
			out = out.replace(/(animation(?:-name)?\s*:)([^;}]+)/g, (m, p, v) => p + v.replace(/[\w-]+/g, (t) => (names.has(t) ? prefix + t : t)));
		}
		return out;
	}

	function imageValue() {
		const v = imgIn.value.trim();
		if(!v) return '';
		if(!/^(https?:\/\/|\/|\.{0,2}\/?[\w-]+\/|data:image\/)/i.test(v) && !/^[\w./-]+\.(jpe?g|png|gif|webp|avif|svg)$/i.test(v)) return '';
		return 'url("' + v.replace(/[\\"]/g, '\\$&').replace(/[\n\r]/g, '') + '")';
	}

	function applyVars(css, scale, radius, cols, media) {
		let out = css;
		if(scale != null) out = out.replace(/--size\s*:\s*[^;}]+/, '--size: ' + +scale.toFixed(2) + 'px');
		if(radius != null) out = out.replace(/--radius\s*:\s*[^;}]+/, '--radius: ' + radius + 'px');
		if(media) out = out.replace(/--media\s*:\s*[^;}]+/, '--media: ' + media);
		Object.keys(cols || {}).forEach((n) => {
			out = out.replace(new RegExp('--color-' + n + '\\s*:\\s*[^;}]+'), '--color-' + n + ': ' + cols[n]);
		});
		return out;
	}

	function pretty(css) {
		const parts = css.split(/([{};])/);
		let out = '',
			depth = 0;
		const pad = () => '  '.repeat(depth);
		for(let i = 0; i < parts.length; i++) {
			const tok = parts[i];
			if(tok === '{') depth++;
			else if(tok === '}') {
				depth = Math.max(0, depth - 1);
				out += pad() + '}\n' + (depth === 0 ? '\n' : '');
			} else if(tok !== ';') {
				const t = tok.trim();
				if(!t) continue;
				if(parts[i + 1] === '{') out += pad() + t.replace(/,(?![^(]*\))\s*/g, ',\n' + pad()) + ' {\n';
				else out += pad() + t.replace(/^([\w-]+)\s*:\s*/, '$1: ') + ';\n';
			}
		}
		return out.replace(/\n{3,}/g, '\n\n').trim() + '\n';
	}

	const probe = document.createElement('canvas').getContext('2d');

	function toHex(value) {
		probe.fillStyle = '#000';
		probe.fillStyle = value;
		const v = probe.fillStyle;
		return /^#[0-9a-f]{6}$/i.test(v) ? v : null;
	}

	function className() {
		let c = classIn.value.trim().replace(/^\./, '').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
		if(!c || /^[0-9]/.test(c)) c = 'hover-card';
		return c;
	}

	function esc(s) {
		return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
	}

	function cardHtml(cls, t, opts) {
		const o = opts || {};
		const n = o.inline ? '' : '\n';
		const i1 = o.inline ? '' : '  ',
			i2 = o.inline ? '' : '    ';
		return '<article class="' + cls + (o.extra ? ' ' + o.extra : '') + '"' + (o.attrs || '') + '>' + n +
			i1 + '<div class="' + cls + '__media"></div>' + n +
			i1 + '<div class="' + cls + '__body">' + n +
			i2 + '<h3 class="' + cls + '__title">' + esc(t.title) + '</h3>' + n +
			i2 + '<p class="' + cls + '__text">' + esc(t.text) + '</p>' + n +
			i2 + '<a class="' + cls + '__link" href="#"' + (o.link || '') + '>' + esc(t.link) + '</a>' + n +
			i1 + '</div>' + n +
			'</article>';
	}

	function texts() {
		return {
			title: titleIn.value.trim() || 'Card title',
			text: textIn.value.trim(),
			link: linkIn.value.trim() || 'Read more'
		};
	}

	/* ---------- Gallery ---------- */

	async function showCategory(name) {
		cat = name;
		catsBox.querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.cat === name));
		$('chCatName').textContent = CAT_NAMES[name];
		gallery.innerHTML = '<div class="ch-loading">Loading effects…</div>';
		let list;
		try {
			list = await loadCategory(name);
		} catch (e) {
			gallery.innerHTML = '<div class="ch-loading">These effects could not be loaded. Check that the assets/js/card-effects folder was uploaded, then refresh.</div>';
			return;
		}
		if(cat !== name) return;
		// a tile triggers its card's hover when the pointer is anywhere on the tile
		galleryStyle.textContent = list.map((it, i) => {
			const c = 'mtc-' + it.id;
			return scope(applyVars(it.css, GALLERY_SCALE), c, 'g' + i + '-', '.ch-tile:hover > .' + c + ', .' + c + '.mt-force');
		}).join('\n');
		gallery.innerHTML = '';
		const frag = document.createDocumentFragment();
		const sample = { title: 'Mountain escape', text: 'Trails, lakes and quiet mornings above the clouds.', link: 'Read more' };
		list.forEach((it) => {
			const t = document.createElement('div');
			t.className = 'ch-tile' + (item && item.id === it.id ? ' active' : '');
			t.dataset.id = it.id;
			t.setAttribute('role', 'button');
			t.tabIndex = 0;
			t.setAttribute('aria-label', it.name + ' hover effect');
			t.style.background = bgIn.value;
			t.innerHTML = cardHtml('mtc-' + it.id, sample, { inline: true, attrs: ' aria-hidden="true"', link: ' tabindex="-1"' }) + '<em></em>';
			t.querySelector('em').textContent = it.name;
			frag.appendChild(t);
		});
		gallery.appendChild(frag);
		$('chCatCount').textContent = list.length + ' effects';
		gallery.scrollTop = 0;
	}

	/* ---------- Selected effect ---------- */

	function select(it) {
		item = it;
		const first = (it.css.match(/^\.card\{([^}]*)\}/) || [])[1] || '';
		colors = {};
		[...first.matchAll(/--color-(\d+)\s*:\s*([^;]+)/g)].forEach((m) => (colors[m[1]] = m[2].trim()));
		const r = first.match(/--radius\s*:\s*(\d+)/);
		radiusIn.value = r ? r[1] : 14;
		buildColorRows();
		editor.classList.remove('is-hidden');
		gallery.querySelectorAll('.ch-tile').forEach((b) => b.classList.toggle('active', b.dataset.id === it.id));
		['chDemoBtn', 'chCopyHtmlBtn', 'chCopyCssBtn'].forEach((id) => ($(id).disabled = false));
		render();
		statusEl.textContent = it.name + ' selected · change its colours and text, then copy the code';
	}

	function buildColorRows() {
		colorsBox.innerHTML = '';
		Object.keys(colors).forEach((n, i) => {
			const row = document.createElement('div');
			row.className = 'ch-row';
			const hex = toHex(colors[n]);
			row.innerHTML = '<label></label>' +
				(hex ? '<div class="ch-color"><input type="color"></div>' : '<span class="ch-swatch" title="See-through colour: edit it as text"><i></i></span>') +
				'<input type="text" class="form-control ch-input ch-mono" spellcheck="false" autocomplete="off">';
			row.querySelector('label').textContent = COLOR_NAMES[i] || 'Colour ' + (i + 1);
			const text = row.querySelector('input[type=text]');
			const pick = row.querySelector('input[type=color]');
			text.value = colors[n];
			if(pick) pick.value = hex;
			else row.querySelector('.ch-swatch i').style.background = colors[n];
			if(pick) {
				pick.addEventListener('input', () => {
					colors[n] = pick.value;
					text.value = pick.value;
					render();
				});
			}
			text.addEventListener('input', () => {
				const v = text.value.trim();
				probe.fillStyle = '#010203';
				probe.fillStyle = v;
				if(!v || (probe.fillStyle === '#010203' && !/^#010203$/i.test(v))) return;
				colors[n] = v;
				const h = toHex(v);
				if(pick && h) pick.value = h;
				const sw = row.querySelector('.ch-swatch i');
				if(sw) sw.style.background = v;
				render();
			});
			colorsBox.appendChild(row);
		});
	}

	function currentCss() {
		return applyVars(item.css, +scaleIn.value, +radiusIn.value, colors, imageValue());
	}

	function outputCss() {
		const c = className();
		return '/* Card hover: ' + item.name + ' · made with Matte Tools Card Hover Generator */\n' + pretty(scope(currentCss(), c, c + '-', ''));
	}

	function render() {
		$('chScaleVal').textContent = Math.round(+scaleIn.value * 100) + '%';
		$('chRadiusVal').textContent = radiusIn.value + 'px';
		const bad = imgIn.value.trim() && !imageValue();
		errBox.textContent = bad ? 'The picture URL should start with https:// (or be a path such as images/photo.jpg).' : '';
		errBox.classList.toggle('show', !!bad);
		if(!item) return;
		previewStyle.textContent = scope(currentCss(), 'mtc-preview', 'p-', '.mtc-preview.mt-force');
		preview.innerHTML = cardHtml('mtc-preview', texts(), { inline: true, extra: forceIn.checked ? 'mt-force' : '', link: ' onclick="return false"' });
		$('chName').textContent = item.name;
		htmlOut.value = cardHtml(className(), texts());
		const css = outputCss();
		cssOut.value = css;
		$('chBytes').textContent = css.length + ' characters';
	}

	/* ---------- Play hover: light up the cards one after another ---------- */

	function setPlay(on) {
		clearInterval(playTimer);
		gallery.querySelectorAll('.mt-force').forEach((b) => b.classList.remove('mt-force'));
		if(!on) return;
		let i = 0;
		const step = () => {
			const cards = [...gallery.querySelectorAll('.ch-tile > article')];
			cards.forEach((b, j) => b.classList.toggle('mt-force', j === i % cards.length || j === (i + Math.ceil(cards.length / 2)) % cards.length));
			i++;
		};
		step();
		playTimer = setInterval(step, 1400);
	}

	/* ---------- Copy & download ---------- */

	function copyText(text, msg, area) {
		const done = () => (statusEl.textContent = msg);
		if(navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, () => fallback(area) && done());
		else if(fallback(area)) done();
	}

	function fallback(area) {
		area.focus();
		area.select();
		let ok = false;
		try {
			ok = document.execCommand('copy');
		} catch (e) {}
		if(!ok) {
			errBox.textContent = 'Your browser blocked copying. Select the code and press Ctrl+C (Cmd+C on Mac).';
			errBox.classList.add('show');
		}
		return ok;
	}

	$('chCopyHtmlBtn').addEventListener('click', () => item && copyText(htmlOut.value, 'HTML copied to clipboard', htmlOut));
	$('chCopyCssBtn').addEventListener('click', () => item && copyText(cssOut.value, 'CSS copied to clipboard', cssOut));

	$('chDemoBtn').addEventListener('click', () => {
		if(!item) return;
		const doc = '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>' + esc(item.name) + ' card</title>\n<style>\nbody {\n  margin: 0;\n  min-height: 100vh;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  background: ' + bgIn.value + ';\n}\n\n' +
			cssOut.value + '</style>\n</head>\n<body>\n' + htmlOut.value + '\n</body>\n</html>\n';
		const a = document.createElement('a');
		a.href = URL.createObjectURL(new Blob([doc], { type: 'text/html' }));
		a.download = className() + '-' + item.id + '.html';
		document.body.appendChild(a);
		a.click();
		a.remove();
		setTimeout(() => URL.revokeObjectURL(a.href), 1000);
		statusEl.textContent = 'Demo page downloaded';
	});

	/* ---------- Events ---------- */

	catsBox.addEventListener('click', async (e) => {
		const b = e.target.closest('.mode-btn');
		if(!b || b.dataset.cat === cat) return;
		await showCategory(b.dataset.cat);
		if(playIn.checked) setPlay(true);
	});

	function pickTile(t) {
		const it = (window.MATTE_CARDS[cat] || []).find((x) => x.id === t.dataset.id);
		if(it) select(it);
	}
	gallery.addEventListener('click', (e) => {
		const t = e.target.closest('.ch-tile');
		if(t) pickTile(t);
	});
	gallery.addEventListener('keydown', (e) => {
		const t = e.target.closest('.ch-tile');
		if(t && (e.key === 'Enter' || e.key === ' ')) {
			e.preventDefault();
			pickTile(t);
		}
	});

	bgIn.addEventListener('input', () => {
		stage.style.background = bgIn.value;
		gallery.querySelectorAll('.ch-tile').forEach((b) => (b.style.background = bgIn.value));
	});

	playIn.addEventListener('change', () => setPlay(playIn.checked));
	forceIn.addEventListener('change', render);
	[titleIn, textIn, linkIn, imgIn, scaleIn, radiusIn, classIn].forEach((el) => el.addEventListener('input', render));
	classIn.addEventListener('blur', () => (classIn.value = className()));

	showCategory('lift');
})();
