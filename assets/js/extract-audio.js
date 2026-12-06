(function() {
	'use strict';

	var VENDOR = 'assets/vendors/ffmpeg/';

	var $ = function(i) {
		return document.getElementById(i);
	};

	var opt = {
			fmt: 'mp3',
			q: 'med',
			ch: 'keep'
		},
		items = [],
		uid = 0,
		ff = null,
		current = null,
		busy = false,
		cancelled = false,
		lastLog = [];

	var BITRATE = {
		mp3: { high: '320k', med: '192k', small: '128k' },
		m4a: { high: '256k', med: '192k', small: '128k' },
		ogg: { high: '8', med: '6', small: '3' }
	};

	var D = {
		mp3: ['MP3: plays everywhere', 'The most widely supported audio format. It works on every phone, computer, car stereo and music app. Medium quality (192 kbps) sounds the same as the video for most people.'],
		m4a: ['M4A (AAC): smaller files, great on Apple', 'AAC sounds a little better than MP3 at the same file size and is the native format on iPhone, iPad, Mac and in iTunes. It also plays on Android and Windows.'],
		wav: ['WAV: full quality, large files', 'Uncompressed sound with nothing thrown away. Best for editing in audio software such as Audacity, Premiere or a DAW. Files are about 10 MB per minute.'],
		flac: ['FLAC: full quality, half the size', 'Lossless like WAV, so no quality is lost, but files are about half the size. Plays in VLC, most music apps and on Android. Not supported by iTunes.'],
		ogg: ['OGG (Vorbis): open format for the web', 'A free, open format that plays in browsers, games, VLC and on Android. Similar quality to MP3 at the same size.'],
		orig: ['Original: no re-encoding', 'Copies the sound exactly as it is stored in the video, so nothing is lost and it takes only a few seconds. The file type depends on the video: usually M4A for MP4 and MOV videos, and Opus or OGG for WebM. Channels and extras are not available with this option.']
	};

	var COPY = {
		aac: ['m4a', 'audio/mp4', ['-f', 'ipod']],
		alac: ['m4a', 'audio/mp4', ['-f', 'ipod']],
		mp3: ['mp3', 'audio/mpeg', []],
		opus: ['opus', 'audio/ogg', []],
		vorbis: ['ogg', 'audio/ogg', []],
		flac: ['flac', 'audio/flac', []],
		ac3: ['ac3', 'audio/ac3', []],
		eac3: ['eac3', 'audio/eac3', []],
		mp2: ['mp2', 'audio/mpeg', []],
		amr_nb: ['amr', 'audio/amr', []]
	};

	var MIME = {
		mp3: 'audio/mpeg',
		m4a: 'audio/mp4',
		wav: 'audio/wav',
		flac: 'audio/flac',
		ogg: 'audio/ogg'
	};

	function setDesc() {
		$('dtitle').textContent = D[opt.fmt][0];
		$('dtext').textContent = D[opt.fmt][1];
		var lossless = opt.fmt === 'wav' || opt.fmt === 'flac' || opt.fmt === 'orig';
		$('optQ').hidden = lossless;
		var o = opt.fmt === 'orig';
		$('optCh').classList.toggle('is-disabled', o);
		$('optFx').classList.toggle('is-disabled', o);
	}

	setDesc();

	function size(n) {
		return n < 1048576 ? (n / 1024).toFixed(0) + ' KB' : n < 1073741824 ? (n / 1048576).toFixed(1) + ' MB' : (n / 1073741824).toFixed(2) + ' GB';
	}

	function clock(s) {
		s = Math.max(0, Math.round(s || 0));
		var h = Math.floor(s / 3600),
			m = Math.floor((s % 3600) / 60),
			r = s % 60;
		return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(r).padStart(2, '0');
	}

	function showErr(t) {
		var e = $('err');
		e.textContent = t || '';
		e.classList.toggle('show', !!t);
	}

	function baseName(n) {
		return n.replace(/\.[^.]+$/, '') || 'audio';
	}

	var dz = $('dropzone'),
		fi = $('fileInput');
	dz.onclick = function() {
		fi.click();
	};

	dz.onkeydown = function(e) {
		if(e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			fi.click();
		}
	};

	['dragover', 'dragenter'].forEach(function(t) {
		dz.addEventListener(t, function(e) {
			e.preventDefault();
			dz.classList.add('drag');
		});
	});

	['dragleave', 'drop'].forEach(function(t) {
		dz.addEventListener(t, function(e) {
			e.preventDefault();
			dz.classList.remove('drag');
		});
	});

	dz.addEventListener('drop', function(e) {
		add(e.dataTransfer.files);
	});

	$('tool').addEventListener('dragover', function(e) {
		e.preventDefault();
	});

	$('tool').addEventListener('drop', function(e) {
		e.preventDefault();
		add(e.dataTransfer.files);
	});

	fi.onchange = function() {
		add(fi.files);
		fi.value = '';
	};

	$('addMore').onclick = function() {
		fi.click();
	};

	function add(list) {
		showErr('');
		var arr = [].slice.call(list).filter(function(f) {
			return /^(video|audio)\//.test(f.type) || /\.(mp4|m4v|mov|mkv|webm|avi|mpe?g|wmv|flv|3gp|3g2|ts|mts|m2ts|ogv|vob|mp3|m4a|wav|flac|ogg|opus|aac|wma)$/i.test(f.name);
		});
		if(!arr.length) {
			showErr('Please choose video files.');
			return;
		}
		arr.forEach(function(f) {
			items.push({
				id: ++uid,
				file: f,
				state: 'queued',
				pct: 0
			});
		});
		render();
	}

	document.querySelectorAll('.opt .modes').forEach(function(g) {
		g.onclick = function(e) {
			var b = e.target.closest('button');
			if(!b || busy) return;
			opt[g.dataset.k] = b.dataset.v;
			[].forEach.call(g.children, function(x) {
				x.classList.toggle('on', x === b);
			});
			if(g.dataset.k === 'fmt') setDesc();
			resetDone();
		};
	});

	['optNorm', 'optFade'].forEach(function(id) {
		$(id).onchange = resetDone;
	});

	function resetDone() {
		items.forEach(function(it) {
			if(it.state === 'done') {
				clearOut(it);
				it.state = 'queued';
			}
		});
		render();
	}

	function clearOut(it) {
		if(it.url) {
			URL.revokeObjectURL(it.url);
			it.url = null;
		}
		it.blob = null;
		it.pct = 0;
	}

	function render() {
		dz.hidden = items.length > 0;
		$('tool').hidden = !items.length;
		var q = items.filter(function(i) {
			return i.state === 'queued' || i.state === 'error';
		}).length;
		var done = items.filter(function(i) {
			return i.state === 'done';
		}).length;
		$('summary').textContent = items.length + ' file' + (items.length === 1 ? '' : 's') + (done ? ' · ' + done + ' ready' : '');
		$('go').disabled = busy || !q;
		$('go').innerHTML = busy ? '<i class="fa-solid fa-music me-2"></i>Extracting…' : '<i class="fa-solid fa-music me-2"></i>Extract audio';
		$('cancel').hidden = !busy;
		$('zipAll').hidden = busy || done < 2;

		var box = $('list');
		box.innerHTML = '';
		items.forEach(function(it, i) {
			var d = document.createElement('div');
			d.className = 'item';
			var n = document.createElement('div');
			n.className = 'num';
			n.textContent = i + 1;
			var m = document.createElement('div');
			m.className = 'meta d-flex flex-column gap-2';
			var s = document.createElement('strong');
			s.textContent = it.file.name;
			s.title = it.file.name;
			var sm = document.createElement('small');
			var txt = size(it.file.size);
			if(it.state === 'done') {
				sm.className = 'st ok';
				txt = 'Done · ' + it.outName.split('.').pop().toUpperCase() + (it.dur ? ' · ' + clock(it.dur) : '') + ' · ' + size(it.blob.size) + (it.note ? ' · ' + it.note : '');
			} else if(it.state === 'working') {
				sm.className = 'st';
				txt = 'Extracting… ' + it.pct + '%';
			} else if(it.state === 'error') {
				sm.className = 'st bad';
				txt = it.msg || 'Failed';
			}
			sm.textContent = txt;
			m.appendChild(s);
			m.appendChild(sm);

			if(it.state === 'error' && it.log && it.log.length) {
				var det = document.createElement('button');
				det.className = 'dlb';
				det.style.padding = '0';
				det.textContent = it.showLog ? 'Hide details' : 'Show details';
				det.onclick = function() {
					it.showLog = !it.showLog;
					render();
				};
				m.appendChild(det);
				if(it.showLog) {
					var pre = document.createElement('pre');
					pre.className = 'ea-log';
					pre.textContent = it.log.join('\n');
					m.appendChild(pre);
				}
			}

			if(it.state === 'working') {
				var pb = document.createElement('div');
				pb.className = 'pbar';
				var pi = document.createElement('i');
				pi.style.width = it.pct + '%';
				pb.appendChild(pi);
				m.appendChild(pb);
				it.bar = pi;
				it.label = sm;
			}

			if(it.state === 'done') {
				var au = document.createElement('audio');
				au.controls = true;
				au.preload = 'none';
				au.src = it.url;
				au.className = 'ea-player';
				m.appendChild(au);
			}

			var c = document.createElement('div');
			c.className = 'ctl d-flex gap-2';
			if(it.state === 'done') {
				var a = document.createElement('a');
				a.className = 'dlb';
				a.innerHTML = '<i class="fa-solid fa-download me-2"></i>Download';
				a.href = it.url;
				a.download = it.outName;
				c.appendChild(a);
			}

			var x = document.createElement('button');
			x.className = 'btn btn-secondary-outlined';
			x.innerHTML = '<i class="fa-solid fa-xmark"></i>';
			x.title = 'Remove';
			x.setAttribute('aria-label', 'Remove');
			x.disabled = busy && it === current;
			x.onclick = function() {
				clearOut(it);
				items.splice(items.indexOf(it), 1);
				render();
			};

			c.appendChild(x);
			d.appendChild(n);
			d.appendChild(m);
			d.appendChild(c);
			box.appendChild(d);
		});
	}

	$('clear').onclick = function() {
		if(busy) return;
		items.forEach(clearOut);
		items = [];
		showErr('');
		hideStage();
		render();
	};

	function stage(label, p) {
		$('stage').hidden = false;
		$('slabel').textContent = label;
		var ind = p == null;
		$('sbarwrap').classList.toggle('ind', ind);
		$('sbar').style.width = ind ? '' : p + '%';
		$('spct').textContent = ind ? '' : p + '%';
	}

	function hideStage() {
		$('stage').hidden = true;
	}

	var batch = { n: 0, i: 0 };

	function where(it) {
		return (batch.n > 1 ? 'File ' + batch.i + ' of ' + batch.n + ' · ' : '') + it.file.name;
	}

	function setPct(it, p) {
		p = Math.max(0, Math.min(99, Math.round(p)));
		if(p === it.pct) return;
		it.pct = p;
		if(it.bar) it.bar.style.width = p + '%';
		if(it.label) it.label.textContent = 'Extracting… ' + p + '%';
		stage('Extracting · ' + where(it), p);
	}

	function ensureLoaded() {
		if(ff) return Promise.resolve(ff);
		var NS = [window.FFmpegWASM, window.FFmpegWrapper].filter(function(x) {
			return x && typeof x.FFmpeg === 'function';
		})[0];
		if(!NS) {
			var why = window.__ffFail && window.__ffFail.length ? 'These files could not be loaded (wrong name or folder, or the page is not in the folder that contains "assets"): ' + window.__ffFail.join(', ') : 'ffmpeg.js loaded, but it does not contain the converter. Download @ffmpeg/ffmpeg@0.12.10 dist/umd/ffmpeg.js again.';
			return Promise.reject(new Error(why));
		}
		var f = new NS.FFmpeg();
		f.on('log', function(e) {
			lastLog.push(e.message);
			if(lastLog.length > 400) lastLog.shift();
			if(current && current.dur) {
				var t = /time=\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(e.message);
				if(t) setPct(current, ((+t[1] * 3600 + +t[2] * 60 + +t[3]) / current.dur) * 100);
			}
		});

		var files = [
				[VENDOR + 'ffmpeg-core.js', 'text/javascript', 115000],
				[VENDOR + 'ffmpeg-core.wasm', 'application/wasm', 32200000]
			],
			got = [0, 0],
			sz = [files[0][2], files[1][2]];

		function overall() {
			return Math.min(99, Math.round(((got[0] + got[1]) / (sz[0] + sz[1])) * 100));
		}

		function grab(k) {
			return fetch(files[k][0]).then(function(r) {
				if(!r.ok) throw new Error('Could not load ' + files[k][0] + ' (error ' + r.status + '). Check the file name and folder.');
				var len = +r.headers.get('Content-Length');
				if(len) sz[k] = len;
				var rd = r.body.getReader(),
					parts = [];

				function pump() {
					return rd.read().then(function(x) {
						if(x.done) return URL.createObjectURL(new Blob(parts, { type: files[k][1] }));
						parts.push(x.value);
						got[k] += x.value.length;
						stage('Loading the audio tool (first time only, about 30 MB) · ' + ((got[0] + got[1]) / 1048576).toFixed(1) + ' MB', overall());
						return pump();
					});
				}
				return pump();
			});
		}

		stage('Loading the audio tool (first time only, about 30 MB)', 0);
		return grab(0).then(function(coreURL) {
			return grab(1).then(function(wasmURL) {
				stage('Starting the audio tool…', null);
				return f.load({ coreURL: coreURL, wasmURL: wasmURL });
			});
		}).then(function() {
			ff = f;
			return f;
		});
	}

	var noop = function() {};

	function putInput(f, it) {
		var dir = '/in' + it.id;
		var safe = it.id + '_' + it.file.name.replace(/[^\w.\-]/g, '_');
		return f.createDir(dir).then(function() {
			return f.mount('WORKERFS', { files: [new File([it.file], safe, { type: it.file.type })] }, dir);
		}).then(function() {
			return { path: dir + '/' + safe, dir: dir, mounted: true };
		}).catch(function() {
			// older browsers: copy the file instead
			return it.file.arrayBuffer().then(function(ab) {
				var p = '/' + safe;
				return f.writeFile(p, new Uint8Array(ab)).then(function() {
					return { path: p, mounted: false };
				});
			});
		});
	}

	function dropInput(f, inp) {
		if(inp.mounted) return f.unmount(inp.dir).then(function() {
			return f.deleteDir(inp.dir);
		}).catch(noop);
		return f.deleteFile(inp.path).catch(noop);
	}

	function probe(f, path) {
		lastLog = [];
		return f.exec(['-hide_banner', '-i', path]).catch(noop).then(function() {
			var text = lastLog.join('\n');
			var d = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(text);
			var a = /Stream #\S+.*?Audio:\s*([a-z0-9_]+)/i.exec(text);
			var ch = /Audio:[^\n]*?(mono|stereo|5\.1|7\.1|\d+ channels)/i.exec(text);
			return {
				dur: d ? +d[1] * 3600 + +d[2] * 60 + +d[3] : 0,
				codec: a ? a[1].toLowerCase() : null,
				channels: ch ? ch[1] : ''
			};
		});
	}

	function buildArgs(it, info, inPath) {
		var args = ['-hide_banner', '-i', inPath, '-vn', '-sn', '-dn', '-map', '0:a:0'];
		var ext, mime, note = '';

		if(opt.fmt === 'orig') {
			var c = COPY[info.codec];
			if(c) {
				ext = c[0];
				mime = c[1];
				args.push('-c:a', 'copy');
				args = args.concat(c[2]);
				return { args: args, ext: ext, mime: mime, note: info.codec.toUpperCase() + ' copied as is' };
			}
			
			ext = 'm4a';
			mime = 'audio/mp4';
			args.push('-c:a', 'aac', '-b:a', '256k', '-f', 'ipod');
			return { args: args, ext: ext, mime: mime, note: 'saved as M4A, the original sound (' + info.codec + ') has no audio-only file type' };
		}

		var filters = [];
		if($('optNorm').checked) filters.push('loudnorm=I=-16:TP=-1.5:LRA=11');
		if($('optFade').checked && info.dur > 5) filters.push('afade=t=in:d=2', 'afade=t=out:st=' + Math.max(0, info.dur - 2).toFixed(2) + ':d=2');
		if(filters.length) args.push('-af', filters.join(','));
		if(opt.ch !== 'keep') args.push('-ac', opt.ch);
		
		if($('optNorm').checked) args.push('-ar', '48000');

		ext = opt.fmt;
		mime = MIME[opt.fmt];
		if(opt.fmt === 'mp3') args.push('-c:a', 'libmp3lame', '-b:a', BITRATE.mp3[opt.q], '-id3v2_version', '3');
		else if(opt.fmt === 'm4a') args.push('-c:a', 'aac', '-b:a', BITRATE.m4a[opt.q], '-f', 'ipod');
		else if(opt.fmt === 'ogg') args.push('-c:a', 'libvorbis', '-q:a', BITRATE.ogg[opt.q]);
		else if(opt.fmt === 'flac') args.push('-c:a', 'flac', '-compression_level', '5');
		else args.push('-c:a', 'pcm_s16le');
		
		if((opt.fmt === 'mp3' || opt.fmt === 'ogg') && opt.ch === 'keep' && /5\.1|7\.1|[3-9] channels/.test(info.channels)) {
			args.push('-ac', '2');
			note = 'surround sound mixed down to stereo';
		}
		return { args: args, ext: ext, mime: mime, note: note };
	}

	function extractOne(it) {
		current = it;
		batch.i++;
		it.state = 'working';
		it.pct = 0;
		it.note = '';
		it.log = null;
		render();
		stage('Extracting · ' + where(it), 0);
		var f, inp, outN;
		return ensureLoaded().then(function(x) {
			f = x;
			return putInput(f, it);
		}).then(function(p) {
			inp = p;
			return probe(f, inp.path);
		}).then(function(info) {
			if(cancelled) throw new Error('cancel');
			if(!info.codec) {
				var e = new Error('This video has no sound to extract.');
				e.quiet = true;
				throw e;
			}
			it.dur = info.dur;
			var job = buildArgs(it, info, inp.path);
			outN = 'out_' + it.id + '.' + job.ext;
			lastLog = [];
			return f.exec(job.args.concat(['-y', outN])).then(function(code) {
				if(cancelled) throw new Error('cancel');
				if(code !== 0) throw new Error('The audio could not be extracted.');
				return f.readFile(outN);
			}).then(function(data) {
				if(!data || !data.length) throw new Error('The audio file came out empty.');
				it.blob = new Blob([data.buffer], { type: job.mime });
				it.url = URL.createObjectURL(it.blob);
				it.outName = baseName(it.file.name) + '.' + job.ext;
				it.note = job.note;
				it.pct = 100;
				it.state = 'done';
			});
		}).catch(function(e) {
			if(e && e.message === 'cancel') {
				it.state = 'queued';
				return;
			}
			it.state = 'error';
			it.msg = (e && e.message) || 'Failed';
			if(!(e && e.quiet)) it.log = lastLog.slice(-40);
		}).then(function() {
			if(f && inp && ff) {
				return dropInput(f, inp).then(function() {
					if(outN) return f.deleteFile(outN).catch(noop);
				});
			}
		});
	}

	$('go').onclick = function() {
		if(busy) return;
		showErr('');
		cancelled = false;
		busy = true;
		var todo = items.filter(function(i) {
			return i.state === 'queued' || i.state === 'error';
		});
		batch = { n: todo.length, i: 0 };
		render();
		var chain = Promise.resolve();
		todo.forEach(function(it) {
			chain = chain.then(function() {
				if(cancelled) return;
				return extractOne(it);
			});
		});
		chain.then(function() {
			if(cancelled) {
				hideStage();
				return;
			}
			var ok = todo.filter(function(i) {
				return i.state === 'done';
			}).length;
			if(ok) stage('All done · ' + ok + ' audio file' + (ok === 1 ? '' : 's') + ' ready', 100);
			else hideStage();
		}).catch(function(e) {
			showErr(e.message);
			hideStage();
		}).then(function() {
			busy = false;
			current = null;
			render();
		});
	};

	$('cancel').onclick = function() {
		cancelled = true;
		hideStage();
		if(ff) {
			try {
				ff.terminate();
			} catch (e) {}
			ff = null;
		}
	};

	$('zipAll').onclick = function() {
		var done = items.filter(function(i) {
			return i.state === 'done';
		});
		if(!done.length) return;
		if(!window.JSZip) {
			showErr('The ZIP tool did not load. Download the files one by one instead.');
			return;
		}
		var zip = new JSZip(),
			used = {};
		done.forEach(function(it) {
			var name = it.outName,
				k = 2;
			while(used[name]) name = baseName(it.outName) + ' (' + k++ + ').' + it.outName.split('.').pop();
			used[name] = 1;
			zip.file(name, it.blob);
		});
		var b = $('zipAll');
		b.disabled = true;
		zip.generateAsync({ type: 'blob', compression: 'STORE' }).then(function(blob) {
			var a = document.createElement('a');
			a.href = URL.createObjectURL(blob);
			a.download = 'extracted-audio.zip';
			document.body.appendChild(a);
			a.click();
			a.remove();
			setTimeout(function() {
				URL.revokeObjectURL(a.href);
			}, 2000);
			b.disabled = false;
		});
	};
})();