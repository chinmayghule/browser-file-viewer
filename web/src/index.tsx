/* @refresh reload */
import { render } from '@solidjs/web'
import './styles/tailwind.css'
import './fonts.css'
import './styles/tokens.css'
import './styles/layout.css'
import './styles/sidebar.css'
import './styles/tabs.css'
import './styles/editor.css'
import './styles/markdown.css'
import './styles/overlay.css'
import App from './App.tsx'

const root = document.getElementById('root')

render(() => <App />, root!)
