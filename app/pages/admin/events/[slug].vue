<script setup lang="ts">
definePageMeta({
  layout: 'admin'
})

interface EventDetail {
  id: number
  name: string
  slug: string
  location?: string | null
  date?: string | null
  description?: string | null
  camera?: string | null
  is_private: boolean
  tags?: string[]
  total_photos: number
  thumbnail?: string | null
  salt?: string
  created_at: string
}

interface PhotoItem {
  id: number
  event_id: number
  event_slug: string
  filename: string
  preview: string
  created_at: string
}

interface AccessTokenItem {
  id: number
  token: string
  event_id: number
  created_at: string
  expires_at: string | null
}

interface QueuedPhoto {
  id: string
  filename: string
  preview: string
  file?: File
  previewUrl?: string
  progress?: number
  status: 'pending' | 'uploading' | 'done' | 'error'
  error?: string
}

const route = useRoute()
const { origin } = useRequestURL()
const { setPageMeta } = usePageMeta()
const toast = useToast()
const { ask } = useConfirm()

const s3Url = (import.meta.env.VITE_S3_URL || 'https://s3.strbagus.com/gallery').replace(/\/$/, '')
const slug = computed(() => String(route.params.slug || ''))

const event = ref<EventDetail | null>(null)
const isLoadingEvent = ref(true)
const eventError = ref<string | null>(null)

const photos = ref<Array<string | PhotoItem>>([])
const getPhotoKey = (photo: string | PhotoItem, idx: number) => (typeof photo === 'string' ? `${photo}-${idx}` : photo.id)
const getPhotoPreview = (photo: string | PhotoItem) => (typeof photo === 'string' ? photo : photo.preview)
const getPhotoLabel = (photo: string | PhotoItem) => (typeof photo === 'string' ? photo : photo.filename)
const getPhotoCreatedAt = (photo: string | PhotoItem) => (typeof photo === 'string' ? null : photo.created_at)

const settingThumbnail = ref<string | null>(null)
const isThumbnail = (photo: string | PhotoItem) => {
  const preview = getPhotoPreview(photo)
  return Boolean(preview && event.value?.thumbnail === preview)
}

const setThumbnail = async (photo: string | PhotoItem) => {
  const preview = getPhotoPreview(photo)
  if (!preview || !event.value || settingThumbnail.value) return
  settingThumbnail.value = preview
  try {
    await PhotoService.patch(`events/${slug.value}/thumbnail`, { thumbnail: preview })
    event.value.thumbnail = preview
    toast.success('Event thumbnail updated')
  } catch (err: any) {
    toast.error(err?.response?.data?.message || 'Failed to update thumbnail')
  } finally {
    settingThumbnail.value = null
  }
}
const isLoadingPhotos = ref(false)
const deletingPhoto = ref<string | null>(null)
const photoPage = ref(1)
const photoLimit = 24
const photoTotal = ref(0)

const tokens = ref<AccessTokenItem[]>([])
const isLoadingTokens = ref(false)
type TokenDuration = 'no_expiry' | '1d' | '3d' | '7d' | '30d' | '3m'
const tokenDurationOptions: { value: TokenDuration; label: string }[] = [
  { value: 'no_expiry', label: 'No Expiry' },
  { value: '1d', label: '1 Day' },
  { value: '3d', label: '3 Days' },
  { value: '7d', label: '7 Days' },
  { value: '30d', label: '30 Days' },
  { value: '3m', label: '3 Months' }
]
const selectedDuration = ref<TokenDuration>('7d')
const isGeneratingToken = ref(false)

const isDragging = ref(false)
const fileInputRef = ref<HTMLInputElement | null>(null)
const queuedPhotos = ref<QueuedPhoto[]>([])
const isSubmittingPhotos = ref(false)
const manualFilename = ref('')
const manualPreview = ref('')

const publicUrl = computed(() => {
  if (!event.value) return `/${slug.value}`
  let path = `/${event.value.slug}`
  if (event.value.is_private && tokens.value.length > 0 && tokens.value[0]?.token) {
    path += `?token=${encodeURIComponent(tokens.value[0].token)}`
  }
  return path
})

