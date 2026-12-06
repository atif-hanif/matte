(function() {
	'use strict';

	const $ = (id) => document.getElementById(id);
	const inEl = $('jtIn'),
		treeEl = $('jtTree'),
		statusEl = $('jtStatus'),
		sizeEl = $('jtSize'),
		errBox = $('jtErr'),
		pathEl = $('jtPath'),
		searchEl = $('jtSearch'),
		countEl = $('jtCount'),
		levelSel = $('jtLevel'),
		sortEl = $('jtSort'),
		toast = $('jtToast');

	const CHUNK = 500; // children shown at a time in big arrays and objects
	const EXPAND_ALL_LIMIT = 20000; // nodes

	let root = null,
		selected = null,
		fileName = 'data.json',
		timer = 0,
		matches = [],
		matchIdx = -1,
		query = '',
		errPos = -1,
		nodeCount = 0;

	// ---------- parsing (keeps key order, duplicate keys and exact numbers) ----------

	function parseJson(s) {
		let i = 0;
		const fail = (m, at) => {
			at = at == null ? i : at;
			const pre = s.slice(0, at).split('\n');
			const e = new Error(m + ' at line ' + pre.length + ', column ' + (pre[pre.length - 1].length + 1));
			e.pos = at;
			throw e;
		};
		const ws = () => {
			while(i < s.length && ' \t\n\r﻿'.indexOf(s[i]) >= 0) i++;
		};

		function val() {
			ws();
			const c = s[i];
			if(c === '{') {
				i++;
				const items = [];
				ws();
				if(s[i] === '}') {
					i++;
					return { t: 'o', v: items };
				}
				for(;;) {
					ws();
					if(s[i] !== '"') fail(i >= s.length ? 'Unexpected end of JSON' : 'Expected a quoted key');
					const k = str();
					ws();
					if(s[i] !== ':') fail('Expected ":" after the key');
					i++;
					items.push([k, val()]);
					ws();
					if(s[i] === ',') {
						i++;
						continue;
					}
					if(s[i] === '}') {
						i++;
						return { t: 'o', v: items };
					}
					fail(i >= s.length ? 'Unexpected end of JSON' : 'Expected "," or "}"');
				}
			}
			if(c === '[') {
				i++;
				const items = [];
				ws();
				if(s[i] === ']') {
					i++;
					return { t: 'a', v: items };
				}
				for(;;) {
					items.push(val());
					ws();
					if(s[i] === ',') {
						i++;
						continue;
					}
					if(s[i] === ']') {
						i++;
						return { t: 'a', v: items };
					}
					fail(i >= s.length ? 'Unexpected end of JSON' : 'Expected "," or "]"');
				}
			}
			if(c === '"') return { t: 's', v: str() };
			const m = /^(-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?|true|false|null)/.exec(s.slice(i, i + 400));
			if(!m) fail(i >= s.length ? 'Unexpected end of JSON' : 'Unexpected character "' + c + '"');
			i += m[0].length;
			const w = m[0];
			return w === 'null' ? { t: 'z', v: 'null' } : (w === 'true' || w === 'false') ? { t: 'b', v: w } : { t: 'n', v: w };
		}

		function str() {
			const st = i;
			i++;
			while(i < s.length && s[i] !== '"') {
				if(s[i] === '\n') fail('Line break inside a string');
				if(s[i] === '\\') {
					if(!/["\\\/bfnrtu]/.test(s[i + 1] || '')) fail('Bad escape "\\' + (s[i + 1] || '') + '"');
					if(s[i + 1] === 'u' && !/^[0-9a-fA-F]{4}$/.test(s.substr(i + 2, 4))) fail('Bad \\u escape');
					i += 2;
				} else i++;
			}
			if(i >= s.length) fail('Unterminated string', st);
			i++;
			return JSON.parse(s.slice(st, i));
		}
		const v = val();
		ws();
		if(i < s.length) fail('Unexpected text after the end of the JSON');
		return v;
	}

	// ---------- building the tree model ----------

	function pathPart(key, isIndex) {
		if(isIndex) return '[' + key + ']';
		return /^[A-Za-z_$][\w$]*$/.test(key) ? '.' + key : '[' + JSON.stringify(key) + ']';
	}

	function build(p, key, isIndex, parent, depth) {
		const n = {
			t: p.t,
			key: key,
			isIndex: isIndex,
			parent: parent,
			depth: depth,
			path: parent ? parent.path + pathPart(key, isIndex) : '$',
			open: false,
			shown: CHUNK
		};
		nodeCount++;
		if(p.t === 'o') {
			let items = p.v;
			if(sortEl.checked) items = items.slice().sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
			n.kids = items.map((kv) => build(kv[1], kv[0], false, n, depth + 1));
		} else if(p.t === 'a') {
			n.kids = p.v.map((x, idx) => build(x, idx, true, n, depth + 1));
		} else n.v = p.v;
		return n;
	}

	function walk(n, fn) {
		fn(n);
		if(n.kids) n.kids.forEach((k) => walk(k, fn));
	}

	function maxDepth(n) {
		let d = 0;
		walk(n, (x) => {
			if(x.depth > d) d = x.depth;
		});
		return d;
	}

	function toJson(n, indent, lvl) {
		if(!n.kids) return n.t === 's' ? JSON.stringify(n.v) : n.v;
		const [o, c] = n.t === 'o' ? ['{', '}'] : ['[', ']'];
		if(!n.kids.length) return o + c;
		const pad = indent.repeat(lvl + 1);
		const items = n.kids.map((k) => pad + (n.t === 'o' ? JSON.stringify(k.key) + ': ' : '') + toJson(k, indent, lvl + 1));
		return o + '\n' + items.join(',\n') + '\n' + indent.repeat(lvl) + c;
	}

	// ---------- drawing the tree ----------

	function el(tag, cls, text) {
		const e = document.createElement(tag);
		if(cls) e.className = cls;
		if(text != null) e.textContent = text;
		return e;
	}

	// puts the text into the element, marking the part that matches the search
	function fillMarked(e, text) {
		const q = query;
		const lower = text.toLowerCase();
		let at = q ? lower.indexOf(q) : -1;
		if(at < 0) {
			e.textContent = text;
			return;
		}
		let last = 0;
		while(at >= 0) {
			if(at > last) e.appendChild(document.createTextNode(text.slice(last, at)));
			e.appendChild(el('mark', null, text.slice(at, at + q.length)));
			last = at + q.length;
			at = lower.indexOf(q, last);
		}
		if(last < text.length) e.appendChild(document.createTextNode(text.slice(last)));
	}

	function summary(n) {
		const c = n.kids.length;
		return n.t === 'o' ? c + (c === 1 ? ' key' : ' keys') : c + (c === 1 ? ' item' : ' items');
	}

	function renderNode(n) {
		const wrap = el('div', 'jt-node');
		const row = el('div', 'jt-row');
		row.tabIndex = -1;
		row.setAttribute('role', 'treeitem');
		row.setAttribute('aria-level', n.depth + 1);
		n.row = row;
		row._node = n;
		if(n === selected) row.classList.add('is-selected');

		const caret = el('span', 'jt-caret');
		if(n.kids && n.kids.length) {
			caret.classList.add(n.open ? 'is-open' : 'is-closed');
			row.setAttribute('aria-expanded', n.open ? 'true' : 'false');
		}
		row.appendChild(caret);

		if(n.parent) {
			const k = el('span', n.isIndex ? 'jt-key jt-index' : 'jt-key');
			fillMarked(k, n.isIndex ? String(n.key) : JSON.stringify(n.key));
			row.appendChild(k);
			row.appendChild(el('span', 'jt-colon', ':'));
		} else row.appendChild(el('span', 'jt-key jt-rootkey', 'root'));

		if(n.kids) {
			row.appendChild(el('span', 'jt-brace', n.t === 'o' ? (n.open && n.kids.length ? '{' : '{…}') : (n.open && n.kids.length ? '[' : '[…]')));
			row.appendChild(el('span', 'jt-sum', summary(n)));
		} else {
			const v = el('span', 'jt-val jt-' + n.t);
			let text = n.t === 's' ? JSON.stringify(n.v) : n.v;
			if(text.length > 300) {
				v.title = n.v;
				text = text.slice(0, 300) + '…';
			}
			if(n.t === 's' && /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(n.v)) {
				const sw = el('span', 'jt-swatch');
				sw.style.background = n.v;
				row.appendChild(sw);
			}
			if(n.t === 's' && /^https?:\/\/\S+$/i.test(n.v) && n.v.length < 2000) {
				const a = el('a', 'jt-val jt-s jt-link');
				a.href = n.v;
				a.target = '_blank';
				a.rel = 'noopener noreferrer';
				fillMarked(a, text);
				row.appendChild(a);
			} else {
				fillMarked(v, text);
				row.appendChild(v);
			}
		}
		wrap.appendChild(row);

		if(n.kids && n.open && n.kids.length) {
			const box = el('div', 'jt-children');
			box.setAttribute('role', 'group');
			const upto = Math.min(n.kids.length, n.shown);
			for(let i = 0; i < upto; i++) box.appendChild(renderNode(n.kids[i]));
			if(upto < n.kids.length) {
				const more = el('button', 'jt-more', 'Show ' + Math.min(CHUNK, n.kids.length - upto).toLocaleString() + ' more of ' + (n.kids.length - upto).toLocaleString() + ' remaining');
				more.type = 'button';
				more._node = n;
				box.appendChild(more);
			}
			wrap.appendChild(box);
			box.appendChild(el('div', 'jt-close', n.t === 'o' ? '}' : ']'));
		}
		n.wrap = wrap;
		return wrap;
	}

	function render() {
		treeEl.textContent = '';
		if(!root) {
			treeEl.appendChild(el('div', 'jt-empty', 'The tree appears here'));
			return;
		}
		treeEl.appendChild(renderNode(root));
	}

	function rerender(n) { // redraw one branch after opening or closing it
		const old = n.wrap;
		if(!old || !old.parentNode) {
			render();
			return;
		}
		old.parentNode.replaceChild(renderNode(n), old);
	}

	// ---------- selection and path ----------

	function select(n, focus) {
		treeEl.querySelectorAll('.jt-row.is-selected').forEach((r) => r.classList.remove('is-selected'));
		selected = n;
		if(n && n.row && n.row.isConnected) {
			n.row.classList.add('is-selected');
			if(focus) n.row.focus({ preventScroll: true });
			scrollIntoTree(n.row);
		}
		pathEl.textContent = n ? n.path : '$';
		$('jtCopyPath').disabled = $('jtCopyValue').disabled = !n;
	}

	function scrollIntoTree(row) {
		const t = treeEl.getBoundingClientRect(),
			r = row.getBoundingClientRect();
		if(r.top < t.top + 8) treeEl.scrollTop -= t.top + 8 - r.top + 30;
		else if(r.bottom > t.bottom - 8) treeEl.scrollTop += r.bottom - t.bottom + 8 + 30;
	}

	function toggle(n, open) {
		if(!n.kids || !n.kids.length) return;
		n.open = open == null ? !n.open : open;
		rerender(n);
		if(selected) select(selected);
	}

	treeEl.addEventListener('click', (e) => {
		if(e.target.closest('a')) return;
		const more = e.target.closest('.jt-more');
		if(more) {
			more._node.shown += CHUNK;
			rerender(more._node);
			return;
		}
		const row = e.target.closest('.jt-row');
		if(!row) return;
		const n = row._node;
		// the arrow always toggles; otherwise a closed item opens, and an open one closes on a second click
		if(n.kids && (e.target.closest('.jt-caret') || !n.open || n === selected)) toggle(n);
		select(n, true);
	});

	function visibleRows() {
		return Array.from(treeEl.querySelectorAll('.jt-row'));
	}

	treeEl.addEventListener('keydown', (e) => {
		if(!selected) return;
		const rows = visibleRows(),
			i = rows.indexOf(selected.row);
		const go = (j) => {
			if(rows[j]) {
				e.preventDefault();
				select(rows[j]._node, true);
			}
		};
		switch(e.key) {
			case 'ArrowDown':
				go(i + 1);
				break;
			case 'ArrowUp':
				go(i - 1);
				break;
			case 'Home':
				go(0);
				break;
			case 'End':
				go(rows.length - 1);
				break;
			case 'ArrowRight':
				e.preventDefault();
				if(selected.kids && selected.kids.length && !selected.open) toggle(selected, true);
				else if(selected.open) go(i + 1);
				break;
			case 'ArrowLeft':
				e.preventDefault();
				if(selected.open) toggle(selected, false);
				else if(selected.parent) select(selected.parent, true);
				break;
			case 'Enter':
			case ' ':
				e.preventDefault();
				toggle(selected);
				break;
		}
	});

	// ---------- expanding ----------

	function openToLevel(level) {
		if(!root) return;
		if(level === 'all' && nodeCount > EXPAND_ALL_LIMIT) {
			level = 3;
			flash('This JSON is very large, so it opens 3 levels deep. Open the rest branch by branch.');
		}
		walk(root, (n) => {
			n.open = level === 'all' ? true : n.depth < level;
		});
		render();
		if(selected && !isVisible(selected)) selected = null;
		select(selected);
	}

	function isVisible(n) {
		for(let p = n.parent; p; p = p.parent)
			if(!p.open) return false;
		return true;
	}

	levelSel.addEventListener('change', () => openToLevel(levelSel.value === 'all' ? 'all' : parseInt(levelSel.value, 10)));
	$('jtExpandBtn').addEventListener('click', () => openToLevel('all'));
	$('jtCollapseBtn').addEventListener('click', () => {
		openToLevel(1);
		if(root) {
			root.open = true;
			render();
		}
	});

	// ---------- search ----------

	function runSearch() {
		query = searchEl.value.trim().toLowerCase();
		matches = [];
		matchIdx = -1;
		if(root && query) {
			walk(root, (n) => {
				if(matches.length >= 5000) return;
				const keyHit = n.parent && String(n.isIndex ? n.key : JSON.stringify(n.key)).toLowerCase().indexOf(query) >= 0;
				const valHit = !n.kids && (n.t === 's' ? JSON.stringify(n.v) : n.v).toLowerCase().indexOf(query) >= 0;
				if(keyHit || valHit) matches.push(n);
			});
			matches.forEach((n) => {
				for(let p = n.parent; p; p = p.parent) {
					p.open = true;
					if(n.parent === p) {
						const idx = p.kids.indexOf(n);
						if(idx >= p.shown) p.shown = Math.ceil((idx + 1) / CHUNK) * CHUNK;
					}
				}
			});
		}
		render();
		updateCount();
		if(matches.length) goMatch(0);
		else select(selected && isVisible(selected) ? selected : null);
	}

	function updateCount() {
		countEl.textContent = !query ? '' : (matches.length ? (matchIdx + 1) + ' of ' + matches.length.toLocaleString() + (matches.length >= 5000 ? '+' : '') : 'No matches');
		$('jtPrev').disabled = $('jtNext').disabled = matches.length < 2;
	}

	function goMatch(i) {
		if(!matches.length) return;
		matchIdx = (i + matches.length) % matches.length;
		treeEl.querySelectorAll('.jt-row.is-hit').forEach((r) => r.classList.remove('is-hit'));
		const n = matches[matchIdx];
		select(n);
		if(n.row) n.row.classList.add('is-hit');
		updateCount();
	}

	let searchTimer = 0;
	searchEl.addEventListener('input', () => {
		clearTimeout(searchTimer);
		searchTimer = setTimeout(runSearch, 200);
	});
	searchEl.addEventListener('keydown', (e) => {
		if(e.key === 'Enter') {
			e.preventDefault();
			clearTimeout(searchTimer);
			if(query !== searchEl.value.trim().toLowerCase()) runSearch();
			else goMatch(matchIdx + (e.shiftKey ? -1 : 1));
		}
	});
	$('jtNext').addEventListener('click', () => goMatch(matchIdx + 1));
	$('jtPrev').addEventListener('click', () => goMatch(matchIdx - 1));

	// ---------- parsing the input ----------

	function showError(msg, pos) {
		errBox.textContent = msg;
		errPos = pos == null ? -1 : pos;
		if(errPos >= 0) {
			const b = el('button', 'btn btn-secondary-outlined btn-sm ms-2', 'Show me');
			b.type = 'button';
			b.addEventListener('click', jumpToError);
			errBox.appendChild(b);
		}
		errBox.classList.add('show');
	}

	function clearError() {
		errBox.classList.remove('show');
		errBox.textContent = '';
		errPos = -1;
	}

	function jumpToError() {
		if(errPos < 0) return;
		const s = inEl.value,
			end = Math.min(s.length, errPos + 1);
		inEl.focus();
		inEl.setSelectionRange(errPos, end);
		const lines = s.slice(0, errPos).split('\n').length;
		const lh = parseFloat(getComputedStyle(inEl).lineHeight) || 21;
		inEl.scrollTop = Math.max(0, (lines - 4) * lh);
	}

	function fmtBytes(n) {
		return n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(2) + ' MB';
	}

	function run() {
		clearError();
		const src = inEl.value;
		if(!src.trim()) {
			root = null;
			selected = null;
			render();
			sizeEl.textContent = '';
			statusEl.textContent = 'Paste JSON below or open a file';
			select(null);
			updateCount();
			return;
		}
		let parsed;
		try {
			parsed = parseJson(src);
		} catch(e) {
			showError('This JSON has an error: ' + e.message + '.', e.pos);
			statusEl.textContent = 'Invalid JSON';
			treeEl.classList.add('is-stale');
			return;
		}
		treeEl.classList.remove('is-stale');
		// keep branches open (and the selection) when the text is edited
		const openPaths = new Set(),
			selPath = selected ? selected.path : null;
		const hadTree = !!root;
		if(root) walk(root, (n) => {
			if(n.open) openPaths.add(n.path);
		});
		nodeCount = 0;
		root = build(parsed, null, false, null, 0);
		const lvl = levelSel.value === 'all' ? (nodeCount > EXPAND_ALL_LIMIT ? 3 : Infinity) : parseInt(levelSel.value, 10);
		let sel = null;
		walk(root, (n) => {
			n.open = hadTree ? openPaths.has(n.path) || n === root : n.depth < lvl;
			if(n.path === selPath) sel = n;
		});
		selected = sel;
		const keys = (() => {
			let k = 0;
			walk(root, (n) => {
				if(n.parent && n.parent.t === 'o') k++;
			});
			return k;
		})();
		statusEl.textContent = 'Valid JSON · ' + nodeCount.toLocaleString() + ' values · ' + keys.toLocaleString() + ' keys · ' + (maxDepth(root) + 1) + (maxDepth(root) ? ' levels' : ' level');
		sizeEl.textContent = fmtBytes(new Blob([src]).size);
		if(query) runSearch();
		else {
			render();
			select(selected);
		}
	}

	function schedule() {
		clearTimeout(timer);
		timer = setTimeout(run, 250);
	}

	inEl.addEventListener('input', schedule);
	sortEl.addEventListener('change', () => {
		root = null;
		run();
	});

	// ---------- copying ----------

	let toastTimer = 0;

	function flash(t) {
		toast.textContent = t;
		toast.classList.add('show');
		clearTimeout(toastTimer);
		toastTimer = setTimeout(() => toast.classList.remove('show'), 1800);
	}

	async function copy(text, label) {
		try {
			await navigator.clipboard.writeText(text);
		} catch(e) {
			const t = document.createElement('textarea');
			t.value = text;
			t.style.position = 'fixed';
			t.style.opacity = '0';
			document.body.appendChild(t);
			t.select();
			document.execCommand('copy');
			t.remove();
		}
		flash('Copied ' + label);
	}

	$('jtCopyPath').addEventListener('click', () => {
		if(selected) copy(selected.path, 'path');
	});
	$('jtCopyValue').addEventListener('click', () => {
		if(selected) copy(toJson(selected, '  ', 0), 'value');
	});

	// ---------- input helpers ----------

	$('jtClearBtn').addEventListener('click', () => {
		inEl.value = '';
		fileName = 'data.json';
		run();
		inEl.focus();
	});

	$('jtSampleBtn').addEventListener('click', () => {
		inEl.value = JSON.stringify({
			name: 'Matte Tools',
			version: '2.4.0',
			private: false,
			homepage: 'https://atif-hanif.github.io/matte/',
			theme: { primary: '#FF6224', secondary: '#3B4051', dark: true },
			stats: { tools: 120, users: 48250, rating: 4.9, lastDeploy: null },
			categories: [
				{ id: 1, title: 'Image Tools', tags: ['editor', 'compress', 'background'] },
				{ id: 2, title: 'Document Tools', tags: ['pdf', 'word'] },
				{ id: 3, title: 'Developer Tools', tags: ['json', 'css', 'html'] }
			]
		}, null, 2).replace('"users": 48250', '"users": 48250,\n    "id": 12345678901234567890');
		fileName = 'sample.json';
		run();
	});

	function loadFile(f) {
		if(!f) return;
		if(f.size > 20 * 1024 * 1024) {
			showError('That file is larger than 20 MB.');
			return;
		}
		const r = new FileReader();
		r.onload = () => {
			inEl.value = String(r.result).replace(/^﻿/, '');
			fileName = f.name;
			root = null;
			run();
		};
		r.onerror = () => showError('The file could not be read.');
		r.readAsText(f);
	}

	$('jtOpenBtn').addEventListener('click', () => $('jtFileInput').click());
	$('jtFileInput').addEventListener('change', (e) => {
		loadFile(e.target.files[0]);
		e.target.value = '';
	});

	['dragenter', 'dragover'].forEach((ev) => $('jtPanes').addEventListener(ev, (e) => {
		e.preventDefault();
		$('jtPanes').classList.add('stage-drag');
	}));
	['dragleave', 'drop'].forEach((ev) => $('jtPanes').addEventListener(ev, (e) => {
		e.preventDefault();
		$('jtPanes').classList.remove('stage-drag');
	}));
	$('jtPanes').addEventListener('drop', (e) => {
		if(e.dataTransfer.files.length) loadFile(e.dataTransfer.files[0]);
	});

	inEl.addEventListener('keydown', (e) => {
		if(e.key === 'Tab' && !e.shiftKey) {
			e.preventDefault();
			document.execCommand('insertText', false, '\t');
		}
	});

	render();
	select(null);
})();
