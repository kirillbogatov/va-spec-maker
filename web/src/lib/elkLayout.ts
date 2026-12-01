import type { ELK as ElkApi } from 'elkjs/lib/elk-api';

export interface LayoutNodeIn { id: string; width: number; height: number; order?: number }
export interface LayoutEdgeIn { id: string; source: string; target: string; label: { width: number; height: number } | null }
export interface Pt { x: number; y: number }
export interface LayoutResult {
  nodes: Map<string, Pt>;
  layers: Map<string, number>;
  /**
   * Линия перехода в координатах схемы: ломаные только из горизонтальных и вертикальных отрезков.
   * С карточкой — два участка (до карточки и от неё); сама карточка лежит между ними.
   */
  edges: Map<string, { segments: Pt[][]; label: (Pt & { width: number; height: number }) | null }>;
}

// ELK весит около мегабайта: загружаем его при первой раскладке, а не вместе с экраном сценариев.
let elkInstance: Promise<ElkApi> | undefined;
const loadElk = (): Promise<ElkApi> => (elkInstance ??= import('elkjs/lib/elk.bundled.js').then(({ default: ELK }) => new ELK()));

/** Убирает точки, лежащие на одной прямой, и нулевые отрезки. */
export function simplify(points: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of points) {
    const last = out.at(-1);
    if (last && last.x === p.x && last.y === p.y) continue;
    out.push(p);
  }
  return out.filter((p, i) => {
    const a = out[i - 1];
    const b = out[i + 1];
    if (!a || !b) return true;
    return !((a.x === p.x && p.x === b.x) || (a.y === p.y && p.y === b.y));
  });
}

/**
 * Слоистая раскладка слева направо с ортогональной маршрутизацией рёбер (ELK).
 * Карточка перехода — полноценный узел между состояниями (источник → карточка → цель):
 * карточки не могут перекрываться, а рёбра из одного состояния ELK сливает в общий ствол
 * (mergeEdges), так что из узла выходит одна линия, а не веер.
 */
export async function layoutStateGraph(nodes: LayoutNodeIn[], edges: LayoutEdgeIn[]): Promise<LayoutResult> {
  const manualOrder = nodes.some((n) => n.order !== undefined);
  const orderedNodes = [...nodes].sort((a, b) => (a.order ?? nodes.indexOf(a)) - (b.order ?? nodes.indexOf(b)));
  const rank = new Map(orderedNodes.map((n, i) => [n.id, i]));
  const orderedEdges = manualOrder ? [...edges].sort((a, b) => (rank.get(a.target) ?? 0) - (rank.get(b.target) ?? 0)) : edges;
  const cardId = (id: string) => `card:${id}`;
  const children = [
    ...orderedNodes.map((n) => ({ id: n.id, width: n.width, height: n.height })),
    ...orderedEdges.filter((e) => e.label).map((e) => ({ id: cardId(e.id), width: e.label!.width, height: e.label!.height })),
  ];
  const elkEdges = edges.flatMap((e) =>
    e.label
      ? [
          { id: `${e.id}#a`, sources: [e.source], targets: [cardId(e.id)] },
          { id: `${e.id}#b`, sources: [cardId(e.id)], targets: [e.target] },
        ]
      : [{ id: e.id, sources: [e.source], targets: [e.target] }],
  );
  const graph = await (await loadElk()).layout({
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'RIGHT',
      ...(manualOrder ? { 'elk.layered.crossingMinimization.forceNodeModelOrder': 'true' } : {}),
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.layered.mergeEdges': 'true',
      'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
      'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP',
      'elk.layered.spacing.nodeNodeBetweenLayers': '44',
      'elk.layered.spacing.edgeNodeBetweenLayers': '16',
      'elk.layered.spacing.edgeEdgeBetweenLayers': '14',
      'elk.spacing.nodeNode': '20',
      'elk.spacing.edgeEdge': '14',
      'elk.spacing.edgeNode': '16',
      'elk.padding': '[top=20,left=20,bottom=20,right=20]',
    },
    children,
    edges: elkEdges,
  });

  const result: LayoutResult = { nodes: new Map(), layers: new Map(), edges: new Map() };
  const boxes = new Map<string, Pt>();
  for (const n of graph.children ?? []) {
    boxes.set(n.id, { x: n.x ?? 0, y: n.y ?? 0 });
  }
  // ELK выравнивает разные по ширине блоки внутри слоя; их горизонтальные интервалы пересекаются.
  let layer = -1;
  let right = -Infinity;
  for (const n of [...(graph.children ?? [])].sort((a, b) => (a.x ?? 0) - (b.x ?? 0))) {
    const x = n.x ?? 0;
    if (x >= right - 0.01) layer++;
    result.layers.set(n.id, layer);
    right = Math.max(right, x + (n.width ?? 0));
  }
  for (const n of nodes) result.nodes.set(n.id, boxes.get(n.id) ?? { x: 0, y: 0 });

  const route = new Map<string, Pt[]>();
  for (const e of graph.edges ?? []) {
    const section = (e as { sections?: { startPoint: Pt; bendPoints?: Pt[]; endPoint: Pt }[] }).sections?.[0];
    if (!section) continue;
    // Округление нужно, чтобы соседние точки одного отрезка не расходились в последнем знаке.
    route.set(e.id, simplify([section.startPoint, ...(section.bendPoints ?? []), section.endPoint].map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }))));
  }
  for (const e of edges) {
    if (!e.label) {
      const points = route.get(e.id);
      if (points) result.edges.set(e.id, { segments: [points], label: null });
      continue;
    }
    const pos = boxes.get(cardId(e.id));
    const a = route.get(`${e.id}#a`);
    const b = route.get(`${e.id}#b`);
    if (!pos || !a || !b) continue;
    result.edges.set(e.id, { segments: [a, b], label: { x: pos.x, y: pos.y, width: e.label.width, height: e.label.height } });
  }
  return result;
}

/** Путь SVG по ломаной. */
export const polylinePath = (segments: Pt[][]) => segments.map((pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' ')).join(' ');
