import 'server-only'

import { createHash } from 'node:crypto'

// This tag only detects a stale tab after an account change. It is not a
// credential. Identity and membership always come from the authenticated request.
export function worldViewer(userId: string): string {
  return createHash('sha256').update('bible-world:viewer:v1:').update(userId).digest('base64url')
}

export function matchesWorldViewer(request: Request, userId: string): boolean {
  const tag = request.headers.get('X-World-Viewer')
  // Keep installed clients from before the viewer header working.
  return tag === null || tag === worldViewer(userId)
}
