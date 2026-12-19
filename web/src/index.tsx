/* @refresh reload */
import { render } from '@solidjs/web'
import './styles/tailwind.css'
import './fonts.css'
import './styles/tokens.css'
import './styles/motion.css'
import './styles/markdown.css'
import './styles/overlay.css'
import './styles/viewer.css'
import App from './App.tsx'

const root = document.getElementById('root')

render(() => <App />, root!)
