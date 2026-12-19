// Dark or light mode for windows that do not have the switch themselves (Add Content, setup).
(function () {
  const apply = (s) => { document.documentElement.dataset.theme = s && s.theme === 'dark' ? 'dark' : 'light'; };
  window.api.getState().then(apply).catch(() => {});
  window.api.onState(apply);
})();
