(function() {
	'use strict';

	const $ = (id) => document.getElementById(id);
	const input = $('ccInput'),
		errEl = $('ccErr'),
		swatch = $('ccSwatch'),
		picker = $('ccPicker'),
		outEl = $('ccOut'),
		toast = $('ccToast');
	const sliders = ['r', 'g', 'b', 'a'].map((k) => ({
		k: k,
		range: $('ccRange' + k.toUpperCase()),
		num: $('ccNum' + k.toUpperCase())
	}));

	let color = { r: 255, g: 98, b: 36, a: 1 };

	const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
	const r2 = (n) => Math.round(n * 100) / 100;
	const hex2 = (n) => n.toString(16).padStart(2, '0').toUpperCase();

	function rgbToHsl(r, g, b) {
		r /= 255;
		g /= 255;
		b /= 255;
		const max = Math.max(r, g, b),
			min = Math.min(r, g, b),
			l = (max + min) / 2,
			d = max - min;
		let h = 0,
			s = 0;
		if(d) {
			s = d / (1 - Math.abs(2 * l - 1));
			if(max === r) h = ((g - b) / d) % 6;
			else if(max === g) h = (b - r) / d + 2;
			else h = (r - g) / d + 4;
			h *= 60;
			if(h < 0) h += 360;
		}
		return [h, s * 100, l * 100];
	}

	function hslToRgb(h, s, l) {
		h = ((h % 360) + 360) % 360;
		s = clamp(s, 0, 100) / 100;
		l = clamp(l, 0, 100) / 100;
		const c = (1 - Math.abs(2 * l - 1)) * s,
			x = c * (1 - Math.abs((h / 60) % 2 - 1)),
			m = l - c / 2;
		const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
		return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
	}

	function hwbToRgb(h, w, bl) {
		w = clamp(w, 0, 100) / 100;
		bl = clamp(bl, 0, 100) / 100;
		if(w + bl >= 1) {
			const g = Math.round(w / (w + bl) * 255);
			return [g, g, g];
		}
		return hslToRgb(h, 100, 50).map((v) => Math.round((v / 255 * (1 - w - bl) + w) * 255));
	}

	function cmykToRgb(c, m, y, k) {
		[c, m, y, k] = [c, m, y, k].map((v) => clamp(v, 0, 100) / 100);
		return [255 * (1 - c) * (1 - k), 255 * (1 - m) * (1 - k), 255 * (1 - y) * (1 - k)].map(Math.round);
	}

	function formats(c) {
		const { r, g, b } = c,
			a = r2(c.a),
			hasA = a < 1;
		const hsl = rgbToHsl(r, g, b).map(Math.round);
		hsl[0] %= 360;
		const max = Math.max(r, g, b) / 255,
			min = Math.min(r, g, b) / 255,
			k = 1 - max;
		const cmy = (v) => k >= 1 ? 0 : Math.round((1 - v / 255 - k) / (1 - k) * 100);
		return {
			rgb: hasA ? 'rgba(' + r + ', ' + g + ', ' + b + ', ' + a + ')' : 'rgb(' + r + ', ' + g + ', ' + b + ')',
			hex: '#' + hex2(r) + hex2(g) + hex2(b) + (hasA ? hex2(Math.round(a * 255)) : ''),
			hsl: hasA ? 'hsla(' + hsl[0] + ', ' + hsl[1] + '%, ' + hsl[2] + '%, ' + a + ')' : 'hsl(' + hsl[0] + ', ' + hsl[1] + '%, ' + hsl[2] + '%)',
			hwb: 'hwb(' + hsl[0] + ' ' + Math.round(min * 100) + '% ' + Math.round((1 - max) * 100) + '%' + (hasA ? ' / ' + a : '') + ')',
			cmyk: 'cmyk(' + cmy(r) + '%, ' + cmy(g) + '%, ' + cmy(b) + '%, ' + Math.round(k * 100) + '%)'
		};
	}

	const NUM = '([+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:%|deg)?)';
	const SEP = '\\s*[,\\s]\\s*';
	const ALPHA = '(?:\\s*[,/]\\s*' + NUM + ')?';

	function num(s, scale) {
		const v = parseFloat(s);
		return /%$/.test(s) ? v / 100 * scale : v;
	}

	function alpha(s) {
		if(s == null) return 1;
		return clamp(/%$/.test(s) ? parseFloat(s) / 100 : parseFloat(s), 0, 1);
	}

	const canvasCtx = document.createElement('canvas').getContext('2d');

	function parse(text) {
		const t = text.trim().toLowerCase().replace(/;$/, '');
		if(!t) return null;
		let m;
		
		m = t.match(new RegExp('^(?:rgba?\\s*\\(\\s*)?' + NUM + SEP + NUM + SEP + NUM + ALPHA + '\\s*\\)?$'));
		if(m && !/^(hsl|hwb|cmyk|device-cmyk)/.test(t) && (/^rgb/.test(t) || !/[()]/.test(t))) {
			const v = [m[1], m[2], m[3]].map((s) => num(s, 255));
			if(v.every((x) => x >= 0 && x <= 255)) return { r: Math.round(v[0]), g: Math.round(v[1]), b: Math.round(v[2]), a: alpha(m[4]) };
			return { error: 'Red, green and blue must each be between 0 and 255.' };
		}
		
		m = t.match(/^#([0-9a-f]{3,4})$/) || t.match(/^#?([0-9a-f]{6}|[0-9a-f]{8})$/);
		if(m) {
			let h = m[1];
			if(h.length <= 4) h = h.split('').map((c) => c + c).join('');
			return {
				r: parseInt(h.slice(0, 2), 16),
				g: parseInt(h.slice(2, 4), 16),
				b: parseInt(h.slice(4, 6), 16),
				a: h.length === 8 ? r2(parseInt(h.slice(6, 8), 16) / 255) : 1
			};
		}
		
		m = t.match(new RegExp('^hsla?\\s*\\(\\s*' + NUM + SEP + NUM + SEP + NUM + ALPHA + '\\s*\\)$'));
		if(m) {
			const rgb = hslToRgb(parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3]));
			return { r: rgb[0], g: rgb[1], b: rgb[2], a: alpha(m[4]) };
		}
		
		m = t.match(new RegExp('^hwb\\s*\\(\\s*' + NUM + SEP + NUM + SEP + NUM + ALPHA + '\\s*\\)$'));
		if(m) {
			const rgb = hwbToRgb(parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3]));
			return { r: rgb[0], g: rgb[1], b: rgb[2], a: alpha(m[4]) };
		}
		
		m = t.match(new RegExp('^(?:device-)?cmyk\\s*\\(\\s*' + NUM + SEP + NUM + SEP + NUM + SEP + NUM + '\\s*\\)$'));
		if(m) {
			const raw = [m[1], m[2], m[3], m[4]];
			const fractions = raw.every((s) => !/%$/.test(s) && parseFloat(s) <= 1);
			const v = raw.map((s) => fractions ? parseFloat(s) * 100 : parseFloat(s));
			const rgb = cmykToRgb(v[0], v[1], v[2], v[3]);
			return { r: rgb[0], g: rgb[1], b: rgb[2], a: 1 };
		}
		
		if(/^[a-z]+$/.test(t) || /^(rgb|hsl|hwb|lab|lch|oklab|oklch|color)\s*\(/.test(t)) {
			canvasCtx.fillStyle = '#010203';
			canvasCtx.fillStyle = t;
			const first = canvasCtx.fillStyle;
			canvasCtx.fillStyle = '#030201';
			canvasCtx.fillStyle = t;
			if(first === canvasCtx.fillStyle) {
				const v = first.startsWith('#') ? [parseInt(first.slice(1, 3), 16), parseInt(first.slice(3, 5), 16), parseInt(first.slice(5, 7), 16), 1] :
					first.match(/[\d.]+/g).map(Number);
				return { r: v[0], g: v[1], b: v[2], a: v[3] == null ? 1 : r2(v[3]) };
			}
		}
		return { error: 'That doesn’t look like a color. Try rgb(255, 98, 36), 255 98 36, #FF6224 or a color name.' };
	}

	const ROWS = [
		['rgb', 'RGB', 'Red, green, blue'],
		['hex', 'HEX', 'Web hexadecimal'],
		['hsl', 'HSL', 'Hue, saturation, lightness'],
		['hwb', 'HWB', 'Hue, whiteness, blackness'],
		['cmyk', 'CMYK', 'Cyan, magenta, yellow, key (print)']
	];

	function buildRows() {
		ROWS.forEach((row) => {
			const d = document.createElement('div');
			d.className = 'cc-row';
			d.innerHTML = '<div class="cc-label"><strong></strong><small></small></div>' +
				'<code class="cc-val" id="ccVal' + row[0] + '"></code>' +
				'<button type="button" class="btn btn-secondary-outlined btn-sm cc-copy"><i class="fa-regular fa-copy me-2"></i>Copy</button>';
			d.querySelector('strong').textContent = row[1];
			d.querySelector('small').textContent = row[2];
			d.querySelector('.cc-copy').dataset.key = row[0];
			d.querySelector('.cc-copy').setAttribute('aria-label', 'Copy ' + row[1]);
			outEl.appendChild(d);
		});
	}

	function render(fromInput) {
		const f = formats(color);
		ROWS.forEach((row) => {
			$('ccVal' + row[0]).textContent = f[row[0]];
		});
		swatch.style.setProperty('--cc-color', f.rgb);
		$('ccSwatchText').textContent = f.hex;
		
		const lum = (0.299 * color.r + 0.587 * color.g + 0.114 * color.b) * color.a + 255 * (1 - color.a);
		swatch.classList.toggle('is-dark', lum < 140);
		picker.value = '#' + hex2(color.r) + hex2(color.g) + hex2(color.b);
		sliders.forEach((s) => {
			const v = s.k === 'a' ? Math.round(color.a * 100) : color[s.k];
			s.range.value = v;
			if(document.activeElement !== s.num) s.num.value = v;
		});
		$('ccAlphaNote').hidden = color.a >= 1;
		if(!fromInput) {
			input.value = f.rgb;
			setError('');
		}
	}

	function setError(t) {
		errEl.textContent = t;
		errEl.classList.toggle('show', !!t);
		input.classList.toggle('is-invalid', !!t);
		document.querySelector('.cc-outcol').classList.toggle('is-stale', !!t);
	}

	let errTimer = 0;
	input.addEventListener('input', () => {
		clearTimeout(errTimer);
		const p = parse(input.value);
		if(!p) {
			setError('');
			return;
		}
		if(p.error) {
			errTimer = setTimeout(() => setError(p.error), 700);
			return;
		}
		setError('');
		color = p;
		render(true);
	});

	input.addEventListener('blur', () => {
		if(!errEl.classList.contains('show') && input.value.trim()) render(false);
	});

	picker.addEventListener('input', () => {
		const h = picker.value;
		color = { r: parseInt(h.slice(1, 3), 16), g: parseInt(h.slice(3, 5), 16), b: parseInt(h.slice(5, 7), 16), a: color.a };
		render(false);
	});

	sliders.forEach((s) => {
		const max = s.k === 'a' ? 100 : 255;
		const set = (v) => {
			v = clamp(Math.round(Number(v) || 0), 0, max);
			if(s.k === 'a') color.a = v / 100;
			else color[s.k] = v;
			render(false);
		};
		s.range.addEventListener('input', () => set(s.range.value));
		s.num.addEventListener('input', () => {
			if(s.num.value !== '') set(s.num.value);
		});
		s.num.addEventListener('blur', () => {
			s.num.value = s.k === 'a' ? Math.round(color.a * 100) : color[s.k];
		});
	});

	document.querySelectorAll('.cc-examples button').forEach((b) => b.addEventListener('click', () => {
		input.value = b.dataset.value;
		input.dispatchEvent(new Event('input'));
		input.focus();
	}));

	let toastTimer = 0;

	function flash(t) {
		toast.textContent = t;
		toast.classList.add('show');
		clearTimeout(toastTimer);
		toastTimer = setTimeout(() => toast.classList.remove('show'), 1400);
	}

	function copy(text) {
		const done = () => flash('Copied ' + text);
		if(navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, () => fallback(text, done));
		else fallback(text, done);
	}

	function fallback(text, done) {
		const t = document.createElement('textarea');
		t.value = text;
		t.style.position = 'fixed';
		t.style.opacity = '0';
		document.body.appendChild(t);
		t.select();
		try {
			document.execCommand('copy');
			done();
		} catch(e) {
			flash('Could not copy');
		}
		t.remove();
	}

	outEl.addEventListener('click', (e) => {
		const b = e.target.closest('.cc-copy');
		if(b) copy(formats(color)[b.dataset.key]);
		const v = e.target.closest('.cc-val');
		if(v) copy(v.textContent);
	});

	$('ccCopyAll').addEventListener('click', () => {
		const f = formats(color);
		copy(ROWS.map((r) => r[1] + ': ' + f[r[0]]).join('\n'));
	});

	buildRows();
	render(false);
})();