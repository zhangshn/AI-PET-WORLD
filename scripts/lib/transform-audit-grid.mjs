export function transformAuditGrid(source, width, height, transform) {
  const output = new Uint8Array(source.length)
  const flipX = transform === "horizontal_mirror" || transform === "rotate_180"
  const flipY = transform === "vertical_mirror" || transform === "rotate_180"
  for (let y = 0; y < height; y += 1) {
    const sourceRow = (flipY ? height - 1 - y : y) * width
    for (let x = 0; x < width; x += 1) {
      const sourceX = flipX ? width - 1 - x : x
      output[y * width + x] = source[sourceRow + sourceX]
    }
  }
  return output
}
