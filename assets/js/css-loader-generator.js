(function() {
	'use strict';

	const $ = (id) => document.getElementById(id);
	const DATA_PATH = 'assets/js/css-loaders/';
	const SINGULAR = { spinner: 'Spinner', dots: 'Dots', bars: 'Bars', shapes: 'Shape', progress: 'Progress', text: 'Text', orbit: 'Pulse', skeleton: 'Skeleton' };
	const CAT_NAMES = { spinner: 'Spinners', dots: 'Dots', bars: 'Bars', shapes: 'Shapes', progress: 'Progress', text: 'Text', orbit: 'Pulse & orbit', skeleton: 'Skeleton' };

	const catsBox = $('ldCats'),
		bgIn = $('ldBg'),
		gallery = $('ldGallery'),
		stage = $('ldStage'),
		preview = $('ldPreview'),
		editor = $('ldEditor'),
		scaleIn = $('ldScale'),
		colorsBox = $('ldColors'),
		textRow = $('ldTextRow'),
		textIn = $('ldText'),
		classIn = $('ldClass'),
		htmlOut = $('ldHtml'),
		cssOut = $('ldCss'),
		statusEl = $('ldStatus'),
		errBox = $('ldErr');

	const galleryStyle = document.createElement('style');
	const previewStyle = document.createElement('style');
	document.head.append(galleryStyle, previewStyle);

	let cat = 'spinner',
		item = null,
		colors = {},
		loading = {};

	function loadCategory(name) {
		window.MATTE_LOADERS = window.MATTE_LOADERS || {};
		if(window.MATTE_LOADERS[name]) return Promise.resolve(window.MATTE_LOADERS[name]);
		if(loading[name]) return loading[name];
		loading[name] = new Promise((resolve, reject) => {
			const s = document.createElement('script');
			s.src = DATA_PATH + name + '.js';
			s.onload = () => (window.MATTE_LOADERS[name] ? resolve(window.MATTE_LOADERS[name]) : reject(new Error('empty')));
			s.onerror = () => {
				delete loading[name];
				reject(new Error('missing'));
			};
			document.head.appendChild(s);
		});
		return loading[name];
	}

	function scope(css, cls, prefix) {
		const names = new Set([...css.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]));
		let out = css.replace(/\.loader\b/g, '.' + cls);
		if(names.size) {
			out = out.replace(/@keyframes\s+([\w-]+)/g, (m, n) => '@keyframes ' + prefix + n);

			out = out.replace(/(animation(?:-name)?\s*:)([^;}]+)/g, (m, p, v) => p + v.replace(/[\w-]+/g, (t) => (names.has(t) ? prefix + t : t)));
		}
		return out;
	}

	function applyVars(css, scale, cols) {
		let out = css.replace(/--size\s*:\s*[^;}]+/, '--size:' + +scale.toFixed(2) + 'px');
		Object.keys(cols).forEach((n) => {
			out = out.replace(new RegExp('--color-' + n + '\\s*:\\s*[^;}]+'), '--color-' + n + ':' + cols[n]);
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
			if(tok === '{') {
				depth++;
			} else if(tok === '}') {
				depth = Math.max(0, depth - 1);
				out += pad() + '}\n' + (depth === 0 ? '\n' : '');
			} else if(tok === ';') {
				continue;
			} else {
				const t = tok.trim();
				if(!t) continue;
				if(parts[i + 1] === '{') {
					
					out += pad() + t.replace(/,\s*/g, depth ? ', ' : ',\n' + pad()) + ' {\n';
				} else {
					
					out += pad() + t.replace(/^([\w-]+)\s*:\s*/, '$1: ') + ';\n';
				}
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
		if(!c || /^[0-9-]/.test(c)) c = 'loader';
		return c;
	}

	function labelOf(it) {
		return SINGULAR[it.id.split('-')[0]] + ' ' + it.id.split('-')[1];
	}

	async function showCategory(name) {
		cat = name;
		catsBox.querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.cat === name));
		$('ldCatName').textContent = CAT_NAMES[name];
		gallery.innerHTML = '<div class="ld-loading">Loading loaders…</div>';
		let list;
		try {
			list = await loadCategory(name);
		} catch (e) {
			gallery.innerHTML = '<div class="ld-loading">These loaders could not be loaded. Check that the assets/js/css-loaders folder was uploaded, then refresh.</div>';
			return;
		}
		if(cat !== name) return;
		galleryStyle.textContent = list.map((it, i) => scope(it.css, 'mtl-' + it.id, 'g' + i + '-')).join('\n');
		gallery.innerHTML = '';
		const frag = document.createDocumentFragment();
		list.forEach((it) => {
			const b = document.createElement('button');
			b.type = 'button';
			b.className = 'ld-tile' + (item && item.id === it.id ? ' active' : '');
			b.dataset.id = it.id;
			b.setAttribute('aria-label', labelOf(it) + ' loader');
			b.style.background = bgIn.value;
			const s = document.createElement('span');
			s.className = 'mtl-' + it.id;
			s.textContent = it.text;
			const em = document.createElement('em');
			em.textContent = '#' + it.id.split('-')[1];
			b.append(s, em);
			frag.appendChild(b);
		});
		gallery.appendChild(frag);
		$('ldCatCount').textContent = list.length + ' loaders';
		gallery.scrollTop = 0;
	}

	function select(it) {
		item = it;
		const first = (it.css.match(/^\.loader\{([^}]*)\}/) || [])[1] || '';
		colors = {};
		[...first.matchAll(/--color-(\d+)\s*:\s*([^;]+)/g)].forEach((m) => (colors[m[1]] = m[2].trim()));
		scaleIn.value = 1;
		textIn.value = it.text;
		textRow.classList.toggle('is-hidden', !it.text);
		buildColorRows();
		editor.classList.remove('is-hidden');
		gallery.querySelectorAll('.ld-tile').forEach((b) => b.classList.toggle('active', b.dataset.id === it.id));
		['ldDemoBtn', 'ldCopyHtmlBtn', 'ldCopyCssBtn'].forEach((id) => ($(id).disabled = false));
		render();
		statusEl.textContent = labelOf(it) + ' selected · change its colours and size, then copy the code';
	}

	function buildColorRows() {
		colorsBox.innerHTML = '';
		Object.keys(colors).forEach((n, i) => {
			const row = document.createElement('div');
			row.className = 'ld-row';
			const hex = toHex(colors[n]);
			row.innerHTML = '<label>Colour ' + (i + 1) + '</label>' +
				(hex ? '<div class="ld-color"><input type="color"></div>' : '<span class="ld-swatch" title="See-through colour: edit it as text"><i></i></span>') +
				'<input type="text" class="form-control ld-input ld-mono" spellcheck="false" autocomplete="off">';
			const text = row.querySelector('input[type=text]');
			const pick = row.querySelector('input[type=color]');
			text.value = colors[n];
			if(pick) pick.value = hex;
			else row.querySelector('.ld-swatch i').style.background = colors[n];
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
				const sw = row.querySelector('.ld-swatch i');
				if(sw) sw.style.background = v;
				render();
			});
			colorsBox.appendChild(row);
		});
	}

	function outputCss() {
		const c = className();
		const css = scope(applyVars(item.css, +scaleIn.value, colors), c, c + '-');
		return '/* Loader: ' + labelOf(item) + ' · made with Matte Tools CSS Loader Generator */\n' + pretty(css);
	}

	function outputHtml() {
		const t = textIn.value;
		return '<span class="' + className() + '" role="status"' + (t ? '' : ' aria-label="Loading"') + '>' + t.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</span>';
	}

	function render() {
		$('ldScaleVal').textContent = Math.round(+scaleIn.value * 100) + '%';
		if(!item) return;
		previewStyle.textContent = scope(applyVars(item.css, +scaleIn.value, colors), 'mtl-preview', 'p-');
		preview.innerHTML = '';
		const s = document.createElement('span');
		s.className = 'mtl-preview';
		s.textContent = textIn.value;
		preview.appendChild(s);
		$('ldName').textContent = labelOf(item);
		htmlOut.value = outputHtml();
		const css = outputCss();
		cssOut.value = css;
		$('ldBytes').textContent = css.length + ' characters';
	}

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

	$('ldCopyHtmlBtn').addEventListener('click', () => item && copyText(htmlOut.value, 'HTML copied to clipboard', htmlOut));
	$('ldCopyCssBtn').addEventListener('click', () => item && copyText(cssOut.value, 'CSS copied to clipboard', cssOut));

	$('ldDemoBtn').addEventListener('click', () => {
		if(!item) return;
		const doc = '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>' + labelOf(item) + ' loader</title>\n<style>\nbody {\n  margin: 0;\n  min-height: 100vh;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  background: ' + bgIn.value + ';\n  color: #fff;\n  font-family: Arial, Helvetica, sans-serif;\n}\n\n' +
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

	catsBox.addEventListener('click', (e) => {
		const b = e.target.closest('.mode-btn');
		if(b && b.dataset.cat !== cat) showCategory(b.dataset.cat);
	});

	gallery.addEventListener('click', (e) => {
		const b = e.target.closest('.ld-tile');
		if(!b) return;
		const it = (window.MATTE_LOADERS[cat] || []).find((x) => x.id === b.dataset.id);
		if(it) select(it);
	});

	bgIn.addEventListener('input', () => {
		stage.style.background = bgIn.value;
		gallery.querySelectorAll('.ld-tile').forEach((b) => (b.style.background = bgIn.value));
	});

	[scaleIn, textIn, classIn].forEach((el) => el.addEventListener('input', render));
	classIn.addEventListener('blur', () => (classIn.value = className()));

	showCategory('spinner');
})();