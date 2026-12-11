import '@testing-library/jest-dom/vitest';

// En jsdom, AbortController/AbortSignal son los de jsdom y el Request nativo de
// Node (undici) los rechaza con "Expected signal to be an instance of
// AbortSignal" (visto en Node 26 al navegar con react-router). Solo en tests,
// se descarta el signal de jsdom antes de construir el Request nativo.
const NodeRequest = globalThis.Request;
globalThis.Request = class extends NodeRequest {
  constructor(input: RequestInfo | URL, init?: RequestInit) {
    super(input, init?.signal ? { ...init, signal: undefined } : init);
  }
};

// jsdom no implementa el comportamiento modal del navegador.
HTMLDialogElement.prototype.showModal = function () {
  this.setAttribute('open', '');
};
HTMLDialogElement.prototype.close = function () {
  this.removeAttribute('open');
};
