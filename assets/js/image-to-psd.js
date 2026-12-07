(function() {
	'use strict';

	/* ---------- Paths ---------- */

	const PATHS = {
		tesseract: 'assets/vendors/tesseract/tesseract.min.js',
		tessWorker: 'assets/vendors/tesseract/worker.min.js',
		tessDir: 'assets/vendors/tesseract', // core + English are stored here
		langCdn: 'https://tessdata.projectnaptha.com/4.0.0', // other languages download once from here
		subject: 'https://esm.sh/@imgly/background-removal@1.6.0' // same library as the Background Remover page
	};
	const abs = (p) => new URL(p, location.href).href;
	const MAX_SIDE = 6000;
	const MIN_CONF = 45;

	const $ = (id) => document.getElementById(id);
	const LANG = 'eng'; // text is read in English; Tesseract's English data is bundled, so this works offline

	const stage = $('psStage'),
		fileInput = $('psFileInput'),
		errBox = $('psErr'),
		statusEl = $('psStatus'),
		optText = $('psOptText'),
		optElements = $('psOptElements'),
		optSubject = $('psOptSubject'),
		optBg = $('psOptBg'),
		optSmart = $('psOptSmart'),
		optFit = $('psOptFit'),
		modeBox = $('psMode'),
		viewBox = $('psView');
	const placeholder = $('psPlaceholder'),
		canvasWrap = $('psCanvasWrap'),
		canvas = $('psCanvas'),
		hitEl = $('psHit'),
		imgInfo = $('psImgInfo'),
		progressEl = $('psProgress'),
		barEl = $('psBar'),
		layersEl = $('psLayers'),
		layerCount = $('psLayerCount');
	const clearBtn = $('psClearBtn'),
		redoBtn = $('psRedoBtn'),
		dlBtn = $('psDownloadBtn');

	let src = null, // original image canvas
		fileName = 'image',
		ocr = null, // { key, lines:[...] }
		clean = null, // background with text removed
		subject = null, // everything the AI cut out
		objects = [], // the cut-out split into separate objects (person, cards, products…)
		subjectBusy = false,
		texts = [], // editable text layers
		splitRes = null, // { elements, background } from PsdSplit
		splitKey = '',
		splitBusy = false,
		bgRef = { visible: true },
		mode = 'lines',
		view = 'layers',
		busy = false,
		runId = 0;

	/* ---------- Helpers ---------- */

	function showError(msg) {
		errBox.textContent = msg;
		errBox.classList.add('show');
	}

	function clearError() {
		errBox.classList.remove('show');
		errBox.textContent = '';
	}

	function setStatus(text, spin) {
		statusEl.innerHTML = '';
		if(spin) {
			const s = document.createElement('span');
			s.className = 'mini-spinner';
			statusEl.appendChild(s);
		}
		statusEl.appendChild(document.createTextNode(text));
	}

	function setProgress(p) {
		if(p == null) {
			progressEl.classList.add('is-hidden');
			barEl.style.width = '0';
			return;
		}
		progressEl.classList.remove('is-hidden');
		barEl.style.width = Math.round(Math.max(0, Math.min(1, p)) * 100) + '%';
	}

	function loadScript(srcUrl) {
		return new Promise((resolve, reject) => {
			const s = document.createElement('script');
			s.src = srcUrl;
			s.onload = resolve;
			s.onerror = () => reject(new Error('Could not load ' + srcUrl));
			document.head.appendChild(s);
		});
	}

	function makeCanvas(w, h) {
		const c = document.createElement('canvas');
		c.width = Math.max(1, Math.round(w));
		c.height = Math.max(1, Math.round(h));
		return c;
	}

	function copyCanvas(c) {
		const out = makeCanvas(c.width, c.height);
		out.getContext('2d').drawImage(c, 0, 0);
		return out;
	}

	const toHex = (c) => '#' + [c.r, c.g, c.b].map((v) => v.toString(16).padStart(2, '0')).join('');
	const fromHex = (h) => ({ r: parseInt(h.slice(1, 3), 16), g: parseInt(h.slice(3, 5), 16), b: parseInt(h.slice(5, 7), 16) });
	const median = (a) => {
		if(!a.length) return 0;
		const s = a.slice().sort((x, y) => x - y);
		return s[Math.floor(s.length / 2)];
	};

	/* ---------- Fonts: system fonts + the full Google Fonts catalogue ---------- */

	const WEIGHT_NAME = { 100: 'Thin', 200: 'ExtraLight', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'SemiBold', 700: 'Bold', 800: 'ExtraBold', 900: 'Black' };
	const GENERIC = { s: 'sans-serif', f: 'serif', d: 'sans-serif', h: 'cursive', m: 'monospace', system: 'sans-serif' };
	const CAT_LABEL = { s: 'Sans', f: 'Serif', d: 'Display', h: 'Handwriting', m: 'Mono', system: 'System' };
	const SYSTEM_FONTS = [
		{ name: 'Arial', cat: 'system', ps: 'ArialMT', psBold: 'Arial-BoldMT', css: 'Arial, Helvetica, sans-serif', cap: 0.716, x: 0.519 },
		{ name: 'Helvetica', cat: 'system', ps: 'Helvetica', psBold: 'Helvetica-Bold', css: 'Helvetica, Arial, sans-serif', cap: 0.717, x: 0.523 },
		{ name: 'Times New Roman', cat: 'system', ps: 'TimesNewRomanPSMT', psBold: 'TimesNewRomanPS-BoldMT', css: "'Times New Roman', Times, serif", cap: 0.662, x: 0.448 },
		{ name: 'Georgia', cat: 'system', ps: 'Georgia', psBold: 'Georgia-Bold', css: 'Georgia, serif', cap: 0.692, x: 0.481 },
		{ name: 'Courier New', cat: 'system', ps: 'CourierNewPSMT', psBold: 'CourierNewPS-BoldMT', css: "'Courier New', monospace", cap: 0.571, x: 0.423 }
	];

	function googleRecord(r) {
		const name = r[0],
			cat = r[1],
			regW = r[2] || 400,
			boldW = r[3] || 0;
		const base = name.replace(/[^A-Za-z0-9]/g, '');
		return {
			name, cat, google: true, regW, boldW,
			ps: base + '-' + (WEIGHT_NAME[regW] || 'Regular'),
			psBold: base + '-' + (boldW ? WEIGHT_NAME[boldW] || 'Bold' : WEIGHT_NAME[regW] || 'Regular'),
			css: '"' + name + '", ' + (GENERIC[cat] || 'sans-serif')
		};
	}

	const CATALOG = SYSTEM_FONTS.concat((window.GOOGLE_FONTS || []).map(googleRecord));
	let curFont = CATALOG[0];
	const loadedFonts = {};

	function fontInfo(bold) {
		return { ps: bold ? curFont.psBold : curFont.ps, css: curFont.css };
	}

	// CSS weight for drawing text (some Google fonts have no 400/700)
	function fontWeight(bold) {
		if(!curFont.google) return bold ? 700 : 400;
		return bold ? curFont.boldW || curFont.regW : curFont.regW;
	}

	// make sure a Google font is available to the page, and measure its letter heights
	async function ensureFont(f) {
		if(!f.google || loadedFonts[f.name]) return true;
		const ws = Array.from(new Set([f.regW, f.boldW].filter(Boolean))).sort((a, b) => a - b);
		const fam = encodeURIComponent(f.name).replace(/%20/g, '+');
		const link = document.createElement('link');
		link.rel = 'stylesheet';
		link.href = 'https://fonts.googleapis.com/css2?family=' + fam + (ws.length === 1 && ws[0] === 400 ? '' : ':wght@' + ws.join(';')) + '&display=swap';
		const ok = await new Promise((resolve) => {
			link.onload = () => resolve(true);
			link.onerror = () => {
				link.remove();
				resolve(false);
			};
			document.head.appendChild(link);
		});
		if(!ok) return false;
		try {
			await Promise.race([
				Promise.all(ws.map((w) => document.fonts.load(w + ' 48px "' + f.name + '"'))),
				new Promise((r) => setTimeout(r, 8000))
			]);
		} catch(e) {}
		const ctx = makeCanvas(10, 10).getContext('2d');
		ctx.font = f.regW + ' 100px "' + f.name + '"';
		const cap = ctx.measureText('H').actualBoundingBoxAscent / 100,
			xh = ctx.measureText('x').actualBoundingBoxAscent / 100;
		if(cap > 0.3 && cap < 1.1) f.cap = cap;
		if(xh > 0.2 && xh < 0.9) f.x = xh;
		loadedFonts[f.name] = true;
		return true;
	}

	/* ---------- Font picker (same look as the Image Editor page) ---------- */

	const fp = {
		btn: $('psFontBtn'), cur: $('psFontCurrent'), pop: $('psFontPop'), search: $('psFontSearch'),
		cats: $('psFontCats'), list: $('psFontList'), count: $('psFontCount'), note: $('psFontNote'),
		cat: 'all', query: '', matches: [], rendered: 0, open: false
	};

	function searchFonts(query, cat) {
		const q = query.trim().toLowerCase();
		const arr = cat !== 'all' ? CATALOG.filter((f) => f.cat === cat) : CATALOG;
		if(!q) return arr;
		const qs = q.replace(/\s+/g, '');
		const starts = [],
			inside = [];
		for(const f of arr) {
			const n = f.name.toLowerCase(),
				ns = n.replace(/\s+/g, '');
			if(n.startsWith(q) || ns.startsWith(qs)) starts.push(f);
			else if(n.indexOf(q) !== -1 || ns.indexOf(qs) !== -1) inside.push(f);
		}
		return starts.concat(inside);
	}

	function renderFontItems(reset) {
		if(reset) {
			fp.list.textContent = '';
			fp.rendered = 0;
			fp.list.scrollTop = 0;
		}
		const end = Math.min(fp.matches.length, fp.rendered + 120);
		const frag = document.createDocumentFragment();
		for(let i = fp.rendered; i < end; i++) {
			const f = fp.matches[i];
			const el = document.createElement('div');
			el.className = 'ed-fontitem' + (f === curFont ? ' is-current' : '');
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
		fp.list.appendChild(frag);
		fp.rendered = end;
		const n = fp.matches.length;
		fp.count.textContent = n ? n.toLocaleString() + (n === 1 ? ' font' : ' fonts') : 'No fonts match';
	}

	function runFontSearch() {
		fp.matches = searchFonts(fp.query, fp.cat);
		renderFontItems(true);
	}

	function setFontPopup(open) {
		fp.open = open;
		fp.pop.classList.toggle('is-hidden', !open);
		fp.btn.setAttribute('aria-expanded', open ? 'true' : 'false');
		if(open) {
			fp.query = '';
			fp.cat = 'all';
			fp.search.value = '';
			fp.cats.querySelectorAll('.ed-chip').forEach((c) => c.classList.toggle('is-active', c.dataset.cat === 'all'));
			runFontSearch();
			const idx = fp.matches.indexOf(curFont);
			if(idx >= 0) {
				while(fp.rendered <= idx) renderFontItems(false);
				const row = fp.list.children[idx];
				if(row && row.scrollIntoView) row.scrollIntoView({ block: 'center' });
			}
			fp.search.focus();
		}
	}

	async function pickFont(f) {
		setFontPopup(false);
		curFont = f;
		fp.cur.textContent = f.name;
		fp.note.classList.add('is-hidden');
		if(f.google && !loadedFonts[f.name]) {
			setStatus('Loading font ' + f.name, true);
			const ok = await ensureFont(f);
			if(!ok) {
				fp.note.textContent = 'Could not load \u201c' + f.name + '\u201d. Check your internet connection. A fallback font is shown for now.';
				fp.note.classList.remove('is-hidden');
			}
			if(curFont !== f) return; // another font was picked meanwhile
		}
		if(!src || busy) return summary();
		buildTexts();
		refresh();
	}

	fp.btn.addEventListener('click', () => setFontPopup(!fp.open));
	fp.search.addEventListener('input', () => {
		fp.query = fp.search.value;
		runFontSearch();
	});
	fp.search.addEventListener('keydown', (e) => {
		if(e.key === 'Enter') {
			e.preventDefault();
			if(fp.matches[0]) pickFont(fp.matches[0]);
		} else if(e.key === 'Escape') {
			e.preventDefault();
			setFontPopup(false);
			fp.btn.focus();
		}
	});
	fp.cats.addEventListener('click', (e) => {
		const chip = e.target.closest('.ed-chip');
		if(!chip) return;
		fp.cat = chip.dataset.cat;
		fp.cats.querySelectorAll('.ed-chip').forEach((c) => c.classList.toggle('is-active', c === chip));
		runFontSearch();
	});
	fp.list.addEventListener('click', (e) => {
		const row = e.target.closest('.ed-fontitem');
		if(!row) return;
		const f = CATALOG.find((x) => x.name === row.dataset.name);
		if(f) pickFont(f);
	});
	fp.list.addEventListener('scroll', () => {
		if(fp.rendered < fp.matches.length && fp.list.scrollTop + fp.list.clientHeight >= fp.list.scrollHeight - 120) renderFontItems(false);
	});
	document.addEventListener('click', (e) => {
		if(fp.open && !fp.pop.contains(e.target) && !fp.btn.contains(e.target)) setFontPopup(false);
	});
	fp.search.placeholder = 'Search ' + CATALOG.length.toLocaleString() + ' fonts…';

	/* ---------- OCR ---------- */

	let worker = null,
		workerKey = '',
		workerPromise = null;
	const hook = { fn: null };

	async function getWorker() {
		const key = LANG;
		if(worker && workerKey === key) return worker;
		if(workerPromise && workerKey === key) return workerPromise;
		if(worker) {
			worker.terminate().catch(() => {});
			worker = null;
		}
		workerKey = key;
		workerPromise = (async () => {
			if(!window.Tesseract) await loadScript(PATHS.tesseract);
			const w = await Tesseract.createWorker(key, 1, {
				workerPath: abs(PATHS.tessWorker),
				corePath: abs(PATHS.tessDir),
				langPath: key === 'eng' ? abs(PATHS.tessDir) : PATHS.langCdn,
				gzip: true,
				logger: (m) => hook.fn && hook.fn(m)
			});
			worker = w;
			return w;
		})().catch((e) => {
			workerPromise = null;
			workerKey = '';
			throw e;
		});
		return workerPromise;
	}

	// Image prepared for text detection. pass 1: brightness. pass 2: colour strength, which finds
	// white text on coloured buttons and coloured text on white that brightness alone misses.
	function ocrInput(c, pass) {
		const longest = Math.max(c.width, c.height);
		let scale = Math.min(2, 2400 / longest);
		if(longest > 4000) scale = 4000 / longest;
		const out = makeCanvas(c.width * scale, c.height * scale);
		const ctx = out.getContext('2d', { willReadFrequently: true });
		ctx.fillStyle = '#fff';
		ctx.fillRect(0, 0, out.width, out.height);
		ctx.imageSmoothingQuality = 'high';
		ctx.drawImage(c, 0, 0, out.width, out.height);
		const img = ctx.getImageData(0, 0, out.width, out.height),
			d = img.data;
		for(let i = 0; i < d.length; i += 4) {
			let g;
			if(pass === 2) {
				const mx = Math.max(d[i], d[i + 1], d[i + 2]),
					mn = Math.min(d[i], d[i + 1], d[i + 2]);
				g = 255 - (mx ? ((mx - mn) / mx) * 255 : 0);
			} else g = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
			d[i] = d[i + 1] = d[i + 2] = g;
		}
		ctx.putImageData(img, 0, 0);
		return { canvas: out, scale: out.width / c.width };
	}

	async function recognise(w, pass, psm, from, span) {
		hook.fn = (m) => {
			if(m.status === 'recognizing text') {
				setStatus('Finding text · ' + Math.round(((pass - 1) + m.progress) * 50) + '%', true);
				setProgress(from + m.progress * span);
			} else if(/loading language/.test(m.status)) {
				setStatus('Getting language data', true);
				setProgress(0.05 + (m.progress || 0) * 0.1);
			} else if(/loading|initializ/.test(m.status)) {
				setStatus('Starting the text finder', true);
				setProgress(0.05);
			}
		};
		await w.setParameters({ tessedit_pageseg_mode: psm });
		const inp = ocrInput(src, pass);
		const res = await w.recognize(inp.canvas);
		const k = 1 / inp.scale;
		const sc = (b) => ({ x0: b.x0 * k, y0: b.y0 * k, x1: b.x1 * k, y1: b.y1 * k });
		const lines = [];
		for(const l of (res.data && res.data.lines) || []) {
			const words = (l.words || []).map((wd) => ({ text: (wd.text || '').trim(), conf: wd.confidence, b: sc(wd.bbox) })).filter((wd) => wd.text);
			if(!words.length) continue;
			let base = null;
			if(l.baseline && l.baseline.x1 > l.baseline.x0) {
				base = { x0: l.baseline.x0 * k, y0: l.baseline.y0 * k, x1: l.baseline.x1 * k, y1: l.baseline.y1 * k };
			}
			lines.push({ words, base });
		}
		return lines;
	}

	async function runOcr() {
		const w = await getWorker();
		const first = await recognise(w, 1, '3', 0.15, 0.35);
		const second = await recognise(w, 2, '11', 0.5, 0.3);
		hook.fn = null;

		let segs = [];
		for(const l of first) segs.push(...splitLine(l));
		// add text from the second pass only where the first pass found nothing
		const overlaps = (a, b) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 0;
		for(const l of second) {
			for(const sg of splitLine(l)) {
				if(segs.some((o) => overlaps(o.bbox, sg.bbox))) continue;
				const letters = sg.text.replace(/[^\p{L}\p{N}]/gu, '').length;
				if(sg.conf < 80 || (letters < 6 && sg.conf < 92)) continue;
				segs.push(sg);
			}
		}
		return segs;
	}

	// Tesseract joins words that sit side by side (for example labels in separate cards) into one line.
	// Split each line wherever the gap between words is much wider than a normal space,
	// and drop "words" that are really icons or logo marks.
	function splitLine(l) {
		const all = l.words.slice().sort((p, q) => p.b.x0 - q.b.x0);
		const real = all.filter(isRealWord);
		if(!real.length) return [];
		const em = median(real.map((wd) => wd.b.y1 - wd.b.y0)) || 10;
		// keep small symbols (bullets, dashes, &) that sit between real words
		const keep = all.filter((wd) => real.includes(wd) || isJoiner(wd, em));
		while(keep.length && !real.includes(keep[0])) keep.shift();
		while(keep.length && !real.includes(keep[keep.length - 1])) keep.pop();

		const out = [];
		let cur = [keep[0]];
		for(let i = 1; i < keep.length; i++) {
			const gap = keep[i].b.x0 - keep[i - 1].b.x1;
			const hA = keep[i - 1].b.y1 - keep[i - 1].b.y0,
				hB = keep[i].b.y1 - keep[i].b.y0;
			const both = real.includes(keep[i]) && real.includes(keep[i - 1]);
			const sizeJump = both && Math.max(hA, hB) / Math.max(1, Math.min(hA, hB)) > 1.8;
			if(gap > em * 2 || sizeJump) {
				out.push(cur);
				cur = [];
			}
			cur.push(keep[i]);
		}
		out.push(cur);
		return out.map((ws) => {
			while(ws.length && !real.includes(ws[ws.length - 1])) ws.pop();
			while(ws.length && !real.includes(ws[0])) ws.shift();
			return ws.length ? makeSeg(ws, l.base, em) : null;
		}).filter(Boolean);
	}

	function isRealWord(wd) {
		const t = wd.text;
		if(!/[\p{L}\p{N}]/u.test(t)) return false; // only symbols, e.g. "[/" or "</>"
		const alnum = (t.match(/[\p{L}\p{N}]/gu) || []).length;
		if(alnum / t.length < 0.5) return false;
		if(alnum === 1 && wd.conf < 85 && !/^[\p{L}\p{N}][.,:!?%]?$/u.test(t)) return false;
		if(alnum === 1 && wd.conf < 80) return false;
		if(alnum === 2 && wd.conf < 70) return false;
		return wd.conf >= (alnum >= 3 ? 30 : 50);
	}

	function isJoiner(wd, em) {
		if(wd.text.length > 2 || /[\p{L}\p{N}]/u.test(wd.text)) return false;
		const w = wd.b.x1 - wd.b.x0,
			h = wd.b.y1 - wd.b.y0;
		if(w < em * 0.4 && h < em * 0.4) wd.text = '•'; // a small dot read as "+", "*" or "°" is a bullet
		return /^[•·+\-–—&|\/:*°]+$/.test(wd.text);
	}

	// classify how tall a word's letters are, so its height can be turned into a font size
	function wordKind(t) {
		if(/[A-Z0-9À-Þ]/.test(t)) return 'cap';
		if(/[bdfhklt]/.test(t)) return 'asc';
		if(/^[a-z.,'"\-]+$/.test(t)) return 'x';
		return 'other';
	}

	function makeSeg(words, base, em) {
		const text = words.map((w) => w.text).join(' ').replace(/ ([.,:;!?%])/g, '$1');
		const real = words.filter((w) => /[\p{L}\p{N}]/u.test(w.text));
		if(text.replace(/[^\p{L}\p{N}]/gu, '').length < 2 && real[0].conf < 90) return null;
		const bbox = {
			x0: Math.min(...words.map((w) => w.b.x0)),
			y0: Math.min(...real.map((w) => w.b.y0)),
			x1: Math.max(...words.map((w) => w.b.x1)),
			y1: Math.max(...real.map((w) => w.b.y1))
		};
		// baseline: Tesseract's line baseline at this part of the line, else the bottom of words without descenders
		let baseline = null;
		if(base) {
			const cx = (bbox.x0 + bbox.x1) / 2;
			const y = base.y0 + ((base.y1 - base.y0) * (cx - base.x0)) / (base.x1 - base.x0);
			if(y > bbox.y0 + (bbox.y1 - bbox.y0) * 0.4 && y < bbox.y1 + em * 0.2) baseline = y;
		}
		if(baseline == null) {
			const flat = real.filter((w) => !/[gjpqyQ(),;\[\]{}|@$]/.test(w.text)).map((w) => w.b.y1);
			baseline = flat.length ? median(flat) : median(real.map((w) => w.b.y1)) - em * 0.2;
		}
		return {
			text,
			bbox,
			baseline,
			words: words.map((w) => w.b),
			metrics: real.map((w) => ({ kind: wordKind(w.text), b: w.b })),
			conf: real.reduce((s, w) => s + w.conf, 0) / real.length
		};
	}

	// Font size from letter heights measured on the pixels: capitals are about 70% of the font size,
	// lowercase x-height about 52% (exact ratios depend on the chosen font).
	function measureSize(seg, data, W, H, bg) {
		const cap = curFont.cap || 0.716,
			xh = curFont.x || 0.519;
		const by = { cap: [], asc: [], x: [], other: [] };
		for(const m of seg.metrics) {
			const x0 = Math.max(0, Math.round(m.b.x0)),
				x1 = Math.min(W - 1, Math.round(m.b.x1)),
				yStart = Math.max(0, Math.round(m.b.y0)),
				yEnd = Math.min(H - 1, Math.round(seg.baseline));
			const need = Math.max(1, Math.round((x1 - x0 + 1) * 0.03));
			let top = null;
			for(let y = yStart; y < yEnd && top == null; y++) {
				let n = 0;
				for(let x = x0; x <= x1; x++) {
					const i = (y * W + x) * 4;
					if(Math.abs(data[i] - bg.r) + Math.abs(data[i + 1] - bg.g) + Math.abs(data[i + 2] - bg.b) > 90) n++;
				}
				if(n >= need) top = y;
			}
			if(top == null) top = m.b.y0;
			const h = seg.baseline - top;
			if(h < 3) continue;
			by[m.kind].push(m.kind === 'x' ? h / xh : m.kind === 'asc' ? h / (cap * 1.04) : h / cap);
		}
		const pick = by.cap.length ? by.cap : by.asc.length ? by.asc : by.x.length ? by.x : by.other;
		return Math.max(4, median(pick) || (seg.bbox.y1 - seg.bbox.y0));
	}

	/* ---------- Colour & size analysis ---------- */

	function analyse(line, data, W, H) {
		const b = line.bbox;
		const x0 = Math.max(0, Math.floor(b.x0)),
			y0 = Math.max(0, Math.floor(b.y0)),
			x1 = Math.min(W - 1, Math.ceil(b.x1)),
			y1 = Math.min(H - 1, Math.ceil(b.y1));

		// background colour: median of a ring just outside the box
		const ring = [[], [], []];
		const pad = 3;
		const push = (x, y) => {
			if(x < 0 || y < 0 || x >= W || y >= H) return;
			const i = (y * W + x) * 4;
			ring[0].push(data[i]);
			ring[1].push(data[i + 1]);
			ring[2].push(data[i + 2]);
		};
		for(let x = x0 - pad; x <= x1 + pad; x += 1) {
			push(x, y0 - pad);
			push(x, y1 + pad);
		}
		for(let y = y0 - pad; y <= y1 + pad; y += 1) {
			push(x0 - pad, y);
			push(x1 + pad, y);
		}
		const bg = { r: median(ring[0]), g: median(ring[1]), b: median(ring[2]) };

		// text colour: average of the pixels most different from the background
		let maxD = 0;
		const dist = [];
		for(let y = y0; y <= y1; y++) {
			for(let x = x0; x <= x1; x++) {
				const i = (y * W + x) * 4;
				const d = Math.abs(data[i] - bg.r) + Math.abs(data[i + 1] - bg.g) + Math.abs(data[i + 2] - bg.b);
				dist.push(d);
				if(d > maxD) maxD = d;
			}
		}
		const bw = x1 - x0 + 1;
		const inkThr = Math.max(40, maxD * 0.45);
		let r = 0, g = 0, bl = 0, n = 0, ink = 0, edge = 0, k = 0;
		const thr = Math.max(40, maxD * 0.75);
		for(let y = y0; y <= y1; y++) {
			for(let x = x0; x <= x1; x++, k++) {
				if(dist[k] > inkThr) {
					ink++;
					// an edge pixel has a non-ink neighbour; stroke width ≈ 2 × area ÷ edge length
					if(x === x0 || x === x1 || y === y0 || y === y1 || dist[k - 1] <= inkThr || dist[k + 1] <= inkThr || dist[k - bw] <= inkThr || dist[k + bw] <= inkThr) edge++;
				}
				if(dist[k] < thr) continue;
				const i = (y * W + x) * 4;
				r += data[i];
				g += data[i + 1];
				bl += data[i + 2];
				n++;
			}
		}
		const color = n ? { r: Math.round(r / n), g: Math.round(g / n), b: Math.round(bl / n) } :
			(bg.r + bg.g + bg.b > 380 ? { r: 0, g: 0, b: 0 } : { r: 255, g: 255, b: 255 });

		// size: the distance from the top of the tallest letters to the baseline is about 72% of the font size
		const size = measureSize(line, data, W, H, bg);
		const stroke = edge ? (2 * ink) / edge : 0;
		const weight = stroke / size;
		return { bg, color, size, bold: weight > 0.104, weight };
	}

	/* ---------- Text layers ---------- */

	const measureCtx = makeCanvas(4, 4).getContext('2d');

	function buildTexts() {
		texts = [];
		if(!ocr || !optText.checked) return;
		const ctx = src.getContext('2d', { willReadFrequently: true });
		const data = ctx.getImageData(0, 0, src.width, src.height).data;
		const segs = ocr.lines;
		const info = segs.map((l) => analyse(l, data, src.width, src.height));
		const r1 = (v) => Math.round(v * 10) / 10;

		if(mode === 'lines') {
			segs.forEach((l, i) => {
				texts.push({
					id: i,
					text: l.text,
					lineColors: [info[i].color],
					widths: [l.bbox.x1 - l.bbox.x0],
					x: l.bbox.x0,
					baseline: l.baseline,
					fontSize: r1(info[i].size),
					leading: 0,
					align: 'left',
					color: info[i].color,
					bold: info[i].bold,
					visible: true
				});
			});
			texts.forEach(fitWidth);
			return;
		}

		// paragraphs: stack lines that sit directly under each other with a similar size and alignment
		const order = segs.map((_, i) => i).sort((p, q) => segs[p].baseline - segs[q].baseline);
		const blocks = [];
		for(const i of order) {
			const l = segs[i],
				sz = info[i].size;
			const cx = (l.bbox.x0 + l.bbox.x1) / 2;
			let best = null;
			for(const bl of blocks) {
				const last = segs[bl[bl.length - 1]],
					lsz = info[bl[bl.length - 1]].size;
				const gap = l.baseline - last.baseline;
				if(gap < lsz * 0.8 || gap > lsz * 1.9) continue;
				if(Math.max(sz, lsz) / Math.min(sz, lsz) > 1.25) continue;
				const lcx = (last.bbox.x0 + last.bbox.x1) / 2;
				const leftOk = Math.abs(l.bbox.x0 - last.bbox.x0) < sz * 0.6;
				const centerOk = Math.abs(cx - lcx) < sz * 0.6;
				const overlap = Math.min(l.bbox.x1, last.bbox.x1) - Math.max(l.bbox.x0, last.bbox.x0);
				if((leftOk || centerOk) && overlap > 0) {
					best = bl;
					break;
				}
			}
			if(best) best.push(i);
			else blocks.push([i]);
		}

		blocks.forEach((idx, id) => {
			const ls = idx.map((i) => segs[i]);
			const gaps = [];
			for(let j = 1; j < ls.length; j++) gaps.push(ls[j].baseline - ls[j - 1].baseline);
			const lefts = ls.map((l) => l.bbox.x0),
				centers = ls.map((l) => (l.bbox.x0 + l.bbox.x1) / 2);
			const spread = (a) => Math.max(...a) - Math.min(...a);
			const center = ls.length > 1 && spread(centers) < spread(lefts) * 0.5;
			const size = median(idx.map((i) => info[i].size));
			texts.push({
				id,
				text: ls.map((l) => l.text).join('\n'),
				lineColors: idx.map((i) => info[i].color),
				widths: ls.map((l) => l.bbox.x1 - l.bbox.x0),
				x: center ? median(centers) : Math.min(...lefts),
				baseline: ls[0].baseline,
				fontSize: r1(size),
				leading: gaps.length ? r1(median(gaps)) : 0,
				align: center ? 'center' : 'left',
				color: info[idx[0]].color,
				bold: idx.filter((i) => info[i].bold).length > idx.length / 2,
				visible: true
			});
		});
		texts.forEach(fitWidth);
	}

	// squeeze or stretch the text a little so it is as wide as in the original, even when the font differs
	function fitWidth(t) {
		const n = textLines(t).length;
		t.hScales = new Array(n).fill(1);
		t.hScale = 1;
		if(!optFit.checked) return;
		measureCtx.font = textFont(t);
		textLines(t).forEach((line, i) => {
			const w = measureCtx.measureText(line).width;
			if(w && t.widths && t.widths[i]) t.hScales[i] = Math.round(Math.max(0.75, Math.min(1.2, t.widths[i] / w)) * 1000) / 1000;
		});
		t.hScale = median(t.hScales);
	}

	function lineScale(t, i) {
		return (t.hScales && t.hScales[i]) || t.hScale || 1;
	}

	function lineColor(t, i) {
		return (t.lineColors && t.lineColors[i]) || t.color;
	}

	function textLines(t) {
		return t.text.split('\n');
	}

	function textFont(t) {
		return fontWeight(t.bold) + ' ' + t.fontSize + 'px ' + fontInfo(t.bold).css;
	}

	// draw a text layer into its own canvas (used for the preview and as the layer's pixels in the PSD)
	function rasterText(t) {
		const lines = textLines(t);
		const lead = t.leading || t.fontSize * 1.2;
		measureCtx.font = textFont(t);
		let w = 1, asc = t.fontSize * 0.9, desc = t.fontSize * 0.3;
		lines.forEach((s, i) => {
			const m = measureCtx.measureText(s || ' ');
			w = Math.max(w, Math.ceil((m.actualBoundingBoxRight || m.width) * lineScale(t, i)) + 2);
			if(m.actualBoundingBoxAscent) asc = Math.max(asc, m.actualBoundingBoxAscent);
			if(m.actualBoundingBoxDescent) desc = Math.max(desc, m.actualBoundingBoxDescent);
		});
		const pad = 2;
		const center = t.align === 'center';
		const top = Math.floor(t.baseline - asc - pad);
		const height = Math.ceil(asc + desc + lead * (lines.length - 1) + pad * 2);
		const c = makeCanvas(w + pad * 2, height);
		const ctx = c.getContext('2d');
		ctx.font = textFont(t);
		ctx.fillStyle = toHex(t.color);
		ctx.textBaseline = 'alphabetic';
		ctx.textAlign = center ? 'center' : 'left';
		lines.forEach((s, i) => {
			const hs = lineScale(t, i);
			ctx.setTransform(hs, 0, 0, 1, 0, 0);
			ctx.fillStyle = toHex(lineColor(t, i));
			ctx.fillText(s, (center ? c.width / 2 : pad) / hs, t.baseline - top + lead * i);
		});
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		return { canvas: c, left: Math.round(center ? t.x - c.width / 2 : t.x - pad), top };
	}

	/* ---------- Removing text from the background ---------- */

	function removeText() {
		const W = src.width,
			H = src.height;
		const out = copyCanvas(src);
		const ctx = out.getContext('2d', { willReadFrequently: true });
		const img = ctx.getImageData(0, 0, W, H),
			d = img.data;

		for(const l of ocr.lines) {
			const h = l.bbox.y1 - l.bbox.y0;
			const pad = Math.max(3, Math.round(h * 0.18));
			const rx0 = Math.max(1, Math.floor(l.bbox.x0) - pad),
				ry0 = Math.max(1, Math.floor(l.bbox.y0) - pad),
				rx1 = Math.min(W - 2, Math.ceil(l.bbox.x1) + pad),
				ry1 = Math.min(H - 2, Math.ceil(l.bbox.y1) + pad);
			const rw = rx1 - rx0 + 1,
				rh = ry1 - ry0 + 1;
			if(rw < 2 || rh < 2) continue;

			// local background from the region's border
			const ring = [[], [], []];
			for(let x = rx0; x <= rx1; x++)
				for(const y of [ry0, ry1]) {
					const i = (y * W + x) * 4;
					ring[0].push(d[i]); ring[1].push(d[i + 1]); ring[2].push(d[i + 2]);
				}
			for(let y = ry0; y <= ry1; y++)
				for(const x of [rx0, rx1]) {
					const i = (y * W + x) * 4;
					ring[0].push(d[i]); ring[1].push(d[i + 1]); ring[2].push(d[i + 2]);
				}
			const bg = [median(ring[0]), median(ring[1]), median(ring[2])];

			// mask: pixels that differ from the background, only inside the word boxes
			let mask = new Uint8Array(rw * rh);
			for(const wb of l.words) {
				const wx0 = Math.max(rx0, Math.floor(wb.x0) - 2),
					wy0 = Math.max(ry0, Math.floor(wb.y0) - 2),
					wx1 = Math.min(rx1, Math.ceil(wb.x1) + 2),
					wy1 = Math.min(ry1, Math.ceil(wb.y1) + 2);
				for(let y = wy0; y <= wy1; y++)
					for(let x = wx0; x <= wx1; x++) {
						const i = (y * W + x) * 4;
						const diff = Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]);
						if(diff > 45) mask[(y - ry0) * rw + (x - rx0)] = 1;
					}
			}
			// grow the mask so anti-aliased edges and shadows go too
			const grow = Math.max(1, Math.round(h * 0.07));
			for(let g = 0; g < grow; g++) {
				const next = mask.slice();
				for(let y = 1; y < rh - 1; y++)
					for(let x = 1; x < rw - 1; x++) {
						const k = y * rw + x;
						if(!mask[k] && (mask[k - 1] || mask[k + 1] || mask[k - rw] || mask[k + rw])) next[k] = 1;
					}
				mask = next;
			}
			// keep the outer border as known pixels
			for(let x = 0; x < rw; x++) mask[x] = mask[(rh - 1) * rw + x] = 0;
			for(let y = 0; y < rh; y++) mask[y * rw] = mask[y * rw + rw - 1] = 0;

			// fill the masked pixels from the outside in, using the average of known neighbours
			const filled = [];
			let remaining = mask.reduce((s, v) => s + v, 0);
			let guard = 0;
			while(remaining > 0 && guard++ < 400) {
				const batch = [];
				for(let y = 1; y < rh - 1; y++)
					for(let x = 1; x < rw - 1; x++) {
						const k = y * rw + x;
						if(!mask[k]) continue;
						let r = 0, g = 0, b = 0, n = 0;
						for(let dy = -1; dy <= 1; dy++)
							for(let dx = -1; dx <= 1; dx++) {
								if(!dx && !dy) continue;
								const kk = k + dy * rw + dx;
								if(mask[kk]) continue;
								const i = ((ry0 + y + dy) * W + rx0 + x + dx) * 4;
								r += d[i]; g += d[i + 1]; b += d[i + 2]; n++;
							}
						if(n >= 2 || (n && guard > 3)) batch.push(k, r / n, g / n, b / n);
					}
				if(!batch.length) break;
				for(let j = 0; j < batch.length; j += 4) {
					const k = batch[j],
						y = (k / rw) | 0,
						x = k - y * rw;
					const i = ((ry0 + y) * W + rx0 + x) * 4;
					d[i] = batch[j + 1]; d[i + 1] = batch[j + 2]; d[i + 2] = batch[j + 3];
					mask[k] = 0;
					filled.push(k);
					remaining--;
				}
			}
			// soften the filled area slightly so it blends in
			for(let pass = 0; pass < 2; pass++)
				for(const k of filled) {
					const y = (k / rw) | 0,
						x = k - y * rw;
					if(x < 1 || y < 1 || x >= rw - 1 || y >= rh - 1) continue;
					const i = ((ry0 + y) * W + rx0 + x) * 4;
					for(let c = 0; c < 3; c++) {
						d[i + c] = (d[i + c] * 4 + d[i - 4 + c] + d[i + 4 + c] + d[i - W * 4 + c] + d[i + W * 4 + c]) / 8;
					}
				}
		}
		ctx.putImageData(img, 0, 0);
		return out;
	}

	/* ---------- Subject cut-out ---------- */

	// Split the cut-out into separate objects: pixels that touch belong to the same object.
	// The work is done on a small copy so it stays fast for large images.
	function splitObjects(cnv) {
		const W = cnv.width,
			H = cnv.height;
		const f = Math.min(1, 900 / Math.max(W, H));
		const w = Math.max(1, Math.round(W * f)),
			h = Math.max(1, Math.round(H * f));
		const small = makeCanvas(w, h);
		small.getContext('2d').drawImage(cnv, 0, 0, w, h);
		const sd = small.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
		const lab = new Int32Array(w * h);
		const areas = [0];
		const stack = [];
		let next = 0;
		for(let i = 0; i < w * h; i++) {
			if(lab[i] || sd[i * 4 + 3] < 110) continue;
			next++;
			let area = 0;
			lab[i] = next;
			stack.push(i);
			while(stack.length) {
				const k = stack.pop();
				area++;
				const x = k % w,
					y = (k - x) / w;
				for(let dy = -1; dy <= 1; dy++)
					for(let dx = -1; dx <= 1; dx++) {
						const nx = x + dx,
							ny = y + dy;
						if(nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
						const n = ny * w + nx;
						if(!lab[n] && sd[n * 4 + 3] >= 110) {
							lab[n] = next;
							stack.push(n);
						}
					}
			}
			areas.push(area);
		}
		// ignore specks and thin leftovers
		const minArea = Math.max(80, w * h * 0.0025);
		const keep = new Uint8Array(next + 1);
		for(let l = 1; l <= next; l++) keep[l] = areas[l] >= minArea ? 1 : 0;
		for(let i = 0; i < lab.length; i++)
			if(!keep[lab[i]]) lab[i] = 0;
		// grow each object by 2 cells so soft edges (hair, shadows) stay with it
		for(let g = 0; g < 2; g++) {
			const copy = lab.slice();
			for(let y = 0; y < h; y++)
				for(let x = 0; x < w; x++) {
					const k = y * w + x;
					if(copy[k]) continue;
					const nb = (x > 0 && copy[k - 1]) || (x < w - 1 && copy[k + 1]) || (y > 0 && copy[k - w]) || (y < h - 1 && copy[k + w]);
					if(nb) lab[k] = nb;
				}
		}
		// cut each object out of the full-size image
		const full = cnv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
		const boxes = new Map();
		for(let y = 0; y < h; y++)
			for(let x = 0; x < w; x++) {
				const l = lab[y * w + x];
				if(!l) continue;
				const b = boxes.get(l) || { x0: x, y0: y, x1: x, y1: y };
				b.x0 = Math.min(b.x0, x); b.y0 = Math.min(b.y0, y);
				b.x1 = Math.max(b.x1, x); b.y1 = Math.max(b.y1, y);
				boxes.set(l, b);
			}
		const list = [];
		for(const [l, b] of boxes) {
			const X0 = Math.max(0, Math.floor(b.x0 / f)),
				Y0 = Math.max(0, Math.floor(b.y0 / f)),
				X1 = Math.min(W - 1, Math.ceil((b.x1 + 1) / f)),
				Y1 = Math.min(H - 1, Math.ceil((b.y1 + 1) / f));
			const out = makeCanvas(X1 - X0 + 1, Y1 - Y0 + 1);
			const octx = out.getContext('2d');
			const img = octx.createImageData(out.width, out.height),
				d = img.data;
			let solid = 0;
			for(let y = Y0; y <= Y1; y++) {
				const sy = Math.min(h - 1, Math.floor(y * f));
				for(let x = X0; x <= X1; x++) {
					if(lab[sy * w + Math.min(w - 1, Math.floor(x * f))] !== l) continue;
					const i = (y * W + x) * 4,
						o = ((y - Y0) * out.width + (x - X0)) * 4;
					d[o] = full[i]; d[o + 1] = full[i + 1]; d[o + 2] = full[i + 2]; d[o + 3] = full[i + 3];
					if(full[i + 3] > 200) solid++;
				}
			}
			if(solid < 400) continue;
			octx.putImageData(img, 0, 0);
			list.push({ canvas: out, left: X0, top: Y0, area: areas[l], visible: true });
		}
		list.sort((a, b) => b.area - a.area);
		// the biggest object is usually the person or product; the rest are separate elements
		list.forEach((o, i) => (o.name = i === 0 ? 'Person / main subject' : 'Element ' + i));
		return list;
	}

	async function makeSubject(id) {
		subjectBusy = true;
		renderLayers();
		try {
			setStatus('Loading the people & product finder (the first time takes a while)', true);
			setProgress(0.05);
			const mod = await import(PATHS.subject);
			const base = baseCanvas();
			const blob = await new Promise((r) => base.toBlob(r, 'image/png'));
			const out = await mod.removeBackground(blob, {
				proxyToWorker: false,
				progress: (key, cur, total) => {
					if(id !== runId) return;
					if(/fetch/.test(key)) setStatus('Downloading the people & product finder · ' + Math.round((cur / total) * 100) + '%', true);
					else setStatus('Cutting out people & products', true);
					setProgress(total ? cur / total : 0.5);
				}
			});
			if(id !== runId) return;
			const bmp = await createImageBitmap(out);
			const c = makeCanvas(src.width, src.height);
			c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
			subject = c;
			objects = splitObjects(c);
		} catch (e) {
			if(id === runId) {
				optSubject.checked = false;
				showError('People and products could not be cut out. This needs an internet connection the first time, to download the AI model. Your other layers are fine.');
			}
		} finally {
			subjectBusy = false;
			if(id === runId) {
				setProgress(null);
				refresh();
				runSplit(id);
			}
		}
	}

	// the picture the layers are cut from: text already removed when text is turned into editable text
	function baseCanvas() {
		return optText.checked && clean ? clean : src;
	}

	// find icons, logos, cards… and build the background without them and without the person
	async function runSplit(id) {
		if(!src || busy || subjectBusy || splitBusy) return;
		if(!optElements.checked && !optBg.checked) {
			splitRes = null;
			splitKey = '';
			return refresh();
		}
		const key = [optText.checked && clean ? 'c' : 's', optSubject.checked ? objects.length : 'x', optElements.checked ? 'e' : '-', optBg.checked ? 'b' : '-'].join('');
		if(splitRes && key === splitKey) return refresh();
		if(!window.PsdSplit) return refresh();
		splitBusy = true;
		updateButtons();
		setStatus('Finding icons, logos and graphics', true);
		await new Promise((r) => setTimeout(r, 30));
		try {
			const ex = optSubject.checked ? objects.map((o) => ({ canvas: o.canvas, left: o.left, top: o.top })) : [];
			const res = PsdSplit.split({ base: baseCanvas(), mk: makeCanvas, exclude: ex, noElements: !optElements.checked });
			res.elements.forEach((e) => {
				e.visible = true;
			});
			if(id !== runId) return;
			splitRes = res;
			splitKey = key;
		} catch(e) {
			splitRes = null;
			splitKey = '';
			if(id === runId) showError('Icons and graphics could not be split into layers. Your other layers are fine.');
		} finally {
			splitBusy = false;
			if(id === runId) refresh();
		}
	}

	/* ---------- Main flow ---------- */

	async function process(reOcr) {
		if(!src) return;
		const id = ++runId;
		busy = true;
		clearError();
		updateButtons();
		setProgress(0.02);
		try {
			const needText = optText.checked;
			if(needText && (reOcr || !ocr || ocr.key !== LANG)) {
				clean = null;
				const lines = await runOcr();
				if(id !== runId) return;
				ocr = { key: LANG, lines };
			}
			if(needText && !clean && ocr.lines.length) {
				setStatus('Removing text from the background', true);
				setProgress(0.85);
				await new Promise((r) => setTimeout(r, 20));
				clean = removeText();
			}
			if(id !== runId) return;
			buildTexts();
		} catch (e) {
			if(id !== runId) return;
			showError('Text could not be found in this image. You can still download it as a PSD with image layers.');
			ocr = { key: LANG, lines: [] };
			texts = [];
		}
		busy = false;
		setProgress(null);
		refresh();
		if(optSubject.checked && !subject && !subjectBusy) makeSubject(id);
		else runSplit(id);
	}

	function refresh() {
		renderPreview();
		renderLayers();
		updateButtons();
		summary();
	}

	function summary() {
		if(!src) return setStatus('Add an image to get started');
		if(busy || subjectBusy || splitBusy) return;
		const n = layerList().length;
		const t = texts.length;
		let msg = 'Ready · ' + n + ' layer' + (n === 1 ? '' : 's');
		if(optText.checked) msg += t ? ' · ' + t + ' editable text' : ' · no text found';
		setStatus(msg);
	}

	function updateButtons() {
		dlBtn.disabled = !src || busy || subjectBusy || splitBusy;
		redoBtn.disabled = !src || busy;
		clearBtn.disabled = !src;
	}

	/* ---------- Layer list (top to bottom, like Photoshop) ---------- */

	function layerList() {
		if(!src) return [];
		const list = []; // top to bottom
		if(optText.checked) texts.forEach((t) => list.push({ type: 'text', t }));
		const useAi = optSubject.checked;
		if(useAi && objects.length) {
			const p = objects[0];
			list.push({ type: 'image', key: 'person', group: 'person', ref: p, name: 'Person', canvas: p.canvas, left: p.left, top: p.top });
		}
		if(useAi) objects.slice(1).forEach((o, i) => list.push({ type: 'image', key: 'cut', group: 'graphics', ref: o, name: 'Cut-out ' + (i + 1), canvas: o.canvas, left: o.left, top: o.top }));
		if(optElements.checked && splitRes) splitRes.elements.forEach((e) => list.push({ type: 'image', key: 'el', group: 'graphics', ref: e, name: e.name, canvas: e.canvas, left: e.left, top: e.top }));
		if(optBg.checked) {
			const bg = splitRes ? splitRes.background : baseCanvas();
			list.push({ type: 'image', key: 'background', group: 'bg', ref: bgRef, name: 'Background image', canvas: bg, left: 0, top: 0 });
		}
		return list;
	}

	function thumb(cnv, size) {
		const c = makeCanvas(size, size);
		const r = Math.min(size / cnv.width, size / cnv.height);
		const w = cnv.width * r,
			h = cnv.height * r;
		c.getContext('2d').drawImage(cnv, (size - w) / 2, (size - h) / 2, w, h);
		return c;
	}

	function renderLayers() {
		layersEl.innerHTML = '';
		const list = layerList();
		layerCount.textContent = list.length ? list.length + ' layer' + (list.length === 1 ? '' : 's') : '';
		if(!list.length) {
			const e = document.createElement('div');
			e.className = 'ps-empty';
			e.textContent = 'The layers of your PSD appear here. You can rename text, change its size and colour, or hide layers before you download.';
			layersEl.appendChild(e);
			return;
		}
		if(optText.checked && texts.length) layersEl.appendChild(groupHead('Text', texts.length));
		const gCount = list.filter((L) => L.group === 'graphics').length;
		let gDone = false;
		for(const L of list) {
			if(L.group === 'graphics' && !gDone) {
				gDone = true;
				layersEl.appendChild(groupHead('Icons & graphics', gCount));
			}
			layersEl.appendChild(L.type === 'text' ? textRow(L.t) : imageRow(L));
		}
		if(splitBusy) {
			const r = document.createElement('div');
			r.className = 'ps-layer ps-pending';
			r.innerHTML = '<span class="mini-spinner"></span><span>Icons & graphics — working…</span>';
			layersEl.appendChild(r);
		}
		if(optSubject.checked && !subject && subjectBusy) {
			const r = document.createElement('div');
			r.className = 'ps-layer ps-pending';
			r.innerHTML = '<span class="mini-spinner"></span><span>Person / product layer — ' + (subjectBusy ? 'working…' : 'waiting') + '</span>';
			layersEl.insertBefore(r, layersEl.querySelector('[data-key="background"]'));
		}
	}

	function groupHead(name, n) {
		const h = document.createElement('div');
		h.className = 'ps-group';
		h.innerHTML = '<i class="fa-regular fa-folder-open"></i><span></span><span class="ps-group-n"></span>';
		h.children[1].textContent = name;
		h.children[2].textContent = n + ' layer' + (n === 1 ? '' : 's');
		return h;
	}

	function eyeBtn(on, onClick) {
		const b = document.createElement('button');
		b.type = 'button';
		b.className = 'ps-eye' + (on ? '' : ' off');
		b.title = on ? 'Hide layer' : 'Show layer';
		b.innerHTML = on ? '<i class="fa-regular fa-eye"></i>' : '<i class="fa-regular fa-eye-slash"></i>';
		b.addEventListener('click', onClick);
		return b;
	}

	function imageRow(L) {
		const row = document.createElement('div');
		row.className = 'ps-layer';
		row.dataset.key = L.key;
		row.appendChild(eyeBtn(L.ref.visible, () => {
			L.ref.visible = !L.ref.visible;
			refresh();
		}));
		const th = thumb(L.canvas, 40);
		th.className = 'ps-thumb' + (L.key === 'background' ? '' : ' ps-checker');
		row.appendChild(th);
		const nm = document.createElement('div');
		nm.className = 'ps-name';
		nm.innerHTML = '<strong></strong><small></small>';
		nm.firstChild.textContent = L.name;
		const isSmart = L.key === 'person' && optSmart.checked;
		nm.lastChild.textContent = L.key === 'person' ? (isSmart ? 'Smart object (.psb) · full size' : 'Image layer') :
			L.key === 'background' ? 'Image layer · person & graphics removed' :
			L.key === 'cut' ? 'Image layer · cut out' : 'Image layer';
		if(isSmart) row.classList.add('ps-smart');
		if(L.group === 'graphics') row.classList.add('ps-in-group');
		row.appendChild(nm);
		return row;
	}

	function textRow(t) {
		const row = document.createElement('div');
		row.className = 'ps-layer ps-text-layer';
		row.dataset.id = t.id;
		row.appendChild(eyeBtn(t.visible, () => {
			t.visible = !t.visible;
			refresh();
		}));
		const icon = document.createElement('span');
		icon.className = 'ps-t';
		icon.textContent = 'T';
		row.appendChild(icon);

		const body = document.createElement('div');
		body.className = 'ps-text-body';
		const input = document.createElement(t.text.includes('\n') ? 'textarea' : 'input');
		input.className = 'ps-text-input';
		if(input.tagName === 'TEXTAREA') input.rows = Math.min(4, t.text.split('\n').length);
		input.value = t.text;
		input.spellcheck = false;
		input.addEventListener('input', () => {
			t.text = input.value;
			renderPreview();
		});
		body.appendChild(input);

		const ctl = document.createElement('div');
		ctl.className = 'ps-text-ctl';
		const size = document.createElement('input');
		size.type = 'number';
		size.min = 4;
		size.max = 1000;
		size.step = 0.5;
		size.value = t.fontSize;
		size.className = 'ps-size';
		size.title = 'Font size (px)';
		size.addEventListener('input', () => {
			const v = parseFloat(size.value);
			if(v >= 4) {
				if(t.leading) t.leading = Math.round((t.leading * v) / t.fontSize);
				t.fontSize = v;
				renderPreview();
			}
		});
		const color = document.createElement('input');
		color.type = 'color';
		color.value = toHex(t.color);
		color.className = 'ps-color';
		color.title = 'Text colour';
		color.addEventListener('input', () => {
			t.color = fromHex(color.value);
			t.lineColors = null;
			renderPreview();
		});
		const bold = document.createElement('button');
		bold.type = 'button';
		bold.className = 'ps-bold' + (t.bold ? ' active' : '');
		bold.title = 'Bold';
		bold.textContent = 'B';
		bold.addEventListener('click', () => {
			t.bold = !t.bold;
			bold.classList.toggle('active', t.bold);
			renderPreview();
		});
		const px = document.createElement('span');
		px.className = 'ps-unit';
		px.textContent = 'px';
		const del = document.createElement('button');
		del.type = 'button';
		del.className = 'ps-del';
		del.title = 'Remove this text layer';
		del.innerHTML = '<i class="fa-solid fa-xmark"></i>';
		del.addEventListener('click', () => {
			texts = texts.filter((x) => x !== t);
			refresh();
		});
		ctl.append(size, px, color, bold, del);
		body.appendChild(ctl);
		row.appendChild(body);
		row.addEventListener('mouseenter', () => highlight(t.id, true));
		row.addEventListener('mouseleave', () => highlight(t.id, false));
		return row;
	}

	/* ---------- Preview ---------- */

	function composite(target) {
		const ctx = target.getContext('2d');
		ctx.clearRect(0, 0, target.width, target.height);
		const list = layerList().reverse(); // bottom first
		for(const L of list) {
			if(L.type === 'image') {
				if(L.ref.visible) ctx.drawImage(L.canvas, L.left || 0, L.top || 0);
			} else if(L.t.visible && L.t.text.trim()) {
				const r = rasterText(L.t);
				ctx.drawImage(r.canvas, r.left, r.top);
			}
		}
	}

	function renderPreview() {
		if(!src) return;
		canvas.width = src.width;
		canvas.height = src.height;
		if(view === 'original') canvas.getContext('2d').drawImage(src, 0, 0);
		else composite(canvas);
		drawHits();
	}

	function drawHits() {
		hitEl.innerHTML = '';
		if(view !== 'layers' || !optText.checked) return;
		for(const t of texts) {
			if(!t.visible) continue;
			const r = rasterText(t);
			const b = document.createElement('span');
			b.className = 'ps-hitbox';
			b.dataset.id = t.id;
			b.style.left = (r.left / src.width) * 100 + '%';
			b.style.top = (r.top / src.height) * 100 + '%';
			b.style.width = (r.canvas.width / src.width) * 100 + '%';
			b.style.height = (r.canvas.height / src.height) * 100 + '%';
			b.title = 'Edit this text';
			b.addEventListener('click', () => {
				const row = layersEl.querySelector('.ps-text-layer[data-id="' + t.id + '"]');
				if(!row) return;
				row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
				row.querySelector('.ps-text-input').focus();
			});
			hitEl.appendChild(b);
		}
	}

	function highlight(id, on) {
		const b = hitEl.querySelector('[data-id="' + id + '"]');
		if(b) b.classList.toggle('active', on);
	}

	/* ---------- PSD ---------- */

	function uuid() {
		if(window.crypto && crypto.randomUUID) return crypto.randomUUID();
		return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
			const r = (Math.random() * 16) | 0;
			return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
		});
	}

	// a normal pixel layer (icons, logos, graphics, background)
	function pixelLayer(name, cnv, hidden, left, top) {
		return { name, hidden, canvas: cnv, left: left || 0, top: top || 0 };
	}

	// The person as a smart object. Photoshop opens a smart object's contents as a .psb file and
	// updates the smart object when that file is saved, so the contents are written as a real PSB.
	// The contents are the FULL size of the design (not trimmed to the person), so a replacement
	// photo can be dropped in without anything being cut off.
	function smartLayer(name, o, hidden, linked) {
		const W = src.width,
			H = src.height;
		const full = makeCanvas(W, H);
		full.getContext('2d').drawImage(o.canvas, o.left, o.top);
		const buf = agPsd.writePsd(
			{ width: W, height: H, canvas: full, children: [{ name: 'Person', left: 0, top: 0, canvas: full }] },
			{ psb: true, generateThumbnail: false }
		);
		const id = uuid();
		linked.push({
			id,
			name: name.replace(/[^\w ()-]/g, '') + '.psb',
			type: '8BPB',
			creator: '8BIM',
			data: new Uint8Array(buf)
		});
		const layer = pixelLayer(name, full, hidden, 0, 0);
		layer.placedLayer = {
			id,
			placed: id,
			type: 'raster',
			transform: [0, 0, W, 0, W, H, 0, H],
			width: W,
			height: H,
			resolution: { units: 'Density', value: 72 }
		};
		return layer;
	}

	// one colour per line, e.g. a heading whose middle line is a different colour
	function colorRuns(t) {
		const lines = textLines(t);
		if(lines.length < 2) return undefined;
		const same = lines.every((_, i) => toHex(lineColor(t, i)) === toHex(lineColor(t, 0)) && lineScale(t, i) === lineScale(t, 0));
		if(same) return undefined;
		return lines.map((line, i) => ({
			length: line.length + (i < lines.length - 1 ? 1 : 0),
			style: { fillColor: lineColor(t, i), horizontalScale: lineScale(t, i) }
		}));
	}

	async function buildPsd() {
		const W = src.width,
			H = src.height;
		const linked = [];
		const children = []; // bottom first
		const list = layerList().filter((L) => L.type === 'image').reverse(); // bottom first
		const bg = list.find((L) => L.key === 'background');
		if(bg) children.push(pixelLayer(bg.name, bg.canvas, !bg.ref.visible));
		const gl = list.filter((L) => L.group === 'graphics');
		if(gl.length) children.push({ name: 'Icons & graphics', opened: true, children: gl.map((L) => pixelLayer(L.name, L.canvas, !L.ref.visible, L.left, L.top)) });
		const person = list.find((L) => L.key === 'person');
		if(person) children.push(optSmart.checked ? smartLayer(person.name, person.ref, !person.ref.visible, linked) : pixelLayer(person.name, person.canvas, !person.ref.visible, person.left, person.top));

		const tl = texts.filter((t) => t.text.trim());
		if(optText.checked && tl.length) {
			children.push({
				name: 'Text',
				opened: true,
				children: tl.slice().reverse().map((t) => {
					const r = rasterText(t);
					const f = fontInfo(t.bold);
					return {
						name: t.text.split('\n')[0].slice(0, 60),
						hidden: !t.visible,
						left: r.left,
						top: r.top,
						canvas: r.canvas,
						text: {
							text: t.text,
							transform: [1, 0, 0, 1, Math.round(t.x * 100) / 100, Math.round(t.baseline * 100) / 100],
							antiAlias: 'smooth',
							style: {
								font: { name: f.ps },
								fontSize: t.fontSize,
								fillColor: t.color,
								autoLeading: !t.leading,
								leading: t.leading || undefined,
								horizontalScale: t.hScale || 1
							},
							styleRuns: colorRuns(t),
							paragraphStyle: { justification: t.align === 'center' ? 'center' : 'left' }
						}
					};
				})
			});
		}

		const comp = makeCanvas(W, H);
		const cctx = comp.getContext('2d');
		cctx.fillStyle = '#fff';
		cctx.fillRect(0, 0, W, H);
		composite(comp);
		const psd = { width: W, height: H, canvas: comp, children };
		if(linked.length) psd.linkedFiles = linked;
		return psd;
	}

	async function download() {
		if(!src) return;
		clearError();
		setStatus('Building your PSD', true);
		dlBtn.disabled = true;
		await new Promise((r) => setTimeout(r, 30));
		try {
			if(!window.agPsd) throw new Error('ag-psd missing');
			const buf = agPsd.writePsd(await buildPsd(), { invalidateTextLayers: true, generateThumbnail: true });
			const blob = new Blob([buf], { type: 'image/vnd.adobe.photoshop' });
			const a = document.createElement('a');
			a.href = URL.createObjectURL(blob);
			a.download = fileName + '.psd';
			document.body.appendChild(a);
			a.click();
			a.remove();
			setTimeout(() => URL.revokeObjectURL(a.href), 2000);
			setStatus('Downloaded ' + fileName + '.psd · ' + (blob.size / 1048576).toFixed(1) + ' MB');
		} catch (e) {
			showError(/ag-psd/.test(String(e && e.message)) ?
				'The PSD writer did not load. Check that assets/vendors/ag-psd/ag-psd.min.js exists.' :
				'The PSD could not be created. Try a smaller image.');
			summary();
		}
		updateButtons();
	}

	/* ---------- Loading an image ---------- */

	function isImage(f) {
		return /^image\//.test(f.type) || /\.(jpe?g|jfif|png|webp|bmp|gif)$/i.test(f.name);
	}

	function loadFile(file) {
		clearError();
		if(!file) return;
		if(!isImage(file)) return showError('Please choose an image: JPG, PNG, WebP, BMP or GIF.');
		const url = URL.createObjectURL(file);
		const img = new Image();
		img.onload = () => {
			URL.revokeObjectURL(url);
			let w = img.naturalWidth,
				h = img.naturalHeight;
			const r = Math.min(1, MAX_SIDE / Math.max(w, h));
			if(r < 1) showError('This image is very large, so it was reduced to ' + Math.round(w * r) + ' × ' + Math.round(h * r) + ' px.');
			src = makeCanvas(w * r, h * r);
			src.getContext('2d').drawImage(img, 0, 0, src.width, src.height);
			fileName = (file.name || 'pasted-image').replace(/\.[^.]+$/, '') || 'image';
			ocr = clean = subject = null;
			objects = [];
			texts = [];
			bgRef = { visible: true };
			splitRes = null;
			splitKey = '';
			placeholder.classList.add('is-hidden');
			canvasWrap.classList.remove('is-hidden');
			stage.classList.add('compact');
			imgInfo.textContent = src.width + ' × ' + src.height;
			busy = true;
			setStatus('Opening image', true);
			renderPreview();
			renderLayers();
			updateButtons();
			process(true);
		};
		img.onerror = () => {
			URL.revokeObjectURL(url);
			showError('This file could not be opened as an image.');
		};
		img.src = url;
	}

	function clearAll() {
		runId++;
		src = ocr = clean = subject = null;
		objects = [];
		texts = [];
		splitRes = null;
		splitKey = '';
		busy = subjectBusy = splitBusy = false;
		canvasWrap.classList.add('is-hidden');
		placeholder.classList.remove('is-hidden');
		stage.classList.remove('compact');
		imgInfo.textContent = '';
		hitEl.innerHTML = '';
		setProgress(null);
		clearError();
		refresh();
	}

	/* ---------- Events ---------- */

	stage.addEventListener('click', () => fileInput.click());
	fileInput.addEventListener('change', () => {
		loadFile(fileInput.files[0]);
		fileInput.value = '';
	});
	['dragenter', 'dragover'].forEach((ev) => stage.addEventListener(ev, (e) => {
		e.preventDefault();
		stage.classList.add('drag');
	}));
	['dragleave', 'drop'].forEach((ev) => stage.addEventListener(ev, (e) => {
		e.preventDefault();
		stage.classList.remove('drag');
	}));
	stage.addEventListener('drop', (e) => loadFile(e.dataTransfer.files[0]));
	document.addEventListener('paste', (e) => {
		if(/INPUT|TEXTAREA/.test(e.target.tagName)) return;
		const f = Array.from((e.clipboardData && e.clipboardData.files) || []).find(isImage);
		if(f) {
			e.preventDefault();
			loadFile(f);
		}
	});

	modeBox.addEventListener('click', (e) => {
		const btn = e.target.closest('.mode-btn');
		if(!btn || btn.dataset.mode === mode) return;
		modeBox.querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', b === btn));
		mode = btn.dataset.mode;
		if(src && !busy) {
			buildTexts();
			refresh();
		}
	});

	viewBox.addEventListener('click', (e) => {
		const btn = e.target.closest('.mode-btn');
		if(!btn || btn.dataset.view === view) return;
		viewBox.querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', b === btn));
		view = btn.dataset.view;
		renderPreview();
	});

	optText.addEventListener('change', () => process(false));
	optElements.addEventListener('change', () => (src && !busy ? runSplit(runId) : refresh()));
	optBg.addEventListener('change', () => (src && !busy ? runSplit(runId) : refresh()));
	optSmart.addEventListener('change', refresh);
	optFit.addEventListener('change', () => {
		texts.forEach(fitWidth);
		refresh();
	});
	optSubject.addEventListener('change', () => {
		if(optSubject.checked && src && !subject && !subjectBusy) makeSubject(runId);
		else if(src && !busy) runSplit(runId);
		else refresh();
	});

	redoBtn.addEventListener('click', () => {
		subject = null;
		objects = [];
		splitRes = null;
		splitKey = '';
		process(true);
	});
	dlBtn.addEventListener('click', download);
	clearBtn.addEventListener('click', clearAll);

	updateButtons();
})();
