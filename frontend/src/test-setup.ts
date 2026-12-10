import '@testing-library/jest-dom/vitest';

// jsdom no implementa el comportamiento modal del navegador.
HTMLDialogElement.prototype.showModal = function () {
  this.setAttribute('open', '');
};
HTMLDialogElement.prototype.close = function () {
  this.removeAttribute('open');
};
