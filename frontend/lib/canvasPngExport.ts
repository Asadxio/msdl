import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform, Share } from 'react-native';

function base64ToUint8Array(base64: string): Uint8Array {
  const clean = base64.replace(/^data:image\/\w+;base64,/, '').replace(/\s+/g, '');
  if (typeof globalThis.atob === 'function') {
    const bin = globalThis.atob(clean);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  // Fallback Buffer when available (e.g. Jest/Node)
  const buf = Buffer.from(clean, 'base64');
  return new Uint8Array(buf);
}

export async function sharePngBase64File(
  pngBase64: string,
  fileName: string,
  dialogTitle: string,
  fallbackMessage?: string,
): Promise<boolean> {
  const safeName = fileName.endsWith('.png') ? fileName : `${fileName}.png`;

  if (Platform.OS === 'web') {
    if (typeof document !== 'undefined') {
      const a = document.createElement('a');
      a.href = pngBase64.startsWith('data:image/png;base64,')
        ? pngBase64
        : `data:image/png;base64,${pngBase64}`;
      a.download = safeName;
      a.click();
    }
    return true;
  }

  const file = new File(Paths.cache, safeName);
  file.write(base64ToUint8Array(pngBase64));

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, {
      mimeType: 'image/png',
      dialogTitle,
      UTI: 'public.png',
    });
    return true;
  }

  if (fallbackMessage) {
    await Share.share({
      title: dialogTitle,
      message: fallbackMessage,
    });
  }
  return false;
}

/**
 * Wraps an SVG markup string into an HTML page that rasterizes it to a PNG at target dimensions
 * via HTML5 Canvas inside an offscreen WebView (or browser Canvas).
 */
export function buildSvgRasterizerHtml(svgMarkup: string, width: number, height: number): string {
  const escapedSvgJson = JSON.stringify(svgMarkup);
  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:0;background:transparent;">
<canvas id="c" width="${width}" height="${height}"></canvas>
<script>
(function() {
  function post(payload) {
    var msg = JSON.stringify(payload);
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
      window.ReactNativeWebView.postMessage(msg);
    }
  }
  try {
    var svg = ${escapedSvgJson};
    var img = new Image();
    img.onload = function() {
      try {
        var canvas = document.getElementById('c');
        var ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, ${width}, ${height});
        ctx.drawImage(img, 0, 0, ${width}, ${height});
        var dataUrl = canvas.toDataURL('image/png');
        post({ ok: true, dataUrl: dataUrl });
      } catch (e) {
        post({ ok: false, error: String(e && e.message ? e.message : e) });
      }
    };
    img.onerror = function() {
      post({ ok: false, error: 'Failed to decode SVG for PNG export' });
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  } catch (err) {
    post({ ok: false, error: String(err && err.message ? err.message : err) });
  }
})();
</script>
</body>
</html>`;
}
