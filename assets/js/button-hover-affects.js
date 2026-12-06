(function() {
	'use strict';

	/*
	 * The effects live in assets/js/button-effects/, one file per group, and are
	 * loaded when that group is opened. Each is one element with the class
	 * "button": --color-1 is the button, --color-2 the hover colour, --color-3 the
	 * text, --size scales it and --radius rounds its corners.
	 */

	const $ = (id) => document.getElementById(id);
	const DATA_PATH = 'assets/js/button-effects/';
	const CAT_NAMES = { fill: 'Fill', border: 'Border', shadow: 'Shadow & 3D', text: 'Text', motion: 'Motion', gradient: 'Gradient & shine' };
	const COLOR_NAMES = ['Button colour', 'Hover colour', 'Text colour'];

	const catsBox = $('bhCats'),
		bgIn = $('bhBg'),
		playIn = $('bhPlay'),
		gallery = $('bhGallery'),
		stage = $('bhStage'),
		preview = $('bhPreview'),
		forceIn = $('bhForce'),
		editor = $('bhEditor'),
		textIn = $('bhText'),
		scaleIn = $('bhScale'),
		radiusIn = $('bhRadius'),
		tagIn = $('bhTag'),
		colorsBox = $('bhColors'),
		classIn = $('bhClass'),
		htmlOut = $('bhHtml'),
		cssOut = $('bhCss'),
		statusEl = $('bhStatus'),
		errBox = $('bhErr');

	const galleryStyle = document.createElement('style');
	const previewStyle = document.createElement('style');
	document.head.append(galleryStyle, previewStyle);

	let cat = 'fill',
		item = null,
		colors = {},
		loading = {},
		playTimer = null;

	/* ---------- Data ---------- */

	function loadCategory(name) {
		window.MATTE_BUTTONS = window.MATTE_BUTTONS || {};
		if(window.MATTE_BUTTONS[name]) return Promise.resolve(window.MATTE_BUTTONS[name]);
		if(loading[name]) return loading[name];
		loading[name] = new Promise((resolve, reject) => {
			const s = document.createElement('script');
			s.src = DATA_PATH + name + '.js';
			s.onload = () => (window.MATTE_BUTTONS[name] ? resolve(window.MATTE_BUTTONS[name]) : reject(new Error('empty')));
			s.onerror = () => {
				delete loading[name];
				reject(new Error('missing'));
			};
			document.head.appendChild(s);
		});
		return loading[name];
	}

	/* ---------- CSS helpers ---------- */

	// rename .button and its animations; "hoverAlso" adds extra triggers for the previews
	function scope(css, cls, prefix, hoverAlso) {
		const names = new Set([...css.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]));
		let out = css;
		if(hoverAlso) {
			out = out.replace(/\.button:hover/g, ':is(.button:hover, ' + hoverAlso + ')');
		}
		out = out.replace(/\.button\b/g, '.' + cls);
		if(names.size) {
			out = out.replace(/@keyframes\s+([\w-]+)/g, (m, n) => '@keyframes ' + prefix + n);
			out = out.replace(/(animation(?:-name)?\s*:)([^;}]+)/g, (m, p, v) => p + v.replace(/[\w-]+/g, (t) => (names.has(t) ? prefix + t : t)));
		}
		return out;
	}

	function applyVars(css, scale, radius, cols) {
		let out = css.replace(/--size\s*:\s*[^;}]+/, '--size: ' + +scale.toFixed(2) + 'px');
		out = out.replace(/--radius\s*:\s*[^;}]+/, '--radius: ' + radius + 'px');
		Object.keys(cols).forEach((n) => {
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
		let c = classIn.value.trim().replace(/^\./, '').replace(/[^A-Za-z0-9_-]/g, '-');
		if(!c || /^[0-9-]/.test(c)) c = 'button';
		return c;
	}

	function esc(s) {
		return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
	}

	function buttonHtml(it, cls, text, tag, extra) {
		const label = esc(text || 'Button');
		const data = it.attr ? ' data-text="' + label + '"' : '';
		return tag === 'a' ?
			'<a href="#" class="' + cls + '"' + data + (extra || '') + '>' + label + '</a>' :
			'<button type="button" class="' + cls + '"' + data + (extra || '') + '>' + label + '</button>';
	}

	/* ---------- Gallery ---------- */

	async function showCategory(name) {
		cat = name;
		catsBox.querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.cat === name));
		$('bhCatName').textContent = CAT_NAMES[name];
		gallery.innerHTML = '<div class="bh-loading">Loading effects…</div>';
		let list;
		try {
			list = await loadCategory(name);
		} catch (e) {
			gallery.innerHTML = '<div class="bh-loading">These effects could not be loaded. Check that the assets/js/button-effects folder was uploaded, then refresh.</div>';
			return;
		}
		if(cat !== name) return;
		// a tile triggers its button's hover when the pointer is anywhere on the tile
		galleryStyle.textContent = list.map((it, i) => {
			const c = 'mtb-' + it.id;
			return scope(it.css, c, 'g' + i + '-', '.bh-tile:hover > .' + c + ', .' + c + '.mt-force');
		}).join('\n');
		gallery.innerHTML = '';
		const frag = document.createDocumentFragment();
		list.forEach((it) => {
			const t = document.createElement('div');
			t.className = 'bh-tile' + (item && item.id === it.id ? ' active' : '');
			t.dataset.id = it.id;
			t.setAttribute('role', 'button');
			t.tabIndex = 0;
			t.setAttribute('aria-label', it.name + ' hover effect');
			t.style.background = bgIn.value;
			t.innerHTML = buttonHtml(it, 'mtb-' + it.id, 'Hover me', 'button', ' tabindex="-1" aria-hidden="true"') + '<em></em>';
			t.querySelector('em').textContent = it.name;
			frag.appendChild(t);
		});
		gallery.appendChild(frag);
		$('bhCatCount').textContent = list.length + ' effects';
		gallery.scrollTop = 0;
	}

	/* ---------- Selected effect ---------- */

	function select(it) {
		item = it;
		const first = (it.css.match(/^\.button\{([^}]*)\}/) || [])[1] || '';
		colors = {};
		[...first.matchAll(/--color-(\d+)\s*:\s*([^;]+)/g)].forEach((m) => (colors[m[1]] = m[2].trim()));
		const r = first.match(/--radius\s*:\s*(\d+)/);
		radiusIn.value = r ? r[1] : 8;
		scaleIn.value = 1;
		buildColorRows();
		editor.classList.remove('is-hidden');
		gallery.querySelectorAll('.bh-tile').forEach((b) => b.classList.toggle('active', b.dataset.id === it.id));
		['bhDemoBtn', 'bhCopyHtmlBtn', 'bhCopyCssBtn'].forEach((id) => ($(id).disabled = false));
		render();
		statusEl.textContent = it.name + ' selected · change its colours and text, then copy the code';
	}

	function buildColorRows() {
		colorsBox.innerHTML = '';
		Object.keys(colors).forEach((n, i) => {
			const row = document.createElement('div');
			row.className = 'bh-row';
			const hex = toHex(colors[n]);
			row.innerHTML = '<label></label>' +
				(hex ? '<div class="bh-color"><input type="color"></div>' : '<span class="bh-swatch" title="See-through colour: edit it as text"><i></i></span>') +
				'<input type="text" class="form-control bh-input bh-mono" spellcheck="false" autocomplete="off">';
			row.querySelector('label').textContent = COLOR_NAMES[i] || 'Colour ' + (i + 1);
			const text = row.querySelector('input[type=text]');
			const pick = row.querySelector('input[type=color]');
			text.value = colors[n];
			if(pick) pick.value = hex;
			else row.querySelector('.bh-swatch i').style.background = colors[n];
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
				const sw = row.querySelector('.bh-swatch i');
				if(sw) sw.style.background = v;
				render();
			});
			colorsBox.appendChild(row);
		});
	}

	function outputCss() {
		const c = className();
		const css = scope(applyVars(item.css, +scaleIn.value, +radiusIn.value, colors), c, c + '-', '');
		return '/* Button hover: ' + item.name + ' · made with Matte Tools Button Hover Generator */\n' + pretty(css);
	}

	function render() {
		$('bhScaleVal').textContent = Math.round(+scaleIn.value * 100) + '%';
		$('bhRadiusVal').textContent = radiusIn.value + 'px';
		if(!item) return;
		previewStyle.textContent = scope(applyVars(item.css, +scaleIn.value, +radiusIn.value, colors), 'mtb-preview', 'p-', '.mtb-preview.mt-force');
		preview.innerHTML = buttonHtml(item, 'mtb-preview' + (forceIn.checked ? ' mt-force' : ''), textIn.value, tagIn.value, tagIn.value === 'a' ? ' onclick="return false"' : '');
		$('bhName').textContent = item.name;
		htmlOut.value = buttonHtml(item, className(), textIn.value, tagIn.value, '');
		const css = outputCss();
		cssOut.value = css;
		$('bhBytes').textContent = css.length + ' characters';
	}

	/* ---------- Play hover: light up the buttons one after another ---------- */

	function setPlay(on) {
		clearInterval(playTimer);
		gallery.querySelectorAll('.mt-force').forEach((b) => b.classList.remove('mt-force'));
		if(!on) return;
		let i = 0;
		const step = () => {
			const btns = [...gallery.querySelectorAll('.bh-tile > button')];
			btns.forEach((b, j) => b.classList.toggle('mt-force', j === i % btns.length || j === (i + Math.ceil(btns.length / 2)) % btns.length));
			i++;
		};
		step();
		playTimer = setInterval(step, 1100);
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

	$('bhCopyHtmlBtn').addEventListener('click', () => item && copyText(htmlOut.value, 'HTML copied to clipboard', htmlOut));
	$('bhCopyCssBtn').addEventListener('click', () => item && copyText(cssOut.value, 'CSS copied to clipboard', cssOut));

	$('bhDemoBtn').addEventListener('click', () => {
		if(!item) return;
		const doc = '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>' + esc(item.name) + ' button</title>\n<style>\nbody {\n  margin: 0;\n  min-height: 100vh;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  background: ' + bgIn.value + ';\n}\n\n' +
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
		const it = (window.MATTE_BUTTONS[cat] || []).find((x) => x.id === t.dataset.id);
		if(it) select(it);
	}
	gallery.addEventListener('click', (e) => {
		const t = e.target.closest('.bh-tile');
		if(t) pickTile(t);
	});
	gallery.addEventListener('keydown', (e) => {
		const t = e.target.closest('.bh-tile');
		if(t && (e.key === 'Enter' || e.key === ' ')) {
			e.preventDefault();
			pickTile(t);
		}
	});

	bgIn.addEventListener('input', () => {
		stage.style.background = bgIn.value;
		gallery.querySelectorAll('.bh-tile').forEach((b) => (b.style.background = bgIn.value));
	});

	playIn.addEventListener('change', () => setPlay(playIn.checked));
	forceIn.addEventListener('change', render);
	[textIn, scaleIn, radiusIn, classIn].forEach((el) => el.addEventListener('input', render));
	tagIn.addEventListener('change', render);
	classIn.addEventListener('blur', () => (classIn.value = className()));

	showCategory('fill');
})();
