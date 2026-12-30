import '@mantine/core/styles.css'
import '@mantine/notifications/styles.css'
import 'mantine-datatable/styles.css'
import { createTheme, MantineProvider, type MantineColorsTuple } from '@mantine/core'
import { ModalsProvider } from '@mantine/modals'
import { Notifications } from '@mantine/notifications'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import { App } from './App.tsx'

// Ungli ki syahi wala baingani: kisi bade dal ka rang nahi
const ink: MantineColorsTuple = ['#f4f0fa', '#e4dbf2', '#c8b6e4', '#aa8fd6', '#906ec9', '#7f58c1', '#6a43ad', '#4a2c82', '#3e256d', '#2f1b54']

const theme = createTheme({
  primaryColor: 'ink',
  primaryShade: { light: 7, dark: 5 },
  colors: { ink },
  fontFamily: '"Segoe UI", "Nirmala UI", system-ui, sans-serif',
  headings: { fontWeight: '650' },
  defaultRadius: 'md',
  cursorType: 'pointer',
  components: { Badge: { styles: { root: { textTransform: 'none' } } } },
})

createRoot(document.getElementById('root')!).render(
  <MantineProvider theme={theme} defaultColorScheme="auto">
    <ModalsProvider labels={{ confirm: 'Haan', cancel: 'Nahi' }}>
      <Notifications position="top-right" />
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </ModalsProvider>
  </MantineProvider>,
)
