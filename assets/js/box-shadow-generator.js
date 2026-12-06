(function() {
	'use strict';

	const $ = (id) => document.getElementById(id);

	const PRESETS = [
		{ name: 'Soft', layers: [[0, 10, 30, 0, '#000000', 0.12]] },
		{ name: 'Layered', layers: [[0, 1, 1, 0, '#000000', 0.08], [0, 2, 2, 0, '#000000', 0.08], [0, 4, 4, 0, '#000000', 0.08], [0, 8, 8, 0, '#000000', 0.08], [0, 16, 16, 0, '#000000', 0.08]] },
		{ name: 'Subtle', layers: [[0, 1, 3, 0, '#000000', 0.12], [0, 1, 2, 0, '#000000', 0.24]] },
		{ name: 'Floating', layers: [[0, 30, 60, -12, '#32325d', 0.25], [0, 18, 36, -18, '#000000', 0.3]] },
		{ name: 'Material 2', layers: [[0, 3, 1, -2, '#000000', 0.2], [0, 2, 2, 0, '#000000', 0.14], [0, 1, 5, 0, '#000000', 0.12]] },
		{ name: 'Material 8', layers: [[0, 5, 5, -3, '#000000', 0.2], [0, 8, 10, 1, '#000000', 0.14], [0, 3, 14, 2, '#000000', 0.12]] },
		{ name: 'Sharp', layers: [[0, 0, 0, 1, '#000000', 0.08], [0, 2, 4, 0, '#000000', 0.08]] },
		{ name: 'Retro', layers: [[8, 8, 0, 0, '#3b4051', 1]] },
		{ name: 'Glow', layers: [[0, 0, 24, 4, '#ff6224', 0.55]] },
		{ name: 'Inner', layers: [[0, 2, 6, 0, '#000000', 0.18, true]] },
		{ name: 'Neumorphic', box: '#e6e9ef', bg: '#e6e9ef', layers: [[10, 10, 20, 0, '#b8bcc6', 1], [-10, -10, 20, 0, '#ffffff', 1]] },
		{ name: 'Pressed', box: '#e6e9ef', bg: '#e6e9ef', layers: [[6, 6, 12, 0, '#b8bcc6', 1, true], [-6, -6, 12, 0, '#ffffff', 1, true]] }
	];

	let layers = [],
		selected = null,
		nextId = 1;

	const boxIn = $('bsBox'),
		bgIn = $('bsBg'),
		radiusIn = $('bsRadius'),
		radiusVal = $('bsRadiusVal'),
		shapeIn = $('bsShape'),
		formatIn = $('bsFormat'),
		stage = $('bsStage'),
		box = $('bsPreview'),
		layersEl = $('bsLayers'),
		codeEl = $('bsCode'),
		statusEl = $('bsStatus'),
		countEl = $('bsCount'),
		bytesEl = $('bsBytes'),
		errBox = $('bsErr');

	const ctrls = {
		x: [$('bsX'), $('bsXNum')],
		y: [$('bsY'), $('bsYNum')],
		blur: [$('bsBlur'), $('bsBlurNum')],
		spread: [$('bsSpread'), $('bsSpreadNum')],
		alpha: [$('bsAlpha'), $('bsAlphaNum')]
	};

	const colorIn = $('bsColor'),
		hexIn = $('bsHex'),
		insetIn = $('bsInset');

	function hexToRgb(hex) {
		const h = hex.replace('#', '');
		return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
	}

	function colorCss(l) {
		if(l.a >= 1) return l.color;
		const [r, g, b] = hexToRgb(l.color);
		return 'rgba(' + r + ', ' + g + ', ' + b + ', ' + +l.a.toFixed(2) + ')';
	}

	const px = (v) => (v === 0 ? '0' : v + 'px');

	function layerCss(l) {
		return (l.inset ? 'inset ' : '') + px(l.x) + ' ' + px(l.y) + ' ' + px(l.blur) + (l.spread ? ' ' + px(l.spread) : '') + ' ' + colorCss(l);
	}

	function shadowCss() {
		const on = layers.filter((l) => l.on);
		return on.length ? on.map(layerCss).join(', ') : 'none';
	}

	function current() {
		return layers.find((l) => l.id === selected) || layers[0];
	}

	function makeLayer(arr) {
		const [x, y, blur, spread, color, a, inset] = arr;
		return { id: nextId++, x, y, blur, spread, color, a, inset: !!inset, on: true };
	}

	function codeText() {
		const css = shadowCss();
		if(formatIn.value === 'tailwind') {
			
			const tw = css === 'none' ? 'shadow-none' : 'shadow-[' + css.replace(/,\s+/g, ',').replace(/\s+/g, '_') + ']';
			return tw;
		}
		const on = layers.filter((l) => l.on);
		if(on.length > 1) return 'box-shadow:\n  ' + on.map(layerCss).join(',\n  ') + ';';
		return 'box-shadow: ' + css + ';';
	}

	function render() {
		box.style.boxShadow = shadowCss();
		box.style.background = boxIn.value;
		box.style.borderRadius = radiusIn.value + 'px';
		box.className = 'bs-box ' + shapeIn.value;
		stage.style.background = bgIn.value;
		radiusVal.textContent = radiusIn.value + 'px';
		$('bsCopyBtn').lastChild.textContent = formatIn.value === 'tailwind' ? ' Copy class' : ' Copy CSS';

		const code = codeText();
		codeEl.value = code;
		bytesEl.textContent = code.length + ' characters';
		const on = layers.filter((l) => l.on).length;
		countEl.textContent = layers.length + (layers.length === 1 ? ' layer' : ' layers') + (on < layers.length ? ' · ' + (layers.length - on) + ' hidden' : '');

		renderLayers();
		renderEditor();
	}

	function renderLayers() {
		layersEl.innerHTML = '';
		layers.forEach((l, i) => {
			const row = document.createElement('div');
			row.className = 'bs-layer' + (l.id === selected ? ' active' : '') + (l.on ? '' : ' off');
			row.dataset.id = l.id;
			row.setAttribute('role', 'button');
			row.tabIndex = 0;
			row.innerHTML = '<span class="bs-swatch"></span><span class="bs-layer-text"></span>' +
				'<button type="button" class="bs-eye" title="' + (l.on ? 'Hide' : 'Show') + ' this layer"><i class="fa-regular ' + (l.on ? 'fa-eye' : 'fa-eye-slash') + '"></i></button>';
			row.querySelector('.bs-swatch').style.background = colorCss(l);
			row.querySelector('.bs-layer-text').textContent = (i + 1) + '. ' + layerCss(l);
			layersEl.appendChild(row);
		});
		$('bsDel').disabled = layers.length <= 1;
	}

	function renderEditor() {
		const l = current();
		if(!l) return;
		selected = l.id;
		const set = (key, v) => ctrls[key].forEach((el) => {
			if(document.activeElement !== el || el.type === 'range') el.value = v;
		});
		set('x', l.x);
		set('y', l.y);
		set('blur', l.blur);
		set('spread', l.spread);
		set('alpha', Math.round(l.a * 100));
		colorIn.value = l.color;
		if(document.activeElement !== hexIn) hexIn.value = l.color.toUpperCase();
		insetIn.checked = l.inset;
	}

	function loadPreset(p) {
		layers = p.layers.map(makeLayer);
		selected = layers[0].id;
		if(p.box) boxIn.value = p.box;
		if(p.bg) bgIn.value = p.bg;
		if(!p.box && boxIn.value === '#e6e9ef') boxIn.value = '#ffffff';
		if(!p.bg && bgIn.value === '#e6e9ef') bgIn.value = '#eef0f4';
		render();
	}

	const LIMITS = { x: [-200, 200], y: [-200, 200], blur: [0, 300], spread: [-100, 100], alpha: [0, 100] };

	Object.keys(ctrls).forEach((key) => {
		ctrls[key].forEach((el) => {
			el.addEventListener('input', () => {
				const v = parseFloat(el.value);
				if(isNaN(v)) return;
				const [lo, hi] = LIMITS[key];
				const val = Math.max(lo, Math.min(hi, Math.round(v)));
				const l = current();
				if(key === 'alpha') l.a = val / 100;
				else l[key] = val;
				render();
			});
			el.addEventListener('blur', renderEditor);
		});
	});

	colorIn.addEventListener('input', () => {
		current().color = colorIn.value;
		render();
	});

	hexIn.addEventListener('input', () => {
		let v = hexIn.value.trim();
		if(!v.startsWith('#')) v = '#' + v;
		if(/^#[0-9a-f]{3}$/i.test(v)) v = '#' + v.slice(1).split('').map((c) => c + c).join('');
		const l = current();
		if(/^#[0-9a-f]{6}$/i.test(v)) l.color = v.toLowerCase();
		else if(/^#[0-9a-f]{8}$/i.test(v)) {
			l.color = v.slice(0, 7).toLowerCase();
			l.a = Math.round((parseInt(v.slice(7), 16) / 255) * 100) / 100;
		} else return;
		render();
	});

	hexIn.addEventListener('blur', () => (hexIn.value = current().color.toUpperCase()));

	insetIn.addEventListener('change', () => {
		current().inset = insetIn.checked;
		render();
	});

	layersEl.addEventListener('click', (e) => {
		const row = e.target.closest('.bs-layer');
		if(!row) return;
		const l = layers.find((x) => x.id === +row.dataset.id);
		if(e.target.closest('.bs-eye')) l.on = !l.on;
		selected = l.id;
		render();
	});

	layersEl.addEventListener('keydown', (e) => {
		const row = e.target.closest('.bs-layer');
		if(row && (e.key === 'Enter' || e.key === ' ')) {
			e.preventDefault();
			selected = +row.dataset.id;
			render();
		}
	});

	$('bsAdd').addEventListener('click', () => {
		const l = makeLayer([0, 4, 12, 0, '#000000', 0.15]);
		layers.push(l);
		selected = l.id;
		render();
		statusEl.textContent = 'Layer added · shadows listed first are drawn on top';
	});

	$('bsDup').addEventListener('click', () => {
		const c = current();
		const l = Object.assign({}, c, { id: nextId++ });
		layers.splice(layers.indexOf(c) + 1, 0, l);
		selected = l.id;
		render();
	});

	$('bsDel').addEventListener('click', () => {
		if(layers.length <= 1) return;
		const i = layers.indexOf(current());
		layers.splice(i, 1);
		selected = layers[Math.max(0, i - 1)].id;
		render();
	});

	let drag = null;
	stage.addEventListener('pointerdown', (e) => {
		const l = current();
		drag = { x: e.clientX, y: e.clientY, ox: l.x, oy: l.y };
		stage.setPointerCapture(e.pointerId);
	});

	stage.addEventListener('pointermove', (e) => {
		if(!drag) return;
		const l = current();
		l.x = Math.max(-200, Math.min(200, Math.round(drag.ox + (e.clientX - drag.x) / 2)));
		l.y = Math.max(-200, Math.min(200, Math.round(drag.oy + (e.clientY - drag.y) / 2)));
		box.style.boxShadow = shadowCss();
		renderEditor();
		codeEl.value = codeText();
	});

	const endDrag = () => {
		if(!drag) return;
		drag = null;
		render();
	};

	stage.addEventListener('pointerup', endDrag);
	stage.addEventListener('pointercancel', endDrag);

	[boxIn, bgIn, radiusIn].forEach((el) => el.addEventListener('input', render));
	[shapeIn, formatIn].forEach((el) => el.addEventListener('change', render));

	const presetsEl = $('bsPresets');
	PRESETS.forEach((p, i) => {
		const b = document.createElement('button');
		b.type = 'button';
		b.className = 'bs-preset';
		b.dataset.i = i;
		b.title = 'Use the ' + p.name + ' shadow';
		b.innerHTML = '<i></i><span></span>';
		const tmp = p.layers.map((arr) => {
			const l = makeLayer(arr);
			
			const k = 0.45;
			return layerCss(Object.assign(l, { x: Math.round(l.x * k), y: Math.round(l.y * k), blur: Math.round(l.blur * k), spread: Math.round(l.spread * k) }));
		}).join(', ');
		b.firstChild.style.boxShadow = tmp;
		if(p.box) b.firstChild.style.background = p.box;
		if(p.bg) b.style.background = p.bg;
		b.lastChild.textContent = p.name;
		presetsEl.appendChild(b);
	});

	presetsEl.addEventListener('click', (e) => {
		const b = e.target.closest('.bs-preset');
		if(!b) return;
		const p = PRESETS[+b.dataset.i];
		loadPreset(p);
		statusEl.textContent = p.name + ' shadow loaded' + (p.layers.length > 1 ? ' · ' + p.layers.length + ' layers' : '');
	});


	$('bsCopyBtn').addEventListener('click', () => {
		const text = codeEl.value;
		const done = () => (statusEl.textContent = (formatIn.value === 'tailwind' ? 'Tailwind class' : 'CSS') + ' copied to clipboard');
		if(navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, () => fallbackCopy() && done());
		else if(fallbackCopy()) done();
	});

	function fallbackCopy() {
		codeEl.focus();
		codeEl.select();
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

	$('bsResetBtn').addEventListener('click', () => {
		boxIn.value = '#ffffff';
		bgIn.value = '#eef0f4';
		radiusIn.value = 16;
		shapeIn.value = 'card';
		loadPreset(PRESETS[0]);
		statusEl.textContent = 'Reset to the Soft shadow';
	});

	loadPreset(PRESETS[0]);

	window.MatteShadow = { css: shadowCss, code: codeText };
})();