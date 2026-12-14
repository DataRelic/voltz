import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import './styles.css'
import './css/map.css'
import './css/panels.css'
import './css/timeline.css'
import './css/dialog.css'
import './css/responsive.css'
import './css/reductions.css'
import './css/explanation.css'
import './css/share.css'
import './css/history.css'

// Remove only the two display preferences saved by earlier versions. Storage
// may be disabled, and other apps may share this origin.
try {
  localStorage.removeItem('voltz-tour')
  localStorage.removeItem('voltz-motion')
} catch {
  // No storage access is required to use Voltz.
}

// All Voltz deep links use the fragment. Discard incoming tracking parameters.
if (location.search) history.replaceState(null, '', location.pathname + location.hash)

function mount() {
  const root = createRoot(document.getElementById('root')!)
  root.render(<App />)
  // Don't leave a bill or a half-entered search in a frozen copy of this page.
  window.addEventListener('pagehide', () => root.unmount(), { once: true })
}
mount()
window.addEventListener('pageshow', (event) => {
  if (event.persisted) mount()
})
