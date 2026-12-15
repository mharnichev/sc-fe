import { utimes } from 'node:fs/promises'
import { blogLastModifiedHeader, getBlogSitemapPageMetadata } from './data/pageMetadata'
import { postMetadata, blogPostLastmod, isIndexableBlogPost } from './data/postMetadata'
import { publicI18n } from '../../i18n.config'
import { blogMetaDescription } from './utils/blogSeo'

declare const process: {
  env: Record<string, string | undefined>
}

const siteUrl = process.env.NUXT_PUBLIC_BLOG_SITE_URL || process.env.NUXT_PUBLIC_SITE_URL || 'https://soulcuts.com.ua/blog'
const socialImageUrl = new URL('/blog/og-default.webp', siteUrl).toString()
const defaultSocialDescription = blogMetaDescription('Stories about barbering, community, and Ukrainian culture from Soul Cuts.')
const isProduction = process.env.NODE_ENV === 'production'
const developmentApiBase = 'http://localhost:8000/api/v1'
const productionApiBase = 'https://api.soulcuts.com.ua/api/v1'
const defaultApiBase = isProduction ? productionApiBase : developmentApiBase
const sharedUtilsPath = new URL('../../packages/shared-utils/src/index.ts', import.meta.url).pathname

const normalizeApiBase = (value: string) => {
  const trimmed = value.trim()

  if (!trimmed) return defaultApiBase

  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//')) {
      throw new Error('NUXT_PUBLIC_API_BASE must not be a protocol-relative URL')
    }

    return trimmed.replace(/\/+$/, '') || '/'
  }

  const url = new URL(trimmed)

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('NUXT_PUBLIC_API_BASE must use http, https, or a same-origin path')
  }

  if (url.username || url.password || url.search || url.hash) {
    throw new Error('NUXT_PUBLIC_API_BASE must not include credentials, query, or hash')
  }

  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`
}

const serverApiBase = normalizeApiBase(process.env.NUXT_API_BASE || defaultApiBase)
const apiBase = normalizeApiBase(process.env.NUXT_PUBLIC_API_BASE || defaultApiBase)
const originFromUrl = (value: string) => {
  try {
    return new URL(value).origin
  }
  catch {
    return ''
  }
}

const apiOrigin = originFromUrl(apiBase)
const blogPublicFontsPath = new URL('./public/fonts', import.meta.url).pathname
// The archive includes CMS posts. Only the build-owned documents are immutable until the next build.
const staticPages = getBlogSitemapPageMetadata().filter(page => page.path !== '/posts')
const staticPosts = Object.values(postMetadata).flatMap(post => {
  const lastmod = blogPostLastmod(post)
  return isIndexableBlogPost(post) && lastmod ? [{ path: `/posts/${post.slug}`, lastmod }] : []
})
const staticRevisions = new Map<string, string>()
for (const { path, lastmod } of [...staticPages, ...staticPosts]) {
  staticRevisions.set('/blog' + path, lastmod)
  staticRevisions.set('/en/blog' + path, lastmod)
}
const uniqueSources = (...sources: string[]) => [...new Set(sources.filter(Boolean))]
const googleScriptSources = [
  'https://www.googletagmanager.com',
  'https://googletagmanager.com',
  'https://tagmanager.google.com',
  'https://www.google-analytics.com',
  'https://ssl.google-analytics.com',
]
const googleImageSources = [
  'https://www.googletagmanager.com',
  'https://googletagmanager.com',
  'https://tagmanager.google.com',
  'https://www.google-analytics.com',
  'https://ssl.google-analytics.com',
  'https://stats.g.doubleclick.net',
]
const googleConnectSources = [
  'https://www.googletagmanager.com',
  'https://googletagmanager.com',
  'https://tagmanager.google.com',
  'https://www.google-analytics.com',
  'https://*.google-analytics.com',
  'https://ssl.google-analytics.com',
  'https://analytics.google.com',
  'https://www.google.com',
  'https://stats.g.doubleclick.net',
]

const contentSecurityPolicy = [
  `default-src 'self'`,
  `base-uri 'self'`,
  `object-src 'none'`,
  `frame-ancestors 'none'`,
  `form-action 'self'`,
  `script-src ${uniqueSources("'self'", "'unsafe-inline'", ...googleScriptSources).join(' ')}`,
  `script-src-elem ${uniqueSources("'self'", "'unsafe-inline'", ...googleScriptSources).join(' ')}`,
  `style-src 'self' 'unsafe-inline'`,
  `img-src ${uniqueSources("'self'", 'data:', 'blob:', 'https:', ...googleImageSources).join(' ')}`,
  `font-src 'self' data:`,
  `connect-src ${uniqueSources(
    "'self'",
    apiOrigin,
    ...googleConnectSources,
    ...(isProduction ? [] : ['http://localhost:*', 'http://127.0.0.1:*', 'ws://localhost:*', 'ws://127.0.0.1:*']),
  ).join(' ')}`,
  `media-src 'self' https:`,
  `worker-src 'self' blob:`,
  `manifest-src 'self'`,
].join('; ')

const securityHeaders = {
  'Content-Security-Policy': contentSecurityPolicy,
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': [
    'accelerometer=()',
    'autoplay=()',
    'camera=()',
    'display-capture=()',
    'encrypted-media=()',
    'fullscreen=(self)',
    'geolocation=()',
    'gyroscope=()',
    'magnetometer=()',
    'microphone=()',
    'payment=()',
    'usb=()',
  ].join(', '),
}

const immutableAssetHeaders = {
  ...securityHeaders,
  'Cache-Control': 'public, max-age=31536000, immutable',
}

const editorialPageHeaders = {
  ...securityHeaders,
  'Cache-Control': 'private, no-cache',
}

export default defineNuxtConfig({
  devtools: { enabled: false },
  compatibilityDate: '2026-05-08',
  ssr: true,
  hooks: {
    'pages:extend': (pages) => {
      for (const page of pages) {
        page.path = page.path === '/' ? '/blog' : `/blog${page.path}`
      }
    },
  },
  nitro: {
    prerender: {
      crawlLinks: false,
      failOnError: true,
      routes: [...staticRevisions.keys()],
    },
    hooks: {
      async 'prerender:route'(route) {
        const lastmod = staticRevisions.get(route.route)
        if (!lastmod || !route.fileName?.endsWith('.html')) return
        const timestamp = new Date(lastmod)
        const output = new URL(`.output/public/${route.fileName.replace(/^\/+/, '')}`, import.meta.url)
        await utimes(output, timestamp, timestamp)
      },
    },
    publicAssets: [
      {
        dir: blogPublicFontsPath,
        baseURL: '/blog/fonts',
        maxAge: 60 * 60 * 24 * 365,
      },
    ],
    externals: {
      inline: [
        'vue',
        '@vue/compiler-core',
        '@vue/compiler-dom',
        '@vue/compiler-ssr',
        '@vue/reactivity',
        '@vue/runtime-core',
        '@vue/runtime-dom',
        '@vue/server-renderer',
        '@vue/shared',
        'estree-walker',
        'unhead',
      ],
    },
  },
  modules: ['@nuxtjs/tailwindcss', '@nuxtjs/i18n'],
  i18n: { ...publicI18n },
  css: [
    '~/assets/css/animations/reveal.css',
    '~/assets/css/main.css',
    '~/assets/css/typography.css',
  ],
  components: [
    {
      path: '~/components',
      pathPrefix: false,
    },
  ],
  runtimeConfig: {
    apiBase: serverApiBase,
    public: {
      siteUrl,
      apiBase,
    },
  },
  routeRules: {
    ...Object.fromEntries([...staticRevisions].map(([path, date]) => [path, {
      headers: {
        ...securityHeaders,
        'Cache-Control': 'public, no-cache',
        'Last-Modified': blogLastModifiedHeader(date),
      },
    }])),
    '/blog/posts': { headers: editorialPageHeaders },
    '/blog/posts/**': { headers: editorialPageHeaders },
    '/en/blog/posts': { headers: editorialPageHeaders },
    '/en/blog/posts/**': { headers: editorialPageHeaders },
    '/blog/newsletter/unsubscribe': {
      headers: {
        ...securityHeaders,
        'Cache-Control': 'private, no-store',
        'Referrer-Policy': 'no-referrer',
      },
    },
    '/**': {
      headers: securityHeaders,
    },
    '/blog/_nuxt/**': {
      headers: immutableAssetHeaders,
    },
    '/blog/fonts/**': {
      headers: immutableAssetHeaders,
    },
  },
  typescript: {
    strict: true,
    // Vue SFCs are checked by the Golar lint script.
    typeCheck: false,
  },
  alias: {
    '@shared-utils': sharedUtilsPath,
  },
  app: {
    baseURL: '/',
    buildAssetsDir: '/blog/_nuxt/',
    head: {
      titleTemplate: '%s | Soulcuts Journal',
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        { property: 'og:site_name', content: 'Soulcuts Journal' },
        { property: 'og:type', content: 'website' },
        { property: 'og:title', content: 'Soulcuts Journal' },
        { property: 'og:description', content: defaultSocialDescription },
        { property: 'og:image', content: socialImageUrl },
        { name: 'twitter:card', content: 'summary_large_image' },
        { name: 'twitter:title', content: 'Soulcuts Journal' },
        { name: 'twitter:description', content: defaultSocialDescription },
        { name: 'twitter:image', content: socialImageUrl },
      ],
    },
  },
})
