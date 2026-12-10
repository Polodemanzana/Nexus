import { cn } from '@/lib/utils';
import type { CompanionAvatar as AvatarId } from '@/types';

/**
 * The companion's visual representation. Four shapes share one brass-and-forest
 * palette so the companion reads as part of the library, not as a sci-fi toy.
 * Pure SVG: no image asset, no canvas, and it follows the theme tokens.
 */
export type CompanionState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'celebrating';

export function CompanionAvatar({
  avatar,
  size = 40,
  animated = true,
  state = 'idle',
  className,
  label,
}: {
  avatar: AvatarId;
  size?: number;
  animated?: boolean;
  state?: CompanionState;
  className?: string;
  label?: string;
}) {
  const stroke = 'var(--accent)';
  const soft = 'var(--accent-soft)';
  const green = 'var(--success)';

  return (
    <span
      className={cn(
        'companion-avatar relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full',
        'border border-[color-mix(in_srgb,var(--accent)_38%,var(--border))]',
        'bg-[radial-gradient(120%_120%_at_30%_20%,color-mix(in_srgb,var(--accent)_18%,var(--surface)),var(--surface-2))]',
        animated && `companion-state-${state}`,
        !animated && 'companion-still',
        className,
      )}
      style={{ width: size, height: size }}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <span className="companion-halo pointer-events-none absolute inset-0 rounded-full shadow-[inset_0_0_14px_-4px_color-mix(in_srgb,var(--accent)_70%,transparent)]" />
      <svg viewBox="0 0 48 48" width={size} height={size} fill="none" aria-hidden="true">
        {avatar === 'orbe' ? (
          <>
            <circle cx="24" cy="24" r="9.5" fill={soft} fillOpacity="0.5" stroke={stroke} strokeWidth="1.1" />
            <circle cx="24" cy="24" r="15.5" stroke={stroke} strokeOpacity="0.35" strokeWidth="0.8" strokeDasharray="2 4" />
            <g className="companion-ring">
              <circle cx="24" cy="8.5" r="1.7" fill={green} />
              <circle cx="37" cy="30" r="1.2" fill={stroke} fillOpacity="0.7" />
            </g>
            <circle cx="24" cy="24" r="2.1" fill={green} fillOpacity="0.85" />
          </>
        ) : null}

        {avatar === 'fragmento' ? (
          <>
            <g stroke={stroke} strokeWidth="1.1" strokeLinejoin="round">
              <path d="M24 9 L31 21 L24 26 Z" fill={soft} fillOpacity="0.55" />
              <path d="M32.5 26.5 L39 37 L26.5 33 Z" fill={soft} fillOpacity="0.32" />
              <path d="M9.5 26 L22 22.5 L17 36 Z" fill={soft} fillOpacity="0.32" />
            </g>
            <g className="animus-node">
              <circle cx="24" cy="24" r="1.8" fill={green} />
              <circle cx="31" cy="21" r="0.9" fill={green} fillOpacity="0.6" />
            </g>
          </>
        ) : null}

        {avatar === 'brujula' ? (
          <>
            <circle cx="24" cy="24" r="14.5" stroke={stroke} strokeOpacity="0.55" strokeWidth="0.9" />
            <circle cx="24" cy="24" r="10.5" stroke={stroke} strokeOpacity="0.22" strokeWidth="0.8" />
            <g stroke={stroke} strokeOpacity="0.5" strokeWidth="0.8">
              <path d="M24 6.5 V9.5 M24 38.5 V41.5 M6.5 24 H9.5 M38.5 24 H41.5" />
            </g>
            <path d="M24 13 L28.5 24 L24 35 L19.5 24 Z" fill={soft} fillOpacity="0.5" stroke={stroke} strokeWidth="1" />
            <circle cx="24" cy="24" r="2" fill={green} />
          </>
        ) : null}

        {avatar === 'pluma' ? (
          <>
            <path
              d="M14 34 C17 20 25 11 36 10 C36 22 29 31 17 35 Z"
              fill={soft}
              fillOpacity="0.45"
              stroke={stroke}
              strokeWidth="1.05"
              strokeLinejoin="round"
            />
            <path d="M15 35 C20 27 26 21 33 16" stroke={stroke} strokeOpacity="0.55" strokeWidth="0.9" />
            <path d="M11 39 H25" stroke={green} strokeWidth="1.3" strokeLinecap="round" />
            <g className="animus-node">
              <circle cx="36" cy="10" r="1.6" fill={green} />
            </g>
          </>
        ) : null}
      </svg>
    </span>
  );
}
