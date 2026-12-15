import { serveBlogSitemap } from '../../blog/sitemap.xml'

export default defineEventHandler(event => serveBlogSitemap(event, 'en'))
