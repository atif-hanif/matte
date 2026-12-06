window.MATTE_LOADERS = window.MATTE_LOADERS || {};

window.MATTE_LOADERS["spinner"] = [{
    "id": "spinner-01",
    "css": ".loader{--color-1: #fff;--color-2: #ff6224;--size: 1px;display: inline-block;width: calc(48 * var(--size));height: calc(48 * var(--size));border-radius: 50%;border: calc(5 * var(--size)) solid transparent;border-left-color: var(--color-1);border-right-color: var(--color-2);box-sizing: border-box;animation: spinPulse 1.2s ease-in-out infinite;}@keyframes spinPulse{0%{transform: rotate(0) scale(1);}50%{transform: rotate(180deg) scale(0.8);}100%{transform: rotate(360deg) scale(1);}}",
    "text": ""
}, {
    "id": "spinner-02",
    "css": ".loader{--color-1: #ff6224;--size: 1px;display: inline-block;width: calc(48 * var(--size));height: calc(48 * var(--size));border-radius: 50%;background: repeating-conic-gradient(var(--color-1) 0 18deg, transparent 18deg 30deg);-webkit-mask: radial-gradient(farthest-side, transparent calc(100% - calc(7 * var(--size))), #000 calc(100% - calc(6 * var(--size))));mask: radial-gradient(farthest-side, transparent calc(100% - calc(7 * var(--size))), #000 calc(100% - calc(6 * var(--size))));animation: tick 1.2s steps(12) infinite;}@keyframes tick{to{transform: rotate(360deg);}}",
    "text": ""
}, {
    "id": "spinner-03",
    "css": ".loader{--color-1: #fff;--color-2: #ff6224;--size: 1px;display: inline-block;position: relative;width: calc(52 * var(--size));height: calc(52 * var(--size));}.loader::before, .loader::after{content: \"\";position: absolute;border-radius: 50%;border: calc(4 * var(--size)) solid transparent;box-sizing: border-box;}.loader::before{inset: 0;border-top-color: var(--color-1);border-right-color: var(--color-1);animation: turn 1s linear infinite;}.loader::after{inset: calc(10 * var(--size));border-bottom-color: var(--color-2);border-left-color: var(--color-2);animation: turn 0.7s linear infinite reverse;}@keyframes turn{to{transform: rotate(360deg);}}",
    "text": ""
}, {
    "id": "spinner-04",
    "css": ".loader{--color-1: #fff;--color-2: #ff6224;--size: 1px;display: inline-block;position: relative;width: calc(50 * var(--size));height: calc(50 * var(--size));border: calc(3 * var(--size)) solid var(--color-1);border-radius: 50%;box-sizing: border-box;}.loader::before, .loader::after{content: \"\";position: absolute;left: 50%;bottom: 50%;width: calc(3 * var(--size));margin-left: calc(-1.5 * var(--size));border-radius: calc(3 * var(--size));transform-origin: 50% 100%;}.loader::before{height: calc(18 * var(--size));background: var(--color-1);animation: hand 2s linear infinite;}.loader::after{height: calc(12 * var(--size));background: var(--color-2);animation: hand 12s linear infinite;}@keyframes hand{to{transform: rotate(360deg);}}",
    "text": ""
}, {
    "id": "spinner-05",
    "css": ".loader{--color-1: #fff;--size: 1px;display: inline-block;width: calc(48 * var(--size));height: calc(48 * var(--size));border-radius: 50%;animation: moon 1.4s ease-in-out infinite;}@keyframes moon{0%{box-shadow: inset calc(14 * var(--size)) 0 0 0 var(--color-1);}50%{box-shadow: inset 0 calc(14 * var(--size)) 0 0 var(--color-1);}100%{box-shadow: inset calc(-14 * var(--size)) 0 0 0 var(--color-1);}}",
    "text": ""
}, {
    "id": "spinner-06",
    "css": ".loader{--color-1: #fff;--color-2: #ff6224;--size: 1px;display: inline-block;width: calc(46 * var(--size));height: calc(46 * var(--size));border: calc(5 * var(--size)) solid var(--color-1);border-top-color: var(--color-2);box-sizing: border-box;animation: squircle 1.6s ease-in-out infinite;}@keyframes squircle{0%{transform: rotate(0);border-radius: 0;}50%{transform: rotate(180deg);border-radius: 50%;}100%{transform: rotate(360deg);border-radius: 0;}}",
    "text": ""
}, {
    "id": "spinner-07",
    "css": ".loader{--color-1: #fff;--color-2: #ff6224;--size: 1px;display: inline-block;position: relative;width: calc(50 * var(--size));height: calc(50 * var(--size));border: calc(3 * var(--size)) dotted var(--color-1);border-radius: 50%;box-sizing: border-box;animation: turn 3s linear infinite;}.loader::after{content: \"\";position: absolute;top: calc(-7 * var(--size));left: 50%;width: calc(10 * var(--size));height: calc(10 * var(--size));margin-left: calc(-5 * var(--size));border-radius: 50%;background: var(--color-2);}@keyframes turn{to{transform: rotate(360deg);}}",
    "text": ""
}, {
    "id": "spinner-08",
    "css": ".loader{--color-1: #ff6224;--size: 1px;display: inline-block;width: calc(48 * var(--size));height: calc(48 * var(--size));border-radius: 50%;background: conic-gradient(from 90deg, transparent 0 25%, var(--color-1));-webkit-mask: radial-gradient(circle at 50% calc(5 * var(--size)), #000 calc(4.5 * var(--size)), transparent calc(5 * var(--size))), radial-gradient(farthest-side, transparent calc(100% - calc(9 * var(--size))), #000 calc(100% - calc(8 * var(--size))));mask: radial-gradient(circle at 50% calc(5 * var(--size)), #000 calc(4.5 * var(--size)), transparent calc(5 * var(--size))), radial-gradient(farthest-side, transparent calc(100% - calc(9 * var(--size))), #000 calc(100% - calc(8 * var(--size))));animation: turn 0.9s linear infinite;}@keyframes turn{to{transform: rotate(360deg);}}",
    "text": ""
}, {
    "id": "spinner-09",
    "css": ".loader{--color-1: #fff;--color-2: #ff6224;--size: 1px;display: inline-block;position: relative;width: calc(48 * var(--size));height: calc(48 * var(--size));}.loader::before, .loader::after{content: \"\";position: absolute;inset: 0;border-radius: 50%;border: calc(4 * var(--size)) solid transparent;box-sizing: border-box;}.loader::before{border-top-color: var(--color-1);animation: swing 1.5s cubic-bezier(0.6, 0, 0.4, 1) infinite;}.loader::after{border-top-color: var(--color-2);animation: swing 1.5s cubic-bezier(0.6, 0, 0.4, 1) infinite 0.15s;}@keyframes swing{to{transform: rotate(720deg);}}",
    "text": ""
}, {
    "id": "spinner-10",
    "css": ".loader{--color-1: #fff;--color-2: #ff6224;--size: 1px;display: inline-block;width: calc(12 * var(--size));height: calc(12 * var(--size));border-radius: 50%;color: var(--color-1);box-shadow: calc(19 * var(--size)) 0 0 0, calc(13.4 * var(--size)) calc(13.4 * var(--size)) 0 calc(-1 * var(--size)), 0 calc(19 * var(--size)) 0 calc(-2 * var(--size)), calc(-13.4 * var(--size)) calc(13.4 * var(--size)) 0 calc(-3 * var(--size)), calc(-19 * var(--size)) 0 0 calc(-4 * var(--size)), calc(-13.4 * var(--size)) calc(-13.4 * var(--size)) 0 calc(-4.5 * var(--size)), 0 calc(-19 * var(--size)) 0 calc(-5 * var(--size)), calc(13.4 * var(--size)) calc(-13.4 * var(--size)) 0 calc(-5.5 * var(--size));animation: turn 1s steps(8) infinite;}@keyframes turn{to{transform: rotate(360deg);}}",
    "text": ""
}];