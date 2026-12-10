(function () {
  window.persistSuffahLead = async function persistSuffahLead(payload) {
    try {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(function () { controller.abort(); }, 1800) : null;
      await fetch('/api/madrasa-lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload || {}),
        signal: controller ? controller.signal : undefined,
      });
      if (timer) clearTimeout(timer);
    } catch (_err) {
      // Non-blocking: WhatsApp handoff proceeds even if network is offline
    }
  };
})();
