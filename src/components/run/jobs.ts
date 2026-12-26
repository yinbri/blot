import { BadgeCheck, Bug, FlaskConical, GitPullRequestArrow, PencilLine, ScanSearch, ShieldCheck, type LucideIcon } from 'lucide-react'
import type { Ink } from '@/editor/colors'
import type { Kind, StageName } from '@/lib/runs'

/** What each job looks like wherever it's named, so you can tell them apart before reading. */
export const JOBS: Record<StageName, { Icon: LucideIcon; ink: Ink; does: string }> = {
  reproduce: { Icon: Bug, ink: 'red', does: 'Shows the problem first' },
  write: { Icon: PencilLine, ink: 'blue', does: 'Changes the code' },
  tests: { Icon: FlaskConical, ink: 'green', does: 'Writes the unit tests' },
  review: { Icon: ScanSearch, ink: 'purple', does: 'Tries to break it' },
  final: { Icon: ShieldCheck, ink: 'yellow', does: 'One last look by a third model' },
  prove: { Icon: BadgeCheck, ink: 'gray', does: 'Runs your check for real' },
  pull: { Icon: GitPullRequestArrow, ink: 'teal', does: 'Compares it with GitHub' },
}
/** A new feature starts with a test, not a bug. */
export const jobLook = (stage: StageName, kind?: Kind) =>
  stage === 'reproduce' && kind === 'feature'
    ? { ...JOBS.reproduce, Icon: FlaskConical, ink: 'green' as const, does: 'Writes a test for the goal' }
    : JOBS[stage]
