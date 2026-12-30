import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import App from './app/App'
import ErrorBoundary from './shared/components/ErrorBoundary'
import { AuthProvider } from './shared/auth/AuthContext'
import 'antd/dist/reset.css'
import './styles/enterprise-blue.css'

const themeConfig = {
  token: {
    colorPrimary: '#2053E9',
    colorInfo: '#2053E9',
    colorLink: '#2053E9',
    colorLinkHover: '#1745D1',
    colorText: '#152641',
    colorTextHeading: '#152641',
    colorTextSecondary: '#66758F',
    colorBgLayout: '#F2F5F9',
    colorBorder: '#D8E1EE',
    colorBorderSecondary: '#E5EBF3',
    borderRadius: 10,
    borderRadiusLG: 16,
    controlHeight: 40,
    fontFamily: 'Inter, "HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif',
  },
  components: {
    Button: {
      fontWeight: 600,
      primaryShadow: '0 6px 16px rgba(32, 83, 233, 0.18)',
      defaultShadow: 'none',
      dangerShadow: 'none',
    },
    Card: {
      paddingLG: 24,
    },
    Menu: {
      itemBg: 'transparent',
      itemSelectedColor: '#2053E9',
      itemSelectedBg: 'transparent',
      itemHoverColor: '#2053E9',
      horizontalItemSelectedColor: '#2053E9',
      fontSize: 15,
    },
    Input: {
      activeBorderColor: '#2053E9',
      hoverBorderColor: '#7A9AF7',
      activeShadow: '0 0 0 3px rgba(32, 83, 233, 0.12)',
    },
    Table: {
      headerBg: '#F7F9FC',
      headerColor: '#66758F',
      headerSplitColor: 'transparent',
      borderColor: '#EDF1F7',
      rowHoverBg: '#F8FAFF',
    },
  },
}

// 页面里仍有静态 message 调用；holderRender 让这些提示也继承蓝白主题。
ConfigProvider.config({
  holderRender: (children) => (
    <ConfigProvider locale={zhCN} theme={themeConfig}>
      {children}
    </ConfigProvider>
  ),
})

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: false },
  },
})

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ConfigProvider locale={zhCN} theme={themeConfig}>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <AuthProvider>
            <ErrorBoundary>
              <App />
            </ErrorBoundary>
          </AuthProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </ConfigProvider>
  </React.StrictMode>,
)
