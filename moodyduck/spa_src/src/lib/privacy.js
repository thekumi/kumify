// Privacy flags live inside encrypted_payload as `private: true`, so the
// server never learns which records are private. All helpers here take
// decrypted records.

// Whether a decrypted flag is set. Older payloads stored `false` as the string
// "false", which is truthy, so only true and "true" count.
export function isMarked(value) {
  return value === true || value === 'true'
}

export function isPrivateCategory(category) {
  return isMarked(category?.private)
}

// True for activities marked private themselves or sitting in a private
// category. The category part relies on withCategoryPrivacy() having been
// applied, which decryptActivities() does.
export function isPrivateActivity(activity) {
  return isMarked(activity?.private) || !!activity?.category_private
}

// Copies of the activities with `category_private: true` when their category
// is private. The flag is derived for display only and never saved.
export function withCategoryPrivacy(activities, categories) {
  const hidden = new Set(categories.filter(isPrivateCategory).map(c => c.id))
  if (!hidden.size) return activities
  return activities.map(a => (hidden.has(a.category) ? { ...a, category_private: true } : a))
}

export async function decryptActivities(ks, rawActivities, rawCategories) {
  const [activities, categories] = await Promise.all([
    ks.decryptAll(rawActivities),
    ks.decryptAll(rawCategories),
  ])
  return withCategoryPrivacy(activities, categories)
}

// A habit is private if it is marked so itself or tracks a private activity.
export function isPrivateHabit(habit, activityMap) {
  return isMarked(habit?.private) || isPrivateActivity(activityMap?.[Number(habit?.activity_id)])
}

export function privateActivityIds(activities) {
  return new Set(activities.filter(isPrivateActivity).map(a => a.id))
}

export function parseActivityIds(val) {
  if (val == null) return []
  if (Array.isArray(val)) return val.map(Number)
  try { return JSON.parse(val).map(Number) } catch { return [] }
}

// Activity ids referenced by a decrypted status, from the encrypted payload
// or, for legacy plaintext statuses, the server-side relation.
export function statusActivityIds(status) {
  return status.activity_ids != null
    ? parseActivityIds(status.activity_ids)
    : (status.activities ?? []).map(a => Number(a.id))
}
