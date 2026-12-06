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

	const qualityInput = $('jpQuality');
	const qualityVal = $('jpQualityVal');

	let items = [];
	let idCounter = 0;
	let converting = false;

	function showError(msg) { errBox.textContent = msg; errBox.classList.add('show'); }
	function clearError() { errBox.classList.remove('show'); errBox.textContent = ''; }

	function isHeic(file) {
		return /^image\/hei[cf](-sequence)?$/i.test(file.type) || /\.(heic|heif)$/i.test(file.name);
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
			dropBig.textContent = 'Drop HEIC photos here';
			dropSmall.innerHTML = 'or <b>click to browse</b> — select as many as you like';
		} else {
			dropBig.textContent = 'Drop more HEIC photos here';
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
		card.querySelector('[data-name]').textContent = item.file.name;
		card.querySelector('[data-size]').textContent = formatBytes(item.file.size) + ' HEIC';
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
			toolbarStatus.textContent = 'Done — ' + done + ' WebP' + (done === 1 ? '' : 's') + ' ready';
		}
		downloadAllBtn.disabled = done === 0;
	}

	
	const DECODER_URL = new URL('../vendors/heic2any/heic2any.min.js', import.meta.url).href;
	let decoderPromise = null;

	function loadDecoder() {
		if (window.heic2any) return Promise.resolve(window.heic2any);
		if (!decoderPromise) {
			decoderPromise = new Promise((resolve, reject) => {
				const el = document.createElement('script');
				el.src = DECODER_URL;
				el.onload = () => window.heic2any ? resolve(window.heic2any) : reject(new Error('decoder missing'));
				el.onerror = () => reject(new Error('decoder failed to load'));
				document.head.appendChild(el);
			}).catch((e) => {
				console.error(e);
				decoderPromise = null;
				throw new Error('Could not load the HEIC decoder. Check your connection and try again.');
			});
		}
		return decoderPromise;
	}

	async function convertToWebp(item) {
		const heic2any = await loadDecoder();
		
		let out;
		try {
			out = await heic2any({ blob: item.file, toType: 'image/png' });
		} catch (e) {
			console.error(e);
			throw new Error('This file could not be read as a HEIC photo.');
		}
		const png = Array.isArray(out) ? out[0] : out;
		if (!png || !png.size) throw new Error('The converter returned no data.');
		const tmpURL = URL.createObjectURL(png);
		let img;
		try {
			img = await loadImageEl(tmpURL);
		} finally {
			URL.revokeObjectURL(tmpURL);
		}
		const w = img.naturalWidth, h = img.naturalHeight;
		if (!w || !h) throw new Error('The image has no pixels.');
		const canvas = document.createElement('canvas');
		canvas.width = w;
		canvas.height = h;
		canvas.getContext('2d').drawImage(img, 0, 0);
		const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', item.quality / 100));
		canvas.width = canvas.height = 0;
		if (!blob) throw new Error('The browser could not create a WebP this large.');
		if (blob.type !== 'image/webp') throw new Error('This browser cannot save WebP images. Try Chrome, Edge or Firefox.');
		return { blob: blob, url: URL.createObjectURL(blob), w: w, h: h };
	}

	async function processQueue() {
		if (converting) return;
		converting = true;
		for (const item of items) {
			if (item.status !== 'pending') continue;
			item.status = 'working';
			const statusEl = item.cardEl.querySelector('[data-status]');
			statusEl.textContent = 'Converting…';
			statusEl.className = 'card-status processing';
			showVeil(item.cardEl);
			updateToolbarStatus();
			await new Promise((r) => setTimeout(r, 0));
			try {
				const out = await convertToWebp(item);
				item.webpBlob = out.blob;
				item.webpURL = out.url;
				item.cardEl.querySelector('[data-img]').src = out.url;
				item.status = 'done';
				statusEl.textContent = 'Done';
				statusEl.className = 'card-status done';
				addTag(item.cardEl, 'WebP');
				item.cardEl.querySelector('[data-dl]').disabled = false;
				const sizeEl = item.cardEl.querySelector('[data-size]');
				sizeEl.textContent = '';
				sizeEl.append(
					(out.w ? out.w + '×' + out.h + ' --- ' : '') + formatBytes(item.file.size) + ' → '
				);
				const to = document.createElement('span');
				to.className = 'jp-to';
				to.textContent = formatBytes(out.blob.size);
				sizeEl.appendChild(to);
			} catch (e) {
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
		const heics = all.filter(isHeic);
		const skipped = all.length - heics.length;
		if (heics.length === 0) {
			showError('Only HEIC / HEIF files can be converted here. ' + (skipped === 1 ? 'That file was' : 'Those files were') + ' skipped.');
			return;
		}
		if (skipped) showError(skipped + ' file' + (skipped === 1 ? ' was' : 's were') + ' skipped because only HEIC / HEIF files are converted.');
		else clearError();

		stage.classList.add('compact');
		toolbar.classList.add('show');
		heics.forEach((file) => {
			const item = { id: ++idCounter, file: file, originalURL: URL.createObjectURL(file), status: 'pending', quality: Number(qualityInput.value), webpBlob: null };
			item.cardEl = makeCard(item);
			items.push(item);
		});
		refreshDropMsg();
		updateToolbarStatus();
		processQueue();
	}

	qualityInput.addEventListener('input', () => { qualityVal.textContent = qualityInput.value; });

	stage.addEventListener('click', () => fileInput.click());
	fileInput.addEventListener('change', (e) => { if (e.target.files.length) addFiles(e.target.files); fileInput.value = ''; });
	['dragenter', 'dragover'].forEach((evt) => stage.addEventListener(evt, (e) => { e.preventDefault(); stage.classList.add('drag'); }));
	['dragleave', 'drop'].forEach((evt) => stage.addEventListener(evt, (e) => { e.preventDefault(); stage.classList.remove('drag'); }));
	stage.addEventListener('drop', (e) => { if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files); });

	clearBtn.addEventListener('click', () => {
		items.forEach((i) => { URL.revokeObjectURL(i.originalURL); if (i.webpURL) URL.revokeObjectURL(i.webpURL); });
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
		const label = downloadAllBtn.textContent;
		downloadAllBtn.textContent = 'Zipping…';
		try {
			const zip = new JSZip();
			const taken = new Set();
			done.forEach((i) => zip.file(uniqueName(webpName(i.file.name), taken), i.webpBlob));
			const content = await zip.generateAsync({ type: 'blob' });   // WebPs are already compressed, so just store them
			triggerDownload(content, 'heic-to-webp.zip');
		} catch (e) {
			console.error(e);
			showError('Could not build the zip file: ' + (e && e.message ? e.message : String(e)));
		}
		downloadAllBtn.textContent = label;
		downloadAllBtn.disabled = false;
	});

})();