const totalPhotoPages = computed(() => Math.max(1, Math.ceil(photoTotal.value / photoLimit)))

const loadEvent = async () => {
  isLoadingEvent.value = true
  eventError.value = null
  try {
    const res = await PhotoService.get('events/with-salt', {
      params: {
        search: slug.value,
        search_by: 'slug',
        limit: 50
      }
    })
    const list: EventDetail[] = res.data?.data || []
    const found = list.find((item) => item.slug === slug.value) || null
    if (found) {
      event.value = found
      setPageMeta(`Manage: ${found.name}`)
      return
    }

    const detailRes = await PhotoService.get(`events/${slug.value}`)
    event.value = detailRes.data?.data || null
    if (event.value) {
      setPageMeta(`Manage: ${event.value.name}`)
    } else {
      eventError.value = 'Event not found'
    }
  } catch (err: any) {
    eventError.value = err?.response?.data?.message || 'Failed to load event'
  } finally {
    isLoadingEvent.value = false
  }
}

const loadPhotos = async (page = 1) => {
  if (!event.value) return
  isLoadingPhotos.value = true
  photoPage.value = page
  try {
    const params: Record<string, any> = {
      page,
      limit: photoLimit
    }
    const res = await PhotoService.get(`photos/admin/${slug.value}`, { params })
    photos.value = res.data?.data || []
    photoTotal.value = res.data?.metadata?.total ?? photos.value.length
  } catch (err: any) {
    toast.error(err?.response?.data?.message || 'Failed to load photos')
  } finally {
    isLoadingPhotos.value = false
  }
}

const loadTokens = async () => {
  if (!event.value?.is_private) return
  isLoadingTokens.value = true
  try {
    const res = await PhotoService.get(`events/${slug.value}/tokens`)
    tokens.value = res.data?.data || []
  } catch (err: any) {
    toast.error(err?.response?.data?.message || 'Failed to load access tokens')
  } finally {
    isLoadingTokens.value = false
  }
}

const queueFiles = (files: FileList | File[]) => {
  const arr = Array.from(files)
  for (const file of arr) {
    const baseName = file.name.trim()
    if (!baseName) continue
    const dotIdx = baseName.lastIndexOf('.')
    const webpPreview = dotIdx > 0 ? `${baseName.slice(0, dotIdx)}.webp` : `${baseName}.webp`
    queuedPhotos.value.push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      filename: baseName,
      preview: webpPreview,
      file,
      previewUrl: URL.createObjectURL(file),
      progress: 0,
      status: 'pending'
    })
  }
}

const handleFileSelect = (e: Event) => {
  const target = e.target as HTMLInputElement
  if (target.files?.length) {
    queueFiles(target.files)
    target.value = ''
  }
}

const handleDrop = (e: DragEvent) => {
  isDragging.value = false
  if (e.dataTransfer?.files?.length) {
    queueFiles(e.dataTransfer.files)
  }
}

const addManualPhoto = () => {
  const filename = manualFilename.value.trim()
  const preview = (manualPreview.value || manualFilename.value).trim()
  if (!filename || !preview) {
    toast.error('Filename and preview key are required')
    return
  }
  queuedPhotos.value.push({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    filename,
    preview,
    status: 'pending'
  })
  manualFilename.value = ''
  manualPreview.value = ''
}

const revokePreviewUrl = (item: QueuedPhoto) => {
  if (item.previewUrl) {
    URL.revokeObjectURL(item.previewUrl)
  }
}

const removeQueuedPhoto = (id: string) => {
  const target = queuedPhotos.value.find((item) => item.id === id)
  if (target) revokePreviewUrl(target)
  queuedPhotos.value = queuedPhotos.value.filter((item) => item.id !== id)
}

const clearQueue = () => {
  for (const item of queuedPhotos.value) {
    revokePreviewUrl(item)
  }
  queuedPhotos.value = []
}

onUnmounted(() => {
  for (const item of queuedPhotos.value) {
    revokePreviewUrl(item)
  }
})

