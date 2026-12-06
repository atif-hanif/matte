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
	const scaleSelect = $('jpScale');
	const widthInput = $('jpWidth');
	const widthUnit = $('jpWidthUnit');
	const bgInput = $('jpBg');
	const transparentInput = $('jpTransparent');
	const qualityInput = $('jpQuality');
	const qualityVal = $('jpQualityVal');

	const SVG_NS = 'http://www.w3.org/2000/svg';
	const MAX_SIDE = 16383; // largest size a WebP file can hold
	const MAX_AREA = 16777216; // about 4096 × 4096, the safe limit across browsers

	let items = [];
	let idCounter = 0;
	let converting = false;
	let settingsVersion = 0;

	function showError(msg) { errBox.textContent = msg; errBox.classList.add('show'); }
	function clearError() { errBox.classList.remove('show'); errBox.textContent = ''; }

	function isSvg(file) {
		return /^image\/svg\+xml$/i.test(file.type) || /\.svg$/i.test(file.name);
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
		const custom = scaleSelect.value === 'custom';
		return {
			scale: custom ? null : +scaleSelect.value,
			width: custom ? Math.max(1, Math.min(MAX_SIDE, Math.round(+widthInput.value) || 1024)) : null,
			bg: transparentInput.checked ? null : (bgInput.value || '#ffffff'),
			quality: (+qualityInput.value || 90) / 100
		};
	}

	function loadImageEl(src) {
		return new Promise((resolve, reject) => {
			const img = new Image();
			img.onload = () => resolve(img);
			img.onerror = () => reject(new Error('This SVG could not be drawn by the browser.'));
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
			dropBig.textContent = 'Drop SVG files here';
			dropSmall.innerHTML = 'or <b>click to browse</b> — select as many as you like';
		} else {
			dropBig.textContent = 'Drop more SVG files here';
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
		card.querySelector('[data-size]').textContent = formatBytes(item.file.size) + ' SVG';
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

	// Turn an SVG length like "24", "24px", "10mm" or "2in" into CSS pixels. Percentages return null.
	function parseLength(v) {
		if (!v) return null;
		const m = /^\s*([\d.]+(?:e[-+]?\d+)?)\s*(px|pt|pc|mm|cm|in|em|ex)?\s*$/i.exec(v);
		if (!m) return null;
		const units = { px: 1, pt: 96 / 72, pc: 16, mm: 96 / 25.4, cm: 96 / 2.54, in: 96, em: 16, ex: 8 };
		const n = parseFloat(m[1]) * units[(m[2] || 'px').toLowerCase()];
		return n > 0 ? n : null;
	}

	// Many SVGs saved by hand or by older tools leave out the namespaces. Add them so the browser can draw the file.
	function fixNamespaces(text) {
		const open = /<svg\b[^>]*>/i.exec(text);
		if (!open) return text;
		let tag = open[0];
		if (!/\sxmlns\s*=/.test(tag)) tag = tag.replace(/<svg\b/i, '<svg xmlns="' + SVG_NS + '"');
		if (/xlink:/.test(text) && !/\sxmlns:xlink\s*=/.test(tag)) tag = tag.replace(/<svg\b/i, '<svg xmlns:xlink="http://www.w3.org/1999/xlink"');
		return text.slice(0, open.index) + tag + text.slice(open.index + open[0].length);
	}

	function parseSvg(text) {
		const doc = new DOMParser().parseFromString(fixNamespaces(text), 'image/svg+xml');
		const svg = doc.documentElement;
		if (doc.getElementsByTagName('parsererror').length || !svg || svg.localName !== 'svg' || svg.namespaceURI !== SVG_NS) {
			throw new Error('This file is not a valid SVG.');
		}
		let w = parseLength(svg.getAttribute('width'));
		let h = parseLength(svg.getAttribute('height'));
		const vb = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
		const hasVb = vb.length === 4 && vb.every(isFinite) && vb[2] > 0 && vb[3] > 0;
		if (!(w && h)) {
			if (hasVb) {
				if (w) h = w * vb[3] / vb[2];
				else if (h) w = h * vb[2] / vb[3];
				else { w = vb[2]; h = vb[3]; }
			} else {
				w = w || 300; h = h || 150; // the browser's default size for SVG with no size
			}
		}
		// Without a viewBox, changing width/height would crop instead of scale, so add one.
		if (!hasVb) svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
		return { svg: svg, w: w, h: h };
	}

	async function convertToWebp(item, settings) {
		const text = await item.file.text();
		const parsed = parseSvg(text);
		let outW, outH;
		if (settings.width) {
			outW = settings.width;
			outH = Math.max(1, Math.round(parsed.h * outW / parsed.w));
		} else {
			outW = Math.max(1, Math.round(parsed.w * settings.scale));
			outH = Math.max(1, Math.round(parsed.h * settings.scale));
		}
		if (outW > MAX_SIDE || outH > MAX_SIDE || outW * outH > MAX_AREA) {
			throw new Error('Too large to convert at ' + outW + '×' + outH + '. Choose a smaller size.');
		}
		parsed.svg.setAttribute('width', outW);
		parsed.svg.setAttribute('height', outH);
		parsed.svg.setAttribute('preserveAspectRatio', parsed.svg.getAttribute('preserveAspectRatio') || 'xMidYMid meet');
		const svgBlob = new Blob([new XMLSerializer().serializeToString(parsed.svg)], { type: 'image/svg+xml' });
		const url = URL.createObjectURL(svgBlob);
		let img;
		try { img = await loadImageEl(url); } finally { URL.revokeObjectURL(url); }

		const canvas = document.createElement('canvas');
		canvas.width = outW;
		canvas.height = outH;
		const ctx = canvas.getContext('2d');
		if (settings.bg) { // leave it transparent unless a colour is chosen
			ctx.fillStyle = settings.bg;
			ctx.fillRect(0, 0, outW, outH);
		}
		ctx.drawImage(img, 0, 0, outW, outH);
		let blob;
		try {
			blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', settings.quality));
		} catch (e) {
			throw new Error('This browser blocks saving this SVG as an image (it may contain embedded HTML).');
		}
		canvas.width = canvas.height = 0;
		if (!blob) throw new Error('The browser could not create a WebP this large.');
		// Browsers that can't write WebP (such as Safari) quietly hand back a PNG instead.
		if (blob.type !== 'image/webp') throw new Error('This browser can\'t create WebP files. Please use Chrome, Edge or Firefox.');
		return { blob: blob, w: outW, h: outH };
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
		card.querySelector('[data-size]').textContent = formatBytes(item.file.size) + ' SVG';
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
				sizeEl.append(out.w + '×' + out.h + ' — ' + formatBytes(item.file.size) + ' → ');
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

	scaleSelect.addEventListener('change', () => {
		const custom = scaleSelect.value === 'custom';
		widthInput.hidden = !custom;
		widthUnit.hidden = !custom;
		onSettingsChange();
	});
	widthInput.addEventListener('change', onSettingsChange);
	bgInput.addEventListener('change', onSettingsChange);
	transparentInput.addEventListener('change', () => {
		bgInput.disabled = transparentInput.checked;
		onSettingsChange();
	});
	qualityInput.addEventListener('input', () => { qualityVal.textContent = qualityInput.value; });
	qualityInput.addEventListener('change', onSettingsChange);

	function addFiles(fileList) {
		const all = Array.from(fileList);
		const svgs = all.filter(isSvg);
		const skipped = all.length - svgs.length;
		if (svgs.length === 0) {
			showError('Only SVG files can be converted here. ' + (skipped === 1 ? 'That file was' : 'Those files were') + ' skipped.');
			return;
		}
		if (skipped) showError(skipped + ' file' + (skipped === 1 ? ' was' : 's were') + ' skipped because only SVG files are converted.');
		else clearError();

		stage.classList.add('compact');
		toolbar.classList.add('show');
		svgs.forEach((file) => {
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
			triggerDownload(content, 'svg-to-webp.zip');
		} catch (e) {
			console.error(e);
			showError('Could not build the zip file: ' + (e && e.message ? e.message : String(e)));
		}
		downloadAllBtn.innerHTML = label;
		downloadAllBtn.disabled = false;
	});

})();
