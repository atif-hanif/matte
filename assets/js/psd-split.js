/*
 * PsdSplit: splits a flat design image into separate layers.
 *
 *   PsdSplit.split({ base, mk, exclude }) -> { elements: [{ name, canvas, left, top }], background }
 *
 *   base     canvas with the picture (text already removed)
 *   mk       function (w, h) -> new canvas
 *   exclude  [{ canvas, left, top }] cut-outs that are handled elsewhere (the person, AI elements).
 *            They are kept out of the element search and are knocked out of the background.
 *
 * How it works: the soft "backdrop" (gradient / blurred photo) is estimated by repeatedly averaging
 * only the pixels that agree with it. Whatever sticks out of that backdrop (icons, logo marks,
 * cards, buttons, arcs) is grouped into separate elements, each with a soft alpha.
 * The background layer is the picture with those elements and the cut-outs replaced by the backdrop,
 * so nothing sits twice in the PSD and a swapped person/icon never shows the old one underneath.
 */
(function(root) {
	'use strict';

	const T_OUT = 30; // how far a pixel must be from the backdrop to count as an element (0-255)

	function dilate(m, w, h, r) {
		if(r <= 0) return m;
		const tmp = new Uint8Array(w * h),
			out = new Uint8Array(w * h);
		for(let y = 0; y < h; y++) {
			let last = -1e9;
			for(let x = 0; x < w; x++) if(m[y * w + x]) last = x, tmp[y * w + x] = 1; else if(x - last <= r) tmp[y * w + x] = 1;
			last = 1e9;
			for(let x = w - 1; x >= 0; x--) if(m[y * w + x]) last = x, tmp[y * w + x] = 1; else if(last - x <= r) tmp[y * w + x] = 1;
		}
		for(let x = 0; x < w; x++) {
			let last = -1e9;
			for(let y = 0; y < h; y++) if(tmp[y * w + x]) last = y, out[y * w + x] = 1; else if(y - last <= r) out[y * w + x] = 1;
			last = 1e9;
			for(let y = h - 1; y >= 0; y--) if(tmp[y * w + x]) last = y, out[y * w + x] = 1; else if(last - y <= r) out[y * w + x] = 1;
		}
		return out;
	}

	function erode(m, w, h, r) {
		const inv = new Uint8Array(w * h);
		for(let i = 0; i < inv.length; i++) inv[i] = m[i] ? 0 : 1;
		const d = dilate(inv, w, h, r);
		for(let i = 0; i < inv.length; i++) inv[i] = d[i] ? 0 : 1;
		return inv;
	}

	// smooth backdrop from the "known" pixels (push-pull): average down a pyramid, then fill the
	// unknown pixels from the coarser levels. Gives soft gradients, no streaks.
	function backdrop(px, known, w, h, R) {
		const levels = [];
		let cw = w, ch = h;
		let col = new Float32Array(w * h * 3),
			wt = new Float32Array(w * h);
		for(let i = 0; i < w * h; i++)
			if(known[i]) {
				wt[i] = 1;
				col[i * 3] = px[i * 4]; col[i * 3 + 1] = px[i * 4 + 1]; col[i * 3 + 2] = px[i * 4 + 2];
			}
		levels.push({ w: cw, h: ch, col, wt });
		while(cw > 2 || ch > 2) {
			const nw = Math.max(1, (cw + 1) >> 1),
				nh = Math.max(1, (ch + 1) >> 1);
			const c2 = new Float32Array(nw * nh * 3),
				w2 = new Float32Array(nw * nh);
			const L = levels[levels.length - 1];
			for(let y = 0; y < ch; y++)
				for(let x = 0; x < cw; x++) {
					const i = y * cw + x,
						j = (y >> 1) * nw + (x >> 1);
					w2[j] += L.wt[i];
					c2[j * 3] += L.col[i * 3] * L.wt[i];
					c2[j * 3 + 1] += L.col[i * 3 + 1] * L.wt[i];
					c2[j * 3 + 2] += L.col[i * 3 + 2] * L.wt[i];
				}
			for(let j = 0; j < nw * nh; j++)
				if(w2[j] > 0) {
					c2[j * 3] /= w2[j]; c2[j * 3 + 1] /= w2[j]; c2[j * 3 + 2] /= w2[j];
				}
			levels.push({ w: nw, h: nh, col: c2, wt: w2 });
			cw = nw; ch = nh;
		}
		// pull back up to a coarse level (cell size about R/2), filling empty cells from coarser ones
		const k = Math.max(1, Math.min(levels.length - 1, Math.floor(Math.log2(Math.max(4, R / 2)))));
		for(let l = levels.length - 2; l >= k; l--) {
			const L = levels[l],
				P = levels[l + 1];
			for(let y = 0; y < L.h; y++)
				for(let x = 0; x < L.w; x++) {
					const i = y * L.w + x;
					if(L.wt[i] > 0) continue;
					const s = sample(P, (x + 0.5) / 2 - 0.5, (y + 0.5) / 2 - 0.5);
					L.col[i * 3] = s[0]; L.col[i * 3 + 1] = s[1]; L.col[i * 3 + 2] = s[2];
				}
		}
		// smooth upsample of that level to the working size
		const K = levels[k],
			res = new Float32Array(w * h * 3),
			sc = Math.pow(2, k);
		for(let y = 0; y < h; y++)
			for(let x = 0; x < w; x++) {
				const s = sample(K, (x + 0.5) / sc - 0.5, (y + 0.5) / sc - 0.5);
				const o = (y * w + x) * 3;
				res[o] = s[0]; res[o + 1] = s[1]; res[o + 2] = s[2];
			}
		return res;
	}

	function sample(P, fx, fy) {
		fx = Math.max(0, Math.min(P.w - 1, fx));
		fy = Math.max(0, Math.min(P.h - 1, fy));
		const x0 = Math.floor(fx), y0 = Math.floor(fy),
			x1 = Math.min(P.w - 1, x0 + 1), y1 = Math.min(P.h - 1, y0 + 1);
		const tx = fx - x0, ty = fy - y0;
		const a = (y0 * P.w + x0) * 3, b = (y0 * P.w + x1) * 3, c = (y1 * P.w + x0) * 3, d = (y1 * P.w + x1) * 3;
		const r = [0, 0, 0];
		for(let q = 0; q < 3; q++)
			r[q] = P.col[a + q] * (1 - tx) * (1 - ty) + P.col[b + q] * tx * (1 - ty) + P.col[c + q] * (1 - tx) * ty + P.col[d + q] * tx * ty;
		return r;
	}

	function label(mask, w, h) {
		const lab = new Int32Array(w * h),
			boxes = [null],
			areas = [0],
			stack = [];
		let n = 0;
		for(let i = 0; i < w * h; i++) {
			if(!mask[i] || lab[i]) continue;
			n++;
			let a = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
			lab[i] = n;
			stack.push(i);
			while(stack.length) {
				const k = stack.pop();
				a++;
				const x = k % w,
					y = (k - x) / w;
				if(x < x0) x0 = x;
				if(x > x1) x1 = x;
				if(y < y0) y0 = y;
				if(y > y1) y1 = y;
				for(let dy = -1; dy <= 1; dy++)
					for(let dx = -1; dx <= 1; dx++) {
						const nx = x + dx,
							ny = y + dy;
						if(nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
						const q = ny * w + nx;
						if(mask[q] && !lab[q]) {
							lab[q] = n;
							stack.push(q);
						}
					}
			}
			areas.push(a);
			boxes.push({ x0, y0, x1, y1 });
		}
		return { lab, n, boxes, areas };
	}

	// pixels not connected to the picture's edge through "free" pixels = holes inside a shape
	function holesOf(solid, free, w, h, maxArea) {
		const reach = new Uint8Array(w * h),
			stack = [];
		const seed = (i) => {
			if(!solid[i] && !reach[i]) {
				reach[i] = 1;
				stack.push(i);
			}
		};
		for(let x = 0; x < w; x++) seed(x), seed((h - 1) * w + x);
		for(let y = 0; y < h; y++) seed(y * w), seed(y * w + w - 1);
		while(stack.length) {
			const k = stack.pop(),
				x = k % w,
				y = (k - x) / w;
			if(x > 0) seed(k - 1);
			if(x < w - 1) seed(k + 1);
			if(y > 0) seed(k - w);
			if(y < h - 1) seed(k + w);
		}
		const cand = new Uint8Array(w * h);
		for(let i = 0; i < cand.length; i++) if(!solid[i] && !reach[i] && free[i]) cand[i] = 1;
		const L = label(cand, w, h);
		const out = new Uint8Array(w * h);
		for(let i = 0; i < out.length; i++) if(cand[i] && L.areas[L.lab[i]] <= maxArea) out[i] = 1;
		return out;
	}

	function maskCanvas(mk, m, w, h) {
		const c = mk(w, h),
			ctx = c.getContext('2d');
		const img = ctx.createImageData(w, h);
		for(let i = 0; i < m.length; i++) {
			img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = 255;
			img.data[i * 4 + 3] = m[i] ? 255 : 0;
		}
		ctx.putImageData(img, 0, 0);
		return c;
	}

	function split(o) {
		const base = o.base,
			mk = o.mk,
			W = base.width,
			H = base.height;
		const f = Math.min(1, 900 / Math.max(W, H));
		const w = Math.max(8, Math.round(W * f)),
			h = Math.max(8, Math.round(H * f));
		const sc = mk(w, h);
		sc.getContext('2d').drawImage(base, 0, 0, w, h);
		const px = sc.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;

		// 1. what is handled elsewhere (person, cut-out elements)
		const ex = new Uint8Array(w * h);
		for(const m of o.exclude || []) {
			const c = mk(w, h),
				ctx = c.getContext('2d', { willReadFrequently: true });
			ctx.drawImage(m.canvas, m.left * f, m.top * f, m.canvas.width * f, m.canvas.height * f);
			const d = ctx.getImageData(0, 0, w, h).data;
			for(let i = 0; i < ex.length; i++) if(d[i * 4 + 3] > 60) ex[i] = 1;
		}
		const exD = dilate(ex, w, h, 2);

		// 2. the backdrop: average only the pixels that agree with it
		const side = Math.max(w, h);
		const known = new Uint8Array(w * h);
		for(let i = 0; i < known.length; i++) known[i] = exD[i] ? 0 : 1;
		let B = null,
			D = new Float32Array(w * h);
		for(let it = 0; it < 5; it++) {
			B = backdrop(px, known, w, h, Math.round(side * (it === 0 ? 0.1 : 0.05)));
			for(let i = 0; i < D.length; i++) {
				const a = Math.abs(px[i * 4] - B[i * 3]),
					b = Math.abs(px[i * 4 + 1] - B[i * 3 + 1]),
					c = Math.abs(px[i * 4 + 2] - B[i * 3 + 2]);
				D[i] = Math.max(a, b, c);
				known[i] = exD[i] ? 0 : D[i] < T_OUT ? 1 : 0;
			}
		}

		// 3. whatever sticks out of the backdrop, joined into shapes
		let E = new Uint8Array(w * h);
		for(let i = 0; i < E.length; i++) if(!exD[i] && D[i] >= T_OUT) E[i] = 1;
		E = dilate(E, w, h, 1);
		for(let i = 0; i < E.length; i++) if(exD[i]) E[i] = 0;
		const free = new Uint8Array(w * h);
		for(let i = 0; i < free.length; i++) free[i] = exD[i] ? 0 : 1;
		const holes = holesOf(E, free, w, h, w * h * 0.1);
		const solid = new Uint8Array(w * h);
		for(let i = 0; i < solid.length; i++) solid[i] = E[i] || holes[i] ? 1 : 0;
		const join = Math.max(2, Math.round(side * 0.004));
		const L = label(dilate(solid, w, h, join), w, h);

		// luma gradient, to tell sharp graphics from soft photo blur
		const lum = new Float32Array(w * h);
		for(let i = 0; i < lum.length; i++) lum[i] = px[i * 4] * 0.3 + px[i * 4 + 1] * 0.59 + px[i * 4 + 2] * 0.11;

		const minArea = Math.max(30, w * h * 0.00025);
		const comps = [];
		for(let id = 1; id <= L.n; id++) {
			const b = L.boxes[id];
			const bw = b.x1 - b.x0 + 1,
				bh = b.y1 - b.y0 + 1;
			if(bw * bh > w * h * 0.5 || bw < 5 || bh < 5) continue;
			const m = new Uint8Array(bw * bh),
				hm = new Uint8Array(bw * bh);
			let area = 0, edge = 0, nEdge = 0;
			for(let y = b.y0; y <= b.y1; y++)
				for(let x = b.x0; x <= b.x1; x++) {
					const i = y * w + x;
					if(L.lab[i] !== id || !solid[i]) continue;
					area++;
					const k = (y - b.y0) * bw + (x - b.x0);
					m[k] = 1;
					if(holes[i]) hm[k] = 1;
					if(x > 0 && y > 0 && x < w - 1 && y < h - 1 && E[i] && !holes[i]) {
						const g = Math.abs(lum[i + 1] - lum[i - 1]) + Math.abs(lum[i + w] - lum[i - w]);
						edge += g;
						nEdge++;
					}
				}
			if(area < minArea) continue;
			const sharp = nEdge ? edge / nEdge : 0;
			if(sharp < 30) continue; // soft blobs (bokeh, shadows) are part of the backdrop
			comps.push({ b, bw, bh, m, hm, sharp, area });
		}
		if(o.noElements) comps.length = 0;
		comps.sort((a, c) => a.b.y0 - c.b.y0 || a.b.x0 - c.b.x0);

		// 4. cut every element out of the full-size picture
		const Bc = mk(w, h),
			Bctx = Bc.getContext('2d'),
			Bimg = Bctx.createImageData(w, h);
		for(let i = 0; i < w * h; i++) {
			Bimg.data[i * 4] = B[i * 3]; Bimg.data[i * 4 + 1] = B[i * 3 + 1]; Bimg.data[i * 4 + 2] = B[i * 3 + 2]; Bimg.data[i * 4 + 3] = 255;
		}
		Bctx.putImageData(Bimg, 0, 0);
		const full = mk(W, H);
		const fctx = full.getContext('2d');
		fctx.imageSmoothingEnabled = true;
		fctx.imageSmoothingQuality = 'high';
		fctx.drawImage(Bc, 0, 0, W, H); // backdrop at full size
		const baseCtx = base.getContext('2d', { willReadFrequently: true });

		const elements = [];
		const cover = new Uint8Array(w * h);
		comps.forEach((c, n) => {
			const pad = 2;
			const X0 = Math.max(0, Math.floor((c.b.x0 - pad) / f)),
				Y0 = Math.max(0, Math.floor((c.b.y0 - pad) / f)),
				X1 = Math.min(W, Math.ceil((c.b.x1 + 1 + pad) / f)),
				Y1 = Math.min(H, Math.ceil((c.b.y1 + 1 + pad) / f));
			const cw = X1 - X0,
				ch = Y1 - Y0;
			if(cw < 2 || ch < 2) return;
			// small masks for this shape, placed in a canvas the size of the small picture
			const regionS = new Uint8Array(w * h),
				holeS = new Uint8Array(w * h);
			for(let y = 0; y < c.bh; y++)
				for(let x = 0; x < c.bw; x++) {
					const k = y * c.bw + x,
						i = (c.b.y0 + y) * w + c.b.x0 + x;
					if(c.m[k]) regionS[i] = 1;
					if(c.hm[k]) holeS[i] = 1;
				}
			const region = dilate(regionS, w, h, 2),
				holeCore = erode(holeS, w, h, 1);
			for(let i = 0; i < w * h; i++) if(region[i] && !exD[i]) cover[i] = 1;
			const sub = (m) => {
				const t = mk(cw, ch),
					tc = t.getContext('2d', { willReadFrequently: true });
				tc.imageSmoothingEnabled = true;
				tc.imageSmoothingQuality = 'high';
				tc.drawImage(maskCanvas(mk, m, w, h), X0 * f, Y0 * f, cw * f, ch * f, 0, 0, cw, ch);
				return tc.getImageData(0, 0, cw, ch).data;
			};
			const rUp = sub(region),
				hUp = sub(holeCore);
			const pic = baseCtx.getImageData(X0, Y0, cw, ch);
			const bg = fctx.getImageData(X0, Y0, cw, ch).data;
			const out = pic.data;
			for(let i = 0; i < cw * ch; i++) {
				const j = i * 4;
				const diff = Math.max(Math.abs(out[j] - bg[j]), Math.abs(out[j + 1] - bg[j + 1]), Math.abs(out[j + 2] - bg[j + 2]));
				const soft = Math.min(1, Math.max(0, (diff - 8) / 30));
				let a = rUp[j + 3] >= 128 ? soft : 0;
				a = Math.max(a, hUp[j + 3] / 255);
				out[j + 3] = Math.round(a * 255);
			}
			const cnv = mk(cw, ch);
			cnv.getContext('2d').putImageData(pic, 0, 0);
			elements.push({ canvas: cnv, left: X0, top: Y0, w: cw, h: ch, kind: c.hm.some((v) => v) ? 'Card' : 'Icon' });
		});

		// 5. background: the picture, with cut-outs and elements replaced by the backdrop
		const coverAll = new Uint8Array(w * h);
		for(let i = 0; i < coverAll.length; i++) coverAll[i] = cover[i] || exD[i] ? 1 : 0;
		const covC = maskCanvas(mk, dilate(coverAll, w, h, 1), w, h);
		const patch = mk(W, H),
			pctx = patch.getContext('2d');
		pctx.imageSmoothingEnabled = true;
		pctx.imageSmoothingQuality = 'high';
		pctx.drawImage(Bc, 0, 0, W, H);
		pctx.globalCompositeOperation = 'destination-in';
		pctx.drawImage(covC, 0, 0, W, H);
		const bgOut = mk(W, H);
		const bctx = bgOut.getContext('2d');
		bctx.drawImage(base, 0, 0);
		bctx.drawImage(patch, 0, 0);

		return { elements, background: bgOut };
	}

	const api = { split };
	if(typeof module !== 'undefined' && module.exports) module.exports = api;
	else root.PsdSplit = api;
})(typeof window !== 'undefined' ? window : globalThis);