const submitQueuedPhotos = async () => {
  const pending = queuedPhotos.value.filter((item) => item.status === 'pending' || item.status === 'error')
  if (!pending.length) return

  isSubmittingPhotos.value = true
  let successCount = 0

  for (const item of pending) {
    if (!item.filename.trim() || !item.preview.trim()) {
      item.status = 'error'
      item.error = 'Filename and preview are required'
      continue
    }
    item.status = 'uploading'
    item.progress = 0
    item.error = undefined
    try {
      if (item.file) {
        const formData = new FormData()
        formData.append('event_slug', slug.value)
        formData.append('file', item.file)
        await PhotoService.post('photos/upload', formData, {
          timeout: 120000,
          headers: { 'Content-Type': 'multipart/form-data' },
          onUploadProgress: (evt) => {
            if (evt.total) {
              item.progress = Math.round((evt.loaded * 100) / evt.total)
            }
          }
        })
      } else {
        await PhotoService.post('photos', {
          event_slug: slug.value,
          filename: item.filename.trim(),
          preview: item.preview.trim()
        })
      }
      item.progress = 100
      item.status = 'done'
      revokePreviewUrl(item)
      successCount++
    } catch (err: any) {
      item.status = 'error'
      item.error = err?.response?.data?.message || 'Failed to upload photo'
    }
  }

  isSubmittingPhotos.value = false

  if (successCount > 0) {
    toast.success(`Uploaded ${successCount} photo(s)`)
    queuedPhotos.value = queuedPhotos.value.filter((item) => item.status !== 'done')
    await Promise.all([loadEvent(), loadPhotos(1)])
  }
}

const deletePhoto = async (photo: PhotoItem) => {
  const preview = getPhotoPreview(photo)
  if (!preview || deletingPhoto.value) return

  const confirmed = await ask({
    title: 'Delete Photo',
    message: `Are you sure you want to permanently delete "${getPhotoLabel(photo)}"? This will remove the file from storage as well.`,
    confirmText: 'Delete',
    cancelText: 'Cancel',
    type: 'error'
  })
  if (!confirmed) return

  deletingPhoto.value = preview
  try {
    await PhotoService.delete(`photos/${slug.value}/${encodeURIComponent(preview)}`)
    if (event.value && event.value.thumbnail === preview) {
      event.value.thumbnail = null
    }
    toast.success('Photo deleted')
    const targetPage = photos.value.length <= 1 && photoPage.value > 1 ? photoPage.value - 1 : photoPage.value
    await loadPhotos(targetPage)
  } catch (err: any) {
    toast.error(err?.response?.data?.message || 'Failed to delete photo')
  } finally {
    deletingPhoto.value = null
  }
}

const generateToken = async () => {
  isGeneratingToken.value = true
  try {
    await PhotoService.post(`events/${slug.value}/tokens`, {
      duration: selectedDuration.value
    })
    toast.success('Access token generated')
    await loadTokens()
  } catch (err: any) {
    toast.error(err?.response?.data?.message || 'Failed to generate token')
  } finally {
    isGeneratingToken.value = false
  }
}

const copyTokenUrl = async (tokenValue: string) => {
  const url = `${origin}/${slug.value}?token=${encodeURIComponent(tokenValue)}`
  try {
    await navigator.clipboard.writeText(url)
    toast.success('Token URL copied to clipboard')
  } catch {
    toast.error('Failed to copy token URL')
  }
}

const revokeToken = async (tokenValue: string) => {
  const confirmed = await ask({
    title: 'Revoke Access Token',
    message: 'Are you sure you want to revoke this access token? Anyone using it will lose access.',
    confirmText: 'Revoke',
    cancelText: 'Cancel',
    type: 'error'
  })
  if (!confirmed) return

  try {
    await PhotoService.delete(`events/${slug.value}/tokens/${encodeURIComponent(tokenValue)}`)
    toast.success('Access token revoked')
    await loadTokens()
  } catch (err: any) {
    toast.error(err?.response?.data?.message || 'Failed to revoke token')
  }
}

