import type { TileCoord } from '../types';

/**
 * BFS pathfinding on a walkability grid.
 * Finds the shortest path from start to end using 4-directional movement.
 */

interface BFSNode {
  col: number;
  row: number;
  parent: BFSNode | null;
}

const DIRECTIONS: readonly TileCoord[] = [
  { col: 0, row: -1 }, // up
  { col: 0, row: 1 },  // down
  { col: -1, row: 0 }, // left
  { col: 1, row: 0 },  // right
];

/**
 * Find shortest path between two tile coordinates using BFS.
 *
 * @param start - Starting tile position
 * @param end - Target tile position
 * @param walkabilityGrid - 2D boolean array; true = walkable (row-major: grid[row][col])
 * @param gridWidth - Number of columns in the grid
 * @param gridHeight - Number of rows in the grid
 * @returns Array of TileCoords forming the path (including start and end), or empty if no path
 */
export function findPath(
  start: TileCoord,
  end: TileCoord,
  walkabilityGrid: boolean[][],
  gridWidth: number,
  gridHeight: number,
): TileCoord[] {
  // Edge case: already at destination
  if (start.col === end.col && start.row === end.row) {
    return [{ col: start.col, row: start.row }];
  }

  // Edge case: start or end out of bounds
  if (
    start.col < 0 || start.col >= gridWidth ||
    start.row < 0 || start.row >= gridHeight ||
    end.col < 0 || end.col >= gridWidth ||
    end.row < 0 || end.row >= gridHeight
  ) {
    return [];
  }

  // Edge case: end tile is not walkable
  if (!walkabilityGrid[end.row]?.[end.col]) {
    return [];
  }

  // Edge case: start tile is not walkable (shouldn't happen, but handle gracefully)
  if (!walkabilityGrid[start.row]?.[start.col]) {
    return [];
  }

  const visited = new Set<string>();
  const queue: BFSNode[] = [];

  const key = (c: number, r: number) => `${c},${r}`;

  const startNode: BFSNode = { col: start.col, row: start.row, parent: null };
  queue.push(startNode);
  visited.add(key(start.col, start.row));

  let head = 0;

  while (head < queue.length) {
    const current = queue[head++];

    // Found the target — reconstruct path
    if (current.col === end.col && current.row === end.row) {
      const path: TileCoord[] = [];
      let node: BFSNode | null = current;
      while (node !== null) {
        path.push({ col: node.col, row: node.row });
        node = node.parent;
      }
      path.reverse();
      return path;
    }

    for (const dir of DIRECTIONS) {
      const nc = current.col + dir.col;
      const nr = current.row + dir.row;

      if (nc < 0 || nc >= gridWidth || nr < 0 || nr >= gridHeight) continue;

      const k = key(nc, nr);
      if (visited.has(k)) continue;

      if (!walkabilityGrid[nr]?.[nc]) continue;

      visited.add(k);
      queue.push({ col: nc, row: nr, parent: current });
    }
  }

  // No path found
  return [];
}

/**
 * Find a path that accounts for room offsets within the office layout.
 * Converts global tile coords to local room coords for grid lookup.
 *
 * @param start - Global tile position
 * @param end - Global tile position
 * @param rooms - Array of rooms with offset, dimensions, and walkability grids
 * @returns Path in global coordinates, or empty if no path
 */
export function findPathGlobal(
  start: TileCoord,
  end: TileCoord,
  rooms: Array<{
    offsetCol: number;
    offsetRow: number;
    widthTiles: number;
    heightTiles: number;
    walkabilityGrid: boolean[][];
  }>,
  totalCols: number,
  totalRows: number,
): TileCoord[] {
  // Build a composite walkability grid for the whole office
  const globalGrid: boolean[][] = Array.from({ length: totalRows }, () =>
    Array.from({ length: totalCols }, () => false),
  );

  for (const room of rooms) {
    for (let r = 0; r < room.heightTiles; r++) {
      for (let c = 0; c < room.widthTiles; c++) {
        const globalRow = room.offsetRow + r;
        const globalCol = room.offsetCol + c;
        if (
          globalRow >= 0 && globalRow < totalRows &&
          globalCol >= 0 && globalCol < totalCols
        ) {
          globalGrid[globalRow][globalCol] = room.walkabilityGrid[r]?.[c] ?? false;
        }
      }
    }
  }

  return findPath(start, end, globalGrid, totalCols, totalRows);
}
