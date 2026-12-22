<template>
    <div class="relative rounded-2xl overflow-hidden border border-stone-100 bg-stone-50">
        <!-- Street map, only when the server has a tile server configured -->
        <div v-if="useTiles" ref="mapEl" class="gps-map-tiles"></div>
        <!-- Route only: drawn here, nothing is requested from anywhere -->
        <svg v-else-if="drawing"
             :viewBox="`0 0 ${drawing.w} ${drawing.h}`"
             class="block w-full"
             role="img"
             :aria-label="`Route with ${pointCount} points`">
            <polyline v-for="(line, i) in drawing.lines" :key="`l${i}`" :points="line" fill="none" stroke="#b8532e" stroke-width="4" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" />
            <circle v-for="(d, i) in drawing.dots" :key="`d${i}`" :cx="d.x" :cy="d.y" r="5" fill="#b8532e" />
            <circle :cx="drawing.start.x" :cy="drawing.start.y" r="9" fill="#36694c" stroke="white" stroke-width="3" />
            <circle :cx="drawing.end.x" :cy="drawing.end.y" r="9" fill="#9e4226" stroke="white" stroke-width="3" />
            <circle v-if="drawing.focus" :cx="drawing.focus.x" :cy="drawing.focus.y" r="12" fill="none" stroke="#1d4ed8" stroke-width="4" />
            <g v-if="drawing.scale" :transform="`translate(24 ${drawing.h - 20})`">
            <line x1="0" y1="0" :x2="drawing.scale.px" y2="0" stroke="#57534e" stroke-width="3" />
            <line x1="0" y1="-6" x2="0" y2="0" stroke="#57534e" stroke-width="3" />
            <line :x1="drawing.scale.px" y1="-6" :x2="drawing.scale.px" y2="0" stroke="#57534e" stroke-width="3" />
            <text x="0" y="-12" class="gps-map-scale">{{ drawing.scale.label }}</text>
            </g>
        </svg>
        <p v-else class="px-4 py-12 text-center text-sm text-stone-400">No positions for this day.</p>
    </div>
</template>
<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps({
  // Arrays of time-ordered points ({ lat, lon }), from segmentTrack()
  segments: { type: Array, default: () => [] },
  // { tile_url, tile_attribution, tile_max_zoom } from /api/gps/config/
  config: { type: Object, default: null },
  // A point to highlight, e.g. the one picked in the list
  focus: { type: Object, default: null },
})

const START = '#36694c'
const END = '#9e4226'
const LINE = '#b8532e'

const useTiles = computed(() => !!props.config?.tile_url)
const pointCount = computed(() => props.segments.reduce((n, s) => n + s.length, 0))

// Web Mercator, so shapes look the way they do on street maps
function project(p) {
  const x = (p.lon + 180) / 360
  const s = Math.sin((p.lat * Math.PI) / 180)
  const y = 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)
  return { x, y }
}

function niceDistance(m) {
  const steps = [1, 2, 5]
  let best = 1
  for (let p = 1; p <= 1e7; p *= 10) {
    for (const s of steps) if (s * p <= m) best = s * p
  }
  return best
}

