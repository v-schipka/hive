(function () {
  document.getElementById('close').innerHTML = Icons.close;
  const yes = document.getElementById('yes'), no = document.getElementById('no'), close = document.getElementById('close');
  let busy = false;
  async function answer(value) {
    if (busy) return;
    busy = true;
    yes.disabled = no.disabled = true;
    await window.api.setup.answer(value);
  }
  yes.addEventListener('click', () => answer(true));
  no.addEventListener('click', () => answer(false));
  close.addEventListener('click', () => window.api.quit());     // closing the setup cancels it
  yes.focus();
})();
