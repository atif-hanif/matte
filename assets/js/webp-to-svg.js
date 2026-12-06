(function () {
	'use strict';

	const $ = (id) => document.getElementById(id);

	const stage = $('jpStage');
	const dropMsg = $('jpDropMsg');
	const dropBig = dropMsg.querySelector('.big');
	const dropSmall = dropMsg.querySelector('.small');
	const fileInput = $('jpFileInput');
	const grid = $('jpGrid');
	const toolbar = $('jpToolbar');
	const toolbarStatus = $('jpToolbarStatus');
	const clearBtn = $('jpClearBtn');
	const downloadAllBtn = $('jpDownloadAllBtn');
	const errBox = $('jpErr');
	const modeSel = $('jpMode');
	const colorSel = $('jpColors');

	const MAX_TRACE = 640;   // longest side (px) the image is reduced to before tracing

	let items = [];
	let idCounter = 0;
	let converting = false;

	function showError(msg) { errBox.textContent = msg; errBox.classList.add('show'); }
	function clearError() { errBox.classList.remove('show'); errBox.textContent = ''; }

	function isWebp(file) {
		return /^image\/webp$/i.test(file.type) || /\.webp$/i.test(file.name);
	}

	function formatBytes(n) {
		if (n < 1024) return n + ' B';
		if (n < 1024 * 1024) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB';
		return (n / 1024 / 1024).toFixed(2) + ' MB';
	}

	function svgName(name) {
		return (name.replace(/\.[^/.]+$/, '') || 'image') + '.svg';
	}

	function uniqueName(name, taken) {
		if (!taken.has(name)) { taken.add(name); return name; }
		const dot = name.lastIndexOf('.');
		const stem = dot > -1 ? name.slice(0, dot) : name, ext = dot > -1 ? name.slice(dot) : '';
		let n = 2, candidate;
		do { candidate = stem + ' (' + n++ + ')' + ext; } while (taken.has(candidate));
		taken.add(candidate);
		return candidate;
	}

	function loadImageEl(src) {
		return new Promise((resolve, reject) => {
			const img = new Image();
			img.onload = () => resolve(img);
			img.onerror = () => reject(new Error('This file could not be read as an image.'));
			img.src = src;
		});
	}

	function triggerDownload(blob, filename) {
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = filename;
		document.body.appendChild(a);
		a.click();
		document.body.removeChild(a);
		setTimeout(() => URL.revokeObjectURL(url), 2000);
	}

	function refreshDropMsg() {
		if (items.length === 0) {
			dropBig.textContent = 'Drop WebP images here';
			dropSmall.innerHTML = 'or <b>click to browse</b> — select as many as you like';
		} else {
			dropBig.textContent = 'Drop more WebP images here';
			dropSmall.innerHTML = 'or <b>click to add more</b>';
		}
	}

	function showVeil(card) {
		if (card.querySelector('[data-veil]')) return;
		const v = document.createElement('div');
		v.className = 'veil show';
		v.setAttribute('data-veil', '');
		v.innerHTML = '<div class="mini-spinner"></div>';
		card.querySelector('.thumb').appendChild(v);
	}

	function hideVeil(card) {
		const v = card.querySelector('[data-veil]');
		if (v) v.remove();
	}

	function addTag(card, text) {
		if (card.querySelector('[data-tag]')) return;
		const t = document.createElement('span');
		t.className = 'jp-tag';
		t.setAttribute('data-tag', '');
		t.textContent = text;
		card.querySelector('.thumb').appendChild(t);
	}

	function removeTag(card) {
		const t = card.querySelector('[data-tag]');
		if (t) t.remove();
	}

	function makeCard(item) {
		const card = document.createElement('div');
		card.className = 'card';
		card.innerHTML =
			'<div class="thumb">' +
				'<img data-img alt="">' +
			'</div>' +
			'<div class="card-foot">' +
				'<div class="card-name" data-name></div>' +
				'<div class="card-foot-row">' +
					'<div class="card-status pending" data-status>Queued</div>' +
					'<button type="button" class="card-dl" data-dl disabled title="Download SVG"><i class="fa-solid fa-download"></i></button>' +
				'</div>' +
				'<div class="jp-size" data-size></div>' +
			'</div>';
		card.querySelector('[data-img]').src = item.originalURL;
		card.querySelector('[data-name]').textContent = item.file.name;
		card.querySelector('[data-size]').textContent = formatBytes(item.file.size) + ' WebP';
		card.querySelector('[data-dl]').addEventListener('click', () => {
			if (item.svgBlob) triggerDownload(item.svgBlob, svgName(item.file.name));
		});
		grid.appendChild(card);
		return card;
	}

	function updateToolbarStatus() {
		const total = items.length;
		const done = items.filter((i) => i.status === 'done').length;
		const failed = items.filter((i) => i.status === 'error').length;
		if (converting) {
			toolbarStatus.innerHTML = '<div class="mini-spinner"></div> Converting ' + Math.min(done + failed + 1, total) + ' of ' + total + '…';
		} else if (total === 0) {
			toolbarStatus.textContent = 'Ready';
		} else if (failed) {
			toolbarStatus.textContent = 'Done — ' + done + ' converted, ' + failed + ' failed';
		} else {
			toolbarStatus.textContent = 'Done — ' + done + ' SVG' + (done === 1 ? '' : 's') + ' ready';
		}
		downloadAllBtn.disabled = done === 0;
	}

	/* ---------- Embed mode: wrap the original WebP in an SVG ---------- */

	function readAsDataURL(file) {
		return new Promise((resolve, reject) => {
			const r = new FileReader();
			r.onload = () => resolve(r.result);
			r.onerror = () => reject(new Error('This file could not be read.'));
			r.readAsDataURL(file);
		});
	}

	async function embedSvg(file, w, h) {
		let data = await readAsDataURL(file);
		data = data.replace(/^data:[^;,]*/, 'data:image/webp');   // make sure the type is right even if the browser left it blank
		return '<?xml version="1.0" encoding="UTF-8"?>\n' +
			'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '">' +
			'<image width="' + w + '" height="' + h + '" href="' + data + '" xlink:href="' + data + '"/>' +
			'</svg>';
	}

	/* ---------- Trace mode: colour quantise, then outline each colour layer ---------- */

	// Median-cut palette from a sample of the pixels.
	function medianCut(data, K) {
		const n = data.length / 4;
		const step = Math.max(1, Math.floor(n / 60000));
		const first = [];
		for (let p = 0; p < n; p += step) if (data[p * 4 + 3] >= 128) first.push(p);   // skip transparent pixels
		if (!first.length) return [[255, 255, 255]];
		const boxes = [first];

		const channelRange = (box) => {
			let rmin = 255, rmax = 0, gmin = 255, gmax = 0, bmin = 255, bmax = 0;
			for (let i = 0; i < box.length; i++) {
				const o = box[i] * 4, r = data[o], g = data[o + 1], b = data[o + 2];
				if (r < rmin) rmin = r; if (r > rmax) rmax = r;
				if (g < gmin) gmin = g; if (g > gmax) gmax = g;
				if (b < bmin) bmin = b; if (b > bmax) bmax = b;
			}
			const rr = rmax - rmin, gr = gmax - gmin, br = bmax - bmin;
			if (rr >= gr && rr >= br) return { ch: 0, range: rr };
			return gr >= br ? { ch: 1, range: gr } : { ch: 2, range: br };
		};

		while (boxes.length < K) {
			let best = -1, bestScore = 0, bestCh = 0;
			for (let i = 0; i < boxes.length; i++) {
				if (boxes[i].length < 2) continue;
				const r = channelRange(boxes[i]);
				const score = r.range * Math.sqrt(boxes[i].length);
				if (r.range > 0 && score > bestScore) { best = i; bestScore = score; bestCh = r.ch; }
			}
			if (best < 0) break;
			const box = boxes[best];
			box.sort((a, b) => data[a * 4 + bestCh] - data[b * 4 + bestCh]);
			const mid = box.length >> 1;
			boxes.splice(best, 1, box.slice(0, mid), box.slice(mid));
		}

		return boxes.map((box) => {
			let r = 0, g = 0, b = 0;
			for (let i = 0; i < box.length; i++) {
				const o = box[i] * 4;
				r += data[o]; g += data[o + 1]; b += data[o + 2];
			}
			const c = box.length || 1;
			return [Math.round(r / c), Math.round(g / c), Math.round(b / c)];
		});
	}

	// Outline every pixel of `labels >= k` as closed loops and return one SVG path string.
	function layerPath(labels, sw, sh, k, out0, out1) {
		const W = sw + 1;
		out0.fill(-1);
		out1.fill(-1);
		const add = (a, b) => { if (out0[a] < 0) out0[a] = b; else out1[a] = b; };
		const take = (a) => { const n = out0[a]; out0[a] = out1[a]; out1[a] = -1; return n; };

		let any = false;
		for (let y = 0; y < sh; y++) {
			for (let x = 0; x < sw; x++) {
				const i = y * sw + x;
				if (labels[i] < k) continue;
				any = true;
				if (y === 0 || labels[i - sw] < k) add(y * W + x, y * W + x + 1);
				if (x === sw - 1 || labels[i + 1] < k) add(y * W + x + 1, (y + 1) * W + x + 1);
				if (y === sh - 1 || labels[i + sw] < k) add((y + 1) * W + x + 1, (y + 1) * W + x);
				if (x === 0 || labels[i - 1] < k) add((y + 1) * W + x, y * W + x);
			}
		}
		if (!any) return '';

		const parts = [];
		for (let v = 0; v < out0.length; v++) {
			while (out0[v] >= 0) {
				const loop = [];
				let cur = v;
				do { loop.push(cur); cur = take(cur); } while (cur !== v);

				// keep only the corners of the staircase outline
				const n = loop.length;
				const cx = [], cy = [];
				for (let i = 0; i < n; i++) {
					const p = loop[(i + n - 1) % n], c = loop[i], q = loop[(i + 1) % n];
					const px = p % W, py = (p / W) | 0, x = c % W, y = (c / W) | 0, qx = q % W, qy = (q / W) | 0;
					if (x - px !== qx - x || y - py !== qy - y) { cx.push(x); cy.push(y); }
				}
				const m = cx.length;
				if (m < 4) continue;

				let area = 0;
				for (let i = 0; i < m; i++) {
					const j = (i + 1) % m;
					area += cx[i] * cy[j] - cx[j] * cy[i];
				}
				if (Math.abs(area) / 2 < 3) continue;   // drop specks

				// round the corners: curve through edge midpoints, corners act as control points
				let d = 'M' + (cx[m - 1] + cx[0]) / 2 + ' ' + (cy[m - 1] + cy[0]) / 2;
				for (let i = 0; i < m; i++) {
					const j = (i + 1) % m;
					d += 'Q' + cx[i] + ' ' + cy[i] + ' ' + (cx[i] + cx[j]) / 2 + ' ' + (cy[i] + cy[j]) / 2;
				}
				parts.push(d + 'Z');
			}
		}
		return parts.join('');
	}

	function traceSvg(img, w, h, K) {
		const scale = Math.min(1, MAX_TRACE / Math.max(w, h));
		const sw = Math.max(1, Math.round(w * scale)), sh = Math.max(1, Math.round(h * scale));
		const canvas = document.createElement('canvas');
		canvas.width = sw;
		canvas.height = sh;
		const ctx = canvas.getContext('2d', { willReadFrequently: true });
		ctx.drawImage(img, 0, 0, sw, sh);
		const data = ctx.getImageData(0, 0, sw, sh).data;
		canvas.width = canvas.height = 0;

		const palette = medianCut(data, K);

		// label each pixel with its nearest palette colour
		const cache = new Int16Array(32768).fill(-1);
		const labels = new Uint8Array(sw * sh);
		const counts = new Uint32Array(palette.length);
		let transparent = 0;   // label 0 = transparent, palette colours are labelled from 1
		for (let p = 0, o = 0; p < labels.length; p++, o += 4) {
			if (data[o + 3] < 128) { transparent++; continue; }
			const r = data[o], g = data[o + 1], b = data[o + 2];
			const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
			let idx = cache[key];
			if (idx < 0) {
				let bestD = Infinity;
				for (let c = 0; c < palette.length; c++) {
					const dr = r - palette[c][0], dg = g - palette[c][1], db = b - palette[c][2];
					const dist = dr * dr + dg * dg + db * db;
					if (dist < bestD) { bestD = dist; idx = c; }
				}
				cache[key] = idx;
			}
			labels[p] = idx + 1;
			counts[idx]++;
		}

		// most common colour first: it becomes the base layer
		const order = [];
		for (let c = 0; c < palette.length; c++) if (counts[c] > 0) order.push(c);
		order.sort((a, b) => counts[b] - counts[a]);
		const rank = new Uint8Array(palette.length);
		order.forEach((c, i) => { rank[c] = i; });
		for (let p = 0; p < labels.length; p++) labels[p] = labels[p] ? rank[labels[p] - 1] + 1 : 0;

		const hex = (c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
		const out = [
			'<?xml version="1.0" encoding="UTF-8"?>\n' +
			'<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + sw + ' ' + sh + '">'
		];

		// Layer k covers its own colour plus every colour after it, so layers overlap and no gaps show between them.
		// Layer 1 is every opaque pixel, so transparent areas of the WebP stay transparent.
		const out0 = new Int32Array((sw + 1) * (sh + 1));
		const out1 = new Int32Array((sw + 1) * (sh + 1));
		for (let k = 1; k <= order.length; k++) {
			const color = hex(palette[order[k - 1]]);
			if (k === 1 && transparent === 0) { out.push('<rect width="' + sw + '" height="' + sh + '" fill="' + color + '"/>'); continue; }
			const d = layerPath(labels, sw, sh, k, out0, out1);
			if (d) out.push('<path fill="' + color + '" fill-rule="evenodd" d="' + d + '"/>');
		}
		out.push('</svg>');
		return out.join('\n');
	}

	/* ---------- Conversion queue ---------- */

	async function convertToSvg(item) {
		const img = await loadImageEl(item.originalURL);
		const w = img.naturalWidth, h = img.naturalHeight;
		if (!w || !h) throw new Error('The image has no pixels.');
		let svg;
		if (modeSel.value === 'embed') {
			svg = await embedSvg(item.file, w, h);
		} else {
			await new Promise((r) => setTimeout(r, 0));
			svg = traceSvg(img, w, h, parseInt(colorSel.value, 10) || 32);
		}
		return { blob: new Blob([svg], { type: 'image/svg+xml' }), w: w, h: h };
	}

	function resetItem(item) {
		item.gen++;
		if (item.svgURL) { URL.revokeObjectURL(item.svgURL); item.svgURL = null; }
		item.svgBlob = null;
		item.status = 'pending';
		const card = item.cardEl;
		card.querySelector('[data-img]').src = item.originalURL;
		const statusEl = card.querySelector('[data-status]');
		statusEl.textContent = 'Queued';
		statusEl.className = 'card-status pending';
		card.querySelector('[data-dl]').disabled = true;
		card.querySelector('[data-size]').textContent = formatBytes(item.file.size) + ' WebP';
		card.removeAttribute('title');
		removeTag(card);
		hideVeil(card);
	}

	async function processQueue() {
		if (converting) return;
		converting = true;
		let item;
		while ((item = items.find((i) => i.status === 'pending'))) {
			const gen = item.gen;
			item.status = 'working';
			const statusEl = item.cardEl.querySelector('[data-status]');
			statusEl.textContent = 'Converting…';
			statusEl.className = 'card-status processing';
			showVeil(item.cardEl);
			updateToolbarStatus();
			await new Promise((r) => setTimeout(r, 0));
			try {
				const out = await convertToSvg(item);
				if (item.gen !== gen) continue;   // settings changed or list cleared while converting
				item.svgBlob = out.blob;
				item.svgURL = URL.createObjectURL(out.blob);
				item.status = 'done';
				item.cardEl.querySelector('[data-img]').src = item.svgURL;
				statusEl.textContent = 'Done';
				statusEl.className = 'card-status done';
				addTag(item.cardEl, 'SVG');
				item.cardEl.querySelector('[data-dl]').disabled = false;
				const sizeEl = item.cardEl.querySelector('[data-size]');
				sizeEl.textContent = '';
				sizeEl.append(out.w + '×' + out.h + ' · ' + formatBytes(item.file.size) + ' → ');
				const to = document.createElement('span');
				to.className = 'jp-to';
				to.textContent = formatBytes(out.blob.size);
				sizeEl.appendChild(to);
			} catch (e) {
				if (item.gen !== gen) continue;
				console.error(e);
				item.status = 'error';
				statusEl.textContent = 'Failed';
				statusEl.className = 'card-status error';
				item.cardEl.title = e && e.message ? e.message : String(e);
				item.cardEl.querySelector('[data-size]').textContent = e && e.message ? e.message : 'Conversion failed';
			}
			hideVeil(item.cardEl);
			updateToolbarStatus();
		}
		converting = false;
		updateToolbarStatus();
	}

	function addFiles(fileList) {
		const all = Array.from(fileList);
		const webps = all.filter(isWebp);
		const skipped = all.length - webps.length;
		if (webps.length === 0) {
			showError('Only WebP files can be converted here. ' + (skipped === 1 ? 'That file was' : 'Those files were') + ' skipped.');
			return;
		}
		if (skipped) showError(skipped + ' file' + (skipped === 1 ? ' was' : 's were') + ' skipped because only WebP files are converted.');
		else clearError();

		stage.classList.add('compact');
		toolbar.classList.add('show');
		webps.forEach((file) => {
			const item = { id: ++idCounter, file: file, originalURL: URL.createObjectURL(file), status: 'pending', svgBlob: null, svgURL: null, gen: 0 };
			item.cardEl = makeCard(item);
			items.push(item);
		});
		refreshDropMsg();
		updateToolbarStatus();
		processQueue();
	}

	function settingsChanged() {
		colorSel.disabled = modeSel.value === 'embed';
		if (!items.length) return;
		items.forEach(resetItem);
		updateToolbarStatus();
		processQueue();
	}

	modeSel.addEventListener('change', settingsChanged);
	colorSel.addEventListener('change', settingsChanged);

	stage.addEventListener('click', () => fileInput.click());
	fileInput.addEventListener('change', (e) => { if (e.target.files.length) addFiles(e.target.files); fileInput.value = ''; });
	['dragenter', 'dragover'].forEach((evt) => stage.addEventListener(evt, (e) => { e.preventDefault(); stage.classList.add('drag'); }));
	['dragleave', 'drop'].forEach((evt) => stage.addEventListener(evt, (e) => { e.preventDefault(); stage.classList.remove('drag'); }));
	stage.addEventListener('drop', (e) => { if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files); });

	clearBtn.addEventListener('click', () => {
		items.forEach((i) => {
			i.gen++;
			URL.revokeObjectURL(i.originalURL);
			if (i.svgURL) URL.revokeObjectURL(i.svgURL);
		});
		items = [];
		grid.innerHTML = '';
		stage.classList.remove('compact');
		toolbar.classList.remove('show');
		clearError();
		refreshDropMsg();
		updateToolbarStatus();
	});

	downloadAllBtn.addEventListener('click', async () => {
		const done = items.filter((i) => i.status === 'done');
		if (!done.length) return;
		if (done.length === 1) { triggerDownload(done[0].svgBlob, svgName(done[0].file.name)); return; }
		downloadAllBtn.disabled = true;
		const label = downloadAllBtn.textContent;
		downloadAllBtn.textContent = 'Zipping…';
		try {
			const zip = new JSZip();
			const taken = new Set();
			done.forEach((i) => zip.file(uniqueName(svgName(i.file.name), taken), i.svgBlob));
			const content = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });   // SVG is text, so compress it
			triggerDownload(content, 'webp-to-svg.zip');
		} catch (e) {
			console.error(e);
			showError('Could not build the zip file: ' + (e && e.message ? e.message : String(e)));
		}
		downloadAllBtn.textContent = label;
		downloadAllBtn.disabled = false;
	});

})();
