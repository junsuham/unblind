import { AppShell } from '@/app/components/ui/AppShell'
import { InstallExperience } from './InstallExperience'

export const metadata = {
  title: '앱 설치 | 언블라인드',
  description: '언블라인드를 iPhone과 Android 홈 화면에 앱처럼 설치하는 방법',
}

export default function InstallPage() {
  return (
    <AppShell>
      <InstallExperience />
    </AppShell>
  )
}
