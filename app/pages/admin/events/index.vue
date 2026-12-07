<script setup lang="ts">
definePageMeta({
  layout: 'admin'
})
const { origin } = useRequestURL()
const { setPageMeta } = usePageMeta()
const toast = useToast()
const { ask } = useConfirm()

const tableRef = ref<{ reload: () => void } | null>(null)
const extraParams = reactive({
  tag: '',
  is_private: ''
})

const fetchData = (params: Record<string, any>) => {
  return PhotoService.get("events/with-salt", {
    params: {
      ...params,
      tag: params.tag?.trim() || undefined,
      is_private: params.is_private !== '' && params.is_private !== undefined ? Number(params.is_private) : undefined
    }
  })
}

const tbColumns = [
  {
    data: "name",
    label: "Name",
    sortable: true,
    searchable: true
  },
  {
    data: "date",
    label: "Date"
  },
  {
    data: "location",
    label: "Location"
  },
  {
    data: "total_photos",
    label: "Total Photos",
    classContent: "text-center"
  },
  {
    data: "is_private",
    label: "Visibility",
    classContent: "text-center"
  },
  {
    data: "tags",
    label: "Tags"
  },
  {
    data: "actions",
    label: "Actions",
    classContent: "text-center"
  }
]

const tbOptions = {
  serverSide: true,
  numbering: true,
}

const handleClear = () => {
  extraParams.tag = ''
  extraParams.is_private = ''
}

const getPublicPath = (item: any) => {
  let path = `/${item.slug}`
  if (item.is_private && item.salt) {
    path += `?token=${encodeURIComponent(item.salt)}`
  }
  return path
}

const deleteEvent = async (item: any) => {
  const confirmed = await ask({
    title: 'Delete Event',
    message: `Are you sure you want to delete "${item.name}"? This action cannot be easily undone.`,
    confirmText: 'Delete',
    cancelText: 'Cancel',
    type: 'error'
  })
  if (!confirmed) return

  try {
    await PhotoService.delete(`events/${item.slug}`)
    toast.success('Event deleted')
    tableRef.value?.reload()
  } catch (err: any) {
    const msg = err?.response?.data?.message || 'Failed to delete event'
    toast.error(msg)
  }
}

const copyToClipboard = async (isPrivate: boolean | number, slug: string, salt: string) => {
  let text = `${origin}/${slug}`
  if (isPrivate) text += `?token=${salt}`
  try {
    await navigator.clipboard.writeText(text)
    toast.success('Link copied to clipboard')
  } catch (err) {
    console.error('Failed to copy text: ', err)
    toast.error('Failed to copy link')
  }
}

const isModalOpen = ref(false)
const isSubmitting = ref(false)
const editingSlug = ref<string | null>(null)
const slugManuallyEdited = ref(false)
const tagInput = ref('')
const errors = reactive<Record<string, string | undefined>>({})

const form = reactive({
  name: '',
  slug: '',
  location: '',
  date: '',
  description: '',
  camera: '',
  is_private: false,
  tags: [] as string[]
})

const slugify = (val: string) => {
  return val
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
}

watch(
  () => form.name,
  (val) => {
    if (!editingSlug.value && !slugManuallyEdited.value) {
      form.slug = slugify(val)
    }
  }
)

const resetForm = () => {
  form.name = ''
  form.slug = ''
  form.location = ''
  form.date = ''
  form.description = ''
  form.camera = ''
  form.is_private = false
  form.tags = []
  tagInput.value = ''
  editingSlug.value = null
  slugManuallyEdited.value = false
  Object.keys(errors).forEach((k) => {
    errors[k] = undefined
  })
}

const openCreateModal = () => {
  resetForm()
  isModalOpen.value = true
}

const openEditModal = (item: any) => {
  resetForm()
  editingSlug.value = item.slug
  slugManuallyEdited.value = true
  form.name = item.name || ''
  form.slug = item.slug || ''
  form.location = item.location || ''
  form.date = item.date ? String(item.date).slice(0, 10) : ''
  form.description = item.description || ''
  form.camera = item.camera || ''
  form.is_private = Boolean(item.is_private)
  form.tags = Array.isArray(item.tags) ? [...item.tags] : []
  isModalOpen.value = true
}

const closeModal = () => {
  isModalOpen.value = false
}

