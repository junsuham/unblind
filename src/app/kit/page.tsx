import type { Metadata } from 'next'
import Link from 'next/link'
import { SystemIcon } from '@/app/components/ui/SystemIcon'
import PublicKitTools from './PublicKitTools'
import styles from './public-kit.module.css'

export const metadata: Metadata = {
  title: '모임 KIT | UNBLIND',
  description: '청년부 모임을 위한 랜덤 미션, 팀 편성, 타이머. 로그인 없이 바로 써보세요.',
  alternates: { canonical: 'https://unbd.vercel.app/kit' },
  openGraph: {
    title: '모임 KIT | UNBLIND',
    description: '미션 하나 뽑고, 팀을 나누고, 모임을 시작하세요.',
    url: 'https://unbd.vercel.app/kit',
  },
}

export default function PublicKitPage() {
  return (
    <main className={styles.page}>
      <div className={styles.wrap}>
        <header className={styles.hero}>
          <p className={styles.wordmark}>UNBLIND</p>
          <h1>모임 KIT</h1>
          <p className={styles.intro}>미션 하나 뽑고, 모임을 시작해요.</p>
          <nav className={styles.shortcuts} aria-label="모임 도구 바로가기">
            <a href="#mission">미션 뽑기</a>
            <a href="#teams">팀 편성</a>
            <a href="#timer">타이머</a>
          </nav>
        </header>
        <PublicKitTools />
        <section className={styles.host} aria-labelledby="kit-host-title">
          <span className={styles.iconChip}><SystemIcon name="people" size={21} /></span>
          <div className={styles.hostCopy}>
            <h2 id="kit-host-title">친구들과 같은 방에서</h2>
            <p>방을 만드는 진행자만 로그인해요. 친구에게 보낸 초대 링크는 가입 없이 열려요.</p>
          </div>
          <Link href="/recreation/mission" className={styles.hostLink} prefetch={false}>
            미션방 만들기 <SystemIcon name="next" size={16} />
          </Link>
        </section>
      </div>
    </main>
  )
}
