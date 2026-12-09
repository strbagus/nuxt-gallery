<script setup lang="ts">
definePageMeta({
  layout: 'default'
})
const s3Url = (import.meta.env.VITE_S3_URL || 'https://s3.strbagus.my.id/gallery').replace(/\/$/, '')
const requestUrl = useRequestURL()
const canonicalUrl = `${requestUrl.origin}/`
const ogImageUrl = `${requestUrl.origin}/og-image.webp`

useSeoMeta({
  ogTitle: 'Lens of Moments — Digital Photo Archive',
  description: 'A structured digital archive documenting visual fragments, workspaces, and cultural heritage. Every collection serves as a snapshot of time, preserved in high fidelity.',
  ogDescription: 'A structured digital archive documenting visual fragments, workspaces, and cultural heritage. Every collection serves as a snapshot of time, preserved in high fidelity.',
  ogUrl: canonicalUrl,
  ogImage: ogImageUrl,
  twitterImage: ogImageUrl
})

useHead({
  link: [{ rel: 'canonical', href: canonicalUrl }]
})

const route = useRoute()
const router = useRouter()

const filters = ['public', 'all']
const activeFilter = ref((route.query.cat as string) === 'all' ? 'all' : 'public')
const activeTag = ref((route.query.tag as string)?.trim() || '')
const page = ref(1)

const { data: eventsRes, pending: isLoad } = await useAsyncData(
  () => `events-${activeFilter.value}-${activeTag.value}-${page.value}`,
  async () => {
    try {
      const req = await PhotoService.get('events', {
        params: {
          page: page.value,
          limit: 9,
          order_by: 'created_at',
          order_dir: 'desc',
          is_private: activeFilter.value === 'all' ? undefined : activeFilter.value === 'private' ? 1 : 0,
          tag: activeTag.value || undefined
        }
      })
      return {
        data: req.data?.data || [],
        metadata: req.data?.metadata || {}
      }
    } catch (e) {
      console.log('err: ', e)
      return { data: [], metadata: {} }
    }
  },
  { watch: [page, activeFilter, activeTag] }
)

const items = computed<any[]>(() => eventsRes.value?.data || [])
const metadata = computed<any>(() => eventsRes.value?.metadata || {})

const totalPages = computed(() => {
  const total = metadata.value?.total || 0
  return Math.ceil(total / 9)
})

const pageNumbers = computed(() => {
  const total = totalPages.value
  const numbers: (number | string)[] = []
  for (let i = 1; i <= total; i++) {
    if (i == 1 || i == total || Math.abs(page.value - i) <= 2) {
      numbers.push(i)
    } else if (Math.abs(page.value - i) == 3) {
      numbers.push("...")
    }
  }
  return numbers
})

const selectFilter = (filter: string) => {
  activeFilter.value = filter
  router.replace({
    query: {
      ...route.query,
      cat: filter
    }
  })
}

const selectTag = (tag: string) => {
  const next = activeTag.value === tag ? '' : tag
  activeTag.value = next
  const query = { ...route.query }
  if (next) {
    query.tag = next
  } else {
    delete query.tag
  }
  router.replace({ query })
}

const clearTag = () => {
  selectTag('')
}

watch([activeFilter, activeTag], () => {
  if (page.value !== 1) {
    page.value = 1
  }
})

watch(
  () => route.query.cat,
  (newCat) => {
    activeFilter.value = newCat === 'all' ? 'all' : 'public'
  }
)

watch(
  () => route.query.tag,
  (newTag) => {
    activeTag.value = (newTag as string)?.trim() || ''
  }
)

</script>


