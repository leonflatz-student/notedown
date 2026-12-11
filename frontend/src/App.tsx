import AdminPage from './pages/AdminPage/AdminPage'
import CanvasPage from './pages/CanvasPage/CanvasPage'

export default function App() {
  return location.pathname.startsWith('/admin') ? <AdminPage /> : <CanvasPage />
}
