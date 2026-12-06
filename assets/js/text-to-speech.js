(function() {
	'use strict';

	const $ = (id) => document.getElementById(id);
	const SCRIPT_URL = (document.currentScript && document.currentScript.src) || new URL('assets/js/text-to-speech.js', location.href).href;

	const engineBox = $('tsEngine'),
		formatBox = $('tsFormat'),
		langEl = $('tsLang'),
		voiceEl = $('tsVoice'),
		speedEl = $('tsSpeed'),
		speedVal = $('tsSpeedVal'),
		pitchEl = $('tsPitch'),
		pitchVal = $('tsPitchVal'),
		sampleBtn = $('tsSample'),
		noteEl = $('tsNote'),
		errBox = $('tsErr'),
		statusEl = $('tsStatus'),
		textEl = $('tsText'),
		countEl = $('tsCount'),
		reader = $('tsReader'),
		progressEl = $('tsProgress'),
		barEl = $('tsBar'),
		audioEl = $('tsAudio'),
		audioInfo = $('tsAudioInfo'),
		fileInput = $('tsFileInput');
	const playBtn = $('tsPlayBtn'),
		stopBtn = $('tsStopBtn'),
		dlBtn = $('tsDownloadBtn'),
		clearBtn = $('tsClearBtn'),
		openBtn = $('tsOpenBtn');

	let engine = 'ai',
		fmt = 'mp3',
		state = 'idle', // idle | loading | playing | paused
		parts = [], // sentences: { text, start, end, gap }
		current = -1;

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
			return;
		}
		progressEl.classList.remove('is-hidden');
		barEl.style.width = Math.round(Math.max(0, Math.min(1, p)) * 100) + '%';
	}

	function clock(s) {
		s = Math.max(0, Math.round(s));
		return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
	}

	const mb = (n) => (n / 1048576).toFixed(0) + ' MB';

	/* =========================================================
	   Splitting text into sentences
	   ========================================================= */

	function split(text) {
		const out = [];
		const push = (s, start) => {
			const trimmed = s.trim();
			if(!trimmed || !/[\p{L}\p{N}]/u.test(trimmed)) return;
			const lead = s.indexOf(trimmed);
			out.push({ text: trimmed, start: start + lead, end: start + lead + trimmed.length });
		};
		// paragraphs first, so a line break always ends a sentence
		const re = /[^\n]+/g;
		let m;
		while((m = re.exec(text))) {
			const para = m[0],
				base = m.index;
			let segs;
			if(window.Intl && Intl.Segmenter) {
				segs = [...new Intl.Segmenter(undefined, { granularity: 'sentence' }).segment(para)].map((x) => ({ s: x.segment, i: x.index }));
			} else {
				segs = [];
				const sr = /[^.!?。！？۔]+[.!?。！？۔]*["'”’)\]]*\s*/g;
				let x;
				while((x = sr.exec(para))) segs.push({ s: x[0], i: x.index });
			}
			for(const seg of segs) {
				// very long sentences are broken at commas or spaces so each piece stays quick to speak
				let s = seg.s,
					off = base + seg.i;
				while(s.trim().length > 300) {
					let cut = -1;
					for(const sep of ['; ', ', ', ' – ', ' — ', ' ']) {
						const k = s.lastIndexOf(sep, 280);
						if(k > 80) {
							cut = k + sep.length;
							break;
						}
					}
					if(cut < 0) cut = 280;
					push(s.slice(0, cut), off);
					s = s.slice(cut);
					off += cut;
				}
				push(s, off);
			}
			if(out.length) out[out.length - 1].para = true;
		}
		return out;
	}

	/* ---------- Reading view ---------- */

	function renderReader() {
		const text = textEl.value;
		parts = split(text);
		reader.innerHTML = '';
		if(!parts.length) {
			reader.innerHTML = '<div class="ts-empty"><i class="fa-solid fa-waveform-lines"></i><span>The text is shown here while it is read, with the current sentence highlighted. Click any sentence to start from there.</span></div>';
			return;
		}
		const frag = document.createDocumentFragment();
		let pos = 0;
		parts.forEach((p, i) => {
			if(p.start > pos) addGap(frag, text.slice(pos, p.start));
			const s = document.createElement('span');
			s.className = 'ts-s';
			s.dataset.i = i;
			s.textContent = text.slice(p.start, p.end);
			s.title = 'Read from here';
			frag.appendChild(s);
			pos = p.end;
		});
		if(pos < text.length) addGap(frag, text.slice(pos));
		reader.appendChild(frag);
	}

	function addGap(frag, s) {
		const lines = s.split('\n');
		lines.forEach((l, k) => {
			if(k) frag.appendChild(document.createElement('br'));
			if(l) frag.appendChild(document.createTextNode(l));
		});
	}

	function highlight(i) {
		current = i;
		const old = reader.querySelector('.ts-s.on');
		if(old) old.classList.remove('on');
		const el = reader.querySelector('.ts-s[data-i="' + i + '"]');
		if(el) {
			el.classList.add('on');
			const r = el.offsetTop - reader.offsetTop;
			if(r < reader.scrollTop || r > reader.scrollTop + reader.clientHeight - 40) reader.scrollTop = r - 40;
		}
	}

	function markDone(i) {
		const el = reader.querySelector('.ts-s[data-i="' + i + '"]');
		if(el) el.classList.add('ready');
	}

	reader.addEventListener('click', (e) => {
		const s = e.target.closest('.ts-s');
		if(!s) return;
		play(+s.dataset.i);
	});

	function updateCount() {
		const t = textEl.value.trim();
		const words = t ? t.split(/\s+/).length : 0;
		const secs = (words / 155) * 60 / +speedEl.value;
		countEl.textContent = t ? words.toLocaleString() + ' words · ' + textEl.value.length.toLocaleString() + ' characters · about ' + clock(secs) : '';
	}

	/* =========================================================
	   AI voices (Kokoro)
	   ========================================================= */

	const AI_VOICES = [
		['American English · female', [['af_heart', 'Heart ★'], ['af_bella', 'Bella ★'], ['af_nicole', 'Nicole (soft)'], ['af_aoede', 'Aoede'], ['af_kore', 'Kore'], ['af_sarah', 'Sarah'], ['af_nova', 'Nova'], ['af_sky', 'Sky'], ['af_alloy', 'Alloy'], ['af_jessica', 'Jessica'], ['af_river', 'River']]],
		['American English · male', [['am_michael', 'Michael ★'], ['am_fenrir', 'Fenrir ★'], ['am_puck', 'Puck'], ['am_echo', 'Echo'], ['am_eric', 'Eric'], ['am_liam', 'Liam'], ['am_onyx', 'Onyx'], ['am_adam', 'Adam'], ['am_santa', 'Santa']]],
		['British English · female', [['bf_emma', 'Emma ★'], ['bf_isabella', 'Isabella'], ['bf_alice', 'Alice'], ['bf_lily', 'Lily']]],
		['British English · male', [['bm_george', 'George ★'], ['bm_fable', 'Fable'], ['bm_lewis', 'Lewis'], ['bm_daniel', 'Daniel']]]
	];

	let worker = null,
		workerReady = false,
		jobId = 0;
	const pending = new Map(); // job id -> { resolve, reject }

	function getWorker() {
		if(worker) return worker;
		worker = new Worker(new URL('text-to-speech-worker.js', SCRIPT_URL), { type: 'module' });
		worker.onmessage = (e) => {
			const m = e.data;
			if(m.type === 'progress') {
				if(!workerReady && m.total) {
					setStatus('Downloading the AI voice (first time only) · ' + mb(m.loaded) + ' of ' + mb(m.total), true);
					setProgress(m.loaded / m.total);
				}
			} else if(m.type === 'ready') {
				workerReady = true;
				const p = pending.get('load');
				if(p) p.resolve();
				pending.delete('load');
			} else if(m.type === 'audio') {
				const p = pending.get(m.id);
				if(p) p.resolve({ audio: m.audio, rate: m.rate });
				pending.delete(m.id);
			} else if(m.type === 'error') {
				const key = m.id != null ? m.id : 'load';
				const p = pending.get(key) || pending.get('load');
				if(p) p.reject(new Error(m.message));
				pending.delete(key);
			}
		};
		worker.onerror = (e) => {
			pending.forEach((p) => p.reject(new Error(e.message || 'The AI voice could not start.')));
			pending.clear();
			worker = null;
			workerReady = false;
		};
		return worker;
	}

	function loadAI() {
		if(workerReady) return Promise.resolve();
		return new Promise((resolve, reject) => {
			pending.set('load', { resolve, reject });
			getWorker().postMessage({ type: 'load' });
		});
	}

	function genAI(text, voice, speed) {
		const id = ++jobId;
		return new Promise((resolve, reject) => {
			pending.set(id, { resolve, reject });
			getWorker().postMessage({ type: 'gen', id, text, voice, speed });
		});
	}

	// generated sound for the current text + voice + speed
	let cache = { key: '', bufs: [], rate: 24000, gen: 0 };
	let actx = null,
		sched = null; // playback state

	const aiKey = () => voiceEl.value + '|' + speedEl.value + '|' + textEl.value;

	// keep making sentences in the background, starting from where the user wants to listen
	async function generateAll(from) {
		const key = aiKey();
		if(cache.key !== key) {
			cache = { key, bufs: new Array(parts.length), rate: 24000, gen: cache.gen + 1 };
			resetDownload();
		}
		cache.from = from; // a running job picks this up and continues from here
		if(cache.running) return;
		const gen = cache.gen;
		cache.running = true;
		try {
			for(;;) {
				if(cache.gen !== gen) return;
				let i = -1;
				for(let k = cache.from; k < parts.length; k++)
					if(!cache.bufs[k]) {
						i = k;
						break;
					}
				if(i < 0) i = cache.bufs.findIndex((b, k) => !b && k < parts.length);
				if(i < 0 || i >= parts.length) break;
				const r = await genAI(parts[i].text, voiceEl.value, +speedEl.value);
				if(cache.gen !== gen) return;
				cache.bufs[i] = r.audio;
				cache.rate = r.rate;
				markDone(i);
				if(sched) sched.feed();
				const done = cache.bufs.filter(Boolean).length;
				if(state !== 'playing' && state !== 'paused') setStatus('Making audio · ' + done + ' of ' + parts.length + ' sentences', true);
			}
		} finally {
			if(cache.gen === gen) cache.running = false;
		}
		if(cache.gen === gen) finishAudio();
	}

	// plays the sentences one after another as soon as each one is ready
	function startPlayback(from) {
		stopPlayback();
		actx = new (window.AudioContext || window.webkitAudioContext)();
		const ctx = actx;
		const timers = [];
		let next = from,
			at = ctx.currentTime + 0.05,
			waiting = false,
			lastEnd = null;
		sched = {
			feed() {
				if(ctx !== actx) return;
				while(next < parts.length && cache.bufs[next]) {
					const i = next++;
					const data = cache.bufs[i];
					const buf = ctx.createBuffer(1, data.length, cache.rate);
					buf.copyToChannel(data, 0);
					const src = ctx.createBufferSource();
					src.buffer = buf;
					src.connect(ctx.destination);
					at = Math.max(at, ctx.currentTime + 0.02);
					src.start(at);
					const startAt = at;
					timers.push(setTimeout(() => ctx === actx && highlight(i), Math.max(0, (startAt - ctx.currentTime) * 1000)));
					at += buf.duration + (parts[i].para ? 0.35 : 0.08);
					lastEnd = src;
					src.onended = () => {
						if(ctx !== actx) return;
						if(next >= parts.length && src === lastEnd) endPlayback();
					};
				}
				waiting = next < parts.length && !cache.bufs[next];
				this.status();
			},
			status() {
				if(ctx !== actx || state === 'paused') return;
				const done = cache.bufs.filter(Boolean).length;
				if(waiting && ctx.currentTime >= at - 0.05) setStatus('Making the next sentence…', true);
				else setStatus('Playing' + (done < parts.length ? ' · ' + done + ' of ' + parts.length + ' sentences ready' : ''));
			},
			stop() {
				timers.forEach(clearTimeout);
			}
		};
		state = 'playing';
		updateButtons();
		sched.feed();
	}

	function stopPlayback() {
		if(sched) sched.stop();
		sched = null;
		if(actx) {
			const c = actx;
			actx = null;
			c.close().catch(() => {});
		}
	}

	function endPlayback() {
		stopPlayback();
		state = 'idle';
		highlight(-1);
		updateButtons();
		summary();
	}

	/* ---------- Building the whole file ---------- */

	let fullWav = null,
		fullUrl = null,
		mp3Blob = null;

	function resetDownload() {
		fullWav = null;
		mp3Blob = null;
		if(fullUrl) URL.revokeObjectURL(fullUrl);
		fullUrl = null;
		audioEl.removeAttribute('src');
		audioEl.classList.add('is-hidden');
		audioInfo.textContent = '';
		updateButtons();
	}

	function joined() {
		const rate = cache.rate;
		let len = 0;
		parts.forEach((p, i) => (len += cache.bufs[i].length + Math.round(rate * (p.para ? 0.35 : 0.08))));
		const out = new Float32Array(len);
		let pos = 0;
		parts.forEach((p, i) => {
			out.set(cache.bufs[i], pos);
			pos += cache.bufs[i].length + Math.round(rate * (p.para ? 0.35 : 0.08));
		});
		return out;
	}

	function toWav(samples, rate) {
		const buf = new ArrayBuffer(44 + samples.length * 2);
		const v = new DataView(buf);
		const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
		w(0, 'RIFF');
		v.setUint32(4, 36 + samples.length * 2, true);
		w(8, 'WAVE');
		w(12, 'fmt ');
		v.setUint32(16, 16, true);
		v.setUint16(20, 1, true);
		v.setUint16(22, 1, true);
		v.setUint32(24, rate, true);
		v.setUint32(28, rate * 2, true);
		v.setUint16(32, 2, true);
		v.setUint16(34, 16, true);
		w(36, 'data');
		v.setUint32(40, samples.length * 2, true);
		for(let i = 0; i < samples.length; i++) {
			const s = Math.max(-1, Math.min(1, samples[i]));
			v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
		}
		return new Blob([buf], { type: 'audio/wav' });
	}

	async function toMp3(samples, rate) {
		if(!window.lamejs) throw new Error('The MP3 encoder did not load. Check that assets/vendors/lamejs/lame.min.js exists.');
		const enc = new lamejs.Mp3Encoder(1, rate, 128);
		const pcm = new Int16Array(samples.length);
		for(let i = 0; i < samples.length; i++) {
			const s = Math.max(-1, Math.min(1, samples[i]));
			pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
		}
		const out = [];
		const block = 1152 * 20;
		for(let i = 0; i < pcm.length; i += block) {
			const b = enc.encodeBuffer(pcm.subarray(i, i + block));
			if(b.length) out.push(new Uint8Array(b));
			if((i / block) % 40 === 0) {
				setStatus('Making the MP3 · ' + Math.round((i / pcm.length) * 100) + '%', true);
				await new Promise((r) => setTimeout(r, 0));
			}
		}
		const end = enc.flush();
		if(end.length) out.push(new Uint8Array(end));
		return new Blob(out, { type: 'audio/mpeg' });
	}

	function finishAudio() {
		if(!parts.length || cache.bufs.filter(Boolean).length < parts.length) return;
		const samples = joined();
		fullWav = toWav(samples, cache.rate);
		fullUrl = URL.createObjectURL(fullWav);
		audioEl.src = fullUrl;
		audioEl.classList.remove('is-hidden');
		audioInfo.textContent = clock(samples.length / cache.rate);
		setProgress(null);
		updateButtons();
		if(state === 'idle' || state === 'loading') {
			state = 'idle';
			summary();
		}
	}

	async function download() {
		if(!fullWav) return;
		clearError();
		const name = (textEl.value.trim().split(/\s+/).slice(0, 6).join('-').replace(/[^\p{L}\p{N}-]/gu, '').slice(0, 40) || 'speech').toLowerCase();
		let blob = fullWav,
			ext = 'wav';
		if(fmt === 'mp3') {
			try {
				dlBtn.disabled = true;
				if(!mp3Blob) mp3Blob = await toMp3(joined(), cache.rate);
				blob = mp3Blob;
				ext = 'mp3';
			} catch (e) {
				showError(e.message + ' The WAV file was downloaded instead.');
			}
		}
		const a = document.createElement('a');
		a.href = URL.createObjectURL(blob);
		a.download = name + '.' + ext;
		document.body.appendChild(a);
		a.click();
		a.remove();
		setTimeout(() => URL.revokeObjectURL(a.href), 2000);
		setStatus('Downloaded ' + name + '.' + ext + ' · ' + (blob.size / 1048576).toFixed(1) + ' MB');
		updateButtons();
	}

	/* =========================================================
	   Device voices (speechSynthesis)
	   ========================================================= */

	const synth = window.speechSynthesis;
	let deviceVoices = [];

	function langName(code) {
		try {
			return new Intl.DisplayNames([navigator.language || 'en'], { type: 'language' }).of(code) || code;
		} catch (e) {
			return code;
		}
	}

	function loadDeviceVoices() {
		if(!synth) return;
		deviceVoices = synth.getVoices();
		if(engine === 'device') fillVoices();
	}

	function fillLangs() {
		const langs = new Map();
		deviceVoices.forEach((v) => {
			const base = v.lang.replace('_', '-');
			const key = base.split('-')[0];
			if(!langs.has(key)) langs.set(key, langName(key));
		});
		const keep = langEl.value;
		langEl.innerHTML = '';
		[...langs.entries()].sort((a, b) => a[1].localeCompare(b[1])).forEach(([k, n]) => {
			const o = document.createElement('option');
			o.value = k;
			o.textContent = n + ' (' + deviceVoices.filter((v) => v.lang.split(/[-_]/)[0] === k).length + ')';
			langEl.appendChild(o);
		});
		const want = keep || (navigator.language || 'en').split('-')[0];
		if([...langEl.options].some((o) => o.value === want)) langEl.value = want;
		else if([...langEl.options].some((o) => o.value === 'en')) langEl.value = 'en';
	}

	function fillVoices() {
		voiceEl.innerHTML = '';
		if(engine === 'ai') {
			AI_VOICES.forEach(([group, list]) => {
				const g = document.createElement('optgroup');
				g.label = group;
				list.forEach(([id, n]) => {
					const o = document.createElement('option');
					o.value = id;
					o.textContent = n;
					g.appendChild(o);
				});
				voiceEl.appendChild(g);
			});
			voiceEl.value = localStorageGet('ts-ai-voice') || 'af_heart';
			if(!voiceEl.value) voiceEl.value = 'af_heart';
			return;
		}
		if(!deviceVoices.length) {
			const o = document.createElement('option');
			o.textContent = !synth ? 'Not available in this browser' : voicesTimedOut ? 'No voices on this device' : 'Loading voices…';
			voiceEl.appendChild(o);
			return;
		}
		fillLangs();
		const list = deviceVoices.filter((v) => v.lang.split(/[-_]/)[0] === langEl.value);
		// natural/online voices first
		list.sort((a, b) => (/natural|neural|online|premium|enhanced/i.test(b.name) ? 1 : 0) - (/natural|neural|online|premium|enhanced/i.test(a.name) ? 1 : 0) || a.name.localeCompare(b.name));
		list.forEach((v) => {
			const o = document.createElement('option');
			o.value = v.voiceURI;
			o.textContent = v.name.replace(/^Microsoft |^Google /, '') + ' · ' + v.lang + (/natural|neural|online/i.test(v.name) ? ' ★' : '');
			voiceEl.appendChild(o);
		});
		const saved = localStorageGet('ts-dev-voice');
		if(saved && list.some((v) => v.voiceURI === saved)) voiceEl.value = saved;
	}

	function deviceVoice() {
		return deviceVoices.find((v) => v.voiceURI === voiceEl.value) || null;
	}

	let devRun = 0;

	function speakDevice(from) {
		if(!synth) {
			showError('This browser has no built-in voices. Use AI voices instead.');
			return;
		}
		synth.cancel();
		const run = ++devRun;
		const v = deviceVoice();
		state = 'playing';
		updateButtons();
		setStatus('Playing');
		for(let i = from; i < parts.length; i++) {
			const u = new SpeechSynthesisUtterance(parts[i].text);
			if(v) {
				u.voice = v;
				u.lang = v.lang;
			}
			u.rate = +speedEl.value;
			u.pitch = +pitchEl.value;
			u.onstart = () => run === devRun && highlight(i);
			if(i === parts.length - 1) u.onend = () => run === devRun && endDevice();
			u.onerror = (e) => {
				if(run !== devRun || e.error === 'interrupted' || e.error === 'canceled') return;
				showError('The voice stopped: ' + e.error + '. Try a different voice.');
				endDevice();
			};
			synth.speak(u);
		}
	}

	function endDevice() {
		devRun++;
		state = 'idle';
		highlight(-1);
		updateButtons();
		summary();
	}

	/* =========================================================
	   Main controls
	   ========================================================= */

	async function play(from) {
		clearError();
		if(!textEl.value.trim()) {
			showError('Type or paste some text first.');
			textEl.focus();
			return;
		}
		renderReader();
		if(!parts.length) return;
		from = Math.max(0, Math.min(parts.length - 1, from || 0));
		stopAll(true);

		if(engine === 'device') return speakDevice(from);

		if(nonEnglish()) noteEl.innerHTML = '<i class="fa-solid fa-circle-info me-2"></i>AI voices speak English only. For Urdu, Hindi, Arabic and other languages, choose <b>Device voices</b>.';
		state = 'loading';
		updateButtons();
		try {
			if(!workerReady) {
				setStatus('Starting the AI voice…', true);
				setProgress(0.01);
				await loadAI();
				setProgress(null);
			}
			if(state !== 'loading') return;
			setStatus('Making the first sentence…', true);
			// mark sentences that are already made for this voice
			if(cache.key === aiKey()) cache.bufs.forEach((b, i) => b && markDone(i));
			startPlayback(from);
			generateAll(from).catch(failAI);
		} catch (e) {
			failAI(e);
		}
	}

	function failAI(e) {
		stopPlayback();
		state = 'idle';
		setProgress(null);
		updateButtons();
		const msg = String((e && e.message) || e);
		if(/fetch|network|Failed to load|404|load/i.test(msg)) showError('The AI voice could not be downloaded. It needs an internet connection the first time (about 90 MB). You can use Device voices without one. (' + msg + ')');
		else showError('The AI voice stopped: ' + msg);
		summary();
	}

	function pauseResume() {
		if(state === 'playing') {
			if(engine === 'device') synth.pause();
			else if(actx) actx.suspend();
			state = 'paused';
			setStatus('Paused');
		} else if(state === 'paused') {
			if(engine === 'device') synth.resume();
			else if(actx) actx.resume();
			state = 'playing';
			setStatus('Playing');
		}
		updateButtons();
	}

	function stopAll(quiet) {
		if(synth) synth.cancel();
		devRun++;
		stopPlayback();
		if(state === 'playing' || state === 'paused' || state === 'loading') state = 'idle';
		highlight(-1);
		updateButtons();
		if(!quiet) summary();
	}

	function nonEnglish() {
		const t = textEl.value;
		const letters = (t.match(/\p{L}/gu) || []).length;
		const latin = (t.match(/[A-Za-z]/g) || []).length;
		return letters > 20 && latin / letters < 0.6;
	}

	function updateButtons() {
		const busy = state === 'playing' || state === 'paused' || state === 'loading';
		playBtn.innerHTML = state === 'playing' ? '<i class="fa-solid fa-pause me-2"></i>Pause' :
			state === 'paused' ? '<i class="fa-solid fa-play me-2"></i>Resume' :
			state === 'loading' ? '<i class="fa-solid fa-spinner fa-spin me-2"></i>Starting…' : '<i class="fa-solid fa-play me-2"></i>Play';
		playBtn.disabled = state === 'loading';
		stopBtn.disabled = !busy;
		dlBtn.disabled = engine !== 'ai' || !fullWav;
		dlBtn.innerHTML = '<i class="fa-solid fa-download me-2"></i>Download ' + (engine === 'ai' ? fmt.toUpperCase() : '');
		dlBtn.title = engine === 'ai' ? (fullWav ? '' : 'Press Play first. The file is ready once every sentence has been made.') : 'Device voices cannot be saved. Switch to AI voices to download.';
	}

	function summary() {
		if(!textEl.value.trim()) return setStatus('Type or paste your text, then press Play');
		if(engine === 'ai' && fullWav) return setStatus('Ready to download · ' + audioInfo.textContent);
		setStatus('Press Play to listen' + (engine === 'ai' ? ', then download' : ''));
	}

	function showNote() {
		if(engine === 'ai') {
			noteEl.innerHTML = nonEnglish() ?
				'<i class="fa-solid fa-circle-info me-2"></i>AI voices speak English only. For Urdu, Hindi, Arabic and other languages, choose <b>Device voices</b>.' :
				'<i class="fa-solid fa-circle-info me-2"></i>Natural English voices that run on your device. The first time, about 90 MB is downloaded and then kept by your browser.';
		} else {
			noteEl.innerHTML = '<i class="fa-solid fa-circle-info me-2"></i>Uses the voices built into your device. They start instantly and cover many languages, but can only be played, not downloaded. Edge has the most natural ones (marked ★).';
		}
	}

	function localStorageGet(k) {
		try {
			return localStorage.getItem(k);
		} catch (e) {
			return null;
		}
	}

	function localStorageSet(k, v) {
		try {
			localStorage.setItem(k, v);
		} catch (e) {}
	}

	/* ---------- Events ---------- */

	playBtn.addEventListener('click', () => {
		if(state === 'playing' || state === 'paused') pauseResume();
		else play(0);
	});
	stopBtn.addEventListener('click', () => stopAll());
	dlBtn.addEventListener('click', download);
	clearBtn.addEventListener('click', () => {
		stopAll(true);
		textEl.value = '';
		cache = { key: '', bufs: [], rate: 24000, gen: cache.gen + 1 };
		resetDownload();
		renderReader();
		updateCount();
		clearError();
		summary();
		textEl.focus();
	});

	let typing = 0;
	textEl.addEventListener('input', () => {
		updateCount();
		clearTimeout(typing);
		typing = setTimeout(() => {
			if(state === 'playing' || state === 'paused') return;
			renderReader();
			if(cache.key !== aiKey()) resetDownload();
			showNote();
			summary();
		}, 350);
	});

	engineBox.addEventListener('click', (e) => {
		const b = e.target.closest('.mode-btn');
		if(!b || b.dataset.engine === engine) return;
		stopAll(true);
		engine = b.dataset.engine;
		engineBox.querySelectorAll('.mode-btn').forEach((x) => x.classList.toggle('active', x === b));
		document.querySelectorAll('#tsSettings [data-for]').forEach((g) => g.classList.toggle('is-hidden', g.dataset.for !== engine));
		fillVoices();
		showNote();
		audioEl.classList.toggle('is-hidden', engine !== 'ai' || !fullWav);
		updateButtons();
		summary();
	});

	formatBox.addEventListener('click', (e) => {
		const b = e.target.closest('.mode-btn');
		if(!b) return;
		fmt = b.dataset.fmt;
		formatBox.querySelectorAll('.mode-btn').forEach((x) => x.classList.toggle('active', x === b));
		updateButtons();
	});

	langEl.addEventListener('change', () => {
		stopAll(true);
		fillVoices();
	});

	voiceEl.addEventListener('change', () => {
		const was = state === 'playing' ? current : -1;
		stopAll(true);
		localStorageSet(engine === 'ai' ? 'ts-ai-voice' : 'ts-dev-voice', voiceEl.value);
		if(engine === 'ai' && cache.key !== aiKey()) resetDownload();
		if(was >= 0) play(was);
		else summary();
	});

	speedEl.addEventListener('input', () => {
		speedVal.textContent = (+speedEl.value).toFixed(2) + '×';
		updateCount();
	});
	speedEl.addEventListener('change', () => {
		const was = state === 'playing' ? current : -1;
		if(engine === 'ai' && cache.key !== aiKey()) {
			stopAll(true);
			resetDownload();
		}
		if(was >= 0) play(was);
	});
	pitchEl.addEventListener('input', () => (pitchVal.textContent = (+pitchEl.value).toFixed(2)));

	sampleBtn.addEventListener('click', () => {
		const keep = textEl.value;
		const sample = engine === 'ai' ? 'Hello! This is how I sound. I can read your articles, scripts and stories aloud.' :
			(deviceVoice() ? 'Hello! This is ' + deviceVoice().name.replace(/^Microsoft |^Google /, '').split(' ')[0] + '.' : 'Hello!');
		if(engine === 'device') {
			if(!synth) return;
			synth.cancel();
			const u = new SpeechSynthesisUtterance(sample);
			const v = deviceVoice();
			if(v) {
				u.voice = v;
				u.lang = v.lang;
			}
			u.rate = +speedEl.value;
			u.pitch = +pitchEl.value;
			synth.speak(u);
			return;
		}
		// AI: speak a short sample without touching the user's text or file
		stopAll(true);
		state = 'loading';
		updateButtons();
		setStatus('Starting the AI voice…', true);
		loadAI().then(() => {
			setProgress(null);
			setStatus('Playing a sample…', true);
			return genAI(sample, voiceEl.value, +speedEl.value);
		}).then((r) => {
			const ctx = new (window.AudioContext || window.webkitAudioContext)();
			const buf = ctx.createBuffer(1, r.audio.length, r.rate);
			buf.copyToChannel(r.audio, 0);
			const src = ctx.createBufferSource();
			src.buffer = buf;
			src.connect(ctx.destination);
			src.onended = () => ctx.close();
			src.start();
			state = 'idle';
			updateButtons();
			summary();
		}).catch(failAI);
		textEl.value = keep;
	});

	openBtn.addEventListener('click', () => fileInput.click());
	fileInput.addEventListener('change', () => {
		readFile(fileInput.files[0]);
		fileInput.value = '';
	});
	textEl.addEventListener('dragover', (e) => {
		if(e.dataTransfer.types.includes('Files')) {
			e.preventDefault();
			textEl.classList.add('drag');
		}
	});
	textEl.addEventListener('dragleave', () => textEl.classList.remove('drag'));
	textEl.addEventListener('drop', (e) => {
		textEl.classList.remove('drag');
		if(e.dataTransfer.files.length) {
			e.preventDefault();
			readFile(e.dataTransfer.files[0]);
		}
	});

	function readFile(f) {
		if(!f) return;
		clearError();
		if(f.size > 2 * 1048576) return showError('That file is very large. Please use a text file under 2 MB.');
		f.text().then((t) => {
			// subtitles: keep only the spoken lines
			if(/\.(srt|vtt)$/i.test(f.name)) t = t.replace(/^WEBVTT.*$/m, '').replace(/^\d+\s*$/gm, '').replace(/^.*-->.*$/gm, '').replace(/<[^>]+>/g, '').replace(/\n{3,}/g, '\n\n').trim();
			stopAll(true);
			textEl.value = t;
			textEl.dispatchEvent(new Event('input'));
		}).catch(() => showError('That file could not be read as text.'));
	}

	document.addEventListener('keydown', (e) => {
		if((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
			e.preventDefault();
			playBtn.click();
		} else if(e.key === 'Escape' && state !== 'idle') stopAll();
	});

	window.addEventListener('beforeunload', () => synth && synth.cancel());

	/* ---------- Start ---------- */

	let voicesTimedOut = false;
	if(synth) {
		// some systems never list any voices; say so instead of loading forever
		setTimeout(() => {
			voicesTimedOut = true;
			if(engine === 'device' && !deviceVoices.length) {
				fillVoices();
				showError('No built-in voices were found on this device. Use AI voices instead, or try Chrome or Edge.');
			}
		}, 3000);
		loadDeviceVoices();
		if('onvoiceschanged' in synth) synth.addEventListener('voiceschanged', loadDeviceVoices);
	}
	if(!window.Worker || !window.WebAssembly) {
		// very old browsers: only device voices
		engineBox.querySelector('[data-engine="device"]').click();
		engineBox.querySelector('[data-engine="ai"]').disabled = true;
	}
	fillVoices();
	showNote();
	updateCount();
	updateButtons();
})();
