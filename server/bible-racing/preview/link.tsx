import type { AnchorHTMLAttributes } from 'react'

// The preview does not bundle the Next router, app layout, or site routes.
export default function PreviewLink(props: AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a {...props} />
}
