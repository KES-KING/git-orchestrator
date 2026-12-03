import type { Commit } from '../src/history';

type Lane = { oid: string; color: number };
export type Edge = { from: number; to: number; color: number; boundary: boolean };
export interface GraphRow {
  lane: number;
  color: number;
  incoming: boolean;
  count: number;
  edges: Edge[];
}

// Lanes carry the next expected ancestor. Its first child supplies the color, even across pages.
export function graphLayout(
  rows: Pick<Commit, 'oid' | 'parents'>[],
  hasMore: boolean,
  filtered: boolean,
): GraphRow[] {
  const visible = new Set(rows.map((r) => r.oid));
  let lanes: Lane[] = [],
    colors = 0;
  return rows.map((row) => {
    const found = lanes.findIndex((l) => l.oid === row.oid);
    const lane = found < 0 ? lanes.length : found;
    if (found < 0) lanes.push({ oid: row.oid, color: colors++ });
    const current = lanes[lane];
    const next = lanes.filter((l) => l !== current);
    let insertion = lane;
    const edges: Edge[] = [];
    for (const [i, oid] of row.parents.entries()) {
      const boundary = !visible.has(oid) && (!hasMore || filtered);
      if (boundary) {
        edges.push({ from: lane, to: lane + i, color: current.color, boundary });
        continue;
      }
      let parent = next.find((l) => l.oid === oid);
      if (parent && i === 0 && current.color < parent.color) {
        // Keep the older primary lane when a side lane discovered the common ancestor first.
        next.splice(next.indexOf(parent), 1);
        next.splice(lane, 0, { oid, color: current.color });
      } else if (!parent) {
        parent = { oid, color: i === 0 ? current.color : colors++ };
        next.splice(insertion++, 0, parent);
      }
    }
    for (const [i, p] of row.parents.entries()) {
      const n = next.findIndex((l) => l.oid === p);
      if (n >= 0)
        edges.push({ from: lane, to: n, color: i === 0 ? current.color : next[n].color, boundary: false });
    }
    for (const [i, l] of lanes.entries()) {
      if (l !== current)
        edges.push({ from: i, to: next.findIndex((n) => n.oid === l.oid), color: l.color, boundary: false });
    }
    const count = Math.max(lanes.length, next.length, ...edges.map((e) => e.to + 1));
    lanes = next;
    return { lane, color: current.color, incoming: found >= 0, count, edges };
  });
}