const addTagFromInput = () => {
  const raw = tagInput.value
  if (!raw) return
  const parts = raw.split(',')
  let hasError = false
  for (const part of parts) {
    const trimmed = part.trim()
    if (!trimmed) continue
    if (trimmed.length > 50) {
      errors.tags = 'Each tag must be at most 50 characters'
      hasError = true
      continue
    }
    if (!form.tags.includes(trimmed)) {
      form.tags.push(trimmed)
    }
  }
  if (!hasError) {
    errors.tags = undefined
    tagInput.value = ''
  }
}

const handleTagKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Enter' || e.key === ',') {
    e.preventDefault()
    addTagFromInput()
  }
}

const removeTag = (idx: number) => {
  form.tags.splice(idx, 1)
  errors.tags = undefined
}

const validate = () => {
  Object.keys(errors).forEach((k) => {
    errors[k] = undefined
  })
  let isValid = true

  if (!form.name.trim() || form.name.trim().length < 3) {
    errors.name = 'Name must be at least 3 characters'
    isValid = false
  }
  if (!form.slug.trim()) {
    errors.slug = 'Slug is required'
    isValid = false
  }
  for (const tag of form.tags) {
    if (!tag.trim() || tag.trim().length > 50) {
      errors.tags = 'Each tag must be between 1 and 50 characters'
      isValid = false
      break
    }
  }
  return isValid
}

const handleSubmit = async () => {
  if (tagInput.value.trim()) {
    addTagFromInput()
    if (errors.tags) return
  }
  if (!validate()) return

  isSubmitting.value = true
  try {
    const payload = {
      name: form.name.trim(),
      slug: form.slug.trim(),
      location: form.location.trim() || null,
      date: form.date ? `${form.date}T00:00:00Z` : null,
      description: form.description.trim() || null,
      camera: form.camera.trim() || null,
      is_private: form.is_private,
      tags: form.tags.map((t) => t.trim()).filter(Boolean)
    }

    if (editingSlug.value) {
      await PhotoService.put(`events/${editingSlug.value}`, payload)
      toast.success('Event updated')
    } else {
      await PhotoService.post('events', payload)
      toast.success('Event created')
    }

    closeModal()
    tableRef.value?.reload()
  } catch (err: any) {
    const msg = err?.response?.data?.message || 'Failed to save event'
    toast.error(msg)
  } finally {
    isSubmitting.value = false
  }
}

onMounted(() => {
  setPageMeta('Table Events')
})

