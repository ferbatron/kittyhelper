/* Runs in an isolated, offline WebView JS runtime, never in the RN UI/JS runtime. */
(function () {
  const send = (message) => window.ReactNativeWebView.postMessage(JSON.stringify(message));
  let workbook;
  window.readWorkbook = function (base64) {
    try {
      workbook = XLSX.read(base64, {
        type: 'base64',
        cellFormula: true,
        cellHTML: false,
        cellNF: false,
        dense: true,
      });
      send({ type: 'sheets', names: workbook.SheetNames });
    } catch (_) {
      send({ type: 'error', message: 'Не удалось прочитать Excel-файл' });
    }
  };
  window.readSheet = function (name) {
    try {
      const sheet = workbook.Sheets[name];
      const range = XLSX.utils.decode_range(sheet['!ref'] || 'A1');
      if (range.e.r - range.s.r > 50000 || range.e.c - range.s.c >= 128)
        throw new Error('Таблица превышает лимит 50 000 строк / 128 колонок');
      const date1904 = !!(
        workbook.Workbook &&
        workbook.Workbook.WBProps &&
        workbook.Workbook.WBProps.date1904
      );
      const getCell = (r, c) =>
        sheet['!data'] ? (sheet['!data'][r] || [])[c] : sheet[XLSX.utils.encode_cell({ r, c })];
      const headers = [];
      for (let c = range.s.c; c <= range.e.c; c++)
        headers.push(String((getCell(range.s.r, c) || {}).v || ''));
      send({ type: 'headers', headers });
      let chunk = [];
      let formulaRows = [];
      for (let r = range.s.r + 1; r <= range.e.r; r++) {
        const row = [];
        let formula = false;
        for (let c = range.s.c; c <= range.e.c; c++) {
          const cell = getCell(r, c) || {};
          let value = cell.v == null ? '' : cell.v;
          if (cell.f) formula = true;
          if (typeof value === 'number' && /дата|date/i.test(headers[c - range.s.c])) {
            const date = XLSX.SSF.parse_date_code(value, { date1904 });
            if (date)
              value =
                String(date.d).padStart(2, '0') +
                '.' +
                String(date.m).padStart(2, '0') +
                '.' +
                date.y +
                (date.H || date.M || date.S
                  ? ' ' +
                    String(date.H).padStart(2, '0') +
                    ':' +
                    String(date.M).padStart(2, '0') +
                    ':' +
                    String(date.S).padStart(2, '0')
                  : '');
          }
          value = String(value);
          if (value.length > 65536) throw new Error('Слишком длинная ячейка');
          row.push(value);
        }
        chunk.push(row);
        if (formula) formulaRows.push(r - range.s.r - 1);
        if (chunk.length === 250) {
          send({ type: 'rows', rows: chunk, formulaRows });
          chunk = [];
          formulaRows = [];
        }
      }
      if (chunk.length) send({ type: 'rows', rows: chunk, formulaRows });
      workbook = null;
      send({ type: 'done' });
    } catch (error) {
      send({ type: 'error', message: error.message || 'Не удалось прочитать таблицу' });
    }
  };
  send({ type: 'ready' });
})();
