// Generates game/gym-240.json (Tiled isometric map) from tools/layout/measured.json.
// node tools/layout.mjs [--ascii]   — the JSON stays editable in Tiled afterwards.
import { readFileSync, writeFileSync } from 'node:fs'

const m = JSON.parse(readFileSync(new URL('./layout/measured.json', import.meta.url), 'utf8'))
const W = 30, H = 18, BACK = { w: 11, h: 6 }, TILE = 32
// The main hall is exactly 30 tiles wide; rows are snapped so the back-room wall lands on row 6.
const tx = x => x / (m.main.w / W)
const ty = y => y <= m.main.y ? y / (m.main.y / BACK.h) : BACK.h + (y - m.main.y) / (m.main.h / (H - BACK.h))
const floor = (x, y) => x >= 0 && y >= 0 && x < W && y < H && (y >= BACK.h || x < BACK.w)

// name, type, kind: station = player + NPC exercise spot, equipment = NPC use, scenery = solid only.
// front = side the user approaches from; stand 'out' = anchor tile in front of a shallow item (racks, bar).
const spec = {
  'Nostolava': { name: 'platform', type: 'equipment', kind: 'platform' },
  'ÄLÄ KULJE EDESTÄ': { name: 'strip', type: 'paint' },
  'Käsipainoteline 1': { name: 'dumbbells-1', type: 'station', kind: 'dumbbells', front: 's', stand: 'out' },
  'Käsipainoteline 2': { name: 'dumbbells-2', type: 'station', kind: 'dumbbells', front: 's', stand: 'out' },
  'Tasapenkki 1': { name: 'flatbench-1', type: 'station', kind: 'flatbench', front: 'w' },
  'Tasapenkki 2': { name: 'flatbench-2', type: 'station', kind: 'flatbench', front: 'e' },
  'Ristikkäistalja': { name: 'cable-cross', type: 'station', kind: 'crossover', front: 's' },
  'Kyykkyhäkki 1': { name: 'rack-1', type: 'station', kind: 'rack' },
  'Kyykkyhäkki 2': { name: 'rack-2', type: 'station', kind: 'rack', front: 'n' },
  'Kyykkyteline 1': { name: 'rack-3', type: 'station', kind: 'rack' },
  // Machines face the camera where the owner turned them (19 Dec): approached from the north walkway.
  'Ylätalja': { name: 'cable-high', type: 'station', kind: 'cable', front: 'n' },
  'Alatalja': { name: 'cable-low', type: 'station', kind: 'cable', front: 's' },
  'Ylävetolaite': { name: 'pulldown', type: 'station', kind: 'pulldown', front: 'n' },
  'Pystypunnerruslaite': { name: 'shoulderpress', type: 'station', kind: 'shoulderpress', front: 'n' },
  'Reidenojennuslaite': { name: 'extension-1', type: 'station', kind: 'extension', front: 'n' },
  'Hack-kyykkylaite': { name: 'press-hack', type: 'station', kind: 'hack', front: 's' },
  'Jalkaprässi': { name: 'press-1', type: 'station', kind: 'press', front: 's' },
  'Penkkipunnerrus 1': { name: 'bench-1', type: 'station', kind: 'bench' },
  'Penkkipunnerrus 2': { name: 'bench-2', type: 'station', kind: 'bench', front: 'n' },
  'Penkkipunnerrus 3': { name: 'bench-3', type: 'station', kind: 'bench', front: 'n' },
  'Penkkipunnerrus 4': { name: 'bench-4', type: 'station', kind: 'bench', front: 'n' },
  'Penkkipunnerrus 5': { name: 'bench-5', type: 'station', kind: 'bench', front: 'n' },
  'Vinopenkki': { name: 'bench-incline', type: 'station', kind: 'bench' },
  'Varustelaatikko': { name: 'box', type: 'scenery', kind: 'box' },
  'Kuntopyörä 1': { name: 'bike-1', type: 'station', kind: 'bike' },
  'Kuntopyörä 2': { name: 'bike-2', type: 'station', kind: 'bike' },
  'Cross-trainer 2': { name: 'elliptical-2', type: 'station', kind: 'elliptical' },
  'Cross-trainer 1': { name: 'elliptical-1', type: 'station', kind: 'elliptical' },
  'Juoksumatto': { name: 'treadmill', type: 'station', kind: 'treadmill' },
  'Soutulaite': { name: 'rower', type: 'station', kind: 'rower' },
  'Dippiteline': { name: 'dip', type: 'station', kind: 'dip' },
  'Leuanvetoteline': { name: 'pullup', type: 'station', kind: 'pullup' },
  'Lantionnostolaite': { name: 'hipthrust', type: 'station', kind: 'hipthrust', front: 'e' },
  'Puolapuut': { name: 'wallbars', type: 'station', kind: 'wallbars', front: 'e', stand: 'out' },
  'Vatsarutistuslaite': { name: 'abcrunch', type: 'station', kind: 'abcrunch' },
  'Vatsapenkki': { name: 'abbench', type: 'station', kind: 'abbench' },
  'Pohjelaite': { name: 'calf', type: 'station', kind: 'calf' },
}
// Owner rearrangement (19 Dec), in tiles [x, y, w, h]; overrides the PDF-derived box.
const moved = {
  // The platform reaches one tile closer to the squat stand; the equipment box is shorter, leaving a safe way to the squat stand (owner, 19 Dec).
  'Nostolava': [0, 6, 4, 12], 'ÄLÄ KULJE EDESTÄ': [4, 6, 2, 10], 'Varustelaatikko': [4, 16, 3, 2],
  // Hip thrust turned 90° (owner, 19 Dec): the bench runs north–south and the user lies on its east side.
  'Lantionnostolaite': [0, 2, 1, 2],
  'Kyykkyhäkki 2': [6, 10, 4, 2], 'Kyykkyteline 1': [6, 12, 2, 2],
  'Ylätalja': [11, 10, 2, 2], 'Ylävetolaite': [15, 10, 3, 2], 'Pystypunnerruslaite': [22, 10, 2, 2],
  'Alatalja': [11, 12, 2, 2], 'Reidenojennuslaite': [13, 12, 2, 1], 'Hack-kyykkylaite': [15, 12, 3, 2], 'Jalkaprässi': [19, 11, 3, 3],
  'Penkkipunnerrus 2': [12, 16, 2, 2], 'Penkkipunnerrus 3': [16, 16, 2, 2], 'Penkkipunnerrus 4': [20, 16, 2, 2], 'Penkkipunnerrus 5': [24, 16, 2, 2],
}
// Not in the PDF: the mirror wall behind the dumbbells (owner-approved). The protein bar was removed (owner, 19 Dec).
const extra = []

