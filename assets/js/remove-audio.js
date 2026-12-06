(function() {
	'use strict';

	var VENDOR = 'assets/vendors/ffmpeg/';

	var $ = function(i) {
		return document.getElementById(i);
	};

	var opt = {
			how: 'remove',
			fmt: 'same'
		},
		items = [],
		uid = 0,
		ff = null,
		current = null,
		busy = false,
		cancelled = false,
		lastLog = [];

	/* ---------- Options ---------- */

	var D = {
		remove: ['Remove the sound completely', 'The sound track is taken out and the picture is copied exactly as it is, so there is no loss of quality and it only takes a few seconds, even for long videos.'],
		silent: ['Replace the sound with silence', 'The video keeps a sound track, but it is completely silent. Choose this if an app, editor or website refuses videos without sound. The picture is copied exactly as it is.'],
		lower: ['Make the sound quieter', 'Turns the volume down instead of removing it, for example to keep a little background sound under your own music or voice-over. The picture is copied exactly as it is.']
	};

	// file types that can hold the video stream as it is, and the sound format each one uses
	var BOX = {
		mp4: { ext: 'mp4', mime: 'video/mp4', audio: ['-c:a', 'aac', '-b:a', '160k'], flags: ['-movflags', '+faststart'] },
		m4v: { ext: 'm4v', mime: 'video/mp4', audio: ['-c:a', 'aac', '-b:a', '160k'], flags: ['-movflags', '+faststart'] },
		mov: { ext: 'mov', mime: 'video/quicktime', audio: ['-c:a', 'aac', '-b:a', '160k'], flags: ['-movflags', '+faststart'] },
		mkv: { ext: 'mkv', mime: 'video/x-matroska', audio: ['-c:a', 'aac', '-b:a', '160k'], flags: [] },
		webm: { ext: 'webm', mime: 'video/webm', audio: ['-c:a', 'libopus', '-b:a', '128k'], flags: [] },
		avi: { ext: 'avi', mime: 'video/x-msvideo', audio: ['-c:a', 'libmp3lame', '-b:a', '160k'], flags: [] },
		flv: { ext: 'flv', mime: 'video/x-flv', audio: ['-c:a', 'aac', '-b:a', '160k'], flags: [] },
		ts: { ext: 'ts', mime: 'video/mp2t', audio: ['-c:a', 'aac', '-b:a', '160k'], flags: [] },
		'3gp': { ext: '3gp', mime: 'video/3gpp', audio: ['-c:a', 'aac', '-b:a', '96k'], flags: [] }
	};
	var ALIAS = { mts: 'ts', m2ts: 'ts', mpg: 'ts', mpeg: 'ts', vob: 'ts', wmv: 'mkv', ogv: 'mkv', '3g2': '3gp', qt: 'mov' };
	// video codecs an MP4 file can hold as they are
	var MP4_OK = /^(h264|hevc|h265|av1|mpeg4|vp9)$/;

	function setDesc() {
		$('dtitle').textContent = D[opt.how][0];
		$('dtext').textContent = D[opt.how][1];
		$('optVol').hidden = opt.how !== 'lower';
	}
	setDesc();

	$('vol').oninput = function() {
		$('volVal').textContent = $('vol').value + '%';
	};
	$('vol').onchange = resetDone;

	/* ---------- Helpers ---------- */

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
		return n.replace(/\.[^.]+$/, '') || 'video';
	}

	/* ---------- Adding files ---------- */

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
	// files can also be dropped on the list once it is showing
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
			return /^video\//.test(f.type) || /\.(mp4|m4v|mov|mkv|webm|avi|mpe?g|wmv|flv|3gp|3g2|ts|mts|m2ts|ogv|vob|qt)$/i.test(f.name);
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

	/* ---------- Settings ---------- */

	document.querySelectorAll('.opt .modes').forEach(function(g) {
		g.onclick = function(e) {
			var b = e.target.closest('button');
			if(!b || busy) return;
			opt[g.dataset.k] = b.dataset.v;
			[].forEach.call(g.children, function(x) {
				x.classList.toggle('on', x === b);
			});
			if(g.dataset.k === 'how') setDesc();
			resetDone();
		};
	});

	// a different setting means the finished files need to be made again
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

	/* ---------- List ---------- */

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
		$('go').innerHTML = busy ? '<i class="fa-solid fa-volume-xmark me-2"></i>Working…' : '<i class="fa-solid fa-volume-xmark me-2"></i>Remove audio';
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
			m.className = 'meta';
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
				txt = 'Working… ' + it.pct + '%';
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
				var vd = document.createElement('video');
				vd.controls = true;
				vd.preload = 'metadata';
				vd.playsInline = true;
				vd.src = it.url;
				vd.className = 'ra-player';
				m.appendChild(vd);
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

	/* ---------- Progress bar ---------- */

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
		if(it.label) it.label.textContent = 'Working… ' + p + '%';
		stage('Working · ' + where(it), p);
	}

	/* ---------- ffmpeg (same loader as the other video tools) ---------- */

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
						stage('Loading the video tool (first time only, about 30 MB) · ' + ((got[0] + got[1]) / 1048576).toFixed(1) + ' MB', overall());
						return pump();
					});
				}
				return pump();
			});
		}

		stage('Loading the video tool (first time only, about 30 MB)', 0);
		return grab(0).then(function(coreURL) {
			return grab(1).then(function(wasmURL) {
				stage('Starting the video tool…', null);
				return f.load({ coreURL: coreURL, wasmURL: wasmURL });
			});
		}).then(function() {
			ff = f;
			return f;
		});
	}

	var noop = function() {};

	// Put the video where ffmpeg can read it. Mounting reads the file straight from disk,
	// so even very large videos are not copied into memory.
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

	// read the length and the audio codec from ffmpeg's description of the file
	function probe(f, path) {
		lastLog = [];
		return f.exec(['-hide_banner', '-i', path]).catch(noop).then(function() {
			var text = lastLog.join('\n');
			var d = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(text);
			var a = /Stream #\S+.*?Audio:\s*([a-z0-9_]+)/i.exec(text);
			var v = /Stream #\S+.*?Video:\s*([a-z0-9_]+)/i.exec(text);
			var ch = /Audio:[^\n]*?(mono|stereo|5\.1|7\.1|\d+ channels)/i.exec(text);
			return {
				dur: d ? +d[1] * 3600 + +d[2] * 60 + +d[3] : 0,
				codec: a ? a[1].toLowerCase() : null,
				vcodec: v ? v[1].toLowerCase() : null,
				channels: ch ? ch[1] : ''
			};
		});
	}

	function buildArgs(it, info, inPath) {
		var ext = (it.file.name.split('.').pop() || '').toLowerCase();
		var key = ALIAS[ext] || ext;
		var note = '';
		if(opt.fmt === 'mp4' || !BOX[key]) {
			if(opt.fmt !== 'mp4') note = 'saved as MP4';
			key = 'mp4';
		}
		// MP4 cannot hold every kind of video stream; Matroska (MKV) can hold almost anything
		if((key === 'mp4' || key === 'm4v' || key === 'mov') && info.vcodec && !MP4_OK.test(info.vcodec)) {
			key = 'mkv';
			note = 'saved as MKV because this kind of video (' + info.vcodec + ') cannot go in an MP4';
		}
		if(key === 'webm' && info.vcodec && !/^(vp8|vp9|av1)$/.test(info.vcodec)) {
			key = 'mkv';
			note = 'saved as MKV';
		}
		var box = BOX[key];
		var args = ['-hide_banner', '-i', inPath];

		if(opt.how === 'remove' || (opt.how === 'lower' && !info.codec)) {
			args.push('-map', '0:v:0', '-c:v', 'copy', '-an', '-sn', '-dn');
			if(opt.how === 'lower') note = (note ? note + ' · ' : '') + 'this video had no sound';
		} else if(opt.how === 'silent') {
			// a silent sound track that is exactly as long as the video
			args = ['-hide_banner', '-i', inPath, '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000',
				'-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-shortest', '-sn', '-dn'];
			args = args.concat(box.audio);
		} else {
			var v = (+$('vol').value / 100).toFixed(2);
			args.push('-map', '0:v:0', '-map', '0:a:0', '-c:v', 'copy', '-af', 'volume=' + v, '-sn', '-dn');
			args = args.concat(box.audio);
		}
		args = args.concat(box.flags);
		if(key === 'mov' || key === 'mp4' || key === 'm4v') {
			// keep the rotation of phone videos
			args.push('-map_metadata', '0');
		}
		return { args: args, ext: box.ext, mime: box.mime, note: note };
	}

	function extractOne(it) {
		current = it;
		batch.i++;
		it.state = 'working';
		it.pct = 0;
		it.note = '';
		it.log = null;
		render();
		stage('Working · ' + where(it), 0);
		var f, inp, outN;
		return ensureLoaded().then(function(x) {
			f = x;
			return putInput(f, it);
		}).then(function(p) {
			inp = p;
			return probe(f, inp.path);
		}).then(function(info) {
			if(cancelled) throw new Error('cancel');
			if(!info.vcodec) {
				var e = new Error('This file has no video picture. Use it as an audio file instead.');
				e.quiet = true;
				throw e;
			}
			it.dur = info.dur;
			var job = buildArgs(it, info, inp.path);
			outN = 'out_' + it.id + '.' + job.ext;
			lastLog = [];
			return f.exec(job.args.concat(['-y', outN])).then(function(code) {
				if(cancelled) throw new Error('cancel');
				if(code !== 0) throw new Error('The video could not be processed.');
				return f.readFile(outN);
			}).then(function(data) {
				if(!data || !data.length) throw new Error('The new video came out empty.');
				it.blob = new Blob([data.buffer], { type: job.mime });
				it.url = URL.createObjectURL(it.blob);
				it.outName = baseName(it.file.name) + (opt.how === 'lower' ? '-quiet.' : '-muted.') + job.ext;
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
			if(ok) stage('All done · ' + ok + ' video' + (ok === 1 ? '' : 's') + ' ready', 100);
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

	/* ---------- Download all as ZIP ---------- */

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
			a.download = 'muted-videos.zip';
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
