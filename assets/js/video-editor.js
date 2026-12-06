(function() {
	'use strict';

	const $ = (id) => document.getElementById(id);

	const stage = $('veStage'),
		fileInput = $('veFileInput'),
		musicInput = $('veMusicInput'),
		imageInput = $('veImageInput'),
		errBox = $('veErr'),
		statusEl = $('veStatus'),
		aspectEl = $('veAspect'),
		fitEl = $('veFit'),
		bgEl = $('veBg'),
		transEl = $('veTransition'),
		qualityEl = $('veQuality'),
		fpsEl = $('veFps'),
		canvas = $('veCanvas'),
		screenEl = $('veScreen'),
		emptyEl = $('veEmpty'),
		playBtn = $('vePlay'),
		backBtn = $('veBack'),
		fwdBtn = $('veFwd'),
		nowEl = $('veNow'),
		durEl = $('veDur'),
		seekEl = $('veSeek'),
		inspector = $('veInspector'),
		tlEl = $('veTimeline'),
		tlInner = $('veTlInner'),
		rulerEl = $('veRuler'),
		laneVideo = $('veLaneVideo'),
		laneText = $('veLaneText'),
		laneImage = $('veLaneImage'),
		laneAudio = $('veLaneAudio'),
		playheadEl = $('vePlayhead'),
		zoomEl = $('veZoom');
	const btn = {
		clear: $('veClearBtn'),
		add: $('veAddBtn'),
		exp: $('veExportBtn'),
		undo: $('veUndoBtn'),
		redo: $('veRedoBtn'),
		split: $('veSplitBtn'),
		dup: $('veDupBtn'),
		del: $('veDelBtn'),
		text: $('veTextBtn'),
		music: $('veMusicBtn'),
		image: $('veImageBtn')
	};

	const ctx = canvas.getContext('2d');
	const LABEL_W = 44;
	const TRANS_MAX = 0.6;
	const IMAGE_DEFAULT = 4;

	const media = new Map(); 
	let clips = [],
		texts = [],
		overlays = [],
		music = [],
		sel = null,
		t = 0,
		playing = false,
		pps = 80,
		uid = 0;
	const els = new Map();

	const newId = (p) => p + ++uid;

	const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

	function fmt(s, short) {
		s = Math.max(0, s || 0);
		const m = Math.floor(s / 60),
			r = s - m * 60;
		return m + ':' + (short ? String(Math.floor(r)).padStart(2, '0') : r.toFixed(1).padStart(4, '0'));
	}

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

	function kindOf(f) {
		if(/^video\//.test(f.type) || /\.(mp4|m4v|mov|webm|mkv|ogv|avi)$/i.test(f.name)) return 'video';
		if(/^image\//.test(f.type) || /\.(jpe?g|png|gif|webp|bmp|avif)$/i.test(f.name)) return 'image';
		if(/^audio\//.test(f.type) || /\.(mp3|wav|m4a|aac|ogg|oga|flac|opus)$/i.test(f.name)) return 'audio';
		return null;
	}

	async function loadMedia(file) {
		const kind = kindOf(file);
		if(!kind) throw new Error(file.name + ' is not a video, image or audio file.');
		const m = { id: newId('m'), kind, file, name: file.name, url: URL.createObjectURL(file), thumbs: [], audio: null };

		if(kind === 'image') {
			const img = new Image();
			img.src = m.url;
			try {
				await img.decode();
			} catch (e) {
				throw new Error(file.name + ' could not be opened as an image.');
			}
			m.el = img;
			m.width = img.naturalWidth;
			m.height = img.naturalHeight;
			m.duration = Infinity;
			m.thumbs = [{ t: 0, c: thumbOf(img, img.naturalWidth, img.naturalHeight) }];
		} else {
			const el = document.createElement(kind === 'video' ? 'video' : 'audio');
			el.preload = 'auto';
			el.playsInline = true;
			el.src = m.url;
			await new Promise((res, rej) => {
				el.onloadedmetadata = res;
				el.onerror = () => rej(new Error(file.name + (kind === 'video' ?
					' cannot be played in this browser. Convert it to MP4 first, for example with the MOV to MP4 tool.' :
					' cannot be played in this browser.')));
			});
			
			if(!isFinite(el.duration)) {
				el.currentTime = 1e7;
				await once(el, 'durationchange', 3000);
				el.currentTime = 0;
			}
			m.duration = isFinite(el.duration) ? el.duration : 0;
			if(!m.duration) throw new Error(file.name + ' seems to be empty.');
			m.width = el.videoWidth || 0;
			m.height = el.videoHeight || 0;
			if(kind === 'video' && !m.width) throw new Error(file.name + ' has no picture. Add it with Add music instead.');
			m.el = el;
		}
		media.set(m.id, m);
		if(kind === 'video') makeThumbs(m);
		if(kind !== 'image') getAudio(m).then(() => renderTimeline()).catch(() => {});
		return m;
	}

	function thumbOf(src, w, h) {
		const th = 54;
		const c = makeCanvas((th * w) / h, th);
		c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
		return c;
	}

	async function makeThumbs(m) {
		const v = document.createElement('video');
		v.muted = true;
		v.preload = 'auto';
		v.src = m.url;
		await once(v, 'loadeddata', 5000);
		const n = clamp(Math.ceil(m.duration / 2), 2, 16);
		for(let i = 0; i < n; i++) {
			const tt = Math.min(m.duration - 0.05, ((i + 0.5) * m.duration) / n);
			v.currentTime = tt;
			await once(v, 'seeked', 2000);
			if(v.videoWidth) m.thumbs.push({ t: tt, c: thumbOf(v, v.videoWidth, v.videoHeight) });
			if(i === 0 || i === n - 1) renderTimeline();
		}
		v.removeAttribute('src');
		v.load();
		renderTimeline();
	}

	function getAudio(m) {
		if(!m.audio) {
			m.audio = (async () => {
				const buf = await m.file.arrayBuffer();
				const ac = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(2, 48000, 48000);
				try {
					const ab = await ac.decodeAudioData(buf);
					m.peaks = peaksOf(ab);
					return ab;
				} catch (e) {
					m.noAudio = true;
					return null;
				}
			})();
		}
		return m.audio;
	}

	function peaksOf(ab) {
		const n = Math.max(1, Math.ceil(ab.duration * 50)); // 50 bars per second
		const data = ab.getChannelData(0),
			step = data.length / n,
			out = new Float32Array(n);
		for(let i = 0; i < n; i++) {
			let mx = 0;
			const a = Math.floor(i * step),
				b = Math.min(data.length, Math.floor((i + 1) * step));
			for(let j = a; j < b; j += 8) mx = Math.max(mx, Math.abs(data[j]));
			out[i] = mx;
		}
		return out;
	}

	async function addFiles(list, asMusic, asOverlay) {
		clearError();
		const files = Array.from(list || []);
		if(!files.length) return;
		const errors = [];
		let added = 0;
		for(let i = 0; i < files.length; i++) {
			setStatus('Opening ' + files[i].name + (files.length > 1 ? ' (' + (i + 1) + ' of ' + files.length + ')' : ''), true);
			try {
				if(asOverlay && kindOf(files[i]) !== 'image') throw new Error(files[i].name + ' is not an image. Use Add media for videos.');
				const m = await loadMedia(files[i]);
				if(asOverlay) addOverlay(m, i);
				else if(asMusic || m.kind === 'audio') addMusic(m);
				else addClip(m);
				added++;
			} catch (e) {
				errors.push(e.message);
			}
		}
		if(errors.length) showError(errors.join(' '));
		if(added) {
			commit();
			if(!sel && clips.length) sel = { type: 'clip', id: clips[0].id };
			refreshAll();
			renderStill();
		}
		summary();
	}

	function addClip(m) {
		const c = {
			id: newId('c'),
			mediaId: m.id,
			in: 0,
			out: m.kind === 'image' ? IMAGE_DEFAULT : m.duration,
			speed: 1,
			volume: 1,
			muted: false,
			brightness: 100,
			contrast: 100,
			saturation: 100,
			bw: false,
			rotate: 0,
			flip: false,
			zoom: m.kind === 'image'
		};
		clips.push(c);
		return c;
	}

	function addMusic(m) {
		const used = music.reduce((s, a) => Math.max(s, a.start + (a.out - a.in)), 0);
		const a = {
			id: newId('a'),
			mediaId: m.id,
			start: music.length ? used : 0,
			in: 0,
			out: m.duration,
			volume: 0.8,
			fadeIn: 1,
			fadeOut: 2
		};
		
		const total = layout().total;
		if(!music.length && total > 0) a.out = Math.min(m.duration, total);
		music.push(a);
		sel = { type: 'music', id: a.id };
		return a;
	}

	function addOverlay(m, n) {
		const L = layout();
		const total = L.total || IMAGE_DEFAULT;
		const ratio = projectRatio();
		
		const w = 0.22;
		const hFrac = ((w * m.height) / m.width) * ratio;
		const o = {
			id: newId('i'),
			mediaId: m.id,
			start: L.total ? Math.min(t, Math.max(0, total - 1)) : 0,
			end: total,
			x: clamp(0.86 - (n || 0) * 0.06, w / 2, 1 - w / 2),
			y: clamp(0.06 + hFrac / 2 + (n || 0) * 0.06, 0, 1),
			w,
			opacity: 1,
			radius: 0,
			rotate: 0,
			shadow: false,
			anim: 'fade'
		};
		if(o.end - o.start < 1) o.start = 0;
		overlays.push(o);
		sel = { type: 'image', id: o.id };
		return o;
	}

	function addText() {
		const tx = {
			id: newId('t'),
			text: 'Your text here',
			start: t,
			end: Math.min(t + 3, Math.max(layout().total, t + 3)),
			x: 0.5,
			y: 0.82,
			size: 8,
			color: '#ffffff',
			font: 'Arial',
			bold: true,
			italic: false,
			style: 'shadow',
			boxColor: '#000000',
			align: 'center',
			anim: 'fade'
		};
		texts.push(tx);
		sel = { type: 'text', id: tx.id };
		commit();
		refreshAll();
		renderStill();
		setTimeout(() => {
			const ta = inspector.querySelector('textarea');
			if(ta) {
				ta.focus();
				ta.select();
			}
		}, 30);
	}

	const clipDur = (c) => (c.out - c.in) / c.speed;

	function layout() {
		const starts = [],
			durs = [],
			trans = [];
		let pos = 0;
		const type = transEl.value;
		clips.forEach((c, i) => {
			const d = clipDur(c);
			let T = 0;
			
			const prev = clips[i - 1];
			const joined = prev && prev.mediaId === c.mediaId && Math.abs(prev.out - c.in) < 0.02 && prev.speed === c.speed && media.get(c.mediaId).kind === 'video';
			if(i > 0 && type !== 'none' && !joined) T = Math.min(TRANS_MAX, durs[i - 1] / 2, d / 2);
			pos -= T;
			starts.push(pos);
			durs.push(d);
			trans.push(T);
			pos += d;
		});
		const textEnd = [...texts, ...overlays].reduce((s, x) => Math.max(s, x.end), 0);
		const videoEnd = Math.max(0, pos);
		return { starts, durs, trans, videoEnd, total: videoEnd || textEnd || 0 };
	}

	function activeAt(time, L) {
		L = L || layout();
		const out = [];
		for(let i = 0; i < clips.length; i++) {
			const s = L.starts[i],
				e = s + L.durs[i];
			if(time >= s && (time < e || (i === clips.length - 1 && time <= e && time > 0 && Math.abs(time - L.videoEnd) < 1e-6))) out.push(i);
		}
		return out;
	}

	const srcTime = (c, start, time) => clamp(c.in + (time - start) * c.speed, c.in, Math.max(c.in, c.out - 0.001));

	function projectRatio() {
		const v = aspectEl.value;
		if(v !== 'auto') {
			const [a, b] = v.split(':').map(Number);
			return a / b;
		}
		for(const c of clips) {
			const m = media.get(c.mediaId);
			if(m && m.width) return c.rotate % 180 ? m.height / m.width : m.width / m.height;
		}
		return 16 / 9;
	}

	function projectSize(shortSide) {
		const r = projectRatio();
		let w, h;
		if(r >= 1) {
			h = shortSide;
			w = h * r;
		} else {
			w = shortSide;
			h = w / r;
		}
	
		return { w: Math.round(w / 2) * 2, h: Math.round(h / 2) * 2 };
	}

	const blurCanvas = makeCanvas(32, 32);

	function sourceOf(c) {
		const m = media.get(c.mediaId);
		if(!m) return null;
		if(m.kind === 'image') return { el: m.el, w: m.width, h: m.height, ok: true };
		const el = clipEl(c);
		return { el, w: el.videoWidth || m.width, h: el.videoHeight || m.height, ok: el.readyState >= 2 };
	}

	function drawClip(g, W, H, c, local, alpha, dx) {
		const s = sourceOf(c);
		if(!s || !s.ok || alpha <= 0) return;
		const rot = ((c.rotate % 360) + 360) % 360;
		const sw = rot % 180 ? s.h : s.w,
			sh = rot % 180 ? s.w : s.h;
		const fit = fitEl.value;
		let scale = fit === 'cover' ? Math.max(W / sw, H / sh) : Math.min(W / sw, H / sh);
		if(c.zoom) scale *= 1 + 0.12 * clamp(local / Math.max(0.1, clipDur(c)), 0, 1); // slow zoom on photos
		const filt = (c.brightness !== 100 ? 'brightness(' + c.brightness + '%) ' : '') +
			(c.contrast !== 100 ? 'contrast(' + c.contrast + '%) ' : '') +
			(c.saturation !== 100 ? 'saturate(' + c.saturation + '%) ' : '') +
			(c.bw ? 'grayscale(1) ' : '');

		g.save();
		g.globalAlpha = alpha;
		g.translate(dx || 0, 0);

		if(fit === 'blur') {
			const bs = Math.max(W / sw, H / sh);
			blurCanvas.width = 24;
			blurCanvas.height = Math.max(1, Math.round((24 * H) / W));
			const b = blurCanvas.getContext('2d');
			b.save();
			b.translate(blurCanvas.width / 2, blurCanvas.height / 2);
			b.scale(blurCanvas.width / W, blurCanvas.height / H);
			b.rotate((rot * Math.PI) / 180);
			if(c.flip) b.scale(-1, 1);
			b.drawImage(s.el, (-s.w * bs) / 2, (-s.h * bs) / 2, s.w * bs, s.h * bs);
			b.restore();
			g.imageSmoothingEnabled = true;
			g.imageSmoothingQuality = 'high';
			g.drawImage(blurCanvas, 0, 0, W, H);
			g.fillStyle = 'rgba(0,0,0,0.35)';
			g.fillRect(0, 0, W, H);
		}

		g.translate(W / 2, H / 2);
		g.rotate((rot * Math.PI) / 180);
		if(c.flip) g.scale(-1, 1);
		if(filt) g.filter = filt.trim();
		g.drawImage(s.el, (-s.w * scale) / 2, (-s.h * scale) / 2, s.w * scale, s.h * scale);
		g.restore();
	}

	const textBoxes = [];

	function textAlpha(tx, time) {
		const a = time - tx.start,
			b = tx.end - time,
			d = 0.35;
		if(tx.anim === 'none' || tx.anim === 'type') return 1;
		return clamp(Math.min(a, b) / d, 0, 1);
	}

	function drawText(g, W, H, tx, time, record) {
		if(time < tx.start || time >= tx.end || !tx.text.trim()) return;
		const editing = record && !playing && sel && sel.type === 'text' && sel.id === tx.id;
		const alpha = editing ? 1 : textAlpha(tx, time);
		if(alpha <= 0) return;
		const size = (tx.size / 100) * H;
		let text = tx.text;
		if(tx.anim === 'type' && !editing) {
			const n = Math.floor((time - tx.start) * 18);
			text = text.slice(0, n);
		}
		const lines = text.split('\n');
		const lh = size * 1.22;
		g.save();
		g.font = (tx.italic ? 'italic ' : '') + (tx.bold ? '700 ' : '400 ') + size + 'px ' + tx.font;
		g.textBaseline = 'middle';
		g.textAlign = tx.align;
		const widths = tx.text.split('\n').map((l) => g.measureText(l).width);
		const bw = Math.max(1, ...widths),
			bh = lh * tx.text.split('\n').length;
		let x = tx.x * W,
			y = tx.y * H;
		if(tx.anim === 'pop') {
			const k = 0.6 + 0.4 * Math.min(1, (time - tx.start) / 0.3);
			g.translate(x, y);
			g.scale(k, k);
			g.translate(-x, -y);
		}
		if(tx.anim === 'slide') y += (1 - alpha) * size * 0.8;
		g.globalAlpha = alpha;
		const left = tx.align === 'center' ? x - bw / 2 : tx.align === 'right' ? x - bw : x;
		const top = y - bh / 2;
		if(tx.style === 'box') {
			const p = size * 0.35;
			g.fillStyle = tx.boxColor;
			roundRect(g, left - p, top - p * 0.5, bw + p * 2, bh + p, size * 0.25);
			g.fill();
		}
		g.fillStyle = tx.color;
		lines.forEach((l, i) => {
			const ly = top + lh * (i + 0.5);
			if(tx.style === 'shadow') {
				g.shadowColor = 'rgba(0,0,0,0.7)';
				g.shadowBlur = size * 0.18;
				g.shadowOffsetY = size * 0.04;
			}
			if(tx.style === 'outline') {
				g.lineJoin = 'round';
				g.lineWidth = Math.max(2, size * 0.12);
				g.strokeStyle = tx.boxColor;
				g.strokeText(l, x, ly);
			}
			g.fillText(l, x, ly);
		});
		g.restore();
		if(record) textBoxes.push({ kind: 'text', id: tx.id, x: left - size * 0.3, y: top - size * 0.2, w: bw + size * 0.6, h: bh + size * 0.4 });
	}

	function drawOverlay(g, W, H, o, time, record) {
		if(time < o.start || time >= o.end) return;
		const m = media.get(o.mediaId);
		if(!m) return;
		const editing = record && !playing && sel && sel.type === 'image' && sel.id === o.id;
		const a = editing ? 1 : textAlpha(o, time);
		if(a <= 0) return;
		const w = o.w * W,
			h = (w * m.height) / m.width;
		const cx = o.x * W;
		let cy = o.y * H,
			k = 1;
		if(!editing && o.anim === 'pop') k = 0.6 + 0.4 * Math.min(1, (time - o.start) / 0.3);
		if(!editing && o.anim === 'slide') cy += (1 - a) * H * 0.06;
		g.save();
		g.globalAlpha = a * o.opacity;
		g.translate(cx, cy);
		g.rotate((o.rotate * Math.PI) / 180);
		g.scale(k, k);
		if(o.shadow) {
			g.shadowColor = 'rgba(0,0,0,0.45)';
			g.shadowBlur = Math.max(4, w * 0.05);
			g.shadowOffsetY = Math.max(2, w * 0.015);
		}
		const r = (o.radius / 100) * Math.min(w, h) * 0.5;
		if(r > 0) {
			
			if(o.shadow) {
				g.fillStyle = '#000';
				roundRect(g, -w / 2, -h / 2, w, h, r);
				g.fill();
				g.shadowColor = 'transparent';
			}
			roundRect(g, -w / 2, -h / 2, w, h, r);
			g.clip();
		}
		g.drawImage(m.el, -w / 2, -h / 2, w, h);
		g.restore();
		if(record) {
		
			const rad = (o.rotate * Math.PI) / 180;
			const bw = Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad)),
				bh = Math.abs(w * Math.sin(rad)) + Math.abs(h * Math.cos(rad));
			textBoxes.push({ kind: 'image', id: o.id, x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh });
		}
	}

	function roundRect(g, x, y, w, h, r) {
		g.beginPath();
		g.moveTo(x + r, y);
		g.arcTo(x + w, y, x + w, y + h, r);
		g.arcTo(x + w, y + h, x, y + h, r);
		g.arcTo(x, y + h, x, y, r);
		g.arcTo(x, y, x + w, y, r);
		g.closePath();
	}

	function compose(g, W, H, time, preview) {
		const L = layout();
		g.save();
		g.fillStyle = fitEl.value === 'color' ? bgEl.value : '#000';
		g.fillRect(0, 0, W, H);
		const act = activeAt(time, L);
		const type = transEl.value;
		if(act.length === 1) {
			const i = act[0];
			drawClip(g, W, H, clips[i], time - L.starts[i], 1, 0);
		} else if(act.length >= 2) {
			const a = act[0],
				b = act[1];
			const T = L.trans[b] || 0.001;
			const p = clamp((time - L.starts[b]) / T, 0, 1);
			const la = time - L.starts[a],
				lb = time - L.starts[b];
			if(type === 'black') {
				g.fillStyle = '#000';
				g.fillRect(0, 0, W, H);
				if(p < 0.5) drawClip(g, W, H, clips[a], la, 1 - p * 2, 0);
				else drawClip(g, W, H, clips[b], lb, p * 2 - 1, 0);
			} else if(type === 'slide') {
				const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
				drawClip(g, W, H, clips[a], la, 1, -e * W);
				drawClip(g, W, H, clips[b], lb, 1, (1 - e) * W);
			} else {
				drawClip(g, W, H, clips[a], la, 1, 0);
				drawClip(g, W, H, clips[b], lb, p, 0);
			}
		}
		if(preview) textBoxes.length = 0;
		for(const o of overlays) drawOverlay(g, W, H, o, time, preview);
		for(const tx of texts) drawText(g, W, H, tx, time, preview);
		g.restore();

		
		if(preview && sel && (sel.type === 'text' || sel.type === 'image')) {
			const b = textBoxes.find((x) => x.id === sel.id);
			if(b) {
				g.save();
				g.strokeStyle = '#ff6224';
				g.lineWidth = Math.max(1.5, W / 640);
				g.setLineDash([6, 4]);
				g.strokeRect(b.x, b.y, b.w, b.h);
				if(b.kind === 'image') {
					// corner handle for resizing
					const hs = Math.max(10, W / 60);
					g.setLineDash([]);
					g.fillStyle = '#fff';
					g.fillRect(b.x + b.w - hs / 2, b.y + b.h - hs / 2, hs, hs);
					g.strokeRect(b.x + b.w - hs / 2, b.y + b.h - hs / 2, hs, hs);
				}
				g.restore();
			}
		}
	}

	function clipEl(c) {
		let el = els.get(c.id);
		const m = media.get(c.mediaId);
		if(!el && m) {
			el = document.createElement(m.kind === 'audio' ? 'audio' : 'video');
			el.preload = 'auto';
			el.playsInline = true;
			el.src = m.url;
			el.preservesPitch = false;
			el.mozPreservesPitch = false;
			el.webkitPreservesPitch = false;
			if(m.kind === 'video') el.addEventListener('loadeddata', () => !playing && drawNow(), { once: true });
			els.set(c.id, el);
		}
		return el;
	}

	function sizeCanvas() {
		const ps = projectSize(720);
		const scale = Math.min(1, 960 / Math.max(ps.w, ps.h));
		const w = Math.round(ps.w * scale),
			h = Math.round(ps.h * scale);
		if(canvas.width !== w || canvas.height !== h) {
			canvas.width = w;
			canvas.height = h;
		}
		screenEl.style.aspectRatio = w + ' / ' + h;
	}

	function drawNow() {
		sizeCanvas();
		compose(ctx, canvas.width, canvas.height, t, true);
	}

	let stillBusy = false,
		stillAgain = false;

	async function renderStill() {
		if(playing) return;
		if(stillBusy) {
			stillAgain = true;
			return;
		}
		stillBusy = true;
		do {
			stillAgain = false;
			await seekAll(t, 1200);
			drawNow();
		} while(stillAgain && !playing);
		stillBusy = false;
	}

	async function seekAll(time, timeout) {
		const L = layout();
		const waits = [];
		for(const i of activeAt(time, L)) {
			const c = clips[i],
				m = media.get(c.mediaId);
			if(!m || m.kind !== 'video') continue;
			const el = clipEl(c);
			if(!el.paused) el.pause();
			const target = srcTime(c, L.starts[i], time);
			if(el.readyState < 1) await once(el, 'loadedmetadata', timeout);
			if(Math.abs(el.currentTime - target) > 0.0005 || el.readyState < 2) {
				el.currentTime = target;
				waits.push(once(el, 'seeked', timeout));
			}
		}
		await Promise.all(waits);
	}

	let raf = 0,
		playFromT = 0,
		playFromWall = 0;

	function play() {
		const L = layout();
		if(!L.total) return;
		if(t >= L.total - 0.05) t = 0;
		playing = true;
		playFromT = t;
		playFromWall = performance.now();
		playBtn.innerHTML = '<i class="fa-solid fa-pause"></i>';
		playBtn.title = 'Pause (Space)';
		raf = requestAnimationFrame(tick);
	}

	function pause() {
		playing = false;
		cancelAnimationFrame(raf);
		playBtn.innerHTML = '<i class="fa-solid fa-play"></i>';
		playBtn.title = 'Play (Space)';
		els.forEach((el) => el.pause());
		renderStill();
	}

	function tick() {
		if(!playing) return;
		const L = layout();
		t = playFromT + (performance.now() - playFromWall) / 1000;
		if(t >= L.total) {
			t = L.total;
			syncMedia(L, false);
			pause();
			updateTime();
			return;
		}
		syncMedia(L, true);
		drawNow();
		updateTime();
		raf = requestAnimationFrame(tick);
	}

	function syncMedia(L, run) {
		const act = activeAt(t, L);
		const type = transEl.value;
		clips.forEach((c, i) => {
			const m = media.get(c.mediaId);
			if(!m || m.kind !== 'video') return;
			const el = clipEl(c);
			if(!run || !act.includes(i)) {
				if(!el.paused) el.pause();
				return;
			}
			const target = srcTime(c, L.starts[i], t);
			el.playbackRate = c.speed;
			let gain = c.muted ? 0 : c.volume;
			// fade the sound across transitions
			if(type !== 'none') {
				const T1 = L.trans[i] || 0,
					T2 = L.trans[i + 1] || 0;
				const local = t - L.starts[i],
					left = L.starts[i] + L.durs[i] - t;
				if(T1 && local < T1) gain *= local / T1;
				if(T2 && left < T2) gain *= left / T2;
			}
			el.volume = clamp(gain, 0, 1);
			if(el.paused) {
				el.currentTime = target;
				el.play().catch(() => {});
			} else if(Math.abs(el.currentTime - target) > 0.3) {
				el.currentTime = target;
			}
		});
		for(const a of music) {
			const el = clipEl(a);
			const len = a.out - a.in,
				local = t - a.start;
			if(!run || local < 0 || local >= len) {
				if(!el.paused) el.pause();
				continue;
			}
			el.volume = clamp(musicGain(a, local), 0, 1);
			const target = a.in + local;
			if(el.paused) {
				el.currentTime = target;
				el.play().catch(() => {});
			} else if(Math.abs(el.currentTime - target) > 0.3) el.currentTime = target;
		}
	}

	function musicGain(a, local) {
		const len = a.out - a.in;
		let g = a.volume;
		if(a.fadeIn > 0 && local < a.fadeIn) g *= local / a.fadeIn;
		if(a.fadeOut > 0 && len - local < a.fadeOut) g *= (len - local) / a.fadeOut;
		return g;
	}

	function seek(time, keepPlaying) {
		const L = layout();
		t = clamp(time, 0, L.total);
		if(playing && keepPlaying) {
			playFromT = t;
			playFromWall = performance.now();
			syncMedia(L, true);
		} else if(playing) pause();
		else renderStill();
		updateTime();
	}

	function updateTime() {
		const L = layout();
		nowEl.textContent = fmt(t);
		durEl.textContent = fmt(L.total);
		seekEl.max = L.total;
		seekEl.value = t;
		playheadEl.style.left = LABEL_W + t * pps + 'px';

		if(playing) {
			const x = LABEL_W + t * pps;
			if(x > tlEl.scrollLeft + tlEl.clientWidth - 40) tlEl.scrollLeft = x - 80;
		}
	}

	function renderTimeline() {
		const L = layout();
		const width = Math.max(tlEl.clientWidth, LABEL_W + (L.total + 10) * pps);
		tlInner.style.width = width + 'px';
		renderRuler(width);

		laneVideo.innerHTML = '';
		clips.forEach((c, i) => {
			const m = media.get(c.mediaId);
			const b = document.createElement('div');
			b.className = 've-clip' + (m.kind === 'image' ? ' is-image' : '') + (isSel('clip', c.id) ? ' active' : '');
			b.style.left = L.starts[i] * pps + 'px';
			b.style.width = Math.max(6, L.durs[i] * pps) + 'px';
			b.style.zIndex = isSel('clip', c.id) ? 5 : 2;
			const strip = makeCanvas(Math.max(6, L.durs[i] * pps), 54);
			drawStrip(strip, c, m);
			strip.className = 've-strip';
			b.appendChild(strip);
			const label = document.createElement('span');
			label.className = 've-clip-name';
			label.textContent = (c.speed !== 1 ? c.speed + '× · ' : '') + (c.muted ? '🔇 ' : '') + m.name;
			b.appendChild(label);
			const d = document.createElement('span');
			d.className = 've-clip-dur';
			d.textContent = fmt(L.durs[i]);
			b.appendChild(d);
			addHandles(b, 'clip', c);
			laneVideo.appendChild(b);
			if(L.trans[i] > 0) {
				const tr = document.createElement('span');
				tr.className = 've-trans';
				tr.style.left = (L.starts[i] + L.trans[i] / 2) * pps + 'px';
				tr.title = transEl.options[transEl.selectedIndex].text + ' transition';
				tr.innerHTML = '<i class="fa-solid fa-right-left"></i>';
				laneVideo.appendChild(tr);
			}
		});

		if(!clips.length) laneVideo.innerHTML = '<span class="ve-lane-hint">Videos and photos</span>';

		laneImage.innerHTML = '';
		const irows = [];
		overlays.slice().sort((a, b) => a.start - b.start).forEach((o) => {
			let r = irows.findIndex((end) => end <= o.start + 1e-6);
			if(r < 0) {
				r = irows.length;
				irows.push(0);
			}
			irows[r] = o.end;
			const m = media.get(o.mediaId);
			const b = document.createElement('div');
			b.className = 've-iblock' + (isSel('image', o.id) ? ' active' : '');
			b.style.left = o.start * pps + 'px';
			b.style.width = Math.max(6, (o.end - o.start) * pps) + 'px';
			b.style.top = 4 + r * 30 + 'px';
			if(m.thumbs[0]) {
				const th = makeCanvas((24 * m.width) / m.height, 24);
				th.getContext('2d').drawImage(m.thumbs[0].c, 0, 0, th.width, th.height);
				th.className = 've-ithumb';
				b.appendChild(th);
			}
			const s = document.createElement('span');
			s.textContent = m.name;
			b.appendChild(s);
			addHandles(b, 'image', o);
			laneImage.appendChild(b);
		});

		laneImage.parentElement.style.height = Math.max(38, 8 + Math.max(1, irows.length) * 30) + 'px';
		if(!overlays.length) laneImage.innerHTML = '<span class="ve-lane-hint">Images on top (logos, stickers)</span>';

		laneText.innerHTML = '';
		const rows = [];
		texts.slice().sort((a, b) => a.start - b.start).forEach((tx) => {
			let r = rows.findIndex((end) => end <= tx.start + 1e-6);
			if(r < 0) {
				r = rows.length;
				rows.push(0);
			}
			rows[r] = tx.end;
			const b = document.createElement('div');
			b.className = 've-tblock' + (isSel('text', tx.id) ? ' active' : '');
			b.style.left = tx.start * pps + 'px';
			b.style.width = Math.max(6, (tx.end - tx.start) * pps) + 'px';
			b.style.top = 4 + r * 26 + 'px';
			const s = document.createElement('span');
			s.textContent = tx.text.replace(/\n/g, ' ') || 'Empty text';
			b.appendChild(s);
			addHandles(b, 'text', tx);
			laneText.appendChild(b);
		});

		laneText.parentElement.style.height = Math.max(34, 8 + Math.max(1, rows.length) * 26) + 'px';
		if(!texts.length) laneText.innerHTML = '<span class="ve-lane-hint">Text</span>';

		laneAudio.innerHTML = '';
		music.forEach((a) => {
			const m = media.get(a.mediaId);
			const b = document.createElement('div');
			b.className = 've-ablock' + (isSel('music', a.id) ? ' active' : '');
			b.style.left = a.start * pps + 'px';
			const w = Math.max(6, (a.out - a.in) * pps);
			b.style.width = w + 'px';
			if(m.peaks) {
				const wc = makeCanvas(w, 34);
				drawWave(wc, m, a);
				wc.className = 've-wave';
				b.appendChild(wc);
			}
			const s = document.createElement('span');
			s.className = 've-clip-name';
			s.textContent = m.name;
			b.appendChild(s);
			addHandles(b, 'music', a);
			laneAudio.appendChild(b);
		});
		if(!music.length) laneAudio.innerHTML = '<span class="ve-lane-hint">Music</span>';

		updateTime();
	}

	function renderRuler(width) {
		rulerEl.innerHTML = '';
		const steps = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
		const step = steps.find((s) => s * pps >= 70) || 600;
		const total = (width - LABEL_W) / pps;
		const frag = document.createDocumentFragment();
		for(let s = 0; s <= total; s += step) {
			const tick = document.createElement('span');
			tick.className = 've-tick';
			tick.style.left = LABEL_W + s * pps + 'px';
			tick.textContent = step < 1 ? fmt(s) : fmt(s, true);
			frag.appendChild(tick);
		}
		rulerEl.appendChild(frag);
	}

	function drawStrip(cv, c, m) {
		const g = cv.getContext('2d');
		g.fillStyle = '#2b2f3a';
		g.fillRect(0, 0, cv.width, cv.height);
		if(!m.thumbs.length) return;
		const tw = m.thumbs[0].c.width;
		for(let x = 0; x < cv.width; x += tw) {
			const st = c.in + ((x + tw / 2) / cv.width) * (c.out - c.in);
			let best = m.thumbs[0];
			for(const th of m.thumbs)
				if(Math.abs(th.t - st) < Math.abs(best.t - st)) best = th;
			g.drawImage(best.c, x, 0);
		}
	}

	function drawWave(cv, m, a) {
		const g = cv.getContext('2d');
		const p = m.peaks,
			n = cv.width;
		g.fillStyle = 'rgba(255,255,255,0.55)';
		for(let x = 0; x < n; x += 2) {
			const st = a.in + (x / n) * (a.out - a.in);
			const v = p[Math.min(p.length - 1, Math.floor(st * 50))] || 0;
			const h = Math.max(1, v * cv.height * 0.9);
			g.fillRect(x, (cv.height - h) / 2, 1.5, h);
		}
	}

	const isSel = (type, id) => sel && sel.type === type && sel.id === id;

	function addHandles(block, type, item) {
		const l = document.createElement('span');
		l.className = 've-h ve-h-l';
		const r = document.createElement('span');
		r.className = 've-h ve-h-r';
		block.append(l, r);
		block.addEventListener('pointerdown', (e) => startDrag(e, type, item, e.target === l ? 'l' : e.target === r ? 'r' : 'body', block));
	}

	let drag = null;

	function snapTargets(except) {
		const L = layout();
		const s = [0, t, L.total];
		clips.forEach((c, i) => s.push(L.starts[i], L.starts[i] + L.durs[i]));
		texts.forEach((x) => x !== except && s.push(x.start, x.end));
		overlays.forEach((x) => x !== except && s.push(x.start, x.end));
		music.forEach((x) => x !== except && s.push(x.start, x.start + x.out - x.in));
		return s;
	}

	function snap(v, targets) {
		const lim = 8 / pps;
		let best = v,
			d = lim;
		for(const s of targets)
			if(Math.abs(s - v) < d) {
				d = Math.abs(s - v);
				best = s;
			}
		return best;
	}

	function startDrag(e, type, item, part, block) {
		if(e.button !== 0) return;
		e.preventDefault();
		e.stopPropagation();
		if(playing) pause();
		const wasSel = isSel(type, item.id);
		sel = { type, id: item.id };
		drag = {
			type,
			item,
			part,
			x0: e.clientX,
			moved: false,
			orig: Object.assign({}, item),
			targets: snapTargets(item),
			block,
			wasSel
		};
		block.setPointerCapture && block.setPointerCapture(e.pointerId);
		renderInspector();
		if(!wasSel) {
			block.classList.add('active');
			laneVideo.querySelectorAll('.active').forEach((x) => x !== block && x.classList.remove('active'));
			laneText.querySelectorAll('.active').forEach((x) => x !== block && x.classList.remove('active'));
			laneImage.querySelectorAll('.active').forEach((x) => x !== block && x.classList.remove('active'));
			laneAudio.querySelectorAll('.active').forEach((x) => x !== block && x.classList.remove('active'));
			updateButtons();
		}
	}

	window.addEventListener('pointermove', (e) => {
		if(!drag) return;
		const dxPx = e.clientX - drag.x0;
		if(!drag.moved && Math.abs(dxPx) < 4) return;
		drag.moved = true;
		const dx = dxPx / pps;
		const o = drag.orig,
			it = drag.item;
		if(drag.type === 'clip') {
			const m = media.get(it.mediaId);
			const isImg = m.kind === 'image';
			if(drag.part === 'body') {
				
				const L = layout();
				const i = clips.indexOf(it);
				const x = L.starts[i] + L.durs[i] / 2 + dx;
				let to = 0;
				clips.forEach((c, j) => {
					if(c !== it && L.starts[j] + L.durs[j] / 2 < x) to++;
				});
				drag.to = to;
				drag.block.style.transform = 'translateX(' + dxPx + 'px)';
				drag.block.classList.add('dragging');
				showDrop(to);
				return;
			}
			if(isImg) {
				const len = drag.part === 'r' ? o.out + dx : o.out - dx;
				it.out = clamp(Math.round(len * 10) / 10, 0.5, 600);
			} else if(drag.part === 'l') {
				it.in = clamp(o.in + dx * o.speed, 0, o.out - 0.1 * o.speed);
			} else {
				it.out = clamp(o.out + dx * o.speed, o.in + 0.1 * o.speed, m.duration);
			}
		} else if(drag.type === 'text' || drag.type === 'image') {
			const len = o.end - o.start;
			if(drag.part === 'body') {
				let s = snap(o.start + dx, drag.targets);
				const e2 = snap(o.end + dx, drag.targets);
				if(e2 !== o.end + dx) s = e2 - len;
				it.start = Math.max(0, s);
				it.end = it.start + len;
			} else if(drag.part === 'l') it.start = clamp(snap(o.start + dx, drag.targets), 0, o.end - 0.3);
			else it.end = Math.max(o.start + 0.3, snap(o.end + dx, drag.targets));
		} else if(drag.type === 'music') {
			const m = media.get(it.mediaId);
			if(drag.part === 'body') it.start = Math.max(0, snap(o.start + dx, drag.targets));
			else if(drag.part === 'l') {
				const d = clamp(dx, -Math.min(o.in, o.start), o.out - o.in - 0.5);
				it.in = o.in + d;
				it.start = o.start + d;
			} else it.out = clamp(o.out + dx, o.in + 0.5, m.duration);
		}
		renderTimeline();
		
		drag.block = findBlock(drag.type, it) || drag.block;
		if(drag.type === 'clip' && drag.part !== 'body') {
			const L = layout();
			const i = clips.indexOf(it);
			t = drag.part === 'l' ? L.starts[i] : L.starts[i] + L.durs[i] - 0.001;
		}
		renderStill();
	});

	function findBlock(type, it) {
		const lane = type === 'clip' ? laneVideo : type === 'text' ? laneText : type === 'image' ? laneImage : laneAudio;
		return lane.querySelector('.active');
	}

	function showDrop(to) {
		let mk = laneVideo.querySelector('.ve-drop');
		if(!mk) {
			mk = document.createElement('span');
			mk.className = 've-drop';
			laneVideo.appendChild(mk);
		}
		const L = layout();
		const others = clips.filter((c) => c !== drag.item);
		let x = 0;
		if(to > 0) {
			const prev = others[to - 1];
			const i = clips.indexOf(prev);
			x = L.starts[i] + L.durs[i];
		}
		mk.style.left = x * pps - 2 + 'px';
	}

	window.addEventListener('pointerup', () => {
		if(!drag) return;
		const d = drag;
		drag = null;
		if(d.type === 'clip' && d.part === 'body' && d.moved && d.to != null) {
			const from = clips.indexOf(d.item);
			clips.splice(from, 1);
			clips.splice(d.to, 0, d.item);
		}
		if(d.moved) {
			commit();
			renderStill();
		} else if(d.part === 'body') {
			
			const L = layout();
			let time = t;
			if(d.type === 'clip') {
				const i = clips.indexOf(d.item);
				if(t < L.starts[i] || t >= L.starts[i] + L.durs[i]) time = L.starts[i];
			} else if(d.type === 'text' || d.type === 'image') {
				if(t < d.item.start || t >= d.item.end) time = d.item.start;
			}
			if(time !== t) seek(time);
			else renderStill();
		}
		refreshAll();
	});

	let scrubbing = false;

	function scrubTo(e) {
		const r = tlInner.getBoundingClientRect();
		seek((e.clientX - r.left - LABEL_W) / pps, true);
	}

	tlInner.addEventListener('pointerdown', (e) => {
		if(e.target.closest('.ve-clip, .ve-tblock, .ve-iblock, .ve-ablock')) return;
		if(e.button !== 0) return;
		scrubbing = true;
		scrubTo(e);
	});

	window.addEventListener('pointermove', (e) => scrubbing && scrubTo(e));
	window.addEventListener('pointerup', () => (scrubbing = false));

	function selected() {
		if(!sel) return null;
		const list = sel.type === 'clip' ? clips : sel.type === 'text' ? texts : sel.type === 'image' ? overlays : music;
		return list.find((x) => x.id === sel.id) || null;
	}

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

	function rangeInput(min, max, step, value, unit, onInput) {
		const w = document.createElement('div');
		w.className = 've-range';
		const r = document.createElement('input');
		r.type = 'range';
		r.min = min;
		r.max = max;
		r.step = step;
		r.value = value;
		const o = document.createElement('output');
		const show = () => (o.textContent = (+r.value).toFixed(step < 1 ? 1 : 0) + unit);
		show();
		r.addEventListener('input', () => {
			show();
			onInput(+r.value);
		});
		r.addEventListener('change', commit);
		w.append(r, o);
		return w;
	}

	function numInput(value, min, max, step, onChange) {
		const n = document.createElement('input');
		n.type = 'number';
		n.className = 've-num';
		n.min = min;
		n.max = max;
		n.step = step;
		n.value = (+value).toFixed(2);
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

	function check(label, value, onChange) {
		const l = document.createElement('label');
		l.className = 'bm-check';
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

	const live = () => {
		renderTimeline();
		renderStill();
	};

	function renderInspector() {
		inspector.innerHTML = '';
		const it = selected();
		if(!it) {
			const e = document.createElement('div');
			e.className = 've-insp-empty';
			e.textContent = 'Select a clip, text or music on the timeline to change it here.';
			inspector.appendChild(e);
			return;
		}
		if(sel.type === 'clip') clipInspector(it);
		else if(sel.type === 'text') textInspector(it);
		else if(sel.type === 'image') imageInspector(it);
		else musicInspector(it);
	}

	function clipInspector(c) {
		const m = media.get(c.mediaId);
		const img = m.kind === 'image';
		inspector.appendChild(head(img ? 'fa-regular fa-image' : 'fa-solid fa-film', m.name, img ? m.width + ' × ' + m.height + ' photo' : m.width + ' × ' + m.height + ' · ' + fmt(m.duration)));

		inspector.appendChild(section('Timing'));
		if(img) {
			inspector.appendChild(field('Show for (seconds)', numInput(c.out, 0.5, 600, 0.5, (v) => (c.out = v))));
		} else {
			const row = document.createElement('div');
			row.className = 've-row2';
			row.append(
				field('Start at', numInput(c.in, 0, m.duration, 0.1, (v) => (c.in = Math.min(v, c.out - 0.1)))),
				field('End at', numInput(c.out, 0, m.duration, 0.1, (v) => (c.out = Math.max(v, c.in + 0.1))))
			);
			inspector.appendChild(row);
			inspector.appendChild(field('Speed', selectInput([[0.25, '0.25× (slow motion)'], [0.5, '0.5×'], [0.75, '0.75×'], [1, '1× (normal)'], [1.25, '1.25×'], [1.5, '1.5×'], [2, '2×'], [3, '3×'], [4, '4× (time-lapse)']], c.speed, (v) => (c.speed = +v)), c.speed !== 1 ? 'The sound speeds up or slows down too.' : ''));

			inspector.appendChild(section('Sound'));
			inspector.appendChild(field('Volume', rangeInput(0, 200, 5, c.volume * 100, '%', (v) => {
				c.volume = v / 100;
			})));
			inspector.appendChild(check('Mute this clip', c.muted, (v) => (c.muted = v)));
			if(m.noAudio) {
				const n = document.createElement('small');
				n.className = 've-note';
				n.textContent = 'This clip has no sound.';
				inspector.appendChild(n);
			}
		}

		inspector.appendChild(section('Look'));
		inspector.appendChild(field('Brightness', rangeInput(0, 200, 5, c.brightness, '%', (v) => {
			c.brightness = v;
			renderStill();
		})));
		inspector.appendChild(field('Contrast', rangeInput(0, 200, 5, c.contrast, '%', (v) => {
			c.contrast = v;
			renderStill();
		})));
		inspector.appendChild(field('Saturation', rangeInput(0, 200, 5, c.saturation, '%', (v) => {
			c.saturation = v;
			renderStill();
		})));
		const looks = document.createElement('div');
		looks.className = 've-checks';
		looks.append(check('Black & white', c.bw, (v) => (c.bw = v)), check('Slow zoom in', c.zoom, (v) => (c.zoom = v)));
		inspector.appendChild(looks);

		const rot = document.createElement('div');
		rot.className = 've-btnrow';
		const mk = (icon, title, fn) => {
			const b = document.createElement('button');
			b.type = 'button';
			b.className = 've-mini';
			b.title = title;
			b.innerHTML = '<i class="' + icon + '"></i>';
			b.addEventListener('click', () => {
				fn();
				commit();
				refreshAll();
				renderStill();
			});
			return b;
		};
		rot.append(
			mk('fa-solid fa-rotate-left', 'Rotate left', () => (c.rotate = (c.rotate + 270) % 360)),
			mk('fa-solid fa-rotate-right', 'Rotate right', () => (c.rotate = (c.rotate + 90) % 360)),
			mk('fa-solid fa-left-right', 'Flip horizontally', () => (c.flip = !c.flip)),
			mk('fa-solid fa-arrow-rotate-left', 'Reset look', () => Object.assign(c, { brightness: 100, contrast: 100, saturation: 100, bw: false, rotate: 0, flip: false }))
		);
		inspector.appendChild(field('Rotate & flip', rot));
	}

	const FONTS = [['Arial', 'Arial'], ['Fraunces', 'Fraunces'], ['Georgia', 'Georgia'], ['Impact', 'Impact'], ['"Trebuchet MS"', 'Trebuchet MS'], ['Verdana', 'Verdana'], ['"Courier New"', 'Courier New'], ['"Times New Roman"', 'Times New Roman'], ['"Comic Sans MS"', 'Comic Sans MS']];

	function textInspector(tx) {
		inspector.appendChild(head('fa-solid fa-font', 'Text', fmt(tx.start) + ' – ' + fmt(tx.end)));
		const ta = document.createElement('textarea');
		ta.className = 've-textarea';
		ta.rows = 3;
		ta.value = tx.text;
		ta.addEventListener('input', () => {
			tx.text = ta.value;
			live();
		});
		ta.addEventListener('change', commit);
		inspector.appendChild(field('Text', ta));

		const row = document.createElement('div');
		row.className = 've-row2';
		row.append(field('Font', selectInput(FONTS, tx.font, (v) => (tx.font = v))),
			field('Style', selectInput([['plain', 'Plain'], ['shadow', 'Shadow'], ['box', 'Box behind'], ['outline', 'Outline']], tx.style, (v) => (tx.style = v))));
		inspector.appendChild(row);
		inspector.appendChild(field('Size', rangeInput(2, 25, 0.5, tx.size, '%', (v) => {
			tx.size = v;
			renderStill();
		})));

		const colors = document.createElement('div');
		colors.className = 've-btnrow';
		const col = (val, title, fn) => {
			const c = document.createElement('input');
			c.type = 'color';
			c.className = 've-color';
			c.value = val;
			c.title = title;
			c.addEventListener('input', () => {
				fn(c.value);
				renderStill();
			});
			c.addEventListener('change', commit);
			return c;
		};
		colors.append(col(tx.color, 'Text colour', (v) => (tx.color = v)), col(tx.boxColor, 'Box or outline colour', (v) => (tx.boxColor = v)));
		const tog = (label, key) => {
			const b = document.createElement('button');
			b.type = 'button';
			b.className = 've-mini' + (tx[key] ? ' active' : '');
			b.innerHTML = label;
			b.addEventListener('click', () => {
				tx[key] = !tx[key];
				b.classList.toggle('active', tx[key]);
				commit();
				renderStill();
			});
			return b;
		};
		colors.append(tog('<b>B</b>', 'bold'), tog('<i>I</i>', 'italic'));
		['left', 'center', 'right'].forEach((al) => {
			const b = document.createElement('button');
			b.type = 'button';
			b.className = 've-mini' + (tx.align === al ? ' active' : '');
			b.title = 'Align ' + al;
			b.innerHTML = '<i class="fa-solid fa-align-' + al + '"></i>';
			b.addEventListener('click', () => {
				tx.align = al;
				commit();
				renderInspector();
				renderStill();
			});
			colors.appendChild(b);
		});
		inspector.appendChild(field('Colour & format', colors));

		const pos = document.createElement('div');
		pos.className = 've-btnrow';
		[['Top', 0.14], ['Middle', 0.5], ['Bottom', 0.84]].forEach(([n, y]) => {
			const b = document.createElement('button');
			b.type = 'button';
			b.className = 've-mini ve-mini-text';
			b.textContent = n;
			b.addEventListener('click', () => {
				tx.y = y;
				tx.x = tx.align === 'left' ? 0.06 : tx.align === 'right' ? 0.94 : 0.5;
				commit();
				renderStill();
			});
			pos.appendChild(b);
		});
		inspector.appendChild(field('Position', pos, 'Or drag the text on the video.'));

		const row2 = document.createElement('div');
		row2.className = 've-row2';
		row2.append(field('Show from', numInput(tx.start, 0, 36000, 0.1, (v) => (tx.start = Math.min(v, tx.end - 0.3)))),
			field('Until', numInput(tx.end, 0.3, 36000, 0.1, (v) => (tx.end = Math.max(v, tx.start + 0.3)))));
		inspector.appendChild(row2);
		inspector.appendChild(field('Animation', selectInput([['none', 'None'], ['fade', 'Fade in & out'], ['pop', 'Pop in'], ['slide', 'Slide up'], ['type', 'Typewriter']], tx.anim, (v) => (tx.anim = v))));
	}

	function imageInspector(o) {
		const m = media.get(o.mediaId);
		inspector.appendChild(head('fa-regular fa-image', m.name, m.width + ' × ' + m.height + ' · on top of the video'));
		inspector.appendChild(field('Size', rangeInput(3, 100, 1, Math.round(o.w * 100), '%', (v) => {
			o.w = v / 100;
			renderStill();
		}), 'Or drag the corner handle on the video.'));
		inspector.appendChild(field('Opacity', rangeInput(5, 100, 5, Math.round(o.opacity * 100), '%', (v) => {
			o.opacity = v / 100;
			renderStill();
		})));
		inspector.appendChild(field('Rounded corners', rangeInput(0, 100, 5, o.radius, '%', (v) => {
			o.radius = v;
			renderStill();
		}), '100% makes a circle from a square picture.'));
		inspector.appendChild(field('Rotate', rangeInput(-180, 180, 1, o.rotate, '°', (v) => {
			o.rotate = v;
			renderStill();
		})));
		inspector.appendChild(check('Drop shadow', o.shadow, (v) => (o.shadow = v)));

		const pos = document.createElement('div');
		pos.className = 've-btnrow';
		const ratio = projectRatio();
		const hFrac = ((o.w * m.height) / m.width) * ratio;
		const mx = 0.04,
			my = 0.04 * ratio;
		[['fa-solid fa-arrow-up-left', 'Top left', mx + o.w / 2, my + hFrac / 2],
			['fa-solid fa-arrow-up-right', 'Top right', 1 - mx - o.w / 2, my + hFrac / 2],
			['fa-solid fa-expand', 'Centre', 0.5, 0.5],
			['fa-solid fa-arrow-down-left', 'Bottom left', mx + o.w / 2, 1 - my - hFrac / 2],
			['fa-solid fa-arrow-down-right', 'Bottom right', 1 - mx - o.w / 2, 1 - my - hFrac / 2]
		].forEach(([icon, title, x, y]) => {
			const b = document.createElement('button');
			b.type = 'button';
			b.className = 've-mini';
			b.title = title;
			b.innerHTML = '<i class="' + icon + '"></i>';
			b.addEventListener('click', () => {
				o.x = x;
				o.y = y;
				commit();
				renderStill();
			});
			pos.appendChild(b);
		});
		inspector.appendChild(field('Position', pos, 'Or drag the image on the video.'));

		const row = document.createElement('div');
		row.className = 've-row2';
		row.append(field('Show from', numInput(o.start, 0, 36000, 0.1, (v) => (o.start = Math.min(v, o.end - 0.3)))),
			field('Until', numInput(o.end, 0.3, 36000, 0.1, (v) => (o.end = Math.max(v, o.start + 0.3)))));
		inspector.appendChild(row);
		const whole = document.createElement('button');
		whole.type = 'button';
		whole.className = 'btn btn-secondary-outlined btn-sm mb-3';
		whole.innerHTML = '<i class="fa-solid fa-arrows-left-right-to-line me-2"></i>Show for the whole video';
		whole.addEventListener('click', () => {
			const L = layout();
			o.start = 0;
			o.end = Math.max(L.videoEnd || L.total, 0.5);
			commit();
			refreshAll();
			renderStill();
		});
		inspector.appendChild(whole);
		inspector.appendChild(field('Animation', selectInput([['none', 'None'], ['fade', 'Fade in & out'], ['pop', 'Pop in'], ['slide', 'Slide up']], o.anim, (v) => (o.anim = v))));
	}

	function musicInspector(a) {
		const m = media.get(a.mediaId);
		inspector.appendChild(head('fa-solid fa-music', m.name, fmt(m.duration) + (m.noAudio ? ' · no sound found' : '')));
		inspector.appendChild(field('Volume', rangeInput(0, 200, 5, a.volume * 100, '%', (v) => (a.volume = v / 100))));
		const row = document.createElement('div');
		row.className = 've-row2';
		row.append(field('Starts at', numInput(a.start, 0, 36000, 0.1, (v) => (a.start = v))),
			field('Length', numInput(a.out - a.in, 0.5, m.duration - a.in, 0.1, (v) => (a.out = a.in + v))));
		inspector.appendChild(row);
		inspector.appendChild(field('Skip the first (seconds)', numInput(a.in, 0, m.duration - 0.5, 0.1, (v) => {
			const len = a.out - a.in;
			a.in = v;
			a.out = Math.min(m.duration, v + len);
		})));
		const row2 = document.createElement('div');
		row2.className = 've-row2';
		row2.append(field('Fade in', numInput(a.fadeIn, 0, 10, 0.5, (v) => (a.fadeIn = v))),
			field('Fade out', numInput(a.fadeOut, 0, 10, 0.5, (v) => (a.fadeOut = v))));
		inspector.appendChild(row2);
		const fit = document.createElement('button');
		fit.type = 'button';
		fit.className = 'btn btn-secondary-outlined btn-sm';
		fit.innerHTML = '<i class="fa-solid fa-arrows-left-right-to-line me-2"></i>Fit to video length';
		fit.addEventListener('click', () => {
			const L = layout();
			if(!L.total) return;
			a.start = 0;
			a.out = Math.min(m.duration, a.in + L.total);
			commit();
			refreshAll();
		});
		inspector.appendChild(fit);
	}

	let textDrag = null;

	function canvasPoint(e) {
		const r = canvas.getBoundingClientRect();
		return { x: ((e.clientX - r.left) / r.width) * canvas.width, y: ((e.clientY - r.top) / r.height) * canvas.height };
	}

	canvas.addEventListener('pointerdown', (e) => {
		const p = canvasPoint(e);
		const pad = Math.max(10, canvas.width / 60) / 2;
		const hit = textBoxes.slice().reverse().find((b) => p.x >= b.x - pad && p.x <= b.x + b.w + pad && p.y >= b.y - pad && p.y <= b.y + b.h + pad);
		if(!hit) {
			if(clips.length) playing ? pause() : play();
			return;
		}
		if(playing) pause();
		const isImg = hit.kind === 'image';
		const tx = (isImg ? overlays : texts).find((x) => x.id === hit.id);
		sel = { type: isImg ? 'image' : 'text', id: tx.id };
		
		const hs = Math.max(10, canvas.width / 60);
		const corner = isImg && Math.abs(p.x - (hit.x + hit.w)) < hs && Math.abs(p.y - (hit.y + hit.h)) < hs;
		textDrag = { tx, p0: p, x0: tx.x, y0: tx.y, w0: tx.w, resize: corner, moved: false };
		canvas.setPointerCapture(e.pointerId);
		refreshAll();
		drawNow();
	});

	canvas.addEventListener('pointermove', (e) => {
		const p = canvasPoint(e);
		if(!textDrag) {
			const hs = Math.max(10, canvas.width / 60);
			const onCorner = sel && sel.type === 'image' && textBoxes.some((b) => b.id === sel.id && Math.abs(p.x - (b.x + b.w)) < hs && Math.abs(p.y - (b.y + b.h)) < hs);
			canvas.style.cursor = onCorner ? 'nwse-resize' : textBoxes.some((b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) ? 'move' : 'pointer';
			return;
		}
		textDrag.moved = true;
		if(textDrag.resize) {
			
			const cx = textDrag.x0 * canvas.width;
			const dx0 = textDrag.p0.x - cx,
				dx1 = p.x - cx;
			textDrag.tx.w = clamp((textDrag.w0 * Math.abs(dx1)) / Math.max(4, Math.abs(dx0)), 0.03, 1.5);
			drawNow();
			return;
		}
		let x = textDrag.x0 + (p.x - textDrag.p0.x) / canvas.width,
			y = textDrag.y0 + (p.y - textDrag.p0.y) / canvas.height;
		
		if(Math.abs(x - 0.5) < 0.015) x = 0.5;
		if(Math.abs(y - 0.5) < 0.015) y = 0.5;
		textDrag.tx.x = clamp(x, 0, 1);
		textDrag.tx.y = clamp(y, 0, 1);
		drawNow();
	});

	canvas.addEventListener('pointerup', () => {
		if(textDrag && textDrag.moved) {
			commit();
			renderInspector();
		}
		textDrag = null;
	});

	const history = [],
		future = [];
	let lastSnap = '';

	function snapshot() {
		return JSON.stringify({ clips, overlays, texts, music });
	}

	function commit() {
		const s = snapshot();
		if(s === lastSnap) return;
		if(lastSnap) history.push(lastSnap);
		if(history.length > 100) history.shift();
		future.length = 0;
		lastSnap = s;
		updateButtons();
	}

	function restore(s) {
		const o = JSON.parse(s);
		clips = o.clips;
		texts = o.texts;
		overlays = o.overlays || [];
		music = o.music;
		lastSnap = s;
		if(sel && !selected()) sel = null;
		const ids = new Set([...clips.map((c) => c.id), ...music.map((a) => a.id)]);
		els.forEach((el, id) => {
			if(!ids.has(id)) {
				el.pause();
				els.delete(id);
			}
		});
		refreshAll();
		seek(t);
	}

	function undo() {
		if(!history.length) return;
		future.push(lastSnap);
		restore(history.pop());
	}

	function redo() {
		if(!future.length) return;
		history.push(lastSnap);
		restore(future.pop());
	}

	function splitAtPlayhead() {
		const L = layout();
		if(sel && (sel.type === 'text' || sel.type === 'image')) {
			const tx = selected();
			if(t <= tx.start + 0.1 || t >= tx.end - 0.1) return;
			const b = Object.assign({}, tx, { id: newId(sel.type === 'text' ? 't' : 'i'), start: t });
			tx.end = t;
			(sel.type === 'text' ? texts : overlays).push(b);
		} else if(sel && sel.type === 'music') {
			const a = selected();
			const local = t - a.start;
			if(local <= 0.3 || local >= a.out - a.in - 0.3) return;
			const b = Object.assign({}, a, { id: newId('a'), start: t, in: a.in + local, fadeIn: 0 });
			a.out = a.in + local;
			a.fadeOut = 0;
			music.push(b);
		} else {
			
			let i = -1;
			for(let k = 0; k < clips.length; k++)
				if(t > L.starts[k] + 0.05 && t < L.starts[k] + L.durs[k] - 0.05) i = k;
			if(i < 0) return;
			const c = clips[i];
			const cut = srcTime(c, L.starts[i], t);
			const b = Object.assign({}, c, { id: newId('c'), in: cut });
			if(media.get(c.mediaId).kind === 'image') {
				const first = t - L.starts[i];
				b.in = 0;
				b.out = c.out - first;
				c.out = first;
			} else c.out = cut;
			clips.splice(i + 1, 0, b);
			sel = { type: 'clip', id: b.id };
		}
		commit();
		refreshAll();
		renderStill();
	}

	function duplicate() {
		const it = selected();
		if(!it) return;
		if(sel.type === 'clip') {
			const b = Object.assign({}, it, { id: newId('c') });
			clips.splice(clips.indexOf(it) + 1, 0, b);
			sel.id = b.id;
		} else if(sel.type === 'text' || sel.type === 'image') {
			const len = it.end - it.start;
			const b = Object.assign({}, it, { id: newId(sel.type === 'text' ? 't' : 'i'), start: it.end, end: it.end + len });
			(sel.type === 'text' ? texts : overlays).push(b);
			sel.id = b.id;
		} else {
			const b = Object.assign({}, it, { id: newId('a'), start: it.start + it.out - it.in });
			music.push(b);
			sel.id = b.id;
		}
		commit();
		refreshAll();
		renderStill();
	}

	function removeSelected() {
		const it = selected();
		if(!it) return;
		if(sel.type === 'clip') clips = clips.filter((x) => x !== it);
		else if(sel.type === 'text') texts = texts.filter((x) => x !== it);
		else if(sel.type === 'image') overlays = overlays.filter((x) => x !== it);
		else music = music.filter((x) => x !== it);
		const el = els.get(it.id);
		if(el) {
			el.pause();
			els.delete(it.id);
		}
		sel = null;
		commit();
		const L = layout();
		if(t > L.total) t = L.total;
		refreshAll();
		renderStill();
		summary();
	}

	function clearAll() {
		if(playing) pause();
		els.forEach((el) => el.pause());
		els.clear();
		media.forEach((m) => URL.revokeObjectURL(m.url));
		media.clear();
		clips = [];
		texts = [];
		overlays = [];
		music = [];
		sel = null;
		t = 0;
		history.length = future.length = 0;
		lastSnap = '';
		clearError();
		commit();
		refreshAll();
		drawNow();
		summary();
	}

	function updateButtons() {
		const has = clips.length > 0;
		const L = layout();
		btn.exp.disabled = !L.total;
		btn.clear.disabled = !media.size;
		btn.split.disabled = !has && !texts.length && !overlays.length && !music.length;
		btn.dup.disabled = btn.del.disabled = !selected();
		btn.text.disabled = !L.total && !has;
		btn.undo.disabled = !history.length;
		btn.redo.disabled = !future.length;
		playBtn.disabled = backBtn.disabled = fwdBtn.disabled = seekEl.disabled = !L.total;
		emptyEl.classList.toggle('is-hidden', has || texts.length > 0 || overlays.length > 0);
		stage.classList.toggle('compact', media.size > 0);
	}

	function refreshAll() {
		renderTimeline();
		renderInspector();
		updateButtons();
		summary();
	}

	function summary() {
		if(!media.size) return setStatus('Add a video or image to get started');
		const L = layout();
		const parts = [clips.length + ' clip' + (clips.length === 1 ? '' : 's')];
		if(overlays.length) parts.push(overlays.length + ' image' + (overlays.length === 1 ? '' : 's'));
		if(texts.length) parts.push(texts.length + ' text' + (texts.length === 1 ? '' : 's'));
		if(music.length) parts.push('music');
		setStatus(fmt(L.total) + ' · ' + parts.join(' · '));
	}

	const expBox = $('veExport'),
		expTitle = $('veExpTitle'),
		expBar = $('veExpBar'),
		expText = $('veExpText'),
		expVideo = $('veExpVideo'),
		expCancel = $('veExpCancel'),
		expDl = $('veExpDownload');
	let exporting = false,
		cancelled = false,
		lastUrl = null;

	async function pickVideoCodec(w, h, fps, bitrate) {
		const list = [
			['avc', h * w > 1920 * 1088 || fps > 30 ? 'avc1.640033' : 'avc1.640028'],
			['avc', 'avc1.4d0028'],
			['avc', 'avc1.42001f'],
			['vp9', 'vp09.00.40.08'],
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

	async function renderAudio(L) {
		const total = L.total;
		const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
		const ac = new OAC(2, Math.max(1, Math.ceil(total * 48000)), 48000);
		let any = false;
		const type = transEl.value;
		for(let i = 0; i < clips.length; i++) {
			const c = clips[i],
				m = media.get(c.mediaId);
			if(m.kind !== 'video' || c.muted || c.volume <= 0) continue;
			const buf = await getAudio(m);
			if(!buf) continue;
			any = true;
			const src = ac.createBufferSource();
			src.buffer = buf;
			src.playbackRate.value = c.speed;
			const g = ac.createGain();
			const s = L.starts[i],
				d = L.durs[i];
			const T1 = type !== 'none' ? L.trans[i] || 0 : 0,
				T2 = type !== 'none' ? L.trans[i + 1] || 0 : 0;
			g.gain.setValueAtTime(T1 ? 0 : c.volume, s);
			if(T1) g.gain.linearRampToValueAtTime(c.volume, s + T1);
			if(T2) {
				g.gain.setValueAtTime(c.volume, s + d - T2);
				g.gain.linearRampToValueAtTime(0, s + d);
			}
			src.connect(g).connect(ac.destination);
			src.start(s, c.in);
			src.stop(s + d);
		}
		for(const a of music) {
			const m = media.get(a.mediaId);
			const buf = await getAudio(m);
			if(!buf) continue;
			any = true;
			const src = ac.createBufferSource();
			src.buffer = buf;
			const g = ac.createGain();
			const len = a.out - a.in,
				end = a.start + len;
			g.gain.setValueAtTime(a.fadeIn > 0 ? 0 : a.volume, a.start);
			if(a.fadeIn > 0) g.gain.linearRampToValueAtTime(a.volume, a.start + Math.min(a.fadeIn, len / 2));
			if(a.fadeOut > 0) {
				g.gain.setValueAtTime(a.volume, Math.max(a.start, end - a.fadeOut));
				g.gain.linearRampToValueAtTime(0, end);
			}
			src.connect(g).connect(ac.destination);
			src.start(a.start, a.in);
			src.stop(Math.min(end, total));
		}
		if(!any) return null;
		return ac.startRendering();
	}

	function expProgress(p, text) {
		expBar.style.width = Math.round(clamp(p, 0, 1) * 100) + '%';
		if(text) expText.textContent = text;
	}

	async function exportVideo() {
		clearError();
		if(!window.VideoEncoder || !window.VideoFrame) {
			showError('Exporting needs a browser with WebCodecs: Chrome or Edge 94+, Safari 16.4+ or Firefox 130+. Please update your browser or open this page in Chrome.');
			return;
		}
		if(!window.Mp4Muxer) {
			showError('The MP4 writer did not load. Check that assets/vendors/mp4-muxer/mp4-muxer.min.js exists.');
			return;
		}
		if(playing) pause();
		const L = layout();
		if(!L.total) return;
		const fps = +fpsEl.value;
		const size = projectSize(+qualityEl.value);
		const W = size.w,
			H = size.h;
		const bitrate = Math.round(W * H * fps * 0.14);

		exporting = true;
		cancelled = false;
		expBox.classList.remove('is-hidden');
		expVideo.classList.add('is-hidden');
		expDl.classList.add('is-hidden');
		expCancel.textContent = 'Cancel';
		expTitle.textContent = 'Exporting your video';
		expProgress(0, 'Getting ready…');

		let encoder = null,
			aEncoder = null;
		try {
			const vc = await pickVideoCodec(W, H, fps, bitrate);
			if(!vc) throw new Error('This browser cannot encode video at ' + W + ' × ' + H + '. Try a lower export size.');
			const acodec = await pickAudioCodec();

			expProgress(0.01, 'Mixing the sound…');
			const audio = acodec ? await renderAudio(L) : null;
			if(cancelled) throw new Error('cancel');

			const target = new Mp4Muxer.ArrayBufferTarget();
			const muxer = new Mp4Muxer.Muxer({
				target,
				video: { codec: vc.mux, width: W, height: H, frameRate: fps },
				audio: audio ? { codec: acodec.mux, numberOfChannels: 2, sampleRate: 48000 } : undefined,
				fastStart: 'in-memory',
				firstTimestampBehavior: 'offset'
			});

			let encErr = null;
			encoder = new VideoEncoder({
				output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
				error: (e) => (encErr = e)
			});
			encoder.configure(vc.cfg);

			
			if(audio) {
				aEncoder = new AudioEncoder({
					output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
					error: (e) => (encErr = e)
				});
				aEncoder.configure(acodec.cfg);
				const block = 4800;
				const ch0 = audio.getChannelData(0),
					ch1 = audio.numberOfChannels > 1 ? audio.getChannelData(1) : ch0;
				for(let s = 0; s < audio.length; s += block) {
					const n = Math.min(block, audio.length - s);
					const data = new Float32Array(n * 2);
					data.set(ch0.subarray(s, s + n), 0);
					data.set(ch1.subarray(s, s + n), n);
					const ad = new AudioData({ format: 'f32-planar', sampleRate: 48000, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((s / 48000) * 1e6), data });
					aEncoder.encode(ad);
					ad.close();
				}
				await aEncoder.flush();
			}

			const work = makeCanvas(W, H);
			const g = work.getContext('2d', { alpha: false });
			const frames = Math.max(1, Math.round(L.total * fps));
			const started = performance.now();
			for(let f = 0; f < frames; f++) {
				if(cancelled) throw new Error('cancel');
				if(encErr) throw encErr;
				const time = f / fps;
				await seekAll(time, 4000);
				compose(g, W, H, time, false);
				const frame = new VideoFrame(work, { timestamp: Math.round(time * 1e6), duration: Math.round(1e6 / fps) });
				encoder.encode(frame, { keyFrame: f % (fps * 2) === 0 });
				frame.close();
				while(encoder.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 4));
				if(f % 5 === 0) {
					const el = (performance.now() - started) / 1000;
					const left = f > 10 ? (el / f) * (frames - f) : 0;
					expProgress(0.03 + 0.95 * (f / frames), 'Frame ' + (f + 1) + ' of ' + frames + (left ? ' · about ' + Math.ceil(left) + ' s left' : ''));
				}
			}
			await encoder.flush();
			if(encErr) throw encErr;
			muxer.finalize();
			encoder.close();
			if(aEncoder) aEncoder.close();

			const blob = new Blob([target.buffer], { type: 'video/mp4' });
			if(lastUrl) URL.revokeObjectURL(lastUrl);
			lastUrl = URL.createObjectURL(blob);
			const name = (media.get(clips[0] ? clips[0].mediaId : [...media.keys()][0]).name.replace(/\.[^.]+$/, '') || 'video') + '-edited.mp4';
			expDl.href = lastUrl;
			expDl.download = name;
			expDl.classList.remove('is-hidden');
			expVideo.src = lastUrl;
			expVideo.classList.remove('is-hidden');
			expTitle.textContent = 'Your video is ready';
			expCancel.textContent = 'Close';
			expProgress(1, name + ' · ' + W + ' × ' + H + ' · ' + fps + ' fps · ' + (blob.size / 1048576).toFixed(1) + ' MB' +
				(vc.mux !== 'avc' ? ' · ' + vc.mux.toUpperCase() + ' video (H.264 is not available in this browser)' : '') +
				(!acodec && (clips.length || music.length) ? ' · no sound (this browser cannot encode audio)' : ''));
			setStatus('Exported ' + name);
		} catch (e) {
			try {
				if(encoder && encoder.state !== 'closed') encoder.close();
				if(aEncoder && aEncoder.state !== 'closed') aEncoder.close();
			} catch (x) {}
			if(String(e && e.message) === 'cancel') {
				expBox.classList.add('is-hidden');
				setStatus('Export cancelled');
			} else {
				expBox.classList.add('is-hidden');
				showError('The export stopped: ' + ((e && e.message) || e) + ' Try a lower export size or frame rate.');
			}
		}
		exporting = false;
		renderStill();
	}

	expCancel.addEventListener('click', () => {
		if(exporting) cancelled = true;
		else {
			expBox.classList.add('is-hidden');
			expVideo.pause();
		}
	});

	stage.addEventListener('click', () => fileInput.click());
	btn.add.addEventListener('click', () => fileInput.click());
	btn.music.addEventListener('click', () => musicInput.click());
	btn.image.addEventListener('click', () => imageInput.click());
	imageInput.addEventListener('change', () => {
		addFiles(imageInput.files, false, true);
		imageInput.value = '';
	});

	fileInput.addEventListener('change', () => {
		addFiles(fileInput.files);
		fileInput.value = '';
	});

	musicInput.addEventListener('change', () => {
		addFiles(musicInput.files, true);
		musicInput.value = '';
	});

	['dragenter', 'dragover'].forEach((ev) => stage.addEventListener(ev, (e) => {
		e.preventDefault();
		stage.classList.add('drag');
	}));

	['dragleave', 'drop'].forEach((ev) => stage.addEventListener(ev, (e) => {
		e.preventDefault();
		stage.classList.remove('drag');
	}));

	stage.addEventListener('drop', (e) => addFiles(e.dataTransfer.files));
	
	[tlEl, screenEl].forEach((z) => {
		z.addEventListener('dragover', (e) => e.preventDefault());
		z.addEventListener('drop', (e) => {
			e.preventDefault();
			addFiles(e.dataTransfer.files);
		});
	});

	playBtn.addEventListener('click', () => (playing ? pause() : play()));
	backBtn.addEventListener('click', () => seek(t - 5, true));
	fwdBtn.addEventListener('click', () => seek(t + 5, true));
	seekEl.addEventListener('input', () => seek(+seekEl.value, true));

	btn.clear.addEventListener('click', clearAll);
	btn.exp.addEventListener('click', exportVideo);
	btn.undo.addEventListener('click', undo);
	btn.redo.addEventListener('click', redo);
	btn.split.addEventListener('click', splitAtPlayhead);
	btn.dup.addEventListener('click', duplicate);
	btn.del.addEventListener('click', removeSelected);
	btn.text.addEventListener('click', addText);

	zoomEl.addEventListener('input', () => {
		pps = +zoomEl.value;
		renderTimeline();
	});

	[aspectEl, fitEl, transEl].forEach((el) => el.addEventListener('change', () => {
		refreshAll();
		renderStill();
		summary();
	}));
	bgEl.addEventListener('input', renderStill);

	document.addEventListener('keydown', (e) => {
		if(exporting || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.isContentEditable) return;
		const fps = +fpsEl.value;
		if((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
			e.preventDefault();
			e.shiftKey ? redo() : undo();
		} else if((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
			e.preventDefault();
			redo();
		} else if(e.key === ' ') {
			if(!layout().total) return;
			e.preventDefault();
			playing ? pause() : play();
		} else if(e.key.toLowerCase() === 's' && !e.ctrlKey && !e.metaKey) {
			splitAtPlayhead();
		} else if(e.key.toLowerCase() === 'd' && !e.ctrlKey && !e.metaKey) {
			duplicate();
		} else if(e.key === 'Delete' || e.key === 'Backspace') {
			if(selected()) {
				e.preventDefault();
				removeSelected();
			}
		} else if(e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
			e.preventDefault();
			const step = e.shiftKey ? 1 : 1 / fps;
			seek(t + (e.key === 'ArrowLeft' ? -step : step), true);
		}
	});

	window.addEventListener('resize', renderTimeline);

	commit();
	drawNow();
	refreshAll();
})();