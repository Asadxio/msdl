(function () {
  var UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign'];
  try {
    var params = new URLSearchParams(window.location.search || '');
    UTM_KEYS.forEach(function (k) {
      var val = params.get(k);
      if (val && window.sessionStorage) {
        window.sessionStorage.setItem('suffah_' + k, val.slice(0, 80));
      }
    });
  } catch (_err) {}

  function readUtmFields() {
    var out = {};
    try {
      var params = new URLSearchParams(window.location.search || '');
      UTM_KEYS.forEach(function (k) {
        var val = params.get(k) || (window.sessionStorage ? window.sessionStorage.getItem('suffah_' + k) : '');
        if (val) out[k] = String(val).slice(0, 80);
      });
    } catch (_err) {}
    return out;
  }

  window.persistSuffahLead = async function persistSuffahLead(payload) {
    try {
      var utm = readUtmFields();
      var enriched = Object.assign({}, utm, payload || {});
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(function () { controller.abort(); }, 1800) : null;
      await fetch('/api/madrasa-lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(enriched),
        signal: controller ? controller.signal : undefined,
      });
      if (timer) clearTimeout(timer);
    } catch (_err) {
      // Non-blocking: WhatsApp handoff proceeds even if network is offline
    }
  };
})();
