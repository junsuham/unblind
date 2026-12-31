type UnblindWordmarkProps = {
  /**
   * `bar` sits inside the floating header capsule; `compact` shares the capsule
   * with a page title; `hero` leads the login screen.
   */
  size?: 'bar' | 'compact' | 'hero'
  /** Accessible name. Omit it when a surrounding link already carries its own label. */
  label?: string
  className?: string
}

/**
 * Flat, solid-ink UNBLIND wordmark rendered as real type in the 2027 Regular serif
 * wordmark stack (see .ub-wordmark in globals.css, +0.05em tracking).
 * The relief PNGs rely on soft alpha, which reads as hollow metal once filtered
 * for dark mode; text stays crisp at every density and follows --ub-text-primary.
 */
export function UnblindWordmark({ size = 'bar', label, className = '' }: UnblindWordmarkProps) {
  const accessibility = label
    ? { role: 'img' as const, 'aria-label': label }
    : { 'aria-hidden': true as const }

  return (
    <span
      {...accessibility}
      className={`ub-wordmark ub-wordmark--${size}${className ? ` ${className}` : ''}`}
    >
      UNBLIND
    </span>
  )
}
