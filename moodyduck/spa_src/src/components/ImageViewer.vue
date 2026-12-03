<template>
    <Teleport to="body">
    <div ref="root"
         class="fixed inset-0 z-50 overflow-hidden select-none viewer"
         :style="{ backgroundColor: `rgba(0, 0, 0, ${backdropOpacity})` }"
         role="dialog"
         aria-modal="true"
         aria-label="Image viewer"
         @pointerdown="onPointerDown"
         @pointermove="onPointerMove"
         @pointerup="onPointerUp"
         @pointercancel="onPointerCancel"
         @wheel.prevent="onWheel">
        <div v-for="slide in slides"
             :key="slide.index"
             class="absolute inset-0 flex items-center justify-center px-4 pt-16"
             :class="$slots.footer ? 'pb-28' : 'pb-16'"
             :style="slideStyle(slide.offset)">
            <img v-if="sources[slide.index]"
                 :data-current="slide.offset === 0 || null"
                 :src="sources[slide.index]"
                 alt=""
                 draggable="false"
                 class="max-w-full max-h-full object-contain rounded-lg"
                 :style="slide.offset === 0 ? imageStyle : null" />
            <div v-else
                 class="w-8 h-8 border-4 border-white/20 border-t-white/70 rounded-full animate-spin"></div>
        </div>
        <div class="absolute top-0 inset-x-0 flex items-center justify-between px-4 pt-4 pointer-events-none transition-opacity"
             :class="chromeHidden ? 'opacity-0' : 'opacity-100'">
            <span class="text-white/70 text-sm tabular-nums">
                <template v-if="sources.length > 1">{{ index + 1 }} / {{ sources.length }}</template>
            </span>
            <button type="button"
                    aria-label="Close"
                    @click="close"
                    class="pointer-events-auto w-9 h-9 bg-white/20 hover:bg-white/30 rounded-full flex items-center justify-center">
                <i class="ph ph-x text-white text-lg"></i>
            </button>
        </div>
        <template v-if="sources.length > 1">
            <button v-if="index > 0"
                    type="button"
                    aria-label="Previous image"
                    @click="go(-1)"
                    class="nav-arrow left-3">
                <i class="ph ph-caret-left text-white text-xl"></i>
            </button>
            <button v-if="index < sources.length - 1"
                    type="button"
                    aria-label="Next image"
                    @click="go(1)"
                    class="nav-arrow right-3">
                <i class="ph ph-caret-right text-white text-xl"></i>
            </button>
        </template>
        <div v-if="$slots.footer"
             class="absolute bottom-0 inset-x-0 flex flex-col items-center px-4 pb-6 pt-8 bg-gradient-to-t from-black/60 to-transparent transition-opacity"
             :class="chromeHidden ? 'opacity-0 pointer-events-none' : 'opacity-100'">
            <slot name="footer" :index="index" />
        </div>
    </div>
    </Teleport>
</template>
<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useBackHandler } from '@/lib/navigation'

const props = defineProps({
  // Image URLs in display order; null for one that is still loading.
  sources: { type: Array, required: true },
  index: { type: Number, required: true },
})
const emit = defineEmits(['update:index', 'close'])

useBackHandler(() => true, () => close())

const MAX_SCALE = 5
const DOUBLE_TAP_SCALE = 2.5
const DOUBLE_TAP_MS = 300
const MOVE_THRESHOLD_PX = 8
const SWIPE_DISTANCE_RATIO = 0.2
const SWIPE_VELOCITY = 0.5   // px per ms
const DISMISS_DISTANCE_PX = 120
const ANIMATION_MS = 250

const root = ref(null)

function currentImg() {
  return root.value?.querySelector('img[data-current]') ?? null
}

// Zoom and pan of the current image, as translate(tx, ty) scale(scale)
// around the image's own centre.
const scale = ref(1)
const tx = ref(0)
const ty = ref(0)
// Finger-following offsets: dragX slides between images, dragY pulls the
// current image down to dismiss.
const dragX = ref(0)
const dragY = ref(0)
const animating = ref(false)

const zoomed = computed(() => scale.value > 1.01)
const chromeHidden = computed(() => zoomed.value || dragY.value > 0)
const backdropOpacity = computed(() => 0.92 * (1 - Math.min(dragY.value / 400, 0.7)))

const slides = computed(() =>
  [-1, 0, 1]
    .map(offset => ({ offset, index: props.index + offset }))
    .filter(s => s.index >= 0 && s.index < props.sources.length)
)

const transition = computed(() => animating.value ? `transform ${ANIMATION_MS}ms ease-out` : 'none')

function slideStyle(offset) {
  const y = offset === 0 ? dragY.value : 0
  return {
    transform: `translate3d(calc(${offset * 100}% + ${dragX.value}px), ${y}px, 0)`,
    transition: transition.value,
  }
}

const imageStyle = computed(() => ({
  transform: `translate3d(${tx.value}px, ${ty.value}px, 0) scale(${scale.value})`,
  transition: transition.value,
  willChange: 'transform',
}))

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v))
}

function viewport() {
  return { w: root.value.clientWidth, h: root.value.clientHeight }
}

