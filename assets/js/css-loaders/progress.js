window.MATTE_LOADERS = window.MATTE_LOADERS || {};

window.MATTE_LOADERS["progress"] = [{
    "id": "progress-01",
    "css": ".loader{--color-1: #ff6224;--color-2: rgba(255, 255, 255, 0.2);--size: 1px;display: inline-block;position: relative;width: calc(160 * var(--size));height: calc(6 * var(--size));border-radius: calc(3 * var(--size));background: var(--color-2);overflow: hidden;}.loader::before{content: \"\";position: absolute;top: 0;bottom: 0;width: 35%;border-radius: inherit;background: var(--color-1);animation: slide 1.3s ease-in-out infinite;}@keyframes slide{from{left: -35%;}to{left: 100%;}}",
    "text": ""
}, {
    "id": "progress-02",
    "css": ".loader{--color-1: #ff6224;--color-2: rgba(255, 255, 255, 0.25);--size: 1px;display: inline-block;width: calc(160 * var(--size));height: calc(14 * var(--size));border-radius: calc(7 * var(--size));background: repeating-linear-gradient(-45deg, var(--color-1) 0 calc(8 * var(--size)), var(--color-2) calc(8 * var(--size)) calc(16 * var(--size)));background-size: calc(22.6 * var(--size)) 100%;animation: stripes 0.6s linear infinite;}@keyframes stripes{to{background-position: calc(22.6 * var(--size)) 0;}}",
    "text": ""
}, {
    "id": "progress-03",
    "css": ".loader{--color-1: #ff6224;--color-2: rgba(255, 255, 255, 0.2);--size: 1px;display: inline-block;width: calc(160 * var(--size));height: calc(8 * var(--size));border-radius: calc(4 * var(--size));background: linear-gradient(var(--color-1) 0 0) 0 0 / 0% 100% no-repeat, var(--color-2);animation: fill 2.4s cubic-bezier(0.6, 0, 0.3, 1) infinite;}@keyframes fill{0%{background-size: 0% 100%;}80%, 100%{background-size: 100% 100%;}}",
    "text": ""
}, {
    "id": "progress-04",
    "css": ".loader{--color-1: #fff;--color-2: rgba(255, 255, 255, 0.2);--size: 1px;display: inline-block;position: relative;width: calc(160 * var(--size));height: calc(8 * var(--size));border-radius: calc(4 * var(--size));background: var(--color-2);}.loader::before{content: \"\";position: absolute;top: 0;left: 0;width: calc(40 * var(--size));height: 100%;border-radius: inherit;background: var(--color-1);animation: pingpong 1s ease-in-out infinite alternate;}@keyframes pingpong{to{left: calc(100% - calc(40 * var(--size)));}}",
    "text": ""
}, {
    "id": "progress-05",
    "css": ".loader{--color-1: #ff6224;--color-2: rgba(255, 255, 255, 0.2);--size: 1px;display: inline-block;position: relative;width: calc(150 * var(--size));height: calc(10 * var(--size));background: radial-gradient(circle closest-side, var(--color-2) 90%, transparent) 0 0 / calc(15 * var(--size)) 100% repeat-x;}.loader::before{content: \"\";position: absolute;inset: 0;background: radial-gradient(circle closest-side, var(--color-1) 90%, transparent) 0 0 / calc(15 * var(--size)) 100% repeat-x;animation: dotsfill 2s steps(10, jump-none) infinite;}@keyframes dotsfill{from{clip-path: inset(0 90% 0 0);}to{clip-path: inset(0 0 0 0);}}",
    "text": ""
}, {
    "id": "progress-06",
    "css": ".loader{--color-1: #ff6224;--color-2: #fff;--size: 1px;display: inline-block;width: calc(160 * var(--size));height: calc(8 * var(--size));border-radius: calc(4 * var(--size));background: linear-gradient(90deg, transparent 0 35%, var(--color-2) 50%, transparent 65% 100%) 0 0 / 300% 100%, var(--color-1);animation: shine 1.6s linear infinite;}@keyframes shine{from{background-position: 100% 0, 0 0;}to{background-position: 0 0, 0 0;}}",
    "text": ""
}, {
    "id": "progress-07",
    "css": ".loader{--color-1: #ff6224;--color-2: rgba(255, 255, 255, 0.2);--size: 1px;display: inline-block;width: calc(10 * var(--size));height: calc(10 * var(--size));border-radius: calc(2 * var(--size));color: var(--color-2);background: currentColor;animation: blocks 1.5s steps(1) infinite;}@keyframes blocks{0%{box-shadow: calc(14 * var(--size)) 0, calc(28 * var(--size)) 0, calc(42 * var(--size)) 0, calc(56 * var(--size)) 0;background: var(--color-2);}16%{box-shadow: calc(14 * var(--size)) 0, calc(28 * var(--size)) 0, calc(42 * var(--size)) 0, calc(56 * var(--size)) 0;background: var(--color-1);}33%{box-shadow: calc(14 * var(--size)) 0 var(--color-1), calc(28 * var(--size)) 0, calc(42 * var(--size)) 0, calc(56 * var(--size)) 0;background: var(--color-1);}50%{box-shadow: calc(14 * var(--size)) 0 var(--color-1), calc(28 * var(--size)) 0 var(--color-1), calc(42 * var(--size)) 0, calc(56 * var(--size)) 0;background: var(--color-1);}66%{box-shadow: calc(14 * var(--size)) 0 var(--color-1), calc(28 * var(--size)) 0 var(--color-1), calc(42 * var(--size)) 0 var(--color-1), calc(56 * var(--size)) 0;background: var(--color-1);}83%{box-shadow: calc(14 * var(--size)) 0 var(--color-1), calc(28 * var(--size)) 0 var(--color-1), calc(42 * var(--size)) 0 var(--color-1), calc(56 * var(--size)) 0 var(--color-1);background: var(--color-1);}}",
    "text": ""
}, {
    "id": "progress-08",
    "css": ".loader{--color-1: #ff6224;--color-2: #fff;--size: 1px;display: inline-block;position: relative;width: calc(200 * var(--size));height: calc(4 * var(--size));overflow: hidden;}.loader::before, .loader::after{content: \"\";position: absolute;top: 0;height: 100%;}.loader::before{background: var(--color-1);animation: fast 1.8s cubic-bezier(0.65, 0.8, 0.35, 1) infinite;}.loader::after{background: var(--color-2);animation: fast 1.8s cubic-bezier(0.2, 0.6, 0.8, 0.4) infinite 0.9s;}@keyframes fast{0%{left: -10%;right: 100%;}60%{left: 100%;right: -50%;}100%{left: 100%;right: -50%;}}",
    "text": ""
}];