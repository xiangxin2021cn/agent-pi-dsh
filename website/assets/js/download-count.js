/* Keep download links independent of the public counter. */
(function () {
  const panel = document.querySelector('#release-panel');
  const stats = document.querySelector('[data-download-stats]');
  const counter = document.querySelector('[data-download-count]');
  const upgrade = document.querySelector('[data-download-upgrade]');
  if (!panel || !stats || !counter || !upgrade) return;

  const assets = new Set([
    'windows-exe', 'mac-dmg', 'mac-zip', 'mac-intel-dmg',
    'mac-intel-zip', 'linux-appimage', 'linux-deb',
  ]);
  const endpoint = '/api/downloads';
  let total;
  let recording = false;

  function render() {
    if (total === undefined) return;
    counter.textContent = new Intl.NumberFormat(document.documentElement.lang || 'en').format(total);
    stats.hidden = false;
  }

  async function showTotal(response) {
    if (!response.ok) return false;
    const { total: value } = await response.json();
    if (!Number.isSafeInteger(value) || value < 0) return false;
    total = value;
    render();
    return true;
  }

  function loadTotal() {
    return fetch(endpoint, { credentials: 'same-origin', cache: 'no-store' }).then(showTotal);
  }

  function post(asset) {
    return fetch(endpoint, {
      method: 'POST',
      credentials: 'same-origin',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ asset }),
    });
  }

  upgrade.closest('label').hidden = false;
  document.addEventListener('change', (event) => {
    if (event.target.matches('[data-language-select]')) render();
  });
  const ready = loadTotal().catch(() => false);

  async function record(event) {
    if (event.defaultPrevented || !event.isTrusted || upgrade.checked || recording) return;
    if (event.type === 'auxclick' && event.button !== 1) return;
    const link = event.target.closest?.('a[data-release-asset][href]');
    const asset = link?.dataset.releaseAsset;
    if (!assets.has(asset)) return;

    recording = true;
    try {
      await ready;
      let response = await post(asset);
      if (response.status === 428 && await loadTotal()) response = await post(asset);
      if (!await showTotal(response)) recording = false;
    } catch {
      recording = false;
    }
  }

  panel.addEventListener('click', record);
  panel.addEventListener('auxclick', record);
})();
