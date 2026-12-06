(function() {
	'use strict';

	/* =========================================================
	   Video Creator — build a video from scratch on a canvas.
	   The preview and every export use the same drawing code.
	   ========================================================= */

	const $ = (id) => document.getElementById(id);
	const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
	const VENDOR = 'assets/vendors/ffmpeg/';

	/* =========================================================
	   Step 1: setup
	   ========================================================= */

	const TYPES = [
		{ id: 'youtube', name: 'YouTube Video', icon: 'fa-brands fa-youtube', ratios: { landscape: [16, 9], portrait: [9, 16], square: [1, 1] }, def: 'landscape', dur: 30 },
		{ id: 'shorts', name: 'YouTube Shorts', icon: 'fa-brands fa-youtube', ratios: { portrait: [9, 16] }, def: 'portrait', dur: 30, note: 'Up to 3 minutes' },
		{ id: 'igreels', name: 'Instagram Reels', icon: 'fa-brands fa-instagram', ratios: { portrait: [9, 16] }, def: 'portrait', dur: 15, note: 'Up to 3 minutes' },
		{ id: 'fbreels', name: 'Facebook Reels', icon: 'fa-brands fa-facebook', ratios: { portrait: [9, 16] }, def: 'portrait', dur: 15, note: 'Up to 90 seconds' },
		{ id: 'tiktok', name: 'TikTok', icon: 'fa-brands fa-tiktok', ratios: { portrait: [9, 16] }, def: 'portrait', dur: 15 },
		{ id: 'story', name: 'Instagram / Facebook Story', icon: 'fa-solid fa-mobile-screen', ratios: { portrait: [9, 16] }, def: 'portrait', dur: 15, note: 'Up to 60 seconds per story' },
		{ id: 'igpost', name: 'Instagram Post', icon: 'fa-brands fa-instagram', ratios: { portrait: [4, 5], square: [1, 1] }, def: 'portrait', dur: 15 },
		{ id: 'fbpost', name: 'Facebook Post', icon: 'fa-brands fa-facebook', ratios: { portrait: [4, 5], square: [1, 1], landscape: [16, 9] }, def: 'square', dur: 15 },
		{ id: 'linkedin', name: 'LinkedIn', icon: 'fa-brands fa-linkedin', ratios: { square: [1, 1], landscape: [16, 9], portrait: [4, 5] }, def: 'square', dur: 30 },
		{ id: 'x', name: 'X (Twitter)', icon: 'fa-brands fa-x-twitter', ratios: { landscape: [16, 9], square: [1, 1], portrait: [4, 5] }, def: 'landscape', dur: 30 },
		{ id: 'whatsapp', name: 'WhatsApp Status', icon: 'fa-brands fa-whatsapp', ratios: { portrait: [9, 16] }, def: 'portrait', dur: 30 },
		{ id: 'custom', name: 'Custom size', icon: 'fa-solid fa-ruler-combined', ratios: { portrait: [9, 16], landscape: [16, 9], square: [1, 1] }, def: 'landscape', dur: 15 }
	];
	const SWATCHES = ['#111827', '#000000', '#ffffff', '#f7f5f0', '#ff6224', '#3b4051', '#1aa179', '#0a58ca', '#7c3aed', '#e11d48', '#fbbf24', '#0ea5e9'];

	const setup = {
		type: 'igreels',
		orient: 'portrait',
		res: 1080,
		w: 1080,
		h: 1920,
		bg: 'color'
	};

	function gcd(a, b) {
		return b ? gcd(b, a % b) : a;
	}

	function ratioText(w, h) {
		const g = gcd(w, h);
		const a = w / g,
			b = h / g;
		const known = [[16, 9], [9, 16], [1, 1], [4, 5], [5, 4], [4, 3], [3, 4], [21, 9]];
		for(const [x, y] of known)
			if(Math.abs(w / h - x / y) < 0.01) return x + ':' + y;
		return a <= 50 && b <= 50 ? a + ':' + b : (w / h).toFixed(2) + ':1';
	}

	function setupType() {
		return TYPES.find((x) => x.id === setup.type);
	}

	function computeDims() {
		const ty = setupType();
		const r = ty.ratios[setup.orient] || ty.ratios[ty.def];
		const short = setup.res;
		let w, h;
		if(r[0] >= r[1]) {
			h = short;
			w = (short * r[0]) / r[1];
		} else {
			w = short;
			h = (short * r[1]) / r[0];
		}
		setup.w = Math.round(w / 2) * 2;
		setup.h = Math.round(h / 2) * 2;
		$('vcW').value = setup.w;
		$('vcH').value = setup.h;
	}

	function renderTypes() {
		const box = $('vcTypes');
		box.innerHTML = '';
		TYPES.forEach((ty) => {
			const b = document.createElement('button');
			b.type = 'button';
			b.className = 'vc-type' + (ty.id === setup.type ? ' active' : '');
			b.dataset.t = ty.id;
			const r = ty.ratios[ty.def];
			b.innerHTML = '<i class="' + ty.icon + '"></i><span class="vc-type-name"></span><small></small>';
			b.querySelector('.vc-type-name').textContent = ty.name;
			b.querySelector('small').textContent = ty.id === 'custom' ? 'Any size' : Object.values(ty.ratios).map((x) => x[0] + ':' + x[1]).join(' · ');
			b.addEventListener('click', () => {
				setup.type = ty.id;
				if(!ty.ratios[setup.orient]) setup.orient = ty.def;
				$('vcDur').value = ty.dur;
				computeDims();
				renderSetup();
			});
			box.appendChild(b);
		});
	}

	function renderSetup() {
		const ty = setupType();
		$('vcTypes').querySelectorAll('.vc-type').forEach((b) => b.classList.toggle('active', b.dataset.t === setup.type));
		$('vcOrient').querySelectorAll('button').forEach((b) => {
			const ok = !!ty.ratios[b.dataset.o];
			b.disabled = !ok;
			b.classList.toggle('active', b.dataset.o === setup.orient);
			b.title = ok ? '' : ty.name + ' videos are not ' + b.dataset.o;
		});
		const only = Object.keys(ty.ratios);
		$('vcOrientHint').textContent = only.length === 1 ? ty.name + ' videos are always ' + only[0] + '.' + (ty.note ? ' ' + ty.note + '.' : '') : ty.note || '';
		$('vcRes').querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', +b.dataset.r === setup.res));
		document.querySelectorAll('#vcBgType .mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.bg === setup.bg));
		$('vcBgColorRow').classList.toggle('is-hidden', setup.bg !== 'color');
		$('vcBgGradRow').classList.toggle('is-hidden', setup.bg !== 'gradient');
		$('vcTransHint').classList.toggle('is-hidden', setup.bg !== 'transparent');
		const w = setup.w,
			h = setup.h;
		$('vcRatio').textContent = 'Aspect ratio ' + ratioText(w, h) + (w * h > 3840 * 2160 ? ' · very large' : '');
		// small preview of the shape and background
		const mini = $('vcMini').firstElementChild;
		const k = 64 / Math.max(w, h);
		mini.style.width = Math.round(w * k) + 'px';
		mini.style.height = Math.round(h * k) + 'px';
		mini.style.background = setup.bg === 'transparent' ? '' : setup.bg === 'gradient' ? gradientCss($('vcG1').value, $('vcG2').value, $('vcGAngle').value) : $('vcBg1').value;
		mini.classList.toggle('vc-checker', setup.bg === 'transparent');
		$('vcSumTitle').textContent = ty.name + ' · ' + w + ' × ' + h;
		const bgName = setup.bg === 'transparent' ? 'transparent background' : setup.bg === 'gradient' ? 'gradient background' : 'colour background';
		$('vcSumText').textContent = ratioText(w, h) + ' ' + (w > h ? 'landscape' : w < h ? 'portrait' : 'square') + ' · ' + $('vcFps').value + ' fps · ' + $('vcDur').value + ' s · ' + bgName;
	}

	function gradientCss(a, b, ang) {
		return ang === 'radial' ? 'radial-gradient(circle, ' + a + ', ' + b + ')' : 'linear-gradient(' + ang + 'deg, ' + a + ', ' + b + ')';
	}

	SWATCHES.forEach((c) => {
		const s = document.createElement('button');
		s.type = 'button';
		s.className = 'swatch';
		s.style.background = c;
		s.title = c;
		s.addEventListener('click', () => {
			$('vcBg1').value = c;
			renderSetup();
		});
		$('vcSwatches').appendChild(s);
	});

	$('vcOrient').addEventListener('click', (e) => {
		const b = e.target.closest('button');
		if(!b || b.disabled) return;
		setup.orient = b.dataset.o;
		computeDims();
		renderSetup();
	});
	$('vcRes').addEventListener('click', (e) => {
		const b = e.target.closest('.mode-btn');
		if(!b) return;
		setup.res = +b.dataset.r;
		computeDims();
		renderSetup();
	});
	$('vcBgType').addEventListener('click', (e) => {
		const b = e.target.closest('.mode-btn');
		if(!b) return;
		setup.bg = b.dataset.bg;
		renderSetup();
	});
	['vcBg1', 'vcG1', 'vcG2', 'vcGAngle', 'vcFps', 'vcDur'].forEach((id) => $(id).addEventListener('input', renderSetup));
	['vcW', 'vcH'].forEach((id) => {
		$(id).addEventListener('change', () => {
			// typing a size makes it a custom video
			const w = clamp(Math.round((+$('vcW').value || 1080) / 2) * 2, 64, 4096),
				h = clamp(Math.round((+$('vcH').value || 1080) / 2) * 2, 64, 4096);
			$('vcW').value = w;
			$('vcH').value = h;
			if(w !== setup.w || h !== setup.h) {
				setup.w = w;
				setup.h = h;
				setup.type = 'custom';
				setup.orient = w > h ? 'landscape' : w < h ? 'portrait' : 'square';
			}
			renderSetup();
		});
	});
	$('vcSwap').addEventListener('click', () => {
		const w = setup.w;
		setup.w = setup.h;
		setup.h = w;
		$('vcW').value = setup.w;
		$('vcH').value = setup.h;
		setup.orient = setup.w > setup.h ? 'landscape' : setup.w < setup.h ? 'portrait' : 'square';
		if(!setupType().ratios[setup.orient]) setup.type = 'custom';
		renderSetup();
	});

	/* =========================================================
	   Project state
	   ========================================================= */

	let P = null; // project: { name, w, h, fps, dur, bg: {type, c1, c2, angle}, typeId }
	let els = []; // layers, bottom first
	let sel = null; // selected layer id
	let t = 0,
		playing = false,
		pps = 60,
		uid = 0;
	const media = new Map(); // id -> { kind, url, el, w, h, dur, file, audio }
	const live = new Map(); // layer id -> media element used for preview/export

	const newId = (p) => p + Date.now().toString(36) + (++uid).toString(36);
	const byId = (id) => els.find((e) => e.id === id);

	function startProject(keepLayers) {
		const old = P;
		P = {
			name: $('vcName').value.trim() || 'My video',
			w: setup.w,
			h: setup.h,
			fps: +$('vcFps').value,
			dur: clamp(+$('vcDur').value || 15, 1, 600),
			typeId: setup.type,
			bg: {
				type: setup.bg,
				c1: setup.bg === 'gradient' ? $('vcG1').value : $('vcBg1').value,
				c2: $('vcG2').value,
				angle: $('vcGAngle').value
			}
		};
		if(keepLayers && old && (old.w !== P.w || old.h !== P.h)) {
			// keep layers in the same relative place when the size changes
			const kx = P.w / old.w,
				ky = P.h / old.h,
				k = Math.min(kx, ky);
			els.forEach((e) => {
				e.x *= kx;
				e.y *= ky;
				e.w *= k;
				e.h *= k;
				if(e.type === 'text') e.size *= k;
				if(e.type === 'shape') e.strokeW *= k;
			});
		}
		if(!keepLayers) {
			els = [];
			sel = null;
			t = 0;
			history.length = future.length = 0;
			lastSnap = '';
			addStarterTitle();
		}
		$('vcSetup').classList.add('is-hidden');
		$('vcEditor').classList.remove('is-hidden');
		commit();
		sizeStage();
		fitZoom();
		refreshAll();
		renderStill();
		$('vcEditor').scrollIntoView({ behavior: 'smooth', block: 'start' });
	}

	function addStarterTitle() {
		const s = Math.min(P.w, P.h);
		const tx = makeText('Your title here', {
			size: Math.round(s * 0.085),
			y: P.h * 0.45
		});
		tx.animIn = 'pop';
		els.push(tx);
		const sub = makeText('Add your text, pictures and music', {
			size: Math.round(s * 0.04),
			y: P.h * 0.45 + s * 0.11,
			bold: false,
			start: 0.4
		});
		sub.animIn = 'slide-up';
		els.push(sub);
		sel = tx.id;
	}

	$('vcCreateBtn').addEventListener('click', () => startProject(!!P && $('vcCreateBtn').dataset.mode === 'update'));
	$('vcSetupCancel').addEventListener('click', () => {
		$('vcSetup').classList.add('is-hidden');
		$('vcEditor').classList.remove('is-hidden');
	});
	$('vcSettingsBtn').addEventListener('click', () => {
		if(playing) pause();
		// show the setup again with the current values
		setup.w = P.w;
		setup.h = P.h;
		setup.bg = P.bg.type;
		setup.type = P.typeId;
		setup.orient = P.w > P.h ? 'landscape' : P.w < P.h ? 'portrait' : 'square';
		$('vcW').value = P.w;
		$('vcH').value = P.h;
		$('vcName').value = P.name;
		$('vcDur').value = P.dur;
		$('vcFps').value = P.fps;
		$('vcBg1').value = P.bg.type === 'gradient' ? $('vcBg1').value : P.bg.c1;
		if(P.bg.type === 'gradient') {
			$('vcG1').value = P.bg.c1;
			$('vcG2').value = P.bg.c2;
			$('vcGAngle').value = P.bg.angle;
		}
		$('vcSetupTitle').textContent = 'Video settings';
		$('vcCreateBtn').innerHTML = '<i class="fa-solid fa-check me-2"></i>Apply';
		$('vcCreateBtn').dataset.mode = 'update';
		$('vcSetupCancel').classList.remove('is-hidden');
		renderSetup();
		$('vcEditor').classList.add('is-hidden');
		$('vcSetup').classList.remove('is-hidden');
		$('vcSetup').scrollIntoView({ behavior: 'smooth', block: 'start' });
	});

	/* =========================================================
	   Layers
	   ========================================================= */

	const FONTS = [
		['Arial', 'Arial, Helvetica, sans-serif'],
		['Poppins', '"Poppins", Arial, sans-serif', 'g'],
		['Montserrat', '"Montserrat", Arial, sans-serif', 'g'],
		['Bebas Neue', '"Bebas Neue", Impact, sans-serif', 'g'],
		['Anton', '"Anton", Impact, sans-serif', 'g'],
		['Oswald', '"Oswald", Arial, sans-serif', 'g'],
		['Roboto', '"Roboto", Arial, sans-serif', 'g'],
		['Playfair Display', '"Playfair Display", Georgia, serif', 'g'],
		['Lobster', '"Lobster", cursive', 'g'],
		['Pacifico', '"Pacifico", cursive', 'g'],
		['Dancing Script', '"Dancing Script", cursive', 'g'],
		['Fraunces', 'Fraunces, Georgia, serif'],
		['Georgia', 'Georgia, serif'],
		['Impact', 'Impact, sans-serif'],
		['Verdana', 'Verdana, sans-serif'],
		['Trebuchet MS', '"Trebuchet MS", sans-serif'],
		['Courier New', '"Courier New", monospace'],
		['Times New Roman', '"Times New Roman", serif']
	];
	const fontCss = (name) => (FONTS.find((f) => f[0] === name) || FONTS[0])[1];

	// Google fonts are loaded only when someone picks one
	const loadedFonts = new Set();

	function ensureFont(name, bold, italic) {
		const f = FONTS.find((x) => x[0] === name);
		if(!f || !f[2]) return Promise.resolve();
		const key = name;
		if(!loadedFonts.has(key)) {
			loadedFonts.add(key);
			const l = document.createElement('link');
			l.rel = 'stylesheet';
			l.href = 'https://fonts.googleapis.com/css2?family=' + encodeURIComponent(name).replace(/%20/g, '+') + ':ital,wght@0,400;0,700;1,400;1,700&display=swap';
			document.head.appendChild(l);
		}
		const spec = (italic ? 'italic ' : '') + (bold ? '700 ' : '400 ') + '40px "' + name + '"';
		return document.fonts.load(spec).then(() => renderStill()).catch(() => {});
	}

	function base(type, extra) {
		return Object.assign({
			id: newId(type[0]),
			type,
			name: '',
			start: t >= P.dur - 0.5 ? 0 : t,
			end: P.dur,
			x: P.w / 2,
			y: P.h / 2,
			w: P.w * 0.5,
			h: P.h * 0.2,
			rot: 0,
			opacity: 1,
			animIn: 'fade',
			animOut: 'fade',
			animDur: 0.5,
			hidden: false
		}, extra || {});
	}

	function makeText(text, o) {
		o = o || {};
		const s = Math.min(P.w, P.h);
		return base('text', Object.assign({
			name: 'Text',
			text,
			font: 'Arial',
			size: Math.round(s * 0.07),
			color: '#ffffff',
			bold: true,
			italic: false,
			align: 'center',
			lineH: 1.2,
			spacing: 0,
			style: 'shadow',
			boxColor: '#ff6224',
			w: P.w * 0.86
		}, o, { start: o.start != null ? o.start : 0 }));
	}

	function addText() {
		const e = makeText('New text', { start: t >= P.dur - 0.5 ? 0 : t });
		els.push(e);
		select(e.id);
		commit();
		refreshAll();
		renderStill();
		const ta = $('vcInspector').querySelector('textarea');
		if(ta) {
			ta.focus();
			ta.select();
		}
	}

	function addShape(kind) {
		const s = Math.min(P.w, P.h);
		const size = s * 0.4;
		const e = base('shape', {
			name: { rect: 'Rectangle', round: 'Rounded rectangle', circle: 'Circle', triangle: 'Triangle', line: 'Line' }[kind],
			kind,
			w: kind === 'line' ? s * 0.6 : size,
			h: kind === 'line' ? Math.max(4, s * 0.012) : size,
			fill: kind === 'line' ? '#ffffff' : '#ff6224',
			stroke: '#ffffff',
			strokeW: 0,
			radius: kind === 'round' ? 18 : 0,
			animIn: 'zoom'
		});
		els.push(e);
		select(e.id);
		commit();
		refreshAll();
		renderStill();
	}

	/* ---------- Media ---------- */

	function loadImage(file) {
		return new Promise((res, rej) => {
			const url = URL.createObjectURL(file);
			const img = new Image();
			img.onload = () => res({ id: newId('m'), kind: 'image', file, url, el: img, w: img.naturalWidth, h: img.naturalHeight, dur: Infinity });
			img.onerror = () => rej(new Error(file.name + ' could not be opened as an image.'));
			img.src = url;
		});
	}

	function loadAV(file, kind) {
		return new Promise((res, rej) => {
			const url = URL.createObjectURL(file);
			const el = document.createElement(kind === 'video' ? 'video' : 'audio');
			el.preload = 'auto';
			el.playsInline = true;
			el.onloadedmetadata = async () => {
				if(!isFinite(el.duration)) {
					el.currentTime = 1e7;
					await new Promise((r) => {
						el.ondurationchange = r;
						setTimeout(r, 3000);
					});
					el.currentTime = 0;
				}
				if(kind === 'video' && !el.videoWidth) return rej(new Error(file.name + ' has no picture. Add it with Music instead.'));
				res({ id: newId('m'), kind, file, url, el, w: el.videoWidth || 0, h: el.videoHeight || 0, dur: isFinite(el.duration) ? el.duration : 0 });
			};
			el.onerror = () => rej(new Error(file.name + ' cannot be played in this browser.' + (kind === 'video' ? ' Convert it to MP4 first, for example with the MOV to MP4 tool.' : '')));
			el.src = url;
		});
	}

	function fitBox(mw, mh, frac) {
		// a picture or clip that fills the given share of the canvas, keeping its shape
		const k = Math.min((P.w * frac) / mw, (P.h * frac) / mh);
		return { w: mw * k, h: mh * k };
	}

	async function addFiles(files, kind) {
		clearError();
		const errors = [];
		for(const f of Array.from(files || [])) {
			try {
				if(kind === 'image') {
					const m = await loadImage(f);
					media.set(m.id, m);
					const b = fitBox(m.w, m.h, 0.6);
					const e = base('image', { name: f.name, mediaId: m.id, w: b.w, h: b.h, fit: 'cover', radius: 0, animIn: 'zoom' });
					els.push(e);
					select(e.id);
				} else if(kind === 'video') {
					const m = await loadAV(f, 'video');
					media.set(m.id, m);
					const b = fitBox(m.w, m.h, 1);
					const e = base('video', {
						name: f.name,
						mediaId: m.id,
						w: b.w,
						h: b.h,
						fit: 'cover',
						radius: 0,
						in: 0,
						volume: 1,
						muted: false,
						loop: false,
						animIn: 'none',
						animOut: 'none'
					});
					e.end = Math.min(P.dur, e.start + m.dur);
					if(m.dur > P.dur - e.start && confirmLonger(m.dur + e.start)) e.end = P.dur;
					// a clip goes behind the text and pictures, like a background
					els.unshift(e);
					select(e.id);
				} else {
					const m = await loadAV(f, 'audio');
					media.set(m.id, m);
					getAudio(m);
					const e = base('audio', {
						name: f.name,
						mediaId: m.id,
						start: 0,
						end: Math.min(P.dur, m.dur),
						in: 0,
						volume: 0.8,
						fadeIn: 0.5,
						fadeOut: 1.5,
						loop: m.dur < P.dur
					});
					if(e.loop) e.end = P.dur;
					els.push(e);
					select(e.id);
				}
			} catch (err) {
				errors.push(err.message);
			}
		}
		if(errors.length) showError(errors.join(' '));
		commit();
		refreshAll();
		renderStill();
	}

	function confirmLonger(need) {
		// a clip longer than the video: make the video longer to fit it
		if(need <= P.dur) return false;
		if(need <= 600 && window.confirm('This clip is longer than your video (' + fmt(P.dur) + '). Make the video ' + fmt(need) + ' long to fit it?')) {
			P.dur = Math.round(need * 10) / 10;
			return true;
		}
		return false;
	}

	// decoded sound of a video or music file, for the export
	function getAudio(m) {
		if(!m.audio) {
			m.audio = m.file.arrayBuffer().then((buf) => {
				const C = window.OfflineAudioContext || window.webkitOfflineAudioContext;
				return new C(2, 48000, 48000).decodeAudioData(buf);
			}).catch(() => null);
		}
		return m.audio;
	}

	function mediaEl(e) {
		// each video or music layer gets its own element, so the same file can be used twice
		let el = live.get(e.id);
		const m = media.get(e.mediaId);
		if(!el && m) {
			if(m.kind === 'image') return m.el;
			el = document.createElement(m.kind === 'video' ? 'video' : 'audio');
			el.preload = 'auto';
			el.playsInline = true;
			el.src = m.url;
			if(m.kind === 'video') el.addEventListener('loadeddata', () => !playing && drawNow(), { once: true });
			live.set(e.id, el);
		}
		return el;
	}

	/* ---------- Small helpers ---------- */

	function fmt(s, short) {
		s = Math.max(0, s || 0);
		const m = Math.floor(s / 60),
			r = s - m * 60;
		return m + ':' + (short ? String(Math.floor(r)).padStart(2, '0') : r.toFixed(1).padStart(4, '0'));
	}

	function showError(msg) {
		const e = $('vcErr');
		e.textContent = msg;
		e.classList.add('show');
	}

	function clearError() {
		$('vcErr').classList.remove('show');
	}

	function makeCanvas(w, h) {
		const c = document.createElement('canvas');
		c.width = Math.max(1, Math.round(w));
		c.height = Math.max(1, Math.round(h));
		return c;
	}

	function once(el, ev, ms) {
		return new Promise((res) => {
			let done = false;
			const fin = () => {
				if(done) return;
				done = true;
				el.removeEventListener(ev, fin);
				res();
			};
			el.addEventListener(ev, fin);
			if(ms) setTimeout(fin, ms);
		});
	}

	/* =========================================================
	   Drawing (shared by the preview and the exports)
	   ========================================================= */

	const ANIMS = [
		['none', 'None'],
		['fade', 'Fade'],
		['slide-up', 'Slide up'],
		['slide-down', 'Slide down'],
		['slide-left', 'Slide from the right'],
		['slide-right', 'Slide from the left'],
		['zoom', 'Zoom'],
		['pop', 'Pop'],
		['wipe', 'Wipe'],
		['type', 'Typewriter (text)']
	];

	const easeOut = (p) => 1 - Math.pow(1 - p, 3);
	const backOut = (p) => {
		const c = 1.70158;
		return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2);
	};

	// how an animation changes a layer at a given moment
	function animState(e, time) {
		const s = { alpha: 1, dx: 0, dy: 0, scale: 1, wipe: 1, chars: Infinity };
		const d = Math.min(e.animDur, (e.end - e.start) / 2);
		const apply = (type, p, out) => {
			// p goes 0 -> 1 while the layer comes in (or goes out, reversed)
			const q = easeOut(p);
			const m = Math.min(P.w, P.h) * 0.25;
			switch(type) {
				case 'fade':
					s.alpha *= q;
					break;
				case 'slide-up':
					s.dy += (1 - q) * m;
					s.alpha *= Math.min(1, p * 2);
					break;
				case 'slide-down':
					s.dy -= (1 - q) * m;
					s.alpha *= Math.min(1, p * 2);
					break;
				case 'slide-left':
					s.dx += (1 - q) * m * (out ? -1 : 1);
					s.alpha *= Math.min(1, p * 2);
					break;
				case 'slide-right':
					s.dx -= (1 - q) * m * (out ? -1 : 1);
					s.alpha *= Math.min(1, p * 2);
					break;
				case 'zoom':
					s.scale *= 0.6 + 0.4 * q;
					s.alpha *= q;
					break;
				case 'pop':
					s.scale *= out ? 0.6 + 0.4 * q : Math.max(0, backOut(p));
					s.alpha *= Math.min(1, p * 3);
					break;
				case 'wipe':
					s.wipe = Math.min(s.wipe, q);
					break;
				case 'type':
					if(e.type === 'text') s.chars = Math.floor(p * e.text.length);
					else s.alpha *= q;
					break;
			}
		};
		if(d > 0 && e.animIn !== 'none' && time < e.start + d) apply(e.animIn, clamp((time - e.start) / d, 0, 1), false);
		if(d > 0 && e.animOut !== 'none' && time > e.end - d) apply(e.animOut, clamp((e.end - time) / d, 0, 1), true);
		return s;
	}

	function drawBackground(g, W, H, forExport) {
		const b = P.bg;
		if(b.type === 'transparent') {
			if(!forExport) {
				// checkerboard so you can see what is transparent
				const n = Math.max(8, Math.round(Math.min(W, H) / 24));
				for(let y = 0; y < H; y += n)
					for(let x = 0; x < W; x += n) {
						g.fillStyle = ((x / n + y / n) | 0) % 2 ? '#d9d9d9' : '#f2f2f2';
						g.fillRect(x, y, n, n);
					}
			}
			return;
		}
		if(b.type === 'gradient') {
			let gr;
			if(b.angle === 'radial') gr = g.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.hypot(W, H) / 2);
			else {
				const a = ((+b.angle - 90) * Math.PI) / 180;
				const r = (Math.abs(W * Math.cos(a)) + Math.abs(H * Math.sin(a))) / 2;
				gr = g.createLinearGradient(W / 2 - Math.cos(a) * r, H / 2 - Math.sin(a) * r, W / 2 + Math.cos(a) * r, H / 2 + Math.sin(a) * r);
			}
			gr.addColorStop(0, b.c1);
			gr.addColorStop(1, b.c2);
			g.fillStyle = gr;
		} else g.fillStyle = b.c1;
		g.fillRect(0, 0, W, H);
	}

	const measure = makeCanvas(4, 4).getContext('2d');

	function textFont(e) {
		return (e.italic ? 'italic ' : '') + (e.bold ? '700 ' : '400 ') + e.size + 'px ' + fontCss(e.font);
	}

	// break the text into lines that fit the box width
	function textLines(e) {
		measure.font = textFont(e);
		if(measure.letterSpacing !== undefined) measure.letterSpacing = e.spacing + 'px';
		const out = [];
		for(const para of e.text.split('\n')) {
			const words = para.split(/(\s+)/);
			let line = '';
			for(const w of words) {
				const test = line + w;
				if(line && measure.measureText(test.trimEnd()).width > e.w) {
					out.push(line.trimEnd());
					line = w.trimStart();
				} else line = test;
			}
			out.push(line);
		}
		return out;
	}

	function textHeight(e) {
		return Math.max(e.size, textLines(e).length * e.size * e.lineH);
	}

	function boxOf(e) {
		// size of the layer for drawing, selecting and resizing
		if(e.type === 'text') return { w: e.w, h: textHeight(e) };
		return { w: e.w, h: e.h };
	}

	function drawLayer(g, e, time) {
		if(e.hidden || e.type === 'audio' || time < e.start || time >= e.end) return;
		const a = animState(e, time);
		if(a.alpha <= 0.001 || a.scale <= 0.001) return;
		const bx = boxOf(e);
		g.save();
		g.globalAlpha = clamp(e.opacity * a.alpha, 0, 1);
		g.translate(e.x + a.dx, e.y + a.dy);
		g.rotate((e.rot * Math.PI) / 180);
		g.scale(a.scale, a.scale);
		if(a.wipe < 1) {
			g.beginPath();
			g.rect(-bx.w / 2 - 4, -bx.h / 2 - 4, (bx.w + 8) * a.wipe, bx.h + 8);
			g.clip();
		}
		if(e.type === 'text') drawText(g, e, a);
		else if(e.type === 'shape') drawShape(g, e);
		else drawMedia(g, e, time);
		g.restore();
	}

	function drawText(g, e, a) {
		let lines = textLines(e);
		if(a.chars !== Infinity) {
			// typewriter: show the first characters only
			let left = a.chars;
			lines = lines.map((l) => {
				const s = l.slice(0, Math.max(0, left));
				left -= l.length + 1;
				return s;
			});
		}
		const lh = e.size * e.lineH;
		const h = textHeight(e);
		g.font = textFont(e);
		if(g.letterSpacing !== undefined) g.letterSpacing = e.spacing + 'px';
		g.textBaseline = 'middle';
		g.textAlign = e.align;
		const x = e.align === 'left' ? -e.w / 2 : e.align === 'right' ? e.w / 2 : 0;
		if(e.style === 'box') {
			// a rounded box behind each line, like social media captions
			const pad = e.size * 0.28;
			g.fillStyle = e.boxColor;
			textLines(e).forEach((l, i) => {
				if(!l.trim()) return;
				const w = g.measureText(l).width;
				const ly = -h / 2 + lh * i;
				const lx = e.align === 'left' ? x : e.align === 'right' ? x - w : x - w / 2;
				roundRect(g, lx - pad, ly + (lh - e.size) / 2 - pad * 0.45, w + pad * 2, e.size + pad * 0.9, e.size * 0.18);
				g.fill();
			});
		}
		g.fillStyle = e.color;
		lines.forEach((l, i) => {
			const ly = -h / 2 + lh * (i + 0.5);
			if(e.style === 'shadow') {
				g.shadowColor = 'rgba(0,0,0,0.55)';
				g.shadowBlur = e.size * 0.15;
				g.shadowOffsetY = e.size * 0.04;
			}
			if(e.style === 'outline') {
				g.lineJoin = 'round';
				g.lineWidth = Math.max(2, e.size * 0.12);
				g.strokeStyle = e.boxColor;
				g.strokeText(l, x, ly);
			}
			g.fillText(l, x, ly);
		});
	}

	function shapePath(g, e) {
		const w = e.w,
			h = e.h;
		g.beginPath();
		if(e.kind === 'circle') g.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
		else if(e.kind === 'triangle') {
			g.moveTo(0, -h / 2);
			g.lineTo(w / 2, h / 2);
			g.lineTo(-w / 2, h / 2);
			g.closePath();
		} else if(e.radius > 0) {
			const r = (Math.min(w, h) / 2) * (e.radius / 100) * 2;
			roundRectPath(g, -w / 2, -h / 2, w, h, Math.min(r, Math.min(w, h) / 2));
		} else g.rect(-w / 2, -h / 2, w, h);
	}

	function drawShape(g, e) {
		shapePath(g, e);
		g.fillStyle = e.fill;
		g.fill();
		if(e.strokeW > 0 && e.kind !== 'line') {
			g.lineWidth = e.strokeW;
			g.strokeStyle = e.stroke;
			g.stroke();
		}
	}

	function drawMedia(g, e, time) {
		const m = media.get(e.mediaId);
		if(!m) return;
		const src = m.kind === 'image' ? m.el : mediaEl(e);
		const sw = m.kind === 'image' ? m.w : src.videoWidth || m.w,
			sh = m.kind === 'image' ? m.h : src.videoHeight || m.h;
		if(!sw || (m.kind === 'video' && src.readyState < 2)) return;
		const w = e.w,
			h = e.h;
		g.save();
		const r = (Math.min(w, h) / 2) * (e.radius / 100) * 2;
		if(r > 0) {
			roundRectPath(g, -w / 2, -h / 2, w, h, Math.min(r, Math.min(w, h) / 2));
			g.clip();
		} else {
			g.beginPath();
			g.rect(-w / 2, -h / 2, w, h);
			g.clip();
		}
		const k = e.fit === 'contain' ? Math.min(w / sw, h / sh) : Math.max(w / sw, h / sh);
		g.drawImage(src, (-sw * k) / 2, (-sh * k) / 2, sw * k, sh * k);
		g.restore();
	}

	function roundRectPath(g, x, y, w, h, r) {
		g.moveTo(x + r, y);
		g.arcTo(x + w, y, x + w, y + h, r);
		g.arcTo(x + w, y + h, x, y + h, r);
		g.arcTo(x, y + h, x, y, r);
		g.arcTo(x, y, x + w, y, r);
		g.closePath();
	}

	function roundRect(g, x, y, w, h, r) {
		g.beginPath();
		roundRectPath(g, x, y, w, h, Math.min(r, h / 2, w / 2));
	}

	// draw the whole frame in project pixels
	function compose(g, time, forExport) {
		g.save();
		if(forExport) g.clearRect(0, 0, P.w, P.h);
		drawBackground(g, P.w, P.h, forExport);
		for(const e of els) drawLayer(g, e, time);
		g.restore();
	}

	/* =========================================================
	   Preview
	   ========================================================= */

	const canvas = $('vcCanvas'),
		ctx = canvas.getContext('2d');
	let view = 1; // preview pixels per project pixel

	function sizeStage() {
		view = Math.min(1, 900 / Math.max(P.w, P.h));
		const dpr = Math.min(2, window.devicePixelRatio || 1);
		const w = Math.round(P.w * view * dpr),
			h = Math.round(P.h * view * dpr);
		if(canvas.width !== w || canvas.height !== h) {
			canvas.width = w;
			canvas.height = h;
		}
		$('vcScreen').style.aspectRatio = P.w + ' / ' + P.h;
		$('vcScreen').classList.toggle('is-tall', P.h > P.w);
		$('vcBadge').textContent = P.w + ' × ' + P.h + ' · ' + P.fps + ' fps' + (P.bg.type === 'transparent' ? ' · transparent' : '');
	}

	function drawNow() {
		if(!P) return;
		const k = canvas.width / P.w;
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.clearRect(0, 0, canvas.width, canvas.height);
		ctx.setTransform(k, 0, 0, k, 0, 0);
		compose(ctx, t, false);
		drawSelection(k);
	}

	function cornersOf(e) {
		const b = boxOf(e);
		const c = Math.cos((e.rot * Math.PI) / 180),
			s = Math.sin((e.rot * Math.PI) / 180);
		const pt = (x, y) => ({ x: e.x + x * c - y * s, y: e.y + x * s + y * c });
		return { tl: pt(-b.w / 2, -b.h / 2), tr: pt(b.w / 2, -b.h / 2), br: pt(b.w / 2, b.h / 2), bl: pt(-b.w / 2, b.h / 2), rot: pt(0, -b.h / 2 - 34 / (canvas.width / P.w)), b };
	}

	function drawSelection(k) {
		const e = byId(sel);
		if(!e || e.type === 'audio' || playing) return;
		const c = cornersOf(e);
		const px = 1 / k;
		ctx.save();
		ctx.strokeStyle = '#ff6224';
		ctx.lineWidth = 1.5 * px;
		ctx.setLineDash(t < e.start || t >= e.end ? [6 * px, 4 * px] : []);
		ctx.beginPath();
		ctx.moveTo(c.tl.x, c.tl.y);
		[c.tr, c.br, c.bl, c.tl].forEach((p) => ctx.lineTo(p.x, p.y));
		ctx.stroke();
		ctx.setLineDash([]);
		// rotate handle and corner handles
		ctx.beginPath();
		const top = { x: (c.tl.x + c.tr.x) / 2, y: (c.tl.y + c.tr.y) / 2 };
		ctx.moveTo(top.x, top.y);
		ctx.lineTo(c.rot.x, c.rot.y);
		ctx.stroke();
		const hs = 9 * px;
		ctx.fillStyle = '#fff';
		[c.tl, c.tr, c.br, c.bl].forEach((p) => {
			ctx.fillRect(p.x - hs / 2, p.y - hs / 2, hs, hs);
			ctx.strokeRect(p.x - hs / 2, p.y - hs / 2, hs, hs);
		});
		ctx.beginPath();
		ctx.arc(c.rot.x, c.rot.y, 6 * px, 0, Math.PI * 2);
		ctx.fill();
		ctx.stroke();
		ctx.restore();
	}

	let stillBusy = false,
		stillAgain = false;

	async function renderStill() {
		if(playing || !P) return;
		if(stillBusy) {
			stillAgain = true;
			return;
		}
		stillBusy = true;
		do {
			stillAgain = false;
			await seekAll(t, 1500);
			drawNow();
		} while(stillAgain && !playing);
		stillBusy = false;
		updateTime();
	}

	function srcTime(e, time) {
		const m = media.get(e.mediaId);
		let st = e.in + (time - e.start);
		if(m && m.dur) {
			const len = m.dur - e.in;
			if(st >= m.dur) st = e.loop && len > 0.05 ? e.in + ((time - e.start) % len) : m.dur - 0.04;
		}
		return Math.max(0, st);
	}

	async function seekAll(time, timeout) {
		const waits = [];
		for(const e of els) {
			if(e.type !== 'video' || time < e.start || time >= e.end) continue;
			const el = mediaEl(e);
			if(!el) continue;
			if(!el.paused) el.pause();
			if(el.readyState < 1) await once(el, 'loadedmetadata', timeout);
			const target = srcTime(e, time);
			if(Math.abs(el.currentTime - target) > 0.0005 || el.readyState < 2) {
				el.currentTime = target;
				waits.push(once(el, 'seeked', timeout));
			}
		}
		await Promise.all(waits);
	}

	let raf = 0,
		fromT = 0,
		fromWall = 0;

	function play() {
		if(t >= P.dur - 0.02) t = 0;
		playing = true;
		fromT = t;
		fromWall = performance.now();
		$('vcPlay').innerHTML = '<i class="fa-solid fa-pause"></i>';
		raf = requestAnimationFrame(tick);
	}

	function pause() {
		playing = false;
		cancelAnimationFrame(raf);
		$('vcPlay').innerHTML = '<i class="fa-solid fa-play"></i>';
		live.forEach((el) => el.pause());
		renderStill();
	}

	function tick() {
		if(!playing) return;
		t = fromT + (performance.now() - fromWall) / 1000;
		if(t >= P.dur) {
			t = P.dur;
			pause();
			return;
		}
		syncMedia(true);
		drawNow();
		updateTime();
		raf = requestAnimationFrame(tick);
	}

	function layerGain(e, time) {
		let g = e.muted ? 0 : e.volume;
		const a = time - e.start,
			b = e.end - time;
		if(e.type === 'audio') {
			if(e.fadeIn > 0 && a < e.fadeIn) g *= a / e.fadeIn;
			if(e.fadeOut > 0 && b < e.fadeOut) g *= b / e.fadeOut;
		}
		return clamp(g, 0, 1);
	}

	function syncMedia(run) {
		for(const e of els) {
			if(e.type !== 'video' && e.type !== 'audio') continue;
			const el = mediaEl(e);
			if(!el) continue;
			const active = run && t >= e.start && t < e.end && !e.hidden;
			const m = media.get(e.mediaId);
			const target = srcTime(e, t);
			const past = m && m.dur && !e.loop && e.in + (t - e.start) >= m.dur;
			if(!active || past) {
				if(!el.paused) el.pause();
				continue;
			}
			el.volume = layerGain(e, t);
			if(el.paused) {
				el.currentTime = target;
				el.play().catch(() => {});
			} else if(Math.abs(el.currentTime - target) > 0.3) el.currentTime = target;
		}
	}

	function seek(time) {
		t = clamp(time, 0, P.dur);
		if(playing) {
			fromT = t;
			fromWall = performance.now();
			syncMedia(true);
		} else renderStill();
		updateTime();
	}

	function updateTime() {
		if(!P) return;
		$('vcNow').textContent = fmt(t);
		$('vcTotal').textContent = fmt(P.dur);
		$('vcSeek').max = P.dur;
		$('vcSeek').value = t;
		$('vcPlayhead').style.left = HEAD_W + t * pps + 'px';
		if(playing) {
			const tl = $('vcTimeline');
			const x = HEAD_W + t * pps;
			if(x > tl.scrollLeft + tl.clientWidth - 40) tl.scrollLeft = x - HEAD_W - 60;
		}
	}

	/* =========================================================
	   Selecting, moving, resizing and rotating on the canvas
	   ========================================================= */

	const HEAD_W = 170; // width of the layer names on the timeline

	function select(id) {
		sel = id;
		renderInspector();
		markSelected();
		updateButtons();
		if(!playing) drawNow();
	}

	function toProject(ev) {
		const r = canvas.getBoundingClientRect();
		return { x: ((ev.clientX - r.left) / r.width) * P.w, y: ((ev.clientY - r.top) / r.height) * P.h, k: r.width / P.w };
	}

	function toLocal(e, p) {
		// a point in the layer's own (unrotated) frame, relative to its centre
		const a = (-e.rot * Math.PI) / 180;
		const dx = p.x - e.x,
			dy = p.y - e.y;
		return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a) };
	}

	function visibleNow(e) {
		return e.type !== 'audio' && !e.hidden && t >= e.start && t < e.end;
	}

	function hitLayer(p) {
		for(let i = els.length - 1; i >= 0; i--) {
			const e = els[i];
			if(!visibleNow(e)) continue;
			const b = boxOf(e);
			const l = toLocal(e, p);
			const pad = Math.max(6, 8 / (canvas.getBoundingClientRect().width / P.w));
			if(Math.abs(l.x) <= b.w / 2 + pad && Math.abs(l.y) <= b.h / 2 + pad) return e;
		}
		return null;
	}

	function hitHandle(e, p, k) {
		if(!e || e.type === 'audio') return null;
		const c = cornersOf(e);
		const r = 12 / k;
		if(Math.hypot(p.x - c.rot.x, p.y - c.rot.y) < r) return 'rot';
		for(const n of ['tl', 'tr', 'br', 'bl'])
			if(Math.hypot(p.x - c[n].x, p.y - c[n].y) < r) return n;
		return null;
	}

	let drag = null;

	canvas.addEventListener('pointerdown', (ev) => {
		if(!P || ev.button !== 0) return;
		if(playing) pause();
		const p = toProject(ev);
		const cur = byId(sel);
		const h = hitHandle(cur, p, p.k);
		let e = null,
			mode = 'move';
		if(h) {
			e = cur;
			mode = h === 'rot' ? 'rot' : 'size';
		} else {
			e = hitLayer(p);
			// clicking the selected layer again keeps it, even if another one is on top
			if(cur && cur !== e && visibleNow(cur)) {
				const l = toLocal(cur, p),
					b = boxOf(cur);
				if(Math.abs(l.x) <= b.w / 2 && Math.abs(l.y) <= b.h / 2) e = cur;
			}
		}
		if(!e) {
			select(null);
			return;
		}
		if(e.id !== sel) select(e.id);
		canvas.setPointerCapture(ev.pointerId);
		const l = toLocal(e, p);
		drag = {
			e,
			mode,
			p0: p,
			x0: e.x,
			y0: e.y,
			w0: e.w,
			h0: e.h,
			size0: e.size,
			rot0: e.rot,
			l0: l,
			d0: Math.max(1, Math.hypot(l.x, l.y)),
			a0: Math.atan2(p.y - e.y, p.x - e.x),
			moved: false
		};
	});

	canvas.addEventListener('pointermove', (ev) => {
		if(!P) return;
		const p = toProject(ev);
		if(!drag) {
			const cur = byId(sel);
			const h = hitHandle(cur, p, p.k);
			canvas.style.cursor = h === 'rot' ? 'grab' : h ? 'nwse-resize' : hitLayer(p) ? 'move' : 'default';
			return;
		}
		const d = drag,
			e = d.e;
		d.moved = true;
		guides = [];
		if(d.mode === 'move') {
			let nx = d.x0 + (p.x - d.p0.x),
				ny = d.y0 + (p.y - d.p0.y);
			if(!ev.altKey) {
				// snap the centre and edges to the middle and sides of the canvas
				const b = boxOf(e);
				const snap = 8 / p.k;
				const tryX = [
					[P.w / 2, 0],
					[b.w / 2, b.w / 2],
					[P.w - b.w / 2, P.w - b.w / 2]
				];
				for(const [v, g] of tryX)
					if(Math.abs(nx - v) < snap) {
						nx = v;
						guides.push({ x: v === P.w / 2 ? v : g === b.w / 2 ? 0 : P.w });
						break;
					}
				const tryY = [
					[P.h / 2, 0],
					[b.h / 2, b.h / 2],
					[P.h - b.h / 2, P.h - b.h / 2]
				];
				for(const [v, g] of tryY)
					if(Math.abs(ny - v) < snap) {
						ny = v;
						guides.push({ y: v === P.h / 2 ? v : g === b.h / 2 ? 0 : P.h });
						break;
					}
			}
			e.x = nx;
			e.y = ny;
		} else if(d.mode === 'size') {
			const l = toLocal(e, p);
			if(e.type === 'shape' && !ev.shiftKey) {
				// shapes stretch freely; hold Shift to keep the shape
				e.w = Math.max(4, Math.abs(l.x) * 2);
				e.h = e.kind === 'line' ? e.h : Math.max(4, Math.abs(l.y) * 2);
			} else {
				const k = Math.max(0.02, Math.hypot(l.x, l.y) / d.d0);
				e.w = Math.max(8, d.w0 * k);
				if(e.type === 'text') e.size = Math.max(6, Math.round(d.size0 * k));
				else e.h = Math.max(8, d.h0 * k);
			}
		} else if(d.mode === 'rot') {
			let a = d.rot0 + ((Math.atan2(p.y - e.y, p.x - e.x) - d.a0) * 180) / Math.PI;
			a = ((a + 540) % 360) - 180;
			if(ev.shiftKey) a = Math.round(a / 15) * 15;
			else
				for(const s of [-180, -90, 0, 90, 180])
					if(Math.abs(a - s) < 3) a = s;
			e.rot = Math.round(a * 10) / 10;
		}
		drawNow();
		drawGuides();
	});

	let guides = [];

	function drawGuides() {
		if(!guides.length) return;
		const k = canvas.width / P.w;
		ctx.save();
		ctx.setTransform(k, 0, 0, k, 0, 0);
		ctx.strokeStyle = '#ff2bd6';
		ctx.lineWidth = 1 / k;
		ctx.setLineDash([5 / k, 4 / k]);
		for(const g of guides) {
			ctx.beginPath();
			if(g.x != null) {
				ctx.moveTo(g.x, 0);
				ctx.lineTo(g.x, P.h);
			} else {
				ctx.moveTo(0, g.y);
				ctx.lineTo(P.w, g.y);
			}
			ctx.stroke();
		}
		ctx.restore();
	}

	function endDrag() {
		if(!drag) return;
		const moved = drag.moved;
		drag = null;
		guides = [];
		if(moved) {
			commit();
			renderInspector();
		}
		drawNow();
	}
	canvas.addEventListener('pointerup', endDrag);
	canvas.addEventListener('pointercancel', endDrag);
	canvas.addEventListener('dblclick', (ev) => {
		const e = hitLayer(toProject(ev));
		if(e && e.type === 'text') {
			select(e.id);
			const ta = $('vcInspector').querySelector('textarea');
			if(ta) {
				ta.focus();
				ta.select();
			}
		}
	});

	/* =========================================================
	   Timeline
	   ========================================================= */

	const ICONS = {
		text: 'fa-solid fa-font',
		shape: 'fa-solid fa-shapes',
		image: 'fa-regular fa-image',
		video: 'fa-solid fa-film',
		audio: 'fa-solid fa-music'
	};

	function layerName(e) {
		if(e.type === 'text') return e.text.split('\n')[0].trim() || 'Text';
		return e.name || e.type;
	}

	function renderTimeline() {
		if(!P) return;
		const W = Math.max(P.dur * pps, 200);
		$('vcTlInner').style.width = HEAD_W + W + 60 + 'px';
		// ruler: pick a tick step that leaves room for the labels
		const ruler = $('vcRuler');
		ruler.innerHTML = '';
		ruler.style.width = W + 60 + 'px';
		const steps = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60];
		const step = steps.find((s) => s * pps >= 56) || 60;
		for(let s = 0; s <= P.dur + step; s += step) {
			const tk = document.createElement('span');
			tk.className = 'vc-tick';
			tk.style.left = s * pps + 'px';
			tk.textContent = fmt(s, step >= 1);
			ruler.appendChild(tk);
		}
		const rows = $('vcRows');
		rows.innerHTML = '';
		for(let i = els.length - 1; i >= 0; i--) {
			const e = els[i];
			const row = document.createElement('div');
			row.className = 'vc-tl-row vc-type-' + e.type + (e.hidden ? ' is-off' : '');
			row.dataset.id = e.id;
			const lab = document.createElement('div');
			lab.className = 'vc-tl-label';
			lab.innerHTML = '<i class="' + ICONS[e.type] + '"></i><span></span><button type="button" class="vc-eye" title="' + (e.type === 'audio' ? (e.muted ? 'Unmute' : 'Mute') : e.hidden ? 'Show' : 'Hide') + '"><i class="fa-regular ' + (e.type === 'audio' ? (e.muted ? 'fa-volume-xmark' : 'fa-volume') : e.hidden ? 'fa-eye-slash' : 'fa-eye') + '"></i></button>';
			lab.querySelector('span').textContent = layerName(e);
			lab.addEventListener('click', (ev) => {
				if(ev.target.closest('.vc-eye')) {
					if(e.type === 'audio') e.muted = !e.muted;
					else e.hidden = !e.hidden;
					commit();
					refreshAll();
					renderStill();
					return;
				}
				select(e.id);
			});
			const track = document.createElement('div');
			track.className = 'vc-tl-track';
			track.style.width = W + 'px';
			const bar = document.createElement('div');
			bar.className = 'vc-tl-bar';
			bar.innerHTML = '<span class="vc-h vc-h-l"></span><em></em><span class="vc-h vc-h-r"></span>';
			bar.querySelector('em').textContent = layerName(e);
			bar.addEventListener('pointerdown', (ev) => barDown(ev, e, bar));
			track.addEventListener('pointerdown', (ev) => {
				if(ev.target === track) scrubDown(ev);
			});
			track.appendChild(bar);
			row.append(lab, track);
			rows.appendChild(row);
			placeBar(e, bar);
		}
		if(!els.length) {
			const em = document.createElement('div');
			em.className = 'vc-tl-empty';
			em.textContent = 'Add text, shapes, pictures, clips or music with the buttons above.';
			rows.appendChild(em);
		}
		$('vcEnd').style.left = HEAD_W + P.dur * pps + 'px';
		markSelected();
		updateTime();
	}

	function placeBar(e, bar) {
		bar.style.left = e.start * pps + 'px';
		bar.style.width = Math.max(6, (e.end - e.start) * pps) + 'px';
	}

	function markSelected() {
		document.querySelectorAll('#vcRows .vc-tl-row').forEach((r) => r.classList.toggle('is-sel', r.dataset.id === sel));
	}

	// all the edges the bars can snap to: the playhead, the start, the end and the other layers
	function snapPoints(skip) {
		const pts = [0, P.dur, t];
		for(const o of els)
			if(o !== skip) pts.push(o.start, o.end);
		return pts;
	}

	function snapTime(v, pts) {
		const r = 8 / pps;
		let best = v,
			bd = r;
		for(const p of pts)
			if(Math.abs(p - v) < bd) {
				bd = Math.abs(p - v);
				best = p;
			}
		return best;
	}

	function barDown(ev, e, bar) {
		if(ev.button !== 0) return;
		ev.preventDefault();
		ev.stopPropagation();
		if(playing) pause();
		if(sel !== e.id) select(e.id);
		const mode = ev.target.classList.contains('vc-h-l') ? 'l' : ev.target.classList.contains('vc-h-r') ? 'r' : 'move';
		const x0 = ev.clientX,
			s0 = e.start,
			e0 = e.end,
			in0 = e.in || 0;
		const m = e.mediaId ? media.get(e.mediaId) : null;
		const maxLen = m && m.dur && isFinite(m.dur) && !e.loop ? m.dur - in0 : Infinity;
		const pts = snapPoints(e);
		let moved = false;
		bar.setPointerCapture(ev.pointerId);
		const move = (mv) => {
			const dt = (mv.clientX - x0) / pps;
			if(Math.abs(mv.clientX - x0) > 2) moved = true;
			if(mode === 'move') {
				const len = e0 - s0;
				let ns = clamp(s0 + dt, 0, P.dur - len);
				const se = snapTime(ns, pts),
					ee = snapTime(ns + len, pts);
				if(se !== ns) ns = se;
				else if(ee !== ns + len) ns = ee - len;
				e.start = clamp(ns, 0, Math.max(0, P.dur - len));
				e.end = e.start + len;
			} else if(mode === 'l') {
				let ns = snapTime(clamp(s0 + dt, 0, e0 - 0.1), pts);
				if(m && m.kind !== 'image') {
					// trimming the start of a clip skips that part of it
					ns = Math.max(ns, s0 - in0);
					e.in = Math.max(0, in0 + (ns - s0));
				}
				e.start = clamp(ns, 0, e0 - 0.1);
			} else {
				let ne = snapTime(clamp(e0 + dt, s0 + 0.1, P.dur), pts);
				if(m && m.kind !== 'image') ne = Math.min(ne, e.start + (m.dur - (e.in || 0)) + (e.loop ? Infinity : 0));
				e.end = clamp(ne, e.start + 0.1, P.dur);
			}
			placeBar(e, bar);
			if(mode !== 'move' || moved) renderStill();
		};
		const up = () => {
			bar.removeEventListener('pointermove', move);
			bar.removeEventListener('pointerup', up);
			bar.removeEventListener('pointercancel', up);
			if(moved) {
				commit();
				renderInspector();
				renderStill();
			} else if(mode === 'move') seek(timeAt(ev));
		};
		bar.addEventListener('pointermove', move);
		bar.addEventListener('pointerup', up);
		bar.addEventListener('pointercancel', up);
	}

	function timeAt(ev) {
		const r = $('vcTlInner').getBoundingClientRect();
		return clamp((ev.clientX - r.left - HEAD_W) / pps, 0, P.dur);
	}

	function scrubDown(ev) {
		if(ev.button !== 0) return;
		ev.preventDefault();
		const tgt = ev.currentTarget;
		const wasPlaying = playing;
		if(playing) pause();
		seek(timeAt(ev));
		tgt.setPointerCapture(ev.pointerId);
		const move = (mv) => seek(timeAt(mv));
		const up = () => {
			tgt.removeEventListener('pointermove', move);
			tgt.removeEventListener('pointerup', up);
			if(wasPlaying) play();
		};
		tgt.addEventListener('pointermove', move);
		tgt.addEventListener('pointerup', up);
	}

	$('vcRuler').addEventListener('pointerdown', scrubDown);

	// drag the end marker to make the video longer or shorter
	$('vcEnd').addEventListener('pointerdown', (ev) => {
		ev.preventDefault();
		if(playing) pause();
		const el = $('vcEnd');
		el.setPointerCapture(ev.pointerId);
		const old = P.dur;
		const move = (mv) => {
			const v = Math.round(clamp(timeAt2(mv), 1, 600) * 10) / 10;
			setDuration(v, old);
		};
		const up = () => {
			el.removeEventListener('pointermove', move);
			el.removeEventListener('pointerup', up);
			commit();
			refreshAll();
			renderStill();
		};
		el.addEventListener('pointermove', move);
		el.addEventListener('pointerup', up);
	});

	function timeAt2(ev) {
		const r = $('vcTlInner').getBoundingClientRect();
		return (ev.clientX - r.left - HEAD_W) / pps;
	}

	function setDuration(v, old) {
		// layers that ran to the end keep running to the new end
		old = old == null ? P.dur : old;
		P.dur = clamp(v, 1, 600);
		for(const e of els) {
			if(Math.abs(e.end - old) < 0.02 || e.end > P.dur) {
				const m = e.mediaId ? media.get(e.mediaId) : null;
				let end = P.dur;
				if(m && m.kind !== 'image' && !e.loop) end = Math.min(end, e.start + (m.dur - (e.in || 0)));
				e.end = end;
			}
			if(e.start > P.dur - 0.1) e.start = Math.max(0, P.dur - 0.5);
			if(e.end <= e.start) e.end = Math.min(P.dur, e.start + 0.5);
		}
		if(t > P.dur) t = P.dur;
		renderTimeline();
	}

	$('vcZoom').addEventListener('input', () => {
		const tl = $('vcTimeline');
		const mid = (tl.scrollLeft + tl.clientWidth / 2 - HEAD_W) / pps;
		pps = +$('vcZoom').value;
		renderTimeline();
		tl.scrollLeft = mid * pps + HEAD_W - tl.clientWidth / 2;
	});

	function fitZoom() {
		const w = $('vcTimeline').clientWidth - HEAD_W - 70;
		pps = clamp(Math.floor(w / P.dur), 10, 300);
		$('vcZoom').value = pps;
	}

	/* =========================================================
	   Inspector
	   ========================================================= */

	const insp = $('vcInspector');

	function field(label, input, hint) {
		const w = document.createElement('div');
		w.className = 've-field';
		const l = document.createElement('label');
		l.textContent = label;
		w.appendChild(l);
		w.appendChild(input);
		if(hint) {
			const h = document.createElement('small');
			h.textContent = hint;
			w.appendChild(h);
		}
		return w;
	}

	function row2(a, b) {
		const r = document.createElement('div');
		r.className = 've-row2';
		r.append(a, b);
		return r;
	}

	// changes while dragging a control only redraw; letting go saves a step for undo
	function rangeInput(min, max, step, value, unit, onInput, show) {
		const w = document.createElement('div');
		w.className = 've-range';
		const r = document.createElement('input');
		r.type = 'range';
		r.min = min;
		r.max = max;
		r.step = step;
		r.value = value;
		const o = document.createElement('output');
		const txt = () => (o.textContent = show ? show(+r.value) : (+r.value).toFixed(step < 1 ? (step < 0.1 ? 2 : 1) : 0) + unit);
		txt();
		r.addEventListener('input', () => {
			txt();
			onInput(+r.value);
			renderStill();
		});
		r.addEventListener('change', () => {
			commit();
			renderTimeline();
		});
		w.append(r, o);
		return w;
	}

	function numInput(value, min, max, step, onChange, dec) {
		const n = document.createElement('input');
		n.type = 'number';
		n.className = 've-num';
		n.min = min;
		n.max = max;
		n.step = step;
		n.value = (+value).toFixed(dec == null ? (step < 1 ? 2 : 0) : dec);
		n.addEventListener('change', () => {
			const v = parseFloat(n.value);
			if(isFinite(v)) onChange(clamp(v, min, max));
			commit();
			refreshAll();
			renderStill();
		});
		return n;
	}

	function selectInput(options, value, onChange) {
		const s = document.createElement('select');
		s.className = 'form-select ve-select';
		for(const [v, label] of options) {
			const o = document.createElement('option');
			o.value = v;
			o.textContent = label;
			if(String(v) === String(value)) o.selected = true;
			s.appendChild(o);
		}
		s.addEventListener('change', () => {
			onChange(s.value);
			commit();
			refreshAll();
			renderStill();
		});
		return s;
	}

	function colorInput(value, onInput) {
		const w = document.createElement('div');
		w.className = 'vc-color';
		const c = document.createElement('input');
		c.type = 'color';
		c.value = value;
		const tx = document.createElement('input');
		tx.type = 'text';
		tx.className = 've-num';
		tx.value = value;
		tx.maxLength = 7;
		c.addEventListener('input', () => {
			tx.value = c.value;
			onInput(c.value);
			renderStill();
		});
		c.addEventListener('change', commit);
		tx.addEventListener('change', () => {
			let v = tx.value.trim();
			if(!v.startsWith('#')) v = '#' + v;
			if(/^#[0-9a-f]{3}$/i.test(v)) v = '#' + v[1] + v[1] + v[2] + v[2] + v[3] + v[3];
			if(/^#[0-9a-f]{6}$/i.test(v)) {
				c.value = v.toLowerCase();
				tx.value = c.value;
				onInput(c.value);
				commit();
				renderStill();
			} else tx.value = c.value;
		});
		w.append(c, tx);
		return w;
	}

	function check(label, value, onChange) {
		const l = document.createElement('label');
		l.className = 'bm-check vc-check';
		const c = document.createElement('input');
		c.type = 'checkbox';
		c.checked = value;
		c.addEventListener('change', () => {
			onChange(c.checked);
			commit();
			refreshAll();
			renderStill();
		});
		l.append(c, document.createTextNode(' ' + label));
		return l;
	}

	function seg(options, value, onChange) {
		// a row of small toggle buttons
		const w = document.createElement('div');
		w.className = 'vc-seg';
		for(const [v, html, title] of options) {
			const b = document.createElement('button');
			b.type = 'button';
			b.innerHTML = html;
			if(title) b.title = title;
			if(String(v) === String(value)) b.classList.add('active');
			b.addEventListener('click', () => {
				w.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b));
				onChange(v);
				commit();
				renderTimeline();
				renderStill();
			});
			w.appendChild(b);
		}
		return w;
	}

	function btnRow(list) {
		const w = document.createElement('div');
		w.className = 'vc-btnrow';
		for(const [html, title, fn] of list) {
			const b = document.createElement('button');
			b.type = 'button';
			b.className = 'btn btn-secondary-outlined btn-sm';
			b.innerHTML = html;
			b.title = title;
			b.addEventListener('click', () => {
				fn();
				commit();
				refreshAll();
				renderStill();
			});
			w.appendChild(b);
		}
		return w;
	}

	function head(icon, title, sub) {
		const h = document.createElement('div');
		h.className = 've-insp-head';
		h.innerHTML = '<i class="' + icon + '"></i><div><strong></strong><small></small></div>';
		h.querySelector('strong').textContent = title;
		h.querySelector('small').textContent = sub;
		return h;
	}

	function section(title) {
		const s = document.createElement('div');
		s.className = 've-insp-sec';
		s.textContent = title;
		return s;
	}

	function renderInspector() {
		insp.innerHTML = '';
		const e = byId(sel);
		if(!P) return;
		if(!e) return projectInspector();
		const add = (x) => insp.appendChild(x);
		const kind = { text: 'Text', shape: 'Shape', image: 'Picture', video: 'Video clip', audio: 'Music / sound' }[e.type];
		add(head(ICONS[e.type], layerName(e), kind + ' · ' + fmt(e.start) + ' – ' + fmt(e.end)));

		if(e.type === 'text') {
			add(section('Text'));
			const ta = document.createElement('textarea');
			ta.className = 've-textarea';
			ta.rows = 3;
			ta.value = e.text;
			ta.addEventListener('input', () => {
				e.text = ta.value;
				insp.querySelector('.ve-insp-head strong').textContent = layerName(e);
				const rowEl = document.querySelector('#vcRows .vc-tl-row[data-id="' + e.id + '"]');
				if(rowEl) {
					rowEl.querySelector('.vc-tl-label span').textContent = layerName(e);
					rowEl.querySelector('.vc-tl-bar em').textContent = layerName(e);
				}
				drawNow();
			});
			ta.addEventListener('change', commit);
			add(ta);
			add(field('Font', selectInput(FONTS.map((f) => [f[0], f[0]]), e.font, (v) => {
				e.font = v;
				ensureFont(v, e.bold, e.italic);
			})));
			add(row2(
				field('Size (px)', numInput(e.size, 6, 2000, 1, (v) => (e.size = v))),
				field('Colour', colorInput(e.color, (v) => (e.color = v)))
			));
			// bold, italic and alignment in one row
			const tg = document.createElement('div');
			tg.className = 'vc-seg vc-seg-toggle';
			const tbtn = (html, title, on, fn) => {
				const x = document.createElement('button');
				x.type = 'button';
				x.innerHTML = html;
				x.title = title;
				x.classList.toggle('active', on);
				x.addEventListener('click', () => {
					fn();
					commit();
					renderTimeline();
					renderStill();
					renderInspector();
				});
				tg.appendChild(x);
			};
			tbtn('<i class="fa-solid fa-bold"></i>', 'Bold', e.bold, () => {
				e.bold = !e.bold;
				ensureFont(e.font, e.bold, e.italic);
			});
			tbtn('<i class="fa-solid fa-italic"></i>', 'Italic', e.italic, () => {
				e.italic = !e.italic;
				ensureFont(e.font, e.bold, e.italic);
			});
			tg.appendChild(document.createElement('span')).className = 'vc-seg-gap';
			[['left', 'Align left'], ['center', 'Centre'], ['right', 'Align right']].forEach(([v, title]) =>
				tbtn('<i class="fa-solid fa-align-' + v + '"></i>', title, e.align === v, () => (e.align = v)));
			add(tg);
			add(field('Style', selectInput([
				['none', 'Plain'],
				['shadow', 'Soft shadow'],
				['outline', 'Outline'],
				['box', 'Box behind text']
			], e.style, (v) => (e.style = v))));
			if(e.style === 'box' || e.style === 'outline') add(field(e.style === 'box' ? 'Box colour' : 'Outline colour', colorInput(e.boxColor, (v) => (e.boxColor = v))));
			add(row2(
				field('Line height', rangeInput(0.8, 2.5, 0.05, e.lineH, '', (v) => (e.lineH = v))),
				field('Letter spacing', rangeInput(-10, 40, 1, e.spacing, '', (v) => (e.spacing = v)))
			));
		} else if(e.type === 'shape') {
			add(section('Shape'));
			add(field('Fill colour', colorInput(e.fill, (v) => (e.fill = v))));
			if(e.kind !== 'line') {
				add(row2(
					field('Border colour', colorInput(e.stroke, (v) => (e.stroke = v))),
					field('Border (px)', numInput(e.strokeW, 0, 200, 1, (v) => (e.strokeW = v)))
				));
			}
			if(e.kind === 'rect' || e.kind === 'round') add(field('Rounded corners', rangeInput(0, 50, 1, e.radius, '%', (v) => (e.radius = v))));
		} else if(e.type === 'image' || e.type === 'video') {
			const m = media.get(e.mediaId);
			add(section(e.type === 'image' ? 'Picture' : 'Clip'));
			if(m) {
				const n = document.createElement('small');
				n.className = 've-note';
				n.textContent = m.w + ' × ' + m.h + (e.type === 'video' ? ' · ' + fmt(m.dur) : '');
				add(n);
			}
			add(row2(
				field('Fit', selectInput([
					['cover', 'Fill the box'],
					['contain', 'Show all']
				], e.fit, (v) => (e.fit = v))),
				field('Rounded corners', rangeInput(0, 50, 1, e.radius, '%', (v) => (e.radius = v)))
			));
			add(btnRow([
				['<i class="fa-solid fa-expand me-2"></i>Fill canvas', 'Make it cover the whole video', () => {
					e.x = P.w / 2;
					e.y = P.h / 2;
					e.rot = 0;
					const k = Math.max(P.w / m.w, P.h / m.h);
					e.w = P.w;
					e.h = P.h;
					e.fit = 'cover';
					void k;
				}],
				['<i class="fa-solid fa-arrows-left-right-to-line me-2"></i>Original shape', 'Use the picture\'s own proportions', () => {
					e.h = (e.w * m.h) / m.w;
				}]
			]));
			if(e.type === 'video') {
				add(section('Clip sound and timing'));
				add(field('Start the clip at (s)', numInput(e.in, 0, Math.max(0, m.dur - 0.1), 0.1, (v) => (e.in = v), 2), 'Skips the beginning of the clip.'));
				add(field('Volume', rangeInput(0, 100, 1, e.volume * 100, '%', (v) => (e.volume = v / 100))));
				add(check('Mute this clip', e.muted, (v) => (e.muted = v)));
				add(check('Loop the clip', e.loop, (v) => (e.loop = v)));
			}
		} else if(e.type === 'audio') {
			const m = media.get(e.mediaId);
			add(section('Sound'));
			if(m) {
				const n = document.createElement('small');
				n.className = 've-note';
				n.textContent = m.file.name + ' · ' + fmt(m.dur);
				add(n);
			}
			add(field('Volume', rangeInput(0, 100, 1, e.volume * 100, '%', (v) => (e.volume = v / 100))));
			add(field('Start the music at (s)', numInput(e.in, 0, Math.max(0, m ? m.dur - 0.1 : 0), 0.1, (v) => (e.in = v), 2), 'Skips the beginning of the song.'));
			add(row2(
				field('Fade in (s)', numInput(e.fadeIn, 0, 20, 0.1, (v) => (e.fadeIn = v), 1)),
				field('Fade out (s)', numInput(e.fadeOut, 0, 20, 0.1, (v) => (e.fadeOut = v), 1))
			));
			add(check('Loop to fill the time', e.loop, (v) => {
				e.loop = v;
				if(v) e.end = P.dur;
				else if(m) e.end = Math.min(e.end, e.start + m.dur - e.in);
			}));
			add(check('Mute', e.muted, (v) => (e.muted = v)));
		}

		if(e.type !== 'audio') {
			add(section('Position and size'));
			const b = boxOf(e);
			add(row2(
				field('X (centre)', numInput(e.x, -P.w * 2, P.w * 3, 1, (v) => (e.x = v))),
				field('Y (centre)', numInput(e.y, -P.h * 2, P.h * 3, 1, (v) => (e.y = v)))
			));
			if(e.type === 'text') add(field('Box width', numInput(e.w, 20, P.w * 3, 1, (v) => (e.w = v)), 'Long lines wrap inside this width.'));
			else add(row2(
				field('Width', numInput(e.w, 2, P.w * 4, 1, (v) => (e.w = v))),
				field('Height', numInput(b.h, 2, P.h * 4, 1, (v) => (e.h = v)))
			));
			add(row2(
				field('Rotate', rangeInput(-180, 180, 1, e.rot, '°', (v) => (e.rot = v))),
				field('Opacity', rangeInput(0, 100, 1, e.opacity * 100, '%', (v) => (e.opacity = v / 100)))
			));
			add(btnRow([
				['<i class="fa-solid fa-arrows-left-right"></i>', 'Centre left to right', () => (e.x = P.w / 2)],
				['<i class="fa-solid fa-arrows-up-down"></i>', 'Centre top to bottom', () => (e.y = P.h / 2)],
				['<i class="fa-solid fa-arrow-up-to-line"></i>', 'Move to the top', () => (e.y = b.h / 2 + P.h * 0.06)],
				['<i class="fa-solid fa-arrow-down-to-line"></i>', 'Move to the bottom', () => (e.y = P.h - b.h / 2 - P.h * 0.06)],
				['<i class="fa-solid fa-rotate"></i>', 'Reset rotation', () => (e.rot = 0)]
			]));
		}

		add(section('Timing'));
		add(row2(
			field('Appears at (s)', numInput(e.start, 0, P.dur - 0.1, 0.1, (v) => {
				const len = e.end - e.start;
				e.start = v;
				e.end = Math.min(P.dur, v + len);
			}, 2)),
			field('Disappears at (s)', numInput(e.end, 0.1, P.dur, 0.1, (v) => (e.end = Math.max(v, e.start + 0.1)), 2))
		));
		add(btnRow([
			['<i class="fa-solid fa-left-to-line me-1"></i>From start', 'Show from the beginning', () => (e.start = 0)],
			['Playhead<i class="fa-solid fa-right-to-line ms-1"></i>', 'Start at the playhead', () => {
				if(t < e.end - 0.1) e.start = t;
			}],
			['To end<i class="fa-solid fa-right-to-line ms-1"></i>', 'Show until the end', () => (e.end = P.dur)]
		]));

		if(e.type !== 'audio') {
			add(section('Animation'));
			add(row2(
				field('In', selectInput(ANIMS, e.animIn, (v) => (e.animIn = v))),
				field('Out', selectInput(ANIMS.filter((a) => a[0] !== 'type'), e.animOut, (v) => (e.animOut = v)))
			));
			add(field('Animation length', rangeInput(0.1, 3, 0.1, e.animDur, ' s', (v) => (e.animDur = v))));
			add(btnRow([
				['<i class="fa-solid fa-play me-2"></i>Preview', 'Play this layer\'s animation', () => {
					t = e.start;
					setTimeout(play, 0);
				}]
			]));
		}
	}

	function projectInspector() {
		const add = (x) => insp.appendChild(x);
		const ty = TYPES.find((x) => x.id === P.typeId);
		add(head('fa-solid fa-clapperboard', P.name, (ty ? ty.name + ' · ' : '') + P.w + ' × ' + P.h));
		const n = document.createElement('div');
		n.className = 've-insp-empty vc-insp-hint';
		n.textContent = 'Click something on the video or on the timeline to change it. These settings are for the whole video.';
		add(n);
		add(section('Video'));
		const name = document.createElement('input');
		name.type = 'text';
		name.className = 've-num';
		name.value = P.name;
		name.addEventListener('change', () => {
			P.name = name.value.trim() || 'My video';
			commit();
			renderInspector();
		});
		add(field('Name', name));
		add(row2(
			field('Length (s)', numInput(P.dur, 1, 600, 0.5, (v) => setDuration(v), 1)),
			field('Frame rate', selectInput([
				[24, '24 fps'],
				[25, '25 fps'],
				[30, '30 fps'],
				[60, '60 fps']
			], P.fps, (v) => {
				P.fps = +v;
				sizeStage();
			}))
		));
		add(section('Background'));
		add(seg([
			['color', 'Colour'],
			['gradient', 'Gradient'],
			['transparent', 'Transparent']
		], P.bg.type, (v) => {
			P.bg.type = v;
			if(v === 'gradient' && P.bg.c1 === P.bg.c2) P.bg.c2 = '#3b4051';
			sizeStage();
			renderInspector();
		}));
		if(P.bg.type === 'color') add(field('Colour', colorInput(P.bg.c1, (v) => (P.bg.c1 = v))));
		else if(P.bg.type === 'gradient') {
			add(row2(
				field('From', colorInput(P.bg.c1, (v) => (P.bg.c1 = v))),
				field('To', colorInput(P.bg.c2, (v) => (P.bg.c2 = v)))
			));
			add(field('Direction', selectInput([
				[180, 'Top to bottom'],
				[90, 'Left to right'],
				[135, 'Diagonal'],
				['radial', 'From the centre']
			], P.bg.angle, (v) => (P.bg.angle = v))));
		} else {
			const s = document.createElement('small');
			s.className = 've-note';
			s.textContent = 'The squares show the see-through part. Export as WebM, MOV or PNG frames to keep it transparent.';
			add(s);
		}
		add(section('Size'));
		add(btnRow([
			['<i class="fa-solid fa-sliders me-2"></i>Change type, size or resolution', 'Open the video settings', () => $('vcSettingsBtn').click()]
		]));
	}

	/* =========================================================
	   Layer actions
	   ========================================================= */

	function clone(e) {
		const c = JSON.parse(JSON.stringify(e));
		c.id = newId(e.type[0]);
		return c;
	}

	function splitSel() {
		const e = byId(sel);
		if(!e || t <= e.start + 0.05 || t >= e.end - 0.05) return;
		const b = clone(e);
		if(e.type === 'video' || e.type === 'audio') b.in = (e.in || 0) + (t - e.start);
		b.start = t;
		e.end = t;
		// the two halves join without a fade between them
		e.animOut = 'none';
		b.animIn = 'none';
		if(e.type === 'audio') {
			e.fadeOut = 0;
			b.fadeIn = 0;
		}
		els.splice(els.indexOf(e) + 1, 0, b);
		select(b.id);
		commit();
		refreshAll();
		renderStill();
	}

	function dupSel() {
		const e = byId(sel);
		if(!e) return;
		const c = clone(e);
		if(c.type !== 'audio') {
			const s = Math.min(P.w, P.h) * 0.03;
			c.x += s;
			c.y += s;
		}
		els.splice(els.indexOf(e) + 1, 0, c);
		select(c.id);
		commit();
		refreshAll();
		renderStill();
	}

	function delSel() {
		const e = byId(sel);
		if(!e) return;
		const i = els.indexOf(e);
		els.splice(i, 1);
		const el = live.get(e.id);
		if(el) {
			el.pause();
			live.delete(e.id);
		}
		sel = null;
		commit();
		refreshAll();
		renderStill();
	}

	function moveSel(d) {
		const e = byId(sel);
		if(!e) return;
		const i = els.indexOf(e),
			j = clamp(i + d, 0, els.length - 1);
		if(i === j) return;
		els.splice(i, 1);
		els.splice(j, 0, e);
		commit();
		refreshAll();
		renderStill();
	}

	function updateButtons() {
		const e = byId(sel);
		$('vcSplit').disabled = !e || t <= e.start + 0.05 || t >= e.end - 0.05;
		$('vcDup').disabled = $('vcDel').disabled = !e;
		$('vcUp').disabled = !e || els.indexOf(e) === els.length - 1;
		$('vcDown').disabled = !e || els.indexOf(e) === 0;
		$('vcUndo').disabled = !history.length;
		$('vcRedo').disabled = !future.length;
	}

	function refreshAll() {
		renderTimeline();
		renderInspector();
		updateButtons();
	}

	/* =========================================================
	   Undo and redo
	   ========================================================= */

	const history = [],
		future = [];
	let lastSnap = '';

	function snapshot() {
		return JSON.stringify({ P, els, sel });
	}

	function commit() {
		const s = snapshot();
		const same = lastSnap && JSON.stringify(JSON.parse(lastSnap).els) === JSON.stringify(els) && JSON.stringify(JSON.parse(lastSnap).P) === JSON.stringify(P);
		if(same) {
			lastSnap = s;
			return;
		}
		if(lastSnap) {
			history.push(lastSnap);
			if(history.length > 80) history.shift();
		}
		future.length = 0;
		lastSnap = s;
		updateButtons();
	}

	function restore(s) {
		const o = JSON.parse(s);
		const sizeChanged = !P || o.P.w !== P.w || o.P.h !== P.h;
		P = o.P;
		els = o.els;
		sel = byId(o.sel) ? o.sel : null;
		lastSnap = s;
		if(sizeChanged) sizeStage();
		else sizeStage();
		if(t > P.dur) t = P.dur;
		refreshAll();
		renderStill();
	}

	function undo() {
		if(!history.length) return;
		if(playing) pause();
		future.push(lastSnap);
		restore(history.pop());
	}

	function redo() {
		if(!future.length) return;
		if(playing) pause();
		history.push(lastSnap);
		restore(future.pop());
	}

	/* =========================================================
	   Buttons and keys
	   ========================================================= */

	$('vcAddText').addEventListener('click', addText);
	$('vcAddShape').addEventListener('click', (ev) => {
		ev.stopPropagation();
		$('vcShapeMenu').classList.toggle('is-hidden');
	});
	$('vcShapeMenu').addEventListener('click', (ev) => {
		const b = ev.target.closest('[data-shape]');
		if(!b) return;
		$('vcShapeMenu').classList.add('is-hidden');
		addShape(b.dataset.shape);
	});
	document.addEventListener('click', (ev) => {
		if(!ev.target.closest('#vcShapeMenu') && !ev.target.closest('#vcAddShape')) $('vcShapeMenu').classList.add('is-hidden');
	});
	$('vcAddImage').addEventListener('click', () => $('vcImageInput').click());
	$('vcAddVideo').addEventListener('click', () => $('vcVideoInput').click());
	$('vcAddAudio').addEventListener('click', () => $('vcAudioInput').click());
	[
		['vcImageInput', 'image'],
		['vcVideoInput', 'video'],
		['vcAudioInput', 'audio']
	].forEach(([id, kind]) => {
		$(id).addEventListener('change', async () => {
			await addFiles($(id).files, kind);
			$(id).value = '';
		});
	});

	// drop files straight onto the preview
	['dragenter', 'dragover'].forEach((n) => $('vcScreen').addEventListener(n, (ev) => {
		ev.preventDefault();
		$('vcScreen').classList.add('is-drop');
	}));
	['dragleave', 'drop'].forEach((n) => $('vcScreen').addEventListener(n, (ev) => {
		ev.preventDefault();
		$('vcScreen').classList.remove('is-drop');
	}));
	$('vcScreen').addEventListener('drop', async (ev) => {
		const fs = Array.from(ev.dataTransfer.files || []);
		const img = fs.filter((f) => f.type.startsWith('image/')),
			vid = fs.filter((f) => f.type.startsWith('video/')),
			aud = fs.filter((f) => f.type.startsWith('audio/'));
		if(img.length) await addFiles(img, 'image');
		if(vid.length) await addFiles(vid, 'video');
		if(aud.length) await addFiles(aud, 'audio');
	});

	$('vcUndo').addEventListener('click', undo);
	$('vcRedo').addEventListener('click', redo);
	$('vcSplit').addEventListener('click', splitSel);
	$('vcDup').addEventListener('click', dupSel);
	$('vcDel').addEventListener('click', delSel);
	$('vcUp').addEventListener('click', () => moveSel(1));
	$('vcDown').addEventListener('click', () => moveSel(-1));
	$('vcPlay').addEventListener('click', () => (playing ? pause() : play()));
	$('vcStart').addEventListener('click', () => {
		if(playing) pause();
		seek(0);
		$('vcTimeline').scrollLeft = 0;
	});
	$('vcSeek').addEventListener('input', () => seek(+$('vcSeek').value));

	document.addEventListener('keydown', (ev) => {
		if(!P || $('vcEditor').classList.contains('is-hidden') || !$('vcExport').classList.contains('is-hidden')) return;
		const tag = (ev.target.tagName || '').toLowerCase();
		if(tag === 'input' || tag === 'textarea' || tag === 'select' || ev.target.isContentEditable) return;
		const mod = ev.ctrlKey || ev.metaKey;
		const k = ev.key.toLowerCase();
		if(mod && k === 'z') {
			ev.preventDefault();
			ev.shiftKey ? redo() : undo();
		} else if(mod && k === 'y') {
			ev.preventDefault();
			redo();
		} else if(mod && k === 'd') {
			ev.preventDefault();
			dupSel();
		} else if(ev.key === ' ') {
			ev.preventDefault();
			playing ? pause() : play();
		} else if(ev.key === 'Delete' || ev.key === 'Backspace') {
			if(sel) {
				ev.preventDefault();
				delSel();
			}
		} else if(k === 's' && !mod) {
			splitSel();
		} else if(k === 'escape') {
			select(null);
		} else if(ev.key.startsWith('Arrow')) {
			const e = byId(sel);
			if(!e || e.type === 'audio') {
				if(ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
					ev.preventDefault();
					seek(t + (ev.key === 'ArrowLeft' ? -1 : 1) / P.fps * (ev.shiftKey ? 10 : 1));
				}
				return;
			}
			ev.preventDefault();
			const s = ev.shiftKey ? 10 : 1;
			if(ev.key === 'ArrowLeft') e.x -= s;
			if(ev.key === 'ArrowRight') e.x += s;
			if(ev.key === 'ArrowUp') e.y -= s;
			if(ev.key === 'ArrowDown') e.y += s;
			drawNow();
			clearTimeout(nudgeTimer);
			nudgeTimer = setTimeout(() => {
				commit();
				renderInspector();
			}, 400);
		}
	});
	let nudgeTimer = 0;

	window.addEventListener('resize', () => {
		if(P && !$('vcEditor').classList.contains('is-hidden')) drawNow();
	});

	/* =========================================================
	   Export
	   ========================================================= */

	const FORMATS = {
		mp4: { icon: 'fa-solid fa-file-video', name: 'MP4 video', ext: 'mp4', note: 'H.264 with sound. Plays everywhere and uploads to every app.' },
		mp4flat: { icon: 'fa-solid fa-file-video', name: 'MP4 video (no transparency)', ext: 'mp4', note: 'The see-through parts become black. Plays everywhere.' },
		webm: { icon: 'fa-solid fa-layer-group', name: 'WebM with transparency', ext: 'webm', note: 'VP8 with an alpha channel and sound. For websites, OBS, Chrome, Premiere (with the WebM plug-in) and CapCut on desktop.' },
		mov: { icon: 'fa-solid fa-layer-group', name: 'MOV (ProRes 4444) with transparency', ext: 'mov', note: 'For Final Cut, Premiere, DaVinci Resolve and After Effects. Large files.' },
		gif: { icon: 'fa-regular fa-images', name: 'Animated GIF', ext: 'gif', note: 'No sound, up to 640 px and 15 fps, for chats and websites.' },
		png: { icon: 'fa-regular fa-file-zipper', name: 'PNG frames (ZIP)', ext: 'zip', note: 'One picture per frame, for any editor or animation tool.' }
	};
	let chosenFormat = null;

	function formatList() {
		return P.bg.type === 'transparent' ? ['webm', 'mov', 'png', 'gif', 'mp4flat'] : ['mp4', 'gif', 'png'];
	}

	function openExport() {
		if(!P) return;
		if(playing) pause();
		clearError();
		const list = formatList();
		if(!list.includes(chosenFormat)) chosenFormat = list[0];
		const box = $('vcFormats');
		box.innerHTML = '';
		for(const id of list) {
			const f = FORMATS[id];
			const b = document.createElement('button');
			b.type = 'button';
			b.className = 'vc-format' + (id === chosenFormat ? ' active' : '');
			b.dataset.f = id;
			b.innerHTML = '<i class="' + f.icon + '"></i><div><strong></strong><small></small></div>';
			b.querySelector('strong').textContent = f.name;
			b.querySelector('small').textContent = f.note;
			b.addEventListener('click', () => {
				chosenFormat = id;
				box.querySelectorAll('.vc-format').forEach((x) => x.classList.toggle('active', x === b));
			});
			box.appendChild(b);
		}
		const info = document.createElement('p');
		info.className = 've-note vc-exp-info';
		info.textContent = P.w + ' × ' + P.h + ' · ' + P.fps + ' fps · ' + fmt(P.dur) + ' · ' + Math.round(P.dur * P.fps) + ' frames';
		box.appendChild(info);
		$('vcExpTitle').textContent = 'Export your video';
		$('vcExpChoose').classList.remove('is-hidden');
		$('vcExpRun').classList.add('is-hidden');
		$('vcExport').classList.remove('is-hidden');
	}

	$('vcExportBtn').addEventListener('click', openExport);
	$('vcExpClose').addEventListener('click', () => $('vcExport').classList.add('is-hidden'));
	$('vcExpGo').addEventListener('click', () => runExport(chosenFormat));

	let exporting = false,
		cancelled = false,
		lastUrl = null;

	function expProgress(p, text) {
		if(p != null) $('vcExpBar').style.width = Math.round(clamp(p, 0, 1) * 100) + '%';
		if(text) $('vcExpText').textContent = text;
	}

	$('vcExpCancel').addEventListener('click', () => {
		if(exporting) {
			cancelled = true;
			if(ff && ffBusy) {
				// stopping ffmpeg means starting it again next time
				try {
					ff.terminate();
				} catch (e) {}
				ff = null;
			}
		} else {
			$('vcExport').classList.add('is-hidden');
			$('vcExpVideo').pause();
		}
	});

	function fileBase() {
		return (P.name || 'video').replace(/[\\/:*?"<>|]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'video';
	}

	async function runExport(fmtId) {
		$('vcExpChoose').classList.add('is-hidden');
		$('vcExpRun').classList.remove('is-hidden');
		$('vcExpVideo').classList.add('is-hidden');
		$('vcExpImg').classList.add('is-hidden');
		$('vcExpDownload').classList.add('is-hidden');
		$('vcExpCancel').textContent = 'Cancel';
		$('vcExpTitle').textContent = 'Exporting ' + FORMATS[fmtId].name;
		expProgress(0, 'Getting ready…');
		exporting = true;
		cancelled = false;
		try {
			await prepareFonts();
			let out;
			if(fmtId === 'mp4' || fmtId === 'mp4flat') out = await exportMp4();
			else if(fmtId === 'png') out = await exportPngZip();
			else out = await exportFfmpeg(fmtId);
			if(cancelled) throw new Error('cancel');
			finishExport(out.blob, out.name, out.info, fmtId);
		} catch (e) {
			if(String(e && e.message) === 'cancel' || cancelled) {
				$('vcExport').classList.add('is-hidden');
			} else {
				console.error(e);
				$('vcExport').classList.add('is-hidden');
				showError('The export stopped: ' + ((e && e.message) || e) + ' Try a lower resolution, frame rate or a shorter video.');
			}
		}
		exporting = false;
		renderStill();
	}

	function finishExport(blob, name, info, fmtId) {
		if(lastUrl) URL.revokeObjectURL(lastUrl);
		lastUrl = URL.createObjectURL(blob);
		const dl = $('vcExpDownload');
		dl.href = lastUrl;
		dl.download = name;
		dl.classList.remove('is-hidden');
		if(fmtId === 'gif') {
			$('vcExpImg').src = lastUrl;
			$('vcExpImg').classList.remove('is-hidden');
		} else if(fmtId !== 'png' && fmtId !== 'mov') {
			$('vcExpVideo').src = lastUrl;
			$('vcExpVideo').classList.toggle('vc-checker', P.bg.type === 'transparent');
			$('vcExpVideo').classList.remove('is-hidden');
		}
		$('vcExpTitle').textContent = 'Your video is ready';
		$('vcExpCancel').textContent = 'Close';
		expProgress(1, name + ' · ' + info + ' · ' + (blob.size / 1048576).toFixed(1) + ' MB');
	}

	// make sure every font is loaded before drawing frames
	async function prepareFonts() {
		const jobs = els.filter((e) => e.type === 'text').map((e) => ensureFont(e.font, e.bold, e.italic));
		await Promise.race([Promise.all(jobs), new Promise((r) => setTimeout(r, 5000))]);
	}

	// draws frame f of the video into g
	async function frameAt(g, f, fps, flat) {
		const time = Math.min(f / fps, P.dur - 0.0001);
		await seekAll(time, 4000);
		if(flat) {
			g.fillStyle = '#000';
			g.fillRect(0, 0, P.w, P.h);
			drawBackground(g, P.w, P.h, true);
			for(const e of els) drawLayer(g, e, time);
		} else compose(g, time, true);
	}

	function timeLeft(started, f, frames) {
		const el = (performance.now() - started) / 1000;
		return f > 8 ? ' · about ' + Math.ceil((el / f) * (frames - f)) + ' s left' : '';
	}

	/* ---------- Sound ---------- */

	// mix every clip and music layer exactly as laid out on the timeline
	async function renderAudio() {
		const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
		if(!OAC) return null;
		const ac = new OAC(2, Math.max(1, Math.ceil(P.dur * 48000)), 48000);
		let any = false;
		for(const e of els) {
			if((e.type !== 'video' && e.type !== 'audio') || e.muted || e.hidden || e.volume <= 0) continue;
			const m = media.get(e.mediaId);
			if(!m) continue;
			const buf = await getAudio(m);
			if(!buf) continue;
			any = true;
			const g = ac.createGain();
			g.connect(ac.destination);
			const len = e.end - e.start;
			const fi = e.type === 'audio' ? Math.min(e.fadeIn, len / 2) : 0,
				fo = e.type === 'audio' ? Math.min(e.fadeOut, len / 2) : 0;
			g.gain.setValueAtTime(fi > 0 ? 0 : e.volume, e.start);
			if(fi > 0) g.gain.linearRampToValueAtTime(e.volume, e.start + fi);
			if(fo > 0) {
				g.gain.setValueAtTime(e.volume, e.end - fo);
				g.gain.linearRampToValueAtTime(0, e.end);
			}
			// play the piece again and again when it loops
			let at = e.start,
				from = e.in || 0;
			let guard = 0;
			while(at < e.end - 0.001 && guard++ < 500) {
				const piece = Math.min(buf.duration - from, e.end - at);
				if(piece <= 0.001) break;
				const src = ac.createBufferSource();
				src.buffer = buf;
				src.connect(g);
				src.start(at, from, piece);
				at += piece;
				if(!e.loop) break;
				from = e.in || 0;
			}
		}
		if(!any) return null;
		return ac.startRendering();
	}

	function wavBytes(buf) {
		const n = buf.length,
			ch = 2;
		const out = new DataView(new ArrayBuffer(44 + n * ch * 2));
		const w = (o, s) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
		w(0, 'RIFF');
		out.setUint32(4, 36 + n * ch * 2, true);
		w(8, 'WAVE');
		w(12, 'fmt ');
		out.setUint32(16, 16, true);
		out.setUint16(20, 1, true);
		out.setUint16(22, ch, true);
		out.setUint32(24, buf.sampleRate, true);
		out.setUint32(28, buf.sampleRate * ch * 2, true);
		out.setUint16(32, ch * 2, true);
		out.setUint16(34, 16, true);
		w(36, 'data');
		out.setUint32(40, n * ch * 2, true);
		const a = buf.getChannelData(0),
			b = buf.numberOfChannels > 1 ? buf.getChannelData(1) : a;
		let o = 44;
		for(let i = 0; i < n; i++) {
			out.setInt16(o, clamp(a[i], -1, 1) * 32767, true);
			out.setInt16(o + 2, clamp(b[i], -1, 1) * 32767, true);
			o += 4;
		}
		return new Uint8Array(out.buffer);
	}

	/* ---------- MP4 with WebCodecs ---------- */

	async function pickVideoCodec(w, h, fps, bitrate) {
		const big = w * h > 1920 * 1088;
		const list = [
			['avc', w * h > 4096 * 2304 ? 'avc1.640034' : big ? 'avc1.640033' : fps > 30 ? 'avc1.64002A' : 'avc1.640028'],
			['avc', 'avc1.640034'],
			['avc', 'avc1.4d0028'],
			['avc', 'avc1.42001f'],
			['vp9', 'vp09.00.51.08'],
			['vp9', 'vp09.00.40.08'],
			['av1', 'av01.0.12M.08'],
			['av1', 'av01.0.08M.08']
		];
		for(const [mux, codec] of list) {
			try {
				const cfg = { codec, width: w, height: h, bitrate, framerate: fps };
				if(mux === 'avc') cfg.avc = { format: 'avc' };
				const r = await VideoEncoder.isConfigSupported(cfg);
				if(r.supported) return { mux, cfg: r.config || cfg };
			} catch (e) {}
		}
		return null;
	}

	async function pickAudioCodec() {
		if(!window.AudioEncoder) return null;
		for(const [mux, codec] of [['aac', 'mp4a.40.2'], ['opus', 'opus']]) {
			const cfg = { codec, sampleRate: 48000, numberOfChannels: 2, bitrate: 192000 };
			try {
				const r = await AudioEncoder.isConfigSupported(cfg);
				if(r.supported) return { mux, cfg };
			} catch (e) {}
		}
		return null;
	}

	async function exportMp4() {
		const W = P.w,
			H = P.h,
			fps = P.fps;
		const flat = P.bg.type === 'transparent';
		const canWC = window.VideoEncoder && window.VideoFrame && window.Mp4Muxer;
		const vc = canWC ? await pickVideoCodec(W, H, fps, Math.round(W * H * fps * 0.12)) : null;
		if(!vc) return exportFfmpeg(flat ? 'mp4flat' : 'mp4'); // older browsers: ffmpeg does it

		const acodec = await pickAudioCodec();
		expProgress(0.01, 'Mixing the sound…');
		const audio = acodec ? await renderAudio() : null;
		if(cancelled) throw new Error('cancel');

		const target = new Mp4Muxer.ArrayBufferTarget();
		const muxer = new Mp4Muxer.Muxer({
			target,
			video: { codec: vc.mux, width: W, height: H, frameRate: fps },
			audio: audio ? { codec: acodec.mux, numberOfChannels: 2, sampleRate: 48000 } : undefined,
			fastStart: 'in-memory',
			firstTimestampBehavior: 'offset'
		});
		let encErr = null,
			encoder = null,
			aEncoder = null;
		try {
			encoder = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: (e) => (encErr = e) });
			encoder.configure(vc.cfg);
			if(audio) {
				aEncoder = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error: (e) => (encErr = e) });
				aEncoder.configure(acodec.cfg);
				const block = 4800,
					c0 = audio.getChannelData(0),
					c1 = audio.getChannelData(1);
				for(let s = 0; s < audio.length; s += block) {
					const n = Math.min(block, audio.length - s);
					const data = new Float32Array(n * 2);
					data.set(c0.subarray(s, s + n), 0);
					data.set(c1.subarray(s, s + n), n);
					const ad = new AudioData({ format: 'f32-planar', sampleRate: 48000, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((s / 48000) * 1e6), data });
					aEncoder.encode(ad);
					ad.close();
				}
				await aEncoder.flush();
			}
			const work = makeCanvas(W, H);
			const g = work.getContext('2d', { alpha: false });
			const frames = Math.max(1, Math.round(P.dur * fps));
			const started = performance.now();
			for(let f = 0; f < frames; f++) {
				if(cancelled) throw new Error('cancel');
				if(encErr) throw encErr;
				await frameAt(g, f, fps, true);
				const frame = new VideoFrame(work, { timestamp: Math.round((f / fps) * 1e6), duration: Math.round(1e6 / fps) });
				encoder.encode(frame, { keyFrame: f % (fps * 2) === 0 });
				frame.close();
				while(encoder.encodeQueueSize > 6) await new Promise((r) => setTimeout(r, 4));
				if(f % 3 === 0) expProgress(0.03 + 0.95 * (f / frames), 'Frame ' + (f + 1) + ' of ' + frames + timeLeft(started, f, frames));
			}
			await encoder.flush();
			if(encErr) throw encErr;
			muxer.finalize();
		} finally {
			try {
				if(encoder && encoder.state !== 'closed') encoder.close();
				if(aEncoder && aEncoder.state !== 'closed') aEncoder.close();
			} catch (x) {}
		}
		const hasSound = els.some((e) => e.type === 'audio' || e.type === 'video');
		return {
			blob: new Blob([target.buffer], { type: 'video/mp4' }),
			name: fileBase() + '.mp4',
			info: W + ' × ' + H + ' · ' + fps + ' fps' + (vc.mux !== 'avc' ? ' · ' + vc.mux.toUpperCase() + ' (H.264 is not available in this browser)' : '') + (hasSound && !audio ? ' · no sound' + (acodec ? '' : ' (this browser cannot encode audio)') : '')
		};
	}

	/* ---------- PNG frames ---------- */

	async function exportPngZip() {
		if(!window.JSZip) throw new Error('The ZIP writer did not load. Check that assets/vendors/jszip/jszip.min.js exists.');
		const zip = new JSZip();
		const fps = P.fps;
		const work = makeCanvas(P.w, P.h);
		const g = work.getContext('2d');
		const frames = Math.max(1, Math.round(P.dur * fps));
		const started = performance.now();
		const pad = String(frames).length;
		for(let f = 0; f < frames; f++) {
			if(cancelled) throw new Error('cancel');
			await frameAt(g, f, fps, false);
			const blob = await new Promise((r) => work.toBlob(r, 'image/png'));
			zip.file('frame-' + String(f + 1).padStart(Math.max(4, pad), '0') + '.png', blob);
			if(f % 2 === 0) expProgress(0.9 * (f / frames), 'Frame ' + (f + 1) + ' of ' + frames + timeLeft(started, f, frames));
		}
		const audio = await renderAudio();
		if(audio) zip.file('sound.wav', wavBytes(audio));
		expProgress(0.92, 'Packing the ZIP…');
		const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' }, (m) => expProgress(0.92 + 0.08 * (m.percent / 100)));
		return { blob, name: fileBase() + '-frames.zip', info: frames + ' PNG frames · ' + P.w + ' × ' + P.h + ' · ' + fps + ' fps' + (audio ? ' · sound.wav' : '') };
	}

	/* ---------- ffmpeg: transparent WebM and MOV, GIF, and MP4 on older browsers ---------- */

	let ff = null,
		ffBusy = false,
		ffLog = [];

	function stage(text, pct) {
		expProgress(pct == null ? null : pct / 100 * 0.08, text);
	}

	function ensureLoaded() {
		if(ff) return Promise.resolve(ff);
		const NS = [window.FFmpegWASM, window.FFmpegWrapper].filter((x) => x && typeof x.FFmpeg === 'function')[0];
		if(!NS) {
			const why = window.__ffFail && window.__ffFail.length ? 'These files could not be loaded (wrong name or folder, or the page is not in the folder that contains "assets"): ' + window.__ffFail.join(', ') : 'ffmpeg.js is missing. It should be in assets/vendors/ffmpeg/.';
			return Promise.reject(new Error(why));
		}
		const f = new NS.FFmpeg();
		f.on('log', (e) => {
			ffLog.push(e.message);
			if(ffLog.length > 300) ffLog.shift();
		});
		const files = [
			[VENDOR + 'ffmpeg-core.js', 'text/javascript', 115000],
			[VENDOR + 'ffmpeg-core.wasm', 'application/wasm', 32200000]
		];
		const got = [0, 0],
			sz = [files[0][2], files[1][2]];
		const grab = async (k) => {
			const r = await fetch(files[k][0]);
			if(!r.ok) throw new Error('Could not load ' + files[k][0] + ' (error ' + r.status + ').');
			const len = +r.headers.get('Content-Length');
			if(len) sz[k] = len;
			const rd = r.body.getReader(),
				parts = [];
			for(;;) {
				const x = await rd.read();
				if(x.done) break;
				parts.push(x.value);
				got[k] += x.value.length;
				stage('Loading the video tool (first time only, about 30 MB) · ' + ((got[0] + got[1]) / 1048576).toFixed(1) + ' MB', Math.min(99, ((got[0] + got[1]) / (sz[0] + sz[1])) * 100));
			}
			return URL.createObjectURL(new Blob(parts, { type: files[k][1] }));
		};
		stage('Loading the video tool (first time only, about 30 MB)', 0);
		return (async () => {
			const coreURL = await grab(0);
			const wasmURL = await grab(1);
			stage('Starting the video tool…', 100);
			await f.load({ coreURL, wasmURL });
			ff = f;
			return f;
		})();
	}

	async function exportFfmpeg(fmtId) {
		const isGif = fmtId === 'gif';
		const fps = isGif ? Math.min(15, P.fps) : P.fps;
		// GIFs are kept small; ProRes and WebM keep the full size
		const gk = isGif ? Math.min(1, 640 / Math.max(P.w, P.h)) : 1;
		const W = Math.max(2, Math.round((P.w * gk) / 2) * 2),
			H = Math.max(2, Math.round((P.h * gk) / 2) * 2);
		const frames = Math.max(1, Math.round(P.dur * fps));
		const alpha = P.bg.type === 'transparent' && fmtId !== 'mp4flat' && fmtId !== 'mp4';

		const f = await ensureLoaded();
		if(cancelled) throw new Error('cancel');
		ffBusy = true;
		const written = [];
		try {
			// 1. draw every frame and hand it to ffmpeg as a picture
			const work = makeCanvas(P.w, P.h);
			const g = work.getContext('2d');
			const small = gk < 1 ? makeCanvas(W, H) : null;
			const sg = small ? small.getContext('2d') : null;
			const started = performance.now();
			const type = alpha || isGif ? 'image/png' : 'image/jpeg';
			for(let i = 0; i < frames; i++) {
				if(cancelled) throw new Error('cancel');
				await frameAt(g, i, fps, !alpha);
				let src = work;
				if(small) {
					sg.clearRect(0, 0, W, H);
					sg.drawImage(work, 0, 0, W, H);
					src = small;
				}
				const blob = await new Promise((r) => src.toBlob(r, type, 0.95));
				const name = 'f' + String(i).padStart(6, '0') + (type === 'image/png' ? '.png' : '.jpg');
				await f.writeFile(name, new Uint8Array(await blob.arrayBuffer()));
				written.push(name);
				if(i % 2 === 0) expProgress(0.08 + 0.6 * (i / frames), 'Drawing frame ' + (i + 1) + ' of ' + frames + timeLeft(started, i, frames));
			}
			const pattern = 'f%06d' + (type === 'image/png' ? '.png' : '.jpg');

			// 2. the sound
			let hasAudio = false;
			if(!isGif) {
				expProgress(0.69, 'Mixing the sound…');
				const audio = await renderAudio();
				if(audio) {
					await f.writeFile('mix.wav', wavBytes(audio));
					written.push('mix.wav');
					hasAudio = true;
				}
			}
			if(cancelled) throw new Error('cancel');

			// 3. encode
			const out = 'out.' + FORMATS[fmtId].ext;
			let args = ['-hide_banner', '-y', '-framerate', String(fps), '-i', pattern];
			if(hasAudio) args.push('-i', 'mix.wav');
			if(fmtId === 'webm') args.push('-c:v', 'libvpx', '-pix_fmt', 'yuva420p', '-crf', '8', '-b:v', Math.max(1000, Math.round((W * H * fps * 0.2) / 1000)) + 'k', '-deadline', 'good', '-cpu-used', '4', '-auto-alt-ref', '0');
			else if(fmtId === 'mov') args.push('-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le', '-vendor', 'apl0', '-qscale:v', '9');
			else if(fmtId === 'gif') args = ['-hide_banner', '-y', '-framerate', String(fps), '-i', pattern, '-filter_complex', alpha ? '[0:v]split[a][b];[a]palettegen=reserve_transparent=1:stats_mode=diff[p];[b][p]paletteuse=alpha_threshold=128:dither=bayer:bayer_scale=3' : '[0:v]split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=3', '-loop', '0'];
			else args.push('-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '20', '-movflags', '+faststart');
			if(hasAudio) {
				if(fmtId === 'webm') args.push('-c:a', 'libvorbis', '-b:a', '160k');
				else if(fmtId === 'mov') args.push('-c:a', 'pcm_s16le');
				else args.push('-c:a', 'aac', '-b:a', '192k');
				args.push('-shortest');
			}
			args.push(out);
			const encStart = performance.now();
			const onLog = (e) => {
				const m = /frame=\s*(\d+)/.exec(e.message);
				if(m) {
					const n = +m[1];
					expProgress(0.7 + 0.29 * (n / frames), 'Encoding ' + FORMATS[fmtId].name + ' · frame ' + n + ' of ' + frames + timeLeft(encStart, n, frames));
				}
			};
			f.on('log', onLog);
			expProgress(0.7, 'Encoding ' + FORMATS[fmtId].name + '…');
			ffLog = [];
			let code;
			try {
				code = await f.exec(args);
			} finally {
				f.off('log', onLog);
			}
			if(cancelled) throw new Error('cancel');
			let data;
			try {
				data = await f.readFile(out);
			} catch (e) {
				data = null;
			}
			if(code !== 0 || !data || !data.length) {
				console.warn(ffLog.join('\n'));
				// a crashed encoder cannot be used again: start a fresh one next time
				try {
					ff.terminate();
				} catch (x) {}
				ff = null;
				throw new Error('The encoder failed. ' + (ffLog.slice(-3).join(' ') || ''));
			}
			await f.deleteFile(out).catch(() => {});
			const mime = { webm: 'video/webm', mov: 'video/quicktime', gif: 'image/gif', mp4: 'video/mp4', mp4flat: 'video/mp4' }[fmtId];
			return {
				blob: new Blob([data.buffer], { type: mime }),
				name: fileBase() + (fmtId === 'mp4flat' ? '' : alpha ? '-transparent' : '') + '.' + FORMATS[fmtId].ext,
				info: W + ' × ' + H + ' · ' + fps + ' fps' + (alpha ? ' · transparent' : '') + (hasAudio ? ' · with sound' : '')
			};
		} finally {
			ffBusy = false;
			if(ff)
				for(const n of written) await ff.deleteFile(n).catch(() => {});
		}
	}

	/* =========================================================
	   Start
	   ========================================================= */

	renderTypes();
	renderSetup();
})();