// Centre of the current image at zero pan, in viewport coordinates. Scaling
// happens around this point.
function imageCentre() {
  const r = currentImg().getBoundingClientRect()
  return { x: r.left + r.width / 2 - tx.value, y: r.top + r.height / 2 - ty.value }
}

// Pan offsets that keep a zoomed image covering the viewport where it can,
// and centred along any axis where it is smaller than the viewport.
function clampPan(s, x, y, centre) {
  const { w, h } = viewport()
  const img = currentImg()
  const iw = img.offsetWidth * s
  const ih = img.offsetHeight * s
  const cx = iw <= w ? 0 : clamp(x, w - centre.x - iw / 2, iw / 2 - centre.x)
  const cy = ih <= h ? 0 : clamp(y, h - centre.y - ih / 2, ih / 2 - centre.y)
  return { x: cx, y: cy }
}

// Scale to s while keeping the content under (px, py) in place.
function zoomAround(s, px, py, from = { scale: scale.value, tx: tx.value, ty: ty.value }, centre = imageCentre()) {
  const contentX = (px - centre.x - from.tx) / from.scale
  const contentY = (py - centre.y - from.ty) / from.scale
  return { scale: s, x: px - centre.x - contentX * s, y: py - centre.y - contentY * s }
}

function animate(apply, then) {
  animating.value = true
  apply()
  setTimeout(() => {
    animating.value = false
    then?.()
  }, ANIMATION_MS)
}

function resetZoom() {
  scale.value = 1
  tx.value = 0
  ty.value = 0
}

function settleZoom() {
  if (!currentImg()) return
  const centre = imageCentre()
  const s = clamp(scale.value, 1, MAX_SCALE)
  if (s <= 1.01) {
    animate(resetZoom)
    return
  }
  // Pull an over-pinched image back towards the scale limit around its centre.
  const sx = tx.value * (s / scale.value)
  const sy = ty.value * (s / scale.value)
  const pan = clampPan(s, sx, sy, centre)
  animate(() => { scale.value = s; tx.value = pan.x; ty.value = pan.y })
}

function go(direction) {
  const next = props.index + direction
  if (animating.value || next < 0 || next >= props.sources.length) return
  const { w } = viewport()
  animate(() => { dragX.value = -direction * w }, () => {
    dragX.value = 0
    resetZoom()
    emit('update:index', next)
  })
}

function close() {
  emit('close')
}

function dismiss() {
  const { h } = viewport()
  animate(() => { dragY.value = h }, close)
}

function snapBack() {
  animate(() => { dragX.value = 0; dragY.value = 0 })
}

function toggleZoom(x, y) {
  if (!currentImg()) return
  if (zoomed.value) {
    animate(resetZoom)
    return
  }
  const centre = imageCentre()
  const z = zoomAround(DOUBLE_TAP_SCALE, x, y, { scale: 1, tx: 0, ty: 0 }, centre)
  const pan = clampPan(z.scale, z.x, z.y, centre)
  animate(() => { scale.value = z.scale; tx.value = pan.x; ty.value = pan.y })
}

// Gesture tracking. Every active pointer is in `pointers`; `gesture` holds the
// state captured when the current gesture began.
const pointers = new Map()
let gesture = null
let lastTap = { time: 0, x: 0, y: 0 }

function startSingle(point, { tappable }) {
  gesture = {
    type: zoomed.value ? 'pan' : 'pending',
    tappable,
    onImage: tappable && !!point.onImage,
    x0: point.x,
    y0: point.y,
    tx0: tx.value,
    ty0: ty.value,
    t0: performance.now(),
    moved: false,
  }
}

function startPinch() {
  const [a, b] = [...pointers.values()]
  gesture = {
    type: 'pinch',
    dist0: Math.hypot(a.x - b.x, a.y - b.y),
    mid0: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    from: { scale: scale.value, tx: tx.value, ty: ty.value },
    centre: imageCentre(),
  }
}

function onPointerDown(e) {
  if (e.target.closest('button, a')) return
  if (e.pointerType === 'mouse' && e.button !== 0) return
  if (animating.value) return
  root.value.setPointerCapture(e.pointerId)
  const point = { x: e.clientX, y: e.clientY, onImage: e.target.tagName === 'IMG' }
  pointers.set(e.pointerId, point)
  if (pointers.size === 2 && currentImg()) {
    dragX.value = 0
    dragY.value = 0
    startPinch()
  } else if (pointers.size === 1) {
    startSingle(point, { tappable: true })
  }
}

