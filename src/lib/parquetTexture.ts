import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three'

export type ParquetMaps = {
  map: CanvasTexture
  bumpMap: CanvasTexture
  roughnessMap: CanvasTexture
}

let parquetMaps: ParquetMaps | null = null

export function invalidateParquetTexture() {
  if (parquetMaps) {
    parquetMaps.map.dispose()
    parquetMaps.bumpMap.dispose()
    parquetMaps.roughnessMap.dispose()
    parquetMaps = null
  }
}

invalidateParquetTexture()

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

const PLANK_TONES: Array<[number, number, number]> = [
  [226, 204, 168],
  [218, 194, 156],
  [234, 214, 178],
  [210, 186, 148],
  [230, 208, 172],
  [204, 180, 142],
  [238, 220, 186],
  [222, 198, 160],
  [214, 190, 152],
  [232, 212, 176],
]

/** Light oak plank floor — grain, knots, plank gaps, satin finish */
export function getParquetMaps() {
  if (parquetMaps) return parquetMaps

  const size = 1024
  const color = document.createElement('canvas')
  color.width = size
  color.height = size
  const bump = document.createElement('canvas')
  bump.width = size
  bump.height = size
  const rough = document.createElement('canvas')
  rough.width = size
  rough.height = size

  const cctx = color.getContext('2d')!
  const bctx = bump.getContext('2d')!
  const rctx = rough.getContext('2d')!
  const colorImg = cctx.createImageData(size, size)
  const bumpImg = bctx.createImageData(size, size)
  const roughImg = rctx.createImageData(size, size)

  const plankH = 96
  const gap = 2
  const rowCount = Math.ceil(size / plankH) + 1
  const rowPlanks: number[][] = []
  for (let row = 0; row < rowCount; row++) {
    const widths: number[] = []
    let total = 0
    let plankIndex = 0
    while (total < size + 280) {
      const w = 168 + Math.floor(hash(row * 19.3 + plankIndex * 7.1) * 86)
      widths.push(w)
      total += w
      plankIndex += 1
    }
    rowPlanks.push(widths)
  }

  for (let y = 0; y < size; y++) {
    const row = Math.floor(y / plankH)
    const yIn = y - row * plankH
    const onHGap = yIn >= plankH - gap
    const stagger = row % 2 === 0 ? 0 : 110
    const widths = rowPlanks[row]

    for (let x = 0; x < size; x++) {
      const xShift = x + stagger
      let plankW = widths[0]
      let localX = 0
      let plankIndex = 0
      let cursor = 0
      for (let p = 0; p < widths.length; p++) {
        plankW = widths[p]
        if (xShift < cursor + plankW) {
          localX = xShift - cursor
          plankIndex = p
          break
        }
        cursor += plankW
      }

      const onVGap = localX >= plankW - gap || onHGap
      const tone = PLANK_TONES[Math.floor(hash(row * 13.7 + plankIndex * 4.9) * PLANK_TONES.length)]
      const warmth = (hash(row * 8.1 + plankIndex * 11.3) - 0.5) * 14

      const grainWave =
        Math.sin(localX * 0.085 + valueNoise(plankIndex * 0.7, y * 0.018) * 4.2) * 0.5 +
        Math.sin(localX * 0.22 + y * 0.012) * 0.18
      const fiber = valueNoise(localX * 0.09, y * 0.35)
      const fine = valueNoise(localX * 0.55, y * 1.4)

      let knot = 0
      if (hash(row * 3.3 + plankIndex * 9.7) > 0.82) {
        const kx = plankW * (0.28 + hash(plankIndex * 5.1 + row) * 0.4)
        const ky = plankH * 0.48
        const dx = (localX - kx) / 18
        const dy = (yIn - ky) / 10
        knot = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy))
      }

      const shade = grainWave * 22 + (fiber - 0.5) * 24 + (fine - 0.5) * 12 - knot * 48
      const i = (y * size + x) * 4

      if (onVGap) {
        colorImg.data[i] = 118
        colorImg.data[i + 1] = 96
        colorImg.data[i + 2] = 70
        colorImg.data[i + 3] = 255
        bumpImg.data[i] = 40
        bumpImg.data[i + 1] = 40
        bumpImg.data[i + 2] = 40
        bumpImg.data[i + 3] = 255
        roughImg.data[i] = 210
        roughImg.data[i + 1] = 210
        roughImg.data[i + 2] = 210
        roughImg.data[i + 3] = 255
      } else {
        const edge = localX < 3 || localX > plankW - gap - 3 || yIn < 3 ? -8 : 0
        colorImg.data[i] = clamp(tone[0] + warmth + shade + edge)
        colorImg.data[i + 1] = clamp(tone[1] + warmth * 0.8 + shade * 0.92 + edge)
        colorImg.data[i + 2] = clamp(tone[2] + warmth * 0.55 + shade * 0.75 + edge)
        colorImg.data[i + 3] = 255

        const height = 150 + grainWave * 40 + (fiber - 0.5) * 50 - knot * 70
        const gray = clamp(height)
        bumpImg.data[i] = gray
        bumpImg.data[i + 1] = gray
        bumpImg.data[i + 2] = gray
        bumpImg.data[i + 3] = 255

        const roughness = clamp(96 + (fiber - 0.5) * 28 + knot * 30)
        roughImg.data[i] = roughness
        roughImg.data[i + 1] = roughness
        roughImg.data[i + 2] = roughness
        roughImg.data[i + 3] = 255
      }
    }
  }

  cctx.putImageData(colorImg, 0, 0)
  bctx.putImageData(bumpImg, 0, 0)
  rctx.putImageData(roughImg, 0, 0)

  const map = new CanvasTexture(color)
  map.colorSpace = SRGBColorSpace
  map.wrapS = RepeatWrapping
  map.wrapT = RepeatWrapping
  map.repeat.set(2.6, 2.6)
  map.anisotropy = 16
  map.needsUpdate = true

  const bumpMap = new CanvasTexture(bump)
  bumpMap.wrapS = RepeatWrapping
  bumpMap.wrapT = RepeatWrapping
  bumpMap.repeat.set(2.6, 2.6)
  bumpMap.anisotropy = 16
  bumpMap.needsUpdate = true

  const roughnessMap = new CanvasTexture(rough)
  roughnessMap.wrapS = RepeatWrapping
  roughnessMap.wrapT = RepeatWrapping
  roughnessMap.repeat.set(2.6, 2.6)
  roughnessMap.anisotropy = 16
  roughnessMap.needsUpdate = true

  parquetMaps = { map, bumpMap, roughnessMap }
  return parquetMaps
}

function clamp(n: number) {
  return Math.max(0, Math.min(255, n))
}

/** Back-compat alias */
export function getParquetTexture() {
  return getParquetMaps().map
}
