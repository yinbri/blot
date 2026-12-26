import { FolderCode, GitBranch, MonitorDown } from 'lucide-react'
import { useEffect } from 'react'
import { ACCESS } from '@/components/run/menus'
import { Brand } from '@/components/Brand'
import { desktop } from '@/lib/desktop'
import { lastSetup, modelName, pickCode, refreshCode, useRuns } from '@/lib/runs'

/** Where a plan's steps are built: the code folder, its branch, and that each step gets a copy of its own. */
export function Where() {
  const code = useRuns((s) => s.code)
  useEffect(refreshCode, [])
  if (!desktop)
    return (
      <p className="where">
        <span className="chip">
          <MonitorDown /> Agents build the steps in the desktop app
        </span>
      </p>
    )
  if (!code?.here)
    return (
      <p className="where">
        <button className="chip press" onClick={() => void pickCode()}>
          <FolderCode /> Pick a code folder
        </button>
      </p>
    )
  return (
    <p className="where">
      <button className="chip press" title={`${code.dir}. Press to pick another folder.`} onClick={() => void pickCode()}>
        <FolderCode /> <code>{code.name}</code>
      </button>
      {code.branch && (
        <span className="chip" title="The branch each step starts from and is merged into">
          <GitBranch /> <code>{code.branch}</code>
        </span>
      )}
      <span className="chip" title="Your own files aren’t touched until you merge">
        Each step in a copy of its own
      </span>
    </p>
  )
}

/** Who would do a step, from how the last one was set up. Pressing any of them opens the setup. */
export function Usual({ onOpen }: { onOpen: () => void }) {
  const agents = useRuns((s) => s.agents)
  const { jobs, access } = lastSetup()
  if (!jobs) return null
  const how = ACCESS.find((a) => a.id === (access ?? 'auto'))!
  return (
    <>
      <button className="chip press" title="Who writes it" onClick={onOpen}>
        <Brand id={jobs.write.provider} size={14} /> {modelName(agents, jobs.write)}
      </button>
      {jobs.tests && (
        <button className="chip press" title="Who tests it" onClick={onOpen}>
          <Brand id={jobs.tests.provider} size={14} /> Tests: {modelName(agents, jobs.tests)}
        </button>
      )}
      <button className="chip press" title="How agents work" onClick={onOpen}>
        <how.Icon /> {how.name}
      </button>
    </>
  )
}
