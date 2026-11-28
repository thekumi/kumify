<template>
    <button type="button"
            @click="toggle"
            :title="modelValue ? 'Hide private items' : 'Show private items'"
            :aria-pressed="modelValue"
            :class="compact
              ? ['w-8 h-8 flex items-center justify-center rounded-full transition-colors', modelValue ? 'bg-amber-100 text-amber-700' : 'text-stone-400 hover:bg-stone-100 hover:text-stone-600']
              : ['flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg border transition-colors', modelValue ? 'border-amber-300 bg-amber-50 text-amber-700' : 'border-stone-200 text-stone-400 hover:text-stone-600']">
        <i :class="[modelValue ? 'ph ph-lock-simple-open' : 'ph ph-lock-simple', compact ? 'text-lg' : 'text-sm']"></i>
        <template v-if="!compact">{{ label }}</template>
    </button>
    <PrivateAuthModal :show="authPending" @verified="onVerified" @cancel="authPending = false" />
</template>
<script setup>
import { ref } from 'vue'
import PrivateAuthModal from '@/components/PrivateAuthModal.vue'
import { useKeystoreStore } from '@/stores/keystore'

// Reveal toggle for private content. Revealing asks for the lock PIN (or
// fingerprint on Android) when one is configured; hiding never does.
const props = defineProps({
  modelValue: { type: Boolean, default: false },
  label: { type: String, default: 'Private' },
  compact: { type: Boolean, default: false },
})
const emit = defineEmits(['update:modelValue'])

const ks = useKeystoreStore()
const authPending = ref(false)

function toggle() {
  if (props.modelValue) { emit('update:modelValue', false); return }
  if (!ks.lockConfigured) { emit('update:modelValue', true); return }
  authPending.value = true
}

function onVerified() {
  authPending.value = false
  emit('update:modelValue', true)
}
</script>
