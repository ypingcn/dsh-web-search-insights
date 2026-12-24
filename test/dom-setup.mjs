import { JSDOM } from 'jsdom'

// Install the DOM before React DOM and Testing Library are imported so their
// event support detection and document-bound queries use the same environment.
const { window } = new JSDOM('<!doctype html><html><body></body></html>', {
  url: 'http://localhost/',
})

for (const name of ['window', 'document', 'navigator', 'localStorage', 'HTMLElement', 'Node', 'MutationObserver']) {
  Object.defineProperty(globalThis, name, {
    configurable: true,
    writable: true,
    value: name === 'window' ? window : window[name],
  })
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true
