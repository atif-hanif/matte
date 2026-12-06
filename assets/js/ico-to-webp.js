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
	const bgInput = $('jpBg');
	const transparentInput = $('jpTransparent');
	const qualityInput = $('jpQuality');
	const qualityVal = $('jpQualityVal');

	let items = [];
	let idCounter = 0;
	let converting = false;
	let settingsVersion = 0;

	function showError(msg) { errBox.textContent = msg; errBox.classList.add('show'); }
	function clearError() { errBox.classList.remove('show'); errBox.textContent = ''; }

	function isIco(file) {
		return /^image\/(x-icon|vnd\.microsoft\.icon|ico|icon)$/i.test(file.type) || /\.ico$/i.test(file.name);
	}

	function formatBytes(n) {
		if (n < 1024) return n + ' B';
		if (n < 1024 * 1024) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB';
		return (n / 1024 / 1024).toFixed(2) + ' MB';
	}

	function webpName(name) {
		return (name.replace(/\.[^/.]+$/, '') || 'image') + '.webp';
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

	function getSettings() {
		return {
			bg: transparentInput.checked ? null : (bgInput.value || '#ffffff'),
			quality: (+qualityInput.value || 90) / 100
		};
	}

	function loadImageEl(src) {
		return new Promise((resolve, reject) => {
			const img = new Image();
			img.onload = () => resolve(img);
			img.onerror = () => reject(new Error('This file could not be read as an icon.'));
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
			dropBig.textContent = 'Drop ICO files here';
			dropSmall.innerHTML = 'or <b>click to browse</b> — select as many as you like';
		} else {
			dropBig.textContent = 'Drop more ICO files here';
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
					'<button type="button" class="card-dl" data-dl disabled title="Download WebP"><i class="fa-solid fa-download"></i></button>' +
				'</div>' +
				'<div class="jp-size" data-size></div>' +
			'</div>';
		card.querySelector('[data-img]').src = item.originalURL;
		card.querySelector('[data-name]').textContent = item.file.name;
		card.querySelector('[data-size]').textContent = formatBytes(item.file.size) + ' ICO';
		card.querySelector('[data-dl]').addEventListener('click', () => {
			if (item.webpBlob) triggerDownload(item.webpBlob, webpName(item.file.name));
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
			toolbarStatus.textContent = 'Done — ' + done + ' WebP file' + (done === 1 ? '' : 's') + ' ready';
		}
		downloadAllBtn.disabled = done === 0;
	}

	// ---- Reading ICO files ----
	// An ICO file holds one or more images. Each one is stored either as a PNG
	// or as a Windows bitmap (BMP without its file header). We find the largest
	// one and decode it ourselves, because browsers pick a size on their own.

	function isPngData(u8) {
		return u8.length > 24 && u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4E && u8[3] === 0x47;
	}

	function readEntries(buf) {
		const dv = new DataView(buf);
		const len = buf.byteLength;
		if (len < 6 || dv.getUint16(0, true) !== 0 || (dv.getUint16(2, true) !== 1 && dv.getUint16(2, true) !== 2)) return null;
		const count = dv.getUint16(4, true);
		if (!count || 6 + 16 * count > len) return null;
		const entries = [];
		for (let i = 0; i < count; i++) {
			const e = 6 + 16 * i;
			const size = dv.getUint32(e + 8, true);
			const offset = dv.getUint32(e + 12, true);
			if (!size || offset + size > len) continue;
			const data = new Uint8Array(buf, offset, size);
			let w = dv.getUint8(e) || 256, h = dv.getUint8(e + 1) || 256, bpp = dv.getUint16(e + 6, true);
			const png = isPngData(data);
			if (png) {
				const pd = new DataView(buf, offset, size);
				w = pd.getUint32(16); h = pd.getUint32(20);
				bpp = Math.max(bpp, 32);
			} else if (size >= 40) {
				const bd = new DataView(buf, offset, size);
				w = Math.abs(bd.getInt32(4, true)) || w;
				bpp = bd.getUint16(14, true) || bpp;
			}
			entries.push({ data: data, png: png, w: w, h: h, bpp: bpp, dirH: dv.getUint8(e + 1) });
		}
		return entries.length ? entries : null;
	}

	function decodeBmp(entry) {
		const u8 = entry.data;
		const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
		const hdrSize = dv.getUint32(0, true);
		const w = Math.abs(dv.getInt32(4, true));
		const rawH = dv.getInt32(8, true);
		const bottomUp = rawH > 0;
		let h = Math.abs(rawH) >> 1; // ICO bitmaps store double height: colour pixels + transparency mask
		if (entry.dirH && Math.abs(rawH) === entry.dirH) h = entry.dirH; // no mask stored
		const bpp = dv.getUint16(14, true);
		const clrUsed = dv.getUint32(32, true);
		if (!w || !h || w > 4096 || h > 4096 || [1, 4, 8, 16, 24, 32].indexOf(bpp) < 0) throw new Error('This icon uses a format that can\'t be read.');

		const palSize = bpp <= 8 ? (clrUsed || (1 << bpp)) : 0;
		const palOffset = hdrSize;
		const pixOffset = palOffset + palSize * 4;
		const rowSize = ((w * bpp + 31) >> 5) << 2;
		const maskRow = ((w + 31) >> 5) << 2;
		const maskOffset = pixOffset + rowSize * h;
		if (maskOffset > u8.length) throw new Error('This icon file is damaged.');
		const hasMask = maskOffset + maskRow * h <= u8.length;

		const out = new ImageData(w, h);
		const px = out.data;
		let anyAlpha = false;
		for (let y = 0; y < h; y++) {
			const srcY = bottomUp ? h - 1 - y : y;
			const row = pixOffset + srcY * rowSize;
			for (let x = 0; x < w; x++) {
				const o = (y * w + x) * 4;
				let r, g, b, a = 255;
				if (bpp === 32) {
					const p = row + x * 4;
					b = u8[p]; g = u8[p + 1]; r = u8[p + 2]; a = u8[p + 3];
					if (a) anyAlpha = true;
				} else if (bpp === 24) {
					const p = row + x * 3;
					b = u8[p]; g = u8[p + 1]; r = u8[p + 2];
				} else if (bpp === 16) {
					const v = u8[row + x * 2] | (u8[row + x * 2 + 1] << 8);
					r = ((v >> 10) & 31) * 255 / 31; g = ((v >> 5) & 31) * 255 / 31; b = (v & 31) * 255 / 31;
				} else {
					const bit = x * bpp;
					const byte = u8[row + (bit >> 3)];
					const idx = (byte >> (8 - bpp - (bit & 7))) & ((1 << bpp) - 1);
					const p = palOffset + Math.min(idx, palSize - 1) * 4;
					b = u8[p]; g = u8[p + 1]; r = u8[p + 2];
				}
				px[o] = r; px[o + 1] = g; px[o + 2] = b; px[o + 3] = a;
			}
		}
		// Use the mask for transparency unless the 32-bit image already carries its own alpha.
		if (hasMask && !(bpp === 32 && anyAlpha)) {
			for (let y = 0; y < h; y++) {
				const srcY = bottomUp ? h - 1 - y : y;
				const row = maskOffset + srcY * maskRow;
				for (let x = 0; x < w; x++) {
					const transparent = (u8[row + (x >> 3)] >> (7 - (x & 7))) & 1;
					px[(y * w + x) * 4 + 3] = transparent ? 0 : 255;
				}
			}
		} else if (bpp === 32 && !anyAlpha) {
			for (let i = 3; i < px.length; i += 4) px[i] = 255;
		}
		const c = document.createElement('canvas');
		c.width = w; c.height = h;
		c.getContext('2d').putImageData(out, 0, 0);
		return c;
	}

	// Returns something drawable (an image or a canvas) plus its size and how many sizes the file had.
	async function readIcon(file) {
		const buf = await file.arrayBuffer();
		const entries = readEntries(buf);
		if (!entries) {
			// Not a real ICO (for example a PNG renamed to .ico): let the browser try.
			const url = URL.createObjectURL(file);
			try {
				const img = await loadImageEl(url);
				if (!img.naturalWidth) throw new Error('This file is not a valid ICO.');
				return { src: img, w: img.naturalWidth, h: img.naturalHeight, count: 1 };
			} catch (e) {
				throw new Error('This file is not a valid ICO.');
			} finally {
				URL.revokeObjectURL(url);
			}
		}
		entries.sort((a, b) => (b.w * b.h - a.w * a.h) || (b.bpp - a.bpp));
		let lastErr;
		for (const entry of entries) { // fall back to the next size if one is damaged
			try {
				if (entry.png) {
					const url = URL.createObjectURL(new Blob([entry.data], { type: 'image/png' }));
					try {
						const img = await loadImageEl(url);
						return { src: img, w: img.naturalWidth, h: img.naturalHeight, count: entries.length };
					} finally {
						URL.revokeObjectURL(url);
					}
				}
				const c = decodeBmp(entry);
				return { src: c, w: c.width, h: c.height, count: entries.length };
			} catch (e) {
				lastErr = e;
			}
		}
		throw lastErr || new Error('This icon could not be read.');
	}

	async function convertToWebp(item, settings) {
		const icon = await readIcon(item.file);
		const canvas = document.createElement('canvas');
		canvas.width = icon.w;
		canvas.height = icon.h;
		const ctx = canvas.getContext('2d');
		if (settings.bg) { // leave it transparent unless a colour is chosen
			ctx.fillStyle = settings.bg;
			ctx.fillRect(0, 0, icon.w, icon.h);
		}
		ctx.drawImage(icon.src, 0, 0, icon.w, icon.h);
		if (icon.src instanceof HTMLCanvasElement) icon.src.width = icon.src.height = 0;
		const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', settings.quality));
		canvas.width = canvas.height = 0;
		if (!blob) throw new Error('The browser could not create the WebP.');
		// Browsers that can't write WebP (such as Safari) quietly hand back a PNG instead.
		if (blob.type !== 'image/webp') throw new Error('This browser can\'t create WebP files. Please use Chrome, Edge or Firefox.');
		return { blob: blob, w: icon.w, h: icon.h, count: icon.count };
	}

	function resetItem(item) {
		item.status = 'pending';
		item.webpBlob = null;
		const card = item.cardEl;
		const statusEl = card.querySelector('[data-status]');
		statusEl.textContent = 'Queued';
		statusEl.className = 'card-status pending';
		card.querySelector('[data-dl]').disabled = true;
		card.removeAttribute('title');
		removeTag(card);
		card.querySelector('[data-size]').textContent = formatBytes(item.file.size) + ' ICO';
	}

	async function processQueue() {
		if (converting) return;
		converting = true;
		let item;
		while ((item = items.find((i) => i.status === 'pending'))) {
			const settings = getSettings();
			const version = settingsVersion;
			item.status = 'working';
			const statusEl = item.cardEl.querySelector('[data-status]');
			statusEl.textContent = 'Converting…';
			statusEl.className = 'card-status processing';
			showVeil(item.cardEl);
			updateToolbarStatus();
			await new Promise((r) => setTimeout(r, 0));
			try {
				const out = await convertToWebp(item, settings);
				if (!items.includes(item)) continue; // cleared while converting
				hideVeil(item.cardEl);
				if (version !== settingsVersion) { resetItem(item); continue; } // options changed mid-way
				item.webpBlob = out.blob;
				item.status = 'done';
				if (item.previewURL) URL.revokeObjectURL(item.previewURL);
				item.previewURL = URL.createObjectURL(out.blob);
				item.cardEl.querySelector('[data-img]').src = item.previewURL;
				statusEl.textContent = 'Done';
				statusEl.className = 'card-status done';
				addTag(item.cardEl, 'WebP');
				item.cardEl.querySelector('[data-dl]').disabled = false;
				const sizeEl = item.cardEl.querySelector('[data-size]');
				sizeEl.textContent = '';
				sizeEl.append(out.w + '×' + out.h + (out.count > 1 ? ' (largest of ' + out.count + ')' : '') + ' — ' + formatBytes(item.file.size) + ' → ');
				const to = document.createElement('span');
				to.className = 'jp-to';
				to.textContent = formatBytes(out.blob.size);
				sizeEl.appendChild(to);
			} catch (e) {
				console.error(e);
				if (!items.includes(item)) continue;
				hideVeil(item.cardEl);
				if (version !== settingsVersion) { resetItem(item); continue; }
				item.status = 'error';
				statusEl.textContent = 'Failed';
				statusEl.className = 'card-status error';
				item.cardEl.title = e && e.message ? e.message : String(e);
				item.cardEl.querySelector('[data-size]').textContent = e && e.message ? e.message : 'Conversion failed';
			}
			updateToolbarStatus();
		}
		converting = false;
		updateToolbarStatus();
	}

	function onSettingsChange() {
		settingsVersion++;
		items.forEach((i) => { if (i.status === 'done' || i.status === 'error') resetItem(i); });
		updateToolbarStatus();
		processQueue();
	}

	bgInput.addEventListener('change', onSettingsChange);
	transparentInput.addEventListener('change', () => {
		bgInput.disabled = transparentInput.checked;
		onSettingsChange();
	});
	qualityInput.addEventListener('input', () => { qualityVal.textContent = qualityInput.value; });
	qualityInput.addEventListener('change', onSettingsChange);

	function addFiles(fileList) {
		const all = Array.from(fileList);
		const icos = all.filter(isIco);
		const skipped = all.length - icos.length;
		if (icos.length === 0) {
			showError('Only ICO files can be converted here. ' + (skipped === 1 ? 'That file was' : 'Those files were') + ' skipped.');
			return;
		}
		if (skipped) showError(skipped + ' file' + (skipped === 1 ? ' was' : 's were') + ' skipped because only ICO files are converted.');
		else clearError();

		stage.classList.add('compact');
		toolbar.classList.add('show');
		icos.forEach((file) => {
			const item = { id: ++idCounter, file: file, originalURL: URL.createObjectURL(file), previewURL: null, status: 'pending', webpBlob: null };
			item.cardEl = makeCard(item);
			items.push(item);
		});
		refreshDropMsg();
		updateToolbarStatus();
		processQueue();
	}

	stage.addEventListener('click', () => fileInput.click());
	fileInput.addEventListener('change', (e) => { if (e.target.files.length) addFiles(e.target.files); fileInput.value = ''; });
	['dragenter', 'dragover'].forEach((evt) => stage.addEventListener(evt, (e) => { e.preventDefault(); stage.classList.add('drag'); }));
	['dragleave', 'drop'].forEach((evt) => stage.addEventListener(evt, (e) => { e.preventDefault(); stage.classList.remove('drag'); }));
	stage.addEventListener('drop', (e) => { if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files); });

	clearBtn.addEventListener('click', () => {
		items.forEach((i) => {
			URL.revokeObjectURL(i.originalURL);
			if (i.previewURL) URL.revokeObjectURL(i.previewURL);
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
		if (done.length === 1) { triggerDownload(done[0].webpBlob, webpName(done[0].file.name)); return; }
		downloadAllBtn.disabled = true;
		const label = downloadAllBtn.innerHTML;
		downloadAllBtn.textContent = 'Zipping…';
		try {
			const zip = new JSZip();
			const taken = new Set();
			done.forEach((i) => zip.file(uniqueName(webpName(i.file.name), taken), i.webpBlob));
			const content = await zip.generateAsync({ type: 'blob' });
			triggerDownload(content, 'ico-to-webp.zip');
		} catch (e) {
			console.error(e);
			showError('Could not build the zip file: ' + (e && e.message ? e.message : String(e)));
		}
		downloadAllBtn.innerHTML = label;
		downloadAllBtn.disabled = false;
	});

})();
