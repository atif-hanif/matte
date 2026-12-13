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
	const sizeInputs = Array.from(document.querySelectorAll('input[name="jpSize"]'));
	const fitSelect = $('jpFit');
	const modeSelect = $('jpMode');

	let items = [];
	let idCounter = 0;
	let converting = false;
	let settingsVersion = 0;

	function showError(msg) { errBox.textContent = msg; errBox.classList.add('show'); }
	function clearError() { errBox.classList.remove('show'); errBox.textContent = ''; }

	function isJpeg(file) {
		return /^image\/jpe?g$/i.test(file.type) || /\.(jpe?g|jfif|pjpeg|pjp)$/i.test(file.name);
	}

	function formatBytes(n) {
		if (n < 1024) return n + ' B';
		if (n < 1024 * 1024) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB';
		return (n / 1024 / 1024).toFixed(2) + ' MB';
	}

	function icoName(name, size) {
		return (name.replace(/\.[^/.]+$/, '') || 'icon') + (size ? '-' + size + 'x' + size : '') + '.ico';
	}

	function totalBytes(outputs) {
		return outputs.reduce((sum, o) => sum + o.blob.size, 0);
	}

	// One file downloads directly. Several files (one per size) come together in a zip.
	async function downloadItem(item) {
		if (!item.outputs || !item.outputs.length) return;
		if (item.outputs.length === 1) {
			triggerDownload(item.outputs[0].blob, item.outputs[0].name);
			return;
		}
		try {
			const zip = new JSZip();
			item.outputs.forEach((o) => zip.file(o.name, o.blob));
			const content = await zip.generateAsync({ type: 'blob' });
			triggerDownload(content, (item.file.name.replace(/\.[^/.]+$/, '') || 'icon') + '-icons.zip');
		} catch (e) {
			console.error(e);
			showError('Could not build the zip file: ' + (e && e.message ? e.message : String(e)));
		}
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

	function getSizes() {
		return sizeInputs.filter((c) => c.checked).map((c) => +c.value).sort((a, b) => a - b);
	}

	function getSettings() {
		return { sizes: getSizes(), fit: fitSelect.value, mode: modeSelect.value };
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
			dropBig.textContent = 'Drop JPG photos here';
			dropSmall.innerHTML = 'or <b>click to browse</b> — select as many as you like';
		} else {
			dropBig.textContent = 'Drop more JPG photos here';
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
					'<button type="button" class="card-dl" data-dl disabled title="Download ICO"><i class="fa-solid fa-download"></i></button>' +
				'</div>' +
				'<div class="jp-size" data-size></div>' +
			'</div>';
		card.querySelector('[data-img]').src = item.originalURL;
		card.querySelector('[data-name]').textContent = item.file.name;
		card.querySelector('[data-size]').textContent = formatBytes(item.file.size) + ' JPG';
		card.querySelector('[data-dl]').addEventListener('click', () => downloadItem(item));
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
			toolbarStatus.textContent = 'Done — ' + done + ' ICO' + (done === 1 ? '' : 's') + ' ready';
		}
		downloadAllBtn.disabled = done === 0;
	}

	// Scale down in steps of half so small icons (16, 32 px) stay sharp instead of jagged.
	function stepDown(src, sx, sy, sw, sh, dw, dh) {
		while (sw / 2 >= dw && sh / 2 >= dh) {
			const c = document.createElement('canvas');
			c.width = Math.max(1, Math.round(sw / 2));
			c.height = Math.max(1, Math.round(sh / 2));
			const g = c.getContext('2d');
			g.imageSmoothingEnabled = true;
			g.imageSmoothingQuality = 'high';
			g.drawImage(src, sx, sy, sw, sh, 0, 0, c.width, c.height);
			src = c; sx = 0; sy = 0; sw = c.width; sh = c.height;
		}
		return { src: src, sx: sx, sy: sy, sw: sw, sh: sh };
	}

	function renderSize(img, w, h, size, fit) {
		let sx = 0, sy = 0, sw = w, sh = h, dx = 0, dy = 0, dw = size, dh = size;
		if (fit === 'crop') {
			const s = Math.min(w, h);
			sx = (w - s) / 2; sy = (h - s) / 2; sw = s; sh = s;
		} else {
			const scale = Math.min(size / w, size / h);
			dw = Math.max(1, Math.round(w * scale));
			dh = Math.max(1, Math.round(h * scale));
			dx = Math.floor((size - dw) / 2);
			dy = Math.floor((size - dh) / 2);
		}
		const s = stepDown(img, sx, sy, sw, sh, dw, dh);
		const canvas = document.createElement('canvas');
		canvas.width = size;
		canvas.height = size;
		const ctx = canvas.getContext('2d');
		ctx.imageSmoothingEnabled = true;
		ctx.imageSmoothingQuality = 'high';
		ctx.drawImage(s.src, s.sx, s.sy, s.sw, s.sh, dx, dy, dw, dh);
		return canvas;
	}

	function canvasToPng(canvas) {
		return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
	}

	// ICO file = 6-byte header + 16-byte entry per image + PNG data for each image.
	function buildIco(images) {
		const headerSize = 6 + 16 * images.length;
		const total = images.reduce((sum, im) => sum + im.bytes.length, headerSize);
		const buf = new ArrayBuffer(total);
		const dv = new DataView(buf);
		const u8 = new Uint8Array(buf);
		dv.setUint16(0, 0, true);              // reserved
		dv.setUint16(2, 1, true);              // type 1 = icon
		dv.setUint16(4, images.length, true);  // number of images
		let offset = headerSize;
		images.forEach((im, i) => {
			const e = 6 + 16 * i;
			const dim = im.size >= 256 ? 0 : im.size; // 0 means 256
			dv.setUint8(e, dim);
			dv.setUint8(e + 1, dim);
			dv.setUint8(e + 2, 0);                 // no palette
			dv.setUint8(e + 3, 0);                 // reserved
			dv.setUint16(e + 4, 1, true);          // color planes
			dv.setUint16(e + 6, 32, true);         // bits per pixel
			dv.setUint32(e + 8, im.bytes.length, true);
			dv.setUint32(e + 12, offset, true);
			u8.set(im.bytes, offset);
			offset += im.bytes.length;
		});
		return new Blob([buf], { type: 'image/x-icon' });
	}

	async function convertToIco(item, settings) {
		const img = await loadImageEl(item.originalURL);
		const w = img.naturalWidth, h = img.naturalHeight;
		if (!w || !h) throw new Error('The image has no pixels.');
		const images = [];
		let previewBlob = null;
		for (const size of settings.sizes) {
			const canvas = renderSize(img, w, h, size, settings.fit);
			const blob = await canvasToPng(canvas);
			canvas.width = canvas.height = 0;
			if (!blob) throw new Error('The browser could not create the icon.');
			images.push({ size: size, bytes: new Uint8Array(await blob.arrayBuffer()) });
			previewBlob = blob; // the largest size ends up as the preview
		}
		// Either one ICO holding every size, or one ICO per size.
		const outputs = settings.mode === 'single'
			? [{ blob: buildIco(images), name: icoName(item.file.name) }]
			: images.map((im) => ({ blob: buildIco([im]), name: icoName(item.file.name, im.size) }));
		return { outputs: outputs, preview: previewBlob };
	}

	function resetItem(item) {
		item.status = 'pending';
		item.outputs = null;
		const card = item.cardEl;
		const statusEl = card.querySelector('[data-status]');
		statusEl.textContent = 'Queued';
		statusEl.className = 'card-status pending';
		card.querySelector('[data-dl]').disabled = true;
		card.removeAttribute('title');
		removeTag(card);
		card.querySelector('[data-size]').textContent = formatBytes(item.file.size) + ' JPG';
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
				const out = await convertToIco(item, settings);
				if (!items.includes(item)) continue; // cleared while converting
				hideVeil(item.cardEl);
				if (version !== settingsVersion) { resetItem(item); continue; } // options changed mid-way
				item.outputs = out.outputs;
				item.status = 'done';
				if (item.previewURL) URL.revokeObjectURL(item.previewURL);
				item.previewURL = URL.createObjectURL(out.preview);
				item.cardEl.querySelector('[data-img]').src = item.previewURL;
				statusEl.textContent = 'Done';
				statusEl.className = 'card-status done';
				addTag(item.cardEl, 'ICO');
				item.cardEl.querySelector('[data-dl]').disabled = false;
				const sizeEl = item.cardEl.querySelector('[data-size]');
				sizeEl.textContent = '';
				const n = out.outputs.length;
				sizeEl.append(settings.sizes.join(', ') + ' px · ' + (n > 1 ? n + ' files' : '1 file') + ' — ' + formatBytes(item.file.size) + ' → ');
				const to = document.createElement('span');
				to.className = 'jp-to';
				to.textContent = formatBytes(totalBytes(out.outputs));
				sizeEl.appendChild(to);
			} catch (e) {
				console.error(e);
				if (!items.includes(item)) continue;
				hideVeil(item.cardEl);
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

	sizeInputs.forEach((input) => input.addEventListener('change', () => {
		if (getSizes().length === 0) {
			input.checked = true;
			showError('Pick at least one icon size.');
			return;
		}
		clearError();
		onSettingsChange();
	}));
	fitSelect.addEventListener('change', onSettingsChange);
	modeSelect.addEventListener('change', onSettingsChange);

	function addFiles(fileList) {
		const all = Array.from(fileList);
		const jpgs = all.filter(isJpeg);
		const skipped = all.length - jpgs.length;
		if (jpgs.length === 0) {
			showError('Only JPG / JPEG files can be converted here. ' + (skipped === 1 ? 'That file was' : 'Those files were') + ' skipped.');
			return;
		}
		if (skipped) showError(skipped + ' file' + (skipped === 1 ? ' was' : 's were') + ' skipped because only JPG / JPEG files are converted.');
		else clearError();

		stage.classList.add('compact');
		toolbar.classList.add('show');
		jpgs.forEach((file) => {
			const item = { id: ++idCounter, file: file, originalURL: URL.createObjectURL(file), previewURL: null, status: 'pending', outputs: null };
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
		const files = [];
		items.filter((i) => i.status === 'done').forEach((i) => i.outputs.forEach((o) => files.push(o)));
		if (!files.length) return;
		if (files.length === 1) { triggerDownload(files[0].blob, files[0].name); return; }
		downloadAllBtn.disabled = true;
		const label = downloadAllBtn.innerHTML;
		downloadAllBtn.textContent = 'Zipping…';
		try {
			const zip = new JSZip();
			const taken = new Set();
			files.forEach((o) => zip.file(uniqueName(o.name, taken), o.blob));
			const content = await zip.generateAsync({ type: 'blob' });
			triggerDownload(content, 'jpg-to-ico.zip');
		} catch (e) {
			console.error(e);
			showError('Could not build the zip file: ' + (e && e.message ? e.message : String(e)));
		}
		downloadAllBtn.innerHTML = label;
		downloadAllBtn.disabled = false;
	});

})();