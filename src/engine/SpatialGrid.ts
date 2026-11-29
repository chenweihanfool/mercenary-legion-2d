import { BattleUnit } from './BattleTypes';

/**
 * Uniform spatial hash grid for O(N) unit separation and local range queries.
 * Designed to scale smoothly from 60v60 up to 500v500 (1,000+ concurrent units).
 */
export class SpatialGrid {
  private readonly cellSize: number;
  private readonly cols: number;
  private readonly rows: number;
  private readonly buckets: BattleUnit[][];
  private readonly activeCells: number[] = [];

  constructor(worldWidth: number, worldHeight: number, cellSize = 64) {
    this.cellSize = cellSize;
    this.cols = Math.max(1, Math.ceil(worldWidth / cellSize));
    this.rows = Math.max(1, Math.ceil(worldHeight / cellSize));
    const total = this.cols * this.rows;
    this.buckets = new Array<BattleUnit[]>(total);
    for (let i = 0; i < total; i++) {
      this.buckets[i] = [];
    }
  }

  clear() {
    for (let i = 0; i < this.activeCells.length; i++) {
      this.buckets[this.activeCells[i]].length = 0;
    }
    this.activeCells.length = 0;
  }

  insert(u: BattleUnit) {
    const cx = Math.max(0, Math.min(this.cols - 1, Math.floor(u.x / this.cellSize)));
    const cy = Math.max(0, Math.min(this.rows - 1, Math.floor(u.y / this.cellSize)));
    const idx = cy * this.cols + cx;
    const bucket = this.buckets[idx];
    if (bucket.length === 0) {
      this.activeCells.push(idx);
    }
    bucket.push(u);
  }

  /**
   * Calls visitor(other) for every unit in the neighborhood covering radius around (x, y).
   */
  queryRadius(x: number, y: number, radius: number, visitor: (u: BattleUnit) => void) {
    const minCx = Math.max(0, Math.floor((x - radius) / this.cellSize));
    const maxCx = Math.min(this.cols - 1, Math.floor((x + radius) / this.cellSize));
    const minCy = Math.max(0, Math.floor((y - radius) / this.cellSize));
    const maxCy = Math.min(this.rows - 1, Math.floor((y + radius) / this.cellSize));

    for (let cy = minCy; cy <= maxCy; cy++) {
      const rowOffset = cy * this.cols;
      for (let cx = minCx; cx <= maxCx; cx++) {
        const bucket = this.buckets[rowOffset + cx];
        for (let i = 0; i < bucket.length; i++) {
          visitor(bucket[i]);
        }
      }
    }
  }
}
