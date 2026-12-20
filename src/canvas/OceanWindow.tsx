import { Text } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import {
  BackSide,
  BufferGeometry,
  CanvasTexture,
  DirectionalLight,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  MathUtils,
  Object3D,
  PlaneGeometry,
  QuadraticBezierCurve3,
  ShaderMaterial,
  Shape,
  SRGBColorSpace,
  Vector3,
} from 'three'
import { COPY } from '../data/portfolio'

const FRAME = '#ffffff'
const WIN_W = 1.85
const WIN_H = 1.65
const WIN_Y = 1.95
const WIN_Z = 0.35
const SEA_Y = 1.22

const seaVert = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

const seaFrag = /* glsl */ `
  uniform float uTime;
  varying vec3 vWorld;

  float hash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.07 + vec2(13.7, 7.3);
      a *= 0.52;
    }
    return v;
  }

  void main() {
    float t = uTime;
    vec2 view = normalize(vec2(0.938, -0.347));
    vec2 across = normalize(vec2(0.347, 0.938));
    float along = dot(vWorld.xz, view);
    float side = dot(vWorld.xz, across);
    float dist = length(vWorld.xz - vec2(0.72, 1.22));

    float swell = fbm(vec2(side * 1.1, along * 5.4 + t * 0.07));
    float ripple = fbm(vec2(side * 7.2, along * 30.0 - t * 0.12));
    float dash = noise(vec2(side * 15.0, along * 58.0 + t * 0.045));
    float grain = noise(vec2(side * 32.0, along * 96.0 - t * 0.08));
    float fine = noise(vec2(side * 50.0 + 5.0, along * 148.0 + t * 0.055));
    float speck = noise(vec2(side * 74.0, along * 198.0 - t * 0.04));

    float stroke = smoothstep(0.3, 0.76, dash);
    float broken = (dash - 0.5) * mix(0.28, 0.9, stroke);
    float texture = (swell - 0.5) * 0.24
      + (ripple - 0.5) * 0.62
      + broken * 0.38
      + (grain - 0.5) * 0.46
      + (fine - 0.5) * 0.32
      + (speck - 0.5) * 0.2;

    vec3 nearCol = vec3(0.655, 0.655, 0.757);
    vec3 midCol = vec3(0.718, 0.698, 0.788);
    vec3 farCol = vec3(0.776, 0.753, 0.800);
    vec3 hazeCol = vec3(0.843, 0.835, 0.839);

    vec3 col = mix(nearCol, midCol, smoothstep(3.8, 8.2, dist));
    col = mix(col, farCol, smoothstep(7.4, 12.8, dist));
    float horizon = smoothstep(6.0, 14.8, dist);
    col += texture * mix(0.078, 0.022, horizon);

    float haze = smoothstep(9.4, 16.8, dist);
    col = mix(col, hazeCol, haze * 0.7);

    float island = 1.0 - smoothstep(0.45, 3.4, length(vWorld.xz - vec2(23.4, -1.18)));
    col = mix(col, hazeCol, island * 0.38);
    col += texture * island * -0.03;

    gl_FragColor = vec4(col, 1.0);
  }
`

const skyVert = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

const skyFrag = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    float h = clamp((vWorld.y - 1.1) / 6.5, 0.0, 1.0);
    vec3 horizon = vec3(0.86, 0.87, 0.87);
    vec3 zenith = vec3(0.91, 0.915, 0.905);
    vec3 col = mix(horizon, zenith, h);
    vec3 ray = normalize(vWorld - cameraPosition);
    vec3 tower = vec3(23.4, 2.05, -1.18);
    float towerAlong = max(dot(tower - cameraPosition, ray), 0.0);
    float towerDist = length(cameraPosition + ray * towerAlong - tower);
    float towerFade = 1.0 - smoothstep(0.22, 1.7, towerDist);
    col = mix(col, vec3(0.935, 0.938, 0.932), towerFade * 0.38);
    vec3 base = vec3(23.4, 1.42, -1.18);
    float baseAlong = max(dot(base - cameraPosition, ray), 0.0);
    float baseDist = length(cameraPosition + ray * baseAlong - base);
    float baseFade = 1.0 - smoothstep(0.35, 2.6, baseDist);
    col = mix(col, vec3(0.90, 0.905, 0.898), baseFade * 0.46);
    gl_FragColor = vec4(col, 1.0);
  }
