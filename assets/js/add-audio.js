(function() {
	'use strict';

	var VENDOR = 'assets/vendors/ffmpeg/';

	var $ = function(i) {
		return document.getElementById(i);
	};

	var how = 'replace',
		video = null, // { file, url, dur }
		audio = null, // { file, url, dur }
		ff = null,
		current = null,
		busy = false,
		cancelled = false,
		lastLog = [],
		resultUrl = null;

	var D = {
		replace: ['Replace the sound', "The video's own sound is removed and only your new audio is heard. Good for music videos, slideshows and voice-overs on silent clips."],
		mix: ['Mix both sounds', "Your new audio plays together with the video's own sound. Turn the video's sound down to keep music in the background, or the music down to keep voices clear."]
	};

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

	function setPct(it, p) {
		p = Math.max(0, Math.min(99, Math.round(p)));
		if(p === it.pct) return;
		it.pct = p;
		stage('Adding the audio · ' + video.file.name, p);
	}

	function setDesc() {
		$('dtitle').textContent = D[how][0];
		$('dtext').textContent = D[how][1];
		$('optOrig').hidden = how !== 'mix';
	}

	function isVideo(f) {
		return /^video\//.test(f.type) || /\.(mp4|m4v|mov|mkv|webm|avi|mpe?g|wmv|flv|3gp|ts|mts|m2ts|ogv)$/i.test(f.name);
	}

	function isAudio(f) {
		return /^audio\//.test(f.type) || /\.(mp3|m4a|wav|aac|ogg|oga|opus|flac|wma|amr|aiff?)$/i.test(f.name);
	}

	/* ---------- Choosing files ---------- */

	function mediaDur(f, tag) {
		return new Promise(function(res) {
			var el = document.createElement(tag);
			el.preload = 'metadata';
			var u = URL.createObjectURL(f);
			el.onloadedmetadata = function() {
				URL.revokeObjectURL(u);
				res(isFinite(el.duration) ? el.duration : 0);
			};
			el.onerror = function() {
				URL.revokeObjectURL(u);
				res(0);
			};
			el.src = u;
		});
	}

	function setVideo(f) {
		if(video) URL.revokeObjectURL(video.url);
		video = { file: f, url: URL.createObjectURL(f), dur: 0 };
		$('vName').textContent = f.name;
		$('vInfo').textContent = size(f.size);
		var p = $('vPlayer');
		p.src = video.url;
		p.hidden = false;
		p.onloadedmetadata = function() {
			if(isFinite(p.duration)) {
				video.dur = p.duration;
				$('vInfo').textContent = clock(p.duration) + ' · ' + size(f.size) + (p.videoWidth ? ' · ' + p.videoWidth + ' × ' + p.videoHeight : '');
			}
		};
		p.onerror = function() {
			$('vInfo').textContent = size(f.size) + ' · this browser cannot preview it, but it can still be processed';
		};
		clearResult();
		update();
	}

	function setAudio(f) {
		if(audio) URL.revokeObjectURL(audio.url);
		audio = { file: f, url: URL.createObjectURL(f), dur: 0 };
		var fromVideo = isVideo(f) ? ' · the sound of this video will be used' : '';
		$('aName').textContent = f.name;
		$('aInfo').textContent = size(f.size) + fromVideo;
		$('aPick').textContent = 'Change';
		$('aPick').className = 'btn btn-secondary-outlined btn-sm';
		var mine = audio;
		mediaDur(f, isVideo(f) ? 'video' : 'audio').then(function(d) {
			mine.dur = d;
			if(d && audio === mine) $('aInfo').textContent = clock(d) + ' · ' + size(f.size) + fromVideo;
		});
		drawWave(f);
		clearResult();
		update();
	}

	// a quick waveform so it is easy to see where the music starts
	function drawWave(f) {
		var cv = $('aWave');
		cv.hidden = true;
		f.arrayBuffer().then(function(buf) {
			var Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
			return new Ctx(1, 8000, 8000).decodeAudioData(buf);
		}).then(function(ab) {
			if(!audio || audio.file !== f) return;
			if(!audio.dur) audio.dur = ab.duration;
			var d = ab.getChannelData(0);
			cv.hidden = false;
			var dpr = window.devicePixelRatio || 1;
			cv.width = Math.max(100, cv.clientWidth * dpr);
			cv.height = 60 * dpr;
			var g = cv.getContext('2d'),
				W = cv.width,
				H = cv.height,
				step = d.length / W;
			g.clearRect(0, 0, W, H);
			g.fillStyle = (getComputedStyle(document.documentElement).getPropertyValue('--primary') || '#ff6224').trim();
			for(var x = 0; x < W; x++) {
				var mx = 0;
				for(var i = Math.floor(x * step); i < Math.floor((x + 1) * step); i += 4) mx = Math.max(mx, Math.abs(d[i] || 0));
				var h = Math.max(1, mx * H * 0.95);
				g.fillRect(x, (H - h) / 2, 1, h);
			}
		}).catch(function() {
			cv.hidden = true;
		});
	}

	function take(list) {
		showErr('');
		[].slice.call(list || []).forEach(function(f) {
			if(isAudio(f)) setAudio(f);
			else if(isVideo(f)) {
				// the first video is the picture; a second one is used for its sound
				if(!video) setVideo(f);
				else setAudio(f);
			}
		});
		if(!video && !audio) showErr('Please choose a video and an audio file.');
		$('dropzone').hidden = !!(video || audio);
		$('tool').hidden = !(video || audio);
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
		take(e.dataTransfer.files);
	});
	fi.onchange = function() {
		take(fi.files);
		fi.value = '';
	};
	// files can also be dropped onto either card
	[['vCard', function(f) {
		if(isVideo(f)) setVideo(f);
	}], ['aCard', function(f) {
		if(isAudio(f) || isVideo(f)) setAudio(f);
	}]].forEach(function(p) {
		var c = $(p[0]);
		c.addEventListener('dragover', function(e) {
			e.preventDefault();
			c.classList.add('drag');
		});
		c.addEventListener('dragleave', function() {
			c.classList.remove('drag');
		});
		c.addEventListener('drop', function(e) {
			e.preventDefault();
			c.classList.remove('drag');
			if(e.dataTransfer.files[0]) p[1](e.dataTransfer.files[0]);
		});
	});
	$('vPick').onclick = function() {
		$('vInput').click();
	};
	$('aPick').onclick = function() {
		$('aInput').click();
	};
	$('vInput').onchange = function() {
		if(this.files[0]) setVideo(this.files[0]);
		this.value = '';
	};
	$('aInput').onchange = function() {
		if(this.files[0]) setAudio(this.files[0]);
		this.value = '';
	};

	/* ---------- Settings ---------- */

	document.querySelectorAll('.opt .modes').forEach(function(g) {
		g.onclick = function(e) {
			var b = e.target.closest('button');
			if(!b || busy) return;
			how = b.dataset.v;
			[].forEach.call(g.children, function(x) {
				x.classList.toggle('on', x === b);
			});
			setDesc();
			clearResult();
			syncPreview();
		};
	});
	[['aVol', 'aVolVal'], ['oVol', 'oVolVal']].forEach(function(p) {
		$(p[0]).oninput = function() {
			$(p[1]).textContent = this.value + '%';
			clearResult();
			syncPreview();
		};
	});
	['startAt', 'skip', 'loop', 'fade', 'toMp4'].forEach(function(id) {
		$(id).onchange = function() {
			clearResult();
			syncPreview(true);
		};
	});
	setDesc();

	function num(id) {
		var v = parseFloat($(id).value);
		return isFinite(v) && v > 0 ? v : 0;
	}

	function update() {
		$('go').disabled = busy || !video || !audio;
		$('preview').disabled = !video || !audio;
		$('cancel').hidden = !busy;
		$('go').hidden = busy;
		$('clear').disabled = busy;
	}

	function clearResult() {
		$('result').hidden = true;
		if(resultUrl) {
			URL.revokeObjectURL(resultUrl);
			resultUrl = null;
		}
		$('rPlayer').removeAttribute('src');
	}

	/* ---------- Preview: play the video with the new audio in step ---------- */

	var pv = $('vPlayer'),
		pa = new Audio(),
		previewing = false;

	function audioTime() {
		// where the new audio should be for the current video time
		var t = pv.currentTime - num('startAt');
		if(t < 0) return null;
		var len = audio.dur - num('skip');
		if(!audio.dur) return num('skip') + t;
		if(len <= 0) return null;
		if(t >= len) {
			if(!$('loop').checked) return null;
			t = t % len;
		}
		return num('skip') + t;
	}

	function fadeGain() {
		if(!$('fade').checked || !video.dur) return 1;
		var t = pv.currentTime,
			s = num('startAt');
		var g = 1;
		if(t - s < 1) g = Math.max(0, t - s);
		if(video.dur - t < 2) g = Math.min(g, Math.max(0, (video.dur - t) / 2));
		return g;
	}

	function syncPreview(seekAlso) {
		if(!previewing || !audio || !video) return;
		pv.volume = how === 'mix' ? Math.min(1, +$('oVol').value / 100) : 0;
		pa.volume = Math.min(1, (+$('aVol').value / 100) * fadeGain());
		var at = audioTime();
		if(at == null || pv.paused) {
			pa.pause();
			return;
		}
		if(seekAlso || Math.abs(pa.currentTime - at) > 0.25) pa.currentTime = at;
		if(pa.paused) pa.play().catch(function() {});
	}

	$('preview').onclick = function() {
		if(!video || !audio) return;
		previewing = true;
		if(pa.src !== audio.url) pa.src = audio.url;
		pv.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
		pv.currentTime = Math.max(0, num('startAt') - 1);
		pv.play().catch(function() {});
		syncPreview(true);
	};
	pv.addEventListener('play', function() {
		syncPreview(true);
	});
	pv.addEventListener('pause', function() {
		pa.pause();
	});
	pv.addEventListener('seeked', function() {
		syncPreview(true);
	});
	pv.addEventListener('timeupdate', function() {
		syncPreview(false);
	});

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


	/* ---------- Making the file ---------- */

	var BOX = {
		mp4: { ext: 'mp4', mime: 'video/mp4', audio: ['-c:a', 'aac', '-b:a', '192k'], flags: ['-movflags', '+faststart'] },
		m4v: { ext: 'm4v', mime: 'video/mp4', audio: ['-c:a', 'aac', '-b:a', '192k'], flags: ['-movflags', '+faststart'] },
		mov: { ext: 'mov', mime: 'video/quicktime', audio: ['-c:a', 'aac', '-b:a', '192k'], flags: ['-movflags', '+faststart'] },
		mkv: { ext: 'mkv', mime: 'video/x-matroska', audio: ['-c:a', 'aac', '-b:a', '192k'], flags: [] },
		webm: { ext: 'webm', mime: 'video/webm', audio: ['-c:a', 'libvorbis', '-q:a', '6'], flags: [] }
	};
	var ALIAS = { avi: 'mkv', wmv: 'mkv', flv: 'mkv', ts: 'mkv', mts: 'mkv', m2ts: 'mkv', mpg: 'mkv', mpeg: 'mkv', ogv: 'mkv', '3gp': 'mp4', qt: 'mov' };
	var MP4_OK = /^(h264|hevc|h265|av1|mpeg4|vp9)$/;

	function buildArgs(vPath, aPath, vInfo, aInfo) {
		var ext = (video.file.name.split('.').pop() || '').toLowerCase();
		var key = $('toMp4').checked ? 'mp4' : ALIAS[ext] || (BOX[ext] ? ext : 'mp4');
		var note = '';
		if(!$('toMp4').checked && ALIAS[ext]) note = 'saved as ' + key.toUpperCase();
		if((key === 'mp4' || key === 'm4v' || key === 'mov') && vInfo.vcodec && !MP4_OK.test(vInfo.vcodec)) {
			key = 'mkv';
			note = 'saved as MKV because this kind of video (' + vInfo.vcodec + ') cannot go in an MP4';
		}
		if(key === 'webm' && vInfo.vcodec && !/^(vp8|vp9|av1)$/.test(vInfo.vcodec)) {
			key = 'mkv';
			note = 'saved as MKV';
		}
		var box = BOX[key];
		var dur = vInfo.dur;
		var start = Math.min(num('startAt'), Math.max(0, dur - 0.1));

		var args = ['-hide_banner', '-i', vPath];
		// repeat a short track just enough times to reach the end of the video
		var usable = aInfo.dur - num('skip');
		if($('loop').checked && aInfo.dur && usable > 0.2 && usable < dur - start) {
			args.push('-stream_loop', String(Math.min(999, Math.ceil((dur - start) / usable))));
		}
		if(num('skip')) args.push('-ss', String(num('skip')));
		args.push('-i', aPath);

		// new audio: volume, start time, fades, then silence to the end of the video
		var f = ['[1:a:0]aresample=48000,volume=' + (+$('aVol').value / 100).toFixed(2)];
		if(start > 0) f.push('adelay=delays=' + Math.round(start * 1000) + ':all=1');
		if($('fade').checked) {
			f.push('afade=t=in:st=' + start.toFixed(2) + ':d=1');
			if(dur > start + 3) f.push('afade=t=out:st=' + Math.max(0, dur - 2).toFixed(2) + ':d=2');
		}
		// pad with silence and cut to exactly the video's length, so the sound always ends with the picture
		f.push('apad=whole_dur=' + dur.toFixed(3), 'atrim=0:' + dur.toFixed(3));
		var graph = f.join(',') + '[n]';
		var out = '[n]';
		if(how === 'mix' && vInfo.codec) {
			graph += ';[0:a:0]aresample=48000,volume=' + (+$('oVol').value / 100).toFixed(2) + ',apad=whole_dur=' + dur.toFixed(3) + ',atrim=0:' + dur.toFixed(3) + '[o];[o][n]amix=inputs=2:duration=longest:dropout_transition=0:normalize=0[m]';
			out = '[m]';
		} else if(how === 'mix') {
			note = (note ? note + ' · ' : '') + 'the video had no sound of its own';
		}
		args.push('-filter_complex', graph, '-map', '0:v:0', '-map', out, '-c:v', 'copy');
		args = args.concat(box.audio);
		args.push('-ac', '2', '-t', dur.toFixed(3), '-sn', '-dn');
		args = args.concat(box.flags);
		return { args: args, ext: box.ext, mime: box.mime, note: note };
	}

	$('go').onclick = function() {
		if(busy || !video || !audio) return;
		showErr('');
		clearResult();
		pv.pause();
		cancelled = false;
		busy = true;
		update();
		var it = { id: Date.now(), file: video.file, pct: 0, dur: 0 };
		var ai = { id: it.id + 1, file: audio.file };
		current = it;
		var f, vin, ain, outN, vInfo;
		stage('Adding the audio · ' + video.file.name, 0);
		ensureLoaded().then(function(x) {
			f = x;
			return putInput(f, it);
		}).then(function(p) {
			vin = p;
			return putInput(f, ai);
		}).then(function(p) {
			ain = p;
			return probe(f, vin.path);
		}).then(function(info) {
			if(!info.vcodec) throw new Error('The video file has no picture. Choose a video as the first file.');
			vInfo = info;
			return probe(f, ain.path);
		}).then(function(aInfo) {
			if(!aInfo.codec) throw new Error('The audio file has no sound that can be used.');
			if(cancelled) throw new Error('cancel');
			if(!vInfo.dur) throw new Error('The length of the video could not be read.');
			it.dur = vInfo.dur; // progress is measured against the video length
			if(aInfo.dur && num('skip') >= aInfo.dur) throw new Error('Skip the first is longer than the audio (' + clock(aInfo.dur) + '). Use a smaller number.');
			var job = buildArgs(vin.path, ain.path, vInfo, aInfo);
			outN = 'out_' + it.id + '.' + job.ext;
			lastLog = [];
			return f.exec(job.args.concat(['-y', outN])).then(function(code) {
				if(cancelled) throw new Error('cancel');
				if(code !== 0) throw new Error('The audio could not be added.');
				return f.readFile(outN);
			}).then(function(data) {
				if(!data || !data.length) throw new Error('The new video came out empty.');
				var blob = new Blob([data.buffer], { type: job.mime });
				resultUrl = URL.createObjectURL(blob);
				var name = baseName(video.file.name) + '-with-audio.' + job.ext;
				$('rPlayer').src = resultUrl;
				$('rName').textContent = name;
				$('rInfo').textContent = clock(vInfo.dur) + ' · ' + size(blob.size) + (job.note ? ' · ' + job.note : '');
				$('rDownload').href = resultUrl;
				$('rDownload').download = name;
				$('result').hidden = false;
				stage('Done · ' + name + ' is ready', 100);
			});
		}).catch(function(e) {
			hideStage();
			if(e && e.message === 'cancel') return;
			var msg = (e && e.message) || 'Something went wrong.';
			showErr(msg + (/could not be added/.test(msg) ? ' Details: ' + lastLog.slice(-6).join(' ') : ''));
		}).then(function() {
			current = null;
			var jobs = [];
			if(f && ff) {
				if(vin) jobs.push(dropInput(f, vin));
				if(ain) jobs.push(dropInput(f, ain));
				if(outN) jobs.push(f.deleteFile(outN).catch(noop));
			}
			return Promise.all(jobs);
		}).then(function() {
			busy = false;
			update();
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

	$('clear').onclick = function() {
		if(busy) return;
		pv.pause();
		pa.pause();
		previewing = false;
		if(video) URL.revokeObjectURL(video.url);
		if(audio) URL.revokeObjectURL(audio.url);
		video = audio = null;
		clearResult();
		hideStage();
		showErr('');
		pv.removeAttribute('src');
		pv.hidden = true;
		$('aWave').hidden = true;
		$('vName').textContent = 'Choose a video';
		$('vInfo').textContent = '';
		$('aName').textContent = 'Choose an audio file';
		$('aInfo').textContent = 'MP3, M4A, WAV, OGG, FLAC, or a video to take the sound from';
		$('aPick').textContent = 'Choose audio';
		$('aPick').className = 'btn btn-primary btn-sm';
		$('dropzone').hidden = false;
		$('tool').hidden = true;
		update();
	};

	update();
})();
