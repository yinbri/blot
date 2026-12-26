import type { LucideIcon } from 'lucide-react'

/**
 * Adapted from ObsidianUI's Discover Button (MIT, github.com/Atharvsinh-codez/ObsidianUI).
 * Recoloured to the app's two tones and sized down; the filling pill is theirs.
 */
export function DiscoverButton({ label, Icon, onClick }: { label: string; Icon: LucideIcon; onClick: () => void }) {
  return (
    <button type="button" className="discover" onClick={onClick}>
      <span className="discover-fill" aria-hidden />
      <span className="discover-icon" aria-hidden>
        <Icon />
      </span>
      <span className="discover-text">{label}</span>
    </button>
  )
}
