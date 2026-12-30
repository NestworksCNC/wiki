import { App, ConfigProvider } from 'antd';
import zh from 'antd/locale/zh_CN';
import en from 'antd/locale/en_US';
import 'overlayscrollbars/overlayscrollbars.css';
import '@/styles/fonts.less';
import SupportChat from '@/components/SupportChat';
import { getAppLocale } from '@/locales/appLocale';

export default function Chat() {
  return (
    <ConfigProvider locale={getAppLocale() === 'zh-CN' ? zh : en}
      theme={{ token: { colorPrimary: '#017b44', zIndexPopupBase: 2300 } }}>
      <App>
        <SupportChat />
      </App>
    </ConfigProvider>
  );
}
