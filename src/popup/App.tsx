/**
 * Главный компонент попапа
 * Оригинал: DUsI-l_A.js → функция E()
 * Отображает кнопки быстрых действий расширения
 */
import React, { useState, useEffect } from 'react';
import { APP_CONFIG } from '@/shared/utils/constants';
import { ExtensionMessage, RuntimeContext } from '@/shared/enums';
// TODO: Импортировать из components после деобфускации
// import { Flex, Logo, AlertMessage, Button, Icons } from '@/components/ui';
// import { analytics } from '@/shared/api/evirma';

/** Проверяет, принадлежит ли URL сайту wildberries.ru */
const isWildberriesUrl = (url: string = ''): boolean => {
  try {
    const urlObj = new URL(url);
    return urlObj.hostname === APP_CONFIG.wb.hostname || urlObj.hostname.endsWith(`.${APP_CONFIG.wb.hostname}`);
  } catch {
    return false;
  }
};

export function App() {
  const [isNonWbPage, setIsNonWbPage] = useState(true);
  const [isReady, setIsReady] = useState(false);

  /** Отправляет сообщение активной вкладке и закрывает попап */
  const sendActionToActiveTab = async (action: string) => {
    const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (activeTab.id) {
      await chrome.tabs.sendMessage(activeTab.id, {
        source: RuntimeContext.PopUp,
        action,
      });
      // Закрыть попап
      chrome.extension.getViews({ type: 'popup' })?.[0]?.close();
    }
  };

  /** Открывает модальное окно ввода API-ключа на странице CMP, или сначала переходит на CMP */
  const handleApiKeyClick = async () => {
    const [cmpTab] = await chrome.tabs.query({
      url: ['https://cmp.wildberries.ru/*', 'https://cmp-new.wildberries.ru/*'],
      active: true,
      lastFocusedWindow: true,
    });

    if (cmpTab) {
      await sendActionToActiveTab(ExtensionMessage.WbApiTokenModalShow);
    } else {
      await chrome.tabs.create({
        url: `${APP_CONFIG.wb.cmpServiceBaseUrl}${APP_CONFIG.outRoute.cmpOpenApiModal}`,
        active: true,
      });
    }
  };

  useEffect(() => {
    (async () => {
      const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      if (activeTab.url) {
        setIsNonWbPage(!isWildberriesUrl(activeTab.url));
        setIsReady(true);
      }
    })();
    // TODO: analytics.pageView('popup'); // аналитика просмотра страницы попапа
  }, []);

  return (
    <div style={{ width: isNonWbPage && isReady ? 410 : 340, padding: 16 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, alignItems: 'center' }}>
        {/* TODO: Заменить на компонент Logo */}
        <h2 style={{ fontSize: '2em' }}>EVIRMA 2</h2>

        {isNonWbPage && isReady && (
          <div style={{ padding: 12, background: '#fff3cd', borderRadius: 8, textAlign: 'center' }}>
            <strong>Работает только на сайтах {APP_CONFIG.wb.name}</strong>
            <p>Перейдите на {APP_CONFIG.wb.name}, чтобы воспользоваться функционалом плагина</p>
          </div>
        )}

        <button
          onClick={() => sendActionToActiveTab(ExtensionMessage.WbWarehouseAnalyzeModalShow)}
          disabled={isNonWbPage}
          style={{ width: '100%', padding: '10px 16px', cursor: isNonWbPage ? 'not-allowed' : 'pointer' }}
        >
          Анализ работы складов
        </button>

        <button
          onClick={() => sendActionToActiveTab(ExtensionMessage.WbMinusPhraseModalShow)}
          disabled={isNonWbPage}
          style={{ width: '100%', padding: '10px 16px', cursor: isNonWbPage ? 'not-allowed' : 'pointer' }}
        >
          Подбор ключевых фраз
        </button>

        <button
          onClick={handleApiKeyClick}
          disabled={isNonWbPage}
          style={{ width: '100%', padding: '10px 16px', cursor: isNonWbPage ? 'not-allowed' : 'pointer' }}
        >
          Добавить / изменить API ключ
        </button>
      </div>
    </div>
  );
}
