import { NavigationContainer } from '@react-navigation/native'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import { useEffect, useState } from 'react'
import { AppState, StatusBar, Text, View } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { sync } from './src/net.ts'
import { Call } from './src/screens/Call.tsx'
import { Chat } from './src/screens/Chat.tsx'
import { Home } from './src/screens/Home.tsx'
import { Login } from './src/screens/Login.tsx'
import { getState, openStore, useStore } from './src/store.ts'
import { tr } from './src/strings.ts'
import { C } from './src/ui.tsx'

type Screens = { Home: undefined; Call: undefined; Chat: undefined; Relogin: undefined }
const Stack = createNativeStackNavigator<Screens>()
const HOUR = 3600_000

export default function App() {
  const [ready, setReady] = useState<boolean | string>(false)
  useEffect(() => {
    // App itni jaldi khulti hai ki logo dikhta hi nahi, isliye splash kam se kam 1 second
    Promise.all([openStore(), new Promise<void>(r => setTimeout(() => r(), 1000))]).then(() => (setReady(true), void sync()), e => setReady(String(e)))
    const sub = AppState.addEventListener('change', s => {
      if (s === 'active' && getState().device && Date.now() - getState().syncedAt > HOUR) void sync()
    })
    return () => sub.remove()
  }, [])
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />
      {/* false: abhi khul rahi hai, peeche native splash dikhta rahe */}
      {ready === true ? <Main /> : ready && <View style={{ flex: 1, justifyContent: 'center', padding: 24, backgroundColor: C.bg }}><Text style={{ color: C.red }}>{ready}</Text></View>}
    </SafeAreaProvider>
  )
}

function Main() {
  const { profiles, lang } = useStore()
  if (!profiles.length) return <Login />
  return (
    <NavigationContainer>
      <Stack.Navigator screenOptions={{ headerTintColor: C.ink, headerTitleStyle: { color: C.text }, headerShadowVisible: false, headerStyle: { backgroundColor: C.bg } }}>
        <Stack.Screen name="Home" options={{ headerShown: false }}>{({ navigation }) => <Home go={to => navigation.navigate(to)} />}</Stack.Screen>
        <Stack.Screen name="Call" options={{ headerShown: false }}>{({ navigation }) => <Call leave={to => (to === 'Chat' ? navigation.replace('Chat') : navigation.popTo('Home'))} />}</Stack.Screen>
        <Stack.Screen name="Chat" component={Chat} options={{ title: tr('appName', lang) }} />
        <Stack.Screen name="Relogin" options={{ title: tr('relogin', lang) }}>{({ navigation }) => <Login adding onDone={() => navigation.goBack()} />}</Stack.Screen>
      </Stack.Navigator>
    </NavigationContainer>
  )
}
