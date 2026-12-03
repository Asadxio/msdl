import React, { useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { buildSvgRasterizerHtml } from '@/lib/canvasPngExport';

export interface PngRasterJob {
  id: string;
  svg: string;
  width: number;
  height: number;
}

interface OffscreenPngRasterizerProps {
  job: PngRasterJob | null;
  onSuccess: (dataUrl: string) => void;
  onError: (errMsg: string) => void;
}

export function OffscreenPngRasterizer({ job, onSuccess, onError }: OffscreenPngRasterizerProps) {
  useEffect(() => {
    if (!job || Platform.OS !== 'web') return;
    let cancelled = false;
    try {
      const img = new window.Image();
      img.onload = () => {
        if (cancelled) return;
        const canvas = document.createElement('canvas');
        canvas.width = job.width;
        canvas.height = job.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          onError('Canvas context unavailable');
          return;
        }
        ctx.drawImage(img, 0, 0, job.width, job.height);
        onSuccess(canvas.toDataURL('image/png'));
      };
      img.onerror = () => {
        if (!cancelled) onError('Failed to rasterize SVG');
      };
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(job.svg)}`;
    } catch (e: any) {
      if (!cancelled) onError(e?.message || 'Web PNG export failed');
    }
    return () => {
      cancelled = true;
    };
  }, [job, onError, onSuccess]);

  if (!job || Platform.OS === 'web') return null;

  return (
    <View style={styles.hiddenHost} pointerEvents="none">
      <WebView
        key={job.id}
        originWhitelist={['*']}
        source={{ html: buildSvgRasterizerHtml(job.svg, job.width, job.height) }}
        javaScriptEnabled
        onMessage={(event) => {
          try {
            const payload = JSON.parse(event.nativeEvent.data);
            if (payload?.ok && typeof payload.dataUrl === 'string') {
              onSuccess(payload.dataUrl);
            } else {
              onError(payload?.error || 'PNG export failed');
            }
          } catch {
            onError('Invalid PNG export payload');
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  hiddenHost: {
    position: 'absolute',
    width: 1,
    height: 1,
    opacity: 0,
    left: -9999,
    top: -9999,
  },
});
