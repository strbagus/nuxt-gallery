<script setup lang="ts">
const requestUrl = useRequestURL()
const defaultOgImage = `${requestUrl.origin}/og-image.webp`

useHead({
  htmlAttrs: {
    lang: 'en',
    'data-theme': 'dark',
    class: 'dark'
  },
  link: [
    { rel: 'icon', type: 'image/png', href: '/favicon/favicon-96x96.png', sizes: '96x96' },
    { rel: 'icon', type: 'image/svg+xml', href: '/favicon/favicon.svg' },
    { rel: 'shortcut icon', href: '/favicon/favicon.ico' },
    { rel: 'apple-touch-icon', sizes: '180x180', href: '/favicon/apple-touch-icon.png' },
    { rel: 'manifest', href: '/favicon/site.webmanifest' }
  ]
})

useSeoMeta({
  titleTemplate: (titleChunk) => (titleChunk ? `${titleChunk} | Lens of Moments` : 'Lens of Moments — Digital Photo Archive'),
  description: 'A structured digital archive documenting visual fragments, workspaces, and cultural heritage in high fidelity.',
  ogSiteName: 'Lens of Moments',
  ogType: 'website',
  ogImage: defaultOgImage,
  twitterCard: 'summary_large_image',
  twitterImage: defaultOgImage
})
</script>

<template>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
  <ConfirmDialog />
  <ToastContainer />
</template>
