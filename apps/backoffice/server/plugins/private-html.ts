export default defineNitroPlugin((nitro) => {
  nitro.hooks.hook('render:response', (response) => {
    response.headers ||= {}
    response.headers['cache-control'] = 'no-store'
    response.headers['x-robots-tag'] = 'noindex, nofollow'
  })
})
