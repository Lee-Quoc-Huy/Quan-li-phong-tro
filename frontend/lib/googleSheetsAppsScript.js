const WLDT_TABS = [
  { key: 'rooms', name: 'WLDT · Phòng', color: '#05644e',
    headers: ['Dãy trọ', 'Phòng', 'Trạng thái', 'Diện tích (m²)', 'Giá thuê (đ/tháng)', 'ID phòng'],
    numbers: [4], money: [5] },
  { key: 'tenants', name: 'WLDT · Khách đang thuê', color: '#0e7490',
    headers: ['Dãy trọ', 'Phòng', 'Họ tên', 'Số điện thoại', 'Ngày sinh', 'Số CCCD', 'ID khách thuê'],
    dates: [5] },
  { key: 'contracts', name: 'WLDT · Hợp đồng', color: '#4338ca',
    headers: ['Dãy trọ', 'Phòng', 'Số hợp đồng', 'Khách thuê', 'Trạng thái', 'Bắt đầu', 'Kết thúc', 'Giá thuê (đ/tháng)', 'Tiền cọc (đ)', 'ID hợp đồng'],
    dates: [6, 7], money: [8, 9] },
  { key: 'invoices', name: 'WLDT · Hóa đơn', color: '#9a3412',
    headers: ['Dãy trọ', 'Phòng', 'Kỳ hóa đơn', 'Trạng thái', 'Điện (kWh)', 'Tiền điện (đ)', 'Nước (m³)', 'Tiền nước (đ)', 'Tổng tiền (đ)', 'Ngày lập', 'ID hóa đơn'],
    numbers: [5, 7], money: [6, 8, 9], dates: [10] }
];

function doPost(e) {
  const reply = (data) => ContentService.createTextOutput(JSON.stringify({ version: 1, ...data }))
    .setMimeType(ContentService.MimeType.JSON);
  const lock = LockService.getScriptLock();
  try {
    const { action, key, owner, tables } = JSON.parse(e.postData.contents);
    const config = PropertiesService.getScriptProperties();
    const expected = config.getProperty('WLDT_KEY');
    const sheetId = config.getProperty('WLDT_SHEET_ID');
    if (!expected || !sheetId || expected !== key || !owner) return reply({ ok: false, code: 'ACCESS' });
    if (!['ping', 'connect', 'sync'].includes(action)) return reply({ ok: false, code: 'ACTION' });
    lock.waitLock(10000);
    const linked = config.getProperty('WLDT_OWNER');
    if ((linked && linked !== owner) || (action === 'sync' && !linked)) return reply({ ok: false, code: 'ACCESS' });
    const book = SpreadsheetApp.openById(sheetId);
    const spreadsheetUrl = 'https://docs.google.com/spreadsheets/d/' + book.getId() + '/edit';
    const existing = WLDT_TABS.map(tab => book.getSheetByName(tab.name));
    if (existing.some(sheet => sheet && !sheet.getDeveloperMetadata().some(meta => meta.getKey() === 'WLDT_EXPORT'))) {
      return reply({ ok: false, code: 'TAB_EXISTS' });
    }
    if (action === 'connect' && !linked) config.setProperty('WLDT_OWNER', owner);
    if (action === 'sync') {
      if (WLDT_TABS.some(tab => !Array.isArray(tables?.[tab.key]) ||
        tables[tab.key].some(row => !Array.isArray(row) ||
          (row.length !== tab.headers.length && !(tab.key === 'tenants' && row.length === 5))))) {
        return reply({ ok: false, code: 'DATA' });
      }
      WLDT_TABS.forEach((tab, index) => {
        const sheet = existing[index] || book.insertSheet(tab.name);
        if (!existing[index]) sheet.addDeveloperMetadata('WLDT_EXPORT', '1');
        const rows = tab.key === 'tenants'
          ? tables.tenants.map(row => row.length === 5 ? [...row.slice(0, 4), '', '', row[4]] : row)
          : tables[tab.key];
        writeWldtTab(sheet, tab, rows, book.getSpreadsheetTimeZone());
      });
      SpreadsheetApp.flush();
    }
    return reply({ ok: true, spreadsheetUrl, tenantProfileColumns: 2 });
  } catch (error) {
    return reply({ ok: false, code: 'SCRIPT' });
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

function writeWldtTab(sheet, tab, rows, timezone) {
  const columns = tab.headers.length;
  const grid = [tab.headers, ...rows.map(row => row.map((value, index) => {
    if (typeof value !== 'string') return value ?? '';
    if (tab.dates?.includes(index + 1) && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return Utilities.parseDate(value, timezone, 'yyyy-MM-dd');
    }
    return /^[=+\-@']/.test(value) ? "'" + value : value;
  }))];
  const previousLength = sheet.getLastRow();
  const neededRows = Math.max(grid.length, 2);
  if (sheet.getMaxRows() < neededRows) sheet.insertRowsAfter(sheet.getMaxRows(), neededRows - sheet.getMaxRows());
  if (sheet.getMaxColumns() < columns) sheet.insertColumnsAfter(sheet.getMaxColumns(), columns - sheet.getMaxColumns());

  const filter = sheet.getFilter();
  const visibleRows = sheet.getMaxRows();
  const oldFilterRange = filter?.getRange();
  const previousWidth = oldFilterRange?.getNumColumns() ?? 0;
  const updateHeaders = !previousLength || (tab.key === 'tenants' && sheet.getRange(1, 5).getValue() !== 'Ngày sinh');
  if (!filter || oldFilterRange.getNumRows() !== visibleRows || previousWidth !== columns) {
    const criteria = filter ? Array.from({ length: Math.min(columns, previousWidth) }, (_, i) =>
      i === 4 && updateHeaders && tab.key === 'tenants' && previousWidth === 5
        ? null : filter.getColumnFilterCriteria(i + 1)) : [];
    filter?.remove();
    const nextFilter = sheet.getRange(1, 1, visibleRows, columns).createFilter();
    criteria.forEach((criterion, i) => { if (criterion) nextFilter.setColumnFilterCriteria(i + 1, criterion); });
  }
  const dataRows = Math.max(neededRows - 1, previousLength - 1);
  sheet.getRange(2, 1, dataRows, columns).setNumberFormat('@');
  for (const col of tab.numbers || []) sheet.getRange(2, col, dataRows, 1).setNumberFormat('#,##0.##');
  for (const col of tab.money || []) sheet.getRange(2, col, dataRows, 1).setNumberFormat('#,##0 "₫"');
  for (const col of tab.dates || []) sheet.getRange(2, col, dataRows, 1).setNumberFormat('dd/mm/yyyy');

  sheet.getRange(1, 1, grid.length, columns).setValues(grid);
  if (previousLength > grid.length) sheet.getRange(grid.length + 1, 1, previousLength - grid.length, columns).clearContent();
  if (updateHeaders) {
    sheet.setFrozenRows(1);
    sheet.setTabColor(tab.color);
    sheet.getRange(1, 1, 1, columns).setBackground(tab.color).setFontColor('#ffffff').setFontWeight('bold').setWrap(true);
    sheet.setRowHeight(1, 40);
    sheet.setColumnWidths(1, columns, 145);
    sheet.setColumnWidth(1, 205);
    if (tab.key === 'tenants') {
      sheet.setColumnWidth(3, 210);
      sheet.showColumns(5, 2);
    }
    sheet.hideColumns(columns);
  }
}