`

function createHullGeometry() {
  const shape = new Shape()
  shape.moveTo(-0.84, 0.24)
  shape.lineTo(-0.9, 0.36)
  shape.lineTo(-0.92, 0.56)
  shape.lineTo(-0.86, 0.74)
  shape.lineTo(-0.56, 0.74)
  shape.lineTo(-0.5, 0.48)
  shape.quadraticCurveTo(-0.08, 0.4, 0.32, 0.38)
  shape.quadraticCurveTo(0.68, 0.38, 0.9, 0.48)
  shape.quadraticCurveTo(1.06, 0.54, 1.14, 0.42)
  shape.quadraticCurveTo(1.08, 0.28, 0.86, 0.18)
  shape.quadraticCurveTo(0.52, 0.04, 0.12, 0.0)
  shape.quadraticCurveTo(-0.32, -0.02, -0.66, 0.1)
  shape.quadraticCurveTo(-0.84, 0.16, -0.84, 0.24)

  const geo = new ExtrudeGeometry(shape, {
    depth: 0.17,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 2,
    curveSegments: 16,
  })
  geo.translate(0, 0, -0.085)

  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    const bow = MathUtils.smoothstep(x, 0.34, 1.12)
    const stern = MathUtils.smoothstep(-x, 0.5, 0.92)
    const belly = MathUtils.smoothstep(y, 0.0, 0.28)
    const taper = Math.max(0.22, (0.7 + belly * 0.3) * (1 - bow * 0.55) * (1 - stern * 0.08))
    pos.setZ(i, z * taper)
  }
  geo.computeVertexNormals()
  return geo
}

function paintSail(geo: BufferGeometry, shadeAt: (x: number, y: number) => number) {
  const pos = geo.attributes.position
  const colors = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i++) {
    const shade = shadeAt(pos.getX(i), pos.getY(i))
    colors[i * 3] = shade
    colors[i * 3 + 1] = shade * 0.995
    colors[i * 3 + 2] = shade * 0.98
  }
  geo.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geo.computeVertexNormals()
  return geo
}

function squareSail(width: number, height: number) {
  const geo = new PlaneGeometry(width, height, 18, 14)
  const pos = geo.attributes.position
  const hw = width / 2
  const hh = height / 2
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const u = x / hw
    const v = y / hh
    const belly = (1 - u * u) * (0.35 + 0.65 * (1 - (v + 1) * 0.5))
    pos.setZ(i, 0.32 * belly)
    pos.setX(i, x * (1.02 + 0.08 * (1 - v * v)))
    const foot = Math.max(0, -v)
    pos.setY(i, y - (1 - u * u) * height * 0.18 * foot)
  }
  return paintSail(geo, (x) => {
    const nx = Math.min(1, Math.abs(x) / hw)
    return 0.74 + 0.26 * (1 - nx * nx)
  })
}

function triangleSail(width: number, height: number) {
  const geo = new BufferGeometry()
  const cols = 12
  const rows = 10
  const positions: number[] = []
  const indices: number[] = []
  for (let row = 0; row <= rows; row++) {
    const v = row / rows
    for (let col = 0; col <= cols; col++) {
      const u = col / cols
      const x = u * width * Math.max(0.02, v)
      const y = height * 0.5 - v * height
      const belly = Math.sin(u * Math.PI) * Math.sin(v * Math.PI)
      positions.push(x, y - belly * height * 0.04, belly * 0.07)
    }
  }
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const a = row * (cols + 1) + col
      const b = a + cols + 1
      indices.push(a, b, a + 1, a + 1, b, b + 1)
    }
  }
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  return paintSail(geo, (x) => {
    const t = Math.min(1, Math.max(0, x / width))
    return 0.76 + 0.22 * Math.sin(t * Math.PI)
  })
}

function createIslandGeometry() {
  const segments = 42
  const positions: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  const rock = [0.56, 0.555, 0.53]
  const mist = [0.86, 0.865, 0.858]
  for (let i = 0; i <= segments; i++) {
    const t = i / segments
    const z = (t - 0.5) * 2.35
    const edge = Math.sin(t * Math.PI)
    const ridge =
      0.06 +
      edge * 0.16 +
      Math.sin(t * 11.0) * 0.03 +
      Math.sin(t * 19.0 + 0.8) * 0.02
    const half = 0.05 + edge * 0.22
    const fade = Math.pow(1 - edge, 1.05)
    positions.push(-half, -0.02, z, 0, ridge, z, half, -0.02, z)
    for (const lift of [0.15, 1, 0.15]) {
      const mix = Math.min(1, fade + (1 - lift) * 0.55)
      colors.push(
        rock[0] + (mist[0] - rock[0]) * mix,
        rock[1] + (mist[1] - rock[1]) * mix,
        rock[2] + (mist[2] - rock[2]) * mix,
      )
    }
  }
  for (let i = 0; i < segments; i++) {
    const a = i * 3
    const b = a + 3
    indices.push(a, b, a + 1, a + 1, b, b + 1)
    indices.push(a + 1, b + 1, a + 2, a + 2, b + 1, b + 2)
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

function birdGeometry() {
  const geo = new BufferGeometry()
  const verts = new Float32Array([
    0, 0, 0, -0.045, 0.012, 0.004, -0.02, 0.002, 0,
    0, 0, 0, 0.02, 0.002, 0, 0.045, 0.012, 0.004,
    -0.008, 0, 0, 0.01, 0, 0, 0.0, 0.006, 0.01,
  ])
  geo.setAttribute('position', new Float32BufferAttribute(verts, 3))
  geo.computeVertexNormals()
  return geo
}

function lighthouseTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 256
  const ctx = canvas.getContext('2d')!
  const bands = 9
  for (let i = 0; i < bands; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#efece6' : '#c64b46'
    ctx.fillRect(0, (i * 256) / bands, 64, 256 / bands + 1)
  }
  const shade = ctx.createLinearGradient(0, 0, 64, 0)
  shade.addColorStop(0, 'rgba(70, 62, 60, 0.16)')
  shade.addColorStop(0.45, 'rgba(255, 255, 255, 0.04)')
  shade.addColorStop(1, 'rgba(60, 54, 52, 0.2)')
  ctx.fillStyle = shade
  ctx.fillRect(0, 0, 64, 256)
  const fade = ctx.createLinearGradient(0, 168, 0, 256)
  fade.addColorStop(0, 'rgba(226, 228, 226, 0)')
  fade.addColorStop(1, 'rgba(214, 218, 216, 0.38)')
  ctx.fillStyle = fade
  ctx.fillRect(0, 0, 64, 256)
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

const hazeVert = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const hazeFrag = /* glsl */ `
  uniform float uOpacity;
  uniform vec3 uColor;
  varying vec2 vUv;
  void main() {
    vec2 p = (vUv - vec2(0.5, 0.46)) * vec2(1.0, 1.18);
    float d = length(p);
    float alpha = smoothstep(0.5, 0.06, d);
    alpha *= alpha;
    gl_FragColor = vec4(uColor, alpha * uOpacity);
  }
