import world3dStyles from '../escape3d.module.css'

/**
 * 방탈출 몰입형 플레이 화면으로 넘어가는 동안의 로딩 경계.
 * 언블라인드 앱 스켈레톤 대신 회당의 금빛 베일을 그대로 이어받아, 전환 중에도 앱 화면이나 흰 화면이 비치지 않는다.
 */
export default function EscapeThemeLoading() {
  return (
    <div className={world3dStyles.immersiveBoot} data-escape-immersion data-escape-loading>
      <div
        className={`${world3dStyles.arrivalVeil} ${world3dStyles.arrivalVeilHolding}`}
        data-escape-arrival-veil
        data-arrival-state="loading"
        aria-hidden="true"
      >
        <span className={world3dStyles.arrivalCaption}>성경 속으로 들어가는 중…</span>
      </div>
    </div>
  )
}
