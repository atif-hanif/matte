(function() {
	'use strict';

	const $ = (id) => document.getElementById(id);
	const SCRIPT_URL = (document.currentScript && document.currentScript.src) || new URL('assets/js/speech-to-text.js', location.href).href;

	const modeBox = $('stMode'),
		langEl = $('stLang'),
		modelEl = $('stModel'),
		translateEl = $('stTranslate'),
		punctEl = $('stPunct'),
		noteEl = $('stNote'),
		stage = $('stStage'),
		errBox = $('stErr'),
		statusEl = $('stStatus'),
		player = $('stPlayer'),
		placeholder = $('stPlaceholder'),
		liveBox = $('stLive'),
		levelEl = $('stLevel'),
		interimEl = $('stInterim'),
		segsEl = $('stSegs'),
		mediaInfo = $('stMediaInfo'),
		progressEl = $('stProgress'),
		barEl = $('stBar'),
		textEl = $('stText'),
		countEl = $('stCount'),
		fileInput = $('stFileInput'),
		menu = $('stMenu');
	const goBtn = $('stGoBtn'),
		recBtn = $('stRecordBtn'),
		copyBtn = $('stCopyBtn'),
		dlBtn = $('stDownloadBtn'),
		clearBtn = $('stClearBtn');

	// [Whisper language, browser dictation language, name]
	const LANGS = [
		['', '', 'Detect automatically'],
		['english', 'en-US', 'English'],
		['urdu', 'ur-PK', 'Urdu'],
		['hindi', 'hi-IN', 'Hindi'],
		['arabic', 'ar-SA', 'Arabic'],
		['punjabi', 'pa-IN', 'Punjabi'],
		['bengali', 'bn-BD', 'Bengali'],
		['pashto', 'ps-AF', 'Pashto'],
		['persian', 'fa-IR', 'Persian'],
		['sindhi', 'sd-IN', 'Sindhi'],
		['tamil', 'ta-IN', 'Tamil'],
		['telugu', 'te-IN', 'Telugu'],
		['marathi', 'mr-IN', 'Marathi'],
		['gujarati', 'gu-IN', 'Gujarati'],
		['nepali', 'ne-NP', 'Nepali'],
		['turkish', 'tr-TR', 'Turkish'],
		['french', 'fr-FR', 'French'],
		['german', 'de-DE', 'German'],
		['spanish', 'es-ES', 'Spanish'],
		['portuguese', 'pt-BR', 'Portuguese'],
		['italian', 'it-IT', 'Italian'],
		['dutch', 'nl-NL', 'Dutch'],
		['russian', 'ru-RU', 'Russian'],
		['ukrainian', 'uk-UA', 'Ukrainian'],
		['polish', 'pl-PL', 'Polish'],
		['swedish', 'sv-SE', 'Swedish'],
		['greek', 'el-GR', 'Greek'],
		['hebrew', 'he-IL', 'Hebrew'],
		['chinese', 'zh-CN', 'Chinese'],
		['japanese', 'ja-JP', 'Japanese'],
		['korean', 'ko-KR', 'Korean'],
		['indonesian', 'id-ID', 'Indonesian'],
		['malay', 'ms-MY', 'Malay'],
		['vietnamese', 'vi-VN', 'Vietnamese'],
		['thai', 'th-TH', 'Thai'],
		['filipino', 'fil-PH', 'Filipino'],
		['swahili', 'sw-KE', 'Swahili']
	];
	const NO_SPACES = ['chinese', 'japanese', 'thai'];

	let mode = 'file',
		file = null,
		fileUrl = null,
		segments = [], // { start, end, text }
		textEdited = false,
		busy = false,
		cancelled = false;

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
		if(p == null) return progressEl.classList.add('is-hidden');
		progressEl.classList.remove('is-hidden');
		barEl.style.width = Math.round(Math.max(0, Math.min(1, p)) * 100) + '%';
	}

	function clock(s, ms) {
		s = Math.max(0, s || 0);
		const h = Math.floor(s / 3600),
			m = Math.floor((s % 3600) / 60),
			r = s % 60;
		const sec = ms ? r.toFixed(1).padStart(4, '0') : String(Math.floor(r)).padStart(2, '0');
		return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + sec;
	}

	function stamp(s, sep) {
		s = Math.max(0, s || 0);
		const h = Math.floor(s / 3600),
			m = Math.floor((s % 3600) / 60),
			sec = Math.floor(s % 60),
			ms = Math.round((s - Math.floor(s)) * 1000);
		return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0') + sep + String(Math.min(999, ms)).padStart(3, '0');
	}

	const mb = (n) => (n / 1048576).toFixed(0) + ' MB';
	const lang = () => LANGS.find((l) => l[0] === langEl.value) || LANGS[0];

	function fillLangs() {
		LANGS.forEach(([w, b, name]) => {
			const o = document.createElement('option');
			o.value = w;
			o.textContent = name;
			o.dataset.bcp = b;
			langEl.appendChild(o);
		});
		try {
			const saved = localStorage.getItem('st-lang');
			if(saved != null && LANGS.some((l) => l[0] === saved)) langEl.value = saved;
		} catch (e) {}
	}

	/* =========================================================
	   Whisper in a worker
	   ========================================================= */

	let worker = null,
		jobs = 0,
		device = '';
	const pending = new Map();

	function getWorker() {
		if(worker) return worker;
		worker = new Worker(new URL('speech-to-text-worker.js', SCRIPT_URL), { type: 'module' });
		worker.onmessage = (e) => {
			const m = e.data;
			if(m.type === 'progress') {
				if(m.total) {
					setStatus('Downloading the speech AI (first time only) · ' + mb(m.loaded) + ' of ' + mb(m.total), true);
					setProgress(m.loaded / m.total);
				}
			} else if(m.type === 'device') {
				device = m.device;
			} else if(m.type === 'ready' || m.type === 'result' || m.type === 'error') {
				const p = pending.get(m.id);
				if(!p) return;
				pending.delete(m.id);
				if(m.type === 'error') p.reject(new Error(m.message));
				else p.resolve(m);
			}
		};
		worker.onerror = (e) => {
			pending.forEach((p) => p.reject(new Error(e.message || 'The speech AI could not start.')));
			pending.clear();
			worker = null;
		};
		return worker;
	}

	function ask(msg, transfer) {
		const id = ++jobs;
		return new Promise((resolve, reject) => {
			pending.set(id, { resolve, reject });
			getWorker().postMessage(Object.assign({ id }, msg), transfer || []);
		});
	}

	function stopWorker() {
		if(worker) worker.terminate();
		worker = null;
		pending.forEach((p) => p.reject(new Error('cancel')));
		pending.clear();
	}

	/* =========================================================
	   Loading a file
	   ========================================================= */

	function isMedia(f) {
		return /^(audio|video)\//.test(f.type) || /\.(mp3|wav|m4a|aac|ogg|oga|opus|flac|webm|mp4|m4v|mov|mkv|avi|amr|3gp|wma|mpeg|mpg)$/i.test(f.name);
	}

	function setFile(f) {
		clearError();
		if(!f) return;
		if(!isMedia(f)) return showError('Please choose an audio or video file.');
		if(busy) cancel();
		file = f;
		if(fileUrl) URL.revokeObjectURL(fileUrl);
		fileUrl = URL.createObjectURL(f);
		player.src = fileUrl;
		player.classList.remove('is-hidden');
		player.classList.toggle('st-audio', !/^video\//.test(f.type) || /\.(m4a|mp3|wav|ogg|opus|flac)$/i.test(f.name));
		placeholder.classList.add('is-hidden');
		stage.classList.add('compact');
		mediaInfo.textContent = f.name;
		player.onloadedmetadata = () => {
			if(isFinite(player.duration)) mediaInfo.textContent = f.name + ' · ' + clock(player.duration);
			player.classList.toggle('st-audio', !player.videoWidth);
		};
		player.onerror = () => {
			mediaInfo.textContent = f.name;
		};
		segments = [];
		renderSegs();
		updateButtons();
		setStatus('Ready · press Transcribe');
	}

	// decode to 16 kHz mono, which is what Whisper listens to
	async function decode(f) {
		const buf = await f.arrayBuffer();
		const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
		const ctx = new OAC(1, 16000, 16000);
		let ab;
		try {
			ab = await ctx.decodeAudioData(buf);
		} catch (e) {
			throw new Error('This file could not be read. It may have no sound, or use a format this browser cannot open. Try converting it to MP3 with the Extract Audio tool.');
		}
		if(ab.numberOfChannels === 1) return ab.getChannelData(0);
		const out = new Float32Array(ab.length);
		for(let c = 0; c < ab.numberOfChannels; c++) {
			const d = ab.getChannelData(c);
			for(let i = 0; i < d.length; i++) out[i] += d[i] / ab.numberOfChannels;
		}
		return out;
	}

	// Find the parts with sound, skip long silences (Whisper tends to invent words like "Thank you."
	// when it hears nothing), and cut long parts into pieces of up to 30 seconds at the quietest moment.
	function windows(audio) {
		const rate = 16000,
			frame = 1600; // 0.1 s
		const n = Math.ceil(audio.length / frame);
		const rms = new Float32Array(n);
		let peak = 0;
		for(let f = 0; f < n; f++) {
			let s = 0;
			const a = f * frame,
				b = Math.min(audio.length, a + frame);
			for(let i = a; i < b; i += 2) s += audio[i] * audio[i];
			rms[f] = Math.sqrt(s / Math.max(1, (b - a) / 2));
			peak = Math.max(peak, rms[f]);
		}
		// quiet recordings get a lower threshold
		const thr = Math.max(0.004, Math.min(0.01, peak * 0.06));
		const voiced = (f) => rms[f] >= thr;

		// regions with sound; gaps shorter than 1.5 s stay inside a region
		const regions = [];
		let f = 0;
		while(f < n) {
			while(f < n && !voiced(f)) f++;
			if(f >= n) break;
			let start = f,
				end = f,
				quiet = 0;
			while(f < n && quiet < 15) {
				if(voiced(f)) {
					end = f + 1;
					quiet = 0;
				} else quiet++;
				f++;
			}
			regions.push([Math.max(0, start - 3), Math.min(n, end + 3)]); // a little padding
		}

		const out = [];
		for(const [rs, re] of regions) {
			let start = rs;
			while(start < re) {
				let end = Math.min(re, start + 295);
				if(end < re) {
					let best = end,
						low = Infinity;
					for(let k = start + 200; k < end; k++)
						if(rms[k] < low) {
							low = rms[k];
							best = k;
						}
					end = best;
				}
				if(end - start >= 3) out.push({ start: (start * frame) / rate, end: Math.min(audio.length, end * frame) / rate, a: start * frame, b: Math.min(audio.length, end * frame) });
				start = end;
			}
		}
		return out;
	}

	/* =========================================================
	   Transcribing
	   ========================================================= */

	async function transcribe() {
		if(!file || busy) return;
		clearError();
		busy = true;
		cancelled = false;
		segments = [];
		textEdited = false;
		textEl.value = '';
		renderSegs();
		updateButtons();
		const started = performance.now();
		try {
			setStatus('Reading the sound…', true);
			setProgress(0.01);
			const audio = await decode(file);
			const dur = audio.length / 16000;
			if(dur < 0.3) throw new Error('This recording is too short or has no sound.');
			if(dur > 3 * 3600) throw new Error('This recording is longer than 3 hours. Please split it into shorter parts first.');
			if(cancelled) return;

			setStatus('Starting the speech AI…', true);
			await ask({ type: 'load', model: modelEl.value });
			if(cancelled) return;

			const wins = windows(audio);
			const L = lang();
			for(let i = 0; i < wins.length; i++) {
				if(cancelled) return;
				const w = wins[i];
				const elapsed = (performance.now() - started) / 1000;
				const left = i > 1 ? Math.ceil((elapsed / w.start) * (dur - w.start)) : 0;
				setStatus('Transcribing · ' + clock(w.start) + ' of ' + clock(dur) + (left ? ' · about ' + clock(left) + ' left' : ''), true);
				setProgress(w.start / dur);
				const slice = audio.slice(w.a, w.b);
				const r = await ask({
					type: 'run',
					model: modelEl.value,
					audio: slice,
					language: L[0] || null,
					task: translateEl.checked ? 'translate' : 'transcribe'
				}, [slice.buffer]);
				addChunks(r, w);
			}
			setProgress(null);
			const words = textEl.value.trim() ? textEl.value.trim().split(/\s+/).length : 0;
			setStatus(segments.length ? 'Done · ' + words.toLocaleString() + ' words · ' + clock(dur) + ' of audio in ' + clock((performance.now() - started) / 1000) + (device === 'webgpu' ? ' (graphics card)' : '') : 'No speech was found in this recording');
		} catch (e) {
			setProgress(null);
			if(e.message !== 'cancel') {
				const msg = String(e.message || e);
				showError(/fetch|network|Failed to load|NetworkError/i.test(msg) ?
					'The speech AI could not be downloaded. It needs an internet connection the first time. (' + msg + ')' : msg);
				setStatus(segments.length ? 'Stopped early' : 'Could not transcribe');
			}
		} finally {
			busy = false;
			updateButtons();
		}
	}

	const JUNK = /^[\s.,!?♪\-–—*]*$|^\s*[\[(](music|applause|laughter|silence|blank_audio|no speech)[\])]\s*$/i;

	function addChunks(r, w) {
		const list = r.chunks && r.chunks.length ? r.chunks : [{ text: r.text, timestamp: [0, w.end - w.start] }];
		for(const c of list) {
			const text = (c.text || '').trim();
			if(!text || JUNK.test(text)) continue;
			const ts = c.timestamp || [0, null];
			const start = w.start + (ts[0] || 0);
			let end = w.start + (ts[1] != null ? ts[1] : w.end - w.start);
			end = Math.min(Math.max(end, start + 0.3), w.end + 0.5);
			// drop a line that only repeats the one before (a known Whisper habit)
			const prev = segments[segments.length - 1];
			if(prev && prev.text === text && start - prev.end < 2) continue;
			segments.push({ start, end, text });
		}
		renderSegs();
		if(!textEdited) textEl.value = plainText();
		updateCount();
		updateButtons();
	}

	function plainText() {
		const join = NO_SPACES.includes(lang()[0]) ? '' : ' ';
		let out = '';
		segments.forEach((s, i) => {
			const prev = segments[i - 1];
			if(prev) out += s.start - prev.end > 2 ? '\n\n' : join;
			out += s.text;
		});
		return out;
	}

	/* ---------- Segment list ---------- */

	function renderSegs() {
		segsEl.innerHTML = '';
		segsEl.classList.toggle('is-hidden', !segments.length);
		const frag = document.createDocumentFragment();
		segments.forEach((s, i) => {
			const row = document.createElement('div');
			row.className = 'st-seg';
			row.dataset.i = i;
			const t = document.createElement('button');
			t.type = 'button';
			t.className = 'st-time';
			t.textContent = clock(s.start);
			t.title = 'Play from here';
			t.addEventListener('click', () => {
				player.currentTime = s.start;
				player.play().catch(() => {});
			});
			const tx = document.createElement('span');
			tx.className = 'st-seg-text';
			tx.contentEditable = 'true';
			tx.spellcheck = true;
			tx.textContent = s.text;
			tx.addEventListener('input', () => {
				s.text = tx.textContent.trim();
				if(!textEdited) textEl.value = plainText();
				updateCount();
			});
			row.append(t, tx);
			frag.appendChild(row);
		});
		segsEl.appendChild(frag);
		segsEl.scrollTop = segsEl.scrollHeight;
	}

	player.addEventListener('timeupdate', () => {
		if(!segments.length) return;
		const tm = player.currentTime;
		const i = segments.findIndex((s, k) => tm >= s.start && tm < (segments[k + 1] ? segments[k + 1].start : s.end + 1));
		const old = segsEl.querySelector('.st-seg.on');
		const now = i >= 0 ? segsEl.querySelector('.st-seg[data-i="' + i + '"]') : null;
		if(old === now) return;
		if(old) old.classList.remove('on');
		if(now) {
			now.classList.add('on');
			if(!player.paused) {
				const top = now.offsetTop - segsEl.offsetTop;
				if(top < segsEl.scrollTop || top > segsEl.scrollTop + segsEl.clientHeight - 30) segsEl.scrollTop = top - 30;
			}
		}
	});

	/* =========================================================
	   Recording from the microphone
	   ========================================================= */

	let rec = null,
		recStream = null,
		recTimer = 0,
		meterRaf = 0,
		meterCtx = null;

	async function startMeter(stream) {
		try {
			meterCtx = new (window.AudioContext || window.webkitAudioContext)();
			const an = meterCtx.createAnalyser();
			an.fftSize = 512;
			meterCtx.createMediaStreamSource(stream).connect(an);
			const data = new Uint8Array(an.fftSize);
			const loop = () => {
				an.getByteTimeDomainData(data);
				let peak = 0;
				for(const v of data) peak = Math.max(peak, Math.abs(v - 128));
				levelEl.style.width = Math.min(100, (peak / 128) * 160) + '%';
				meterRaf = requestAnimationFrame(loop);
			};
			loop();
		} catch (e) {}
	}

	function stopMeter() {
		cancelAnimationFrame(meterRaf);
		levelEl.style.width = '0';
		if(meterCtx) meterCtx.close().catch(() => {});
		meterCtx = null;
	}

	async function toggleRecord() {
		clearError();
		if(rec) {
			rec.stop();
			return;
		}
		if(!navigator.mediaDevices || !window.MediaRecorder) return showError('This browser cannot record from the microphone.');
		try {
			recStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
		} catch (e) {
			return showError('The microphone could not be used. Allow microphone access for this site in your browser, then try again.');
		}
		if(busy) cancel();
		const chunks = [];
		rec = new MediaRecorder(recStream);
		rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
		rec.onstop = () => {
			clearInterval(recTimer);
			stopMeter();
			recStream.getTracks().forEach((t) => t.stop());
			rec = null;
			liveBox.classList.add('is-hidden');
			recBtn.classList.remove('st-recording');
			recBtn.innerHTML = '<i class="fa-solid fa-microphone me-2"></i>Record';
			const type = (chunks[0] && chunks[0].type) || 'audio/webm';
			const ext = /mp4/.test(type) ? 'm4a' : /ogg/.test(type) ? 'ogg' : 'webm';
			const d = new Date();
			const name = 'recording-' + d.toISOString().slice(0, 16).replace(/[T:]/g, '-') + '.' + ext;
			setFile(new File(chunks, name, { type }));
			transcribe();
		};
		rec.start(1000);
		const t0 = Date.now();
		recBtn.classList.add('st-recording');
		recBtn.innerHTML = '<i class="fa-solid fa-stop me-2"></i>Stop recording';
		placeholder.classList.add('is-hidden');
		player.classList.add('is-hidden');
		liveBox.classList.remove('is-hidden');
		interimEl.textContent = 'Recording… speak now. Press Stop recording when you are finished.';
		startMeter(recStream);
		recTimer = setInterval(() => setStatus('Recording · ' + clock((Date.now() - t0) / 1000)), 250);
		setStatus('Recording · 0:00');
		updateButtons();
	}

	/* =========================================================
	   Live dictation (the browser's own speech recognition)
	   ========================================================= */

	const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
	let recog = null,
		listening = false,
		liveStream = null;

	const SPOKEN = [
		[/\s*\b(new paragraph)\b\s*/gi, '\n\n'],
		[/\s*\b(new line|next line)\b\s*/gi, '\n'],
		[/\s*\b(full stop|period)\b/gi, '.'],
		[/\s*\bcomma\b/gi, ','],
		[/\s*\bquestion mark\b/gi, '?'],
		[/\s*\bexclamation (mark|point)\b/gi, '!'],
		[/\s*\bcolon\b/gi, ':'],
		[/\s*\bsemicolon\b/gi, ';']
	];

	function punctuate(t) {
		if(!punctEl.checked || !/^en/.test(liveLang())) return t;
		SPOKEN.forEach(([re, v]) => (t = t.replace(re, v)));
		return t;
	}

	function liveLang() {
		return lang()[1] || navigator.language || 'en-US';
	}

	function appendText(t) {
		t = punctuate(t.trim());
		if(!t) return;
		let cur = textEl.value;
		const needCap = !cur.trim() || /[.!?]\s*$|\n\s*$/.test(cur);
		if(needCap) t = t.charAt(0).toUpperCase() + t.slice(1);
		if(cur && !/[\s\n]$/.test(cur) && !/^[.,!?:;\n]/.test(t)) cur += ' ';
		textEl.value = cur + t;
		textEl.scrollTop = textEl.scrollHeight;
		updateCount();
		updateButtons();
	}

	async function startLive() {
		clearError();
		if(!SR) return showError('Live dictation is not available in this browser. Use Chrome, Edge or Safari, or record a file and transcribe it instead.');
		recog = new SR();
		recog.lang = liveLang();
		recog.continuous = true;
		recog.interimResults = true;
		recog.onresult = (e) => {
			let interim = '';
			for(let i = e.resultIndex; i < e.results.length; i++) {
				const r = e.results[i];
				if(r.isFinal) appendText(r[0].transcript);
				else interim += r[0].transcript;
			}
			interimEl.textContent = interim || 'Listening…';
		};
		recog.onerror = (e) => {
			if(e.error === 'no-speech' || e.error === 'aborted') return;
			const map = {
				'not-allowed': 'The microphone is blocked. Allow microphone access for this site in your browser, then try again.',
				'service-not-allowed': 'Live dictation is turned off in this browser.',
				'network': 'Live dictation needs an internet connection in this browser.',
				'language-not-supported': 'This browser cannot dictate in ' + lang()[2] + '. Try Chrome or Edge, or use Transcribe a file.'
			};
			showError(map[e.error] || 'Live dictation stopped: ' + e.error);
			stopLive();
		};
		// browsers stop listening after a pause; start again until the user presses Stop
		recog.onend = () => {
			if(listening) {
				try {
					recog.start();
				} catch (x) {}
			}
		};
		try {
			recog.start();
		} catch (e) {
			return showError('Live dictation could not start: ' + e.message);
		}
		listening = true;
		placeholder.classList.add('is-hidden');
		player.classList.add('is-hidden');
		liveBox.classList.remove('is-hidden');
		interimEl.textContent = 'Listening… start speaking.';
		setStatus('Listening · ' + lang()[2].replace('Detect automatically', 'your browser language'));
		try {
			liveStream = await navigator.mediaDevices.getUserMedia({ audio: true });
			startMeter(liveStream);
		} catch (e) {}
		updateButtons();
	}

	function stopLive() {
		listening = false;
		if(recog) {
			try {
				recog.stop();
			} catch (e) {}
		}
		recog = null;
		stopMeter();
		if(liveStream) liveStream.getTracks().forEach((t) => t.stop());
		liveStream = null;
		interimEl.textContent = '';
		liveBox.classList.add('is-hidden');
		if(!file) placeholder.classList.remove('is-hidden');
		else player.classList.remove('is-hidden');
		setStatus(textEl.value.trim() ? 'Stopped · ' + countWords() + ' words' : 'Press Start listening and speak');
		updateButtons();
	}

	/* =========================================================
	   Output
	   ========================================================= */

	function countWords() {
		const t = textEl.value.trim();
		return t ? t.split(/\s+/).length : 0;
	}

	function updateCount() {
		const n = countWords();
		countEl.textContent = n ? n.toLocaleString() + ' words · ' + textEl.value.length.toLocaleString() + ' characters' : '';
	}

	function srtLines(t) {
		// keep subtitle lines readable: at most about 42 characters per line, 2 lines
		if(t.length <= 42) return t;
		const mid = t.lastIndexOf(' ', Math.ceil(t.length / 2) + 6);
		return mid > 10 ? t.slice(0, mid) + '\n' + t.slice(mid + 1) : t;
	}

	function build(fmt) {
		if(fmt === 'txt' || !segments.length) return textEl.value;
		if(fmt === 'tstxt') return segments.map((s) => '[' + stamp(s.start, '.').slice(0, 8) + '] ' + s.text).join('\n');
		if(fmt === 'srt') return segments.map((s, i) => (i + 1) + '\n' + stamp(s.start, ',') + ' --> ' + stamp(s.end, ',') + '\n' + srtLines(s.text) + '\n').join('\n');
		return 'WEBVTT\n\n' + segments.map((s) => stamp(s.start, '.') + ' --> ' + stamp(s.end, '.') + '\n' + srtLines(s.text) + '\n').join('\n');
	}

	function download(fmt) {
		menu.classList.add('is-hidden');
		const body = build(fmt);
		if(!body.trim()) return;
		const ext = fmt === 'tstxt' ? 'txt' : fmt;
		const base = (file ? file.name.replace(/\.[^.]+$/, '') : 'transcript') + (fmt === 'tstxt' ? '-timed' : '');
		const blob = new Blob([(fmt === 'txt' || fmt === 'tstxt' ? '﻿' : '') + body.replace(/\n/g, fmt === 'srt' ? '\r\n' : '\n')], { type: fmt === 'vtt' ? 'text/vtt' : 'text/plain;charset=utf-8' });
		const a = document.createElement('a');
		a.href = URL.createObjectURL(blob);
		a.download = base + '.' + ext;
		document.body.appendChild(a);
		a.click();
		a.remove();
		setTimeout(() => URL.revokeObjectURL(a.href), 2000);
		setStatus('Downloaded ' + base + '.' + ext);
	}

	function copy() {
		const t = textEl.value;
		if(!t) return;
		const done = () => {
			const prev = statusEl.textContent;
			setStatus('Copied to the clipboard');
			setTimeout(() => setStatus(prev), 1500);
		};
		if(navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(done, () => fallbackCopy(t) && done());
		else if(fallbackCopy(t)) done();
	}

	function fallbackCopy(t) {
		textEl.select();
		let ok = false;
		try {
			ok = document.execCommand('copy');
		} catch (e) {}
		return ok;
	}

	/* =========================================================
	   Controls
	   ========================================================= */

	function cancel() {
		cancelled = true;
		stopWorker();
		busy = false;
		setProgress(null);
		updateButtons();
	}

	function updateButtons() {
		const hasText = !!textEl.value.trim();
		copyBtn.disabled = !hasText;
		dlBtn.disabled = !hasText;
		menu.querySelectorAll('[data-fmt="srt"], [data-fmt="vtt"], [data-fmt="tstxt"]').forEach((b) => (b.disabled = !segments.length));
		if(mode === 'file') {
			recBtn.classList.remove('is-hidden');
			recBtn.disabled = busy;
			goBtn.disabled = !file || !!rec;
			goBtn.innerHTML = busy ? '<i class="fa-solid fa-xmark me-2"></i>Cancel' : '<i class="fa-solid fa-wand-magic-sparkles me-2"></i>Transcribe';
			goBtn.className = busy ? 'btn btn-secondary' : 'btn btn-primary';
		} else {
			recBtn.classList.add('is-hidden');
			goBtn.disabled = false;
			goBtn.innerHTML = listening ? '<i class="fa-solid fa-stop me-2"></i>Stop listening' : '<i class="fa-solid fa-microphone me-2"></i>Start listening';
			goBtn.className = listening ? 'btn btn-secondary' : 'btn btn-primary';
		}
		langEl.disabled = busy || listening;
		modelEl.disabled = translateEl.disabled = busy;
	}

	function showNote() {
		if(mode === 'file') {
			const o = modelEl.options[modelEl.selectedIndex];
			noteEl.innerHTML = '<i class="fa-solid fa-circle-info me-2"></i>Runs on your device, so recordings are never uploaded. The first time, the speech AI (about ' + o.dataset.size + ' MB) is downloaded and kept by your browser. ' +
				(o.value.includes('tiny') ? 'Fast is best for clear English speech.' : o.value.includes('small') ? 'Accurate is best for Urdu, Hindi, Arabic and noisy recordings, but slower.' : 'For Urdu, Hindi or Arabic, choose Accurate for the best results.');
		} else {
			noteEl.innerHTML = '<i class="fa-solid fa-circle-info me-2"></i>Writes as you speak, using your browser\'s speech recognition. In Chrome your voice is sent to Google to be recognised, and in Edge to Microsoft. To keep it on your device, use Transcribe a file.' + (SR ? '' : ' <b>This browser does not support live dictation.</b>');
		}
	}

	function setMode(m) {
		if(m === mode) return;
		if(listening) stopLive();
		if(rec) rec.stop();
		mode = m;
		modeBox.querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.mode === m));
		document.querySelectorAll('[data-for]').forEach((el) => el.classList.toggle('is-hidden', el.dataset.for !== m));
		if(m === 'live' && !langEl.value) {
			// dictation needs a language: use the browser's
			const base = (navigator.language || 'en').split('-')[0];
			const match = LANGS.find((l) => l[1] && l[1].split('-')[0] === base);
			langEl.value = match ? match[0] : 'english';
		}
		langEl.querySelector('option[value=""]').disabled = m === 'live';
		showNote();
		updateButtons();
		setStatus(m === 'file' ? (file ? 'Ready · press Transcribe' : 'Add a recording, or press Record') : 'Press Start listening and speak');
	}

	modeBox.addEventListener('click', (e) => {
		const b = e.target.closest('.mode-btn');
		if(b) setMode(b.dataset.mode);
	});
	goBtn.addEventListener('click', () => {
		if(mode === 'live') return listening ? stopLive() : startLive();
		if(busy) {
			cancel();
			setStatus(segments.length ? 'Stopped · ' + segments.length + ' lines so far' : 'Cancelled');
			return;
		}
		transcribe();
	});
	recBtn.addEventListener('click', toggleRecord);
	copyBtn.addEventListener('click', copy);
	dlBtn.addEventListener('click', (e) => {
		e.stopPropagation();
		menu.classList.toggle('is-hidden');
	});
	menu.addEventListener('click', (e) => {
		const b = e.target.closest('button[data-fmt]');
		if(b && !b.disabled) download(b.dataset.fmt);
	});
	document.addEventListener('click', (e) => {
		if(!e.target.closest('.st-dl')) menu.classList.add('is-hidden');
	});
	clearBtn.addEventListener('click', () => {
		if(busy) cancel();
		if(listening) stopLive();
		file = null;
		if(fileUrl) URL.revokeObjectURL(fileUrl);
		fileUrl = null;
		player.removeAttribute('src');
		player.load();
		player.classList.add('is-hidden');
		placeholder.classList.remove('is-hidden');
		stage.classList.remove('compact');
		mediaInfo.textContent = '';
		segments = [];
		textEdited = false;
		textEl.value = '';
		renderSegs();
		updateCount();
		clearError();
		updateButtons();
		setStatus(mode === 'file' ? 'Add a recording, or press Record' : 'Press Start listening and speak');
	});

	textEl.addEventListener('input', () => {
		textEdited = true;
		updateCount();
		updateButtons();
	});
	langEl.addEventListener('change', () => {
		try {
			localStorage.setItem('st-lang', langEl.value);
		} catch (e) {}
	});
	modelEl.addEventListener('change', showNote);

	stage.addEventListener('click', () => fileInput.click());
	fileInput.addEventListener('change', () => {
		setFile(fileInput.files[0]);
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
	stage.addEventListener('drop', (e) => setFile(e.dataTransfer.files[0]));
	$('stMedia').addEventListener('dragover', (e) => e.preventDefault());
	$('stMedia').addEventListener('drop', (e) => {
		e.preventDefault();
		if(mode === 'file') setFile(e.dataTransfer.files[0]);
	});

	fillLangs();
	showNote();
	updateButtons();
	renderSegs();
})();