const box = it => {
  const x0 = Math.round(tx(it.x)), y0 = Math.round(ty(it.y))
  const x1 = Math.max(x0 + 1, Math.round(tx(it.x + it.w))), y1 = Math.max(y0 + 1, Math.round(ty(it.y + it.h)))
  return [x0, y0, x1 - x0, y1 - y0]
}
const items = [
  ...m.items.map(it => ({ label: it.label, ...spec[it.label], box: moved[it.label] ?? box(it) })),
  ...extra,
]
for (const it of items) if (!it.name) throw Error('No spec for ' + it.label)

const solid = new Set(), K = (x, y) => x + ',' + y
for (const it of items) if (it.type !== 'paint') {
  const [x, y, w, h] = it.box
  for (let i = x; i < x + w; i++) for (let j = y; j < y + h; j++) solid.add(K(i, j))
}
const open = (x, y) => floor(x, y) && !solid.has(K(x, y))
const sides = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] }
const edge = ([x, y, w, h], s) => {
  const cells = []
  if (s === 'n' || s === 's') for (let i = x; i < x + w; i++) cells.push([i, s === 'n' ? y : y + h - 1])
  else for (let j = y; j < y + h; j++) cells.push([s === 'w' ? x : x + w - 1, j])
  return cells
}
const anchors = []
function anchor(it) {
  const score = s => edge(it.box, s).filter(([x, y]) => open(x + sides[s][0], y + sides[s][1])).length
  const front = it.front ?? Object.keys(sides).sort((a, b) => score(b) - score(a))[0]
  const cells = edge(it.box, front).filter(([x, y]) => open(x + sides[front][0], y + sides[front][1]))
  if (!cells.length) throw Error(`${it.name}: no open tile on side ${front}`)
  let [x, y] = cells[Math.floor((cells.length - 1) / 2)]
  if (it.stand === 'out') { x += sides[front][0]; y += sides[front][1] }
  return { x, y, front, through: it.stand === 'out' || undefined }
}
for (const it of items) if (it.type === 'station' || it.type === 'equipment') {
  if (it.kind === 'platform') continue
  const a = anchor(it)
  Object.assign(it, { at: a })
  solid.delete(K(a.x, a.y)); anchors.push({ name: it.name, kind: it.kind, type: it.type, ...a })
}
// Three lifting lanes on the platform; each lane has its own danger segment of the painted strip.
const plat = items.find(i => i.kind === 'platform'), strip = items.find(i => i.name === 'strip')
const lanes = [8, 11, 14].map((y, i) => ({ name: `platform-${i + 1}`, kind: 'platform', type: 'station', x: plat.box[0] + plat.box[2] - 1, y, front: 'e' }))
for (const l of lanes) { solid.delete(K(l.x, l.y)); anchors.push(l) }
const hazards = lanes.map((l, i) => ({ name: `zone-${i + 1}`, lane: l.name, box: [strip.box[0], l.y - 1, strip.box[2], 3] }))
const opening = [Math.round(tx(m.annexOpening[0])), Math.round(tx(m.annexOpening[1]))]
const door = [Math.round(ty(m.door.y[0])), Math.round(ty(m.door.y[1]))]
const start = { x: W - 1, y: Math.floor((door[0] + door[1] - 1) / 2) }
const mirror = { box: [items.find(i => i.name === 'dumbbells-1').box[0], BACK.h, 14, 0] }
const mirrorSpot = { x: 19, y: 7 }
const areas = [
  { name: 'backroom', box: [0, 0, 11, 6] }, { name: 'lifting', box: [0, 6, 8, 12] },
  { name: 'weights', box: [8, 6, 17, 4] }, { name: 'machines', box: [8, 10, 15, 4] },
  { name: 'benches', box: [8, 14, 17, 4] }, { name: 'cardio', box: [23, 6, 7, 12] },
]
// The glass partition between the back room and the hall was removed (owner, 19 Dec): the rooms are open.
const blocked = () => false

