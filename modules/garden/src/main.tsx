import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import './index.css'

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  // 不用 StrictMode：R3F 场景与全屏视图在 dev 下会被双挂载/双测量，
  // 首次切 Contact 实测多出 200–500ms 长帧；生产构建本来也只挂一次。
  <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <App />
  </BrowserRouter>,
)