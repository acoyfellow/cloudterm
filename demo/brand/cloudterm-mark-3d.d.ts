export declare function mountCumulus3D(
  canvas: HTMLCanvasElement,
  opts?: {
    top?: string;
    body?: string;
    dot?: string;
    initialYaw?: number;
    initialPitch?: number;
    phase?: number;
  },
): {
  setPalette(next: { top?: string; body?: string; dot?: string }): void;
  poke(): void;
  destroy(): void;
};
