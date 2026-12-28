'use client'

import { useEffect, useRef, type PointerEvent } from 'react'
import { IDLE_WORLD_JOYSTICK, WORLD_JOYSTICK_RADIUS, worldJoystickInput, type WorldJoystickInput } from '@/lib/worldJoystick'
import styles from './WorldJoystick.module.css'

export function WorldJoystick({ onChange, label = '이동 조이스틱', controlsId }: {
  onChange: (input: WorldJoystickInput) => void
  label?: string
  controlsId?: string
}) {
  const button = useRef<HTMLButtonElement>(null)
  const knob = useRef<HTMLSpanElement>(null)
  const pointer = useRef<number | null>(null)
  const change = useRef(onChange)

  useEffect(() => { change.current = onChange }, [onChange])

  useEffect(() => {
    const control = button.current
    function clear() {
      const active = pointer.current
      if (active === null) return
      pointer.current = null
      if (control?.hasPointerCapture(active)) control.releasePointerCapture(active)
      if (knob.current) knob.current.style.transform = ''
      change.current(IDLE_WORLD_JOYSTICK)
    }
    function visibility() { if (document.hidden) clear() }
    window.addEventListener('blur', clear)
    window.addEventListener('pagehide', clear)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      window.removeEventListener('blur', clear)
      window.removeEventListener('pagehide', clear)
      document.removeEventListener('visibilitychange', visibility)
      clear()
    }
  }, [])

  function move(event: PointerEvent<HTMLButtonElement>, start = false) {
    if (start) {
      if (event.button !== 0 || pointer.current !== null) return
      event.currentTarget.setPointerCapture(event.pointerId)
      pointer.current = event.pointerId
    }
    if (pointer.current !== event.pointerId) return
    const rect = event.currentTarget.getBoundingClientRect()
    const radius = rect.width * WORLD_JOYSTICK_RADIUS
    const { x, z } = worldJoystickInput(event.clientX - rect.left - rect.width / 2, event.clientY - rect.top - rect.height / 2, radius)
    change.current({ x, z })
    if (knob.current) knob.current.style.transform = `translate(${x * radius}px, ${-z * radius}px)`
  }

  function release(event: PointerEvent<HTMLButtonElement>) {
    if (pointer.current !== event.pointerId) return
    pointer.current = null
    if (knob.current) knob.current.style.transform = ''
    change.current(IDLE_WORLD_JOYSTICK)
  }

  return <button
    ref={button} className={styles.joystick} type="button" draggable={false} aria-label={label}
    aria-controls={controlsId} title="조이스틱 또는 방향키로 이동" onPointerDown={(e) => move(e, true)}
    onPointerMove={move} onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}
  >
    <svg className={styles.directions} viewBox="0 0 80 80" aria-hidden="true">
      <path d="m35 12 5-5 5 5m23 23 5 5-5 5m-23 23-5 5-5-5M12 45l-5-5 5-5" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
    <span className={styles.knob} ref={knob} aria-hidden="true" />
  </button>
}
