(function() {
	'use strict';

	/*
	 * The animations live in assets/js/animations/, one file per group, and are
	 * loaded when that group is opened. Each has its keyframes, a duration, an
	 * easing, a repeat count and sometimes a transform origin. "ACC" in the
	 * keyframes stands for the chosen colour.
	 */

	const $ = (id) => document.getElementById(id);
	const DATA_PATH = 'assets/js/animations/';
	const CAT_NAMES = { enter: 'Entrance', exit: 'Exit', attention: 'Attention', bounce: 'Bounce & elastic', rotate: 'Rotate & flip', loop: 'Loop' };
	const REPLAY_EVERY = 2600;

	const catsBox = $('anCats'),
		bgIn = $('anBg'),
		playIn = $('anPlay'),
		gallery = $('anGallery'),
		stage = $('anStage'),
		preview = $('anPreview'),
		replayBtn = $('anReplay'),
		editor = $('anEditor'),
		shapeIn = $('anShape'),
		textIn = $('anText'),
		colorIn = $('anColor'),
		colorText = $('anColorText'),
		durIn = $('anDur'),
		delayIn = $('anDelay'),
		countIn = $('anCount'),
		easeIn = $('anEase'),
		dirIn = $('anDir'),
		triggerIn = $('anTrigger'),
		classIn = $('anClass'),
		noteEl = $('anNote'),
		htmlOut = $('anHtml'),
		cssOut = $('anCss'),
		statusEl = $('anStatus'),
		errBox = $('anErr');

	const galleryStyle = document.createElement('style');
	const previewStyle = document.createElement('style');
	document.head.append(galleryStyle, previewStyle);

	let cat = 'enter',
		item = null,
		color = '#ff6224',
		loading = {},
		replayTimer = null;

	/* ---------- Data ---------- */

	function loadCategory(name) {
		window.MATTE_ANIMS = window.MATTE_ANIMS || {};
		if(window.MATTE_ANIMS[name]) return Promise.resolve(window.MATTE_ANIMS[name]);
		if(loading[name]) return loading[name];
		loading[name] = new Promise((resolve, reject) => {
			const s = document.createElement('script');
			s.src = DATA_PATH + name + '.js';
			s.onload = () => (window.MATTE_ANIMS[name] ? resolve(window.MATTE_ANIMS[name]) : reject(new Error('empty')));
			s.onerror = () => {
				delete loading[name];
				reject(new Error('missing'));
			};
			document.head.appendChild(s);
		});
		return loading[name];
	}

	/* ---------- Helpers ---------- */

	const probe = document.createElement('canvas').getContext('2d');

	function validColor(v) {
		probe.fillStyle = '#010203';
		probe.fillStyle = v;
		return !!v && (probe.fillStyle !== '#010203' || /^#010203$/i.test(v));
	}

	function toHex(v) {
		probe.fillStyle = '#000';
		probe.fillStyle = v;
		return /^#[0-9a-f]{6}$/i.test(probe.fillStyle) ? probe.fillStyle : null;
	}

	function slug(s) {
		return s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
	}

	function className() {
		let c = classIn.value.trim().replace(/^\./, '').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
		if(!c || /^[0-9]/.test(c)) c = 'anim';
		return c;
	}

	function esc(s) {
		return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
	}

	function num(v) {
		return +(+v).toFixed(2);
	}

	function frames(it) {
		return it.frames.replace(/ACC/g, color);
	}

	// does the animation start hidden? (then it must stay hidden until it plays)
	function startsHidden(it) {
		return /^(from|0%)[^{]*\{[^}]*opacity:\s*0\s*[;}]/.test(it.frames);
	}

	function shorthand(name, it, o) {
		return name + ' ' + num(o.dur) + 's ' + (o.ease || it.ease) + ' ' + num(o.delay) + 's ' + o.count + ' ' + o.dir + ' both';
	}

	function restart(el) {
		el.style.animationName = 'none';
		void el.offsetWidth;
		el.style.animationName = '';
	}

	function targetHtml(cls, shape, text, attrs) {
		const t = esc(text || 'Hello');
		if(shape === 'text') return '<span class="' + cls + '"' + (attrs || '') + '>' + t + '</span>';
		if(shape === 'button') return '<span class="' + cls + '"' + (attrs || '') + '>' + t + '</span>';
		return '<span class="' + cls + '"' + (attrs || '') + '></span>';
	}

	/* ---------- Gallery ---------- */

	async function showCategory(name) {
		cat = name;
		catsBox.querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.cat === name));
		$('anCatName').textContent = CAT_NAMES[name];
		gallery.innerHTML = '<div class="an-loading">Loading animations…</div>';
		let list;
		try {
			list = await loadCategory(name);
		} catch (e) {
			gallery.innerHTML = '<div class="an-loading">These animations could not be loaded. Check that the assets/js/animations folder was uploaded, then refresh.</div>';
			return;
		}
		if(cat !== name) return;
		galleryStyle.textContent = list.map((it) => {
			const kf = 'g-' + it.id;
			return '.ant-' + it.id + ' { animation: ' + kf + ' ' + it.dur + 's ' + it.ease + ' 0s ' + it.count + ' normal both;' +
				(it.origin ? ' transform-origin: ' + it.origin + ';' : '') + ' }\n@keyframes ' + kf + ' { ' + it.frames.replace(/ACC/g, '#ff6224') + ' }';
		}).join('\n');
		gallery.innerHTML = '';
		const frag = document.createDocumentFragment();
		list.forEach((it) => {
			const t = document.createElement('div');
			t.className = 'an-tile' + (item && item.id === it.id ? ' active' : '');
			t.dataset.id = it.id;
			t.setAttribute('role', 'button');
			t.tabIndex = 0;
			t.setAttribute('aria-label', it.name + ' animation');
			t.style.background = bgIn.value;
			t.innerHTML = targetHtml('an-target is-' + (it.id === 'loop-04' ? 'circle' : 'box') + ' ant-' + it.id, 'box', '', ' aria-hidden="true"') + '<em></em>';
			t.querySelector('em').textContent = it.name;
			frag.appendChild(t);
		});
		gallery.appendChild(frag);
		$('anCatCount').textContent = list.length + ' animations';
		gallery.scrollTop = 0;
	}

	function replayGallery() {
		gallery.querySelectorAll('.an-tile').forEach((t) => {
			const it = (window.MATTE_ANIMS[cat] || []).find((x) => x.id === t.dataset.id);
			if(it && it.count !== 'infinite') restart(t.querySelector('.an-target'));
		});
	}

	function setReplay(on) {
		clearInterval(replayTimer);
		if(on) replayTimer = setInterval(replayGallery, REPLAY_EVERY);
	}

	/* ---------- Selected animation ---------- */

	function select(it) {
		item = it;
		durIn.value = it.dur;
		delayIn.value = 0;
		countIn.value = it.count;
		easeIn.value = '';
		dirIn.value = 'normal';
		editor.classList.remove('is-hidden');
		gallery.querySelectorAll('.an-tile').forEach((b) => b.classList.toggle('active', b.dataset.id === it.id));
		['anDemoBtn', 'anCopyHtmlBtn', 'anCopyCssBtn'].forEach((id) => ($(id).disabled = false));
		replayBtn.disabled = false;
		render();
		statusEl.textContent = it.name + ' selected · change its timing, then copy the code';
	}

	function opts() {
		return { dur: +durIn.value, delay: +delayIn.value, count: countIn.value, ease: easeIn.value, dir: dirIn.value };
	}

	function outputCss() {
		const c = className();
		const kf = c + '-' + slug(item.name);
		const o = opts();
		const anim = shorthand(kf, item, o);
		const trig = triggerIn.value;
		const hidden = trig === 'scroll' && startsHidden(item);
		let css = '/* Animation: ' + item.name + ' · made with Matte Tools CSS Animation Generator */\n';
		const base = [];
		if(trig === 'load') base.push('  animation: ' + anim + ';');
		if(item.origin) base.push('  transform-origin: ' + item.origin + ';');
		if(base.length) css += '.' + c + ' {\n' + base.join('\n') + '\n}\n\n';
		if(trig === 'hover') css += '.' + c + ':hover,\n.' + c + ':focus-visible {\n  animation: ' + anim + ';\n}\n\n';
		if(trig === 'scroll') {
			if(hidden) css += '/* stays hidden until it scrolls into view */\n.' + c + ':not(.is-visible) {\n  opacity: 0;\n}\n\n';
			css += '.' + c + '.is-visible {\n  animation: ' + anim + ';\n}\n\n';
		}
		css += '@keyframes ' + kf + ' {\n' + frames(item).replace(/\s*([^{}]+?)\s*\{\s*([^}]*?)\s*\}/g, (m, sel, body) =>
			'  ' + sel.trim() + ' {\n' + body.split(/;\s*/).filter(Boolean).map((d) => '    ' + d.trim() + ';').join('\n') + '\n  }\n') + '}\n\n';
		const sel = trig === 'load' ? '.' + c : trig === 'hover' ? '.' + c + ':hover,\n  .' + c + ':focus-visible' : '.' + c + '.is-visible';
		css += '@media (prefers-reduced-motion: reduce) {\n  ' + sel + ' {\n    animation: none;\n  }\n' +
			(hidden ? '\n  .' + c + ':not(.is-visible) {\n    opacity: 1;\n  }\n' : '') + '}\n';
		return css;
	}

	function inlineStyle(shape) {
		if(shape === 'box') return 'display: inline-block; width: 96px; height: 96px; border-radius: 20px; background: ' + color + ';';
		if(shape === 'circle') return 'display: inline-block; width: 96px; height: 96px; border-radius: 50%; background: ' + color + ';';
		if(shape === 'text') return 'display: inline-block; margin: 0; font: 800 48px/1.1 system-ui, sans-serif; color: ' + color + ';';
		return 'display: inline-block; padding: 12px 26px; border: 0; border-radius: 10px; background: ' + color + '; color: #fff; font: 600 15px system-ui, sans-serif; cursor: pointer;';
	}

	function outputHtml() {
		const c = className();
		const shape = shapeIn.value;
		const st = ' style="' + inlineStyle(shape) + '"';
		const t = esc(textIn.value.trim() || 'Hello');
		let html = shape === 'text' ? '<h2 class="' + c + '"' + st + '>' + t + '</h2>' :
			shape === 'button' ? '<button type="button" class="' + c + '"' + st + '>' + t + '</button>' :
			'<div class="' + c + '"' + st + '></div>';
		if(triggerIn.value === 'hover' && shape !== 'button') html = html.replace('class="' + c + '"', 'class="' + c + '" tabindex="0"');
		if(triggerIn.value === 'scroll') {
			html += '\n\n<script>\n  // adds "is-visible" when the element scrolls into view, which starts the animation\n' +
				'  (() => {\n' +
				'    const observer = new IntersectionObserver((entries) => {\n' +
				'      entries.forEach((entry) => {\n' +
				'        if (entry.isIntersecting) {\n' +
				'          entry.target.classList.add(\'is-visible\');\n' +
				'          observer.unobserve(entry.target);\n' +
				'        }\n' +
				'      });\n' +
				'    }, { threshold: 0.2 });\n' +
				'    document.querySelectorAll(\'.' + c + '\').forEach((el) => observer.observe(el));\n' +
				'  })();\n' +
				'<\/script>';
		}
		return html;
	}

	const NOTES = {
		load: 'It plays as soon as the page loads.',
		hover: 'In your page it plays while the pointer is over the element, or while it has keyboard focus.',
		scroll: 'In your page it plays when the element scrolls into view. The HTML includes the short script that does this.'
	};

	function render() {
		$('anDurVal').textContent = num(durIn.value) + 's';
		$('anDelayVal').textContent = num(delayIn.value) + 's';
		textIn.closest('.an-row').classList.toggle('is-hidden', !/text|button/.test(shapeIn.value));
		if(!item) return;
		const o = opts();
		previewStyle.textContent = '#anPreview .ant-preview { animation: ' + shorthand('p-' + item.id, item, o) + ';' +
			(item.origin ? ' transform-origin: ' + item.origin + ';' : '') + ' --c: ' + color + '; }\n@keyframes p-' + item.id + ' { ' + frames(item) + ' }';
		preview.innerHTML = targetHtml('an-target is-' + shapeIn.value + ' ant-preview', shapeIn.value, textIn.value.trim());
		$('anName').textContent = item.name;
		noteEl.textContent = NOTES[triggerIn.value] + (o.count === 'infinite' && o.dir === 'normal' && item.count !== 'infinite' ? ' Tip: with Repeat set to Forever, Alternate direction plays it back and forth smoothly.' : '');
		htmlOut.value = outputHtml();
		const css = outputCss();
		cssOut.value = css;
		$('anBytes').textContent = css.length + ' characters';
	}

	/* ---------- Copy & download ---------- */

	function copyText(text, msg, area) {
		const done = () => (statusEl.textContent = msg);
		if(navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, () => fallback(area) && done());
		else if(fallback(area)) done();
	}

	function fallback(area) {
		area.focus();
		area.select();
		let ok = false;
		try {
			ok = document.execCommand('copy');
		} catch (e) {}
		if(!ok) {
			errBox.textContent = 'Your browser blocked copying. Select the code and press Ctrl+C (Cmd+C on Mac).';
			errBox.classList.add('show');
		}
		return ok;
	}

	$('anCopyHtmlBtn').addEventListener('click', () => item && copyText(htmlOut.value, 'HTML copied to clipboard', htmlOut));
	$('anCopyCssBtn').addEventListener('click', () => item && copyText(cssOut.value, 'CSS copied to clipboard', cssOut));

	$('anDemoBtn').addEventListener('click', () => {
		if(!item) return;
		const scroll = triggerIn.value === 'scroll';
		const doc = '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>' + esc(item.name) + ' animation</title>\n<style>\nbody {\n  margin: 0;\n  min-height: 100vh;\n  display: flex;\n  flex-direction: column;\n  align-items: center;\n  justify-content: center;\n  background: ' + bgIn.value + ';\n  font-family: system-ui, sans-serif;\n}\n' +
			(scroll ? '\n.spacer {\n  height: 110vh;\n  display: flex;\n  align-items: center;\n  color: #888;\n}\n' : '') + '\n' +
			cssOut.value + '</style>\n</head>\n<body>\n' + (scroll ? '<p class="spacer">Scroll down ↓</p>\n' : '') + htmlOut.value + (scroll ? '\n<p class="spacer"></p>' : '') + '\n</body>\n</html>\n';
		const a = document.createElement('a');
		a.href = URL.createObjectURL(new Blob([doc], { type: 'text/html' }));
		a.download = className() + '-' + slug(item.name) + '.html';
		document.body.appendChild(a);
		a.click();
		a.remove();
		setTimeout(() => URL.revokeObjectURL(a.href), 1000);
		statusEl.textContent = 'Demo page downloaded';
	});

	/* ---------- Events ---------- */

	catsBox.addEventListener('click', (e) => {
		const b = e.target.closest('.mode-btn');
		if(b && b.dataset.cat !== cat) showCategory(b.dataset.cat);
	});

	function pickTile(t) {
		const it = (window.MATTE_ANIMS[cat] || []).find((x) => x.id === t.dataset.id);
		if(it) select(it);
	}
	gallery.addEventListener('click', (e) => {
		const t = e.target.closest('.an-tile');
		if(t) pickTile(t);
	});
	gallery.addEventListener('keydown', (e) => {
		const t = e.target.closest('.an-tile');
		if(t && (e.key === 'Enter' || e.key === ' ')) {
			e.preventDefault();
			pickTile(t);
		}
	});
	// pointing at a tile plays its animation again
	gallery.addEventListener('mouseover', (e) => {
		const t = e.target.closest('.an-tile');
		if(!t || t.contains(e.relatedTarget)) return;
		const it = (window.MATTE_ANIMS[cat] || []).find((x) => x.id === t.dataset.id);
		if(it && it.count !== 'infinite') restart(t.querySelector('.an-target'));
	});

	replayBtn.addEventListener('click', () => {
		const el = preview.querySelector('.an-target');
		if(el) restart(el);
	});

	bgIn.addEventListener('input', () => {
		stage.style.background = bgIn.value;
		gallery.querySelectorAll('.an-tile').forEach((b) => (b.style.background = bgIn.value));
	});

	colorIn.addEventListener('input', () => {
		color = colorIn.value;
		colorText.value = color;
		render();
	});
	colorText.addEventListener('input', () => {
		const v = colorText.value.trim();
		if(!validColor(v)) return;
		color = v;
		const h = toHex(v);
		if(h) colorIn.value = h;
		render();
	});

	playIn.addEventListener('change', () => setReplay(playIn.checked));
	[durIn, delayIn, textIn, classIn].forEach((el) => el.addEventListener('input', render));
	[shapeIn, countIn, easeIn, dirIn, triggerIn].forEach((el) => el.addEventListener('change', render));
	classIn.addEventListener('blur', () => (classIn.value = className()));

	showCategory('enter');
	setReplay(playIn.checked);
	render();
})();
