window.MATTE_LOADERS = window.MATTE_LOADERS || {};

window.MATTE_LOADERS["bars"] = [{
    "id": "bars-01",
    "css": ".loader{--color-1: #fff;--size: 1px;display: inline-block;position: relative;width: calc(8 * var(--size));height: calc(40 * var(--size));background: var(--color-1);border-radius: calc(4 * var(--size));animation: eq 1s ease-in-out infinite 0.2s;}.loader::before, .loader::after{content: \"\";position: absolute;top: 0;width: 100%;height: 100%;background: var(--color-1);border-radius: calc(4 * var(--size));animation: eq 1s ease-in-out infinite;}.loader::before{left: calc(-14 * var(--size));}.loader::after{left: calc(14 * var(--size));animation-delay: 0.4s;}@keyframes eq{0%, 100%{transform: scaleY(0.3);}50%{transform: scaleY(1);}}",
    "text": ""
}, {
    "id": "bars-02",
    "css": ".loader{--color-1: #fff;--size: 1px;display: inline-block;width: calc(48 * var(--size));height: calc(40 * var(--size));--bar: linear-gradient(var(--color-1) 0 0);background: var(--bar) 0% 100%, var(--bar) 33.3% 100%, var(--bar) 66.6% 100%, var(--bar) 100% 100%;background-repeat: no-repeat;animation: levels 1.2s ease-in-out infinite;}@keyframes levels{0%{background-size: 18% 20%, 18% 40%, 18% 60%, 18% 80%;}25%{background-size: 18% 40%, 18% 60%, 18% 80%, 18% 100%;}50%{background-size: 18% 100%, 18% 80%, 18% 60%, 18% 40%;}75%{background-size: 18% 60%, 18% 100%, 18% 40%, 18% 80%;}100%{background-size: 18% 20%, 18% 40%, 18% 60%, 18% 80%;}}",
    "text": ""
}, {
    "id": "bars-03",
    "css": ".loader{--color-1: #fff;--color-2: rgba(255, 255, 255, 0.2);--size: 1px;display: inline-block;width: calc(48 * var(--size));height: calc(40 * var(--size));background: linear-gradient(var(--color-2) 0 0) 0 100% / 18% 25%, linear-gradient(var(--color-2) 0 0) 33.3% 100% / 18% 50%, linear-gradient(var(--color-2) 0 0) 66.6% 100% / 18% 75%, linear-gradient(var(--color-2) 0 0) 100% 100% / 18% 100%;background-repeat: no-repeat;animation: signal 2s steps(1) infinite;}@keyframes signal{0%{background-image: linear-gradient(var(--color-2) 0 0), linear-gradient(var(--color-2) 0 0), linear-gradient(var(--color-2) 0 0), linear-gradient(var(--color-2) 0 0);}20%{background-image: linear-gradient(var(--color-1) 0 0), linear-gradient(var(--color-2) 0 0), linear-gradient(var(--color-2) 0 0), linear-gradient(var(--color-2) 0 0);}40%{background-image: linear-gradient(var(--color-1) 0 0), linear-gradient(var(--color-1) 0 0), linear-gradient(var(--color-2) 0 0), linear-gradient(var(--color-2) 0 0);}60%{background-image: linear-gradient(var(--color-1) 0 0), linear-gradient(var(--color-1) 0 0), linear-gradient(var(--color-1) 0 0), linear-gradient(var(--color-2) 0 0);}80%{background-image: linear-gradient(var(--color-1) 0 0), linear-gradient(var(--color-1) 0 0), linear-gradient(var(--color-1) 0 0), linear-gradient(var(--color-1) 0 0);}}",
    "text": ""
}, {
    "id": "bars-04",
    "css": ".loader{--color-1: #fff;--color-2: #ff6224;--size: 1px;display: inline-block;width: calc(6 * var(--size));height: calc(44 * var(--size));border-radius: calc(3 * var(--size));background: linear-gradient(var(--color-2) 0 calc(10 * var(--size)), var(--color-1) 0);transform-origin: 50% 0;animation: metronome 1s ease-in-out infinite alternate;}@keyframes metronome{from{transform: rotate(-35deg);}to{transform: rotate(35deg);}}",
    "text": ""
}, {
    "id": "bars-05",
    "css": ".loader{--color-1: #fff;--color-2: rgba(255, 255, 255, 0.2);--size: 1px;display: inline-block;position: relative;width: calc(80 * var(--size));height: calc(6 * var(--size));border-radius: calc(3 * var(--size));background: var(--color-2);overflow: hidden;}.loader::before{content: \"\";position: absolute;inset: 0;border-radius: inherit;background: var(--color-1);animation: stretch 1.2s ease-in-out infinite;}@keyframes stretch{0%{transform: scaleX(0);transform-origin: left;}49%{transform: scaleX(1);transform-origin: left;}50%{transform: scaleX(1);transform-origin: right;}100%{transform: scaleX(0);transform-origin: right;}}",
    "text": ""
}, {
    "id": "bars-06",
    "css": ".loader{--color-1: #fff;--color-2: #ff6224;--size: 1px;display: inline-block;width: calc(56 * var(--size));height: calc(30 * var(--size));--l: linear-gradient(var(--color-1) 0 0);background: var(--l) 0 0 / 100% calc(4 * var(--size)), linear-gradient(var(--color-2) 0 0) 0 50% / 100% calc(4 * var(--size)), var(--l) 0 100% / 100% calc(4 * var(--size));background-repeat: no-repeat;animation: lines 1.4s ease-in-out infinite;}@keyframes lines{0%, 100%{background-size: 30% calc(4 * var(--size)), 60% calc(4 * var(--size)), 90% calc(4 * var(--size));}50%{background-size: 90% calc(4 * var(--size)), 30% calc(4 * var(--size)), 60% calc(4 * var(--size));}}",
    "text": ""
}, {
    "id": "bars-07",
    "css": ".loader{--color-1: #fff;--color-2: #4ade80;--size: 1px;display: inline-block;position: relative;width: calc(56 * var(--size));height: calc(28 * var(--size));border: calc(3 * var(--size)) solid var(--color-1);border-radius: calc(5 * var(--size));box-sizing: border-box;padding: calc(3 * var(--size));}.loader::before{content: \"\";display: block;height: 100%;border-radius: calc(2 * var(--size));background: var(--color-2);animation: charge 2s steps(5) infinite;}.loader::after{content: \"\";position: absolute;top: 50%;right: calc(-8 * var(--size));width: calc(4 * var(--size));height: calc(10 * var(--size));margin-top: calc(-5 * var(--size));border-radius: 0 calc(2 * var(--size)) calc(2 * var(--size)) 0;background: var(--color-1);}@keyframes charge{from{width: 0;}to{width: 125%;}}",
    "text": ""
}, {
    "id": "bars-08",
    "css": ".loader{--color-1: #fff;--color-2: #ff6224;--size: 1px;width: calc(48 * var(--size));height: calc(40 * var(--size));display: inline-block;background: linear-gradient(var(--color-1) 0 0) 0 50% / 16% 100%, linear-gradient(var(--color-2) 0 0) 50% 50% / 16% 100%, linear-gradient(var(--color-1) 0 0) 100% 50% / 16% 100%;background-repeat: no-repeat;animation: squeeze 0.9s ease-in-out infinite;}@keyframes squeeze{0%, 100%{background-size: 16% 30%, 16% 100%, 16% 30%;}50%{background-size: 16% 100%, 16% 30%, 16% 100%;}}",
    "text": ""
}];