// Connectivity: every anchor must be reachable from the door through open floor.
// Standing spots in front of shallow items stay walkable; anchors inside a machine footprint are goal-only.
const isAnchor = new Set(anchors.filter(a => !a.through).map(a => K(a.x, a.y)))
const seen = new Set([K(start.x, start.y)]), queue = [start]
while (queue.length) {
  const p = queue.shift()
  for (const [dx, dy] of Object.values(sides)) {
    const q = { x: p.x + dx, y: p.y + dy }
    if (seen.has(K(q.x, q.y)) || !floor(q.x, q.y) || blocked(p, q)) continue
    if (solid.has(K(q.x, q.y))) continue
    seen.add(K(q.x, q.y)); if (!isAnchor.has(K(q.x, q.y))) queue.push(q)
  }
}
const missing = anchors.filter(a => !seen.has(K(a.x, a.y)))
if (!seen.has(K(mirrorSpot.x, mirrorSpot.y))) missing.push({ name: 'mirror' })

if (process.argv.includes('--ascii')) {
  const glyph = new Map(anchors.map(a => [K(a.x, a.y), a.type === 'station' ? '@' : 'o']))
  const zone = new Set(hazards.flatMap(z => { const c = []; for (let i = 0; i < z.box[2]; i++) for (let j = 0; j < z.box[3]; j++) c.push(K(z.box[0] + i, z.box[1] + j)); return c }))
  let out = '    ' + [...Array(W).keys()].map(i => i % 10).join('') + '\n'
  for (let y = 0; y < H; y++) {
    let row = String(y).padStart(3) + ' '
    for (let x = 0; x < W; x++) {
      const k = K(x, y)
      row += !floor(x, y) ? ' ' : glyph.get(k) ?? (solid.has(k) ? '#' : k === K(start.x, start.y) ? 'S' : k === K(mirrorSpot.x, mirrorSpot.y) ? 'M' : zone.has(k) ? '!' : seen.has(k) ? '.' : '?')
    }
    out += row + '\n'
  }
  console.log(out + '@ station  o NPC equipment  # solid  ! danger zones  S spawn/door  M mirror spot  ? unreachable')
  for (const a of anchors) console.log(`${a.name.padEnd(14)} ${a.type.padEnd(9)} (${a.x},${a.y}) front ${a.front}`)
}
if (missing.length) { console.error('Unreachable:', missing.map(a => a.name).join(', ')); process.exit(1) }

