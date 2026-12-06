(function() {
	'use strict';

	const PATHS = {
		tesseract: 'assets/vendors/tesseract/tesseract.min.js',
		tessWorker: 'assets/vendors/tesseract/worker.min.js',
		tessDir: 'assets/vendors/tesseract',
		pdf: 'assets/vendors/pdf/pdf.min.js',
		pdfWorker: 'assets/vendors/pdf/pdf.worker.min.js',
		
		langCdn: 'https://tessdata.projectnaptha.com/4.0.0'
	};

	const abs = (p) => new URL(p, location.href).href;
	const MAX_PDF_PAGES = 50;
	const RTL = ['urd', 'ara', 'fas'];

	const $ = (id) => document.getElementById(id);

	const stage = $('ocStage'),
		fileInput = $('ocFileInput'),
		errBox = $('ocErr'),
		statusEl = $('ocStatus'),
		filesEl = $('ocFiles'),
		langEl = $('ocLang'),
		withEngEl = $('ocWithEng'),
		layoutEl = $('ocLayout'),
		modeBox = $('ocMode'),
		cleanEl = $('ocClean'),
		showBoxesEl = $('ocShowBoxes');
	const placeholder = $('ocPlaceholder'),
		canvasWrap = $('ocCanvasWrap'),
		canvas = $('ocCanvas'),
		boxesEl = $('ocBoxes'),
		imgInfo = $('ocImgInfo'),
		textEl = $('ocText'),
		textInfo = $('ocTextInfo'),
		progressEl = $('ocProgress'),
		barEl = $('ocBar');
	const readBtn = $('ocReadBtn'),
		copyBtn = $('ocCopyBtn'),
		dlBtn = $('ocDownloadBtn'),
		clearBtn = $('ocClearBtn');

	let items = [],
		selected = null,
		idCounter = 0,
		working = false,
		rerun = false,
		mode = 'lines';

	function showError(msg) {
		errBox.textContent = msg;
		errBox.classList.add('show');
	}

	function clearError() {
		errBox.classList.remove('show');
		errBox.textContent = '';
	}

	function setStatus(text, busy) {
		statusEl.innerHTML = '';
		if(busy) {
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
		barEl.style.width = Math.round(p * 100) + '%';
	}

	function loadScript(src) {
		return new Promise((resolve, reject) => {
			const s = document.createElement('script');
			s.src = src;
			s.onload = resolve;
			s.onerror = () => reject(new Error('Could not load ' + src));
			document.head.appendChild(s);
		});
	}

	function plural(n, word) {
		return n + ' ' + word + (n === 1 ? '' : 's');
	}

	let worker = null,
		workerKey = '',
		workerPromise = null;
	const progressHook = {
		fn: null
	};

	function langKey() {
		const lang = langEl.value;
		return withEngEl.checked && lang !== 'eng' ? lang + '+eng' : lang;
	}

	async function getWorker() {
		const key = langKey();
		if(worker && workerKey === key) return worker;
		if(workerPromise && workerKey === key) return workerPromise;

		if(worker) {
			const old = worker;
			worker = null;
			old.terminate().catch(() => {});
		}
		workerKey = key;
		workerPromise = (async () => {
			if(!window.Tesseract) await loadScript(PATHS.tesseract);
			const local = key === 'eng';
			const w = await Tesseract.createWorker(key, 1, {
				workerPath: abs(PATHS.tessWorker),
				corePath: abs(PATHS.tessDir),
				langPath: local ? abs(PATHS.tessDir) : PATHS.langCdn,
				gzip: true,
				logger: (m) => progressHook.fn && progressHook.fn(m)
			});
			if(workerKey !== key) {
				w.terminate();
				return getWorker();
			}
			worker = w;
			return w;
		})().catch((e) => {
			workerPromise = null;
			workerKey = '';
			throw e;
		});
		return workerPromise;
	}

	function prepare(src) {
		
		const longest = Math.max(src.width, src.height);
		let scale = 1;
		if(longest < 1000) scale = Math.min(3, 1600 / longest);
		else if(longest > 4000) scale = 4000 / longest;

		const c = document.createElement('canvas');
		c.width = Math.round(src.width * scale);
		c.height = Math.round(src.height * scale);
		const ctx = c.getContext('2d', {
			willReadFrequently: true
		});
		ctx.fillStyle = '#fff';
		ctx.fillRect(0, 0, c.width, c.height);
		ctx.imageSmoothingQuality = 'high';
		ctx.drawImage(src, 0, 0, c.width, c.height);

		if(cleanEl.checked) {
			
			const img = ctx.getImageData(0, 0, c.width, c.height),
				d = img.data;
			const hist = new Uint32Array(256);
			for(let i = 0; i < d.length; i += 4) {
				const g = (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) | 0;
				d[i] = g;
				hist[g]++;
			}
			const total = d.length / 4;
			let lo = 0,
				hi = 255,
				acc = 0;
			for(; lo < 255; lo++) {
				acc += hist[lo];
				if(acc > total * 0.01) break;
			}
			acc = 0;
			for(; hi > 0; hi--) {
				acc += hist[hi];
				if(acc > total * 0.01) break;
			}
			const range = Math.max(1, hi - lo);
			for(let i = 0; i < d.length; i += 4) {
				const v = Math.max(0, Math.min(255, ((d[i] - lo) * 255) / range));
				d[i] = d[i + 1] = d[i + 2] = v;
			}
			ctx.putImageData(img, 0, 0);
		}
		return c;
	}

	function fileToCanvas(file) {
		return new Promise((resolve, reject) => {
			const url = URL.createObjectURL(file);
			const img = new Image();
			img.onload = () => {
				const c = document.createElement('canvas');
				c.width = img.naturalWidth;
				c.height = img.naturalHeight;
				c.getContext('2d').drawImage(img, 0, 0);
				URL.revokeObjectURL(url);
				resolve(c);
			};
			img.onerror = () => {
				URL.revokeObjectURL(url);
				reject(new Error('This file could not be opened as an image.'));
			};
			img.src = url;
		});
	}

	async function pdfToCanvases(file) {
		if(!window.pdfjsLib) await loadScript(PATHS.pdf);
		pdfjsLib.GlobalWorkerOptions.workerSrc = PATHS.pdfWorker;
		const pdf = await pdfjsLib.getDocument({
			data: await file.arrayBuffer()
		}).promise;
		const count = Math.min(pdf.numPages, MAX_PDF_PAGES);
		if(pdf.numPages > MAX_PDF_PAGES) showError(file.name + ' has ' + pdf.numPages + ' pages. Only the first ' + MAX_PDF_PAGES + ' are read.');
		const out = [];
		for(let n = 1; n <= count; n++) {
			setStatus('Opening ' + file.name + ' · page ' + n + ' of ' + count, true);
			const page = await pdf.getPage(n);
			const vp = page.getViewport({
				scale: 2
			});
			const c = document.createElement('canvas');
			c.width = Math.ceil(vp.width);
			c.height = Math.ceil(vp.height);
			const ctx = c.getContext('2d');
			ctx.fillStyle = '#fff';
			ctx.fillRect(0, 0, c.width, c.height);
			await page.render({
				canvasContext: ctx,
				viewport: vp
			}).promise;
			out.push({
				canvas: c,
				name: file.name + ' · page ' + n
			});
		}
		return out;
	}

	function isPdf(f) {
		return f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
	}

	function isImage(f) {
		return /^image\//.test(f.type) || /\.(jpe?g|jfif|png|webp|bmp|gif)$/i.test(f.name);
	}

	async function addFiles(list) {
		clearError();
		const files = Array.from(list || []);
		if(!files.length) return;
		const skipped = [];
		let added = 0;

		for(const f of files) {
			try {
				if(isPdf(f)) {
					for(const p of await pdfToCanvases(f)) {
						pushItem(p.name, p.canvas);
						added++;
					}
				} else if(isImage(f)) {
					pushItem(f.name || 'Pasted image', await fileToCanvas(f));
					added++;
				} else {
					skipped.push(f.name);
				}
			} catch (e) {
				skipped.push(f.name);
			}
		}

		if(skipped.length) showError('Could not open: ' + skipped.join(', ') + '. Use JPG, PNG, WebP, BMP, GIF or PDF files.');
		if(!added) {
			if(!items.length) setStatus('Add an image to get started');
			return;
		}
		updateButtons();
		runQueue();
	}

	function pushItem(name, source) {
		const item = {
			id: ++idCounter,
			name,
			source,
			status: 'queued',
			raw: '',
			text: '',
			edited: false,
			words: [],
			conf: 0,
			w: 0,
			h: 0,
			el: null
		};
		items.push(item);
		makeChip(item);
		if(!selected) select(item);
		filesEl.classList.toggle('is-hidden', items.length < 2);
	}

	function makeChip(item) {
		const el = document.createElement('button');
		el.type = 'button';
		el.className = 'oc-file';
		const th = document.createElement('canvas');
		const r = Math.min(1, 44 / Math.max(item.source.width, item.source.height));
		th.width = Math.max(1, Math.round(item.source.width * r));
		th.height = Math.max(1, Math.round(item.source.height * r));
		th.getContext('2d').drawImage(item.source, 0, 0, th.width, th.height);
		const body = document.createElement('span');
		body.className = 'oc-file-body';
		const nm = document.createElement('span');
		nm.className = 'oc-file-name';
		nm.textContent = item.name;
		const st = document.createElement('span');
		st.className = 'oc-file-status';
		body.append(nm, st);
		const rm = document.createElement('span');
		rm.className = 'oc-file-x';
		rm.title = 'Remove';
		rm.innerHTML = '<i class="fa-solid fa-xmark"></i>';
		rm.addEventListener('click', (e) => {
			e.stopPropagation();
			removeItem(item);
		});
		el.append(th, body, rm);
		el.addEventListener('click', () => select(item));
		item.el = el;
		filesEl.appendChild(el);
		paintChip(item);
	}

	function paintChip(item) {
		if(!item.el) return;
		const st = item.el.querySelector('.oc-file-status');
		const map = {
			queued: 'Waiting',
			reading: 'Reading…',
			done: plural(item.words.length, 'word'),
			error: 'Failed'
		};
		st.textContent = map[item.status];
		st.className = 'oc-file-status is-' + item.status;
		item.el.classList.toggle('active', item === selected);
	}

	function removeItem(item) {
		items = items.filter((i) => i !== item);
		item.el.remove();
		if(selected === item) {
			selected = null;
			if(items.length) select(items[0]);
			else clearAll();
		}
		filesEl.classList.toggle('is-hidden', items.length < 2);
		updateButtons();
		summarize();
	}

	function select(item) {
		selected = item;
		items.forEach(paintChip);
		placeholder.classList.add('is-hidden');
		canvasWrap.classList.remove('is-hidden');
		canvas.width = item.source.width;
		canvas.height = item.source.height;
		canvas.getContext('2d').drawImage(item.source, 0, 0);
		imgInfo.textContent = item.source.width + ' × ' + item.source.height;
		drawBoxes();
		showText();
	}

	function drawBoxes() {
		boxesEl.innerHTML = '';
		if(!selected || !showBoxesEl.checked || !selected.w) return;
		const frag = document.createDocumentFragment();
		for(const wd of selected.words) {
			const b = wd.bbox;
			const el = document.createElement('span');
			el.className = 'oc-box ' + (wd.confidence >= 85 ? 'oc-hi' : wd.confidence >= 60 ? 'oc-mid' : 'oc-lo');
			el.style.left = (b.x0 / selected.w) * 100 + '%';
			el.style.top = (b.y0 / selected.h) * 100 + '%';
			el.style.width = ((b.x1 - b.x0) / selected.w) * 100 + '%';
			el.style.height = ((b.y1 - b.y0) / selected.h) * 100 + '%';
			el.title = wd.text + ' · ' + Math.round(wd.confidence) + '% sure';
			frag.appendChild(el);
		}
		boxesEl.appendChild(frag);
	}

	function showText() {
		if(!selected) return;
		const rtl = RTL.includes(langEl.value);
		textEl.dir = rtl ? 'rtl' : 'auto';
		if(selected.status === 'done') {
			textEl.value = selected.text;
			const words = selected.text.trim() ? selected.text.trim().split(/\s+/).length : 0;
			textInfo.textContent = plural(words, 'word') + ' · ' + Math.round(selected.conf) + '% sure';
		} else {
			textEl.value = '';
			textInfo.textContent = selected.status === 'error' ? 'Could not read this image' : selected.status === 'reading' ? 'Reading…' : 'Waiting';
		}
	}

	function format(raw) {
		let t = raw.replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').trim();
		if(mode === 'paragraphs') {
			t = t
				.split(/\n\s*\n/)
				.map((p) => p.replace(/(\p{L})-\n(?=\p{Ll})/gu, '$1').replace(/\s*\n\s*/g, ' ').trim())
				.filter(Boolean)
				.join('\n\n');
		} else {
			t = t.replace(/\n{3,}/g, '\n\n');
		}
		return t;
	}

	async function readItem(item, index, total) {
		item.status = 'reading';
		paintChip(item);
		if(item === selected) showText();

		const label = total > 1 ? 'Reading ' + (index + 1) + ' of ' + total : 'Reading text';
		progressHook.fn = (m) => {
			if(m.status === 'recognizing text') {
				setStatus(label + ' · ' + Math.round(m.progress * 100) + '%', true);
				setProgress(m.progress);
			} else if(/loading language/.test(m.status)) {
				setStatus('Getting ' + langEl.options[langEl.selectedIndex].text + ' language data' + (m.progress ? ' · ' + Math.round(m.progress * 100) + '%' : ''), true);
				setProgress(m.progress || 0);
			} else if(/loading|initializ/.test(m.status)) {
				setStatus('Starting the text reader', true);
			}
		};

		const w = await getWorker();
		await w.setParameters({
			tessedit_pageseg_mode: layoutEl.value,
			preserve_interword_spaces: '1'
		});
		const img = prepare(item.source);
		const res = await w.recognize(img);
		const data = res.data || {};
		item.w = img.width;
		item.h = img.height;
		item.raw = data.text || '';
		item.words = (data.words || []).filter((x) => x.text && x.text.trim());
		item.conf = item.words.length ? item.words.reduce((s, x) => s + x.confidence, 0) / item.words.length : 0;
		item.text = format(item.raw);
		item.edited = false;
		item.status = 'done';
		paintChip(item);
		if(item === selected) {
			drawBoxes();
			showText();
		}
	}

	async function runQueue(all) {
		if(working) {
			rerun = rerun || !!all;
			return;
		}
		if(all) items.forEach((i) => {
			i.status = 'queued';
			paintChip(i);
		});
		const todo = items.filter((i) => i.status === 'queued');
		if(!todo.length) return;

		working = true;
		clearError();
		updateButtons();
		setProgress(0);
		let failed = 0;
		for(let i = 0; i < todo.length; i++) {
			if(!items.includes(todo[i])) continue;
			try {
				await readItem(todo[i], i, todo.length);
			} catch (e) {
				todo[i].status = 'error';
				paintChip(todo[i]);
				if(todo[i] === selected) showText();
				failed++;
				const msg = String((e && e.message) || e);
				if(/language|traineddata|fetch|network/i.test(msg) && langKey() !== 'eng') {
					showError('Could not download the ' + langEl.options[langEl.selectedIndex].text + ' language data. Check your internet connection and try again. English works offline.');
				} else if(/tesseract|worker|wasm|load/i.test(msg)) {
					showError('The text reader did not load. Check that the files in assets/vendors/tesseract/ exist.');
				}
			}
			if(rerun) break;
		}
		progressHook.fn = null;
		working = false;
		setProgress(null);

		if(rerun) {
			const again = rerun;
			rerun = false;
			return runQueue(again === true);
		}
		updateButtons();
		summarize(failed);
		if(items.some((i) => i.status === 'queued')) runQueue();
	}

	function summarize(failed) {
		if(working) return;
		const done = items.filter((i) => i.status === 'done');
		if(!items.length) return setStatus('Add an image to get started');
		if(!done.length) return setStatus(failed ? 'No text could be read' : 'Ready');
		const words = done.reduce((s, i) => s + i.words.length, 0);
		const conf = done.reduce((s, i) => s + i.conf * i.words.length, 0) / Math.max(1, words);
		if(!words) return setStatus('No text found. Try a different layout or language');
		setStatus('Done · ' + (done.length > 1 ? plural(done.length, 'image') + ' · ' : '') + plural(words, 'word') + ' · ' + Math.round(conf) + '% sure');
	}

	function allText() {
		const done = items.filter((i) => i.status === 'done');
		if(done.length === 1) return done[0].text;
		return done.map((i) => '--- ' + i.name + ' ---\n\n' + i.text).join('\n\n');
	}

	function updateButtons() {
		const hasDone = items.some((i) => i.status === 'done');
		copyBtn.disabled = dlBtn.disabled = !hasDone;
		clearBtn.disabled = !items.length;
		readBtn.disabled = !items.length || working;
	}

	function copyText(text) {
		const done = () => {
			const prev = statusEl.textContent;
			setStatus('Copied to clipboard');
			setTimeout(() => summarize(), 1400);
			return prev;
		};
		if(navigator.clipboard && window.isSecureContext) {
			navigator.clipboard.writeText(text).then(done, () => fallbackCopy(text) && done());
		} else if(fallbackCopy(text)) done();
	}

	function fallbackCopy(text) {
		const ta = document.createElement('textarea');
		ta.value = text;
		ta.style.position = 'fixed';
		ta.style.opacity = '0';
		document.body.appendChild(ta);
		ta.select();
		let ok = false;
		try {
			ok = document.execCommand('copy');
		} catch (e) {}
		ta.remove();
		if(!ok) showError('Your browser blocked copying. Select the text and press Ctrl+C (Cmd+C on Mac).');
		return ok;
	}

	function download() {
		const text = allText();
		if(!text) return;
		const done = items.filter((i) => i.status === 'done');
		const base = done.length === 1 ? done[0].name.replace(/\.[^.]+$/, '').replace(/ · page /, '-page-') : 'image-text';
		const blob = new Blob([text + '\n'], {
			type: 'text/plain;charset=utf-8'
		});
		const a = document.createElement('a');
		a.href = URL.createObjectURL(blob);
		a.download = base + '.txt';
		document.body.appendChild(a);
		a.click();
		a.remove();
		setTimeout(() => URL.revokeObjectURL(a.href), 1000);
	}

	function clearAll() {
		if(working) rerun = false;
		items = [];
		selected = null;
		filesEl.innerHTML = '';
		filesEl.classList.add('is-hidden');
		canvasWrap.classList.add('is-hidden');
		placeholder.classList.remove('is-hidden');
		boxesEl.innerHTML = '';
		imgInfo.textContent = textInfo.textContent = '';
		textEl.value = '';
		fileInput.value = '';
		clearError();
		if(!working) {
			setProgress(null);
			setStatus('Add an image to get started');
		}
		updateButtons();
	}

	stage.addEventListener('click', () => fileInput.click());
	fileInput.addEventListener('change', () => {
		addFiles(fileInput.files);
		fileInput.value = '';
	});
	['dragenter', 'dragover'].forEach((ev) =>
		stage.addEventListener(ev, (e) => {
			e.preventDefault();
			stage.classList.add('drag');
		})
	);
	['dragleave', 'drop'].forEach((ev) =>
		stage.addEventListener(ev, (e) => {
			e.preventDefault();
			stage.classList.remove('drag');
		})
	);
	stage.addEventListener('drop', (e) => addFiles(e.dataTransfer.files));

	document.addEventListener('paste', (e) => {
		if(e.target === textEl) return;
		const files = Array.from((e.clipboardData && e.clipboardData.files) || []).filter(isImage);
		if(files.length) {
			e.preventDefault();
			addFiles(files);
		}
	});

	textEl.addEventListener('input', () => {
		if(selected && selected.status === 'done') {
			selected.text = textEl.value;
			selected.edited = true;
		}
	});

	modeBox.addEventListener('click', (e) => {
		const btn = e.target.closest('.mode-btn');
		if(!btn || btn.dataset.mode === mode) return;
		modeBox.querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', b === btn));
		mode = btn.dataset.mode;
		items.forEach((i) => {
			if(i.status === 'done') i.text = format(i.raw);
		});
		showText();
	});

	[langEl, withEngEl, layoutEl, cleanEl].forEach((el) =>
		el.addEventListener('change', () => {
			withEngEl.disabled = langEl.value === 'eng';
			if(items.length) runQueue(true);
		})
	);
	withEngEl.disabled = langEl.value === 'eng';

	showBoxesEl.addEventListener('change', drawBoxes);

	readBtn.addEventListener('click', () => runQueue(true));
	copyBtn.addEventListener('click', () => copyText(allText()));
	dlBtn.addEventListener('click', download);
	clearBtn.addEventListener('click', clearAll);
})();