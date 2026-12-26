import { paintRecord, type RecordSize, type Texture } from './record-paint';

self.onmessage = ({ data }: MessageEvent<RecordSize>) => {
  // 不移交页面画布的控制权。整套纹理完成后一次交付，主线程可以直接接手重绘。
  const layers = new Map<Texture, OffscreenCanvas>();
  paintRecord(data, (texture) => {
    const layer = new OffscreenCanvas(texture.width, texture.height);
    layers.set(texture, layer);
    return layer.getContext('2d', { willReadFrequently: true })!;
  });
  const frame = Array.from(layers, ([texture, canvas]) => ({
    ...texture,
    bitmap: canvas.transferToImageBitmap(),
  }));
  self.postMessage(frame, { transfer: frame.map((layer) => layer.bitmap) });
};