onMounted(async () => {
  setPageMeta('Manage Event')
  await loadEvent()
  if (event.value) {
    await Promise.all([loadPhotos(1), loadTokens()])
  }
})
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <NuxtLink to="/admin/events" class="btn btn-ghost btn-sm gap-2">
        <Icon name="lucide:arrow-left" size="16" />
        Back to Events
      </NuxtLink>

      <a v-if="event" :href="publicUrl" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm gap-2">
        <Icon name="lucide:external-link" size="15" />
        Open Public Page
      </a>
    </div>

    <div v-if="isLoadingEvent" class="flex justify-center py-12">
      <span class="loading loading-spinner loading-lg text-primary" />
    </div>

    <div v-else-if="eventError || !event" class="alert alert-error">
      <Icon name="lucide:alert-circle" size="18" />
      <span>{{ eventError || 'Event not found' }}</span>
    </div>

    <template v-else>
      <!-- Event Summary Header -->
      <div class="card bg-base-100 shadow-sm border border-base-200">
        <div class="card-body">
          <div class="flex flex-wrap items-start justify-between gap-4">
            <div class="space-y-2">
              <div class="flex flex-wrap items-center gap-2">
                <h1 class="text-2xl font-bold">{{ event.name }}</h1>
                <span v-if="event.is_private" class="badge badge-info">Private</span>
                <span v-else class="badge badge-success badge-outline">Public</span>
              </div>
              <p v-if="event.description" class="text-sm opacity-80">{{ event.description }}</p>
              <div class="flex flex-wrap gap-4 text-sm opacity-75">
                <span class="flex items-center gap-1.5">
                  <Icon name="lucide:link" size="14" />
                  <code class="text-xs">{{ event.slug }}</code>
                </span>
                <span class="flex items-center gap-1.5">
                  <Icon name="lucide:calendar" size="14" />
                  {{ formatDate(event.date) }}
                </span>
                <span class="flex items-center gap-1.5">
                  <Icon name="lucide:map-pin" size="14" />
                  {{ event.location || '-' }}
                </span>
                <span class="flex items-center gap-1.5">
                  <Icon name="lucide:image" size="14" />
                  {{ event.total_photos ?? 0 }} photos
                </span>
                <span v-if="event.camera" class="flex items-center gap-1.5">
                  <Icon name="lucide:camera" size="14" />
                  {{ event.camera }}
                </span>
              </div>
              <div v-if="event.tags?.length" class="flex flex-wrap gap-1.5 pt-1">
                <span v-for="tag in event.tags" :key="tag" class="badge badge-outline badge-sm">
                  #{{ tag }}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Photo Uploader / Registration -->
      <div class="card bg-base-100 shadow-sm border border-base-200">
        <div class="card-body space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 class="card-title text-lg">Upload Photos</h2>
              <p class="text-xs opacity-70">
                Drop image files to upload originals to S3 and generate <code>lg_</code> (1600px),
                <code>md_</code> (400px), and <code>sm_</code> (20px) WebP previews, or queue existing S3 keys manually.
              </p>
            </div>
          </div>

          <div class="border-2 border-dashed rounded-xl p-6 text-center transition-colors cursor-pointer"
            :class="isDragging ? 'border-primary bg-primary/5' : 'border-base-300 hover:border-primary/60'"
            @dragover.prevent="isDragging = true" @dragleave.prevent="isDragging = false" @drop.prevent="handleDrop"
            @click="fileInputRef?.click()">
            <input ref="fileInputRef" type="file" multiple accept="image/*" class="hidden" @change="handleFileSelect">
            <Icon name="lucide:upload-cloud" size="32" class="mx-auto mb-2 opacity-60" />
            <p class="font-medium text-sm">Drag & drop image files here, or click to browse</p>
            <p class="text-xs opacity-60 mt-1">Uploaded files are processed and synced to S3 automatically</p>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-3 gap-2">
            <input v-model="manualFilename" type="text" placeholder="Original filename (e.g. IMG_001.jpg)"
              class="input input-bordered input-sm w-full">
            <input v-model="manualPreview" type="text" placeholder="Preview key (defaults to filename)"
              class="input input-bordered input-sm w-full">
            <button type="button" class="btn btn-outline btn-sm" @click="addManualPhoto">
              <Icon name="lucide:plus" size="14" />
              Queue Entry
            </button>
          </div>

          <div v-if="queuedPhotos.length" class="space-y-2">
            <div class="overflow-x-auto">
              <table class="table table-sm">
                <thead>
                  <tr>
                    <th>Preview</th>
                    <th>Filename</th>
                    <th>Preview Key</th>
                    <th>Status</th>
                    <th class="text-right">Remove</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="item in queuedPhotos" :key="item.id">
                    <td class="w-14">
                      <img v-if="item.previewUrl" :src="item.previewUrl" :alt="item.filename"
                        class="w-10 h-10 object-cover rounded border border-base-300" />
                      <span v-else class="badge badge-ghost badge-xs">Manual</span>
                    </td>
                    <td>
                      <input v-model="item.filename" type="text" class="input input-bordered input-xs w-full"
                        :disabled="Boolean(item.file) || item.status === 'uploading'">
                    </td>
                    <td>
                      <input v-model="item.preview" type="text" class="input input-bordered input-xs w-full"
                        :disabled="Boolean(item.file) || item.status === 'uploading'">
                    </td>
                    <td>
                      <span v-if="item.status === 'pending'" class="badge badge-ghost badge-xs">Pending</span>
                      <div v-else-if="item.status === 'uploading'" class="flex items-center gap-2 min-w-24">
                        <progress class="progress progress-info w-16" :value="item.progress ?? 0" max="100" />
                        <span class="text-[11px] font-mono">{{ item.progress ?? 0 }}%</span>
                      </div>
                      <span v-else-if="item.status === 'done'" class="badge badge-success badge-xs">Uploaded</span>
                      <span v-else class="badge badge-error badge-xs" :title="item.error">Error</span>
                    </td>
                    <td class="text-right">
                      <button type="button" class="btn btn-ghost btn-xs text-error"
                        :disabled="item.status === 'uploading'" @click="removeQueuedPhoto(item.id)">
                        <Icon name="lucide:trash-2" size="13" />
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div class="flex justify-end gap-2">
              <button type="button" class="btn btn-ghost btn-sm" :disabled="isSubmittingPhotos"
                @click="clearQueue">
                Clear Queue
              </button>
              <button type="button" class="btn btn-primary btn-sm" :disabled="isSubmittingPhotos"
                @click="submitQueuedPhotos">
                <span v-if="isSubmittingPhotos" class="loading loading-spinner loading-xs" />
                Register {{ queuedPhotos.length }} Photo(s)
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- Existing Photos Grid -->
      <div class="card bg-base-100 shadow-sm border border-base-200">
        <div class="card-body space-y-4">
          <div class="flex items-center justify-between">
            <h2 class="card-title text-lg">Photos ({{ photoTotal }})</h2>
            <button type="button" class="btn btn-ghost btn-xs" :disabled="isLoadingPhotos"
              @click="loadPhotos(photoPage)">
              <Icon name="lucide:refresh-cw" size="14" />
              Refresh
            </button>
          </div>

          <div v-if="isLoadingPhotos" class="flex justify-center py-8">
            <span class="loading loading-spinner loading-md text-primary" />
          </div>

          <div v-else-if="!photos.length" class="text-center py-8 opacity-60 text-sm">
            No photos registered for this event yet.
          </div>

          <div v-else
            style="display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 0.75rem;">
            <div v-for="(photo, idx) in photos" :key="getPhotoKey(photo, idx)"
              class="rounded-lg overflow-hidden border border-base-200 bg-base-200/40">
              <div class="bg-base-300"
                style="position: relative; width: 100%; aspect-ratio: 1 / 1; display: flex; align-items: center; justify-content: center;">
                <img :src="`${s3Url}/previews/${slug}/md_${getPhotoPreview(photo)}`"
                  :alt="`${event?.name || slug} - ${getPhotoLabel(photo)}`" loading="lazy"
                  style="width: 100%; height: 100%; object-fit: contain; display: block;" />
                <span v-if="isThumbnail(photo)"
                  class="badge badge-primary badge-xs absolute top-2 left-2 shadow">
                  Thumbnail
                </span>
              </div>
              <div class="p-2 text-xs space-y-1.5">
                <p class="font-medium truncate" :title="getPhotoLabel(photo)">{{ getPhotoLabel(photo) }}</p>
                <p v-if="getPhotoCreatedAt(photo)" class="opacity-60 text-[11px]">
                  {{ formatDate(getPhotoCreatedAt(photo)!) }}
                </p>
                <div class="flex items-center gap-1.5 pt-0.5">
                  <button v-if="!isThumbnail(photo)" type="button"
                    class="btn btn-xs btn-outline flex-1"
                    :disabled="settingThumbnail === getPhotoPreview(photo) || deletingPhoto === getPhotoPreview(photo)"
                    @click="setThumbnail(photo)">
                    <span v-if="settingThumbnail === getPhotoPreview(photo)" class="loading loading-spinner loading-xs" />
                    <span v-else>Set Thumbnail</span>
                  </button>
                  <button type="button"
                    class="btn btn-xs btn-ghost text-error"
                    :class="{ 'w-full': isThumbnail(photo) }"
                    :disabled="deletingPhoto === getPhotoPreview(photo)"
                    title="Delete photo"
                    @click="deletePhoto(photo)">
                    <span v-if="deletingPhoto === getPhotoPreview(photo)" class="loading loading-spinner loading-xs" />
                    <Icon v-else name="lucide:trash-2" size="13" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div v-if="totalPhotoPages > 1" class="flex justify-center gap-2 pt-2">
            <button type="button" class="btn btn-sm btn-outline" :disabled="photoPage <= 1 || isLoadingPhotos"
              @click="loadPhotos(photoPage - 1)">
              Previous
            </button>
            <span class="flex items-center px-3 text-sm">
              Page {{ photoPage }} / {{ totalPhotoPages }}
            </span>
            <button type="button" class="btn btn-sm btn-outline"
              :disabled="photoPage >= totalPhotoPages || isLoadingPhotos" @click="loadPhotos(photoPage + 1)">
              Next
            </button>
          </div>
        </div>
      </div>

      <!-- Access Token Manager -->
      <div v-if="event.is_private" class="card bg-base-100 shadow-sm border border-base-200">
        <div class="card-body space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="card-title text-lg">Access Tokens</h2>
              <p class="text-xs opacity-70">Generate and revoke temporary access links for this private event.</p>
            </div>

            <form class="flex items-center gap-2" @submit.prevent="generateToken">
              <select v-model="selectedDuration" class="select select-bordered select-sm w-36">
                <option v-for="opt in tokenDurationOptions" :key="opt.value" :value="opt.value">
                  {{ opt.label }}
                </option>
              </select>
              <button type="submit" class="btn btn-primary btn-sm" :disabled="isGeneratingToken">
                <span v-if="isGeneratingToken" class="loading loading-spinner loading-xs" />
                Generate Token
              </button>
            </form>
          </div>

          <div v-if="isLoadingTokens" class="flex justify-center py-6">
            <span class="loading loading-spinner loading-md text-primary" />
          </div>

          <div v-else-if="!tokens.length" class="text-center py-6 opacity-60 text-sm">
            No active access tokens.
          </div>

          <div v-else class="overflow-x-auto">
            <table class="table table-sm">
              <thead>
                <tr>
                  <th>Token</th>
                  <th>Created</th>
                  <th>Expires</th>
                  <th class="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="t in tokens" :key="t.id">
                  <td>
                    <code class="text-xs">{{ t.token.slice(0, 16) }}...</code>
                  </td>
                  <td class="text-xs">{{ formatDate(t.created_at) }}</td>
                  <td class="text-xs">
                    <span v-if="!t.expires_at" class="badge badge-ghost badge-xs">No expiry</span>
                    <span v-else>{{ formatDate(t.expires_at) }}</span>
                  </td>
                  <td class="text-right">
                    <div class="flex justify-end gap-1">
                      <button type="button" class="btn btn-ghost btn-xs text-info" @click="copyTokenUrl(t.token)">
                        Copy URL
                      </button>
                      <button type="button" class="btn btn-ghost btn-xs text-error" @click="revokeToken(t.token)">
                        Revoke
                      </button>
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
