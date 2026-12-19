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
  ShaderMaterial,
  Shape,
  ShapeGeometry,
  SRGBColorSpace,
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

    float swell = fbm(vec2(side * 1.4, along * 6.2 + t * 0.028));
    float ripple = fbm(vec2(side * 8.5, along * 34.0 - t * 0.05));
    float dash = noise(vec2(side * 16.0, along * 62.0 + t * 0.016));
    float grain = noise(vec2(side * 34.0, along * 108.0 + t * 0.02));
    float fine = noise(vec2(side * 52.0 + 5.0, along * 156.0 - t * 0.035));
    float speck = noise(vec2(side * 78.0, along * 210.0 + t * 0.02));

    float stroke = smoothstep(0.28, 0.74, dash);
    float broken = (dash - 0.5) * mix(0.35, 1.0, stroke);
    float texture = (swell - 0.5) * 0.28
      + (ripple - 0.5) * 0.7
      + broken * 0.42
      + (grain - 0.5) * 0.55
      + (fine - 0.5) * 0.38
      + (speck - 0.5) * 0.26;

    vec3 nearCol = vec3(0.528, 0.598, 0.812);
    vec3 midCol = vec3(0.575, 0.628, 0.798);
    vec3 farCol = vec3(0.675, 0.688, 0.790);
    vec3 hazeCol = vec3(0.822, 0.830, 0.838);

    vec3 col = mix(nearCol, midCol, smoothstep(4.2, 8.4, dist));
    col = mix(col, farCol, smoothstep(7.6, 13.2, dist));
    float fade = smoothstep(6.0, 15.0, dist);
    col += texture * mix(0.092, 0.026, fade);

    float haze = smoothstep(9.2, 17.4, dist);
    col = mix(col, hazeCol, haze * 0.78);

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
    gl_FragColor = vec4(mix(horizon, zenith, h), 1.0);
  }