const drawing = computed(() => {
  const all = props.segments.flat()
  if (!all.length) return null
  const W = 1000
  const PAD = 40
  const SCALE_STRIP = 60 // kept free at the bottom for the scale bar
  const pts = all.map(project)
  const minX = Math.min(...pts.map(p => p.x))
  const maxX = Math.max(...pts.map(p => p.x))
  const minY = Math.min(...pts.map(p => p.y))
  const maxY = Math.max(...pts.map(p => p.y))
  // Keep a minimum extent (about 300 m) so a stationary day is not one dot
  const minSpan = 300 / 40075016
  const spanX = Math.max(maxX - minX, minSpan)
  const spanY = Math.max(maxY - minY, minSpan)
  const H = Math.round(Math.min(Math.max(((W - 2 * PAD) * spanY) / spanX + 2 * PAD + SCALE_STRIP, 360), 900))
  const scale = Math.min((W - 2 * PAD) / spanX, (H - 2 * PAD - SCALE_STRIP) / spanY)
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  const toXY = p => {
    const q = project(p)
    return { x: W / 2 + (q.x - cx) * scale, y: (H - SCALE_STRIP) / 2 + (q.y - cy) * scale }
  }
  const lines = []
  const dots = []
  for (const seg of props.segments) {
    if (seg.length === 1) dots.push(toXY(seg[0]))
    else lines.push(seg.map(toXY).map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '))
  }

  // Metres per drawing unit at the middle latitude
  const midLat = all.reduce((n, p) => n + p.lat, 0) / all.length
  const metresPerUnit = (40075016 * Math.cos((midLat * Math.PI) / 180)) / scale
  const metres = niceDistance(metresPerUnit * 250)
  const scaleBar = metres
    ? { px: metres / metresPerUnit, label: metres >= 1000 ? `${metres / 1000} km` : `${metres} m` }
    : null

  return {
    w: W,
    h: H,
    lines,
    dots,
    start: toXY(all[0]),
    end: toXY(all[all.length - 1]),
    focus: props.focus ? toXY(props.focus) : null,
    scale: scaleBar,
  }
})

// Leaflet, loaded only when a tile server is configured
const mapEl = ref(null)
let L = null
let map = null
let layers = null
let focusLayer = null

async function ensureMap() {
  if (map || !mapEl.value) return
  L = (await import('leaflet')).default
  await import('leaflet/dist/leaflet.css')
  map = L.map(mapEl.value, { zoomControl: true })
  L.tileLayer(props.config.tile_url, {
    attribution: props.config.tile_attribution || '',
    maxZoom: props.config.tile_max_zoom || 19,
  }).addTo(map)
  layers = L.layerGroup().addTo(map)
}

async function drawTiles() {
  await nextTick()
  await ensureMap()
  if (!map) return
  layers.clearLayers()
  const all = props.segments.flat()
  for (const seg of props.segments) {
    const latlngs = seg.map(p => [p.lat, p.lon])
    if (seg.length === 1) L.circleMarker(latlngs[0], { radius: 4, color: LINE, fillOpacity: 1 }).addTo(layers)
    else L.polyline(latlngs, { color: LINE, weight: 4 }).addTo(layers)
  }
  if (all.length) {
    const first = all[0]
    const last = all[all.length - 1]
    L.circleMarker([first.lat, first.lon], { radius: 7, color: 'white', weight: 3, fillColor: START, fillOpacity: 1 }).addTo(layers)
    L.circleMarker([last.lat, last.lon], { radius: 7, color: 'white', weight: 3, fillColor: END, fillOpacity: 1 }).addTo(layers)
    map.fitBounds(L.latLngBounds(all.map(p => [p.lat, p.lon])), { padding: [24, 24], maxZoom: 17 })
  } else {
    map.setView([20, 0], 2)
  }
  drawFocus()
}

function drawFocus() {
  if (!map) return
  if (focusLayer) focusLayer.remove()
  focusLayer = null
  if (props.focus) {
    focusLayer = L.circleMarker([props.focus.lat, props.focus.lon], { radius: 10, color: '#1d4ed8', weight: 4, fill: false }).addTo(map)
    map.panTo([props.focus.lat, props.focus.lon])
  }
}

watch(() => [useTiles.value, props.segments], () => { if (useTiles.value) drawTiles() }, { immediate: true })
watch(() => props.focus, () => { if (useTiles.value) drawFocus() })

onBeforeUnmount(() => {
  if (map) map.remove()
  map = null
})
</script>
<style scoped>
.gps-map-tiles {
    height: 22rem;
}

.gps-map-scale {
    font-size: 32px;
    fill: #57534e;
    font-family: inherit;
}
</style>
