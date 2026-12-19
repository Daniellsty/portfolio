import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three'

export type WallMaps = {
  map: CanvasTexture
  bumpMap: CanvasTexture
}

let wallMaps: WallMaps | null = null

export function invalidateWallMaps() {
  if (wallMaps) {
    wallMaps.map.dispose()
    wallMaps.bumpMap.dispose()
    wallMaps = null
  }
}

invalidateWallMaps()

function hash(n: number) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

function valueNoise(x: number, y: number) {
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const fx = x - x0
  const fy = y - y0
  const sx = fx * fx * (3 - 2 * fx)
  const sy = fy * fy * (3 - 2 * fy)
  const n00 = hash(x0 * 157.1 + y0 * 311.7)
  const n10 = hash((x0 + 1) * 157.1 + y0 * 311.7)
  const n01 = hash(x0 * 157.1 + (y0 + 1) * 311.7)
  const n11 = hash((x0 + 1) * 157.1 + (y0 + 1) * 311.7)
  return n00 + (n10 - n00) * sx + (n01 - n00) * sy * (1 - sx) + (n11 - n10) * sx * sy
}

function fbm(x: number, y: number) {
  return (
    valueNoise(x, y) * 0.55 +
    valueNoise(x * 2.1, y * 2.1) * 0.28 +
    valueNoise(x * 4.3, y * 4.3) * 0.17
  )
}

/** Painted plaster — muted periwinkle, matching the reference room */
export function getWallMaps() {
  if (wallMaps) return wallMaps

  const size = 512
  const color = document.createElement('canvas')
  color.width = size
  color.height = size
  const bump = document.createElement('canvas')
  bump.width = size
  bump.height = size
  const cctx = color.getContext('2d')!
  const bctx = bump.getContext('2d')!
  const colorImg = cctx.createImageData(size, size)
  const bumpImg = bctx.createImageData(size, size)

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size
      const v = y / size
      const broad = fbm(u * 5.2, v * 5.2)
      const roller = valueNoise(u * 22, v * 3.4)
      const pores = valueNoise(u * 70, v * 70)
      const grain = (broad - 0.5) * 14 + (roller - 0.5) * 8 + (pores - 0.5) * 6

      const i = (y * size + x) * 4
      colorImg.data[i] = Math.max(0, Math.min(255, 192 + grain * 0.5))
      colorImg.data[i + 1] = Math.max(0, Math.min(255, 180 + grain * 0.48))
      colorImg.data[i + 2] = Math.max(0, Math.min(255, 224 + grain * 0.44))
      colorImg.data[i + 3] = 255

      const h = 124 + (broad - 0.5) * 70 + (pores - 0.5) * 80 + (roller - 0.5) * 28
      const gray = Math.max(0, Math.min(255, h))
      bumpImg.data[i] = gray
      bumpImg.data[i + 1] = gray
      bumpImg.data[i + 2] = gray
      bumpImg.data[i + 3] = 255
    }
  }

  cctx.putImageData(colorImg, 0, 0)
  bctx.putImageData(bumpImg, 0, 0)

  const map = new CanvasTexture(color)
  map.colorSpace = SRGBColorSpace
  map.wrapS = RepeatWrapping
  map.wrapT = RepeatWrapping
  map.repeat.set(2.4, 1.8)
  map.anisotropy = 8
  map.needsUpdate = true

  const bumpMap = new CanvasTexture(bump)
  bumpMap.wrapS = RepeatWrapping
  bumpMap.wrapT = RepeatWrapping
  bumpMap.repeat.set(2.4, 1.8)
  bumpMap.anisotropy = 8
  bumpMap.needsUpdate = true

  wallMaps = { map, bumpMap }
  return wallMaps
}
