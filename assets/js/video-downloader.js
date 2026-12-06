/*
 * Matte — Video Downloader
 *
 * Three ways a link is handled:
 *  1. Platform links (YouTube, TikTok, Instagram, X, …) go through a cobalt
 *     server (https://github.com/imputnet/cobalt). Browsers can't read those
 *     sites directly, so a server is required for them. Set yours in
 *     DEFAULT_SERVER below. Visitors can't see or change it.
 *  2. Direct media links (.mp4, .webm, .mp3 …) and HLS streams (.m3u8) are
 *     downloaded in the browser. HLS segments are joined (and AES-128
 *     decrypted if needed) and turned into an MP4 with ffmpeg.wasm.
 *  3. Any other page is read through MatteFetch (fetch-page.js) and scanned
 *     for a video file or stream.
 */
(function() {
	'use strict';

	const DEFAULT_SERVER = 'https://cobalt.urbanhouseholds.com/';

	const DEFAULT_KEY = '';

	const FF_VENDOR = 'assets/vendors/ffmpeg/';
	const HLS_PARALLEL = 4;

	const SERVICES = [
		{ id: 'youtube',     name: 'YouTube',     icon: 'fa-brands fa-youtube',       hosts: ['youtube.com', 'youtu.be', 'youtube-nocookie.com'] },
		{ id: 'tiktok',      name: 'TikTok',      icon: 'fa-brands fa-tiktok',        hosts: ['tiktok.com'] },
		{ id: 'instagram',   name: 'Instagram',   icon: 'fa-brands fa-instagram',     hosts: ['instagram.com', 'ddinstagram.com'] },
		{ id: 'twitter',     name: 'X',           icon: 'fa-brands fa-x-twitter',     hosts: ['x.com', 'twitter.com', 'vxtwitter.com', 'fixvx.com'] },
		{ id: 'facebook',    name: 'Facebook',    icon: 'fa-brands fa-facebook',      hosts: ['facebook.com', 'fb.watch', 'fb.com'] },
		{ id: 'vimeo',       name: 'Vimeo',       icon: 'fa-brands fa-vimeo-v',       hosts: ['vimeo.com'] },
		{ id: 'reddit',      name: 'Reddit',      icon: 'fa-brands fa-reddit-alien',  hosts: ['reddit.com', 'redd.it', 'v.redd.it'] },
		{ id: 'twitch',      name: 'Twitch',      icon: 'fa-brands fa-twitch',        hosts: ['twitch.tv'] },
		{ id: 'dailymotion', name: 'Dailymotion', icon: 'fa-brands fa-dailymotion',   hosts: ['dailymotion.com', 'dai.ly'] },
		{ id: 'soundcloud',  name: 'SoundCloud',  icon: 'fa-brands fa-soundcloud',    hosts: ['soundcloud.com', 'snd.sc'] },
		{ id: 'pinterest',   name: 'Pinterest',   icon: 'fa-brands fa-pinterest',     hosts: ['pinterest.com', 'pin.it'] },
		{ id: 'bluesky',     name: 'Bluesky',     icon: 'fa-brands fa-bluesky',       hosts: ['bsky.app'] },
		{ id: 'snapchat',    name: 'Snapchat',    icon: 'fa-brands fa-snapchat',      hosts: ['snapchat.com'] },
		{ id: 'tumblr',      name: 'Tumblr',      icon: 'fa-brands fa-tumblr',        hosts: ['tumblr.com'] },
		{ id: 'bilibili',    name: 'Bilibili',    icon: 'fa-brands fa-bilibili',      hosts: ['bilibili.com', 'bilibili.tv', 'b23.tv'] },
		{ id: 'vk',          name: 'VK',          icon: 'fa-brands fa-vk',            hosts: ['vk.com', 'vkvideo.ru', 'vk.ru'] },
		{ id: 'ok',          name: 'OK',          icon: 'fa-brands fa-odnoklassniki', hosts: ['ok.ru'] },
		{ id: 'streamable',  name: 'Streamable',  icon: 'fa-regular fa-film',         hosts: ['streamable.com'] },
		{ id: 'loom',        name: 'Loom',        icon: 'fa-regular fa-film',         hosts: ['loom.com'] },
		{ id: 'rutube',      name: 'Rutube',      icon: 'fa-regular fa-film',         hosts: ['rutube.ru'] },
		{ id: 'newgrounds',  name: 'Newgrounds',  icon: 'fa-regular fa-film',         hosts: ['newgrounds.com'] },
		{ id: 'xiaohongshu', name: 'Xiaohongshu', icon: 'fa-regular fa-film',         hosts: ['xiaohongshu.com', 'xhslink.com'] }
	];

	const MEDIA_EXT = {
		mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mkv: 'video/x-matroska',
		avi: 'video/x-msvideo', mpg: 'video/mpeg', mpeg: 'video/mpeg', ts: 'video/mp2t', '3gp': 'video/3gpp', ogv: 'video/ogg',
		mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', opus: 'audio/opus', wav: 'audio/wav', flac: 'audio/flac',
		gif: 'image/gif'
	};

	const ERRORS = {
		'auth.api-key.missing': 'The download server needs an API key. Please try again later.',
		'auth.api-key.invalid_key': 'The API key was not accepted by the server.',
		'auth.api-key.invalid': 'The API key was not accepted by the server.',
		'auth.jwt.missing': 'The download server isn\'t accepting requests right now. Please try again later.',
		'auth.jwt.invalid': 'The download server isn\'t accepting requests right now. Please try again later.',
		'auth.turnstile.missing': 'The download server isn\'t accepting requests right now. Please try again later.',
		'link.invalid': 'That link doesn\'t look right. Copy it again from the address bar or the share button.',
		'link.unsupported': 'This site isn\'t supported by the download server.',
		'service.unsupported': 'This site isn\'t supported by the download server.',
		'service.disabled': 'This site is turned off on the download server.',
		'content.too_long': 'The video is longer than this server allows.',
		'content.video.unavailable': 'The video is unavailable. It may be private, deleted or blocked in the server\'s country.',
		'content.video.live': 'Live streams can\'t be downloaded while they are live.',
		'content.video.private': 'This video is private.',
		'content.video.age': 'This video is age-restricted.',
		'content.video.region': 'This video is blocked in the server\'s country.',
		'content.post.unavailable': 'The post is unavailable or has no video.',
		'content.post.private': 'This post is private.',
		'content.post.age': 'This post is age-restricted.',
		'fetch.fail': 'The server couldn\'t reach the site. Try again in a moment.',
		'fetch.critical': 'The server couldn\'t read this video. Try another quality or try again later.',
		'fetch.empty': 'The site returned nothing for this link.',
		'fetch.rate': 'The site is limiting the server right now. Try again later.',
		'fetch.short_link': 'The short link couldn\'t be opened. Paste the full link instead.',
		'rate_exceeded': 'Too many requests. Wait a minute and try again.',
		'youtube.login': 'YouTube asked the server to sign in. The server owner needs to add YouTube cookies.',
		'youtube.token_expired': 'The server\'s YouTube session expired. Try again shortly.',
		'youtube.no_matching_format': 'No download in this quality or codec. Try another quality or H.264.',
		'youtube.decipher': 'YouTube changed something. The server needs to be updated.',
		'youtube.api_error': 'YouTube returned an error. Try again later.'
	};

	const $ = (id) => document.getElementById(id);
	const el = (tag, cls, html) => {
		const e = document.createElement(tag);
		if(cls) e.className = cls;
		if(html != null) e.innerHTML = html;
		return e;
	};
	const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

	function fmtBytes(n) {
		if(!n && n !== 0) return '';
		if(n < 1024) return n + ' B';
		if(n < 1048576) return (n / 1024).toFixed(1) + ' KB';
		if(n < 1073741824) return (n / 1048576).toFixed(1) + ' MB';
		return (n / 1073741824).toFixed(2) + ' GB';
	}

	function hostOf(u) {
		try { return new URL(u).hostname.replace(/^www\.|^m\.|^mobile\./, '').toLowerCase(); } catch(e) { return ''; }
	}

	function serviceOf(u) {
		const h = hostOf(u);
		return SERVICES.find((s) => s.hosts.some((x) => h === x || h.endsWith('.' + x))) || null;
	}

	function extOf(u) {
		try {
			const p = new URL(u).pathname.toLowerCase();
			const m = /\.([a-z0-9]{2,4})$/.exec(p);
			return m ? m[1] : '';
		} catch(e) { return ''; }
	}

	function nameFromUrl(u, fallbackExt) {
		let base = '';
		try { base = decodeURIComponent(new URL(u).pathname.split('/').filter(Boolean).pop() || ''); } catch(e) {}
		base = base.replace(/[\\/:*?"<>|]+/g, '_').slice(0, 120);
		if(!base) base = 'video-' + Date.now();
		if(fallbackExt && !/\.[a-z0-9]{2,4}$/i.test(base)) base += '.' + fallbackExt;
		return base;
	}

	function swapExt(name, ext) {
		return name.replace(/\.[a-z0-9]{2,5}$/i, '') + '.' + ext;
	}

	function cleanName(name) {
		return String(name || 'download').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').trim().slice(0, 180) || 'download';
	}

	function abortErr() {
		const e = new Error('Cancelled');
		e.name = 'AbortError';
		return e;
	}

	const S = {
		mode: 'auto',
		items: [],
		queue: [],
		running: 0,
		seq: 0
	};
	const MAX_PARALLEL = 2;

	function opts() {
		return {
			mode: S.mode,
			quality: $('vdQuality').value,
			codec: $('vdCodec').value,
			audioFmt: $('vdAudioFmt').value,
			bitrate: $('vdBitrate').value,
			nameStyle: $('vdName').value,
			autoSave: $('vdAutoSave').checked,
			tiktokAudio: $('vdTikTokAudio').checked,
			noMeta: $('vdNoMeta').checked
		};
	}

	function loadServer() {
		return {
			url: String(DEFAULT_SERVER || '').trim().replace(/\/+$/, ''),
			key: String(DEFAULT_KEY || '').trim()
		};
	}

	function serverHeaders(key) {
		const h = { 'Accept': 'application/json', 'Content-Type': 'application/json' };
		if(key) h['Authorization'] = /^(Api-Key|Bearer)\s/i.test(key) ? key : 'Api-Key ' + key;
		return h;
	}

	async function fetchBlob(url, item, label, part, parts) {
		const r = await fetch(url, { signal: item.ctrl.signal, credentials: 'omit' });
		if(!r.ok) {
			const e = new Error('The file server answered with error ' + r.status + '.');
			e.status = r.status;
			throw e;
		}
		const type = (r.headers.get('Content-Type') || '').split(';')[0].trim();
		const total = +r.headers.get('Content-Length') || +r.headers.get('Estimated-Content-Length') || 0;
		if(!r.body || !r.body.getReader) {
			const b = await r.blob();
			return { blob: b, type: type || b.type };
		}
		const rd = r.body.getReader();
		const chunks = [];
		let got = 0;
		const p0 = part || 0, pn = parts || 1;
		for(;;) {
			const x = await rd.read();
			if(x.done) break;
			chunks.push(x.value);
			got += x.value.length;
			if(total) setProgress(item, ((p0 + Math.min(1, got / total)) / pn) * 100, label + ' · ' + fmtBytes(got) + ' of ' + fmtBytes(total));
			else setProgress(item, null, label + ' · ' + fmtBytes(got));
		}
		return { blob: new Blob(chunks, { type: type }), type: type };
	}

	function isCorsError(e) {
		return e && e.name === 'TypeError';
	}

	let ff = null, ffLoading = null, ffBusy = Promise.resolve(), ffProg = null;

	function loadFF(item) {
		if(ff) return Promise.resolve(ff);
		if(ffLoading) return ffLoading;
		const NS = [window.FFmpegWASM, window.FFmpegWrapper].filter((x) => x && typeof x.FFmpeg === 'function')[0];
		if(!NS) return Promise.reject(new Error('The converter files (assets/vendors/ffmpeg/) could not be loaded.'));
		const f = new NS.FFmpeg();
		f.on('progress', (e) => { if(ffProg) ffProg(e); });
		const files = [[FF_VENDOR + 'ffmpeg-core.js', 'text/javascript', 115000], [FF_VENDOR + 'ffmpeg-core.wasm', 'application/wasm', 32200000]];
		const got = [0, 0], size = [files[0][2], files[1][2]];
		const grab = async (k) => {
			const r = await fetch(files[k][0]);
			if(!r.ok) throw new Error('Could not load ' + files[k][0] + ' (error ' + r.status + ').');
			const len = +r.headers.get('Content-Length');
			if(len) size[k] = len;
			const rd = r.body.getReader(), parts = [];
			for(;;) {
				const x = await rd.read();
				if(x.done) break;
				parts.push(x.value);
				got[k] += x.value.length;
				setProgress(item, Math.min(99, (got[0] + got[1]) / (size[0] + size[1]) * 100), 'Loading the converter (first time only, about 30 MB)');
			}
			return URL.createObjectURL(new Blob(parts, { type: files[k][1] }));
		};
		ffLoading = (async () => {
			const coreURL = await grab(0);
			const wasmURL = await grab(1);
			setProgress(item, null, 'Starting the converter…');
			await f.load({ coreURL: coreURL, wasmURL: wasmURL });
			ff = f;
			return f;
		})();
		ffLoading.catch(() => { ffLoading = null; });
		return ffLoading;
	}

	function runFF(item, inputs, args, out, label) {
		const job = ffBusy.then(async () => {
			if(item.ctrl.signal.aborted) throw abortErr();
			const f = await loadFF(item);
			for(const i of inputs) await f.writeFile(i.name, new Uint8Array(await i.blob.arrayBuffer()));
			ffProg = (e) => {
				const p = e && typeof e.progress === 'number' && e.progress >= 0 && e.progress <= 1 ? e.progress * 100 : null;
				setProgress(item, p, label);
			};
			setProgress(item, null, label);
			const onAbort = () => { try { f.terminate(); } catch(e) {} ff = null; ffLoading = null; };
			item.ctrl.signal.addEventListener('abort', onAbort, { once: true });
			let code;
			try {
				code = await f.exec(args.concat(['-y', out]));
			} finally {
				item.ctrl.signal.removeEventListener('abort', onAbort);
				ffProg = null;
			}
			if(item.ctrl.signal.aborted) throw abortErr();
			let data;
			try { data = await f.readFile(out); } catch(e) { data = null; }
			for(const i of inputs) { try { await f.deleteFile(i.name); } catch(e) {} }
			try { await f.deleteFile(out); } catch(e) {}
			if(!data || !data.length || code) throw new Error('The converter could not process this file.');
			return new Blob([data.buffer], { type: MEDIA_EXT[extOf('x.' + out.split('.').pop())] || 'application/octet-stream' });
		});
		ffBusy = job.catch(() => {});
		return job;
	}

	function audioArgs(fmt, bitrate) {
		switch(fmt) {
			case 'mp3': return { ext: 'mp3', args: ['-c:a', 'libmp3lame', '-b:a', bitrate + 'k'] };
			case 'ogg': return { ext: 'ogg', args: ['-c:a', 'libvorbis', '-b:a', bitrate + 'k'] };
			case 'opus': return { ext: 'opus', args: ['-c:a', 'libopus', '-b:a', bitrate + 'k'] };
			case 'wav': return { ext: 'wav', args: ['-c:a', 'pcm_s16le'] };
			default: return { ext: 'm4a', args: ['-c:a', 'copy'] };
		}
	}

	async function applyMode(item, blob, name, o) {
		const inExt = (extOf('x.' + name.split('.').pop()) || 'mp4');
		const inName = 'in.' + inExt;
		if(o.mode === 'audio') {
			const a = audioArgs(o.audioFmt, o.bitrate);
			try {
				const out = await runFF(item, [{ name: inName, blob: blob }], ['-i', inName, '-vn'].concat(a.args), 'out.' + a.ext, 'Extracting audio');
				return { blob: out, name: swapExt(name, a.ext) };
			} catch(e) {
				if(e.name === 'AbortError' || o.audioFmt !== 'best') throw e;
				const out = await runFF(item, [{ name: inName, blob: blob }], ['-i', inName, '-vn', '-c:a', 'libmp3lame', '-b:a', o.bitrate + 'k'], 'out.mp3', 'Extracting audio');
				return { blob: out, name: swapExt(name, 'mp3') };
			}
		}
		if(o.mode === 'mute' && !/^audio\//.test(blob.type)) {
			const ext = /^(mp4|m4v|mov|mkv|webm)$/.test(inExt) ? inExt : 'mp4';
			const out = await runFF(item, [{ name: inName, blob: blob }], ['-i', inName, '-an', '-c:v', 'copy'], 'out.' + ext, 'Removing sound');
			return { blob: out, name: swapExt(name, ext) };
		}
		return { blob: blob, name: name };
	}

	async function getText(url, signal) {
		try {
			const r = await fetch(url, { signal: signal, credentials: 'omit' });
			if(!r.ok) throw new Error('HTTP ' + r.status);
			return { text: await r.text(), base: r.url || url, viaProxy: false };
		} catch(e) {
			if(e.name === 'AbortError') throw e;
			if(!window.MatteFetch) throw e;
			const res = await window.MatteFetch.load(url);
			return { text: res.text, base: res.finalUrl || url, viaProxy: true };
		}
	}

	function parseAttrs(s) {
		const out = {};
		const re = /([A-Z0-9-]+)=("[^"]*"|[^,]*)/g;
		let m;
		while((m = re.exec(s))) out[m[1]] = m[2].replace(/^"|"$/g, '');
		return out;
	}

	function parseM3U8(text, base) {
		const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
		if(!lines.length || !/^#EXTM3U/.test(lines[0])) throw new Error('This is not an HLS playlist.');
		const abs = (u) => new URL(u, base).href;
		const res = { variants: [], audio: {}, segments: [], map: null, keys: [], mediaSeq: 0, encrypted: null };
		let pendingInf = null, key = null, map = null, seqNo = 0;
		for(let i = 0; i < lines.length; i++) {
			const l = lines[i];
			if(l.startsWith('#EXT-X-STREAM-INF:')) {
				pendingInf = parseAttrs(l.slice(18));
			} else if(l.startsWith('#EXT-X-MEDIA:')) {
				const a = parseAttrs(l.slice(13));
				if(a.TYPE === 'AUDIO' && a.URI) {
					(res.audio[a['GROUP-ID']] = res.audio[a['GROUP-ID']] || []).push({ uri: abs(a.URI), def: a.DEFAULT === 'YES', name: a.NAME || a.LANGUAGE || '' });
				}
			} else if(l.startsWith('#EXT-X-MEDIA-SEQUENCE:')) {
				res.mediaSeq = seqNo = parseInt(l.slice(22), 10) || 0;
			} else if(l.startsWith('#EXT-X-KEY:')) {
				const a = parseAttrs(l.slice(11));
				if(a.METHOD === 'NONE') key = null;
				else if(a.METHOD === 'AES-128') key = { uri: abs(a.URI), iv: a.IV || null };
				else { res.encrypted = a.METHOD; key = null; }
			} else if(l.startsWith('#EXT-X-MAP:')) {
				const a = parseAttrs(l.slice(11));
				map = { uri: abs(a.URI), range: a.BYTERANGE || null };
				if(!res.map) res.map = map;
			} else if(l.startsWith('#EXT-X-BYTERANGE')) {
				res.byterange = true;
			} else if(!l.startsWith('#')) {
				if(pendingInf) {
					const r = (pendingInf.RESOLUTION || '').split('x');
					res.variants.push({ uri: abs(l), bw: +pendingInf.BANDWIDTH || 0, w: +r[0] || 0, h: +r[1] || 0, audio: pendingInf.AUDIO || null });
					pendingInf = null;
				} else {
					res.segments.push({ uri: abs(l), key: key, seq: seqNo++ });
				}
			}
		}
		return res;
	}

	function pickVariant(vs, q) {
		const sorted = vs.slice().sort((a, b) => (b.h - a.h) || (b.bw - a.bw));
		if(q === 'max') return sorted[0];
		const want = +q;
		return sorted.find((v) => v.h && v.h <= want) || sorted[sorted.length - 1];
	}

	function hexToBytes(h) {
		h = h.replace(/^0x/i, '').padStart(32, '0');
		const b = new Uint8Array(16);
		for(let i = 0; i < 16; i++) b[i] = parseInt(h.substr(i * 2, 2), 16);
		return b;
	}

	async function downloadHlsTrack(item, plUrl, label, o, part, parts) {
		const pl = await getText(plUrl, item.ctrl.signal);
		const m = parseM3U8(pl.text, pl.base);
		if(m.encrypted) throw new Error('This stream is protected (' + m.encrypted + ' / DRM) and can\'t be downloaded.');
		if(m.byterange) throw new Error('This stream uses byte-range segments, which aren\'t supported.');
		if(!m.segments.length) throw new Error('The stream playlist is empty. Live streams can\'t be saved while they are live.');
		const keys = {};
		const getKey = async (uri) => {
			if(!keys[uri]) keys[uri] = (async () => {
				const r = await fetch(uri, { signal: item.ctrl.signal, credentials: 'omit' });
				if(!r.ok) throw new Error('Could not get the stream key (error ' + r.status + ').');
				return crypto.subtle.importKey('raw', await r.arrayBuffer(), 'AES-CBC', false, ['decrypt']);
			})();
			return keys[uri];
		};
		const out = new Array(m.segments.length);
		let done = 0, bytes = 0, next = 0;
		const worker = async () => {
			while(next < m.segments.length) {
				const i = next++;
				const sg = m.segments[i];
				let buf;
				for(let tries = 0; ; tries++) {
					try {
						const r = await fetch(sg.uri, { signal: item.ctrl.signal, credentials: 'omit' });
						if(!r.ok) throw new Error('Segment error ' + r.status);
						buf = await r.arrayBuffer();
						break;
					} catch(e) {
						if(e.name === 'AbortError') throw e;
						if(isCorsError(e) && tries === 0 && i === 0) {
							const err = new Error('This site doesn\'t allow its video stream to be downloaded from another website.');
							err.cors = true;
							throw err;
						}
						if(tries >= 2) throw e;
						await new Promise((res) => setTimeout(res, 600 * (tries + 1)));
					}
				}
				if(sg.key) {
					const k = await getKey(sg.key.uri);
					const iv = sg.key.iv ? hexToBytes(sg.key.iv) : (() => { const b = new Uint8Array(16); new DataView(b.buffer).setUint32(12, sg.seq); return b; })();
					buf = await crypto.subtle.decrypt({ name: 'AES-CBC', iv: iv }, k, buf);
				}
				out[i] = buf;
				done++;
				bytes += buf.byteLength;
				setProgress(item, ((part + done / m.segments.length) / parts) * 100, label + ' · part ' + done + ' of ' + m.segments.length + ' · ' + fmtBytes(bytes));
			}
		};
		await Promise.all(Array.from({ length: Math.min(HLS_PARALLEL, m.segments.length) }, worker));
		const chunks = [];
		let fmp4 = false;
		if(m.map) {
			const r = await fetch(m.map.uri, { signal: item.ctrl.signal, credentials: 'omit' });
			if(!r.ok) throw new Error('Could not get the stream header (error ' + r.status + ').');
			chunks.push(await r.arrayBuffer());
			fmp4 = true;
		}
		return { blob: new Blob(chunks.concat(out)), ext: fmp4 ? 'mp4' : 'ts' };
	}

	function hlsName(u) {
		try {
			const parts = new URL(u).pathname.split('/').filter(Boolean).map((x) => decodeURIComponent(x));
			let n = (parts.pop() || '').replace(/\.m3u8$/i, '');
			if(!n || /^(master|index|playlist|manifest|chunklist.*|prog_index|main|video|stream)$/i.test(n)) n = parts.pop() || '';
			return n || hostOf(u).split('.')[0] + '-video';
		} catch(e) { return 'video'; }
	}

	async function doHls(item, o) {
		setProgress(item, null, 'Reading the stream');
		const top = await getText(item.url, item.ctrl.signal);
		const m = parseM3U8(top.text, top.base);
		let videoUrl = item.url, audioUrl = null, info = '';
		if(m.variants.length) {
			const v = pickVariant(m.variants, o.mode === 'audio' ? '144' : o.quality);
			videoUrl = v.uri;
			if(v.h) info = v.h + 'p';
			if(v.audio && m.audio[v.audio]) {
				const list = m.audio[v.audio];
				audioUrl = (list.find((a) => a.def) || list[0]).uri;
			}
		}
		if(info) setMeta(item, info);
		const base = cleanName(item.title || hlsName(item.url));
		if(o.mode === 'audio' && audioUrl) {
			const a = await downloadHlsTrack(item, audioUrl, 'Downloading audio', o, 0, 1);
			return applyMode(item, a.blob, base + '.' + a.ext, o);
		}
		const parts = audioUrl && o.mode !== 'mute' ? 2 : 1;
		const v = await downloadHlsTrack(item, videoUrl, 'Downloading video', o, 0, parts);
		let a = null;
		if(parts === 2) a = await downloadHlsTrack(item, audioUrl, 'Downloading audio', o, 1, 2);
		let result;
		try {
			const inputs = [{ name: 'v.' + v.ext, blob: v.blob }];
			const args = ['-i', 'v.' + v.ext];
			if(a) { inputs.push({ name: 'a.' + a.ext, blob: a.blob }); args.push('-i', 'a.' + a.ext, '-map', '0:v:0', '-map', '1:a:0'); }
			args.push('-c', 'copy');
			if(v.ext === 'ts' || (a && a.ext === 'ts')) args.push('-bsf:a', 'aac_adtstoasc');
			args.push('-movflags', '+faststart');
			const out = await runFF(item, inputs, args, 'out.mp4', 'Joining into an MP4');
			result = { blob: out, name: base + '.mp4' };
		} catch(e) {
			if(e.name === 'AbortError' || a) throw e;
			
			result = { blob: new Blob([v.blob], { type: v.ext === 'ts' ? 'video/mp2t' : 'video/mp4' }), name: base + '.' + v.ext };
		}
		if(o.mode === 'audio' || o.mode === 'mute') return applyMode(item, result.blob, result.name, o);
		return result;
	}

	async function doDirect(item, o) {
		const ext = extOf(item.url) || 'mp4';
		let res;
		try {
			res = await fetchBlob(item.url, item, 'Downloading');
		} catch(e) {
			if(isCorsError(e)) {
				const err = new Error('This site doesn\'t let other websites download its files, so it can\'t be saved here. Use "Open file" and save it from there (right-click › Save video as).');
				err.openUrl = item.url;
				throw err;
			}
			throw e;
		}
		if(/text\/html/.test(res.type)) throw new Error('The link opened a web page, not a video file.');
		let name = cleanName(item.title || nameFromUrl(item.url, ext));
		if(!/\.[a-z0-9]{2,4}$/i.test(name)) name += '.' + ext;
		return applyMode(item, res.blob, name, o);
	}

	function findMedia(html, base) {
		const found = [];
		const add = (u, kind) => {
			if(!u) return;
			u = u.replace(/\\u002F/gi, '/').replace(/\\\//g, '/').replace(/&amp;/g, '&').trim();
			if(/^(blob:|data:)/.test(u)) return;
			try { u = new URL(u, base).href; } catch(e) { return; }
			if(!/^https?:/.test(u)) return;
			if(found.some((f) => f.url === u)) return;
			const e = extOf(u);
			const isHls = e === 'm3u8' || /\.m3u8(\?|$)/i.test(u);
			if(!isHls && !MEDIA_EXT[e]) { if(kind !== 'meta') return; }
			if(e === 'gif' && kind !== 'meta') return;
			found.push({ url: u, hls: isHls });
		};
		let m;
		const metaRe = /<meta[^>]+(?:property|name)=["'](?:og:video(?::secure_url|:url)?|twitter:player:stream)["'][^>]*>/gi;
		while((m = metaRe.exec(html))) { const c = /content=["']([^"']+)["']/i.exec(m[0]); if(c) add(c[1], 'meta'); }
		const tagRe = /<(?:video|source)\b[^>]*\bsrc=["']([^"']+)["']/gi;
		while((m = tagRe.exec(html))) add(m[1], 'tag');
		const ldRe = /"contentUrl"\s*:\s*"([^"]+)"/gi;
		while((m = ldRe.exec(html))) add(m[1], 'meta');
		const rawRe = /https?:(?:\\?\/){2}[^\s"'<>()\\]+?\.(?:mp4|m4v|webm|mov|m3u8)(?:\?[^\s"'<>()\\]*)?(?=["'\s<>()\\]|$)/gi;
		while((m = rawRe.exec(html))) add(m[0], 'raw');
		const title = (/<meta[^>]+property=["']og:title["'][^>]*content=["']([^"']+)["']/i.exec(html) || /<title[^>]*>([^<]+)<\/title>/i.exec(html) || [])[1] || '';
		return { media: found.slice(0, 12), title: title.trim() };
	}

	async function doPage(item, o) {
		if(!window.MatteFetch) throw new Error('This page can\'t be read (fetch-page.js is missing).');
		setProgress(item, null, 'Looking for a video on the page');
		const res = await window.MatteFetch.load(item.url);
		if(item.ctrl.signal.aborted) throw abortErr();
		const f = findMedia(res.text || '', res.finalUrl || item.url);
		if(!f.media.length) {
			const err = new Error('No video was found on this page, and this site isn\'t supported.');
			err.noMedia = true;
			throw err;
		}
		const title = f.title ? cleanName(f.title.replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"')) : '';
		
		f.media.forEach((mm, i) => {
			if(i === 0) return;
			addItem(mm.url, { kind: mm.hls ? 'hls' : 'direct', title: title ? title + ' (' + (i + 1) + ')' : '', after: item });
		});
		item.url = f.media[0].url;
		item.title = title;
		item.kind = f.media[0].hls ? 'hls' : 'direct';
		setName(item, title || nameFromUrl(item.url));
		if(f.media.length > 1) setMeta(item, 'Found ' + f.media.length + ' videos on the page');
		return item.kind === 'hls' ? doHls(item, o) : doDirect(item, o);
	}

	async function askServer(item, o) {
		const s = loadServer();
		const body = {
			url: item.url,
			videoQuality: o.quality,
			audioFormat: o.audioFmt,
			audioBitrate: o.bitrate,
			downloadMode: o.mode,
			filenameStyle: o.nameStyle,
			youtubeVideoCodec: o.codec,
			tiktokFullAudio: o.tiktokAudio,
			disableMetadata: o.noMeta,
			localProcessing: 'disabled'
		};
		let r, j;
		try {
			r = await fetch(s.url + '/', { method: 'POST', headers: serverHeaders(s.key), body: JSON.stringify(body), signal: item.ctrl.signal });
		} catch(e) {
			if(e.name === 'AbortError') throw e;
			throw new Error('The download server isn\'t responding right now. Please try again in a few minutes.');
		}
		try { j = await r.json(); } catch(e) { throw new Error('The download server sent an unexpected answer (error ' + r.status + ').'); }
		return j;
	}

	function serverError(j) {
		const code = (j && j.error && j.error.code || '').replace(/^error\.api\./, '');
		const ctx = j && j.error && j.error.context || {};
		let msg = ERRORS[code];
		if(!msg) {
			const k = Object.keys(ERRORS).find((x) => code.endsWith(x) || code.startsWith(x));
			msg = k ? ERRORS[k] : 'The download server couldn\'t get this video' + (code ? ' (' + code + ')' : '') + '.';
		}
		if(code === 'content.too_long' && ctx.limit) msg += ' Limit: ' + Math.round(ctx.limit / 60) + ' minutes.';
		if(code === 'rate_exceeded' && ctx.limit) msg = 'Too many requests. Try again in ' + ctx.limit + ' seconds.';
		const e = new Error(msg);
		e.code = code;
		return e;
	}

	async function doService(item, o) {
		const s = loadServer();
		if(!s.url) {
			throw new Error((item.service ? item.service.name : 'This site') + ' downloads aren\'t available right now. Direct video links still work.');
		}
		setProgress(item, null, 'Asking the download server');
		const j = await askServer(item, o);
		if(item.ctrl.signal.aborted) throw abortErr();

		if(j.status === 'error') throw serverError(j);

		if(j.status === 'picker') {
			const list = j.picker || [];
			if(!list.length) throw new Error('The post has nothing to download.');
			const base = cleanName((j.audioFilename || '').replace(/\.[a-z0-9]+$/i, '') || (item.service ? item.service.id : 'media') + '-' + Date.now());
			if(o.mode === 'audio' && j.audio) {
				return grabServerFile(item, j.audio, j.audioFilename || base + '.mp3', o);
			}
			list.forEach((p, i) => {
				if(i === 0) return;
				const ext = p.type === 'photo' ? 'jpg' : p.type === 'gif' ? 'gif' : 'mp4';
				addItem(p.url, { kind: 'file', title: base + '-' + (i + 1) + '.' + ext, thumb: p.thumb, after: item, service: item.service, isPhoto: p.type === 'photo' });
			});
			if(j.audio) addItem(j.audio, { kind: 'file', title: j.audioFilename || base + '-audio.mp3', after: item, service: item.service });
			const p0 = list[0];
			const ext0 = p0.type === 'photo' ? 'jpg' : p0.type === 'gif' ? 'gif' : 'mp4';
			if(p0.thumb) setThumb(item, p0.thumb);
			item.isPhoto = p0.type === 'photo';
			setMeta(item, list.length + ' items in this post');
			return grabServerFile(item, p0.url, base + '-1.' + ext0, o);
		}

		if(j.status === 'tunnel' || j.status === 'redirect') {
			return grabServerFile(item, j.url, j.filename, o);
		}

		if(j.status === 'local-processing') {
			return localProcess(item, j, o);
		}

		throw new Error('The download server sent an answer this page doesn\'t understand (' + esc(j.status || 'no status') + ').');
	}

	async function grabServerFile(item, url, filename, o) {
		const name = cleanName(filename || nameFromUrl(url, 'mp4'));
		setName(item, name);
		try {
			const res = await fetchBlob(url, item, 'Downloading');
			if(/application\/json|text\/html/.test(res.type)) throw new Error('The server returned an error page instead of the file.');
			return { blob: res.blob, name: name };
		} catch(e) {
			if(isCorsError(e)) {
				const err = new Error('The file host doesn\'t allow this page to save it directly. Use "Open file" and save it from there.');
				err.openUrl = url;
				throw err;
			}
			throw e;
		}
	}

	async function localProcess(item, j, o) {
		const tunnels = j.tunnel || [];
		const outName = cleanName(j.output && j.output.filename || 'video.mp4');
		const outExt = (outName.split('.').pop() || 'mp4').toLowerCase();
		setName(item, outName);
		const files = [];
		for(let i = 0; i < tunnels.length; i++) {
			const label = tunnels.length > 1 ? (i === 0 ? 'Downloading video' : i === 1 ? 'Downloading audio' : 'Downloading extras') : 'Downloading';
			const r = await fetchBlob(tunnels[i], item, label, i, tunnels.length);
			files.push({ name: 'in' + i, blob: r.blob });
		}
		const meta = [];
		const md = j.output && j.output.metadata;
		if(md && !o.noMeta) Object.keys(md).forEach((k) => { if(md[k] && k !== 'sublanguage') meta.push('-metadata', k + '=' + md[k]); });
		let args;
		switch(j.type) {
			case 'merge':
				args = ['-i', 'in0', '-i', 'in1', '-map', '0:v:0', '-map', '1:a:0', '-c', 'copy'];
				if(outExt === 'mp4') args.push('-movflags', '+faststart');
				break;
			case 'mute':
				args = ['-i', 'in0', '-an', '-c', 'copy'];
				break;
			case 'audio': {
				const au = j.audio || {};
				const a = au.copy ? { args: ['-c:a', 'copy'] } : audioArgs(au.format || o.audioFmt, au.bitrate || o.bitrate);
				args = ['-i', 'in0', '-vn'].concat(a.args);
				break;
			}
			case 'gif':
				args = ['-i', 'in0', '-vf', 'fps=15,scale=min(480\\,iw):-2:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse', '-loop', '0'];
				break;
			default:
				args = ['-i', 'in0', '-c', 'copy'];
				if(j.isHLS) args.push('-bsf:a', 'aac_adtstoasc');
		}
		if(j.type !== 'gif') args = args.concat(meta);
		const label = j.type === 'merge' ? 'Joining video and sound' : j.type === 'audio' ? 'Converting audio' : j.type === 'gif' ? 'Making the GIF' : 'Preparing the file';
		const blob = await runFF(item, files.slice(0, j.type === 'merge' ? 2 : 1), args, 'out.' + outExt, label);
		return { blob: blob, name: outName };
	}

	function classify(url) {
		const svc = serviceOf(url);
		if(svc) return { kind: 'service', service: svc };
		const e = extOf(url);
		if(e === 'm3u8' || /\.m3u8(\?|$)/i.test(url)) return { kind: 'hls' };
		if(e === 'mpd') return { kind: 'mpd' };
		if(MEDIA_EXT[e]) return { kind: 'direct' };
		return { kind: 'page' };
	}

	function iconFor(item) {
		if(item.service) return item.service.icon;
		if(item.kind === 'hls') return 'fa-regular fa-signal-stream';
		if(item.kind === 'page') return 'fa-regular fa-globe';
		const e = extOf(item.url);
		if(/^(mp3|m4a|aac|ogg|opus|wav|flac)$/.test(e)) return 'fa-regular fa-music';
		return 'fa-regular fa-film';
	}

	function sourceLabel(item) {
		if(item.service) return item.service.name;
		if(item.kind === 'hls') return 'HLS stream · ' + hostOf(item.url);
		if(item.kind === 'page') return 'Web page · ' + hostOf(item.url);
		return 'Direct link · ' + hostOf(item.url);
	}

	function addItem(url, extra) {
		extra = extra || {};
		const c = extra.kind ? { kind: extra.kind, service: extra.service || serviceOf(url) } : classify(url);
		const item = {
			id: ++S.seq,
			url: url,
			original: url,
			kind: c.kind,
			service: extra.service || c.service || null,
			title: extra.title || '',
			isPhoto: !!extra.isPhoto,
			state: 'waiting',
			ctrl: new AbortController(),
			result: null,
			objectUrl: null
		};
		const node = el('div', 'vd-item');
		node.innerHTML =
			'<div class="vd-thumb"><i class="' + iconFor(item) + '"></i></div>' +
			'<div class="vd-body">' +
				'<div class="vd-name"></div>' +
				'<div class="vd-meta"><span class="vd-source"></span><span class="vd-info"></span></div>' +
				'<div class="vd-progress"><div class="vd-bar"><i></i></div><div class="vd-step"></div></div>' +
				'<div class="vd-msg"></div>' +
				'<div class="vd-preview" hidden></div>' +
			'</div>' +
			'<div class="vd-actions"></div>';
		item.node = node;
		node.querySelector('.vd-name').textContent = item.title || (item.kind === 'service' ? url.replace(/^https?:\/\/(www\.)?/, '') : nameFromUrl(url));
		node.querySelector('.vd-name').title = url;
		node.querySelector('.vd-source').textContent = sourceLabel(item);
		if(extra.thumb) setThumb(item, extra.thumb);
		const list = $('vdList');
		if(extra.after && extra.after.node && extra.after.node.parentNode === list) {
			let ref = extra.after.node;
			while(ref.nextSibling && ref.nextSibling.dataset && ref.nextSibling.dataset.parent === String(extra.after.id)) ref = ref.nextSibling;
			node.dataset.parent = String(extra.after.id);
			list.insertBefore(node, ref.nextSibling);
			const idx = S.items.indexOf(extra.after);
			S.items.splice(idx + 1, 0, item);
		} else {
			list.appendChild(node);
			S.items.push(item);
		}
		renderState(item);
		S.queue.push(item);
		refresh();
		pump();
		return item;
	}

	function setName(item, name) {
		const n = item.node.querySelector('.vd-name');
		n.textContent = name;
	}

	function setMeta(item, txt) {
		item.node.querySelector('.vd-info').textContent = txt ? ' · ' + txt : '';
	}

	function setThumb(item, src) {
		const t = item.node.querySelector('.vd-thumb');
		const img = new Image();
		img.alt = '';
		img.referrerPolicy = 'no-referrer';
		img.onload = () => { t.innerHTML = ''; t.appendChild(img); t.classList.add('has-img'); };
		img.src = src;
	}

	function setProgress(item, pct, step) {
		if(item.state !== 'working') return;
		const bar = item.node.querySelector('.vd-bar');
		const i = bar.querySelector('i');
		if(pct == null) {
			bar.classList.add('ind');
			i.style.width = '';
		} else {
			bar.classList.remove('ind');
			i.style.width = Math.max(2, Math.min(100, pct)).toFixed(1) + '%';
		}
		if(step != null) item.node.querySelector('.vd-step').textContent = step;
	}

	function btn(cls, icon, text, title) {
		const b = el('button', 'btn ' + cls, '<i class="' + icon + (text ? ' me-2' : '') + '"></i>' + esc(text || ''));
		b.type = 'button';
		if(title) { b.title = title; b.setAttribute('aria-label', title); }
		return b;
	}

	function renderState(item) {
		const n = item.node;
		n.classList.remove('is-waiting', 'is-working', 'is-done', 'is-failed');
		n.classList.add('is-' + item.state);
		const acts = n.querySelector('.vd-actions');
		acts.innerHTML = '';
		const msg = n.querySelector('.vd-msg');

		if(item.state === 'waiting') {
			n.querySelector('.vd-step').textContent = 'Waiting…';
			const b = btn('vd-icon-btn', 'fa-regular fa-xmark', '', 'Remove');
			b.onclick = () => removeItem(item);
			acts.appendChild(b);
		}

		if(item.state === 'working') {
			msg.textContent = '';
			const b = btn('btn-secondary-outlined', 'fa-solid fa-xmark', 'Cancel');
			b.onclick = () => item.ctrl.abort();
			acts.appendChild(b);
		}

		if(item.state === 'done') {
			const r = item.result;
			n.querySelector('.vd-step').textContent = '';
			msg.innerHTML = '<i class="fa-solid fa-circle-check me-1"></i> Ready · ' + esc(fmtBytes(r.blob.size));
			msg.className = 'vd-msg ok';
			setName(item, r.name);
			const isVideo = /^video\//.test(r.blob.type) || /\.(mp4|webm|mov|m4v|mkv)$/i.test(r.name);
			const isAudio = /^audio\//.test(r.blob.type) || /\.(mp3|m4a|ogg|opus|wav|flac|aac)$/i.test(r.name);
			const isImg = /^image\//.test(r.blob.type) || /\.(jpe?g|png|webp|gif)$/i.test(r.name);
			if(isVideo || isAudio || isImg) {
				const pv = btn('btn-primary-outlined', 'fa-regular fa-play', 'Preview');
				pv.onclick = () => togglePreview(item, isVideo ? 'video' : isAudio ? 'audio' : 'img', pv);
				acts.appendChild(pv);
			}
			const sv = btn('btn-primary', 'fa-solid fa-download', 'Save');
			sv.onclick = () => saveItem(item);
			acts.appendChild(sv);
			const rm = btn('vd-icon-btn', 'fa-regular fa-trash-can', '', 'Remove');
			rm.onclick = () => removeItem(item);
			acts.appendChild(rm);
		}

		if(item.state === 'failed') {
			n.querySelector('.vd-step').textContent = '';
			msg.className = 'vd-msg bad';
			msg.innerHTML = '<i class="fa-solid fa-circle-exclamation me-1"></i> ' + esc(item.error || 'Something went wrong.');
			if(item.openUrl) {
				const a = el('a', 'btn btn-primary-outlined', '<i class="fa-regular fa-arrow-up-right-from-square me-2"></i>Open file');
				a.href = item.openUrl;
				a.target = '_blank';
				a.rel = 'noopener noreferrer';
				acts.appendChild(a);
			}
			{
				const rt = btn('btn-primary', 'fa-regular fa-rotate-right', 'Retry');
				rt.onclick = () => retry(item);
				acts.appendChild(rt);
			}
			const rm = btn('vd-icon-btn', 'fa-regular fa-trash-can', '', 'Remove');
			rm.onclick = () => removeItem(item);
			acts.appendChild(rm);
		}
	}

	function togglePreview(item, kind, b) {
		const box = item.node.querySelector('.vd-preview');
		if(!box.hidden) {
			box.hidden = true;
			const m = box.querySelector('video,audio');
			if(m) m.pause();
			b.innerHTML = '<i class="fa-regular fa-play me-2"></i>Preview';
			return;
		}
		if(!box.firstChild) {
			if(!item.objectUrl) item.objectUrl = URL.createObjectURL(item.result.blob);
			const m = kind === 'img' ? new Image() : document.createElement(kind);
			if(kind !== 'img') { m.controls = true; m.playsInline = true; m.preload = 'metadata'; }
			m.src = item.objectUrl;
			box.appendChild(m);
		}
		box.hidden = false;
		b.innerHTML = '<i class="fa-regular fa-eye-slash me-2"></i>Hide';
	}

	function saveItem(item) {
		if(!item.result) return;
		if(!item.objectUrl) item.objectUrl = URL.createObjectURL(item.result.blob);
		const a = document.createElement('a');
		a.href = item.objectUrl;
		a.download = item.result.name;
		document.body.appendChild(a);
		a.click();
		a.remove();
		item.saved = true;
	}

	function removeItem(item) {
		if(item.state === 'working') item.ctrl.abort();
		const qi = S.queue.indexOf(item);
		if(qi >= 0) S.queue.splice(qi, 1);
		const i = S.items.indexOf(item);
		if(i >= 0) S.items.splice(i, 1);
		if(item.objectUrl) URL.revokeObjectURL(item.objectUrl);
		item.node.remove();
		refresh();
	}

	function retry(item) {
		item.url = item.original;
		const c = classify(item.url);
		if(item.kind !== 'file') { item.kind = c.kind; }
		item.state = 'waiting';
		item.error = item.openUrl = null;
		item.ctrl = new AbortController();
		item.node.querySelector('.vd-msg').className = 'vd-msg';
		item.node.querySelector('.vd-msg').textContent = '';
		renderState(item);
		S.queue.push(item);
		refresh();
		pump();
	}

	function pump() {
		while(S.running < MAX_PARALLEL && S.queue.length) {
			const item = S.queue.shift();
			S.running++;
			run(item).finally(() => {
				S.running--;
				refresh();
				pump();
			});
		}
	}

	async function run(item) {
		const o = opts();
		item.state = 'working';
		renderState(item);
		setProgress(item, null, 'Starting');
		try {
			let res;
			if(item.kind === 'service') res = await doService(item, o);
			else if(item.kind === 'hls') res = await doHls(item, o);
			else if(item.kind === 'direct') res = await doDirect(item, o);
			else if(item.kind === 'file') res = await grabServerFile(item, item.url, item.title, o);
			else if(item.kind === 'mpd') throw new Error('DASH streams (.mpd) aren\'t supported. Try the page link instead.');
			else {
				
				const s = loadServer();
				let serverErr = null;
				if(s.url) {
					try {
						res = await doService(item, o);
					} catch(e) {
						if(e.name === 'AbortError') throw e;
						serverErr = e;
					}
				}
				if(!res) {
					try {
						res = await doPage(item, o);
					} catch(e) {
						
						if(e.name !== 'AbortError' && serverErr && e.noMedia && !/unsupported|link\.invalid|auth\./.test(serverErr.code || '')) throw serverErr;
						throw e;
					}
				}
			}
			if(!S.items.includes(item)) return;
			item.result = res;
			item.state = 'done';
			renderState(item);
			if(o.autoSave) saveItem(item);
		} catch(e) {
			if(!S.items.includes(item)) return;
			item.state = 'failed';
			item.error = e.name === 'AbortError' ? 'Cancelled.' : (e.message || String(e));
			item.openUrl = e.openUrl || null;
			renderState(item);
		}
	}

	function refresh() {
		const n = S.items.length;
		$('vdEmpty').hidden = n > 0;
		$('vdClearBtn').disabled = !n;
		const done = S.items.filter((i) => i.state === 'done').length;
		const failed = S.items.filter((i) => i.state === 'failed').length;
		const busy = S.items.filter((i) => i.state === 'working' || i.state === 'waiting').length;
		$('vdSaveAllBtn').disabled = !done;
		const st = $('vdStatus');
		if(!n) st.innerHTML = 'Paste a link to get started';
		else if(busy) st.innerHTML = '<span class="mini-spinner"></span> Working on ' + busy + ' of ' + n + (done ? ' · ' + done + ' ready' : '');
		else st.innerHTML = done + ' ready' + (failed ? ' · ' + failed + ' failed' : '');
	}

	function extractUrls(text) {
		const out = [];
		(String(text || '').match(/https?:\/\/[^\s<>"'`]+|(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}\/[^\s<>"'`]*/gi) || []).forEach((u) => {
			u = u.replace(/[),.;!?]+$/, '');
			if(!/^https?:\/\//i.test(u)) u = 'https://' + u;
			try { u = new URL(u).href; } catch(e) { return; }
			if(!out.includes(u)) out.push(u);
		});
		return out;
	}

	function showErr(msg) {
		const e = $('vdErr');
		e.innerHTML = msg || '';
		e.classList.toggle('show', !!msg);
	}

	function go() {
		showErr('');
		const urls = extractUrls($('vdUrls').value);
		if(!urls.length) {
			showErr('Paste a link that starts with https:// — for example a YouTube, TikTok or Instagram link, or a direct link to a video file.');
			$('vdUrls').focus();
			return;
		}
		urls.forEach((u) => addItem(u));
		$('vdUrls').value = '';
		autoGrow();
	}

	function autoGrow() {
		const t = $('vdUrls');
		t.style.height = 'auto';
		t.style.height = Math.min(220, t.scrollHeight) + 'px';
	}

	function syncModeUI() {
		document.querySelectorAll('#vdSettings [data-for]').forEach((g) => {
			const f = g.dataset.for;
			g.classList.toggle('vd-off', (f === 'audio' && S.mode !== 'audio') || (f === 'video' && S.mode === 'audio'));
		});
	}

	function init() {
		syncModeUI();

		$('vdGoBtn').addEventListener('click', go);
		$('vdUrls').addEventListener('input', autoGrow);
		$('vdUrls').addEventListener('keydown', (e) => {
			if(e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); go(); }
		});
		$('vdUrls').addEventListener('paste', () => {
			setTimeout(() => {
				autoGrow();
				const v = $('vdUrls').value.trim();
				if(v && !/\n/.test(v) && extractUrls(v).length === 1) go();
			}, 0);
		});

		$('vdPasteBtn').addEventListener('click', async () => {
			try {
				const t = await navigator.clipboard.readText();
				if(!t) return;
				$('vdUrls').value = ($('vdUrls').value ? $('vdUrls').value.replace(/\s+$/, '') + '\n' : '') + t.trim();
				autoGrow();
				go();
			} catch(e) {
				showErr('Your browser didn\'t allow reading the clipboard. Click in the box and press Ctrl+V instead.');
				$('vdUrls').focus();
			}
		});

		const stage = $('vdStage');
		stage.addEventListener('click', (e) => {
			if(e.target.closest('button,a,textarea,.vd-src')) return;
			$('vdUrls').focus();
		});
		['dragenter', 'dragover'].forEach((ev) => stage.addEventListener(ev, (e) => { e.preventDefault(); stage.classList.add('drag'); }));
		['dragleave', 'drop'].forEach((ev) => stage.addEventListener(ev, (e) => { e.preventDefault(); stage.classList.remove('drag'); }));
		stage.addEventListener('drop', (e) => {
			const dt = e.dataTransfer;
			const t = dt.getData('text/uri-list') || dt.getData('text/plain') || dt.getData('URL');
			if(t) { $('vdUrls').value = t.split(/\r?\n/).filter((l) => l && l[0] !== '#').join('\n'); autoGrow(); go(); }
			else showErr('Drop a link here (drag it from the address bar or a page). To download, the video has to come from a link, not a file.');
		});

		document.querySelectorAll('#vdMode .mode-btn').forEach((b) => b.addEventListener('click', () => {
			document.querySelectorAll('#vdMode .mode-btn').forEach((x) => x.classList.toggle('active', x === b));
			S.mode = b.dataset.mode;
			syncModeUI();
		}));

		$('vdClearBtn').addEventListener('click', () => S.items.slice().forEach(removeItem));
		$('vdSaveAllBtn').addEventListener('click', () => {
			const ready = S.items.filter((i) => i.state === 'done');
			ready.forEach((it, k) => setTimeout(() => saveItem(it), k * 400));
		});

		const q = new URLSearchParams(location.search).get('url');
		if(q) { $('vdUrls').value = q; go(); }

		refresh();
	}

	if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
	else init();
})();