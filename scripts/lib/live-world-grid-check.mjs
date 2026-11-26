export function assert(condition, message) {
  if (!condition) throw new Error(message);
}

export function assertGrid(grid, width, height, label) {
  assert(Array.isArray(grid), `${label} must be an array`);
  assert(grid.length === height, `${label} height must be ${height}`);
  for (const [y, row] of grid.entries()) {
    assert(Array.isArray(row), `${label}[${y}] must be an array`);
    assert(row.length === width, `${label}[${y}] width must be ${width}`);
  }
}
