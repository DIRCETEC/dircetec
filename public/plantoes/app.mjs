import { clinicKey, money, parseAmount, paymentStatus, readBackup, shiftTime, shortMonth, showDate, summarize, today, validate } from './records.mjs';

const get = (id) => document.getElementById(id);
const storageKey = 'dirce.meus-plantoes.v1';
const month = get('month');
const clinicFilter = get('clinic-filter');
const statusFilter = get('status-filter');
const shiftDialog = get('shift-dialog');
const form = get('shift-form');
const fields = form.elements;
const deleteDialog = get('delete-dialog');
const backupDialog = get('backup-dialog');
const backupFile = get('backup-file');
const labels = { paid: 'Pago', overdue: 'Atrasado', pending: 'Pendente' };
let records = [];
let editingId = null;
let workingStorage = true;
let noticeTimer;

function notice(message, persistent = false) {
  const region = get('notice');
  region.textContent = message;
  clearTimeout(noticeTimer);
  if (!persistent) noticeTimer = setTimeout(() => { region.textContent = ''; }, 4200);
}

function showError(id, message = '') {
  const region = get(id);
  region.textContent = message;
  region.hidden = !message;
}

function readRecords() {
  const stored = localStorage.getItem(storageKey);
  if (stored === null) return [];
  const data = JSON.parse(stored);
  if (!Array.isArray(data) || data.some(validate)) throw new Error('Registros inválidos');
  return data;
}

function refreshStorage() {
  try {
    records = readRecords();
    workingStorage = true;
  } catch {
    workingStorage = false;
    notice('Não foi possível acessar os registros deste navegador.', true);
  }
}

function updateRecords(update) {
  if (!workingStorage) throw new Error('O armazenamento deste navegador está indisponível.');
  try {
    const next = update(readRecords());
    localStorage.setItem(storageKey, JSON.stringify(next));
    records = next;
  } catch {
    throw new Error('Não foi possível salvar os registros. Confira o armazenamento deste navegador.');
  }
}

function applyUpdate(update, eventMessage, errorId) {
  try {
    updateRecords(update);
  } catch (error) {
    if (errorId) showError(errorId, error.message);
    else notice(error.message, true);
    return false;
  }
  render();
  notice(eventMessage);
  return true;
}

function renderClinics() {
  const previous = clinicFilter.value;
  const clinics = new Map(records.map(({ clinic }) => [clinicKey(clinic), clinic]));
  const sorted = [...clinics].sort(([, left], [, right]) => left.localeCompare(right, 'pt-BR'));
  clinicFilter.replaceChildren(new Option('Todas as clínicas', ''));
  get('clinics').replaceChildren();
  for (const [key, name] of sorted) {
    clinicFilter.add(new Option(name, key));
    get('clinics').append(new Option(name, name));
  }
  clinicFilter.value = clinics.has(previous) ? previous : '';
}

function renderSummary(scoped) {
  const { total, received, paidCount } = summarize(scoped);
  const pendingCount = scoped.length - paidCount;
  get('total').textContent = money.format(total / 100);
  get('received').textContent = money.format(received / 100);
  get('outstanding').textContent = money.format((total - received) / 100);
  get('summary-count').textContent = scoped.length === 1 ? '1 plantão' : scoped.length + ' plantões';
  get('received-count').textContent = paidCount === 1 ? '1 pago' : paidCount + ' pagos';
  get('outstanding-count').textContent = pendingCount === 1 ? '1 pendente' : pendingCount + ' pendentes';
}

function renderRow(record, status) {
  const row = get('shift-row').content.cloneNode(true);
  const find = (selector) => row.querySelector(selector);
  find('.day').textContent = record.start.slice(8, 10);
  find('.short-month').textContent = shortMonth(record.start);
  find('.clinic').textContent = record.clinic;
  find('.time-range').textContent = shiftTime(record);
  find('.notes').textContent = record.notes;
  find('.notes').hidden = !record.notes;
  find('.amount').textContent = money.format(record.cents / 100);
  find('.status').textContent = labels[status];
  find('.status').classList.add(status);
  const date = record.paid ? record.paidDate : record.due;
  const dateLabel = record.paid ? 'Pago em ' : 'Previsto para ';
  find('.payment-date').hidden = !date;
  find('.payment-date').textContent = date ? dateLabel + showDate(date) : '';

  const edit = find('.edit');
  edit.setAttribute('aria-label', 'Editar plantão em ' + record.clinic + ' de ' + showDate(record.start));
  edit.addEventListener('click', () => openShift(record));
  const markPaid = find('.mark-paid');
  markPaid.hidden = record.paid;
  markPaid.addEventListener('click', () => {
    const update = (current) => current.map((item) => item.id === record.id && !item.paid
      ? { ...item, paid: true, paidDate: today() }
      : item);
    if (applyUpdate(update, 'Pagamento registrado.')) {
      get('history-list').querySelector('[data-id="' + CSS.escape(record.id) + '"] .edit')?.focus();
    }
  });
  find('.shift').dataset.id = record.id;
  return row;
}

