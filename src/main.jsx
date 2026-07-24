import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import './index.css'
import App from './App.jsx'
import CanvasPage from './pages/CanvasPage.jsx'
import WorkflowPage from './pages/WorkflowPage.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<App />} />
        <Route path="/canvas" element={<CanvasPage />} />
        <Route path="/workflow" element={<WorkflowPage />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
)