`

function createHullGeometry() {
  const shape = new Shape()
  shape.moveTo(-0.6, 0.03)
  shape.quadraticCurveTo(-0.66, 0.12, -0.54, 0.22)
  shape.lineTo(-0.46, 0.28)
  shape.lineTo(-0.34, 0.24)
  shape.lineTo(0.4, 0.2)
  shape.quadraticCurveTo(0.58, 0.19, 0.68, 0.1)
  shape.quadraticCurveTo(0.62, 0.015, 0.42, -0.02)
  shape.lineTo(-0.4, -0.025)
  shape.quadraticCurveTo(-0.58, -0.01, -0.6, 0.03)

  const geo = new ExtrudeGeometry(shape, {
    depth: 0.22,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.02,
    bevelSegments: 3,
    curveSegments: 12,
  })
  geo.translate(0, 0, -0.11)

  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const z = pos.getZ(i)
    const bow = MathUtils.smoothstep(x, 0.18, 0.64)
    const stern = MathUtils.smoothstep(-x, 0.28, 0.6)
    const taper = Math.max(0.22, 1 - bow * 0.7 - stern * 0.18)
    pos.setZ(i, z * taper)
  }
  geo.computeVertexNormals()
  return geo
}

function squareSail(width: number, height: number) {
  const shape = new Shape()
  const w = width / 2
  const h = height / 2
  shape.moveTo(-w, h)
  shape.lineTo(w, h)
  shape.quadraticCurveTo(w + 0.02, 0, w - 0.012, -h)
  shape.quadraticCurveTo(0, -h - 0.025, -w + 0.012, -h)
  shape.quadraticCurveTo(-w - 0.02, 0, -w, h)
  const geo = new ShapeGeometry(shape, 10)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    pos.setZ(i, 0.03 * (1 - (x / w) * (x / w)) * (0.4 + (h - y) / height))
  }
  geo.computeVertexNormals()
  return geo
}

function triangleSail(width: number, height: number) {
  const shape = new Shape()
  shape.moveTo(0, height / 2)
  shape.quadraticCurveTo(width * 0.55, height * 0.05, width, -height / 2)
  shape.lineTo(0.01, -height / 2)
  shape.closePath()
  const geo = new ShapeGeometry(shape, 8)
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
  const bands = 7
  for (let i = 0; i < bands; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#f6f3ef' : '#c9443c'
    ctx.fillRect(0, (i * 256) / bands, 64, 256 / bands + 1)
  }
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

function RigLine({ from, to }: { from: [number, number, number]; to: [number, number, number] }) {
  const dx = to[0] - from[0]
  const dy = to[1] - from[1]
  const dz = to[2] - from[2]
  const length = Math.hypot(dx, dy, dz)
  const mid: [number, number, number] = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2]
  return (
    <mesh position={mid} rotation={[Math.atan2(dz, Math.hypot(dx, dy)), 0, -Math.atan2(dx, dy)]}>
      <cylinderGeometry args={[0.0014, 0.0014, length, 4]} />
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
      <mesh position={[0.026, 0, 0]}>
        <planeGeometry args={[0.05, 0.02]} />
        <meshBasicMaterial color="#d23b34" side={DoubleSide} fog={false} />
      </mesh>
    </group>
  )
}

function Galleon({
  sails,
}: {
  sails: { rear: ShapeGeometry; mid: ShapeGeometry; top: ShapeGeometry; jib: ShapeGeometry }
}) {
  const hull = useMemo(() => createHullGeometry(), [])

  return (
    <group>
      <mesh geometry={hull}>
        <meshStandardMaterial color="#2c1a12" roughness={0.62} fog={false} />
      </mesh>
      <mesh position={[0.0, 0.205, 0]}>
        <boxGeometry args={[0.96, 0.018, 0.16]} />
        <meshStandardMaterial color="#4a3020" roughness={0.55} fog={false} />
      </mesh>
      <mesh position={[-0.48, 0.27, 0]}>
        <boxGeometry args={[0.2, 0.12, 0.15]} />
        <meshStandardMaterial color="#3a2418" roughness={0.55} fog={false} />
      </mesh>
      <mesh position={[0.52, 0.17, 0]} rotation={[0, 0, 0.18]}>
        <boxGeometry args={[0.18, 0.045, 0.11]} />
        <meshStandardMaterial color="#5c3a24" roughness={0.5} fog={false} />
      </mesh>
      <mesh position={[0.62, 0.2, 0]} rotation={[0, 0, -0.7]}>
        <cylinderGeometry args={[0.006, 0.01, 0.26, 6]} />
        <meshStandardMaterial color="#3a261b" roughness={0.5} fog={false} />
      </mesh>

      {(
        [
          [-0.24, 0.5],
          [0.02, 0.58],
          [0.26, 0.5],
        ] as const
      ).map(([x, h]) => (
        <mesh key={x} position={[x, 0.2 + h / 2, 0]}>
          <cylinderGeometry args={[0.006, 0.009, h, 6]} />
          <meshStandardMaterial color="#2f2118" roughness={0.48} fog={false} />
        </mesh>
      ))}

      <mesh position={[-0.24, 0.43, 0.03]}>
        <planeGeometry args={[0.3, 0.3]} />
        <meshBasicMaterial color="#b7b1a8" side={DoubleSide} fog={false} />
      </mesh>
      <mesh position={[0.02, 0.4, 0.03]}>
        <planeGeometry args={[0.32, 0.32]} />
        <meshBasicMaterial color="#c4beb4" side={DoubleSide} fog={false} />
      </mesh>
      <mesh position={[0.02, 0.64, 0.032]}>
        <planeGeometry args={[0.22, 0.17]} />
        <meshBasicMaterial color="#b3ada4" side={DoubleSide} fog={false} />
      </mesh>
      <mesh position={[0.26, 0.4, 0.03]}>
        <planeGeometry args={[0.3, 0.3]} />
        <meshBasicMaterial color="#beb8ae" side={DoubleSide} fog={false} />
      </mesh>
      <mesh position={[0.26, 0.62, 0.032]}>
        <planeGeometry args={[0.2, 0.16]} />
        <meshBasicMaterial color="#c9c3b9" side={DoubleSide} fog={false} />
      </mesh>
      <mesh position={[0.46, 0.36, 0.026]} rotation={[0, 0, -0.42]}>
        <planeGeometry args={[0.22, 0.24]} />
        <meshBasicMaterial color="#cdc7bd" side={DoubleSide} fog={false} />
      </mesh>
      <mesh position={[-0.42, 0.36, 0.026]} rotation={[0, 0, 0.5]}>
        <planeGeometry args={[0.18, 0.2]} />
        <meshBasicMaterial color="#aaa49b" side={DoubleSide} fog={false} />
      </mesh>

      <mesh position={[-0.24, 0.56, 0]}>
        <boxGeometry args={[0.3, 0.008, 0.012]} />
        <meshBasicMaterial color="#2a211a" fog={false} />
      </mesh>
      <mesh position={[0.02, 0.55, 0]}>
        <boxGeometry args={[0.32, 0.008, 0.012]} />
        <meshBasicMaterial color="#2a211a" fog={false} />
      </mesh>
      <mesh position={[0.02, 0.71, 0]}>
        <boxGeometry args={[0.22, 0.007, 0.01]} />
        <meshBasicMaterial color="#2a211a" fog={false} />
      </mesh>
      <mesh position={[0.26, 0.54, 0]}>
        <boxGeometry args={[0.3, 0.008, 0.012]} />
        <meshBasicMaterial color="#2a211a" fog={false} />
      </mesh>
      <mesh position={[0.26, 0.68, 0]}>
        <boxGeometry args={[0.2, 0.007, 0.01]} />
        <meshBasicMaterial color="#2a211a" fog={false} />
      </mesh>

      <RigLine from={[-0.24, 0.7, 0]} to={[0.74, 0.3, 0.012]} />
      <RigLine from={[-0.24, 0.62, 0]} to={[0.74, 0.29, 0]} />
      <RigLine from={[0.02, 0.78, 0]} to={[0.74, 0.3, -0.01]} />
      <RigLine from={[0.02, 0.7, 0]} to={[0.74, 0.285, 0.008]} />
      <RigLine from={[0.26, 0.7, 0]} to={[0.74, 0.3, 0]} />
      <RigLine from={[0.26, 0.6, 0]} to={[0.7, 0.27, -0.008]} />
      <RigLine from={[-0.24, 0.7, 0]} to={[-0.58, 0.28, 0.01]} />
      <RigLine from={[-0.24, 0.58, 0]} to={[-0.56, 0.26, -0.008]} />
      <RigLine from={[0.02, 0.78, 0]} to={[-0.24, 0.7, 0.015]} />
      <RigLine from={[0.02, 0.78, 0]} to={[0.26, 0.7, -0.015]} />
      <RigLine from={[-0.24, 0.7, 0.01]} to={[0.02, 0.78, 0.01]} />
      <RigLine from={[0.02, 0.78, -0.01]} to={[0.26, 0.7, -0.01]} />

      {([-0.24, 0.02, 0.26] as const).map((x) => (
        <group key={x}>
          <RigLine from={[x, 0.68, 0.045]} to={[x, 0.24, 0.07]} />
          <RigLine from={[x, 0.68, -0.045]} to={[x, 0.24, -0.07]} />
          <RigLine from={[x, 0.34, 0.062]} to={[x, 0.34, -0.062]} />
          <RigLine from={[x, 0.4, 0.058]} to={[x, 0.4, -0.058]} />
          <RigLine from={[x, 0.46, 0.054]} to={[x, 0.46, -0.054]} />
          <RigLine from={[x, 0.52, 0.05]} to={[x, 0.52, -0.05]} />
          <RigLine from={[x, 0.58, 0.046]} to={[x, 0.58, -0.046]} />
        </group>
      ))}

      <Flag position={[-0.24, 0.7, 0]} phase={0.3} />
      <Flag position={[0.02, 0.78, 0]} phase={1.2} />
      <Flag position={[0.26, 0.7, 0]} phase={2.1} />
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
  sails: { rear: ShapeGeometry; mid: ShapeGeometry; top: ShapeGeometry; jib: ShapeGeometry }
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
  const yaw = facing > 0 ? Math.PI / 2 : -Math.PI / 2

  useFrame(({ clock }) => {
    if (!ref.current) return
    const t = clock.elapsedTime
    const u = (t * speed + phase) % 1
    const z = zStart + (zEnd - zStart) * u
    const bob = Math.sin(t * 0.85 + phase * 4.0) * 0.007
    ref.current.position.set(x, SEA_Y + 0.016 + bob, z)
    ref.current.visible = z > zMin && z < zMax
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

  return (
    <group position={[22.4, SEA_Y - 0.02, -0.48]} scale={1.15}>
      <mesh position={[0.0, 0.06, 0.02]} scale={[1.15, 0.42, 1.35]}>
        <sphereGeometry args={[0.46, 16, 12]} />
        <meshBasicMaterial color="#8a8681" fog={false} />
      </mesh>
      <mesh position={[0.1, 0.05, 0.34]} scale={[0.78, 0.34, 0.7]}>
        <sphereGeometry args={[0.32, 12, 10]} />
        <meshBasicMaterial color="#7a7671" fog={false} />
      </mesh>
      <mesh position={[-0.08, 0.045, -0.32]} scale={[0.74, 0.32, 0.68]}>
        <sphereGeometry args={[0.3, 12, 10]} />
        <meshBasicMaterial color="#97928c" fog={false} />
      </mesh>
      <mesh position={[0.16, 0.08, -0.04]} scale={[0.48, 0.3, 0.42]}>
        <sphereGeometry args={[0.24, 10, 8]} />
        <meshBasicMaterial color="#847f7a" fog={false} />
      </mesh>
      <mesh position={[-0.12, 0.07, 0.12]} scale={[0.4, 0.26, 0.36]}>
        <sphereGeometry args={[0.22, 10, 8]} />
        <meshBasicMaterial color="#908b85" fog={false} />
      </mesh>
      <mesh position={[0, 0.16, 0]}>
        <cylinderGeometry args={[0.12, 0.16, 0.045, 12]} />
        <meshBasicMaterial color="#c7c1b9" fog={false} />
      </mesh>
      <mesh position={[0, 0.58, 0]}>
        <cylinderGeometry args={[0.058, 0.086, 0.96, 18]} />
        <meshStandardMaterial map={map} roughness={0.42} fog={false} />
      </mesh>
      <mesh position={[0, 1.09, 0]}>
        <cylinderGeometry args={[0.076, 0.076, 0.036, 12]} />
        <meshStandardMaterial color="#f0ece8" roughness={0.4} fog={false} />
      </mesh>
      <mesh position={[0, 1.17, 0]}>
        <cylinderGeometry args={[0.042, 0.054, 0.11, 12]} />
        <meshStandardMaterial color="#b43333" roughness={0.4} fog={false} />
      </mesh>
      <mesh position={[0, 1.27, 0]}>
        <coneGeometry args={[0.058, 0.09, 12]} />
        <meshStandardMaterial color="#8d2a2a" roughness={0.42} fog={false} />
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
      rear: squareSail(0.26, 0.28),
      mid: squareSail(0.28, 0.3),
      top: squareSail(0.2, 0.18),
      jib: triangleSail(0.24, 0.26),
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
        x={12.8}
        zStart={-5.4}
        zEnd={2.15}
        zMin={-4.55}
        zMax={1.35}
        scale={0.68}
        speed={0.024}
        phase={0.34}
      />
      <SailingShip
        sails={sails}
        x={9.85}
        zStart={1.95}
        zEnd={-5.15}
        zMin={-4.25}
        zMax={1.15}
        scale={0.9}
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
