export function Lights() {
  return (
    <>
      {/* Cool periwinkle fill — sunlight from the right window stays the key light */}
      <ambientLight intensity={0.88} color="#f2eef8" />
      <directionalLight intensity={0.1} position={[-3, 5.5, 2]} color="#ddd6e8" />
      <pointLight intensity={0.08} position={[-1, 2.4, -0.8]} color="#f4eef8" distance={9} />
    </>
  )
}