function onPointerMove(e) {
  const point = pointers.get(e.pointerId)
  if (!point || !gesture) return
  point.x = e.clientX
  point.y = e.clientY

  if (gesture.type === 'pinch') {
    if (pointers.size < 2) return
    const [a, b] = [...pointers.values()]
    const dist = Math.hypot(a.x - b.x, a.y - b.y)
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    // A little give below 1x and above the limit; settleZoom() snaps back.
    const s = clamp(gesture.from.scale * dist / gesture.dist0, 0.8, MAX_SCALE * 1.2)
    const g = gesture
    const z = zoomAround(s, g.mid0.x, g.mid0.y, g.from, g.centre)
    scale.value = s
    tx.value = z.x + (mid.x - g.mid0.x)
    ty.value = z.y + (mid.y - g.mid0.y)
    return
  }

  const dx = point.x - gesture.x0
  const dy = point.y - gesture.y0
  if (!gesture.moved) {
    if (Math.hypot(dx, dy) < MOVE_THRESHOLD_PX) return
    gesture.moved = true
    if (gesture.type === 'pending') {
      if (Math.abs(dx) > Math.abs(dy)) gesture.type = props.sources.length > 1 ? 'swipe' : 'none'
      else gesture.type = dy > 0 ? 'dismiss' : 'none'
    }
  }

  if (gesture.type === 'pan' && currentImg()) {
    const centre = imageCentre()
    const want = { x: gesture.tx0 + dx, y: gesture.ty0 + dy }
    const bound = clampPan(scale.value, want.x, want.y, centre)
    // Rubber-band past the edges instead of stopping dead.
    tx.value = bound.x + (want.x - bound.x) * 0.3
    ty.value = bound.y + (want.y - bound.y) * 0.3
  } else if (gesture.type === 'swipe') {
    const atEdge = (dx > 0 && props.index === 0) || (dx < 0 && props.index === props.sources.length - 1)
    dragX.value = atEdge ? dx * 0.3 : dx
  } else if (gesture.type === 'dismiss') {
    dragY.value = Math.max(0, dy)
  }
}

function onPointerUp(e) {
  const point = pointers.get(e.pointerId)
  if (!point) return
  pointers.delete(e.pointerId)
  if (!gesture) return

  if (gesture.type === 'pinch') {
    if (pointers.size === 1) {
      // One finger lifted: carry on panning with the other, without a jump.
      startSingle([...pointers.values()][0], { tappable: false })
      gesture.type = 'pan'
    } else if (pointers.size === 0) {
      gesture = null
      settleZoom()
    }
    return
  }
  if (pointers.size > 0) return

  const g = gesture
  gesture = null
  const dx = point.x - g.x0
  const dy = point.y - g.y0
  const dt = Math.max(1, performance.now() - g.t0)

  if (!g.moved) {
    if (g.tappable) onTap(point, g.onImage)
    else settleZoom()
    return
  }
  if (g.type === 'pan') {
    settleZoom()
  } else if (g.type === 'swipe') {
    const { w } = viewport()
    const fling = Math.abs(dx) > w * SWIPE_DISTANCE_RATIO || Math.abs(dx / dt) > SWIPE_VELOCITY
    const direction = dx < 0 ? 1 : -1
    const target = props.index + direction
    if (fling && target >= 0 && target < props.sources.length) go(direction)
    else snapBack()
  } else if (g.type === 'dismiss') {
    if (dy > DISMISS_DISTANCE_PX || dy / dt > SWIPE_VELOCITY) dismiss()
    else snapBack()
  }
}

function onPointerCancel(e) {
  pointers.delete(e.pointerId)
  if (pointers.size > 0) return
  gesture = null
  snapBack()
  settleZoom()
}

function onTap(point, onImage) {
  if (!onImage) {
    close()
    return
  }
  const now = performance.now()
  const near = Math.hypot(point.x - lastTap.x, point.y - lastTap.y) < 30
  if (now - lastTap.time < DOUBLE_TAP_MS && near) {
    lastTap = { time: 0, x: 0, y: 0 }
    toggleZoom(point.x, point.y)
  } else {
    lastTap = { time: now, x: point.x, y: point.y }
  }
}

function onWheel(e) {
  if (!currentImg() || animating.value) return
  const s = clamp(scale.value * Math.exp(-e.deltaY * 0.0015), 1, MAX_SCALE)
  if (s <= 1.01) {
    resetZoom()
    return
  }
  const centre = imageCentre()
  const z = zoomAround(s, e.clientX, e.clientY, undefined, centre)
  const pan = clampPan(s, z.x, z.y, centre)
  scale.value = s
  tx.value = pan.x
  ty.value = pan.y
}

function onKeydown(e) {
  if (e.key === 'Escape') close()
  else if (e.key === 'ArrowLeft') go(-1)
  else if (e.key === 'ArrowRight') go(1)
}

watch(() => props.index, resetZoom)

let previousOverflow = ''
onMounted(() => {
  previousOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  window.addEventListener('keydown', onKeydown)
})
onUnmounted(() => {
  document.body.style.overflow = previousOverflow
  window.removeEventListener('keydown', onKeydown)
})
</script>
<style scoped>
.viewer {
  touch-action: none;
  -webkit-touch-callout: none;
}
.nav-arrow {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 9999px;
  background: rgb(255 255 255 / 0.2);
  display: none;
  align-items: center;
  justify-content: center;
}
.nav-arrow:hover {
  background: rgb(255 255 255 / 0.3);
}
/* Arrows only where there is a mouse; touch screens swipe. */
@media (hover: hover) and (pointer: fine) {
  .nav-arrow {
    display: flex;
  }
}
</style>
