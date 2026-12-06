// Runs the Kokoro AI voice in the background so the page stays responsive.
// The voice model (about 90 MB) is downloaded once from Hugging Face and then cached by the browser.
import { KokoroTTS } from '../vendors/kokoro/kokoro.web.js';

const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';
let tts = null;
let loading = null;

function load() {
	if(!loading) {
		const files = {};
		loading = KokoroTTS.from_pretrained(MODEL, {
			dtype: 'q8',
			device: 'wasm',
			progress_callback: (p) => {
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
			}
		}).then((m) => {
			tts = m;
			return m;
		}).catch((e) => {
			loading = null;
			throw e;
		});
	}
	return loading;
}

self.onmessage = async (e) => {
	const m = e.data;
	try {
		if(m.type === 'load') {
			await load();
			self.postMessage({ type: 'ready' });
		} else if(m.type === 'gen') {
			await load();
			const out = await tts.generate(m.text, { voice: m.voice, speed: m.speed });
			const audio = out.audio instanceof Float32Array ? out.audio : new Float32Array(out.audio);
			self.postMessage({ type: 'audio', id: m.id, audio, rate: out.sampling_rate || 24000 }, [audio.buffer]);
		}
	} catch (err) {
		self.postMessage({ type: 'error', id: m.id, message: String((err && err.message) || err) });
	}
};
