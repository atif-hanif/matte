(function () {
	'use strict';

	// Matte Image Creator: make a new image from scratch.
	// The text and font code is shared with image-editor.js.

	const $ = (id) => document.getElementById(id);
	function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

	const SYSTEM_FONTS = [
		{ name: 'Arial', stack: 'Arial, Helvetica, sans-serif' },
		{ name: 'Verdana', stack: 'Verdana, Geneva, sans-serif' },
		{ name: 'Georgia', stack: 'Georgia, serif' },
		{ name: 'Times New Roman', stack: '"Times New Roman", Times, serif' },
		{ name: 'Courier New', stack: '"Courier New", Courier, monospace' },
		{ name: 'Impact', stack: 'Impact, "Arial Black", sans-serif' }
	];

	const GENERIC = { s: 'sans-serif', f: 'serif', d: 'sans-serif', h: 'cursive', m: 'monospace', system: 'sans-serif' };
	function cssName(n) { return encodeURIComponent(n).replace(/%20/g, '+'); }
	function fontStackFor(f) { return f.stack || ('"' + f.name + '", ' + (GENERIC[f.cat] || 'sans-serif')); }
	function weightFor(f, bold) {
		if (!f.google) return bold ? 700 : 400;
		return bold ? (f.boldW || 700) : (f.regW || 400);
	}

	function familyCssUrl(f) {
		const t = [[0, f.regW]];
		if (f.boldW && f.boldW !== f.regW) t.push([0, f.boldW]);
		if (f.ir) t.push([1, f.regW]);
		if (f.ib && f.boldW) t.push([1, f.boldW]);
		t.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
		let spec = '';
		if (t.some((x) => x[0] === 1)) spec = ':ital,wght@' + t.map((x) => x[0] + ',' + x[1]).join(';');
		else if (t.length > 1) spec = ':wght@' + t.map((x) => x[1]).join(';');
		return 'https://fonts.googleapis.com/css2?family=' + cssName(f.name) + spec + '&display=swap';
	}

	function previewCssUrl(names) {
		const chars = Array.from(new Set(names.join('').split(''))).join('');
		return 'https://fonts.googleapis.com/css2?' + names.map((n) => 'family=' + cssName(n)).join('&') +
			'&text=' + encodeURIComponent(chars) + '&display=swap';
	}

	function aliasPreviewCss(css) {
		return css.replace(/font-family:\s*(['"]?)([^;'"]+)\1\s*;/g, (m, q, n) => 'font-family: "mp ' + n.trim() + '";');
	}
	function searchFonts(list, query, cat) {
		const q = (query || '').trim().toLowerCase();
		const arr = (cat && cat !== 'all') ? list.filter((f) => f.cat === cat) : list;
		if (!q) return arr;
		const qs = q.replace(/\s+/g, '');
		const starts = [], inside = [];
		for (const f of arr) {
			const n = f.name.toLowerCase(), ns = n.replace(/\s+/g, '');
			if (n.startsWith(q) || ns.startsWith(qs)) starts.push(f);
			else if (n.indexOf(q) !== -1 || ns.indexOf(qs) !== -1) inside.push(f);
		}
		return starts.concat(inside);
	}

	function buildCatalog() {
		const google = (window.GOOGLE_FONTS || []).map((r) => ({ name: r[0], cat: r[1], regW: r[2], boldW: r[3], ir: !!r[4], ib: !!r[5], google: true }));
		const system = SYSTEM_FONTS.map((x) => ({ name: x.name, cat: 'system', stack: x.stack, google: false }));
		return system.concat(google);
	}

	const CATALOG = buildCatalog();
	const famByName = new Map(CATALOG.map((f) => [f.name, f]));
	function fontRecord(name) { return famByName.get(name) || { name: name, cat: 's', google: false }; }

	const familyLoads = new Map();
	function loadFamily(f) {
		if (familyLoads.has(f.name)) return familyLoads.get(f.name);
		const p = new Promise((resolve, reject) => {
			const link = document.createElement('link');
			link.rel = 'stylesheet';
			link.href = familyCssUrl(f);
			link.onload = () => resolve();
			link.onerror = () => { link.remove(); reject(new Error('Could not load ' + f.name)); };
			document.head.appendChild(link);
		});
		familyLoads.set(f.name, p);
		p.catch(() => familyLoads.delete(f.name));
		return p;
	}

	async function ensureFont(o) {
		const f = fontRecord(o.fontName);
		if (f.google) {
			try { await loadFamily(f); } catch (e) { return false; }
		}
		if (document.fonts && document.fonts.load) {
			try { 
				await document.fonts.load(fontString(o), o.text || 'A'); 
			} catch (e) { 

			}
		}
		return true;
	}

	let ensureTimer = 0;
	function scheduleEnsure(o) { 
		clearTimeout(ensureTimer);
		ensureTimer = setTimeout(() => { ensureFont(o).then((ok) => { if (ok) { layoutText(o); requestRender(); } }); }, 300);
	}

	const P = {
		btn: $('edFontBtn'), cur: $('edFontCurrent'), pop: $('edFontPop'), search: $('edFontSearch'),
		cats: $('edFontCats'), list: $('edFontList'), count: $('edFontCount'), note: $('edFontNote')
	};
	const picker = { cat: 'all', query: '', matches: [], rendered: 0, hi: -1, open: false };
	const RENDER_STEP = 120;
	const PREVIEW_BATCH = 24;
	const CAT_LABEL = { s: 'Sans', f: 'Serif', d: 'Display', h: 'Handwriting', m: 'Mono', system: 'System' };
	const preview = { asked: new Set(), queue: [], timer: 0, io: null };

	P.search.placeholder = 'Search ' + CATALOG.length.toLocaleString() + ' fonts…';

	function setFontButton(name) { P.cur.textContent = name || ''; }
	function setFontNote(msg) { P.note.textContent = msg || ''; P.note.classList.toggle('is-hidden', !msg); }
	function currentFontName() { const o = getSelected(); return o && o.type === 'text' ? o.fontName : ''; }

	function previewStack(f) { return '"mp ' + f.name + '", ' + (GENERIC[f.cat] || 'sans-serif'); }
	function watchPreview(el, f) {
		const nameEl = el.firstChild;
		if (!f.google) { nameEl.style.fontFamily = fontStackFor(f); return; }
		if (preview.asked.has(f.name)) { nameEl.style.fontFamily = previewStack(f); return; }
		if (!('IntersectionObserver' in window)) return;
		if (!preview.io) preview.io = new IntersectionObserver(onPreviewSeen, { root: P.list, rootMargin: '160px' });
		preview.io.observe(el);
	}

	function onPreviewSeen(entries) {
		let queued = false;
		for (const en of entries) {
			if (!en.isIntersecting) continue;
			const el = en.target;
			preview.io.unobserve(el);
			const f = famByName.get(el.dataset.name);
			if (!f) continue;
			el.firstChild.style.fontFamily = previewStack(f);
			if (!preview.asked.has(f.name)) { preview.asked.add(f.name); preview.queue.push(f.name); queued = true; }
		}
		if (queued && !preview.timer) preview.timer = setTimeout(flushPreviews, 120);
	}

	async function flushPreviews() {
		preview.timer = 0;
		while (preview.queue.length) {
			const batch = preview.queue.splice(0, PREVIEW_BATCH);
			try {
				const res = await fetch(previewCssUrl(batch));
				if (!res.ok) continue;
				const style = document.createElement('style');
				style.textContent = aliasPreviewCss(await res.text());
				document.head.appendChild(style);
			} catch (e) { 

			}
		}
	}

	function renderFontItems(reset) {
		if (reset) {
			if (preview.io) preview.io.disconnect();
			P.list.textContent = '';
			picker.rendered = 0; picker.hi = -1;
			P.list.scrollTop = 0;
		}
		const end = Math.min(picker.matches.length, picker.rendered + RENDER_STEP);
		const cur = currentFontName();
		const frag = document.createDocumentFragment();
		for (let i = picker.rendered; i < end; i++) {
			const f = picker.matches[i];
			const el = document.createElement('div');
			el.className = 'ed-fontitem' + (f.name === cur ? ' is-current' : '');
			el.setAttribute('role', 'option');
			el.dataset.name = f.name;
			const nm = document.createElement('span');
			nm.className = 'ed-fontname';
			nm.textContent = f.name;
			const ct = document.createElement('span');
			ct.className = 'ed-fontcat';
			ct.textContent = CAT_LABEL[f.cat] || '';
			el.appendChild(nm);
			el.appendChild(ct);
			frag.appendChild(el);
		}
		P.list.appendChild(frag);
		for (let i = picker.rendered; i < end; i++) watchPreview(P.list.children[i], picker.matches[i]);
		picker.rendered = end;
		const n = picker.matches.length;
		P.count.textContent = n ? n.toLocaleString() + (n === 1 ? ' font' : ' fonts') : 'No fonts match';
	}

	function runSearch() {
		picker.matches = searchFonts(CATALOG, picker.query, picker.cat);
		renderFontItems(true);
	}

	function setHighlight(i) {
		if (!picker.matches.length) return;
		i = clamp(i, 0, picker.matches.length - 1);
		while (picker.rendered <= i) renderFontItems(false);
		const rows = P.list.children;
		if (picker.hi >= 0 && rows[picker.hi]) rows[picker.hi].classList.remove('is-hi');
		picker.hi = i;
		rows[i].classList.add('is-hi');
		if (rows[i].scrollIntoView) rows[i].scrollIntoView({ block: 'nearest' });
	}

	function openFontPicker() {
		const o = getSelected();
		if (!o || o.type !== 'text') return;
		picker.open = true;
		P.pop.classList.remove('is-hidden');
		P.btn.setAttribute('aria-expanded', 'true');
		picker.query = ''; picker.cat = 'all';
		P.search.value = '';
		P.cats.querySelectorAll('.ed-chip').forEach((c) => c.classList.toggle('is-active', c.dataset.cat === 'all'));
		runSearch();
		const idx = picker.matches.findIndex((f) => f.name === o.fontName);
		if (idx >= 0) { // scroll the current font into view
			while (picker.rendered <= idx) renderFontItems(false);
			const row = P.list.children[idx];
			if (row && row.scrollIntoView) row.scrollIntoView({ block: 'center' });
		}
		P.search.focus();
	}

	function closeFontPicker() {
		picker.open = false;
		P.pop.classList.add('is-hidden');
		P.btn.setAttribute('aria-expanded', 'false');
	}

	async function pickFont(name) {
		const o = getSelected();
		closeFontPicker();
		if (!o || o.type !== 'text') return;
		o.fontName = name;
		setFontButton(name);
		setFontNote('');
		layoutText(o);
		requestRender();
		pushHistory();
		const ok = await ensureFont(o);
		layoutText(o);
		requestRender();
		if (!ok) setFontNote('Couldn\u2019t load \u201C' + name + '\u201D. Check your internet connection. A fallback font is shown for now.');
	}

	P.btn.addEventListener('click', () => { if (picker.open) closeFontPicker(); else openFontPicker(); });
	P.search.addEventListener('input', () => { picker.query = P.search.value; runSearch(); });
	P.search.addEventListener('change', (e) => e.stopPropagation()); // typing in the search box must not create undo steps
	P.search.addEventListener('keydown', (e) => {
		if (e.key === 'ArrowDown') { e.preventDefault(); setHighlight(picker.hi + 1); }
		else if (e.key === 'ArrowUp') { e.preventDefault(); setHighlight(picker.hi - 1); }
		else if (e.key === 'Enter') { e.preventDefault(); const f = picker.matches[picker.hi >= 0 ? picker.hi : 0]; if (f) pickFont(f.name); }
		else if (e.key === 'Escape') { e.preventDefault(); closeFontPicker(); P.btn.focus(); }
	});

	P.cats.addEventListener('click', (e) => {
		const chip = e.target.closest('.ed-chip');
		if (!chip) return;
		picker.cat = chip.dataset.cat;
		P.cats.querySelectorAll('.ed-chip').forEach((c) => c.classList.toggle('is-active', c === chip));
		runSearch();
	});

	P.list.addEventListener('click', (e) => { const row = e.target.closest('.ed-fontitem'); if (row) pickFont(row.dataset.name); });
	P.list.addEventListener('scroll', () => {
		if (picker.rendered < picker.matches.length && P.list.scrollTop + P.list.clientHeight >= P.list.scrollHeight - 120) renderFontItems(false);
	});

	document.addEventListener('click', (e) => {
		if (picker.open && !P.pop.contains(e.target) && !P.btn.contains(e.target)) closeFontPicker();
	});

	// ======================================================================
	//  Document setup
	// ======================================================================

	const HANDLE = 9;
	const MAX_SIDE = 30000; // pixels
	const MAX_AREA = 120e6; // pixels (about 480 MB while saving)
	const BIG_AREA = 40e6;
	const VIEW_MAX = 8192; // largest on-screen canvas side
	const HISTORY_LIMIT = 60;

	const UNIT_IN = { in: 1, cm: 1 / 2.54, mm: 1 / 25.4, pt: 1 / 72 };
	const UNIT_LABEL = { px: 'px', in: 'in', cm: 'cm', mm: 'mm', pt: 'pt' };

	// [name, width, height, unit, resolution (ppi)]
	const PRESETS = {
		photo: { label: 'Photo', icon: 'fa-camera', mode: 'rgb', list: [
			['Landscape, 4 × 6', 6, 4, 'in', 300], ['Landscape, 5 × 7', 7, 5, 'in', 300], ['Landscape, 8 × 10', 10, 8, 'in', 300],
			['Portrait, 4 × 6', 4, 6, 'in', 300], ['Portrait, 5 × 7', 5, 7, 'in', 300], ['Portrait, 8 × 10', 8, 10, 'in', 300],
			['Square, 5 × 5', 5, 5, 'in', 300], ['Square, 8 × 8', 8, 8, 'in', 300]
		] },
		print: { label: 'Print', icon: 'fa-print', mode: 'cmyk', list: [
			['A4', 210, 297, 'mm', 300], ['A3', 297, 420, 'mm', 300], ['A5', 148, 210, 'mm', 300], ['Letter', 8.5, 11, 'in', 300],
			['Legal', 8.5, 14, 'in', 300], ['Tabloid', 11, 17, 'in', 300], ['Business card', 3.5, 2, 'in', 300], ['Flyer', 5.5, 8.5, 'in', 300]
		] },
		art: { label: 'Art & Illustration', icon: 'fa-paintbrush', mode: 'rgb', list: [
			['Poster', 18, 24, 'in', 300], ['Postcard', 6, 4, 'in', 300], ['Square artwork', 3000, 3000, 'px', 300], ['Comic page', 6.625, 10.25, 'in', 300],
			['Sketch', 1920, 1080, 'px', 72], ['Wallpaper 4K', 3840, 2160, 'px', 72]
		] },
		web: { label: 'Web', icon: 'fa-globe', mode: 'rgb', list: [
			['Web large', 1920, 1080, 'px', 72], ['Web common', 1366, 768, 'px', 72], ['Web medium', 1440, 900, 'px', 72], ['Web minimum', 1024, 768, 'px', 72],
			['Instagram post', 1080, 1080, 'px', 72], ['Instagram story', 1080, 1920, 'px', 72], ['Facebook cover', 820, 312, 'px', 72],
			['YouTube thumbnail', 1280, 720, 'px', 72], ['X / Twitter post', 1600, 900, 'px', 72], ['LinkedIn banner', 1584, 396, 'px', 72]
		] },
		mobile: { label: 'Mobile', icon: 'fa-mobile', mode: 'rgb', list: [
			['iPhone 15 Pro', 1179, 2556, 'px', 72], ['iPhone 15 Pro Max', 1290, 2796, 'px', 72], ['iPhone SE', 750, 1334, 'px', 72],
			['Android 1080p', 1080, 1920, 'px', 72], ['Android large', 1440, 3120, 'px', 72], ['iPad Pro 12.9"', 2048, 2732, 'px', 72],
			['iPad Air', 1640, 2360, 'px', 72], ['Apple Watch 45 mm', 396, 484, 'px', 72]
		] },
		film: { label: 'Film & Video', icon: 'fa-film', mode: 'rgb', list: [
			['HD 720p', 1280, 720, 'px', 72], ['Full HD 1080p', 1920, 1080, 'px', 72], ['UHD 4K', 3840, 2160, 'px', 72], ['DCI 4K', 4096, 2160, 'px', 72],
			['8K UHD', 7680, 4320, 'px', 72], ['NTSC DV', 720, 480, 'px', 72], ['PAL D1/DV', 720, 576, 'px', 72], ['Vertical video', 1080, 1920, 'px', 72]
		] }
	};

	const MODE_LABEL = { rgb: 'RGB Color', cmyk: 'CMYK Color', gray: 'Grayscale', bitmap: 'Bitmap' };

	const N = {
		box: $('icNew'), types: $('icTypes'), presets: $('icPresets'), name: $('icName'),
		w: $('icW'), h: $('icH'), unit: $('icUnit'), orient: Array.from(document.querySelectorAll('#icOrient button')),
		res: $('icRes'), resUnit: $('icResUnit'), mode: $('icMode'), bg: $('icBg'), bgColor: $('icBgColor'),
		info: $('icPxInfo'), create: $('icCreateBtn'), err: $('icNewErr')
	};

	// the form keeps its own size in pixels; the boxes show it in the chosen unit
	const form = { type: 'web', preset: 0, wPx: 1920, hPx: 1080, unit: 'px', ppi: 72 };

	function toPx(v, unit, ppi) { return unit === 'px' ? v : v * UNIT_IN[unit] * ppi; }
	function fromPx(px, unit, ppi) { return unit === 'px' ? px : px / ppi / UNIT_IN[unit]; }
	function fmtNum(v, unit) {
		if (unit === 'px') return String(Math.round(v));
		const d = unit === 'mm' || unit === 'pt' ? 1 : 2;
		return String(Math.round(v * Math.pow(10, d)) / Math.pow(10, d));
	}
	function shownPpi() { return N.resUnit.value === 'ppcm' ? form.ppi / 2.54 : form.ppi; }

	function syncForm() {
		N.w.value = fmtNum(fromPx(form.wPx, form.unit, form.ppi), form.unit);
		N.h.value = fmtNum(fromPx(form.hPx, form.unit, form.ppi), form.unit);
		N.unit.value = form.unit;
		N.res.value = String(Math.round(shownPpi() * 100) / 100);
		syncOrient();
		syncBgUI();
		updatePxInfo();
	}

	function syncOrient() {
		const w = Math.round(form.wPx), h = Math.round(form.hPx);
		N.orient.forEach((b) => b.classList.toggle('active', b.dataset.orient === 'landscape' ? w > h : w < h));
	}

	function syncBgUI() {
		const bitmap = N.mode.value === 'bitmap';
		const tOpt = N.bg.querySelector('option[value="transparent"]');
		tOpt.disabled = bitmap;
		if (bitmap && N.bg.value === 'transparent') N.bg.value = 'white';
		N.bgColor.classList.toggle('is-hidden', N.bg.value !== 'custom');
	}

	function updatePxInfo() {
		const w = Math.round(form.wPx), h = Math.round(form.hPx), area = w * h;
		const bytes = area * (N.mode.value === 'cmyk' ? 4 : N.mode.value === 'rgb' ? 3 : N.mode.value === 'gray' ? 1 : 1 / 8);
		let t = w.toLocaleString() + ' × ' + h.toLocaleString() + ' px';
		if (form.unit === 'px') t += ' · ' + fmtNum(w / form.ppi, 'in') + ' × ' + fmtNum(h / form.ppi, 'in') + ' in at ' + Math.round(form.ppi) + ' ppi';
		t += ' · ' + (area / 1e6).toFixed(1) + ' MP · ' + fmtBytes(bytes);
		N.info.textContent = t;
		let err = '';
		if (!(w >= 1 && h >= 1)) err = 'Width and height must be at least 1 pixel.';
		else if (w > MAX_SIDE || h > MAX_SIDE) err = 'Each side can be at most ' + MAX_SIDE.toLocaleString() + ' pixels. Lower the size or the resolution.';
		else if (area > MAX_AREA) err = 'That is ' + Math.round(area / 1e6) + ' megapixels, more than a browser can handle (' + MAX_AREA / 1e6 + ' MP). Lower the size or the resolution.';
		N.err.textContent = err || (area > BIG_AREA ? 'This is a very large document. Saving it may be slow and needs a lot of memory.' : '');
		N.err.classList.toggle('is-error', !!err);
		N.create.disabled = !!err;
	}

	function fmtBytes(b) {
		if (b < 1024 * 1024) return Math.max(1, Math.round(b / 1024)) + ' KB';
		if (b < 1024 * 1024 * 1024) return (b / 1048576).toFixed(1) + ' MB';
		return (b / 1073741824).toFixed(2) + ' GB';
	}

	function renderTypes() {
		N.types.textContent = '';
		Object.keys(PRESETS).forEach((k) => {
			const b = document.createElement('button');
			b.type = 'button';
			b.className = 'ic-type' + (k === form.type ? ' active' : '');
			b.dataset.type = k;
			b.setAttribute('role', 'tab');
			b.setAttribute('aria-selected', k === form.type ? 'true' : 'false');
			b.innerHTML = '<i class="fa-regular ' + PRESETS[k].icon + '"></i><span></span>';
			b.lastChild.textContent = PRESETS[k].label;
			N.types.appendChild(b);
		});
	}

	function renderPresets() {
		N.presets.textContent = '';
		PRESETS[form.type].list.forEach((p, i) => {
			const b = document.createElement('button');
			b.type = 'button';
			b.className = 'ic-preset' + (i === form.preset ? ' active' : '');
			b.dataset.i = i;
			const box = document.createElement('div');
			box.className = 'ic-preset-shape';
			const sh = document.createElement('span');
			const k = 44 / Math.max(p[1], p[2]);
			sh.style.width = Math.max(6, p[1] * k) + 'px';
			sh.style.height = Math.max(6, p[2] * k) + 'px';
			box.appendChild(sh);
			const nm = document.createElement('strong');
			nm.textContent = p[0];
			const sz = document.createElement('small');
			sz.textContent = fmtNum(p[1], p[3]) + ' × ' + fmtNum(p[2], p[3]) + ' ' + UNIT_LABEL[p[3]] + ' @ ' + p[4] + ' ppi';
			b.appendChild(box);
			b.appendChild(nm);
			b.appendChild(sz);
			N.presets.appendChild(b);
		});
	}

	function applyPreset(type, i) {
		const p = PRESETS[type].list[i];
		form.type = type;
		form.preset = i;
		form.unit = p[3];
		form.ppi = p[4];
		form.wPx = toPx(p[1], p[3], p[4]);
		form.hPx = toPx(p[2], p[3], p[4]);
		N.name.value = p[0].replace(/[,"]/g, '').replace(/\s+/g, ' ').trim();
		N.mode.value = PRESETS[type].mode;
		N.resUnit.value = 'ppi';
		renderPresets();
		syncForm();
	}

	function clearPresetMark() {
		form.preset = -1;
		N.presets.querySelectorAll('.ic-preset').forEach((b) => b.classList.remove('active'));
	}

	N.types.addEventListener('click', (e) => {
		const b = e.target.closest('.ic-type');
		if (!b) return;
		form.type = b.dataset.type;
		renderTypes();
		applyPreset(form.type, 0);
	});
	N.presets.addEventListener('click', (e) => {
		const b = e.target.closest('.ic-preset');
		if (b) applyPreset(form.type, parseInt(b.dataset.i, 10));
	});
	[N.w, N.h].forEach((inp) => inp.addEventListener('input', () => {
		const v = parseFloat(inp.value);
		if (!(v > 0)) { N.create.disabled = true; return; }
		const px = toPx(v, form.unit, form.ppi);
		if (inp === N.w) form.wPx = px; else form.hPx = px;
		clearPresetMark();
		syncOrient();
		updatePxInfo();
	}));
	[N.w, N.h, N.res].forEach((inp) => inp.addEventListener('change', syncForm));
	N.unit.addEventListener('change', () => { form.unit = N.unit.value; clearPresetMark(); syncForm(); });
	N.res.addEventListener('input', () => {
		const v = parseFloat(N.res.value);
		if (!(v > 0)) { N.create.disabled = true; return; }
		const ppi = N.resUnit.value === 'ppcm' ? v * 2.54 : v;
		// like Photoshop: with a print unit the printed size stays and the pixels change
		if (form.unit !== 'px') {
			form.wPx = form.wPx / form.ppi * ppi;
			form.hPx = form.hPx / form.ppi * ppi;
		}
		form.ppi = ppi;
		clearPresetMark();
		updatePxInfo();
	});
	N.resUnit.addEventListener('change', syncForm);
	N.orient.forEach((b) => b.addEventListener('click', () => {
		const land = b.dataset.orient === 'landscape';
		if (Math.round(form.wPx) !== Math.round(form.hPx) && land !== (form.wPx > form.hPx)) {
			const t = form.wPx; form.wPx = form.hPx; form.hPx = t;
			syncForm();
		}
	}));
	N.mode.addEventListener('change', () => { syncBgUI(); updatePxInfo(); });
	N.bg.addEventListener('change', syncBgUI);
	N.create.addEventListener('click', createDocument);
	N.name.addEventListener('keydown', (e) => { if (e.key === 'Enter') createDocument(); });

	// ======================================================================
	//  Workspace
	// ======================================================================

	const workspace = $('edWorkspace');
	const wrap = $('icWrap');
	const view = $('edCanvas');
	const vctx = view.getContext('2d');
	const errBox = $('edErr');
	const undoBtn = $('edUndoBtn');
	const redoBtn = $('edRedoBtn');
	const addImageInput = $('edAddImageInput');
	const layerPanel = $('edLayerPanel');
	const textProps = $('edTextProps');
	const emptyHint = $('edEmptyHint');
	const docPanel = $('icDocPanel');
	const shapePanel = $('icShapePanel');
	const brushPanel = $('icBrushPanel');
	const zoomLabel = $('icZoomLabel');
	const infoDoc = $('icInfoDoc');
	const infoCursor = $('icInfoCursor');
	const fmtSel = $('edFormat');

	const T = {
		value: $('edTextValue'), size: $('edFontSize'), color: $('edTextColor'),
		bold: $('edBold'), italic: $('edItalic'), align: $('edAlign'),
		strokeColor: $('edStrokeColor'), strokeWidth: $('edStrokeWidth'), strokeVal: $('edStrokeVal')
	};
	const Lp = {
		title: $('edLayerTitle'), opacity: $('edOpacity'), opacityVal: $('edOpacityVal'),
		rotRow: $('icRotRow'), rotation: $('edRotation'), rotationVal: $('edRotationVal')
	};
	const D = {
		bgColorBtn: $('icDocBgColorBtn'), bgNoneBtn: $('icDocBgNoneBtn'), bgColor: $('icDocBg'),
		mode: $('icDocMode'), modeNote: $('icModeNote'), info: $('icDocInfo')
	};
	const SH = {
		title: $('icShapeTitle'), fillRow: $('icFillRow'), fill: $('icFill'), noFill: $('icNoFill'),
		strokeLabel: $('icStrokeLabel'), stroke: $('icStroke'), sw: $('icStrokeW'), swVal: $('icStrokeWVal'),
		dash: $('icDash'), radiusRow: $('icRadiusRow'), radius: $('icRadius'), radiusVal: $('icRadiusVal')
	};
	const BR = { color: $('icBrushColor'), size: $('icBrushSize'), sizeVal: $('icBrushSizeVal') };

	const measureCtx = document.createElement('canvas').getContext('2d');

	const state = {
		has: false,
		doc: null, // { name, w, h, ppi, mode, bg: { type, color } }
		tool: 'move',
		objects: [],
		selectedId: null,
		nextId: 1,
		history: [],
		hIndex: -1,
		savedIndex: 0,
		drag: null,
		draft: null,
		guides: null,
		zoom: 1,
		vs: 1, // canvas pixels per document pixel
		styles: {
			rect: { fill: '#FF6224', noFill: false, stroke: '#3B4051', sw: 0, dash: false, radius: 0 },
			ellipse: { fill: '#3B82F6', noFill: false, stroke: '#3B4051', sw: 0, dash: false },
			line: { stroke: '#3B4051', sw: 8, dash: false },
			brush: { color: '#111111', width: 12 }
		}
	};

	const SHAPES = new Set(['rect', 'ellipse', 'line']);
	let rafId = 0;

	function showError(msg) { errBox.textContent = msg; errBox.classList.add('show'); }
	function clearError() { errBox.classList.remove('show'); errBox.textContent = ''; }
	function requestRender() {
		if (rafId) return;
		rafId = requestAnimationFrame(() => { rafId = 0; render(); });
	}
	function loadImageEl(src) {
		return new Promise((resolve, reject) => {
			const img = new Image();
			img.onload = () => resolve(img);
			img.onerror = () => reject(new Error('Could not load image'));
			img.src = src;
		});
	}

	// document pixels per screen pixel, for handle sizes and hit tolerance
	function pxScale() { return 1 / state.zoom; }

	// ---------- text (same model as the Image Editor) ----------

	function fontString(o) {
		const f = fontRecord(o.fontName);
		return (o.italic ? 'italic ' : '') + weightFor(f, o.bold) + ' ' + o.size + 'px ' + fontStackFor(f);
	}

	function layoutText(o) {
		measureCtx.font = fontString(o);
		const lines = o.text.split('\n');
		const lh = o.size * 1.2;
		let maxW = 0;
		for (const l of lines) maxW = Math.max(maxW, measureCtx.measureText(l || ' ').width);
		const pad = o.strokeWidth + 2;
		o.lines = lines; o.lh = lh; o.pad = pad;
		o.w = Math.max(12, maxW + pad * 2);
		o.h = Math.max(12, lines.length * lh + pad * 2);
	}

	// keeps the edge that matches the alignment in place while the box grows
	function relayoutKeep(o) {
		const k = o.align === 'center' ? 0.5 : (o.align === 'right' ? 1 : 0);
		const a = localToDoc(o, -o.w / 2 + o.w * k, -o.h / 2);
		layoutText(o);
		const lx = -o.w / 2 + o.w * k, ly = -o.h / 2, t = (o.rot || 0) * Math.PI / 180;
		o.x = a.x - (lx * Math.cos(t) - ly * Math.sin(t));
		o.y = a.y - (lx * Math.sin(t) + ly * Math.cos(t));
	}

	function drawTextBody(ctx, o) {
		ctx.font = fontString(o);
		ctx.textBaseline = 'middle';
		ctx.textAlign = o.align;
		ctx.lineJoin = 'round';
		ctx.miterLimit = 2;
		const x = o.align === 'left' ? -o.w / 2 + o.pad : (o.align === 'right' ? o.w / 2 - o.pad : 0);
		o.lines.forEach((line, i) => {
			const y = -o.h / 2 + o.pad + o.lh * (i + 0.5);
			if (o.strokeWidth > 0) {
				ctx.lineWidth = o.strokeWidth * 2;
				ctx.strokeStyle = o.strokeColor;
				ctx.strokeText(line, x, y);
			}
			ctx.fillStyle = o.color;
			ctx.fillText(line, x, y);
		});
	}

	// ---------- drawing ----------

	function dashFor(o) { return o.dash && o.sw > 0 ? [o.sw * 3, o.sw * 2] : []; }

	function roundRectPath(ctx, x, y, w, h, r) {
		r = Math.max(0, Math.min(r, w / 2, h / 2));
		ctx.beginPath();
		if (!r) { ctx.rect(x, y, w, h); return; }
		ctx.moveTo(x + r, y);
		ctx.arcTo(x + w, y, x + w, y + h, r);
		ctx.arcTo(x + w, y + h, x, y + h, r);
		ctx.arcTo(x, y + h, x, y, r);
		ctx.arcTo(x, y, x + w, y, r);
		ctx.closePath();
	}

	function drawObject(ctx, o) {
		ctx.save();
		ctx.globalAlpha = o.opacity == null ? 1 : o.opacity;
		if (o.type === 'draw') {
			ctx.strokeStyle = ctx.fillStyle = o.color;
			ctx.lineWidth = o.width;
			ctx.lineCap = ctx.lineJoin = 'round';
			if (o.points.length === 1) {
				ctx.beginPath();
				ctx.arc(o.points[0][0], o.points[0][1], o.width / 2, 0, Math.PI * 2);
				ctx.fill();
			} else {
				ctx.beginPath();
				ctx.moveTo(o.points[0][0], o.points[0][1]);
				for (let i = 1; i < o.points.length; i++) ctx.lineTo(o.points[i][0], o.points[i][1]);
				ctx.stroke();
			}
			ctx.restore();
			return;
		}
		ctx.translate(o.x, o.y);
		ctx.rotate((o.rot || 0) * Math.PI / 180);
		if (o.type === 'image') ctx.drawImage(o.img, -o.w / 2, -o.h / 2, o.w, o.h);
		else if (o.type === 'text') drawTextBody(ctx, o);
		else if (o.type === 'rect' || o.type === 'ellipse') {
			if (o.type === 'rect') roundRectPath(ctx, -o.w / 2, -o.h / 2, o.w, o.h, o.radius || 0);
			else { ctx.beginPath(); ctx.ellipse(0, 0, o.w / 2, o.h / 2, 0, 0, Math.PI * 2); }
			if (!o.noFill) { ctx.fillStyle = o.fill; ctx.fill(); }
			if (o.sw > 0) {
				ctx.strokeStyle = o.stroke;
				ctx.lineWidth = o.sw;
				ctx.setLineDash(dashFor(o));
				ctx.stroke();
			}
		} else if (o.type === 'line') {
			ctx.strokeStyle = o.stroke;
			ctx.lineWidth = o.sw;
			ctx.lineCap = 'round';
			ctx.setLineDash(dashFor(o));
			ctx.beginPath();
			ctx.moveTo(-o.w / 2, 0);
			ctx.lineTo(o.w / 2, 0);
			ctx.stroke();
		}
		ctx.restore();
	}

	function drawScene(ctx) {
		const d = state.doc;
		if (d.bg.type === 'color') {
			ctx.save();
			ctx.fillStyle = d.bg.color;
			ctx.fillRect(0, 0, d.w, d.h);
			ctx.restore();
		}
		for (const o of state.objects) drawObject(ctx, o);
	}

	function objBounds(o) {
		let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
		for (const p of o.points) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
		const r = o.width / 2;
		return [x0 - r, y0 - r, x1 + r, y1 + r];
	}

	function drawSelection(ctx, o) {
		const s = pxScale(), hs = HANDLE * s;
		ctx.save();
		ctx.lineWidth = 1.5 * s;
		ctx.strokeStyle = '#FF6224';
		ctx.setLineDash([6 * s, 4 * s]);
		const handle = (x, y) => {
			ctx.fillStyle = '#FFFFFF';
			ctx.fillRect(x - hs / 2, y - hs / 2, hs, hs);
			ctx.strokeRect(x - hs / 2, y - hs / 2, hs, hs);
		};
		if (o.type === 'draw') {
			const b = objBounds(o);
			ctx.strokeRect(b[0], b[1], b[2] - b[0], b[3] - b[1]);
		} else if (o.type === 'line') {
			ctx.translate(o.x, o.y);
			ctx.rotate(o.rot * Math.PI / 180);
			const t = o.sw / 2 + 5 * s;
			ctx.strokeRect(-o.w / 2, -t, o.w, t * 2);
			ctx.setLineDash([]);
			handle(-o.w / 2, 0);
			handle(o.w / 2, 0);
		} else {
			ctx.translate(o.x, o.y);
			ctx.rotate((o.rot || 0) * Math.PI / 180);
			ctx.strokeRect(-o.w / 2, -o.h / 2, o.w, o.h);
			ctx.setLineDash([]);
			for (const c of CORNERS) handle(c[0] * o.w / 2, c[1] * o.h / 2);
		}
		ctx.restore();
	}

	function drawGuides(ctx) {
		const g = state.guides, d = state.doc;
		if (!g || (!g.v && !g.h)) return;
		const s = pxScale();
		ctx.save();
		ctx.strokeStyle = '#FF6224';
		ctx.lineWidth = s;
		ctx.setLineDash([5 * s, 4 * s]);
		ctx.beginPath();
		if (g.v) { ctx.moveTo(d.w / 2, 0); ctx.lineTo(d.w / 2, d.h); }
		if (g.h) { ctx.moveTo(0, d.h / 2); ctx.lineTo(d.w, d.h / 2); }
		ctx.stroke();
		ctx.restore();
	}

	function render() {
		if (!state.has) return;
		vctx.setTransform(1, 0, 0, 1, 0, 0);
		vctx.clearRect(0, 0, view.width, view.height);
		vctx.setTransform(state.vs, 0, 0, state.vs, 0, 0);
		drawScene(vctx);
		if (state.draft) drawDraft(vctx, state.draft);
		drawGuides(vctx);
		const sel = getSelected();
		if (sel) drawSelection(vctx, sel);
	}

	// ---------- zoom ----------

	function fitZoom() {
		const d = state.doc;
		const aw = Math.max(100, wrap.clientWidth - 32), ah = Math.max(100, wrap.clientHeight - 32);
		return Math.min(1, aw / d.w, ah / d.h);
	}

	function setZoom(z) {
		const d = state.doc;
		state.zoom = clamp(z, 0.01, 32);
		const dpr = window.devicePixelRatio || 1;
		state.vs = Math.min(state.zoom * dpr, VIEW_MAX / Math.max(d.w, d.h));
		view.width = Math.max(1, Math.round(d.w * state.vs));
		view.height = Math.max(1, Math.round(d.h * state.vs));
		view.style.width = (d.w * state.zoom) + 'px';
		view.style.height = (d.h * state.zoom) + 'px';
		zoomLabel.textContent = (state.zoom >= 0.1 ? Math.round(state.zoom * 100) : Math.round(state.zoom * 1000) / 10) + '%';
		render();
	}

	function zoomStep(dir) {
		const steps = [0.02, 0.05, 0.0833, 0.125, 0.1667, 0.25, 0.3333, 0.5, 0.6667, 1, 1.5, 2, 3, 4, 6, 8, 12, 16, 32];
		const z = state.zoom;
		const next = dir > 0 ? steps.find((s) => s > z + 1e-4) : steps.slice().reverse().find((s) => s < z - 1e-4);
		if (next) setZoom(next);
	}

	// ---------- colour mode preview ----------

	function applyModeView() {
		const m = state.doc.mode;
		view.style.filter = m === 'gray' ? 'url(#icGrayFilter)' : (m === 'bitmap' ? 'url(#icBitmapFilter)' : '');
	}

	// ---------- history ----------

	function cloneObj(o) {
		const c = Object.assign({}, o);
		if (o.points) c.points = o.points.map((p) => p.slice());
		if (o.lines) c.lines = o.lines.slice();
		return c;
	}
	function snapshot() {
		return { objects: state.objects.map(cloneObj), sel: state.selectedId, bg: Object.assign({}, state.doc.bg), mode: state.doc.mode };
	}
	function pushHistory() {
		state.history.length = state.hIndex + 1;
		state.history.push(snapshot());
		if (state.history.length > HISTORY_LIMIT) { state.history.shift(); state.savedIndex--; }
		state.hIndex = state.history.length - 1;
		updateUndoButtons();
	}
	function restore(e) {
		state.objects = e.objects.map(cloneObj);
		state.objects.forEach((o) => { if (o.type === 'text') layoutText(o); });
		state.doc.bg = Object.assign({}, e.bg);
		state.doc.mode = e.mode;
		state.selectedId = state.objects.some((o) => o.id === e.sel) ? e.sel : null;
		state.drag = null;
		state.draft = null;
		applyModeView();
		updateUndoButtons();
		updateInfo();
		syncPanel();
		requestRender();
	}
	function undo() { if (state.hIndex > 0) { state.hIndex--; restore(state.history[state.hIndex]); } }
	function redo() { if (state.hIndex < state.history.length - 1) { state.hIndex++; restore(state.history[state.hIndex]); } }
	function updateUndoButtons() {
		undoBtn.disabled = state.hIndex <= 0;
		redoBtn.disabled = state.hIndex >= state.history.length - 1;
	}
	function isDirty() { return state.has && state.hIndex !== state.savedIndex; }

	// ---------- objects ----------

	function getSelected() { return state.objects.find((o) => o.id === state.selectedId) || null; }
	function select(id) { state.selectedId = id; syncPanel(); requestRender(); }
	function addObject(o) {
		o.id = state.nextId++;
		state.objects.push(o);
		state.selectedId = o.id;
		pushHistory();
		syncPanel();
		requestRender();
	}

	function addText() {
		if (!state.has) return;
		setTool('move');
		const d = state.doc;
		const size = Math.max(12, Math.round(Math.min(d.w, d.h) * 0.08));
		const o = {
			type: 'text', text: 'Your text', fontName: 'Inter', size: size,
			color: d.bg.type === 'color' && luma(d.bg.color) < 110 ? '#FFFFFF' : '#111111',
			bold: true, italic: false, align: 'center', strokeColor: '#000000', strokeWidth: 0,
			x: d.w / 2, y: d.h / 2, rot: 0, opacity: 1
		};
		layoutText(o);
		addObject(o);
		ensureFont(o).then(() => { layoutText(o); requestRender(); });
		setTimeout(() => { T.value.focus(); T.value.select(); }, 0);
	}

	async function addImageFile(file) {
		if (!state.has) return;
		if (!file || !/^image\//.test(file.type)) { showError('That is not an image file.'); return; }
		try {
			clearError();
			const url = URL.createObjectURL(file);
			const img = await loadImageEl(url);
			setTool('move');
			const d = state.doc, iw = img.naturalWidth || 400, ih = img.naturalHeight || 400;
			const k = Math.min(1, (d.w * 0.6) / iw, (d.h * 0.6) / ih);
			addObject({
				type: 'image', img: img, name: file.name,
				w: Math.max(8, iw * k), h: Math.max(8, ih * k),
				x: d.w / 2, y: d.h / 2, rot: 0, opacity: 1
			});
		} catch (e) {
			showError('Could not add that image.');
		}
	}

	function duplicateSelected() {
		const o = getSelected();
		if (!o) return;
		const c = cloneObj(o), off = Math.max(8, Math.round(Math.min(state.doc.w, state.doc.h) * 0.02));
		if (c.points) c.points = c.points.map((p) => [p[0] + off, p[1] + off]);
		else { c.x += off; c.y += off; }
		addObject(c);
	}
	function deleteSelected() {
		const o = getSelected();
		if (!o) return;
		state.objects = state.objects.filter((x) => x.id !== o.id);
		state.selectedId = null;
		pushHistory();
		syncPanel();
		requestRender();
	}
	function reorderSelected(dir) {
		const o = getSelected();
		if (!o) return;
		const i = state.objects.indexOf(o), j = i + dir;
		if (j < 0 || j >= state.objects.length) return;
		state.objects.splice(i, 1);
		state.objects.splice(j, 0, o);
		pushHistory();
		requestRender();
	}
	function centerSelected(axis) {
		const o = getSelected(), d = state.doc;
		if (!o) return;
		if (o.points) {
			const b = objBounds(o);
			const dx = axis === 'x' ? d.w / 2 - (b[0] + b[2]) / 2 : 0, dy = axis === 'y' ? d.h / 2 - (b[1] + b[3]) / 2 : 0;
			o.points = o.points.map((p) => [p[0] + dx, p[1] + dy]);
		} else if (axis === 'x') o.x = d.w / 2;
		else o.y = d.h / 2;
		pushHistory();
		requestRender();
	}

	// ---------- geometry ----------

	const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

	function localToDoc(o, lx, ly) {
		const t = (o.rot || 0) * Math.PI / 180;
		return { x: o.x + lx * Math.cos(t) - ly * Math.sin(t), y: o.y + lx * Math.sin(t) + ly * Math.cos(t) };
	}
	function toLocal(o, p) {
		const dx = p.x - o.x, dy = p.y - o.y, a = -(o.rot || 0) * Math.PI / 180;
		return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a) };
	}
	function distToSegment(p, a, b) {
		const dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy;
		let t = len ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / len : 0;
		t = clamp(t, 0, 1);
		return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
	}
	function lineGeom(a, b) {
		const dx = b.x - a.x, dy = b.y - a.y;
		return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, w: Math.max(1, Math.hypot(dx, dy)), rot: Math.atan2(dy, dx) * 180 / Math.PI };
	}

	function hitOne(o, p) {
		const tol = 4 * pxScale();
		if (o.type === 'line') return distToSegment(p, localToDoc(o, -o.w / 2, 0), localToDoc(o, o.w / 2, 0)) <= o.sw / 2 + tol;
		if (o.type === 'draw') {
			const r = o.width / 2 + tol;
			if (o.points.length === 1) return Math.hypot(p.x - o.points[0][0], p.y - o.points[0][1]) <= r;
			for (let i = 1; i < o.points.length; i++) {
				const a = { x: o.points[i - 1][0], y: o.points[i - 1][1] }, b = { x: o.points[i][0], y: o.points[i][1] };
				if (distToSegment(p, a, b) <= r) return true;
			}
			return false;
		}
		const l = toLocal(o, p);
		return Math.abs(l.x) <= o.w / 2 + tol && Math.abs(l.y) <= o.h / 2 + tol;
	}
	function hitObject(p) {
		for (let i = state.objects.length - 1; i >= 0; i--) if (hitOne(state.objects[i], p)) return state.objects[i];
		return null;
	}
	function hitHandle(o, p) {
		if (o.type === 'draw') return -1;
		const l = toLocal(o, p), tol = HANDLE * pxScale();
		if (o.type === 'line') {
			if (Math.abs(l.x + o.w / 2) <= tol && Math.abs(l.y) <= tol) return 0;
			if (Math.abs(l.x - o.w / 2) <= tol && Math.abs(l.y) <= tol) return 2;
			return -1;
		}
		for (let i = 0; i < 4; i++) {
			if (Math.abs(l.x - CORNERS[i][0] * o.w / 2) <= tol && Math.abs(l.y - CORNERS[i][1] * o.h / 2) <= tol) return i;
		}
		return -1;
	}

	function toDocPoint(e) {
		const r = view.getBoundingClientRect(), d = state.doc;
		return { x: (e.clientX - r.left) * d.w / r.width, y: (e.clientY - r.top) * d.h / r.height };
	}

	function snapAngle(a, p) {
		const len = Math.hypot(p.x - a.x, p.y - a.y), t = Math.round(Math.atan2(p.y - a.y, p.x - a.x) / (Math.PI / 12)) * (Math.PI / 12);
		return { x: a.x + Math.cos(t) * len, y: a.y + Math.sin(t) * len };
	}

	function draftObject(dr) {
		if (dr.type === 'line') {
			const st = state.styles.line;
			return Object.assign({ type: 'line', stroke: st.stroke, sw: st.sw, dash: st.dash, h: Math.max(st.sw, 1), opacity: 1 }, lineGeom(dr.a, dr.b));
		}
		const w = Math.abs(dr.b.x - dr.a.x), h = Math.abs(dr.b.y - dr.a.y);
		return Object.assign({ type: dr.type, x: Math.min(dr.a.x, dr.b.x) + w / 2, y: Math.min(dr.a.y, dr.b.y) + h / 2, w: w, h: h, rot: 0, opacity: 1 }, state.styles[dr.type]);
	}

	function drawDraft(ctx, dr) {
		if (dr.type === 'draw') { drawObject(ctx, { type: 'draw', points: dr.points, color: dr.color, width: dr.width, opacity: 1 }); return; }
		drawObject(ctx, draftObject(dr));
	}

	// ---------- pointer ----------

	view.addEventListener('pointerdown', (e) => {
		if (!state.has) return;
		try { view.setPointerCapture(e.pointerId); } catch (x) { }
		const p = toDocPoint(e), tool = state.tool;
		if (tool === 'rect' || tool === 'ellipse' || tool === 'line') {
			state.draft = { type: tool, a: p, b: p };
			return;
		}
		if (tool === 'brush') {
			state.draft = { type: 'draw', points: [[p.x, p.y]], color: state.styles.brush.color, width: state.styles.brush.width };
			requestRender();
			return;
		}
		const sel = getSelected();
		if (sel) {
			const h = hitHandle(sel, p);
			if (h >= 0) {
				const l = toLocal(sel, p), c = CORNERS[h];
				state.drag = {
					mode: 'resize', o: sel, handle: h, changed: false,
					d0: Math.max(1, Math.hypot(l.x, l.y)), size0: sel.size, w0: sel.w, h0: sel.h,
					fixed: sel.type === 'line' ? localToDoc(sel, -c[0] * sel.w / 2, 0) : localToDoc(sel, -c[0] * sel.w / 2, -c[1] * sel.h / 2)
				};
				return;
			}
		}
		const hit = hitObject(p);
		if (hit) {
			select(hit.id);
			state.drag = { mode: 'move', o: hit, start: p, x0: hit.x, y0: hit.y, pts0: hit.points ? hit.points.map((q) => q.slice()) : null, changed: false };
		} else if (state.selectedId !== null) select(null);
	});

	view.addEventListener('pointermove', (e) => {
		if (!state.has) return;
		let p = toDocPoint(e);
		const dr = state.draft, d = state.drag, doc = state.doc;
		if (dr) {
			if (dr.type === 'draw') {
				const last = dr.points[dr.points.length - 1];
				if (Math.hypot(p.x - last[0], p.y - last[1]) >= 0.75 * pxScale()) dr.points.push([p.x, p.y]);
			} else {
				if (e.shiftKey) {
					if (dr.type === 'line') p = snapAngle(dr.a, p);
					else {
						const dx = p.x - dr.a.x, dy = p.y - dr.a.y, m = Math.max(Math.abs(dx), Math.abs(dy));
						p = { x: dr.a.x + (dx < 0 ? -m : m), y: dr.a.y + (dy < 0 ? -m : m) };
					}
				}
				dr.b = p;
			}
			requestRender();
			showCursorInfo(p);
			return;
		}
		if (d) {
			d.changed = true;
			const o = d.o;
			if (d.mode === 'move') {
				const dx = p.x - d.start.x, dy = p.y - d.start.y;
				if (d.pts0) o.points = d.pts0.map((q) => [q[0] + dx, q[1] + dy]);
				else {
					let nx = d.x0 + dx, ny = d.y0 + dy;
					const tol = 6 * pxScale();
					state.guides = { v: false, h: false };
					if (!e.altKey && Math.abs(nx - doc.w / 2) < tol) { nx = doc.w / 2; state.guides.v = true; }
					if (!e.altKey && Math.abs(ny - doc.h / 2) < tol) { ny = doc.h / 2; state.guides.h = true; }
					o.x = nx; o.y = ny;
				}
			} else if (o.type === 'line') {
				if (e.shiftKey) p = snapAngle(d.fixed, p);
				Object.assign(o, d.handle === 0 ? lineGeom(p, d.fixed) : lineGeom(d.fixed, p));
				Lp.rotation.value = Math.round(o.rot);
				Lp.rotationVal.textContent = Math.round(o.rot) + '°';
			} else if (o.type === 'rect' || o.type === 'ellipse') {
				const t = -(o.rot || 0) * Math.PI / 180, vx = p.x - d.fixed.x, vy = p.y - d.fixed.y;
				const lx = vx * Math.cos(t) - vy * Math.sin(t), ly = vx * Math.sin(t) + vy * Math.cos(t);
				let w = Math.abs(lx), h = Math.abs(ly);
				if (e.shiftKey) w = h = Math.max(w, h);
				o.w = Math.max(2, w); o.h = Math.max(2, h);
				const hx = (lx < 0 ? -1 : 1) * o.w / 2, hy = (ly < 0 ? -1 : 1) * o.h / 2, r = -t;
				o.x = d.fixed.x + hx * Math.cos(r) - hy * Math.sin(r);
				o.y = d.fixed.y + hx * Math.sin(r) + hy * Math.cos(r);
			} else {
				const l = toLocal(o, p), k = clamp(Math.hypot(l.x, l.y) / d.d0, 0.02, 60);
				if (o.type === 'text') {
					o.size = clamp(Math.round(d.size0 * k), 4, 5000);
					layoutText(o);
					T.size.value = o.size;
				} else { o.w = Math.max(2, d.w0 * k); o.h = Math.max(2, d.h0 * k); }
			}
			requestRender();
			showCursorInfo(p);
			return;
		}
		if (state.tool === 'move') {
			const sel = getSelected();
			const over = hitObject(p) || (sel && hitHandle(sel, p) >= 0);
			view.classList.toggle('cursor-move', !!over);
			view.classList.toggle('cursor-default', !over);
		}
		showCursorInfo(p);
	});

	function endPointer() {
		const dr = state.draft;
		if (dr) {
			state.draft = null;
			if (dr.type === 'draw') {
				addObject({ type: 'draw', points: dr.points, color: dr.color, width: dr.width, opacity: 1 });
				state.selectedId = null;
				syncPanel();
			} else {
				const o = draftObject(dr), min = 3 * pxScale();
				if (dr.type === 'line' ? o.w >= min : (o.w >= min && o.h >= min)) {
					addObject(o);
					setTool('move');
					select(o.id);
				}
			}
			requestRender();
		}
		if (state.drag) {
			if (state.drag.changed) pushHistory();
			state.drag = null;
			if (state.guides) { state.guides = null; requestRender(); }
		}
	}
	view.addEventListener('pointerup', endPointer);
	view.addEventListener('pointercancel', endPointer);
	view.addEventListener('pointerleave', () => { infoCursor.textContent = ''; });
	view.addEventListener('dblclick', (e) => {
		if (state.tool !== 'move') return;
		const o = hitObject(toDocPoint(e));
		if (o && o.type === 'text') { select(o.id); T.value.focus(); T.value.select(); }
	});

	wrap.addEventListener('wheel', (e) => {
		if (!state.has || !(e.ctrlKey || e.metaKey)) return;
		e.preventDefault();
		zoomStep(e.deltaY < 0 ? 1 : -1);
	}, { passive: false });

	// ---------- the info bar under the canvas ----------

	function luma(hex) {
		const n = parseInt(hex.slice(1), 16);
		return 0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255);
	}

	function rgbToCmyk(r, g, b) {
		const k = 1 - Math.max(r, g, b) / 255;
		if (k >= 1) return [0, 0, 0, 1];
		return [(1 - r / 255 - k) / (1 - k), (1 - g / 255 - k) / (1 - k), (1 - b / 255 - k) / (1 - k), k];
	}

	function colorText(r, g, b, a) {
		if (a < 3) return 'Transparent';
		const m = state.doc.mode, L = 0.299 * r + 0.587 * g + 0.114 * b;
		if (m === 'gray') return 'K ' + Math.round((1 - L / 255) * 100) + '%';
		if (m === 'bitmap') return L >= 128 ? 'White' : 'Black';
		if (m === 'cmyk') { const c = rgbToCmyk(r, g, b); return 'C ' + Math.round(c[0] * 100) + '%  M ' + Math.round(c[1] * 100) + '%  Y ' + Math.round(c[2] * 100) + '%  K ' + Math.round(c[3] * 100) + '%'; }
		return 'R ' + r + '  G ' + g + '  B ' + b;
	}

	function unitPos(px) {
		const d = state.doc, u = d.unit;
		return u === 'px' ? Math.round(px) + ' px' : fmtNum(px / d.ppi / UNIT_IN[u], u) + ' ' + u;
	}

	function showCursorInfo(p) {
		const d = state.doc;
		if (p.x < 0 || p.y < 0 || p.x >= d.w || p.y >= d.h) { infoCursor.textContent = ''; return; }
		let col = '';
		try {
			const px = vctx.getImageData(Math.floor(p.x * state.vs), Math.floor(p.y * state.vs), 1, 1).data;
			col = ' · ' + colorText(px[0], px[1], px[2], px[3]);
		} catch (x) { }
		infoCursor.textContent = 'X ' + unitPos(p.x) + '  Y ' + unitPos(p.y) + col;
	}

	function updateInfo() {
		const d = state.doc;
		let t = d.w.toLocaleString() + ' × ' + d.h.toLocaleString() + ' px';
		if (d.unit !== 'px') t = fmtNum(d.w / d.ppi / UNIT_IN[d.unit], d.unit) + ' × ' + fmtNum(d.h / d.ppi / UNIT_IN[d.unit], d.unit) + ' ' + d.unit + ' (' + t + ')';
		t += ' · ' + Math.round(d.ppi * 100) / 100 + ' ppi · ' + MODE_LABEL[d.mode];
		infoDoc.textContent = t;
		D.info.textContent = t;
	}

	// ---------- tools and panels ----------

	const HINTS = {
		move: 'Click anything on the canvas to move, resize or edit it. Add <b>Text</b> or an <b>Image</b>, or pick a shape or the brush above.',
		rect: 'Drag on the canvas to draw a rectangle. Hold <b>Shift</b> for a square.',
		ellipse: 'Drag on the canvas to draw an ellipse. Hold <b>Shift</b> for a circle.',
		line: 'Drag on the canvas to draw a line. Hold <b>Shift</b> to keep it straight.',
		brush: 'Drag on the canvas to paint freehand.'
	};

	function setTool(tool) {
		state.tool = tool;
		state.draft = null;
		document.querySelectorAll('#icTools .mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.tool === tool));
		if (tool !== 'move') state.selectedId = null;
		view.classList.toggle('cursor-cross', tool !== 'move');
		view.classList.toggle('cursor-default', tool === 'move');
		view.classList.remove('cursor-move');
		syncPanel();
		requestRender();
	}

	const TYPE_TITLE = { text: 'Text layer', image: 'Image layer', rect: 'Rectangle', ellipse: 'Ellipse', line: 'Line', draw: 'Brush stroke' };

	function show(el, on) { el.classList.toggle('is-hidden', !on); }

	function syncPanel() {
		const sel = getSelected(), tool = state.tool;
		const shapeT = sel ? (SHAPES.has(sel.type) ? sel.type : null) : (SHAPES.has(tool) ? tool : null);
		const brushy = sel ? sel.type === 'draw' : tool === 'brush';
		show(emptyHint, !sel);
		emptyHint.innerHTML = HINTS[tool] || HINTS.move;
		show(docPanel, !sel && tool === 'move');
		show(shapePanel, !!shapeT);
		show(brushPanel, brushy);
		show(layerPanel, !!sel);
		show(textProps, !!(sel && sel.type === 'text'));
		closeFontPicker();
		if (!sel && tool === 'move') syncDocPanel();
		if (shapeT) {
			const src = sel || state.styles[shapeT], isLine = shapeT === 'line';
			SH.title.textContent = TYPE_TITLE[shapeT];
			show(SH.fillRow, !isLine);
			show(SH.radiusRow, shapeT === 'rect');
			if (!isLine) { SH.fill.value = src.fill; SH.noFill.checked = !!src.noFill; }
			if (shapeT === 'rect') { SH.radius.value = src.radius || 0; SH.radiusVal.textContent = src.radius || 0; }
			SH.strokeLabel.textContent = isLine ? 'Color' : 'Outline';
			SH.stroke.value = src.stroke;
			SH.sw.min = isLine ? 1 : 0;
			SH.sw.max = Math.max(50, Math.round(Math.min(state.doc.w, state.doc.h) / 20));
			SH.sw.value = src.sw;
			SH.swVal.textContent = src.sw;
			SH.dash.checked = !!src.dash;
		}
		if (brushy) {
			const src = sel ? { color: sel.color, width: sel.width } : state.styles.brush;
			BR.color.value = src.color;
			BR.size.max = Math.max(100, Math.round(Math.min(state.doc.w, state.doc.h) / 10));
			BR.size.value = src.width;
			BR.sizeVal.textContent = src.width;
		}
		if (!sel) return;
		Lp.title.textContent = TYPE_TITLE[sel.type];
		const op = Math.round((sel.opacity == null ? 1 : sel.opacity) * 100);
		Lp.opacity.value = op;
		Lp.opacityVal.textContent = op + '%';
		show(Lp.rotRow, sel.type !== 'draw');
		Lp.rotation.value = Math.round(sel.rot || 0);
		Lp.rotationVal.textContent = Math.round(sel.rot || 0) + '°';
		if (sel.type === 'text') {
			T.value.value = sel.text;
			setFontButton(sel.fontName);
			T.size.value = sel.size;
			T.color.value = sel.color;
			T.align.value = sel.align;
			T.strokeColor.value = sel.strokeColor;
			T.strokeWidth.value = sel.strokeWidth;
			T.strokeVal.textContent = sel.strokeWidth;
			T.bold.classList.toggle('is-active', sel.bold);
			T.italic.classList.toggle('is-active', sel.italic);
		}
	}

	const MODE_NOTES = {
		rgb: 'For screens. Every download format keeps full colour.',
		cmyk: 'For print. Choose <b>TIFF</b> when you download to get a CMYK file (no colour profile). PNG, JPEG and WEBP are always saved as RGB.',
		gray: 'Shades of gray only. <b>TIFF</b> saves a true 8-bit grayscale file; the other formats look the same but are stored as RGB.',
		bitmap: 'Pure black and white, 50% threshold. <b>TIFF</b> saves a true 1-bit file. Bitmap images have no transparency.'
	};

	function syncDocPanel() {
		const d = state.doc;
		D.bgColorBtn.classList.toggle('is-active', d.bg.type === 'color');
		D.bgNoneBtn.classList.toggle('is-active', d.bg.type === 'transparent');
		D.bgNoneBtn.disabled = d.mode === 'bitmap';
		D.bgColor.value = d.bg.color;
		D.mode.value = d.mode;
		D.modeNote.innerHTML = MODE_NOTES[d.mode];
		updateInfo();
	}

	D.bgColorBtn.addEventListener('click', () => { state.doc.bg.type = 'color'; syncDocPanel(); requestRender(); pushHistory(); });
	D.bgNoneBtn.addEventListener('click', () => { state.doc.bg.type = 'transparent'; syncDocPanel(); requestRender(); pushHistory(); });
	D.bgColor.addEventListener('input', () => { state.doc.bg.type = 'color'; state.doc.bg.color = D.bgColor.value; syncDocPanel(); requestRender(); });
	D.bgColor.addEventListener('change', () => pushHistory());
	D.mode.addEventListener('change', () => {
		const d = state.doc;
		d.mode = D.mode.value;
		if (d.mode === 'bitmap' && d.bg.type === 'transparent') { d.bg.type = 'color'; d.bg.color = '#ffffff'; }
		applyModeView();
		suggestFormat();
		syncDocPanel();
		pushHistory();
		requestRender();
	});

	function onText(fn) {
		return () => {
			const o = getSelected();
			if (!o || o.type !== 'text') return;
			fn(o);
			relayoutKeep(o);
			requestRender();
		};
	}
	T.value.addEventListener('input', onText((o) => { o.text = T.value.value; scheduleEnsure(o); }));
	T.size.addEventListener('input', onText((o) => { o.size = clamp(parseInt(T.size.value, 10) || o.size, 4, 5000); }));
	T.color.addEventListener('input', onText((o) => { o.color = T.color.value; }));
	T.align.addEventListener('change', onText((o) => { o.align = T.align.value; }));
	T.strokeColor.addEventListener('input', onText((o) => { o.strokeColor = T.strokeColor.value; }));
	T.strokeWidth.addEventListener('input', onText((o) => { o.strokeWidth = parseInt(T.strokeWidth.value, 10) || 0; T.strokeVal.textContent = o.strokeWidth; }));
	T.bold.addEventListener('click', () => { onText((o) => { o.bold = !o.bold; T.bold.classList.toggle('is-active', o.bold); ensureFont(o).then(() => { layoutText(o); requestRender(); }); })(); pushHistory(); });
	T.italic.addEventListener('click', () => { onText((o) => { o.italic = !o.italic; T.italic.classList.toggle('is-active', o.italic); ensureFont(o).then(() => { layoutText(o); requestRender(); }); })(); pushHistory(); });

	function shapeEdit(props) {
		const o = getSelected();
		const t = o ? (SHAPES.has(o.type) ? o.type : null) : (SHAPES.has(state.tool) ? state.tool : null);
		if (!t) return;
		const st = Object.assign({}, props);
		if (t === 'line') { delete st.fill; delete st.noFill; delete st.radius; }
		if (t !== 'rect') delete st.radius;
		Object.assign(state.styles[t], st);
		if (o) { Object.assign(o, st); if (t === 'line') o.h = Math.max(o.sw, 1); requestRender(); }
	}
	SH.fill.addEventListener('input', () => { SH.noFill.checked = false; shapeEdit({ fill: SH.fill.value, noFill: false }); });
	SH.noFill.addEventListener('change', () => shapeEdit({ noFill: SH.noFill.checked }));
	SH.stroke.addEventListener('input', () => shapeEdit({ stroke: SH.stroke.value }));
	SH.sw.addEventListener('input', () => { const w = parseInt(SH.sw.value, 10) || 0; SH.swVal.textContent = w; shapeEdit({ sw: w }); });
	SH.dash.addEventListener('change', () => shapeEdit({ dash: SH.dash.checked }));
	SH.radius.addEventListener('input', () => { const r = parseInt(SH.radius.value, 10) || 0; SH.radiusVal.textContent = r; shapeEdit({ radius: r }); });

	BR.color.addEventListener('input', () => {
		state.styles.brush.color = BR.color.value;
		const o = getSelected();
		if (o && o.type === 'draw') { o.color = BR.color.value; requestRender(); }
	});
	BR.size.addEventListener('input', () => {
		const w = parseInt(BR.size.value, 10) || 1;
		BR.sizeVal.textContent = w;
		state.styles.brush.width = w;
		const o = getSelected();
		if (o && o.type === 'draw') { o.width = w; requestRender(); }
	});

	Lp.opacity.addEventListener('input', () => {
		const o = getSelected();
		if (!o) return;
		o.opacity = clamp(parseInt(Lp.opacity.value, 10) / 100, 0, 1);
		Lp.opacityVal.textContent = Lp.opacity.value + '%';
		requestRender();
	});
	Lp.rotation.addEventListener('input', () => {
		const o = getSelected();
		if (!o) return;
		o.rot = parseInt(Lp.rotation.value, 10) || 0;
		Lp.rotationVal.textContent = o.rot + '°';
		requestRender();
	});

	[layerPanel, shapePanel, brushPanel].forEach((p) => p.addEventListener('change', (e) => {
		if (e.target === P.search) return;
		if (getSelected()) pushHistory();
	}));

	$('edDupBtn').addEventListener('click', duplicateSelected);
	$('edForwardBtn').addEventListener('click', () => reorderSelected(1));
	$('edBackBtn').addEventListener('click', () => reorderSelected(-1));
	$('edDeleteBtn').addEventListener('click', deleteSelected);
	$('icCenterX').addEventListener('click', () => centerSelected('x'));
	$('icCenterY').addEventListener('click', () => centerSelected('y'));

	document.querySelectorAll('#icTools .mode-btn').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));
	$('edAddTextBtn').addEventListener('click', addText);
	$('edAddImageBtn').addEventListener('click', () => addImageInput.click());
	addImageInput.addEventListener('change', (e) => { if (e.target.files[0]) addImageFile(e.target.files[0]); addImageInput.value = ''; });
	undoBtn.addEventListener('click', undo);
	redoBtn.addEventListener('click', redo);
	$('icZoomIn').addEventListener('click', () => zoomStep(1));
	$('icZoomOut').addEventListener('click', () => zoomStep(-1));
	$('icZoomFit').addEventListener('click', () => setZoom(fitZoom()));
	$('icZoom100').addEventListener('click', () => setZoom(1));

	['dragenter', 'dragover'].forEach((t) => wrap.addEventListener(t, (e) => {
		if (e.dataTransfer && Array.from(e.dataTransfer.types || []).indexOf('Files') !== -1) e.preventDefault();
	}));
	wrap.addEventListener('drop', (e) => {
		const f = e.dataTransfer && e.dataTransfer.files[0];
		if (f) { e.preventDefault(); addImageFile(f); }
	});
	document.addEventListener('paste', (e) => {
		if (!state.has) return;
		const tag = (e.target.tagName || '').toLowerCase();
		if (tag === 'input' || tag === 'textarea') return;
		const f = Array.from((e.clipboardData && e.clipboardData.files) || []).find((x) => /^image\//.test(x.type));
		if (f) { e.preventDefault(); addImageFile(f); }
	});

	document.addEventListener('keydown', (e) => {
		if (!state.has) return;
		const tag = (e.target.tagName || '').toLowerCase();
		if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
		const mod = e.ctrlKey || e.metaKey, k = (e.key || '').toLowerCase();
		if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
		if (mod && k === 'y') { e.preventDefault(); redo(); return; }
		if (mod && k === 'd') { e.preventDefault(); duplicateSelected(); return; }
		if (mod && k === 's') { e.preventDefault(); download(); return; }
		if (mod && (k === '=' || k === '+')) { e.preventDefault(); zoomStep(1); return; }
		if (mod && k === '-') { e.preventDefault(); zoomStep(-1); return; }
		if (mod && k === '0') { e.preventDefault(); setZoom(fitZoom()); return; }
		if (e.key === 'Delete' || e.key === 'Backspace') { if (getSelected()) { e.preventDefault(); deleteSelected(); } return; }
		if (e.key === 'Escape') { if (state.tool !== 'move') setTool('move'); else select(null); return; }
		const o = getSelected();
		if (o && /^Arrow/.test(e.key)) {
			e.preventDefault();
			const step = (e.shiftKey ? 10 : 1) * Math.max(1, Math.round(pxScale()));
			const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0, dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
			if (o.points) o.points = o.points.map((q) => [q[0] + dx, q[1] + dy]);
			else { o.x += dx; o.y += dy; }
			requestRender();
			pushHistory();
		}
	});

	let resizeTimer = 0;
	window.addEventListener('resize', () => {
		if (!state.has) return;
		clearTimeout(resizeTimer);
		resizeTimer = setTimeout(() => setZoom(state.zoom), 120);
	});
	window.addEventListener('beforeunload', (e) => { if (isDirty()) { e.preventDefault(); e.returnValue = ''; } });

	// ---------- creating / closing a document ----------

	function createDocument() {
		updatePxInfo();
		if (N.create.disabled) return;
		const w = Math.round(form.wPx), h = Math.round(form.hPx);
		const bgSel = N.bg.value;
		const mode = N.mode.value;
		state.doc = {
			name: (N.name.value || 'Untitled').trim() || 'Untitled',
			w: w, h: h, ppi: form.ppi, unit: form.unit, mode: mode,
			bg: {
				type: bgSel === 'transparent' && mode !== 'bitmap' ? 'transparent' : 'color',
				color: bgSel === 'black' ? '#000000' : (bgSel === 'custom' ? N.bgColor.value : '#ffffff')
			}
		};
		state.objects = [];
		state.selectedId = null;
		state.nextId = 1;
		state.history = [];
		state.hIndex = -1;
		state.has = true;
		pushHistory();
		state.savedIndex = state.hIndex;
		N.box.classList.add('is-hidden');
		workspace.classList.remove('is-hidden');
		clearError();
		$('icDocTitle').textContent = state.doc.name;
		applyModeView();
		suggestFormat();
		updateInfo();
		setTool('move');
		setZoom(fitZoom());
		wrap.scrollTop = wrap.scrollLeft = 0;
	}

	function newDocument() {
		if (isDirty() && window.confirm && !window.confirm('Close this image without saving? Your changes will be lost.')) return;
		state.has = false;
		state.objects = [];
		workspace.classList.add('is-hidden');
		N.box.classList.remove('is-hidden');
		clearError();
	}
	$('edNewBtn').addEventListener('click', newDocument);

	// ======================================================================
	//  Saving
	// ======================================================================

	const MIME = { png: 'image/png', webp: 'image/webp', jpeg: 'image/jpeg' };
	const EXT = { png: 'png', webp: 'webp', jpeg: 'jpg', tiff: 'tif' };

	function suggestFormat() {
		fmtSel.value = state.doc.mode === 'cmyk' ? 'tiff' : 'png';
	}

	function fileBase() {
		return (state.doc.name || 'image').replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, ' ').trim() || 'image';
	}

	const CRC_TABLE = (() => {
		const t = new Uint32Array(256);
		for (let n = 0; n < 256; n++) {
			let c = n;
			for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
			t[n] = c >>> 0;
		}
		return t;
	})();
	function crc32(bytes) {
		let c = 0xFFFFFFFF;
		for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
		return (c ^ 0xFFFFFFFF) >>> 0;
	}

	// writes the resolution into the file, so print software knows the intended size
	function withDpi(buf, fmt, ppi) {
		const u8 = new Uint8Array(buf);
		if (fmt === 'png' && u8[12] === 0x49 && u8[13] === 0x48) { // pHYs chunk right after IHDR
			const ppm = Math.round(ppi / 0.0254);
			const chunk = new Uint8Array(21);
			const dv = new DataView(chunk.buffer);
			dv.setUint32(0, 9);
			chunk.set([0x70, 0x48, 0x59, 0x73], 4);
			dv.setUint32(8, ppm);
			dv.setUint32(12, ppm);
			chunk[16] = 1;
			dv.setUint32(17, crc32(chunk.subarray(4, 17)));
			const out = new Uint8Array(u8.length + 21);
			out.set(u8.subarray(0, 33), 0);
			out.set(chunk, 33);
			out.set(u8.subarray(33), 54);
			return out;
		}
		if (fmt === 'jpeg' && u8[2] === 0xFF && u8[3] === 0xE0 && u8[6] === 0x4A && u8[7] === 0x46) { // JFIF density
			const v = clamp(Math.round(ppi), 1, 65535);
			u8[13] = 1;
			u8[14] = v >> 8; u8[15] = v & 255;
			u8[16] = v >> 8; u8[17] = v & 255;
		}
		return u8;
	}

	// Rows of the finished picture, a band at a time, so huge images need less memory.
	function* bands(ctx, w, h) {
		const bh = Math.max(1, Math.min(h, Math.floor(4e6 / w)));
		for (let y = 0; y < h; y += bh) {
			const n = Math.min(bh, h - y);
			yield { y: y, n: n, img: ctx.getImageData(0, y, w, n) };
		}
	}

	function toGrayInPlace(ctx, w, h, bitmap) {
		for (const b of bands(ctx, w, h)) {
			const d = b.img.data;
			for (let i = 0; i < d.length; i += 4) {
				let L = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
				if (bitmap) { L = L >= 128 ? 255 : 0; d[i + 3] = 255; }
				d[i] = d[i + 1] = d[i + 2] = L;
			}
			ctx.putImageData(b.img, 0, b.y);
		}
	}

	// PackBits, the simple lossless compression TIFF readers all support (one row at a time)
	function packBits(src, out) {
		let o = 0, i = 0;
		const n = src.length;
		while (i < n) {
			let run = 1;
			while (i + run < n && run < 128 && src[i + run] === src[i]) run++;
			if (run >= 3 || (run === 2 && i + 2 >= n)) {
				out[o++] = 257 - run;
				out[o++] = src[i];
				i += run;
			} else {
				const start = i;
				let len = 0;
				while (i < n && len < 128) {
					if (i + 2 < n && src[i] === src[i + 1] && src[i] === src[i + 2]) break;
					i++; len++;
				}
				out[o++] = len - 1;
				out.set(src.subarray(start, i), o);
				o += len;
			}
		}
		return o;
	}

	async function deflate(u8) {
		const stream = new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate'));
		return new Uint8Array(await new Response(stream).arrayBuffer());
	}

	async function buildTiff(ctx, w, h, mode, alpha, ppi) {
		const spp = mode === 'bitmap' ? 1 : (mode === 'gray' ? 1 : (mode === 'cmyk' ? 4 : 3)) + (alpha ? 1 : 0);
		const rowBytes = mode === 'bitmap' ? Math.ceil(w / 8) : w * spp;
		// ZIP (Deflate) with a predictor packs flat colour very small; PackBits is the fallback for old browsers
		const zip = typeof CompressionStream === 'function';
		const predict = zip && mode !== 'bitmap';
		const packed = zip ? null : new Uint8Array(rowBytes + Math.ceil(rowBytes / 128) + 2);
		const parts = [], stripOffsets = [], stripCounts = [];
		let offset = 8, rowsPerStrip = 0;
		for (const b of bands(ctx, w, h)) {
			if (!rowsPerStrip) rowsPerStrip = b.n;
			const d = b.img.data, raw = new Uint8Array(rowBytes * b.n);
			for (let r = 0; r < b.n; r++) {
				const base = r * w * 4, row = raw.subarray(r * rowBytes, (r + 1) * rowBytes);
				if (mode === 'bitmap') {
					for (let x = 0; x < w; x++) {
						const i = base + x * 4;
						if (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2] < 128) row[x >> 3] |= 0x80 >> (x & 7); // 1 = black
					}
				} else {
					let o = 0;
					for (let x = 0; x < w; x++) {
						const i = base + x * 4, R = d[i], G = d[i + 1], B = d[i + 2];
						if (mode === 'rgb') { row[o++] = R; row[o++] = G; row[o++] = B; }
						else if (mode === 'gray') row[o++] = Math.round(0.299 * R + 0.587 * G + 0.114 * B);
						else {
							const c = rgbToCmyk(R, G, B);
							row[o++] = Math.round(c[0] * 255); row[o++] = Math.round(c[1] * 255);
							row[o++] = Math.round(c[2] * 255); row[o++] = Math.round(c[3] * 255);
						}
						if (alpha) row[o++] = d[i + 3];
					}
					if (predict) for (let i = rowBytes - 1; i >= spp; i--) row[i] = (row[i] - row[i - spp]) & 255;
				}
			}
			let chunk;
			if (zip) chunk = await deflate(raw);
			else {
				const pieces = [];
				let size = 0;
				for (let r = 0; r < b.n; r++) {
					const n = packBits(raw.subarray(r * rowBytes, (r + 1) * rowBytes), packed);
					pieces.push(packed.slice(0, n));
					size += n;
				}
				chunk = new Uint8Array(size);
				let o = 0;
				pieces.forEach((pc) => { chunk.set(pc, o); o += pc.length; });
			}
			stripOffsets.push(offset);
			stripCounts.push(chunk.length);
			offset += chunk.length;
			parts.push(chunk);
		}
		if (offset & 1) { parts.push(new Uint8Array(1)); offset++; } // IFD must start on a word boundary

		const tags = [];
		const bits = mode === 'bitmap' ? [1] : new Array(spp).fill(8);
		const photometric = mode === 'bitmap' ? 0 : mode === 'gray' ? 1 : mode === 'cmyk' ? 5 : 2;
		const software = 'Matte Image Creator\0';
		tags.push([256, 4, [w]], [257, 4, [h]], [258, 3, bits], [259, 3, [zip ? 8 : 32773]], [262, 3, [photometric]],
			[273, 4, stripOffsets], [277, 3, [spp]], [278, 4, [rowsPerStrip]], [279, 4, stripCounts],
			[282, 5, [Math.round(ppi * 1000), 1000]], [283, 5, [Math.round(ppi * 1000), 1000]], [284, 3, [1]], [296, 3, [2]],
			[305, 2, Array.from(software, (ch) => ch.charCodeAt(0))]);
		if (predict) tags.push([317, 3, [2]]); // horizontal differencing
		if (mode === 'cmyk') tags.push([332, 3, [1]]); // InkSet: CMYK
		if (alpha && mode !== 'bitmap') tags.push([338, 3, [2]]); // unassociated alpha
		tags.sort((a, b) => a[0] - b[0]);

		const SIZE = { 2: 1, 3: 2, 4: 4, 5: 8 };
		const ifdSize = 2 + tags.length * 12 + 4;
		const ifd = new DataView(new ArrayBuffer(ifdSize));
		let extraOff = offset + ifdSize;
		const extraBufs = [];
		ifd.setUint16(0, tags.length, true);
		tags.forEach((t, k) => {
			const p = 2 + k * 12, type = t[1], vals = t[2];
			const count = type === 5 ? vals.length / 2 : vals.length;
			ifd.setUint16(p, t[0], true);
			ifd.setUint16(p + 2, type, true);
			ifd.setUint32(p + 4, count, true);
			const bytes = count * SIZE[type];
			const write = (dv, at) => {
				vals.forEach((v, j) => {
					if (type === 2) dv.setUint8(at + j, v);
					else if (type === 3) dv.setUint16(at + j * 2, v, true);
					else dv.setUint32(at + j * 4, v, true);
				});
			};
			if (bytes <= 4) write(ifd, p + 8);
			else {
				const buf = new DataView(new ArrayBuffer(bytes + (bytes & 1)));
				write(buf, 0);
				ifd.setUint32(p + 8, extraOff, true);
				extraOff += buf.byteLength;
				extraBufs.push(new Uint8Array(buf.buffer));
			}
		});
		ifd.setUint32(ifdSize - 4, 0, true);

		const head = new DataView(new ArrayBuffer(8));
		head.setUint8(0, 0x49); head.setUint8(1, 0x49);
		head.setUint16(2, 42, true);
		head.setUint32(4, offset, true);
		return new Blob([head.buffer].concat(parts, [ifd.buffer], extraBufs), { type: 'image/tiff' });
	}

	function nextFrame() { return new Promise((r) => setTimeout(r, 30)); }

	async function download() {
		if (!state.has) return;
		const d = state.doc, fmt = fmtSel.value, btn = $('edDownloadBtn');
		clearError();
		btn.disabled = true;
		const label = btn.innerHTML;
		btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin me-2"></i>Saving…';
		await nextFrame();
		try {
			const c = document.createElement('canvas');
			c.width = d.w; c.height = d.h;
			const ctx = c.getContext('2d', { willReadFrequently: true });
			if (!ctx || c.width !== d.w) throw new Error('This browser cannot make an image this large.');
			const flatten = fmt === 'jpeg' || d.mode === 'bitmap';
			if (flatten && d.bg.type === 'transparent') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, d.w, d.h); }
			for (const o of state.objects) if (o.type === 'text') await ensureFont(o);
			drawScene(ctx);
			let blob;
			if (fmt === 'tiff') {
				blob = await buildTiff(ctx, d.w, d.h, d.mode, d.bg.type === 'transparent' && d.mode !== 'bitmap', d.ppi);
			} else {
				if (d.mode === 'gray' || d.mode === 'bitmap') toGrayInPlace(ctx, d.w, d.h, d.mode === 'bitmap');
				const raw = await new Promise((res) => c.toBlob(res, MIME[fmt], fmt === 'png' ? undefined : 0.95));
				if (!raw) throw new Error('This browser cannot save an image this large. Try a smaller size or another format.');
				blob = new Blob([withDpi(await raw.arrayBuffer(), fmt, d.ppi)], { type: MIME[fmt] });
			}
			c.width = c.height = 1; // free the memory
			const url = URL.createObjectURL(blob);
			const a = document.createElement('a');
			a.href = url;
			a.download = fileBase() + '.' + EXT[fmt];
			document.body.appendChild(a);
			a.click();
			a.remove();
			setTimeout(() => URL.revokeObjectURL(url), 4000);
			state.savedIndex = state.hIndex;
		} catch (e) {
			console.error(e);
			showError('Could not save the image: ' + (e && e.message ? e.message : e));
		} finally {
			btn.disabled = false;
			btn.innerHTML = label;
		}
	}
	$('edDownloadBtn').addEventListener('click', download);

	// ---------- start ----------

	if (document.fonts) {
		const relayout = () => { state.objects.forEach((o) => { if (o.type === 'text') layoutText(o); }); requestRender(); };
		if (document.fonts.ready) document.fonts.ready.then(relayout);
		if (document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', relayout);
	}

	renderTypes();
	applyPreset('web', 0);
})();
