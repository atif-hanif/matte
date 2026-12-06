window.MATTE_LOADERS = window.MATTE_LOADERS || {};

window.MATTE_LOADERS["shapes"] = [{
    "id": "shapes-01",
    "css": ".loader{--color-1: #ff6224;--size: 1px;display: inline-block;width: calc(36 * var(--size));height: calc(36 * var(--size));background: var(--color-1);border-radius: calc(4 * var(--size));animation: flip3d 1.4s ease-in-out infinite;}@keyframes flip3d{0%{transform: perspective(calc(120 * var(--size))) rotateX(0) rotateY(0);}50%{transform: perspective(calc(120 * var(--size))) rotateX(180deg) rotateY(0);}100%{transform: perspective(calc(120 * var(--size))) rotateX(180deg) rotateY(180deg);}}",
    "text": ""
}, {
    "id": "shapes-02",
    "css": ".loader{--color-1: #fff;--color-2: #ff6224;--size: 1px;display: inline-block;width: calc(36 * var(--size));height: calc(36 * var(--size));background: var(--color-1);animation: morph 2s ease-in-out infinite;}@keyframes morph{0%{border-radius: 0;transform: rotate(0);background: var(--color-1);}50%{border-radius: 50%;transform: rotate(180deg);background: var(--color-2);}100%{border-radius: 0;transform: rotate(360deg);background: var(--color-1);}}",
    "text": ""
}, {
    "id": "shapes-03",
    "css": ".loader{--color-1: #ff6224;--size: 1px;display: inline-block;width: calc(44 * var(--size));height: calc(40 * var(--size));background: var(--color-1);clip-path: polygon(50% 0, 100% 100%, 0 100%);animation: tri 1.6s cubic-bezier(0.7, 0, 0.3, 1) infinite;}@keyframes tri{0%{transform: rotate(0);}100%{transform: rotate(360deg);}}",
    "text": ""
}, {
    "id": "shapes-04",
    "css": ".loader{--color-1: #fff;--color-2: #ff6224;--size: 1px;display: inline-block;width: calc(28 * var(--size));height: calc(28 * var(--size));background: var(--color-1);transform: rotate(45deg);animation: diamond 1.2s ease-in-out infinite;}@keyframes diamond{0%, 100%{transform: rotate(45deg) scale(0.7);background: var(--color-1);}50%{transform: rotate(225deg) scale(1.1);background: var(--color-2);}}",
    "text": ""
}, {
    "id": "shapes-05",
    "css": ".loader{--color-1: #fff;--color-2: #ff6224;--size: 1px;display: inline-block;width: calc(40 * var(--size));height: calc(40 * var(--size));--a: linear-gradient(var(--color-1) 0 0);--b: linear-gradient(var(--color-2) 0 0);background: var(--a) 0 0, var(--b) 100% 0, var(--b) 0 100%, var(--a) 100% 100%;background-size: 40% 40%;background-repeat: no-repeat;animation: tiles 1.6s ease-in-out infinite;}@keyframes tiles{0%{background-size: 40% 40%;transform: rotate(0);}50%{background-size: 48% 48%;transform: rotate(90deg);}100%{background-size: 40% 40%;transform: rotate(180deg);}}",
    "text": ""
}, {
    "id": "shapes-06",
    "css": ".loader{--color-1: #fff;--color-2: #ff6224;--size: 1px;display: inline-block;width: calc(44 * var(--size));height: calc(48 * var(--size));background: var(--color-1);clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%);animation: hexa 2s ease-in-out infinite;}@keyframes hexa{0%{transform: rotate(0) scale(1);background: var(--color-1);}50%{transform: rotate(180deg) scale(0.75);background: var(--color-2);}100%{transform: rotate(360deg) scale(1);background: var(--color-1);}}",
    "text": ""
}, {
    "id": "shapes-07",
    "css": ".loader{--color-1: #fff;--color-2: #ff6224;--size: 1px;display: inline-block;position: relative;width: calc(44 * var(--size));height: calc(44 * var(--size));}.loader::before, .loader::after{content: \"\";position: absolute;width: calc(18 * var(--size));height: calc(18 * var(--size));border-radius: calc(3 * var(--size));}.loader::before{background: var(--color-1);animation: around 2s ease-in-out infinite;}.loader::after{background: var(--color-2);animation: around 2s ease-in-out infinite -1s;}@keyframes around{0%, 100%{top: 0;left: 0;}25%{top: 0;left: calc(26 * var(--size));}50%{top: calc(26 * var(--size));left: calc(26 * var(--size));}75%{top: calc(26 * var(--size));left: 0;}}",
    "text": ""
}, {
    "id": "shapes-08",
    "css": ".loader{--color-1: #ff6224;--size: 1px;display: inline-block;position: relative;width: calc(24 * var(--size));height: calc(24 * var(--size));background: var(--color-1);transform: rotate(45deg);animation: beat 1s ease-in-out infinite;}.loader::before, .loader::after{content: \"\";position: absolute;width: 100%;height: 100%;border-radius: 50%;background: var(--color-1);}.loader::before{left: -50%;top: 0;}.loader::after{left: 0;top: -50%;}@keyframes beat{0%, 40%, 100%{transform: rotate(45deg) scale(0.9);}15%{transform: rotate(45deg) scale(1.15);}30%{transform: rotate(45deg) scale(1);}}",
    "text": ""
}, {
    "id": "shapes-09",
    "css": ".loader{--color-1: #fff;--color-2: #ff6224;--size: 1px;display: inline-block;width: calc(40 * var(--size));height: calc(40 * var(--size));background: linear-gradient(var(--color-1) 0 0) 50% / 30% 100%, linear-gradient(var(--color-2) 0 0) 50% / 100% 30%;background-repeat: no-repeat;animation: plus 1.4s cubic-bezier(0.7, 0, 0.3, 1) infinite;}@keyframes plus{0%{transform: rotate(0);}50%{transform: rotate(90deg) scale(0.7);}100%{transform: rotate(180deg);}}",
    "text": ""
}];