<template>
  <div class="max-w-7xl mx-auto px-6 pt-6 sm:pt-32 pb-10">
    <header class="grid grid-cols-1 md:grid-cols-3 gap-8 items-start mb-10">
      <div class="md:col-span-2 space-y-3">
        <h1 class="text-4xl font-extrabold text-slate-100 tracking-tight sm:text-5xl">
          Lens of <span class="text-transparent bg-clip-text bg-linear-to-r from-cyan-400 to-sky-400">Moments</span>
        </h1>
        <p class="text-slate-400 text-base leading-relaxed max-w-xl">
          A structured digital archive documenting visual fragments, workspaces, and cultural heritage. Every collection
          serves as a snapshot of time, preserved in high fidelity.
        </p>
      </div>

    </header>

    <div class="flex flex-wrap items-center justify-between gap-4 pt-6 border-t border-slate-850">
      <div class="flex flex-wrap items-center gap-2 text-xs font-medium">
        <button v-for="f in filters" :key="f" @click="selectFilter(f)" :class="[
          'px-3 py-1.5 rounded-md transition capitalize',
          activeFilter === f
            ? 'bg-slate-800 text-cyan-400 border border-slate-700/50'
            : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border border-transparent cursor-pointer'
        ]">{{ f }}</button>
        <button v-if="activeTag" type="button" @click="clearTag"
          class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-cyan-950/60 text-cyan-300 border border-cyan-800/50 hover:bg-cyan-900/50 transition cursor-pointer">
          <span>#{{ activeTag }}</span>
          <Icon name="lucide:x" class="w-3.5 h-3.5" />
        </button>
      </div>
      <span class="text-xs font-mono text-slate-500">
        Showing {{ items.length }} of {{ metadata.total ?? items.length }} Catalogs
      </span>
    </div>

  </div>
  <div class="flex flex-wrap max-w-7xl mx-auto justify-center">
    <div v-if="isLoad" v-for="_ in 3" class="w-full sm:w-1/2 md:w-1/3 p-1 sm:p-3 md:p-5">
      <div class="flex w-full flex-col gap-4">
        <div class="skeleton h-64 w-full"></div>
        <div class="skeleton h-4 w-28"></div>
        <div class="skeleton h-4 w-full"></div>
        <div class="skeleton h-4 w-full"></div>
      </div>
    </div>
    <div v-else v-for="i in items" class="w-full sm:w-1/2 md:w-1/3 p-1 sm:p-3 md:p-5">
      <NuxtLink :to="i.slug">
        <div class=" group">
          <figure class="relative aspect-4/3 overflow-hidden bg-gray-700 rounded-lg">
            <img loading="lazy" :src="`${s3Url}/previews/${i.slug}/md_${i.thumbnail}`"
              class="w-full h-full object-cover transition duration-500 group-hover:scale-105"
              :alt="'Image of ' + i.name">
            <div class="absolute top-3 left-3 flex gap-2">
              <span class="badge bg-black/60 text-white border-0 backdrop-blur-sm text-xs">
                <Icon name="lucide:camera" /> {{ i.total_photos }} Photos
              </span>
              <span v-if="i.is_private" class="badge bg-black/60 text-white border-0
                backdrop-blur-sm text-xs">
                <Icon name="lucide:lock-keyhole" /> Private
              </span>
            </div>
            <div v-if="i.tags?.length" class="absolute bottom-3 left-3 right-3 flex flex-wrap gap-1.5 z-10">
              <button v-for="tag in i.tags" :key="tag" type="button"
                @click.prevent.stop="selectTag(tag)" :class="[
                  'px-2 py-0.5 rounded-full text-[11px] font-medium backdrop-blur-sm border transition cursor-pointer',
                  activeTag === tag
                    ? 'bg-cyan-950/85 text-cyan-300 border-cyan-500/60'
                    : 'bg-black/60 text-white/90 border-white/15 hover:border-cyan-400/60 hover:text-cyan-300'
                ]">
                #{{ tag }}
              </button>
            </div>
          </figure>
          <div class="px-5 pt-1 pb-3 text-center">
            <h2 class="font-semibold group-hover:opacity-85 duration-300">{{ i.name }}</h2>
            <div class="text-xs text-cyan-300 mt-1 group-hover:opacity-90 duration-300">
              <Icon name="lucide:calendar" /> {{ formatDate(i.date) }}
            </div>
          </div>
        </div>
      </NuxtLink>
    </div>
  </div>
  <div v-if="totalPages > 1" class="flex flex-wrap max-w-7xl mx-auto justify-center items-center gap-1 mt-6">
    <button :disabled="page === 1" @click="page--"
      class="px-3 py-1.5 rounded-md text-xs transition text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border border-transparent disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-slate-400">
      « Prev
    </button>
    <button v-for="i in pageNumbers" :key="i" :disabled="i === '...'" @click="typeof i === 'number' ? page = i : null"
      :class="[
        'px-3 py-1.5 rounded-md text-xs transition capitalize',
        page === i
          ? 'bg-slate-800 text-cyan-400 border border-slate-700/50'
          : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border border-transparent cursor-pointer'
      ]">
      {{ i }}
    </button>
    <button :disabled="page === totalPages" @click="page++"
      class="px-3 py-1.5 rounded-md text-xs transition text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border border-transparent disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-slate-400">
      Next »
    </button>
  </div>
</template>
