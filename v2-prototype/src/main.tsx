import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { VocabApp } from './components/VocabApp'
import './styles/tokens.css'
import './styles/app.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <VocabApp />
  </StrictMode>,
)
