(function() {
	'use strict';

	const $ = (id) => document.getElementById(id);
	const WORKER_SRC = 'assets/vendors/pdf/pdf.worker.min.js';
	const MAX_SIDE = 16000; // px, the largest image side browsers handle reliably
	const MAX_AREA = 100e6; // px

	const dz = $('dropzone'),
		fi = $('fileInput'),
		tool = $('tool'),
		grid = $('p2iPages'),
		errEl = $('err'),
		goBtn = $('go'),
		zipBtn = $('zipAll'),
		rangeEl = $('p2iRange'),
		dpiSel = $('p2iDpi'),
		qualEl = $('p2iQuality'),
		qualVal = $('p2iQualityVal'),
		qualRow = $('p2iQualityRow'),
		transRow = $('p2iTransRow'),
		transEl = $('p2iTransparent'),
		pwBox = $('p2iPassword'),
		pwInput = $('p2iPwInput'),
		pwErr = $('p2iPwErr');

	let pdf = null,
		file = null,
		fileData = null,
		pages = [], // { n, w, h (points), sel, card, out }
		format = 'png',
		busy = false,
		thumbObserver = null,
		loadToken = 0;

	if(!window.pdfjsLib) showErr('The PDF reader did not load. Make sure assets/vendors/pdf/pdf.min.js is on your site.');
	else pdfjsLib.GlobalWorkerOptions.workerSrc = WORKER_SRC;

	// ---------- helpers ----------

	function fmt(n) {
		return n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(2) + ' MB';
	}

	function showErr(t) {
		errEl.textContent = t || '';
		errEl.classList.toggle('show', !!t);
	}

	function save(name, blob) {
		const a = document.createElement('a');
		a.href = URL.createObjectURL(blob);
		a.download = name;
		document.body.appendChild(a);
		a.click();
		setTimeout(() => {
			URL.revokeObjectURL(a.href);
			a.remove();
		}, 4000);
	}

	function baseName() {
		return (file ? file.name : 'document').replace(/\.pdf$/i, '').replace(/[\\/:*?"<>|]+/g, '_') || 'document';
	}

	const EXT = { png: 'png', jpg: 'jpg', webp: 'webp' };
	const MIME = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };

	function outName(n) {
		const digits = String(pages.length).length;
		return baseName() + '-page-' + String(n).padStart(Math.max(2, digits), '0') + '.' + EXT[format];
	}

	// pixel size of a page at the chosen resolution, kept within browser limits
	function outSize(p) {
		const dpi = parseInt(dpiSel.value, 10);
		let s = dpi / 72;
		let w = p.w * s,
			h = p.h * s;
		const k = Math.min(1, MAX_SIDE / Math.max(w, h), Math.sqrt(MAX_AREA / (w * h)));
		return {
			scale: s * k,
			w: Math.max(1, Math.round(w * k)),
			h: Math.max(1, Math.round(h * k)),
			limited: k < 1,
			dpi: dpi * k
		};
	}

	// ---------- writing the resolution into PNG / JPEG files ----------

	const CRC_TABLE = (() => {
		const t = new Uint32Array(256);
		for(let n = 0; n < 256; n++) {
			let c = n;
			for(let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
			t[n] = c >>> 0;
		}
		return t;
	})();

	function crc32(bytes) {
		let c = 0xFFFFFFFF;
		for(let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
		return (c ^ 0xFFFFFFFF) >>> 0;
	}

	function withDpi(buf, fmtName, dpi) {
		const u8 = new Uint8Array(buf);
		if(fmtName === 'png' && u8[12] === 0x49 && u8[13] === 0x48) { // pHYs chunk after IHDR
			const ppm = Math.round(dpi / 0.0254);
			const chunk = new Uint8Array(21),
				dv = new DataView(chunk.buffer);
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
		if(fmtName === 'jpg' && u8[2] === 0xFF && u8[3] === 0xE0 && u8[6] === 0x4A && u8[7] === 0x46) { // JFIF density
			const v = Math.max(1, Math.min(65535, Math.round(dpi)));
			u8[13] = 1;
			u8[14] = v >> 8;
			u8[15] = v & 255;
			u8[16] = v >> 8;
			u8[17] = v & 255;
		}
		return u8;
	}

	// ---------- opening a PDF ----------

	dz.onclick = (e) => {
		if(!e.target.closest('#p2iPassword')) fi.click();
	};
	dz.onkeydown = (e) => {
		if((e.key === 'Enter' || e.key === ' ') && !e.target.closest('#p2iPassword')) {
			e.preventDefault();
			fi.click();
		}
	};
	['dragover', 'dragenter'].forEach((t) => dz.addEventListener(t, (e) => {
		e.preventDefault();
		dz.classList.add('drag');
	}));
	['dragleave', 'drop'].forEach((t) => dz.addEventListener(t, (e) => {
		e.preventDefault();
		dz.classList.remove('drag');
	}));
	dz.addEventListener('drop', (e) => openFile(e.dataTransfer.files[0]));
	fi.onchange = () => {
		openFile(fi.files[0]);
		fi.value = '';
	};
	$('change').onclick = () => fi.click();

	async function openFile(f) {
		if(!f) return;
		showErr('');
		if(!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') {
			showErr('Please choose a PDF file.');
			return;
		}
		file = f;
		fileData = new Uint8Array(await f.arrayBuffer());
		pwBox.hidden = true;
		await load('');
	}

	async function load(password) {
		const token = ++loadToken;
		try {
			if(pdf) {
				pdf.destroy();
				pdf = null;
			}
			// pdf.js takes ownership of the bytes it is given, so pass a copy
			const doc = await pdfjsLib.getDocument({
				data: fileData.slice(),
				password: password || undefined
			}).promise;
			if(token !== loadToken) return;
			pdf = doc;
		} catch(e) {
			if(e && e.name === 'PasswordException') {
				dz.hidden = false;
				tool.hidden = true;
				pwBox.hidden = false;
				pwErr.textContent = e.code === 2 ? 'That password is not right. Try again.' : '';
				pwInput.value = '';
				pwInput.focus();
				return;
			}
			console.error(e);
			showErr('This file could not be opened. It may be damaged or not a real PDF.');
			return;
		}
		pwBox.hidden = true;
		pages = [];
		for(let i = 1; i <= pdf.numPages; i++) {
			const pg = await pdf.getPage(i);
			const vp = pg.getViewport({ scale: 1 });
			pages.push({ n: i, w: vp.width, h: vp.height, sel: true, out: null });
		}
		$('fname').textContent = file.name;
		$('finfo').textContent = pdf.numPages + ' page' + (pdf.numPages === 1 ? '' : 's') + ' · ' + fmt(file.size);
		dz.hidden = true;
		tool.hidden = false;
		rangeEl.value = '';
		buildGrid();
		updateSummary();
	}

	$('p2iPwForm').addEventListener('submit', (e) => {
		e.preventDefault();
		if(pwInput.value) load(pwInput.value);
	});

	// ---------- page grid ----------

	function buildGrid() {
		if(thumbObserver) thumbObserver.disconnect();
		grid.innerHTML = '';
		thumbObserver = new IntersectionObserver((entries) => {
			entries.forEach((en) => {
				if(en.isIntersecting) {
					thumbObserver.unobserve(en.target);
					drawThumb(en.target._page);
				}
			});
		}, { root: null, rootMargin: '300px' });
		pages.forEach((p) => {
			const card = document.createElement('div');
			card.className = 'p2i-card';
			card._page = p;
			p.card = card;
			card.innerHTML =
				'<label class="p2i-check"><input type="checkbox" checked aria-label="Select page ' + p.n + '"><span></span></label>' +
				'<div class="p2i-thumb"><div class="p2i-ph">' + p.n + '</div></div>' +
				'<div class="p2i-foot"><div class="p2i-row"><strong>Page ' + p.n + '</strong><small class="p2i-dim"></small></div>' +
				'<div class="p2i-row p2i-res" hidden><small class="p2i-size"></small><button type="button" class="dl">Download</button></div></div>';
			card.querySelector('input').addEventListener('change', (e) => {
				p.sel = e.target.checked;
				card.classList.toggle('is-off', !p.sel);
				rangeEl.value = '';
				updateSummary();
			});
			card.querySelector('.p2i-thumb').addEventListener('click', () => {
				const cb = card.querySelector('input');
				cb.checked = !cb.checked;
				cb.dispatchEvent(new Event('change'));
			});
			card.querySelector('.dl').addEventListener('click', () => {
				if(p.out) save(p.out.name, p.out.blob);
			});
			grid.appendChild(card);
			thumbObserver.observe(card);
		});
		updateDims();
	}

	async function drawThumb(p) {
		if(!pdf || p.thumbDone) return;
		p.thumbDone = true;
		try {
			const pg = await pdf.getPage(p.n);
			const dpr = Math.min(window.devicePixelRatio || 1, 2);
			const scale = (170 * dpr) / Math.max(p.w, p.h);
			const vp = pg.getViewport({ scale: scale });
			const c = document.createElement('canvas');
			c.width = Math.ceil(vp.width);
			c.height = Math.ceil(vp.height);
			await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
			const box = p.card.querySelector('.p2i-thumb');
			box.innerHTML = '';
			box.appendChild(c);
		} catch(e) {
			p.thumbDone = false;
		}
	}

	function updateDims() {
		pages.forEach((p) => {
			const s = outSize(p);
			const el = p.card.querySelector('.p2i-dim');
			el.textContent = s.w.toLocaleString() + ' × ' + s.h.toLocaleString() + ' px';
			el.title = s.limited ? 'Reduced to stay within what a browser can save' : '';
		});
	}

	function selectedPages() {
		return pages.filter((p) => p.sel);
	}

	function updateSummary() {
		const n = selectedPages().length;
		$('p2iSummary').textContent = n + ' of ' + pages.length + ' page' + (pages.length === 1 ? '' : 's') + ' selected';
		goBtn.disabled = !n || busy;
		const limited = selectedPages().some((p) => outSize(p).limited);
		$('p2iLimitNote').hidden = !limited;
	}

	function setAll(on) {
		pages.forEach((p) => {
			p.sel = on;
			p.card.querySelector('input').checked = on;
			p.card.classList.toggle('is-off', !on);
		});
		updateSummary();
	}

	$('p2iAll').onclick = () => {
		rangeEl.value = '';
		setAll(true);
	};
	$('p2iNone').onclick = () => {
		rangeEl.value = '';
		setAll(false);
	};

	function parseRange(s, max) {
		const set = new Set();
		s.split(',').map((x) => x.trim()).filter(Boolean).forEach((part) => {
			const m = part.match(/^(\d+)\s*(?:-\s*(\d*))?$/);
			if(!m) throw new Error('“' + part + '” is not a page number or range.');
			const a = parseInt(m[1], 10),
				b = m[2] === undefined ? a : (m[2] === '' ? max : parseInt(m[2], 10));
			if(a < 1 || b < 1 || a > max || b > max) throw new Error('This PDF has pages 1 to ' + max + '.');
			for(let i = Math.min(a, b); i <= Math.max(a, b); i++) set.add(i);
		});
		return set;
	}

	rangeEl.addEventListener('input', () => {
		showErr('');
		const v = rangeEl.value.trim();
		if(!v) {
			setAll(true);
			return;
		}
		try {
			const set = parseRange(v, pages.length);
			pages.forEach((p) => {
				p.sel = set.has(p.n);
				p.card.querySelector('input').checked = p.sel;
				p.card.classList.toggle('is-off', !p.sel);
			});
			updateSummary();
		} catch(e) {
			showErr(e.message);
		}
	});

	// ---------- settings ----------

	document.querySelectorAll('#p2iFormat button').forEach((b) => b.addEventListener('click', () => {
		format = b.dataset.f;
		document.querySelectorAll('#p2iFormat button').forEach((x) => x.classList.toggle('on', x === b));
		qualRow.hidden = format === 'png';
		transRow.hidden = format === 'jpg';
		clearResults();
	}));

	dpiSel.addEventListener('change', () => {
		updateDims();
		updateSummary();
		clearResults();
	});
	qualEl.addEventListener('input', () => {
		qualVal.textContent = qualEl.value + '%';
		clearResults();
	});
	transEl.addEventListener('change', clearResults);

	function clearResults() {
		pages.forEach((p) => {
			p.out = null;
			if(p.card) {
				p.card.classList.remove('is-done');
				p.card.querySelector('.p2i-res').hidden = true;
			}
		});
		zipBtn.hidden = true;
		$('p2iDone').textContent = '';
	}

	// ---------- converting ----------

	function setBusy(on, text) {
		busy = on;
		goBtn.disabled = on || !selectedPages().length;
		goBtn.innerHTML = on ? '<i class="fa-solid fa-spinner fa-spin me-2"></i>' + text : '<i class="fa-regular fa-images me-2"></i>Convert to ' + format.toUpperCase();
		$('change').disabled = on;
	}

	async function renderPage(p) {
		const s = outSize(p);
		const pg = await pdf.getPage(p.n);
		const vp = pg.getViewport({ scale: s.scale });
		const c = document.createElement('canvas');
		c.width = s.w;
		c.height = s.h;
		const ctx = c.getContext('2d');
		if(!ctx) throw new Error('This page is too large for your browser at this resolution.');
		const clear = transEl.checked && format !== 'jpg';
		await pg.render({
			canvasContext: ctx,
			viewport: vp,
			background: clear ? 'rgba(0,0,0,0)' : '#ffffff',
			annotationMode: pdfjsLib.AnnotationMode ? pdfjsLib.AnnotationMode.ENABLE_STORAGE : undefined
		}).promise;
		const q = parseInt(qualEl.value, 10) / 100;
		const blob = await new Promise((res) => c.toBlob(res, MIME[format], format === 'png' ? undefined : q));
		c.width = c.height = 1; // free the memory straight away
		if(!blob) throw new Error('Your browser could not save page ' + p.n + ' as ' + format.toUpperCase() + '.');
		if(format === 'webp' && blob.type !== 'image/webp') throw new Error('Your browser cannot save WEBP images. Choose PNG or JPG.');
		const bytes = withDpi(await blob.arrayBuffer(), format, s.dpi);
		pg.cleanup();
		return new Blob([bytes], { type: MIME[format] });
	}

	goBtn.addEventListener('click', async() => {
		const list = selectedPages();
		if(!list.length || busy) return;
		showErr('');
		clearResults();
		let done = 0,
			total = 0;
		try {
			for(const p of list) {
				setBusy(true, 'Converting page ' + p.n + ' (' + (done + 1) + ' of ' + list.length + ')…');
				p.card.classList.add('is-working');
				const blob = await renderPage(p);
				p.out = { name: outName(p.n), blob: blob };
				total += blob.size;
				done++;
				p.card.classList.remove('is-working');
				p.card.classList.add('is-done');
				const res = p.card.querySelector('.p2i-res');
				res.hidden = false;
				res.querySelector('.p2i-size').textContent = fmt(blob.size);
			}
		} catch(e) {
			console.error(e);
			showErr(e && e.message ? e.message : 'Something went wrong while converting.');
		} finally {
			pages.forEach((p) => p.card && p.card.classList.remove('is-working'));
			setBusy(false);
		}
		if(!done) return;
		$('p2iDone').textContent = done + ' image' + (done === 1 ? '' : 's') + ' ready · ' + fmt(total);
		zipBtn.hidden = done < 2;
		if(done === 1) {
			const p = list.find((x) => x.out);
			save(p.out.name, p.out.blob);
		}
		$('p2iResultBar').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
	});

	zipBtn.addEventListener('click', async() => {
		const ready = pages.filter((p) => p.out);
		if(!ready.length) return;
		if(!window.JSZip) {
			showErr('The ZIP library did not load. Download the images one by one.');
			return;
		}
		const label = zipBtn.innerHTML;
		zipBtn.disabled = true;
		zipBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin me-2"></i>Zipping…';
		try {
			const z = new JSZip();
			// images are already compressed, so just store them
			ready.forEach((p) => z.file(p.out.name, p.out.blob, { compression: 'STORE' }));
			save(baseName() + '-images.zip', await z.generateAsync({ type: 'blob' }));
		} catch(e) {
			showErr('Could not make the ZIP file.');
		} finally {
			zipBtn.disabled = false;
			zipBtn.innerHTML = label;
		}
	});
})();