// Tiled isometric object coordinates use tileheight units on both axes (see floor.ts).
let id = 1
const prop = o => Object.entries(o).filter(([, v]) => v !== undefined).map(([name, value]) =>
  ({ name, type: typeof value === 'number' ? (Number.isInteger(value) ? 'int' : 'float') : typeof value === 'boolean' ? 'bool' : 'string', value }))
const rect = (name, type, [x, y, w, h], props = {}) => ({ id: id++, name, type, x: x * TILE, y: y * TILE, width: w * TILE, height: h * TILE, rotation: 0, visible: true, properties: prop(props) })
const point = (name, type, { x, y }, props = {}) => ({ id: id++, name, type, point: true, x: x * TILE, y: y * TILE, rotation: 0, visible: true, properties: prop(props) })
const poly = (name, type, pts) => ({ id: id++, name, type, x: 0, y: 0, rotation: 0, visible: true, polyline: pts.map(([x, y]) => ({ x: x * TILE, y: y * TILE })) })
const objects = [
  { id: id++, name: 'room', type: 'room', x: 0, y: 0, rotation: 0, visible: true, polygon: [[0, 0], [BACK.w, 0], [BACK.w, BACK.h], [W, BACK.h], [W, H], [0, H]].map(([x, y]) => ({ x: x * TILE, y: y * TILE })) },
  poly('door', 'door', [[W, door[0]], [W, door[1]]]),
  point('start', 'spawn', start),
  ...items.filter(i => i.type !== 'paint').map(i => rect(i.name, i.type === 'scenery' ? 'scenery' : 'equipment', i.box, { kind: i.kind, label: i.label })),
  rect('strip', 'paint', strip.box, { label: strip.label }),
  rect('mirror', 'mirror', mirror.box), point('mirror', 'prop', mirrorSpot, { front: 'n' }),
  ...anchors.map(a => point(a.name, a.type === 'station' ? 'station' : 'use', a, { kind: a.kind, front: a.front, through: a.through })),
  ...hazards.map(z => rect(z.name, 'hazard', z.box, { lane: z.lane })),
  ...areas.map(a => rect(a.name, 'area', a.box)),
]
const map = {
  type: 'map', orientation: 'isometric', renderorder: 'right-down', version: '1.10', tiledversion: '1.11.0', infinite: false,
  tilewidth: 64, tileheight: TILE, width: W, height: H, tilesets: [], nextobjectid: id, nextlayerid: 2,
  properties: prop({ metresPerTile: +(m.main.w / W).toFixed(3), source: 'gym-layout.pdf via tools/layout.mjs' }),
  layers: [{ id: 1, type: 'objectgroup', name: 'Floor', opacity: 1, visible: true, x: 0, y: 0, draworder: 'topdown', objects }],
}
writeFileSync(new URL('../game/gym-240.json', import.meta.url), JSON.stringify(map, null, 1) + '\n')
console.log(`game/gym-240.json: ${objects.length} objects, ${anchors.filter(a => a.type === 'station').length} stations, ${anchors.filter(a => a.type === 'equipment').length} NPC spots`)
