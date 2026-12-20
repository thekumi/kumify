// What a backup covers, in dependency order: every type is imported after the
// types it references, so their new ids are known by then.
//
// Each exported record is { id, identity, plain, secret }:
//   plain  — the server-side fields as the API returned them
//   secret — the decrypted encrypted_payload (null if the record had none)
// On import, build(rec, ref) returns the request body for creating it again,
// where ref(type, oldId) translates an id from the backup into this account
// (undefined when the referenced record was not imported).

const SKIP_PLAIN = ['id', 'encrypted_payload', 'updated_at', 'user']

function basePlain(plain, extraSkip = []) {
  const out = { ...plain }
  for (const k of [...SKIP_PLAIN, ...extraSkip]) delete out[k]
  return out
}

function mapList(ids, type, ref) {
  return (ids ?? []).map(id => ref(type, id)).filter(id => id !== undefined)
}

function parseIdList(val) {
  if (val == null) return []
  if (Array.isArray(val)) return val
  try { return JSON.parse(val) } catch { return [] }
}

export const TYPES = [
  { type: 'activity_categories', path: '/activity-categories/' },
  {
    type: 'activities',
    path: '/activities/?include_hidden=true',
    createPath: '/activities/',
    build: (rec, ref) => ({ plain: { ...basePlain(rec.plain), category: ref('activity_categories', rec.plain.category) ?? null } }),
  },
  { type: 'moods', path: '/moods/' },
  { type: 'properties', path: '/properties/' },
  { type: 'letters', path: '/letters/' },
  {
    type: 'habits',
    path: '/habits/',
    build: (rec, ref) => ({
      plain: basePlain(rec.plain),
      secret: rec.secret && { ...rec.secret, activity_id: ref('activities', rec.secret.activity_id) ?? null },
    }),
  },
  { type: 'health_parameters', path: '/health/parameters/' },
  {
    type: 'health_logs',
    path: '/health/logs/',
    // Records are nested; each carries its own encrypted payload.
    nested: { key: 'records', paramType: 'health_parameters' },
    build: async (rec, ref, encrypt) => {
      const records = []
      for (const r of rec.records ?? []) {
        const parameter = ref('health_parameters', r.parameter_id)
        if (parameter === undefined) continue
        records.push({
          parameter,
          value: r.value ?? null,
          encrypted_payload: r.secret ? await encrypt(r.secret) : null,
        })
      }
      return { plain: { ...basePlain(rec.plain, ['records']), records } }
    },
  },
  { type: 'medications', path: '/health/medications/' },
  { type: 'vaccinations', path: '/health/vaccinations/' },
  { type: 'people', path: '/friends/' },
  // Dream themes are stored in plaintext and matched by name.
  { type: 'dream_themes', path: '/dream-themes/', plaintextOnly: true, matchBy: 'name' },
  {
    type: 'dreams',
    path: '/dreams/',
    media: { upload: 'dream' },
    build: (rec, ref) => ({
      plain: {
        ...basePlain(rec.plain, ['attachments', 'themes']),
        mood: ref('moods', rec.plain.mood) ?? null,
        theme_ids: mapList((rec.plain.themes ?? []).map(t => t.id), 'dream_themes', ref),
      },
    }),
  },
  {
    type: 'cbt_records',
    path: '/cbt/records/',
    // Legacy plaintext emotion rows are shared lookup rows; they are not
    // carried over (the SPA keeps emotions in the encrypted payload).
    build: rec => ({ plain: basePlain(rec.plain, ['emotions', 'emotions_now']) }),
  },
  {
    type: 'statuses',
    path: '/statuses/',
    media: { upload: 'status' },
    build: (rec, ref) => {
      const plain = basePlain(rec.plain, ['attachments', 'activities'])
      plain.mood = ref('moods', rec.plain.mood) ?? null
      plain.activity_ids = mapList((rec.plain.activities ?? []).map(a => a.id), 'activities', ref)
      let secret = rec.secret
      if (secret) {
        secret = { ...secret }
        if (secret.mood_id != null) {
          const moodId = ref('moods', secret.mood_id)
          if (moodId === undefined) delete secret.mood_id
          else secret.mood_id = moodId
        }
        if (secret.activity_ids != null) {
          secret.activity_ids = JSON.stringify(mapList(parseIdList(secret.activity_ids), 'activities', ref))
        }
        if (secret.properties && typeof secret.properties === 'object') {
          const props = {}
          for (const [k, v] of Object.entries(secret.properties)) {
            const id = ref('properties', k)
            if (id !== undefined) props[String(id)] = v
          }
          secret.properties = props
        }
      }
      return { plain, secret }
    },
  },
  // Virtual calendars and task lists (birthdays, habits, …) exist in every
  // account and are matched by their key instead of being created.
  { type: 'calendars', path: '/planner/calendars/', virtual: true },
  {
    type: 'calendar_events',
    path: '/planner/events/',
    build: (rec, ref) => ({ plain: { ...basePlain(rec.plain), calendar: ref('calendars', rec.plain.calendar) } }),
    requires: { calendar: true },
  },
  { type: 'task_lists', path: '/planner/task-lists/', virtual: true },
  {
    type: 'tasks',
    path: '/planner/tasks/',
    build: (rec, ref) => ({ plain: { ...basePlain(rec.plain), task_list: ref('task_lists', rec.plain.task_list) } }),
    requires: { task_list: true },
  },
]

export function defaultBuild(rec) {
  return { plain: basePlain(rec.plain, ['virtual_key', 'attachments']) }
}

export const TYPE_LABELS = {
  activity_categories: 'Activity categories',
  activities: 'Activities',
  moods: 'Moods',
  properties: 'Custom properties',
  letters: 'Letters to yourself',
  habits: 'Habits',
  health_parameters: 'Health parameters',
  health_logs: 'Health logs',
  medications: 'Medications',
  vaccinations: 'Vaccinations',
  people: 'People',
  dream_themes: 'Dream themes',
  dreams: 'Dreams',
  cbt_records: 'CBT records',
  statuses: 'Mood entries',
  calendars: 'Calendars',
  calendar_events: 'Calendar events',
  task_lists: 'Task lists',
  tasks: 'Tasks',
}
