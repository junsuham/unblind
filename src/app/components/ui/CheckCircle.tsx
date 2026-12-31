type CheckCircleProps = {
  checked: boolean
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

/** Token-driven circular check mark shared by onboarding and signup forms. */
export function CheckCircle({ checked, size = 'md', className = '' }: CheckCircleProps) {
  const dimension = size === 'sm' ? 'h-5 w-5' : size === 'lg' ? 'h-[30px] w-[30px]' : 'h-6 w-6'
  const glyph = size === 'sm' ? 11 : size === 'lg' ? 16 : 14

  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-full ${dimension} ${
        checked
          ? 'bg-[var(--ub-color-brand)] text-[var(--ub-color-brand-ink)]'
          : 'border-[1.5px] border-[var(--ub-control-border)] bg-[var(--ub-surface-card-strong)] text-transparent'
      } ${className}`}
    >
      <svg width={glyph} height={glyph} viewBox="0 0 14 14" aria-hidden="true">
        <path
          d="M3 7.1 5.6 9.7 11 4.3"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  )
}
