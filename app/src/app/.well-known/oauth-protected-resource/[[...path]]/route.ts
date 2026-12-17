import config from '@payload-config'
import { oauthProtectedResourceHandler } from '@payloadcms/plugin-mcp'

export const dynamic = 'force-dynamic'

export const GET = oauthProtectedResourceHandler({ config })
