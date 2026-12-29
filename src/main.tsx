import '@fontsource-variable/noto-sans'
import '@fontsource-variable/inter'
import '@fontsource-variable/inter/wght-italic.css'
import '@fontsource-variable/source-serif-4'
import '@fontsource-variable/source-serif-4/wght-italic.css'
import '@fontsource-variable/geist-mono'
import './styles.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { desktop } from './lib/desktop'
import { openAfter } from './components/Dashboard'
import { load, project } from './lib/store'

if (desktop) document.documentElement.dataset.desktop = desktop.platform
await load()
// A jump from the dashboard into another project ends here, once that project is loaded.
if (project) openAfter(project.token)
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
