import { paintRecord, type RecordJob, type Texture } from './record-paint';

let layers: Map<string, OffscreenCanvas>;
self.onmessage = ({ data: { surfaces, size } }: MessageEvent<RecordJob>) => {
  if (surfaces) {
    layers = surfaces;
    for (const layer of layers.values()) layer.addEventListener('contextrestored', () => self.postMessage(null));
  }
  const painted: Texture[] = [];
  paintRecord(size, (texture) => {
    const layer = layers.get(texture.name)!;
    layer.width = texture.width;
    layer.height = texture.height;
    painted.push(texture);
    return layer.getContext('2d', { willReadFrequently: true })!;
  });
  self.postMessage(painted);
};
