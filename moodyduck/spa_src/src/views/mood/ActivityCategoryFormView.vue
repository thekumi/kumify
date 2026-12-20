<template>
    <div class="pb-nav">
        <TopBar :title="id ? 'Edit Category' : 'New Category'" :back="true" />
        <form @submit.prevent="save" class="px-4 py-4 space-y-3">
            <div class="bg-white rounded-2xl border border-stone-100 shadow-sm p-4 space-y-4">
                <div>
                    <label class="text-sm font-semibold text-stone-500 block mb-1.5">Name</label>
                    <input v-model="form.name"
                           type="text"
                           required
                           placeholder="e.g. Wellbeing"
                           class="w-full px-3 py-2.5 rounded-xl border border-stone-200 focus:outline-none focus:ring-2 focus:ring-clay-400 text-stone-800 bg-stone-50 text-sm" />
                </div>
                <div>
                    <label class="text-sm font-semibold text-stone-500 block mb-1.5">Icon</label>
                    <IconPicker v-model="form.icon" fallback="ph ph-tag" :color="form.color" />
                </div>
                <div>
                    <label class="text-sm font-semibold text-stone-500 block mb-1.5">Color</label>
                    <div class="flex items-center gap-3">
                        <input v-model="form.color"
                               type="color"
                               class="w-10 h-10 rounded-xl border border-stone-200 cursor-pointer p-0.5 bg-stone-50" />
                        <span class="text-sm text-stone-500 font-mono">{{ form.color }}</span>
                    </div>
                </div>
                <div class="flex items-center justify-between pt-1">
                    <div>
                        <p class="text-sm font-semibold text-stone-700">Private</p>
                        <p class="text-xs text-stone-400 mt-0.5">All activities in this category are hidden until you unlock private items</p>
                    </div>
                    <button type="button"
                            role="switch"
                            :aria-checked="form.private"
                            @click="form.private = !form.private"
                            class="relative w-10 h-5 rounded-full transition-colors shrink-0 disabled:opacity-60"
                            :class="form.private ? 'bg-amber-500' : 'bg-stone-200'">
                        <span class="absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform"
                              :class="form.private ? 'translate-x-5' : 'translate-x-0'"></span>
                    </button>
                </div>
            </div>
            <p v-if="error"
               class="text-sm text-red-600 bg-red-50 rounded-xl px-4 py-3">{{ error }}</p>
            <button type="submit"
                    :disabled="saving"
                    class="w-full py-3.5 bg-clay-600 hover:bg-clay-700 disabled:opacity-60 text-white font-semibold rounded-xl transition-colors">
                {{ saving ? 'Saving…' : (id ? 'Save changes' : 'Create category') }}
            </button>
            <button v-if="id"
                    type="button"
                    @click="remove"
                    class="w-full py-3 rounded-xl border border-red-100 bg-red-50 text-red-600 text-sm font-medium hover:bg-red-100 transition-colors">
                Delete category
            </button>
        </form>
        <BottomNav />
    </div>
</template>
<script setup>
import { ref, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import { leave } from '@/lib/navigation'
import TopBar from '@/components/TopBar.vue'
import BottomNav from '@/components/BottomNav.vue'
import IconPicker from '@/components/IconPicker.vue'
import { useKeystoreStore } from '@/stores/keystore'
import { createOrQueue, saveEncryptedOrQueue, deleteOrQueue } from '@/lib/offlineMutation'
import { dbGetAll } from '@/lib/db'
import { isMarked } from '@/lib/privacy'

const ks = useKeystoreStore()
const route = useRoute()
const id = route.params.id
const form = ref({ name: '', icon: 'ph ph-tag', color: '#488460', private: false })
const saving = ref(false)
const error = ref('')
let rawCategory = null

async function fillForm(cat) {
  const c = await ks.decrypt(cat)
  form.value = { name: c.name ?? '', icon: c.icon ?? 'ph ph-tag', color: c.color ?? '#488460', private: isMarked(c.private) }
}

watch(() => ks.dataKey, async (key) => { if (key && rawCategory) await fillForm(rawCategory) })

async function save() {
  saving.value = true; error.value = ''
  try {
    if (id) {
      await saveEncryptedOrQueue('/activity-categories/', id, form.value, ['name', 'icon', 'color', 'private'], rawCategory, ks, 'activity_categories')
    } else {
      const toEncrypt = { name: form.value.name, icon: form.value.icon || 'ph ph-tag' }
      if (form.value.color) toEncrypt.color = form.value.color
      if (form.value.private) toEncrypt.private = true
      await createOrQueue('/activity-categories/', { encrypted_payload: await ks.encryptPayload(toEncrypt) }, 'activity_categories')
    }
    leave('/mood/settings/activities/categories')
  } catch { error.value = 'Could not save.' }
  finally { saving.value = false }
}

async function remove() {
  if (!confirm('Delete this category? Activities in it will become uncategorized.')) return
  await deleteOrQueue('/activity-categories/', id, 'activity_categories')
  leave('/mood/settings/activities/categories')
}

onMounted(async () => {
  if (id) {
    rawCategory = await dbGetAll('activity_categories').then(all => all.find(c => String(c.id) === String(id)) ?? null)
    if (rawCategory) await fillForm(rawCategory)
  }
})
</script>
