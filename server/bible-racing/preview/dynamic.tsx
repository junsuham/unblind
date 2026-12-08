import { lazy, Suspense, type ComponentType } from 'react'

export default function previewDynamic<Props extends object>(
  load: () => Promise<{default: ComponentType<Props>}>,
  options?: {ssr?: boolean; loading?: ComponentType},
) {
  const Content = lazy(load)
  const Loading = options?.loading
  return function DeferredComponent(props: Props) {
    return <Suspense fallback={Loading ? <Loading /> : null}><Content {...props} /></Suspense>
  }
}