function render() {
  renderClinics();
  get('all-months').setAttribute('aria-pressed', String(!month.value));
  const scoped = records.filter(({ start, clinic }) =>
    (!month.value || start.startsWith(month.value + '-')) &&
    (!clinicFilter.value || clinicKey(clinic) === clinicFilter.value));
  renderSummary(scoped);
  const now = today();
  const visible = scoped.map((record) => ({ record, status: paymentStatus(record, now) }))
    .filter(({ status }) => !statusFilter.value || status === statusFilter.value ||
      (statusFilter.value === 'pending' && status === 'overdue'))
    .sort((left, right) => right.record.start.localeCompare(left.record.start));
  const list = get('history-list');
  list.replaceChildren();
  for (const { record, status } of visible) list.append(renderRow(record, status));
  get('empty').hidden = visible.length > 0;
  get('empty-title').textContent = records.length ? 'Nenhum plantão com esses filtros' : 'Nenhum plantão cadastrado';
  get('empty-text').textContent = records.length ? 'Altere o período, a clínica ou a situação do pagamento.' : 'Cadastre o primeiro plantão para acompanhar o pagamento.';
  get('empty-add').hidden = records.length > 0 || !workingStorage;
  for (const button of document.querySelectorAll('.new-shift')) button.disabled = !workingStorage;
}

function togglePaidDate() {
  get('paid-date-field').hidden = fields.status.value !== 'paid';
}

function openShift(record) {
  editingId = record?.id ?? null;
  form.reset();
  get('form-title').textContent = record ? 'Editar plantão' : 'Novo plantão';
  fields.clinic.value = record?.clinic ?? '';
  fields.start.value = record?.start ?? '';
  fields.end.value = record?.end ?? '';
  fields.amount.value = record ? (record.cents / 100).toFixed(2).replace('.', ',') : '';
  fields.status.value = record?.paid ? 'paid' : 'pending';
  fields.due.value = record?.due ?? '';
  fields.paidDate.value = record?.paidDate ?? '';
  fields.notes.value = record?.notes ?? '';
  get('delete-shift').hidden = !record;
  togglePaidDate();
  showError('form-error');
  shiftDialog.showModal();
  fields.clinic.focus();
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const paid = fields.status.value === 'paid';
  const clinic = fields.clinic.value.trim();
  const record = {
    id: editingId ?? crypto.randomUUID(),
    clinic: records.find((item) => clinicKey(item.clinic) === clinicKey(clinic))?.clinic ?? clinic,
    start: fields.start.value,
    end: fields.end.value,
    cents: parseAmount(fields.amount.value),
    paid,
    due: fields.due.value,
    paidDate: paid ? fields.paidDate.value : '',
    notes: fields.notes.value.trim(),
  };
  const error = validate(record);
  if (error) {
    showError('form-error', error);
    return;
  }
  const updating = Boolean(editingId);
  const update = (current) => [...current.filter(({ id }) => id !== record.id), record];
  if (applyUpdate(update, updating ? 'Plantão atualizado.' : 'Plantão cadastrado.', 'form-error')) {
    if (month.value) month.value = record.start.slice(0, 7);
    if (clinicFilter.value && clinicFilter.value !== clinicKey(record.clinic)) clinicFilter.value = '';
    statusFilter.value = '';
    render();
    shiftDialog.close();
  }
});

get('delete-shift').addEventListener('click', () => {
  const record = records.find(({ id }) => id === editingId);
  if (!record) return;
  get('delete-description').textContent = 'O plantão em ' + record.clinic + ' de ' + showDate(record.start) + ' será removido do histórico.';
  deleteDialog.showModal();
});
get('confirm-delete').addEventListener('click', () => {
  deleteDialog.close();
  if (applyUpdate((current) => current.filter(({ id }) => id !== editingId), 'Plantão excluído.', 'form-error')) shiftDialog.close();
});

get('backup-open').addEventListener('click', () => {
  showError('backup-error');
  backupDialog.showModal();
});
get('backup-export').addEventListener('click', () => {
  const backup = JSON.stringify({ format: 'dirce-plantoes', version: 1, records }, null, 2);
  const url = URL.createObjectURL(new Blob([backup], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'meus-plantoes-' + today() + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
get('backup-import').addEventListener('click', () => backupFile.click());
backupFile.addEventListener('change', async () => {
  const file = backupFile.files[0];
  backupFile.value = '';
  if (!file) return;
  showError('backup-error');
  try {
    if (file.size > 10 * 1024 * 1024) throw new Error('Arquivo muito grande');
    const incoming = readBackup(await file.text());
    let count = 0;
    updateRecords((current) => {
      const existing = new Set(current.map(({ id }) => id));
      const added = incoming.filter(({ id }) => !existing.has(id));
      count = added.length;
      return [...current, ...added];
    });
    render();
    backupDialog.close();
    notice(count ? count + (count === 1 ? ' plantão importado.' : ' plantões importados.') : 'Nenhum registro novo para importar.');
  } catch {
    showError('backup-error', 'Não foi possível importar. Confira se o arquivo é um backup válido do Meus Plantões e se o navegador permite salvar dados.');
  }
});

for (const button of document.querySelectorAll('.new-shift')) button.addEventListener('click', () => openShift());
for (const button of document.querySelectorAll('.close-dialog')) button.addEventListener('click', () => button.closest('dialog').close());
for (const filter of [month, clinicFilter, statusFilter]) filter.addEventListener('change', render);
get('all-months').addEventListener('click', () => {
  month.value = month.value ? '' : today().slice(0, 7);
  render();
});
fields.status.addEventListener('change', togglePaidDate);
window.addEventListener('storage', (event) => {
  if (event.key !== storageKey && event.key !== null) return;
  refreshStorage();
  render();
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });

month.value = today().slice(0, 7);
refreshStorage();
render();
