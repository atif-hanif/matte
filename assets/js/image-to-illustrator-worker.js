/* Traces an image into vector shapes for the Image to Illustrator page.
   Runs in a worker so the page stays responsive while it works. */
importScripts('../vendors/imagetracer/imagetracer.js');

// Pick the main colours of the image (median cut), so small accent colours
// in logos are kept instead of being merged into big areas.
function makePalette(d, n, gray) {
	const px = [];
	let transparent = false;
	const total = d.length / 4;
	const step = Math.max(1, Math.floor(total / 120000));
	for(let i = 0; i < total; i += step) {
		const k = i * 4;
		if(d[k + 3] < 128) {
			transparent = true;
			continue;
		}
		if(gray) {
			const g = Math.round(d[k] * 0.299 + d[k + 1] * 0.587 + d[k + 2] * 0.114);
			px.push([g, g, g]);
		} else px.push([d[k], d[k + 1], d[k + 2]]);
	}
	if(!px.length) return [{ r: 0, g: 0, b: 0, a: 0 }];
	let boxes = [px];
	while(boxes.length < n) {
		// split the box with the widest colour range, weighted by how many pixels it holds
		let best = -1,
			bi = -1,
			bc = 0;
		boxes.forEach((b, i) => {
			if(b.length < 2) return;
			for(let c = 0; c < 3; c++) {
				let lo = 255,
					hi = 0;
				for(const p of b) {
					if(p[c] < lo) lo = p[c];
					if(p[c] > hi) hi = p[c];
				}
				const score = (hi - lo) * Math.sqrt(b.length);
				if(score > best) {
					best = score;
					bi = i;
					bc = c;
				}
			}
		});
		if(bi < 0 || best <= 0) break;
		const b = boxes[bi].sort((p, q) => p[bc] - q[bc]);
		const mid = b.length >> 1;
		boxes.splice(bi, 1, b.slice(0, mid), b.slice(mid));
	}
	const pal = boxes.filter((b) => b.length).map((b) => {
		let r = 0,
			g = 0,
			bl = 0;
		for(const p of b) {
			r += p[0];
			g += p[1];
			bl += p[2];
		}
		return { r: Math.round(r / b.length), g: Math.round(g / b.length), b: Math.round(bl / b.length), a: 255 };
	});
	const kept = dropBlends(pal, px);
	if(transparent) kept.push({ r: 0, g: 0, b: 0, a: 0 });
	return kept;
}

// Soft (anti-aliased) edges create in-between colours, like a pink ring between red and white.
// A small colour that sits on the line between two bigger colours is such an edge, so it is dropped
// and its pixels go to the nearest real colour.
function dropBlends(pal, px) {
	if(pal.length < 3) return pal;
	const cnt = new Array(pal.length).fill(0);
	for(const p of px) {
		let bi = 0,
			bd = Infinity;
		for(let k = 0; k < pal.length; k++) {
			const c = pal[k];
			const d = (c.r - p[0]) ** 2 + (c.g - p[1]) ** 2 + (c.b - p[2]) ** 2;
			if(d < bd) {
				bd = d;
				bi = k;
			}
		}
		cnt[bi]++;
	}
	const total = px.length;
	const big = pal.map((c, k) => k).filter((k) => cnt[k] / total >= 0.02);
	const v = (c) => [c.r, c.g, c.b];
	const segDist = (p, a, b) => {
		const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
		const ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
		const l2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2 || 1;
		const t = Math.max(0, Math.min(1, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / l2));
		if(t < 0.12 || t > 0.88) return Infinity; // too close to one end: a real shade, not a blend
		return Math.hypot(ap[0] - ab[0] * t, ap[1] - ab[1] * t, ap[2] - ab[2] * t);
	};
	return pal.filter((c, k) => {
		if(cnt[k] === 0) return false;
		if(cnt[k] / total >= 0.02) return true;
		for(let i = 0; i < big.length; i++)
			for(let j = i + 1; j < big.length; j++)
				if(big[i] !== k && big[j] !== k && segDist(v(c), v(pal[big[i]]), v(pal[big[j]])) < 22) return false;
		return true;
	});
}

onmessage = (ev) => {
	const { id, width, height, buffer, opts } = ev.data;
	try {
		const data = new Uint8ClampedArray(buffer);
		if(opts.gray) {
			for(let i = 0; i < data.length; i += 4) {
				const g = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
				data[i] = data[i + 1] = data[i + 2] = g;
			}
		}
		postMessage({ id, stage: 'colours' });
		const pal = makePalette(data, opts.colors, opts.gray);
		postMessage({ id, stage: 'shapes' });
		const td = ImageTracer.imagedataToTracedata({ width, height, data }, {
			pal,
			colorquantcycles: 3,
			mincolorratio: 0,
			ltres: opts.ltres,
			qtres: opts.qtres,
			pathomit: opts.pathomit,
			rightangleenhance: opts.rightangle,
			blurradius: opts.blur,
			blurdelta: 20,
			layering: 0
		});
		postMessage({ id, done: true, trace: { layers: td.layers, palette: td.palette, width: td.width, height: td.height } });
	} catch (e) {
		postMessage({ id, error: String((e && e.message) || e) });
	}
};
