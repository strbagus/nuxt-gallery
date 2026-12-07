<script setup lang="ts">
definePageMeta({
  layout: 'admin'
})

interface AdminEvent {
  id: number
  name: string
  slug: string
  location?: string | null
  date?: string | null
  is_private: boolean
  total_photos: number
  created_at: string
  salt: string
}

const { setPageMeta } = usePageMeta()

const events = ref<AdminEvent[]>([])
const totalCount = ref<number | null>(null)
const isLoading = ref(true)
const errorMessage = ref('')

const fetchDashboardData = async () => {
  isLoading.value = true
  errorMessage.value = ''
  try {
    const res = await PhotoService.get('events/with-salt', {
      params: {
        page: 1,
        limit: 100,
        order_by: 'created_at',
        order_dir: 'desc'
      }
    })
    events.value = res.data?.data ?? []
    totalCount.value = res.data?.metadata?.total ?? events.value.length
  } catch (err) {
    console.error('Failed to load dashboard events:', err)
    errorMessage.value = 'Failed to load dashboard statistics.'
  } finally {
    isLoading.value = false
  }
}

const totalEvents = computed(() => totalCount.value ?? events.value.length)
const publicEventsCount = computed(() => events.value.filter(e => !e.is_private).length)
const privateEventsCount = computed(() => events.value.filter(e => e.is_private).length)
const totalPhotos = computed(() =>
  events.value.reduce((sum, event) => sum + (event.total_photos ?? 0), 0)
)
const recentEvents = computed(() => events.value.slice(0, 6))

const getPublicUrl = (event: AdminEvent) => {
  if (event.is_private && event.salt) {
    return `/${event.slug}?token=${event.salt}`
  }
  return `/${event.slug}`
}

const formatDate = (dateStr?: string | null) => {
  if (!dateStr) return '—'
  return new Date(dateStr).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  })
}

onMounted(() => {
  setPageMeta('Dashboard')
  fetchDashboardData()
})
</script>

<template>
  <div class="mt-6 space-y-6">
    <div v-if="isLoading" class="flex justify-center py-12">
      <span class="loading loading-spinner loading-lg text-primary" />
    </div>

    <div v-else-if="errorMessage" class="alert alert-error">
      <Icon name="lucide:alert-circle" size="20" />
      <span>{{ errorMessage }}</span>
      <button class="btn btn-sm btn-ghost" @click="fetchDashboardData">Retry</button>
    </div>

    <template v-else>
      <!-- Summary Stats -->
      <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div class="stat bg-base-200 rounded-box shadow-sm border border-base-300">
          <div class="stat-figure text-primary">
            <Icon name="lucide:calendar-days" size="32" />
          </div>
          <div class="stat-title">Total Events</div>
          <div class="stat-value text-primary">{{ totalEvents }}</div>
          <div class="stat-desc">
            <NuxtLink to="/admin/events" class="link link-hover">Manage all events →</NuxtLink>
          </div>
        </div>

        <div class="stat bg-base-200 rounded-box shadow-sm border border-base-300">
          <div class="stat-figure text-secondary">
            <Icon name="lucide:lock" size="32" />
          </div>
          <div class="stat-title">Public vs Private Events</div>
          <div class="stat-value text-secondary">
            {{ publicEventsCount }} / {{ privateEventsCount }}
          </div>
          <div class="stat-desc">
            {{ publicEventsCount }} public · {{ privateEventsCount }} private
          </div>
        </div>

        <div class="stat bg-base-200 rounded-box shadow-sm border border-base-300">
          <div class="stat-figure text-accent">
            <Icon name="lucide:images" size="32" />
          </div>
          <div class="stat-title">Total Photos</div>
          <div class="stat-value text-accent">{{ totalPhotos }}</div>
          <div class="stat-desc">Across {{ events.length }} loaded events</div>
        </div>
      </div>

      <!-- Recent Events -->
      <div class="card bg-base-200 shadow-sm border border-base-300">
        <div class="card-body">
          <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
            <h2 class="card-title text-lg">Recent Events</h2>
            <NuxtLink to="/admin/events" class="btn btn-primary btn-sm gap-1.5">
              <Icon name="lucide:layout-list" size="16" />
              All Events
            </NuxtLink>
          </div>

          <div v-if="recentEvents.length === 0" class="text-center py-8 text-base-content/60">
            No events found.
            <NuxtLink to="/admin/events" class="link link-primary ml-1">Create your first event</NuxtLink>
          </div>

          <div v-else class="overflow-x-auto">
            <table class="table table-zebra">
              <thead>
                <tr>
                  <th>Event</th>
                  <th>Visibility</th>
                  <th>Photos</th>
                  <th>Date</th>
                  <th class="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="event in recentEvents" :key="event.id">
                  <td>
                    <div class="font-semibold">{{ event.name }}</div>
                    <div class="text-xs text-base-content/60 font-mono">/{{ event.slug }}</div>
                  </td>
                  <td>
                    <span
                      class="badge badge-sm"
                      :class="event.is_private ? 'badge-warning' : 'badge-success'"
                    >
                      {{ event.is_private ? 'Private' : 'Public' }}
                    </span>
                  </td>
                  <td>{{ event.total_photos ?? 0 }}</td>
                  <td class="text-sm text-base-content/70">
                    {{ formatDate(event.date || event.created_at) }}
                  </td>
                  <td class="text-right">
                    <div class="flex justify-end gap-2">
                      <NuxtLink
                        :to="`/admin/events/${event.slug}`"
                        class="btn btn-xs btn-outline btn-primary"
                      >
                        Manage
                      </NuxtLink>
                      <NuxtLink
                        :to="getPublicUrl(event)"
                        target="_blank"
                        class="btn btn-xs btn-ghost"
                        title="Open public page"
                      >
                        <Icon name="lucide:external-link" size="14" />
                        Public
                      </NuxtLink>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>