`

function hazeMaterial(opacity: number) {
  return new ShaderMaterial({
    uniforms: {
      uOpacity: { value: opacity },
      uColor: { value: new Vector3(0.9, 0.905, 0.9) },
    },
    vertexShader: hazeVert,
    fragmentShader: hazeFrag,
    transparent: true,
    depthWrite: false,
    fog: false,
    toneMapped: false,
    side: DoubleSide,
  })
}

function RigLine({ from, to }: { from: [number, number, number]; to: [number, number, number] }) {
  const dx = to[0] - from[0]
  const dy = to[1] - from[1]
  const dz = to[2] - from[2]
  const length = Math.hypot(dx, dy, dz)
  const mid: [number, number, number] = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2]
  return (
    <mesh position={mid} rotation={[Math.atan2(dz, Math.hypot(dx, dy)), 0, -Math.atan2(dx, dy)]}>
      <cylinderGeometry args={[0.0024, 0.0024, length, 4]} />
      <meshBasicMaterial color="#2a241e" fog={false} />
    </mesh>
  )
}

function Flag({ position, phase }: { position: [number, number, number]; phase: number }) {
  const ref = useRef<Group>(null)
  useFrame(({ clock }) => {
    if (!ref.current) return
    ref.current.rotation.y = Math.sin(clock.elapsedTime * 2.6 + phase) * 0.4
  })
  return (
    <group ref={ref} position={position}>
      <mesh position={[0.03, 0, 0]}>
        <planeGeometry args={[0.07, 0.03]} />
        <meshBasicMaterial color="#d23b34" side={DoubleSide} fog={false} toneMapped={false} />
      </mesh>
    </group>
  )
}

function Galleon({
  sails,
}: {
  sails: {
    rear: BufferGeometry
    mid: BufferGeometry
    fore: BufferGeometry
    top: BufferGeometry
    mizzenTop: BufferGeometry
    jib: BufferGeometry
    jibSmall: BufferGeometry
  }
}) {
  const hull = useMemo(() => createHullGeometry(), [])
  const bowsprit = useMemo(
    () =>
      new QuadraticBezierCurve3(
        new Vector3(0.82, 0.4, 0),
        new Vector3(1.06, 0.48, 0),
        new Vector3(1.26, 0.58, 0),
      ),
    [],
  )
  const sailMat = { color: '#b9b4ad', side: DoubleSide, fog: false, vertexColors: true, toneMapped: false } as const
  const sailDark = { color: '#a8a29b', side: DoubleSide, fog: false, vertexColors: true, toneMapped: false } as const

  return (
    <group>
      <mesh geometry={hull}>
        <meshBasicMaterial color="#2a1812" fog={false} toneMapped={false} />
      </mesh>
      <mesh position={[-0.02, 0.32, 0.09]} rotation={[0.08, 0, 0]}>
        <boxGeometry args={[1.28, 0.02, 0.012]} />
        <meshBasicMaterial color="#3a241c" fog={false} toneMapped={false} />
      </mesh>
      <mesh position={[-0.72, 0.52, 0]}>
        <boxGeometry args={[0.34, 0.14, 0.12]} />
        <meshBasicMaterial color="#3a241a" fog={false} toneMapped={false} />
      </mesh>
      <mesh position={[-0.72, 0.61, 0]}>
        <boxGeometry args={[0.36, 0.02, 0.13]} />
        <meshBasicMaterial color="#4a3024" fog={false} toneMapped={false} />
      </mesh>
      <mesh position={[-0.78, 0.52, 0.065]}>
        <boxGeometry args={[0.1, 0.045, 0.008]} />
        <meshBasicMaterial color="#d8c4a6" fog={false} toneMapped={false} />
      </mesh>
      <mesh position={[0.66, 0.4, 0]} rotation={[0, 0, 0.32]}>
        <boxGeometry args={[0.2, 0.03, 0.08]} />
        <meshBasicMaterial color="#3f281c" fog={false} toneMapped={false} />
      </mesh>
      <mesh>
        <tubeGeometry args={[bowsprit, 16, 0.007, 5, false]} />
        <meshBasicMaterial color="#241610" fog={false} toneMapped={false} />
      </mesh>

      {(
        [
          [-0.4, 0.92],
          [0.02, 1.18],
          [0.4, 1.02],
        ] as const
      ).map(([x, h]) => (
        <mesh key={x} position={[x, 0.36 + h / 2, 0]}>
          <cylinderGeometry args={[0.005, 0.008, h, 6]} />
          <meshBasicMaterial color="#1c120e" fog={false} toneMapped={false} />
        </mesh>
      ))}

      <mesh geometry={sails.rear} position={[-0.4, 0.72, 0.03]} rotation={[0, 0.28, 0]}>
        <meshBasicMaterial {...sailDark} />
      </mesh>
      <mesh geometry={sails.mizzenTop} position={[-0.4, 1.1, 0.032]} rotation={[0, 0.22, 0]}>
        <meshBasicMaterial {...sailMat} />
      </mesh>
      <mesh geometry={sails.mid} position={[0.02, 0.76, 0.034]} rotation={[0, 0.32, 0]}>
        <meshBasicMaterial {...sailMat} />
      </mesh>
      <mesh geometry={sails.top} position={[0.02, 1.18, 0.036]} rotation={[0, 0.26, 0]}>
        <meshBasicMaterial {...sailMat} />
      </mesh>
      <mesh geometry={sails.fore} position={[0.4, 0.72, 0.03]} rotation={[0, 0.3, 0]}>
        <meshBasicMaterial {...sailMat} />
      </mesh>
      <mesh geometry={sails.top} position={[0.4, 1.12, 0.032]} rotation={[0, 0.24, 0]} scale={[0.94, 0.92, 1]}>
        <meshBasicMaterial {...sailDark} />
      </mesh>
      <mesh geometry={sails.jib} position={[0.48, 0.78, 0.016]} rotation={[0, 0.15, -0.22]}>
        <meshBasicMaterial {...sailMat} />
      </mesh>
      <mesh geometry={sails.jibSmall} position={[0.76, 0.62, 0.012]} rotation={[0, 0.1, -0.48]}>
        <meshBasicMaterial color="#b3ada6" side={DoubleSide} fog={false} vertexColors toneMapped={false} />
      </mesh>
      <mesh geometry={sails.jib} position={[-0.48, 0.74, 0.014]} rotation={[0, Math.PI, 0.32]} scale={[0.95, 1.08, 1]}>
        <meshBasicMaterial {...sailDark} />
      </mesh>

      {(
        [
          [-0.4, 0.92, 0.42],
          [-0.4, 1.24, 0.32],
          [0.02, 0.98, 0.44],
          [0.02, 1.32, 0.34],
          [0.4, 0.92, 0.4],
          [0.4, 1.26, 0.3],
        ] as const
      ).map(([x, y, w]) => (
        <mesh key={`${x}-${y}`} position={[x, y, 0]}>
          <boxGeometry args={[w, 0.008, 0.014]} />
          <meshBasicMaterial color="#1a120e" fog={false} toneMapped={false} />
        </mesh>
      ))}

      <RigLine from={[-0.4, 1.28, 0]} to={[1.2, 0.56, 0.01]} />
      <RigLine from={[-0.4, 1.1, 0]} to={[1.16, 0.52, 0]} />
      <RigLine from={[0.02, 1.52, 0]} to={[1.22, 0.57, -0.008]} />
      <RigLine from={[0.02, 1.32, 0]} to={[1.18, 0.54, 0.008]} />
      <RigLine from={[0.4, 1.36, 0]} to={[1.2, 0.56, 0]} />
      <RigLine from={[0.4, 1.16, 0]} to={[1.12, 0.5, -0.006]} />
      <RigLine from={[-0.4, 1.28, 0]} to={[-0.82, 0.62, 0.01]} />
      <RigLine from={[-0.4, 1.06, 0]} to={[-0.78, 0.48, -0.008]} />
      <RigLine from={[0.02, 1.52, 0]} to={[-0.4, 1.28, 0.012]} />
      <RigLine from={[0.02, 1.52, 0]} to={[0.4, 1.36, -0.012]} />
      <RigLine from={[0.56, 0.88, 0]} to={[1.16, 0.52, 0]} />
      <RigLine from={[0.82, 0.7, 0]} to={[1.22, 0.57, 0]} />
      <RigLine from={[-0.64, 0.84, 0]} to={[-0.9, 0.6, 0]} />

      {(
        [
          [-0.4, 1.26],
          [0.02, 1.5],
          [0.4, 1.34],
        ] as const
      ).map(([x, top]) => (
        <group key={x}>
          <RigLine from={[x, top, 0.04]} to={[x, 0.36, 0.08]} />
          <RigLine from={[x, top, -0.04]} to={[x, 0.36, -0.08]} />
          <RigLine from={[x, 0.5, 0.07]} to={[x, 0.5, -0.07]} />
          <RigLine from={[x, 0.58, 0.064]} to={[x, 0.58, -0.064]} />
          <RigLine from={[x, 0.66, 0.058]} to={[x, 0.66, -0.058]} />
          <RigLine from={[x, 0.74, 0.052]} to={[x, 0.74, -0.052]} />
          <RigLine from={[x, 0.82, 0.046]} to={[x, 0.82, -0.046]} />
        </group>
      ))}

      <Flag position={[-0.4, 1.3, 0]} phase={0.3} />
      <Flag position={[0.02, 1.55, 0]} phase={1.2} />
      <Flag position={[0.4, 1.39, 0]} phase={2.1} />
    </group>
  )
}

function SailingShip({
  sails,
  x,
  zStart,
  zEnd,
  zMin,
  zMax,
  scale,
  speed,
  phase,
}: {
  sails: {
    rear: BufferGeometry
    mid: BufferGeometry
    fore: BufferGeometry
    top: BufferGeometry
    mizzenTop: BufferGeometry
    jib: BufferGeometry
    jibSmall: BufferGeometry
  }
  x: number
  zStart: number
  zEnd: number
  zMin: number
  zMax: number
  scale: number
  speed: number
  phase: number
}) {
  const ref = useRef<Group>(null)
  const facing = zEnd >= zStart ? 1 : -1
  const yaw = facing > 0 ? -Math.PI / 2 : Math.PI / 2

  useFrame(({ clock }) => {
    if (!ref.current) return
    const t = clock.elapsedTime
    const u = (t * speed + phase) % 1
    const z = zStart + (zEnd - zStart) * u
    const bob = Math.sin(t * 0.85 + phase * 4.0) * 0.007
    ref.current.position.set(x, SEA_Y + 0.07 + bob, z)
    ref.current.visible = z >= Math.min(zMin, zMax) && z <= Math.max(zMin, zMax)
    ref.current.rotation.set(Math.sin(t * 0.62 + phase) * 0.01, yaw, Math.sin(t * 0.85 + phase) * 0.016)
  })

  return (
    <group ref={ref} position={[x, SEA_Y, zStart]} rotation={[0, yaw, 0]} scale={scale}>
      <Galleon sails={sails} />
    </group>
  )
}

function Lighthouse() {
  const map = useMemo(() => lighthouseTexture(), [])
  const island = useMemo(() => createIslandGeometry(), [])
  const rearMist = useMemo(() => hazeMaterial(0.72), [])
  const baseMist = useMemo(() => hazeMaterial(0.55), [])
  const frontMist = useMemo(() => hazeMaterial(0.16), [])

  return (
    <group position={[23.4, SEA_Y + 0.01, -1.18]} scale={1.55}>
      <mesh position={[0.85, 0.62, 0]} rotation={[0, -Math.PI / 2, 0]} renderOrder={1} material={rearMist}>
        <planeGeometry args={[5.2, 3.8]} />
      </mesh>
      <mesh position={[0.55, 0.16, 0]} rotation={[0, -Math.PI / 2, 0]} renderOrder={1} material={baseMist}>
        <planeGeometry args={[4.4, 1.35]} />
      </mesh>
      <mesh geometry={island} position={[0.0, 0.02, 0]} rotation={[0, 0.04, 0]}>
        <meshBasicMaterial vertexColors side={DoubleSide} fog={false} toneMapped={false} />
      </mesh>
      <mesh geometry={island} position={[0.04, 0.0, 0.12]} scale={[0.62, 0.62, 0.7]}>
        <meshBasicMaterial vertexColors side={DoubleSide} fog={false} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0.12, 0]}>
        <cylinderGeometry args={[0.1, 0.13, 0.05, 14]} />
        <meshBasicMaterial color="#cfcbc4" fog={false} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0.86, 0]}>
        <cylinderGeometry args={[0.052, 0.074, 1.42, 20]} />
        <meshBasicMaterial map={map} fog={false} toneMapped={false} />
      </mesh>
      <mesh position={[0.0, 0.28, 0.07]}>
        <boxGeometry args={[0.028, 0.07, 0.012]} />
        <meshBasicMaterial color="#3a3330" fog={false} toneMapped={false} />
      </mesh>
      <mesh position={[0, 1.58, 0]}>
        <cylinderGeometry args={[0.086, 0.086, 0.028, 16]} />
        <meshBasicMaterial color="#e6e2dc" fog={false} toneMapped={false} />
      </mesh>
      <mesh position={[0, 1.67, 0]}>
        <cylinderGeometry args={[0.042, 0.05, 0.12, 14]} />
        <meshBasicMaterial color="#c24a45" fog={false} toneMapped={false} />
      </mesh>
      <mesh position={[0, 1.76, 0]}>
        <coneGeometry args={[0.05, 0.09, 12]} />
        <meshBasicMaterial color="#b54440" fog={false} toneMapped={false} />
      </mesh>
      <mesh position={[-0.42, 0.58, 0]} rotation={[0, -Math.PI / 2, 0]} renderOrder={3} material={frontMist}>
        <planeGeometry args={[3.6, 2.6]} />
      </mesh>
      <mesh position={[-0.28, 0.12, 0]} rotation={[0, -Math.PI / 2, 0]} renderOrder={3} material={baseMist}>
        <planeGeometry args={[3.4, 1.05]} />
      </mesh>
    </group>
  )
}

function DistantHills() {
  return (
    <group position={[17.5, SEA_Y, -2.3]}>
      <mesh position={[0, 0.05, 0]} scale={[2.2, 0.18, 0.6]}>
        <sphereGeometry args={[0.7, 12, 8]} />
        <meshBasicMaterial color="#c5c8ce" fog={false} />
      </mesh>
      <mesh position={[1.1, 0.03, -0.2]} scale={[1.4, 0.12, 0.45]}>
        <sphereGeometry args={[0.5, 10, 8]} />
        <meshBasicMaterial color="#cdd0d4" fog={false} />
      </mesh>
    </group>
  )
}

function Bird({ phase, geometry }: { phase: number; geometry: BufferGeometry }) {
  const ref = useRef<Group>(null)
  useFrame(({ clock }) => {
    if (!ref.current) return
    const flap = Math.sin(clock.elapsedTime * 8 + phase)
    ref.current.rotation.z = flap * 0.15
    ref.current.scale.y = 0.75 + flap * 0.35
  })
  return (
    <group ref={ref}>
      <mesh geometry={geometry}>
        <meshBasicMaterial color="#1a1a1a" side={DoubleSide} fog={false} />
      </mesh>
    </group>
  )
}

function BirdFlight({ geometry }: { geometry: BufferGeometry }) {
  const ref = useRef<Group>(null)

  useFrame(({ clock }) => {
    if (!ref.current) return
    const t = clock.elapsedTime
    const cycle = (t * 0.045) % 1
    ref.current.position.set(11.2, 2.58 + Math.sin(t * 0.6) * 0.03, -1.7 + cycle * 1.7)
    ref.current.visible = cycle > 0.02 && cycle < 0.98
  })

  return (
    <group ref={ref} rotation={[0, Math.PI / 2, 0]} scale={3.8}>
      <group position={[0, 0, 0]}>
        <Bird phase={0} geometry={geometry} />
      </group>
      <group position={[0.1, 0.025, 0.04]}>
        <Bird phase={1.1} geometry={geometry} />
      </group>
      <group position={[-0.08, -0.015, 0.09]}>
        <Bird phase={2.0} geometry={geometry} />
      </group>
    </group>
  )
}

function OceanSurface() {
  const matRef = useRef<ShaderMaterial>(null)
  const uniforms = useMemo(() => ({ uTime: { value: 0 } }), [])

  useFrame(({ clock }) => {
    if (matRef.current) matRef.current.uniforms.uTime.value = clock.elapsedTime
  })

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[16.4, SEA_Y, WIN_Z]}>
      <planeGeometry args={[26, 18, 8, 8]} />
      <shaderMaterial
        ref={matRef}
        uniforms={uniforms}
        vertexShader={seaVert}
        fragmentShader={seaFrag}
        fog={false}
        toneMapped={false}
      />
    </mesh>
  )
}

function SkyDome() {
  return (
    <mesh position={[10, 2.2, WIN_Z]}>
      <sphereGeometry args={[30, 32, 20]} />
      <shaderMaterial vertexShader={skyVert} fragmentShader={skyFrag} side={BackSide} fog={false} toneMapped={false} />
    </mesh>
  )
}

function WindowAboutText() {
  const lines = [COPY.windowAbout1, COPY.windowAbout2, COPY.windowAbout3]
  return (
    <group position={[3.32, 3.22, WIN_Z]} rotation={[0, -Math.PI / 2, 0]}>
      {lines.map((line, i) => (
        <Text
          key={line}
          position={[0, -i * 0.12, 0]}
          fontSize={0.075}
          color="#f4eef8"
          anchorX="center"
          anchorY="middle"
          maxWidth={2.6}
          textAlign="center"
          letterSpacing={0.01}
          lineHeight={1.25}
        >
          {line}
        </Text>
      ))}
    </group>
  )
}

function WindowSun() {
  const light = useRef<DirectionalLight>(null)
  const target = useMemo(() => new Object3D(), [])
  const scene = useThree((state) => state.scene)

  useLayoutEffect(() => {
    target.position.set(0.35, 2.2, -2.9)
    scene.add(target)
    if (light.current) light.current.target = target
    return () => {
      scene.remove(target)
    }
  }, [scene, target])

  return (
    <directionalLight
      ref={light}
      castShadow
      position={[5.55, 3.05, 1.85]}
      intensity={1.85}
      color="#ffe2b0"
      shadow-mapSize={[2048, 2048]}
      shadow-camera-near={0.4}
      shadow-camera-far={28}
      shadow-camera-left={-8}
      shadow-camera-right={8}
      shadow-camera-top={8}
      shadow-camera-bottom={-8}
      shadow-bias={-0.00025}
      shadow-normalBias={0.03}
      shadow-radius={3}
    />
  )
}

export function OceanWindow() {
  const halfW = WIN_W / 2
  const halfH = WIN_H / 2
  const trim = 0.08
  const sails = useMemo(
    () => ({
      rear: squareSail(0.38, 0.36),
      mid: squareSail(0.4, 0.4),
      fore: squareSail(0.36, 0.36),
      top: squareSail(0.3, 0.3),
      mizzenTop: squareSail(0.28, 0.28),
      jib: triangleSail(0.52, 0.5),
      jibSmall: triangleSail(0.38, 0.36),
    }),
    [],
  )
  const bird = useMemo(() => birdGeometry(), [])

  return (
    <group>
      <SkyDome />
      <OceanSurface />
      <DistantHills />
      <Lighthouse />
      <SailingShip
        sails={sails}
        x={13.1}
        zStart={-8.6}
        zEnd={2.7}
        zMin={-8.35}
        zMax={2.45}
        scale={0.64}
        speed={0.024}
        phase={0.34}
      />
      <SailingShip
        sails={sails}
        x={9.7}
        zStart={2.85}
        zEnd={-6.55}
        zMin={-6.25}
        zMax={2.55}
        scale={1.08}
        speed={0.02}
        phase={0.7}
      />
      <BirdFlight geometry={bird} />
      <WindowAboutText />

      <mesh position={[3.36, WIN_Y, WIN_Z]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[WIN_W, WIN_H]} />
        <meshPhysicalMaterial
          color="#f5f9ff"
          transparent
          opacity={0.025}
          roughness={0.02}
          metalness={0}
          transmission={0.97}
          thickness={0.05}
        />
      </mesh>

      <group position={[3.38, WIN_Y, WIN_Z]}>
        <mesh position={[0, halfH + trim / 2, 0]}>
          <boxGeometry args={[0.09, trim, WIN_W + trim * 2]} />
          <meshBasicMaterial color={FRAME} />
        </mesh>
        <mesh position={[0, -(halfH + trim / 2), 0]}>
          <boxGeometry args={[0.09, trim, WIN_W + trim * 2]} />
          <meshBasicMaterial color={FRAME} />
        </mesh>
        <mesh position={[0, 0, -(halfW + trim / 2)]}>
          <boxGeometry args={[0.09, WIN_H + trim * 2, trim]} />
          <meshBasicMaterial color={FRAME} />
        </mesh>
        <mesh position={[0, 0, halfW + trim / 2]}>
          <boxGeometry args={[0.09, WIN_H + trim * 2, trim]} />
          <meshBasicMaterial color={FRAME} />
        </mesh>
        <mesh position={[-0.02, halfH - 0.015, 0]}>
          <boxGeometry args={[0.035, 0.03, WIN_W - 0.03]} />
          <meshBasicMaterial color="#ffffff" />
        </mesh>
        <mesh position={[-0.02, -(halfH - 0.015), 0]}>
          <boxGeometry args={[0.035, 0.03, WIN_W - 0.03]} />
          <meshBasicMaterial color="#ffffff" />
        </mesh>
        <mesh position={[-0.02, 0, -(halfW - 0.015)]}>
          <boxGeometry args={[0.035, WIN_H - 0.03, 0.03]} />
          <meshBasicMaterial color="#ffffff" />
        </mesh>
        <mesh position={[-0.02, 0, halfW - 0.015]}>
          <boxGeometry args={[0.035, WIN_H - 0.03, 0.03]} />
          <meshBasicMaterial color="#ffffff" />
        </mesh>
        <mesh position={[-0.05, -(halfH + 0.035), 0]}>
          <boxGeometry args={[0.12, 0.035, WIN_W + 0.1]} />
          <meshBasicMaterial color="#ffffff" />
        </mesh>
      </group>

      <WindowSun />
      <pointLight position={[2.6, 2.05, 0.2]} intensity={0.7} color="#ffe7c4" distance={6.5} decay={1.7} />
      <pointLight position={[-0.35, 2.15, -1.55]} intensity={1.05} color="#fff6ea" distance={4.2} decay={1.8} />
      <directionalLight position={[9, 6, 2]} intensity={1.05} color="#fff4e4" />
    </group>
  )
}
