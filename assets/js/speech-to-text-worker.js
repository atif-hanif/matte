// Runs Whisper speech recognition in the background so the page stays responsive.
// The model is downloaded once from Hugging Face and then cached by the browser.
import { pipeline, env } from '../vendors/transformers/transformers.min.js';

env.allowLocalModels = false;

let asr = null,
	loadedId = '',
	loading = null;

async function canUseGPU() {
	try {
		return !!(navigator.gpu && (await navigator.gpu.requestAdapter()));
	} catch (e) {
		return false;
	}
}

function load(model) {
	if(asr && loadedId === model) return Promise.resolve(asr);
	if(loading && loadedId === model) return loading;
	loadedId = model;
	const files = {};
	const progress_callback = (p) => {
		if(p.status === 'progress' && p.file) {
			files[p.file] = { loaded: p.loaded || 0, total: p.total || 0 };
			let loaded = 0,
				total = 0;
			for(const k in files) {
				loaded += files[k].loaded;
				total += files[k].total;
			}
			self.postMessage({ type: 'progress', loaded, total });
		}
	};
	loading = (async () => {
		if(asr) {
			try {
				await asr.dispose();
			} catch (e) {}
			asr = null;
		}
		// WebGPU is much faster where available; otherwise run on the processor
		if(await canUseGPU()) {
			try {
				asr = await pipeline('automatic-speech-recognition', model, {
					device: 'webgpu',
					dtype: { encoder_model: 'fp32', decoder_model_merged: 'q4' },
					progress_callback
				});
				self.postMessage({ type: 'device', device: 'webgpu' });
				return asr;
			} catch (e) {
				asr = null;
			}
		}
		asr = await pipeline('automatic-speech-recognition', model, { device: 'wasm', dtype: 'q8', progress_callback });
		self.postMessage({ type: 'device', device: 'wasm' });
		return asr;
	})().catch((e) => {
		loading = null;
		loadedId = '';
		throw e;
	});
	return loading;
}

self.onmessage = async (e) => {
	const m = e.data;
	try {
		if(m.type === 'load') {
			await load(m.model);
			self.postMessage({ type: 'ready', id: m.id });
		} else if(m.type === 'run') {
			const p = await load(m.model);
			const out = await p(m.audio, {
				language: m.language || null,
				task: m.task || 'transcribe',
				return_timestamps: true
			});
			self.postMessage({ type: 'result', id: m.id, text: out.text || '', chunks: out.chunks || [] });
		}
	} catch (err) {
		self.postMessage({ type: 'error', id: m.id, message: String((err && err.message) || err) });
	}
};
