// Minimal stand-in for the "wasm-feature-detect" package.
// Every check reports "not supported", so the encoder uses its
// plain single-threaded build. Threads need special server headers
// that GitHub Pages doesn't send, so it couldn't be used there anyway.
const no = () => Promise.resolve(false);

export const simd = no;
export const threads = no;
export const bulkMemory = no;
export const exceptions = no;
export const multiValue = no;
export const mutableGlobals = no;
export const referenceTypes = no;
export const saturatedFloatToInt = no;
export const signExtensions = no;
export const tailCall = no;
export const bigInt = no;
export const extendedConst = no;
export const relaxedSimd = no;
export const memory64 = no;
export const gc = no;
export const jspi = no;
export const typeReflection = no;
export const multiMemory = no;
export const importedStringConstants = no;
export const utf8EncodedStrings = no;