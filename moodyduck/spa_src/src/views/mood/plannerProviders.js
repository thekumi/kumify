import { registerTaskListProvider } from '@/planner/registry'
import { dbGetAll } from '@/lib/db'
import { decryptActivities, isPrivateHabit, statusActivityIds } from '@/lib/privacy'

// Private habits are never listed in the planner: it has no reveal control,
// and the list is meant to be glanceable.
registerTaskListProvider('habits', async (ks) => {
  const today = new Date().toISOString().slice(0, 10)
  const [rawHabits, rawActivities, rawCategories, rawStatuses] = await Promise.all([
    dbGetAll('habits'),
    dbGetAll('activities'),
    dbGetAll('activity_categories'),
    dbGetAll('statuses'),
  ])
  const [habits, activities, todaysStatuses] = await Promise.all([
    ks.decryptAll(rawHabits),
    decryptActivities(ks, rawActivities, rawCategories),
    ks.decryptAll(rawStatuses.filter(s => s.timestamp?.startsWith(today))),
  ])
  const activityMap = Object.fromEntries(activities.map(a => [a.id, a]))

  const activitiesToday = new Set()
  for (const s of todaysStatuses) {
    for (const id of statusActivityIds(s)) activitiesToday.add(id)
  }

  return habits
    .filter(h => !isPrivateHabit(h, activityMap))
    .map(h => ({
      id: `virtual:habit:${h.id}`,
      title: activityMap[Number(h.activity_id)]?.name || h.name || '(habit)',
      done: h.negative
        ? !activitiesToday.has(Number(h.activity_id))
        : activitiesToday.has(Number(h.activity_id)),
      due_date: today,
      virtual_key: 'habits',
      virtual: true,
    }))
})
