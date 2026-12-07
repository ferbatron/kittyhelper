import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { WebView } from 'react-native-webview';
import { z } from 'zod';
import { AppError } from '@/core/domain/errors';
import type { Table } from '@/modules/bank-import/domain/bank-event';
import { subscribeWorkbook, type WorkbookJob } from './workbook-bridge';

const messageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ready') }),
  z.object({ type: z.literal('sheets'), names: z.array(z.string()).max(2000) }),
  z.object({ type: z.literal('headers'), headers: z.array(z.string()).max(128) }),
  z.object({
    type: z.literal('rows'),
    rows: z.array(z.array(z.string().max(65536)).max(128)).max(250),
    formulaRows: z.array(z.number()),
  }),
  z.object({ type: z.literal('done') }),
  z.object({ type: z.literal('error'), message: z.string() }),
]);

export function WorkbookHost() {
  const [job, setJob] = useState<WorkbookJob | null>(null);
  const [html, setHtml] = useState('');
  const webView = useRef<WebView<unknown>>(null);
  const table = useRef<Table>({ headers: [], rows: [], formulaRows: [] });
  useEffect(
    () =>
      subscribeWorkbook((next) => {
        table.current = { headers: [], rows: [], formulaRows: [] };
        setJob(next);
      }),
    [],
  );
  useEffect(() => {
    let current = true;
    void (async () => {
      const asset = Asset.fromModule(require('../../../assets/workbook-worker.html'));
      await asset.downloadAsync();
      const content = await new File(asset.localUri!).text();
      if (current) setHtml(content);
    })().catch(() =>
      job?.reject(new AppError('IMPORT_UNSUPPORTED', 'Не удалось загрузить обработчик Excel')),
    );
    return () => {
      current = false;
    };
  }, [job]);
  if (!job || !html) return null;
  const fail = () =>
    job.reject(
      new AppError(
        'IMPORT_UNSUPPORTED',
        'Не удалось обработать Excel. Попробуйте CSV или меньший период',
      ),
    );
  return (
    <View
      style={{ position: 'absolute', width: 1, height: 1, opacity: 0, overflow: 'hidden' }}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <WebView<unknown>
        ref={webView}
        key={job.base64.slice(0, 30)}
        source={{ html }}
        originWhitelist={['about:blank']}
        javaScriptEnabled
        onShouldStartLoadWithRequest={(request) => request.url === 'about:blank'}
        setSupportMultipleWindows={false}
        allowFileAccess={false}
        allowUniversalAccessFromFileURLs={false}
        onError={fail}
        onContentProcessDidTerminate={fail}
        onRenderProcessGone={() => {
          fail();
          return true;
        }}
        onMessage={(event) => {
          try {
            const message = messageSchema.parse(JSON.parse(event.nativeEvent.data));
            switch (message.type) {
              case 'ready':
                webView.current?.injectJavaScript(
                  `window.readWorkbook(${JSON.stringify(job.base64)});true;`,
                );
                break;
              case 'sheets':
                void (async () => {
                  const name =
                    message.names.length === 1
                      ? message.names[0]!
                      : await job.chooseSheet(message.names);
                  if (!job.signal.aborted)
                    webView.current?.injectJavaScript(
                      `window.readSheet(${JSON.stringify(name)});true;`,
                    );
                })().catch(fail);
                break;
              case 'headers':
                table.current.headers = message.headers;
                break;
              case 'rows':
                table.current.rows.push(...message.rows);
                table.current.formulaRows!.push(...message.formulaRows);
                if (table.current.rows.length > 50_000) fail();
                break;
              case 'done':
                job.resolve(table.current);
                break;
              case 'error':
                job.reject(new AppError('IMPORT_UNSUPPORTED', message.message));
                break;
            }
          } catch {
            fail();
          }
        }}
      />
    </View>
  );
}
