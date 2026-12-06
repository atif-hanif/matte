(function() {
	'use strict';

	/* ---------- Paths ---------- */

	const PATHS = {
		tesseract: 'assets/vendors/tesseract/tesseract.min.js',
		tessWorker: 'assets/vendors/tesseract/worker.min.js',
		tessDir: 'assets/vendors/tesseract', // core + English are stored here
		langCdn: 'https://tessdata.projectnaptha.com/4.0.0', // other languages download once from here
		tracer: 'assets/js/image-to-illustrator-worker.js'
	};
	const abs = (p) => new URL(p, location.href).href;
	const MAX_SIDE = 6000;

	const $ = (id) => document.getElementById(id);

	const stage = $('aiStage'),
		fileInput = $('aiFileInput'),
		errBox = $('aiErr'),
		statusEl = $('aiStatus'),
		presetBox = $('aiPreset'),
		colorsEl = $('aiColors'),
		colorsOut = $('aiColorsOut'),
		detailBox = $('aiDetail'),
		smoothEl = $('aiSmooth'),
		smoothOut = $('aiSmoothOut'),
		optText = $('aiOptText'),
		optBg = $('aiOptBg'),
		optGaps = $('aiOptGaps'),
		optFit = $('aiOptFit'),
		modeBox = $('aiMode'),
		fontEl = $('aiFont'),
		langEl = $('aiLang'),
		formatEl = $('aiFormat'),
		viewBox = $('aiView');
	const placeholder = $('aiPlaceholder'),
		artWrap = $('aiArtWrap'),
		artEl = $('aiArt'),
		textSvg = $('aiTextSvg'),
		origEl = $('aiOriginal'),
		imgInfo = $('aiImgInfo'),
		progressEl = $('aiProgress'),
		barEl = $('aiBar'),
		layersEl = $('aiLayers'),
		layerCount = $('aiLayerCount');
	const clearBtn = $('aiClearBtn'),
		redoBtn = $('aiRedoBtn'),
		dlBtn = $('aiDownloadBtn');

	let src = null, // original image canvas
		fileName = 'image',
		ocr = null, // { key, lines:[...] }
		clean = null, // image with the text removed
		texts = [], // editable text objects
		trace = null, // { w, h, k (output units per traced pixel), groups:[...] }
		mode = 'lines',
		view = 'vector',
		detail = 'high',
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

	function fontInfo(bold) {
		const o = fontEl.options[fontEl.selectedIndex];
		return {
			ps: bold ? o.dataset.bold : o.value,
			css: o.dataset.css
		};
	}

	/* ---------- OCR ---------- */

	let worker = null,
		workerKey = '',
		workerPromise = null;
	const hook = { fn: null };

	async function getWorker() {
		const key = langEl.value;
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
				setStatus('Getting ' + langEl.options[langEl.selectedIndex].text + ' language data', true);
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
		const o = fontEl.options[fontEl.selectedIndex];
		const cap = parseFloat(o.dataset.cap) || 0.716,
			xh = parseFloat(o.dataset.x) || 0.519;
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
		return (t.bold ? '700 ' : '') + t.fontSize + 'px ' + fontInfo(t.bold).css;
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
			// (see-through pixels count too, so text on a transparent logo leaves transparency behind)
			const ring = [[], [], [], []];
			for(let x = rx0; x <= rx1; x++)
				for(const y of [ry0, ry1]) {
					const i = (y * W + x) * 4;
					ring[0].push(d[i]); ring[1].push(d[i + 1]); ring[2].push(d[i + 2]); ring[3].push(d[i + 3]);
				}
			for(let y = ry0; y <= ry1; y++)
				for(const x of [rx0, rx1]) {
					const i = (y * W + x) * 4;
					ring[0].push(d[i]); ring[1].push(d[i + 1]); ring[2].push(d[i + 2]); ring[3].push(d[i + 3]);
				}
			const bg = [median(ring[0]), median(ring[1]), median(ring[2]), median(ring[3])];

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
						const diff = bg[3] < 128 ? d[i + 3] : Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) + Math.abs(d[i + 3] - bg[3]);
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
						let r = 0, g = 0, b = 0, a = 0, n = 0;
						for(let dy = -1; dy <= 1; dy++)
							for(let dx = -1; dx <= 1; dx++) {
								if(!dx && !dy) continue;
								const kk = k + dy * rw + dx;
								if(mask[kk]) continue;
								const i = ((ry0 + y + dy) * W + rx0 + x + dx) * 4;
								r += d[i]; g += d[i + 1]; b += d[i + 2]; a += d[i + 3]; n++;
							}
						if(n >= 2 || (n && guard > 3)) batch.push(k, r / n, g / n, b / n, a / n);
					}
				if(!batch.length) break;
				for(let j = 0; j < batch.length; j += 5) {
					const k = batch[j],
						y = (k / rw) | 0,
						x = k - y * rw;
					const i = ((ry0 + y) * W + rx0 + x) * 4;
					d[i] = batch[j + 1]; d[i + 1] = batch[j + 2]; d[i + 2] = batch[j + 3]; d[i + 3] = batch[j + 4];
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
					for(let c = 0; c < 4; c++) {
						d[i + c] = (d[i + c] * 4 + d[i - 4 + c] + d[i + 4 + c] + d[i - W * 4 + c] + d[i + W * 4 + c]) / 8;
					}
				}
		}
		ctx.putImageData(img, 0, 0);
		return out;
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
		row.addEventListener('mouseenter', () => highlight(t, true));
		row.addEventListener('mouseleave', () => highlight(t, false));
		return row;
	}


	/* ---------- Tracing settings ---------- */

	const PRESETS = {
		logo: { colors: 8, detail: 'high', smooth: 2, blur: 0, gray: false },
		art: { colors: 16, detail: 'high', smooth: 2, blur: 0, gray: false },
		photo: { colors: 32, detail: 'medium', smooth: 3, blur: 2, gray: false },
		bw: { colors: 2, detail: 'high', smooth: 2, blur: 0, gray: true }
	};
	const DETAIL = {
		low: { side: 700, omit: 16 },
		medium: { side: 1100, omit: 8 },
		high: { side: 1600, omit: 4 },
		max: { side: 2400, omit: 1 }
	};
	const SMOOTH = [
		[0.2, 'Sharpest'],
		[0.5, 'Sharp'],
		[1, 'Balanced'],
		[2, 'Smooth'],
		[4, 'Smoothest']
	];
	let preset = 'logo',
		presetPicked = false; // once the user picks a type, new images keep it

	// guess the kind of picture from how many different colours it really uses
	function guessPreset(c) {
		const k = Math.min(1, 300 / Math.max(c.width, c.height));
		const t = makeCanvas(c.width * k, c.height * k);
		const g = t.getContext('2d', { willReadFrequently: true });
		g.drawImage(c, 0, 0, t.width, t.height);
		const d = g.getImageData(0, 0, t.width, t.height).data;
		const counts = new Map();
		let n = 0,
			gray = 0;
		for(let i = 0; i < d.length; i += 4) {
			if(d[i + 3] < 128) continue;
			n++;
			const mx = Math.max(d[i], d[i + 1], d[i + 2]),
				mn = Math.min(d[i], d[i + 1], d[i + 2]);
			if(mx - mn < 24) gray++;
			const key = (d[i] >> 4) * 256 + (d[i + 1] >> 4) * 16 + (d[i + 2] >> 4);
			counts.set(key, (counts.get(key) || 0) + 1);
		}
		if(!n) return 'logo';
		const sorted = [...counts.values()].sort((a, b) => b - a);
		let sum = 0,
			used = 0;
		for(const v of sorted) {
			sum += v;
			used++;
			if(sum >= n * 0.9) break;
		}
		if(gray > n * 0.97 && used <= 6) return 'bw';
		if(used <= 12) return 'logo';
		if(used <= 60) return 'art';
		return 'photo';
	}

	function applyPreset(p) {
		preset = p;
		setActive(presetBox, 'p', preset);
		const o = PRESETS[preset];
		colorsEl.value = o.colors;
		smoothEl.value = o.smooth;
		detail = o.detail;
		setActive(detailBox, 'd', detail);
		showSliders();
	}

	function traceOptions() {
		const p = PRESETS[preset];
		const s = SMOOTH[+smoothEl.value][0];
		return {
			colors: +colorsEl.value,
			gray: p.gray,
			blur: p.blur,
			ltres: s,
			qtres: s,
			pathomit: DETAIL[detail].omit,
			rightangle: preset !== 'photo'
		};
	}

	function showSliders() {
		colorsOut.textContent = colorsEl.value;
		smoothOut.textContent = SMOOTH[+smoothEl.value][1];
	}

	function setActive(box, attr, val) {
		box.querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', b.dataset[attr] === val));
	}

	/* ---------- Tracing in a worker ---------- */

	let tracer = null;

	function getTracer() {
		if(!tracer) tracer = new Worker(abs(PATHS.tracer));
		return tracer;
	}

	function runTrace(base, id) {
		const d = DETAIL[detail];
		// small pictures are enlarged first: tracing more pixels gives rounder curves
		const k = Math.min(detail === 'low' ? 1 : 2, d.side / Math.max(base.width, base.height));
		const c = makeCanvas(base.width * k, base.height * k);
		const ctx = c.getContext('2d', { willReadFrequently: true });
		ctx.imageSmoothingQuality = 'high';
		ctx.drawImage(base, 0, 0, c.width, c.height);
		const img = ctx.getImageData(0, 0, c.width, c.height);
		const w = getTracer();
		return new Promise((resolve, reject) => {
			w.onmessage = (ev) => {
				const m = ev.data;
				if(m.id !== id) return;
				if(m.error) reject(new Error(m.error));
				else if(m.done) resolve({ data: m.trace, img, scaleX: base.width / c.width, scaleY: base.height / c.height });
				else if(m.stage === 'colours') {
					setStatus('Finding the main colours', true);
					setProgress(0.82);
				} else if(m.stage === 'shapes') {
					setStatus('Drawing the vector shapes', true);
					setProgress(0.88);
				}
			};
			w.onerror = (e) => {
				tracer = null;
				reject(new Error(e.message || 'The tracer stopped.'));
			};
			w.postMessage({ id, width: c.width, height: c.height, buffer: img.data.buffer, opts: traceOptions() }, [img.data.buffer]);
		});
	}

	/* ---------- Geometry ---------- */

	const n2 = (v) => {
		const r = Math.round(v * 100) / 100;
		return Object.is(r, -0) ? '0' : String(r);
	};

	// turn the tracer's paths into rings of absolute segments in output pixels
	function buildGroups(res) {
		const { data } = res;
		const sx = res.scaleX,
			sy = res.scaleY;
		const groups = [];
		data.palette.forEach((c, i) => {
			if(c.a < 128) return; // see-through areas stay empty
			const layer = data.layers[i] || [];
			const shapes = [];
			let area = 0;
			for(const p of layer) {
				if(p.isholepath || !p.segments.length) continue;
				const rings = [ring(p.segments, false, sx, sy)];
				for(const hi of p.holechildren || []) {
					const hp = layer[hi];
					if(hp && hp.segments.length) rings.push(ring(hp.segments, true, sx, sy));
				}
				const bb = p.boundingbox;
				area += (bb[2] - bb[0]) * (bb[3] - bb[1]);
				shapes.push(rings);
			}
			if(!shapes.length) return;
			groups.push({
				i,
				color: toHex({ r: c.r, g: c.g, b: c.b }),
				orig: toHex({ r: c.r, g: c.g, b: c.b }),
				shapes,
				area,
				visible: true,
				bg: false
			});
		});
		// big areas first, so small details sit on top
		groups.sort((a, b) => b.area - a.area);
		markBackground(groups, res);
		return groups;
	}

	function ring(segs, reverse, sx, sy) {
		const out = [];
		if(!reverse) {
			out.push({ t: 'M', x: segs[0].x1 * sx, y: segs[0].y1 * sy });
			for(const s of segs) {
				if(s.type === 'Q') out.push({ t: 'Q', cx: s.x2 * sx, cy: s.y2 * sy, x: s.x3 * sx, y: s.y3 * sy });
				else out.push({ t: 'L', x: s.x2 * sx, y: s.y2 * sy });
			}
		} else {
			// holes run the other way round
			const last = segs[segs.length - 1];
			out.push(last.type === 'Q' ? { t: 'M', x: last.x3 * sx, y: last.y3 * sy } : { t: 'M', x: last.x2 * sx, y: last.y2 * sy });
			for(let j = segs.length - 1; j >= 0; j--) {
				const s = segs[j];
				if(s.type === 'Q') out.push({ t: 'Q', cx: s.x2 * sx, cy: s.y2 * sy, x: s.x1 * sx, y: s.y1 * sy });
				else out.push({ t: 'L', x: s.x1 * sx, y: s.y1 * sy });
			}
		}
		return out;
	}

	// the colour that fills most of the image's border is taken as the background
	function markBackground(groups, res) {
		if(!groups.length) return;
		const { img } = res;
		const W = img.width,
			H = img.height,
			d = img.data;
		const votes = new Map();
		const pick = (x, y) => {
			const i = (y * W + x) * 4;
			if(d[i + 3] < 128) return;
			let best = null,
				bd = Infinity;
			for(const g of groups) {
				const c = fromHex(g.orig);
				const dist = Math.abs(c.r - d[i]) + Math.abs(c.g - d[i + 1]) + Math.abs(c.b - d[i + 2]);
				if(dist < bd) {
					bd = dist;
					best = g;
				}
			}
			votes.set(best, (votes.get(best) || 0) + 1);
		};
		const step = Math.max(1, Math.round((W + H) / 400));
		for(let x = 0; x < W; x += step) {
			pick(x, 0);
			pick(x, H - 1);
		}
		for(let y = 0; y < H; y += step) {
			pick(0, y);
			pick(W - 1, y);
		}
		let top = null,
			tn = 0,
			all = 0;
		votes.forEach((n, g) => {
			all += n;
			if(n > tn) {
				tn = n;
				top = g;
			}
		});
		// only call it a background when it really surrounds the picture
		if(top && tn > all * 0.6) top.bg = true;
	}

	function svgPathD(rings) {
		let s = '';
		for(const r of rings) {
			for(const p of r) {
				if(p.t === 'M') s += 'M' + n2(p.x) + ' ' + n2(p.y);
				else if(p.t === 'L') s += 'L' + n2(p.x) + ' ' + n2(p.y);
				else s += 'Q' + n2(p.cx) + ' ' + n2(p.cy) + ' ' + n2(p.x) + ' ' + n2(p.y);
			}
			s += 'Z';
		}
		return s;
	}

	// PostScript and PDF only know cubic curves, so quadratic ones are converted
	function psPath(rings, ops) {
		const out = [];
		for(const r of rings) {
			let px = 0,
				py = 0;
			for(const p of r) {
				if(p.t === 'M') out.push(n2(p.x) + ' ' + n2(p.y) + ' ' + ops.m);
				else if(p.t === 'L') out.push(n2(p.x) + ' ' + n2(p.y) + ' ' + ops.l);
				else {
					const c1x = px + (2 / 3) * (p.cx - px),
						c1y = py + (2 / 3) * (p.cy - py);
					const c2x = p.x + (2 / 3) * (p.cx - p.x),
						c2y = p.y + (2 / 3) * (p.cy - p.y);
					out.push(n2(c1x) + ' ' + n2(c1y) + ' ' + n2(c2x) + ' ' + n2(c2y) + ' ' + n2(p.x) + ' ' + n2(p.y) + ' ' + ops.c);
				}
				px = p.x;
				py = p.y;
			}
			out.push(ops.h);
		}
		return out.join('\n');
	}

	function shownGroups() {
		if(!trace) return [];
		return trace.groups.filter((g) => g.visible);
	}

	function gapWidth() {
		return optGaps.checked ? Math.max(0.6, Math.min(trace.k, 2) * 0.6) : 0;
	}

	/* ---------- Text as lines ---------- */

	function fontSet() {
		const o = fontEl.options[fontEl.selectedIndex];
		return { css: o.dataset.css, svg: o.dataset.svg, pdf: o.value, pdfBold: o.dataset.bold };
	}

	// each text object as separate lines with a left edge, baseline, size, width scale and colour
	function textLinesOut() {
		const out = [];
		if(!optText.checked) return out;
		for(const t of texts) {
			if(!t.visible || !t.text.trim()) continue;
			const lead = t.leading || t.fontSize * 1.2;
			measureCtx.font = textFont(t);
			textLines(t).forEach((s, i) => {
				if(!s.trim()) return;
				const hs = lineScale(t, i);
				const w = measureCtx.measureText(s).width * hs;
				out.push({
					t,
					text: s,
					x: t.align === 'center' ? t.x - w / 2 : t.x,
					y: t.baseline + lead * i,
					size: t.fontSize,
					hs,
					w,
					bold: t.bold,
					color: toHex(lineColor(t, i))
				});
			});
		}
		return out;
	}

	const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

	/* ---------- SVG ---------- */

	function svgArt(forFile) {
		const gw = gapWidth();
		let s = '';
		let n = 0;
		for(const g of shownGroups()) {
			n++;
			const id = 'Colour_' + String(n).padStart(2, '0') + '_' + g.color.slice(1);
			s += '<g id="' + id + '" fill="' + g.color + '"' + (gw ? ' stroke="' + g.color + '" stroke-width="' + n2(gw) + '" stroke-linejoin="round"' : '') + '>';
			for(const rings of g.shapes) s += (forFile ? '\n\t\t' : '') + '<path fill-rule="evenodd" d="' + svgPathD(rings) + '"/>';
			s += (forFile ? '\n\t' : '') + '</g>' + (forFile ? '\n\t' : '');
		}
		return s;
	}

	function svgText(lines) {
		const f = fontSet();
		return lines.map((L) => '<text transform="matrix(' + n2(L.hs) + ' 0 0 1 ' + n2(L.x) + ' ' + n2(L.y) + ')" font-family="' + esc(f.svg) + '" font-size="' + n2(L.size) + '"' + (L.bold ? ' font-weight="bold"' : '') + ' fill="' + L.color + '">' + esc(L.text) + '</text>').join('\n\t\t');
	}

	function buildSvg() {
		const W = src.width,
			H = src.height;
		const lines = textLinesOut();
		let s = '<?xml version="1.0" encoding="UTF-8"?>\n';
		s += '<!-- Created with Matte Tools · Image to Illustrator -->\n';
		s += '<svg xmlns="http://www.w3.org/2000/svg" version="1.1" width="' + W + 'px" height="' + H + 'px" viewBox="0 0 ' + W + ' ' + H + '">\n';
		s += '\t<g id="Artwork">\n\t' + svgArt(true) + '</g>\n';
		if(lines.length) s += '\t<g id="Text">\n\t\t' + svgText(lines) + '\n\t</g>\n';
		s += '</svg>\n';
		return s;
	}

	/* ---------- PDF (also used for the .ai file) ---------- */

	const WIN = { '€': 128, '‚': 130, 'ƒ': 131, '„': 132, '…': 133, '†': 134, '‡': 135, 'ˆ': 136, '‰': 137, 'Š': 138, '‹': 139, 'Œ': 140, 'Ž': 142, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '˜': 152, '™': 153, 'š': 154, '›': 155, 'œ': 156, 'ž': 158, 'Ÿ': 159 };

	function pdfString(s) {
		let o = '(';
		for(const ch of s) {
			let c = WIN[ch] || ch.codePointAt(0);
			if(c > 255 || (c >= 128 && c < 160 && !WIN[ch])) c = 63; // ?
			if(c === 40 || c === 41 || c === 92) o += '\\' + String.fromCharCode(c);
			else if(c < 32 || c > 126) o += '\\' + c.toString(8).padStart(3, '0');
			else o += String.fromCharCode(c);
		}
		return o + ')';
	}

	const rgb01 = (hex) => {
		const c = fromHex(hex);
		return n3(c.r / 255) + ' ' + n3(c.g / 255) + ' ' + n3(c.b / 255);
	};
	const n3 = (v) => String(Math.round(v * 1000) / 1000);

	function buildPdf() {
		const W = src.width,
			H = src.height;
		const lines = textLinesOut();
		const f = fontSet();
		const gw = gapWidth();
		const ops = { m: 'm', l: 'l', c: 'c', h: 'h' };
		const layers = [];
		const bgGroups = shownGroups().filter((g) => g.bg),
			art = shownGroups().filter((g) => !g.bg);
		if(bgGroups.length) layers.push({ name: 'Background', groups: bgGroups });
		if(art.length) layers.push({ name: 'Artwork', groups: art });
		if(lines.length) layers.push({ name: 'Text', lines });

		let cs = '1 0 0 -1 0 ' + H + ' cm\n1 j 1 J\n';
		layers.forEach((L, li) => {
			cs += '/OC /L' + li + ' BDC\n';
			if(L.groups)
				for(const g of L.groups) {
					cs += 'q\n' + rgb01(g.color) + ' rg\n';
					if(gw) cs += rgb01(g.color) + ' RG ' + n2(gw) + ' w\n';
					for(const rings of g.shapes) cs += psPath(rings, ops) + '\n' + (gw ? 'B*' : 'f*') + '\n';
					cs += 'Q\n';
				}
			else
				for(const t of L.lines) {
					cs += 'BT /' + (t.bold ? 'F2' : 'F1') + ' ' + n2(t.size) + ' Tf ' + rgb01(t.color) + ' rg ' + n3(t.hs) + ' 0 0 -1 ' + n2(t.x) + ' ' + n2(t.y) + ' Tm ' + pdfString(t.text) + ' Tj ET\n';
				}
			cs += 'EMC\n';
		});

		const enc = new TextEncoder();
		const content = window.pako ? pako.deflate(enc.encode(cs)) : enc.encode(cs);
		const objs = [];
		const add = (body) => {
			objs.push(body);
			return objs.length;
		};
		const ocgIds = layers.map((L) => add('<< /Type /OCG /Name ' + pdfString(L.name) + ' >>'));
		const font1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /' + f.pdf + ' /Encoding /WinAnsiEncoding >>');
		const font2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /' + f.pdfBold + ' /Encoding /WinAnsiEncoding >>');
		const contentId = add({ stream: content, dict: '/Length ' + content.length + (window.pako ? ' /Filter /FlateDecode' : '') });
		const pagesId = objs.length + 2;
		const props = layers.map((L, i) => '/L' + i + ' ' + ocgIds[i] + ' 0 R').join(' ');
		const pageId = add('<< /Type /Page /Parent ' + pagesId + ' 0 R /MediaBox [0 0 ' + W + ' ' + H + '] /Contents ' + contentId + ' 0 R /Resources << /Font << /F1 ' + font1 + ' 0 R /F2 ' + font2 + ' 0 R >> /Properties << ' + props + ' >> >> >>');
		add('<< /Type /Pages /Kids [' + pageId + ' 0 R] /Count 1 >>');
		const refs = ocgIds.map((i) => i + ' 0 R').join(' ');
		const catalogId = add('<< /Type /Catalog /Pages ' + pagesId + ' 0 R /OCProperties << /OCGs [' + refs + '] /D << /Order [' + ocgIds.slice().reverse().map((i) => i + ' 0 R').join(' ') + '] /ON [' + refs + '] >> >> >>');
		const now = new Date();
		const pd = 'D:' + now.getFullYear() + String(now.getMonth() + 1).padStart(2, '0') + String(now.getDate()).padStart(2, '0') + String(now.getHours()).padStart(2, '0') + String(now.getMinutes()).padStart(2, '0') + String(now.getSeconds()).padStart(2, '0');
		const infoId = add('<< /Title ' + pdfString(fileName) + ' /Creator (Matte Tools - Image to Illustrator) /Producer (Matte Tools) /CreationDate (' + pd + ') >>');

		const parts = [];
		let len = 0;
		const push = (x) => {
			const b = typeof x === 'string' ? enc.encode(x) : x;
			parts.push(b);
			len += b.length;
		};
		push('%PDF-1.5\n%âãÏÓ\n');
		const offs = [];
		objs.forEach((o, i) => {
			offs.push(len);
			if(typeof o === 'string') push(i + 1 + ' 0 obj\n' + o + '\nendobj\n');
			else {
				push(i + 1 + ' 0 obj\n<< ' + o.dict + ' >>\nstream\n');
				push(o.stream);
				push('\nendstream\nendobj\n');
			}
		});
		const xref = len;
		let x = 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n';
		for(const o of offs) x += String(o).padStart(10, '0') + ' 00000 n \n';
		x += 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root ' + catalogId + ' 0 R /Info ' + infoId + ' 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
		push(x);
		return new Blob(parts, { type: 'application/pdf' });
	}

	/* ---------- EPS ---------- */

	// characters the PostScript Latin-1 fonts do not have get a close look-alike
	const PS_SUB = { '•': '\u00b7', '‘': "'", '’': "'", '‚': ',', '“': '"', '”': '"', '„': '"', '–': '-', '—': '-', '…': '...', '€': 'EUR', '™': '(TM)', '‹': '<', '›': '>' };

	function psString(s) {
		let o = '(';
		for(const ch of Array.from(s).map((x) => PS_SUB[x] || x).join('')) {
			let c = ch.codePointAt(0);
			if(c > 255) c = 63;
			if(c === 40 || c === 41 || c === 92) o += '\\' + String.fromCharCode(c);
			else if(c < 32 || c > 126) o += '\\' + c.toString(8).padStart(3, '0');
			else o += String.fromCharCode(c);
		}
		return o + ')';
	}

	function buildEps() {
		const W = src.width,
			H = src.height;
		const lines = textLinesOut();
		const f = fontSet();
		const gw = gapWidth();
		const ops = { m: 'm', l: 'l', c: 'c', h: 'h' };
		let s = '%!PS-Adobe-3.0 EPSF-3.0\n';
		s += '%%BoundingBox: 0 0 ' + W + ' ' + H + '\n%%HiResBoundingBox: 0 0 ' + W + ' ' + H + '\n';
		s += '%%Creator: Matte Tools - Image to Illustrator\n%%Title: ' + fileName.replace(/[\r\n]/g, ' ') + '\n%%Pages: 1\n%%LanguageLevel: 2\n%%EndComments\n';
		s += '%%BeginProlog\n/m {moveto} bind def /l {lineto} bind def /c {curveto} bind def /h {closepath} bind def\n';
		s += '/reencode { findfont dup length dict begin { 1 index /FID ne { def } { pop pop } ifelse } forall /Encoding ISOLatin1Encoding def currentdict end definefont pop } bind def\n%%EndProlog\n';
		s += '%%Page: 1 1\ngsave\n0 ' + H + ' translate 1 -1 scale\n1 setlinejoin 1 setlinecap\n';
		if(lines.length) s += '/MatteF1 /' + f.pdf + ' reencode\n/MatteF2 /' + f.pdfBold + ' reencode\n';
		for(const g of shownGroups()) {
			s += '% ' + (g.bg ? 'Background ' : 'Colour ') + g.color + '\n' + rgb01(g.color) + ' setrgbcolor\n';
			if(gw) s += n2(gw) + ' setlinewidth\n';
			for(const rings of g.shapes) s += 'newpath\n' + psPath(rings, ops) + '\n' + (gw ? 'gsave eofill grestore stroke' : 'eofill') + '\n';
		}
		for(const t of lines) {
			s += rgb01(t.color) + ' setrgbcolor /' + (t.bold ? 'MatteF2' : 'MatteF1') + ' findfont ' + n2(t.size) + ' scalefont setfont\n';
			s += 'gsave ' + n2(t.x) + ' ' + n2(t.y) + ' translate ' + n3(t.hs) + ' -1 scale 0 0 moveto ' + psString(t.text) + ' show grestore\n';
		}
		s += 'grestore\nshowpage\n%%Trailer\n%%EOF\n';
		return new Blob([s], { type: 'application/postscript' });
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
			if(optText.checked) {
				if(reOcr || !ocr || ocr.key !== langEl.value) {
					clean = null;
					try {
						const lines = await runOcr();
						if(id !== runId) return;
						ocr = { key: langEl.value, lines };
					} catch (e) {
						if(id !== runId) return;
						const msg = String((e && e.message) || e);
						showError(langEl.value !== 'eng' && /fetch|network|traineddata|language/i.test(msg) ?
							'Could not download the ' + langEl.options[langEl.selectedIndex].text + ' language data. Check your connection, or pick English, which works offline. The text was traced as shapes instead.' :
							'Text could not be read in this image, so it was traced as shapes.');
						ocr = { key: langEl.value, lines: [] };
					}
				}
				if(!clean && ocr.lines.length) {
					setStatus('Removing the text from the picture', true);
					setProgress(0.78);
					await new Promise((r) => setTimeout(r, 20));
					clean = removeText();
				}
				buildTexts();
			} else texts = [];
			if(id !== runId) return;
			setStatus('Tracing', true);
			setProgress(0.8);
			const base = optText.checked && clean && texts.length ? clean : src;
			const res = await runTrace(base, id);
			if(id !== runId) return;
			setStatus('Building the layers', true);
			setProgress(0.97);
			await new Promise((r) => setTimeout(r, 10));
			const groups = buildGroups(res);
			for(const g of groups) if(g.bg && optBg.checked) g.visible = false;
			trace = { groups, k: res.scaleX };
		} catch (e) {
			if(id !== runId) return;
			console.error(e);
			showError('The image could not be traced: ' + ((e && e.message) || e));
			trace = null;
		}
		busy = false;
		setProgress(null);
		renderArt();
		refresh();
	}

	function refresh() {
		renderPreview();
		renderLayers();
		updateButtons();
		setStatus(summary());
	}

	function shapeCount() {
		return shownGroups().reduce((s, g) => s + g.shapes.length, 0);
	}

	function summary() {
		if(!src) return 'Add an image to get started';
		if(busy) return statusEl.textContent;
		if(!trace) return 'Could not trace this image';
		const nt = optText.checked ? texts.filter((t) => t.visible).length : 0;
		const ng = shownGroups().length;
		const noBg = optBg.checked && !trace.groups.some((g) => g.bg);
		return (noBg ? 'No plain background found, hide colours with the eye buttons · ' : 'Ready · ') + ng + ' colour' + (ng === 1 ? '' : 's') + ' · ' + shapeCount().toLocaleString() + ' shapes' + (nt ? ' · ' + nt + ' editable text' + (nt === 1 ? '' : 's') : '');
	}

	function updateButtons() {
		clearBtn.disabled = !src;
		redoBtn.disabled = !src || busy;
		dlBtn.disabled = !src || busy || !trace;
	}

	/* ---------- Preview ---------- */

	function renderArt() {
		if(!src || !trace) {
			artEl.innerHTML = '';
			return;
		}
		const W = src.width,
			H = src.height;
		artEl.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet">' + svgArt(false) + '</svg>';
	}

	function renderPreview() {
		if(!src) return;
		const W = src.width,
			H = src.height;
		textSvg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
		const lines = textLinesOut();
		const f = fontSet();
		textSvg.innerHTML = lines.map((L) => '<text data-id="' + texts.indexOf(L.t) + '" transform="matrix(' + n2(L.hs) + ' 0 0 1 ' + n2(L.x) + ' ' + n2(L.y) + ')" font-family="' + esc(f.css) + '" font-size="' + n2(L.size) + '"' + (L.bold ? ' font-weight="bold"' : '') + ' fill="' + L.color + '">' + esc(L.text) + '</text>').join('');
		artWrap.classList.toggle('ai-outline', view === 'outline');
		artWrap.classList.toggle('ai-show-original', view === 'original');
		artWrap.style.aspectRatio = W + ' / ' + H;
	}

	function highlight(t, on) {
		const el = textSvg.querySelector('[data-id="' + texts.indexOf(t) + '"]');
		if(el) el.classList.toggle('ai-hl', on);
		textSvg.querySelectorAll('text').forEach((x) => {
			if(+x.dataset.id === texts.indexOf(t)) x.classList.toggle('ai-hl', on);
		});
	}

	/* ---------- Layers panel ---------- */

	function renderLayers() {
		layersEl.innerHTML = '';
		if(!src || (!trace && !busy)) {
			layerCount.textContent = '';
			const e = document.createElement('div');
			e.className = 'ps-empty';
			e.textContent = 'The text and colour layers appear here. You can fix the text, recolour shapes or hide a colour before you download.';
			layersEl.appendChild(e);
			return;
		}
		if(busy && !trace) {
			const r = document.createElement('div');
			r.className = 'ps-layer ps-pending';
			r.innerHTML = '<span class="mini-spinner"></span><span>Working…</span>';
			layersEl.appendChild(r);
			return;
		}
		const shownTexts = optText.checked ? texts : [];
		layerCount.textContent = (shownTexts.length ? shownTexts.length + ' text · ' : '') + trace.groups.length + ' colour' + (trace.groups.length === 1 ? '' : 's');
		if(shownTexts.length) {
			layersEl.appendChild(groupHead('Text', shownTexts.length));
			for(const t of shownTexts) layersEl.appendChild(textRow(t));
		}
		const head = groupHead('Shapes by colour', trace.groups.length);
		head.lastChild.textContent = trace.groups.length + ' colour' + (trace.groups.length === 1 ? '' : 's');
		layersEl.appendChild(head);
		for(const g of trace.groups) layersEl.appendChild(colourRow(g));
	}

	function colourRow(g) {
		const row = document.createElement('div');
		row.className = 'ps-layer ai-colour-row' + (g.visible ? '' : ' is-off');
		row.appendChild(eyeBtn(g.visible, () => {
			g.visible = !g.visible;
			renderArt();
			refresh();
		}));
		const sw = document.createElement('input');
		sw.type = 'color';
		sw.className = 'ai-swatch';
		sw.value = g.color;
		sw.title = 'Change this colour';
		sw.addEventListener('input', () => {
			g.color = sw.value;
			nm.firstChild.textContent = g.color.toUpperCase();
			renderArt();
		});
		row.appendChild(sw);
		const nm = document.createElement('div');
		nm.className = 'ps-name';
		nm.innerHTML = '<strong></strong><small></small>';
		nm.firstChild.textContent = g.color.toUpperCase();
		nm.lastChild.textContent = g.shapes.length.toLocaleString() + ' shape' + (g.shapes.length === 1 ? '' : 's') + (g.bg ? ' · background' : '');
		row.appendChild(nm);
		if(g.color !== g.orig) {
			const reset = document.createElement('button');
			reset.type = 'button';
			reset.className = 'ps-del';
			reset.title = 'Back to the original colour';
			reset.innerHTML = '<i class="fa-solid fa-rotate-left"></i>';
			reset.addEventListener('click', () => {
				g.color = g.orig;
				renderArt();
				refresh();
			});
			row.appendChild(reset);
		}
		sw.addEventListener('change', () => renderLayers());
		return row;
	}

	/* ---------- Download ---------- */

	function download() {
		if(!trace) return;
		const fmt = formatEl.value;
		let blob, ext;
		try {
			if(fmt === 'svg') {
				blob = new Blob([buildSvg()], { type: 'image/svg+xml' });
				ext = 'svg';
			} else if(fmt === 'eps') {
				blob = buildEps();
				ext = 'eps';
			} else {
				blob = buildPdf();
				ext = fmt === 'pdf' ? 'pdf' : 'ai';
			}
		} catch (e) {
			console.error(e);
			return showError('The file could not be made: ' + ((e && e.message) || e));
		}
		const a = document.createElement('a');
		a.href = URL.createObjectURL(blob);
		a.download = fileName + '.' + ext;
		document.body.appendChild(a);
		a.click();
		a.remove();
		setTimeout(() => URL.revokeObjectURL(a.href), 4000);
	}

	function updateDownloadLabel() {
		const label = { ai: 'Download AI', svg: 'Download SVG', eps: 'Download EPS', pdf: 'Download PDF' }[formatEl.value];
		dlBtn.lastChild.textContent = ' ' + label;
	}

	/* ---------- Loading ---------- */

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
			const w = img.naturalWidth,
				h = img.naturalHeight;
			const r = Math.min(1, MAX_SIDE / Math.max(w, h));
			if(r < 1) showError('This image is very large, so it was reduced to ' + Math.round(w * r) + ' × ' + Math.round(h * r) + ' px.');
			src = makeCanvas(w * r, h * r);
			src.getContext('2d').drawImage(img, 0, 0, src.width, src.height);
			fileName = (file.name || 'pasted-image').replace(/\.[^.]+$/, '') || 'image';
			ocr = clean = trace = null;
			texts = [];
			if(!presetPicked) applyPreset(guessPreset(src));
			origEl.width = src.width;
			origEl.height = src.height;
			origEl.getContext('2d').drawImage(src, 0, 0);
			placeholder.classList.add('is-hidden');
			artWrap.classList.remove('is-hidden');
			stage.classList.add('compact');
			imgInfo.textContent = src.width + ' × ' + src.height;
			artEl.innerHTML = '';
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
		src = ocr = clean = trace = null;
		texts = [];
		busy = false;
		artWrap.classList.add('is-hidden');
		placeholder.classList.remove('is-hidden');
		stage.classList.remove('compact');
		imgInfo.textContent = '';
		artEl.innerHTML = '';
		textSvg.innerHTML = '';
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

	// tracing again only after a setting really changes
	const retrace = () => src && process(false);

	presetBox.addEventListener('click', (e) => {
		const btn = e.target.closest('.mode-btn');
		if(!btn) return;
		presetPicked = true;
		applyPreset(btn.dataset.p);
		retrace();
	});
	detailBox.addEventListener('click', (e) => {
		const btn = e.target.closest('.mode-btn');
		if(!btn || btn.dataset.d === detail) return;
		detail = btn.dataset.d;
		setActive(detailBox, 'd', detail);
		retrace();
	});
	colorsEl.addEventListener('input', showSliders);
	smoothEl.addEventListener('input', showSliders);
	colorsEl.addEventListener('change', retrace);
	smoothEl.addEventListener('change', retrace);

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

	optText.addEventListener('change', retrace);
	langEl.addEventListener('change', () => src && optText.checked && process(true));
	optBg.addEventListener('change', () => {
		if(!trace) return;
		for(const g of trace.groups) if(g.bg) g.visible = !optBg.checked;
		renderArt();
		refresh();
	});
	optGaps.addEventListener('change', () => {
		renderArt();
		refresh();
	});
	optFit.addEventListener('change', () => {
		texts.forEach(fitWidth);
		refresh();
	});
	fontEl.addEventListener('change', () => {
		if(!src || busy) return;
		buildTexts();
		refresh();
	});
	formatEl.addEventListener('change', updateDownloadLabel);

	redoBtn.addEventListener('click', () => process(true));
	dlBtn.addEventListener('click', download);
	clearBtn.addEventListener('click', clearAll);

	showSliders();
	updateDownloadLabel();
	updateButtons();
})();
