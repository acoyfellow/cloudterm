import type { RasterBuffers } from './mesh3d.ts';

function packRgb(r: number, g: number, b: number): number {
  return ((r & 255) << 16) | ((g & 255) << 8) | (b & 255);
}

export class MediaSampler {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private video: HTMLVideoElement | null = null;
  private img: HTMLImageElement | null = null;
  private stream: MediaStream | null = null;
  private objectUrl: string | null = null;
  label = '';
  active = false;
  mirror = false;

  private ensureCtx(w: number, h: number): CanvasRenderingContext2D | null {
    if (typeof document === 'undefined') return null;
    if (!this.canvas) {
      this.canvas = document.createElement('canvas');
      this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    }
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    return this.ctx;
  }

  stop(): void {
    this.active = false;
    this.label = '';
    this.mirror = false;
    if (this.stream) {
      for (const t of this.stream.getTracks()) t.stop();
      this.stream = null;
    }
    if (this.video) {
      this.video.pause();
      this.video.srcObject = null;
      this.video.removeAttribute('src');
      this.video = null;
    }
    this.img = null;
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }
  }

  async startWebcam(): Promise<boolean> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return false;
    this.stop();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 320 }, height: { ideal: 240 }, facingMode: 'user' },
        audio: false,
      });
      const v = document.createElement('video');
      v.srcObject = stream;
      v.muted = true;
      v.playsInline = true;
      await v.play();
      this.stream = stream;
      this.video = v;
      this.label = 'webcam · live';
      this.mirror = true;
      this.active = true;
      return true;
    } catch {
      return false;
    }
  }

  async loadFile(file: File): Promise<boolean> {
    this.stop();
    const url = URL.createObjectURL(file);
    this.objectUrl = url;
    if (file.type.startsWith('video/')) {
      const v = document.createElement('video');
      v.src = url;
      v.muted = true;
      v.loop = true;
      v.playsInline = true;
      try {
        await v.play();
        this.video = v;
        this.label = file.name;
        this.active = true;
        return true;
      } catch {
        this.stop();
        return false;
      }
    }
    if (file.type.startsWith('image/')) {
      const img = new Image();
      const ok = await new Promise<boolean>((resolve) => {
        img.onload = () => resolve(true);
        img.onerror = () => resolve(false);
        img.src = url;
      });
      if (!ok) {
        this.stop();
        return false;
      }
      this.img = img;
      this.label = file.name;
      this.active = true;
      return true;
    }
    this.stop();
    return false;
  }

  sampleInto(buf: RasterBuffers, emptyPixel: number): boolean {
    if (!this.active) return false;
    const src = this.video ?? this.img;
    if (!src) return false;
    const sw = this.video ? this.video.videoWidth : this.img!.naturalWidth;
    const sh = this.video ? this.video.videoHeight : this.img!.naturalHeight;
    if (!sw || !sh) return false;

    const { w, h, color, lum } = buf;
    const ctx = this.ensureCtx(w, h);
    if (!ctx) return false;

    ctx.clearRect(0, 0, w, h);
    const scale = Math.min(w / sw, h / sh);
    const dw = Math.max(1, Math.round(sw * scale));
    const dh = Math.max(1, Math.round(sh * scale));
    const ox = Math.floor((w - dw) * 0.5);
    const oy = Math.floor((h - dh) * 0.5);

    ctx.save();
    if (this.mirror) {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(src, ox, oy, dw, dh);
    ctx.restore();

    const data = ctx.getImageData(0, 0, w, h).data;
    for (let i = 0; i < w * h; i++) {
      const off = i * 4;
      const a = data[off + 3]!;
      if (a < 16) {
        color[i] = emptyPixel;
        lum[i] = 0;
      } else {
        const r = data[off]!;
        const g = data[off + 1]!;
        const b = data[off + 2]!;
        color[i] = packRgb(r, g, b);
        lum[i] = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      }
    }
    return true;
  }
}
