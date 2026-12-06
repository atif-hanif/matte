window.MATTE_LOADERS = window.MATTE_LOADERS || {};

window.MATTE_LOADERS["text"] = [{
    "id": "text-01",
    "css": ".loader{--color-1: #fff;--color-2: #ff6224;--size: 1px;display: inline-block;font: 700 calc(32 * var(--size)) / 1 Arial, Helvetica, sans-serif;letter-spacing: calc(2 * var(--size));color: transparent;background: linear-gradient(90deg, var(--color-1) 40%, var(--color-2) 50%, var(--color-1) 60%) 0 0 / 300% 100%;-webkit-background-clip: text;background-clip: text;animation: sweep 1.6s linear infinite;}@keyframes sweep{from{background-position: 100% 0;}to{background-position: 0 0;}}",
    "text": "Loading"
}, {
    "id": "text-02",
    "css": ".loader{--color-1: #fff;--size: 1px;display: inline-block;font: 700 calc(32 * var(--size)) / 1 Arial, Helvetica, sans-serif;letter-spacing: calc(2 * var(--size));color: var(--color-1);}.loader::after{content: \"\";display: inline-block;width: 1.4em;text-align: left;animation: ellipsis 1.4s steps(1) infinite;}@keyframes ellipsis{0%{content: \"\";}25%{content: \".\";}50%{content: \"..\";}75%{content: \"...\";}}",
    "text": "Loading"
}, {
    "id": "text-03",
    "css": ".loader{--color-1: #fff;--color-2: #ff6224;--size: 1px;display: inline-block;font: 700 calc(32 * var(--size)) / 1 Arial, Helvetica, sans-serif;letter-spacing: calc(2 * var(--size));color: var(--color-1);}.loader::after{content: \"\";display: inline-block;width: calc(4 * var(--size));height: 0.9em;margin-left: calc(4 * var(--size));vertical-align: -0.05em;background: var(--color-2);animation: caret 0.8s steps(1) infinite;}@keyframes caret{50%{opacity: 0;}}",
    "text": "Loading"
}, {
    "id": "text-04",
    "css": ".loader{--color-1: #ff6224;--size: 1px;display: inline-block;font: 700 calc(32 * var(--size)) / 1 Arial, Helvetica, sans-serif;letter-spacing: calc(2 * var(--size));color: var(--color-1);animation: glow 1.4s ease-in-out infinite alternate;}@keyframes glow{from{text-shadow: 0 0 0 transparent;opacity: 0.6;}to{text-shadow: 0 0 calc(6 * var(--size)) var(--color-1), 0 0 calc(18 * var(--size)) var(--color-1);opacity: 1;}}",
    "text": "Loading"
}, {
    "id": "text-05",
    "css": ".loader{--color-1: #fff;--color-2: #ff6224;--size: 1px;font: 700 calc(32 * var(--size)) / 1 Arial, Helvetica, sans-serif;letter-spacing: calc(2 * var(--size));position: relative;display: inline-block;color: var(--color-1);padding-bottom: calc(8 * var(--size));}.loader::after{content: \"\";position: absolute;left: 0;bottom: 0;height: calc(4 * var(--size));width: 30%;border-radius: calc(2 * var(--size));background: var(--color-2);animation: underline 1.2s ease-in-out infinite alternate;}@keyframes underline{from{left: 0;}to{left: 70%;}}",
    "text": "Loading"
}, {
    "id": "text-06",
    "css": ".loader{--color-1: #ff6224;--color-2: rgba(255, 255, 255, 0.25);--size: 1px;display: inline-block;font: 700 calc(32 * var(--size)) / 1 Arial, Helvetica, sans-serif;letter-spacing: calc(2 * var(--size));color: transparent;background: linear-gradient(var(--color-1) 0 0) 0 100% / 100% 0% no-repeat, var(--color-2);-webkit-background-clip: text;background-clip: text;animation: rise 2s ease-in-out infinite;}@keyframes rise{0%{background-size: 100% 0%, auto;}80%, 100%{background-size: 100% 100%, auto;}}",
    "text": "Loading"
}];