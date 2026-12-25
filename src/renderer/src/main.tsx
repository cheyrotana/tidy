import '@fontsource-variable/gabarito'
import '@fontsource/noto-sans-khmer/400.css'
import '@fontsource/noto-sans-khmer/600.css'
import './assets/main.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import Browser from './components/Browser'
import Tooltip from './components/Tooltip'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <Browser />
    <Tooltip />
  </StrictMode>
)
