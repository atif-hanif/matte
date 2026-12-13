(function () {
	var tools = window.MATTE_TOOLS || [];
	var params = new URLSearchParams(window.location.search);
	var query = (params.get('q') || '').trim();

	var heading = document.getElementById('search-heading');
	var summary = document.getElementById('search-summary');
	var results = document.getElementById('search-results');
	if (!results) return;

	// Keep the typed text in both search bars (mobile + desktop)
	document.querySelectorAll('input[name="q"]').forEach(function (input) {
		input.value = query;
	});

	function esc(str) {
		return String(str).replace(/[&<>"']/g, function (c) {
			return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
		});
	}

	function norm(str) {
		return String(str).toLowerCase().replace(/&/g, ' and ');
	}

	// Every word typed must match somewhere; name matches rank highest
	function score(tool, words) {
		var name = norm(tool.name);
		var desc = norm(tool.desc);
		var cat = norm(tool.category);
		var total = 0;
		for (var i = 0; i < words.length; i++) {
			var w = words[i];
			// treat "keywords" and "keyword" the same
			if (w.length > 3 && w.slice(-1) === 's') w = w.slice(0, -1);
			var s = 0;
			if (name === w) s = 10;
			else if (name.indexOf(w) === 0) s = 6;
			else if (name.indexOf(w) > -1) s = 5;
			else if (cat.indexOf(w) > -1) s = 2;
			else if (desc.indexOf(w) > -1) s = 1;
			if (!s) return 0;
			total += s;
		}
		return total;
	}

	function cardHtml(tool) {
		var icons = tool.icons || [];
		var iconHtml;
		if (icons.length === 3) {
			iconHtml =
				'<div class="d-flex align-items-center gap-2">' +
				'<img src="' + esc(icons[0]) + '" class="icon" alt="">' +
				'<img src="' + esc(icons[1]) + '" class="arrow-icon" alt="">' +
				'<img src="' + esc(icons[2]) + '" class="icon" alt="">' +
				'</div>';
		} else {
			iconHtml = '<img src="' + esc(icons[0] || '') + '" class="icon" alt="">';
		}
		return (
			'<div><a href="' + esc(tool.href) + '">' +
			'<div class="card card-style"><div class="card-body">' +
			iconHtml +
			'<h6 class="mb-0">' + esc(tool.name) + '</h6>' +
			'<p class="mb-0">' + esc(tool.desc) + '</p>' +
			'<span class="text-end d-block">View <i class="fa-solid fa-arrow-right ps-2"></i></span>' +
			'</div></div></a></div>'
		);
	}

	var words = norm(query).split(/\s+/).filter(Boolean);
	var matches;

	if (!words.length) {
		matches = tools.slice(); // empty search shows every tool
		heading.textContent = 'All tools';
		summary.textContent = matches.length + ' tools available';
	} else {
		matches = tools
			.map(function (t) { return { tool: t, score: score(t, words) }; })
			.filter(function (r) { return r.score > 0; })
			.sort(function (a, b) { return b.score - a.score; })
			.map(function (r) { return r.tool; });

		heading.textContent = 'Search results for \u201C' + query + '\u201D';
		summary.textContent = matches.length
			? matches.length + (matches.length === 1 ? ' tool found' : ' tools found')
			: '';
		document.title = 'Search: ' + query + ' - Matte';
	}

	if (!matches.length) {
		results.className = 'text-center py-5';
		results.innerHTML =
			'<h6>No tools found</h6>' +
			'<p>Try a different word, or browse by category.</p>' +
			'<a class="btn btn-primary btn-sm me-2" href="image-tools.html">Image</a>' +
			'<a class="btn btn-primary btn-sm me-2" href="document-tools.html">Document</a>' +
			'<a class="btn btn-primary btn-sm me-2" href="video-tools.html">Video</a>' +
			'<a class="btn btn-primary btn-sm me-2" href="generator-tools.html">Generator</a>' +
			'<a class="btn btn-primary btn-sm" href="developer-tools.html">Developer</a>';
		return;
	}

	results.innerHTML = matches.map(cardHtml).join('');
})();
