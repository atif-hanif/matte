window.MATTE_LOADERS = window.MATTE_LOADERS || {};

window.MATTE_LOADERS["orbit"] = [{
    "id": "orbit-01",
    "css": ".loader{--color-1: #fff;--size: 1px;display: inline-block;position: relative;width: calc(56 * var(--size));height: calc(56 * var(--size));}.loader::before, .loader::after{content: \"\";position: absolute;inset: 0;border: calc(3 * var(--size)) solid var(--color-1);border-radius: 50%;opacity: 0;animation: ripple 1.8s ease-out infinite;}.loader::after{animation-delay: 0.9s;}@keyframes ripple{0%{transform: scale(0.1);opacity: 1;}100%{transform: scale(1);opacity: 0;}}",
    "text": ""
}, {
    "id": "orbit-02",
    "css": ".loader{--color-1: #22c55e;--color-2: rgba(34, 197, 94, 0.25);--size: 1px;display: inline-block;position: relative;width: calc(56 * var(--size));height: calc(56 * var(--size));border-radius: 50%;border: calc(2 * var(--size)) solid var(--color-2);box-sizing: border-box;background: radial-gradient(circle, var(--color-2) calc(2 * var(--size)), transparent calc(3 * var(--size))) 50% 50% / calc(14 * var(--size)) calc(14 * var(--size));}.loader::before{content: \"\";position: absolute;inset: 0;border-radius: 50%;background: conic-gradient(from 0deg, transparent 75%, var(--color-1));animation: turn 1.6s linear infinite;}@keyframes turn{to{transform: rotate(360deg);}}",
    "text": ""
}, {
    "id": "orbit-03",
    "css": ".loader{--color-1: #fff;--color-2: #ff6224;--size: 1px;display: inline-block;position: relative;width: calc(56 * var(--size));height: calc(56 * var(--size));background: radial-gradient(circle, var(--color-2) calc(5 * var(--size)), transparent calc(6 * var(--size)));}.loader::before, .loader::after{content: \"\";position: absolute;inset: 0 calc(14 * var(--size));border: calc(2 * var(--size)) solid var(--color-1);border-radius: 50%;}.loader::before{animation: atomA 1.6s linear infinite;}.loader::after{animation: atomB 1.6s linear infinite;}@keyframes atomA{from{transform: rotate(60deg) rotateY(0);}to{transform: rotate(60deg) rotateY(360deg);}}@keyframes atomB{from{transform: rotate(-60deg) rotateY(0);}to{transform: rotate(-60deg) rotateY(-360deg);}}",
    "text": ""
}, {
    "id": "orbit-04",
    "css": ".loader{--color-1: #ff6224;--size: 1px;display: inline-block;width: calc(20 * var(--size));height: calc(20 * var(--size));border-radius: 50%;background: var(--color-1);animation: heartbeat 1.2s ease-out infinite;}@keyframes heartbeat{0%{box-shadow: 0 0 0 0 var(--color-1);transform: scale(1);}15%{transform: scale(1.25);}30%{transform: scale(1);}70%{box-shadow: 0 0 0 calc(18 * var(--size)) transparent;}100%{box-shadow: 0 0 0 0 transparent;}}",
    "text": ""
}, {
    "id": "orbit-05",
    "css": ".loader{--color-1: #fff;--color-2: #ff6224;--size: 1px;display: inline-block;position: relative;width: calc(56 * var(--size));height: calc(56 * var(--size));border-radius: 50%;border: calc(1 * var(--size)) dashed color-mix(in srgb, var(--color-1) 30%, transparent);box-sizing: border-box;background: radial-gradient(circle, var(--color-2) calc(10 * var(--size)), transparent calc(11 * var(--size)));animation: turn 2s linear infinite;}.loader::before{content: \"\";position: absolute;top: calc(-6 * var(--size));left: 50%;width: calc(10 * var(--size));height: calc(10 * var(--size));margin-left: calc(-5 * var(--size));border-radius: 50%;background: var(--color-1);}@keyframes turn{to{transform: rotate(360deg);}}",
    "text": ""
}, {
    "id": "orbit-06",
    "css": ".loader{--color-1: #ff6224;--size: 1px;display: inline-block;width: calc(16 * var(--size));height: calc(16 * var(--size));border-radius: 50%;background: var(--color-1);animation: beacon 1.6s linear infinite;}@keyframes beacon{0%{box-shadow: 0 0 0 0 color-mix(in srgb, var(--color-1) 60%, transparent), 0 0 0 0 color-mix(in srgb, var(--color-1) 40%, transparent);}100%{box-shadow: 0 0 0 calc(14 * var(--size)) transparent, 0 0 0 calc(28 * var(--size)) transparent;}}",
    "text": ""
}, {
    "id": "orbit-07",
    "css": ".loader{--color-1: #fff;--size: 1px;display: inline-block;width: calc(44 * var(--size));height: calc(44 * var(--size));border-radius: 50%;background: var(--color-1);animation: breathe 2.4s ease-in-out infinite;}@keyframes breathe{0%, 100%{transform: scale(0.55);opacity: 0.35;}50%{transform: scale(1);opacity: 1;}}",
    "text": ""
}];