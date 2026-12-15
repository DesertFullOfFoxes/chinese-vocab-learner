import fs from 'node:fs'
import path from 'node:path'

/**
 * Next.js Turbopack creates relative symlinks inside `.next/standalone/.next/node_modules/*`
 * for serverExternalPackages (pino, graphql, file-type, pino-pretty). On Windows, those
 * symlinks have backslash targets (e.g. `..\..\node_modules\pino`) which break when zipped
 * into `lambda.zip` and unpacked on Linux AWS Lambda.
 *
 * Replace any symlink inside `.next/standalone` with a real copy of its target so the
 * deployment archive contains zero platform-specific symlinks.
 */
const standaloneDir = path.resolve(process.cwd(), '.next', 'standalone')

function dereferenceSymlinks(dir) {
  let replaced = 0
  if (!fs.existsSync(dir)) return replaced

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isSymbolicLink()) {
      const target = fs.realpathSync(fullPath)
      fs.rmSync(fullPath, { recursive: true, force: true })
      fs.cpSync(target, fullPath, { recursive: true, dereference: true })
      replaced++
    } else if (entry.isDirectory()) {
      replaced += dereferenceSymlinks(fullPath)
    }
  }
  return replaced
}

const count = dereferenceSymlinks(standaloneDir)
console.log(`[fix-standalone-symlinks] Materialized ${count} symlink(s) in .next/standalone`)
