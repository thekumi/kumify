<template>
    <Teleport to="body">
    <div v-if="show && !autoBiometric"
         class="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
         @click.self="$emit('cancel')">
        <div class="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6">
            <div class="flex items-center gap-3 mb-4">
                <div class="w-10 h-10 rounded-full bg-stone-100 flex items-center justify-center shrink-0">
                    <i class="ph ph-lock-simple text-stone-600 text-xl"></i>
                </div>
                <div>
                    <h2 class="font-semibold text-stone-800">Private content</h2>
                    <p class="text-xs text-stone-400">Enter your PIN to view private content</p>
                </div>
            </div>
            <p v-if="error"
               class="text-sm text-red-600 bg-red-50 rounded-xl px-3 py-2 mb-3">{{ error }}</p>
            <input ref="pinRef"
                   v-model="pin"
                   type="password"
                   inputmode="numeric"
                   placeholder="PIN"
                   autocomplete="current-password"
                   @keydown.enter="submit"
                   class="w-full px-3 py-2.5 rounded-xl border border-stone-200 focus:outline-none focus:ring-2 focus:ring-clay-400 text-stone-800 bg-stone-50 text-sm mb-3" />
            <div class="flex gap-2">
                <button type="button"
                        @click="$emit('cancel')"
                        class="flex-1 py-2.5 rounded-xl border border-stone-200 text-stone-600 text-sm font-medium hover:bg-stone-50 transition-colors">
                    Cancel
                </button>
                <button type="button"
                        @click="submit"
                        :disabled="busy || !pin"
                        class="flex-1 py-2.5 bg-clay-600 hover:bg-clay-700 disabled:opacity-60 text-white font-semibold rounded-xl transition-colors text-sm">
                    {{ busy ? 'Checking…' : 'Verify' }}
                </button>
            </div>
        </div>
    </div>
    </Teleport>
</template>
<script setup>
import { ref, watch, nextTick } from 'vue'
import { useBackHandler } from '@/lib/navigation'
import { useKeystoreStore } from '@/stores/keystore'

const props = defineProps({ show: { type: Boolean, default: false } })
const emit = defineEmits(['verified', 'cancel'])

const ks = useKeystoreStore()
const pin = ref('')
const error = ref('')
const busy = ref(false)
const autoBiometric = ref(false)
useBackHandler(() => props.show && !autoBiometric.value, () => emit('cancel'))
const pinRef = ref(null)

watch(() => props.show, async (val) => {
  if (!val) {
    pin.value = ''
    error.value = ''
    autoBiometric.value = false
    return
  }
  pin.value = ''
  error.value = ''

  const bio = window.Android?.isBiometricAvailable?.() && window.Android?.hasBiometricPin?.()
  if (bio) {
    autoBiometric.value = true
    try {
      const storedPin = await window.Android.requestPinBiometricAsync()
      if (await ks.verifyPin(storedPin)) { emit('verified'); return }
    } catch {}
    autoBiometric.value = false
  }

  nextTick(() => pinRef.value?.focus())
})

async function submit() {
  if (busy.value || !pin.value) return
  busy.value = true
  error.value = ''
  try {
    if (await ks.verifyPin(pin.value)) {
      pin.value = ''
      emit('verified')
    } else {
      error.value = 'Incorrect PIN.'
      nextTick(() => pinRef.value?.focus())
    }
  } finally {
    busy.value = false
  }
}
</script>
