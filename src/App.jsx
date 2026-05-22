import { BrowserRouter, NavLink, Route, Routes } from 'react-router-dom'
import BulkGenerate from './pages/BulkGenerate.jsx'
import CertificateEdit from './pages/CertificateEdit.jsx'
import './App.css'

export default function App() {
  return (
    <BrowserRouter>
      <div className="app-shell">
        <nav className="app-nav">
          <NavLink end className={({ isActive }) => `app-nav-link${isActive ? ' active' : ''}`} to="/">
            Ko‘plab yaratish
          </NavLink>
          <NavLink
            className={({ isActive }) => `app-nav-link${isActive ? ' active' : ''}`}
            to="/tahrir"
          >
            Tahrir
          </NavLink>
        </nav>

        <Routes>
          <Route path="/" element={<BulkGenerate />} />
          <Route path="/tahrir" element={<CertificateEdit />} />
        </Routes>
      </div>
    </BrowserRouter>
  )
}