</script>
<template>
  <div>
    <div class="flex flex-wrap items-center gap-3 mb-2">
      <label class="input input-sm input-bordered flex items-center gap-2 w-full sm:w-64">
        <Icon name="lucide:tag" size="14" class="opacity-60" />
        <input v-model="extraParams.tag" type="text" placeholder="Filter by tag..." class="grow" />
        <button v-if="extraParams.tag" type="button" class="btn btn-ghost btn-xs btn-circle"
          @click="extraParams.tag = ''">
          <Icon name="lucide:x" size="12" />
        </button>
      </label>

      <select v-model="extraParams.is_private" class="select select-sm select-bordered w-full sm:w-44"
        aria-label="Filter by visibility">
        <option value="">All Visibility</option>
        <option value="0">Public</option>
        <option value="1">Private</option>
      </select>
    </div>

    <div>
      <DataTable ref="tableRef" :columns="tbColumns" :options="tbOptions" :fetch-data="fetchData"
        :extra-params="extraParams" :server-side="true" @clear="handleClear">
        <template #topright>
          <button type="button" class="btn btn-primary btn-sm" @click="openCreateModal">
            <Icon name="lucide:plus" size="16" />
            New Event
          </button>
        </template>

        <template #cell(name)="{ item }">
          <div class="flex flex-col">
            <span class="font-bold text-base-content">{{ item.name }}</span>
            <span class="text-xs opacity-70">{{ item.description || '-' }}</span>
          </div>
        </template>

        <template #cell(date)="{ item }">
          <span class="text-sm whitespace-nowrap">{{ formatDate(item.date) }}</span>
        </template>

        <template #cell(location)="{ item }">
          <span class="text-sm">{{ item.location || '-' }}</span>
        </template>

        <template #cell(total_photos)="{ item }">
          <span class="badge badge-ghost badge-sm font-mono">{{ item.total_photos ?? 0 }}</span>
        </template>

        <template #cell(is_private)="{ item }">
          <span v-if="item.is_private" class="badge badge-info badge-sm">Private</span>
          <span v-else class="badge badge-success badge-sm badge-outline">Public</span>
        </template>

        <template #cell(tags)="{ item }">
          <div v-if="item.tags?.length" class="flex flex-wrap gap-1">
            <span v-for="tag in item.tags" :key="tag" class="badge badge-outline badge-sm">
              {{ tag }}
            </span>
          </div>
          <span v-else class="text-xs opacity-40">-</span>
        </template>

        <template #cell(actions)="{ item }">
          <div class="flex flex-wrap gap-1 justify-center">
            <NuxtLink :to="`/admin/events/${item.slug}`" class="btn btn-ghost btn-xs text-secondary">
              Manage
            </NuxtLink>
            <a :href="getPublicPath(item)" target="_blank" rel="noopener noreferrer"
              class="btn btn-ghost btn-xs">
              Open Public Page
            </a>
            <button type="button" class="btn btn-ghost btn-xs text-primary"
              @click="openEditModal(item)">Edit</button>
            <button type="button" class="btn btn-ghost btn-xs text-info"
              @click="copyToClipboard(item.is_private, item.slug, item.salt)">Copy Link</button>
            <button type="button" class="btn btn-ghost btn-xs text-error"
              @click="deleteEvent(item)">Delete</button>
          </div>
        </template>
      </DataTable>
    </div>

    <dialog class="modal" :class="{ 'modal-open': isModalOpen }">
      <div class="modal-box max-w-2xl">
        <h3 class="font-bold text-lg mb-4">
          {{ editingSlug ? 'Edit Event' : 'Create Event' }}
        </h3>

        <form class="space-y-4" @submit.prevent="handleSubmit">
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField v-slot="{ id, isError }" label="Name" required :error="errors.name">
              <input :id="id" v-model="form.name" type="text" placeholder="e.g. Summer Camp 2026"
                class="input input-bordered w-full" :class="{ 'input-error': isError }">
            </FormField>

            <FormField v-slot="{ id, isError }" label="Slug" required :error="errors.slug">
              <input :id="id" v-model="form.slug" type="text" placeholder="summer-camp-2026"
                class="input input-bordered w-full" :class="{ 'input-error': isError }"
                @input="slugManuallyEdited = true">
            </FormField>

            <FormField v-slot="{ id }" label="Location">
              <input :id="id" v-model="form.location" type="text" placeholder="e.g. Bandung"
                class="input input-bordered w-full">
            </FormField>

            <FormField v-slot="{ id }" label="Date">
              <input :id="id" v-model="form.date" type="date" class="input input-bordered w-full">
            </FormField>
          </div>

          <FormField v-slot="{ id }" label="Camera">
            <input :id="id" v-model="form.camera" type="text" placeholder="e.g. Fujifilm X-T5"
              class="input input-bordered w-full">
          </FormField>

          <FormField v-slot="{ id }" label="Description">
            <textarea :id="id" v-model="form.description" rows="3" placeholder="Event description..."
              class="textarea textarea-bordered w-full" />
          </FormField>

          <FormField v-slot="{ id, isError }" label="Tags"
            hint="Press Enter or comma to add a tag (max 50 chars each)" :error="errors.tags">
            <div class="space-y-2">
              <div class="flex gap-2">
                <input :id="id" v-model="tagInput" type="text" placeholder="e.g. outdoor, portrait"
                  class="input input-bordered w-full" :class="{ 'input-error': isError }"
                  @keydown="handleTagKeydown">
                <button type="button" class="btn btn-outline" @click="addTagFromInput">Add</button>
              </div>
              <div v-if="form.tags.length" class="flex flex-wrap gap-1.5">
                <span v-for="(tag, idx) in form.tags" :key="tag" class="badge badge-primary gap-1 py-3">
                  {{ tag }}
                  <button type="button" class="btn btn-ghost btn-xs btn-circle h-4 w-4 min-h-0"
                    aria-label="Remove tag" @click="removeTag(idx)">
                    <Icon name="lucide:x" size="12" />
                  </button>
                </span>
              </div>
            </div>
          </FormField>

          <div class="form-control">
            <label class="label cursor-pointer justify-start gap-3">
              <input v-model="form.is_private" type="checkbox" class="checkbox checkbox-primary">
              <span class="label-text font-medium">Private Event</span>
            </label>
          </div>

          <div class="modal-action">
            <button type="button" class="btn btn-ghost" :disabled="isSubmitting" @click="closeModal">
              Cancel
            </button>
            <button type="submit" class="btn btn-primary" :disabled="isSubmitting">
              <span v-if="isSubmitting" class="loading loading-spinner loading-xs" />
              {{ editingSlug ? 'Save Changes' : 'Create Event' }}
            </button>
          </div>
        </form>
      </div>
      <div class="modal-backdrop" @click="closeModal" />
    </dialog>
  </div>
</template>
