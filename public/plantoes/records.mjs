const timeZone = 'America/Sao_Paulo';
const localDate = new Intl.DateTimeFormat('en-CA', { timeZone, dateStyle: 'short' });
const monthLabel = new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: 'UTC' });

export const today = () => localDate.format(new Date());
export const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const clinicKey = (name) => name.toLocaleLowerCase('pt-BR');
export const showDate = (date) => date.slice(0, 10).split('-').reverse().join('/');
export const shortMonth = (date) => monthLabel.format(new Date(date + 'Z')).replace('.', '');

export function parseAmount(value) {
  const input = value.trim();
  const brazilian = /^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/;
  const decimal = /^\d+\.\d{1,2}$/;
  if (!brazilian.test(input) && !decimal.test(input)) return NaN;
  const normalized = decimal.test(input) ? input : input.replaceAll('.', '').replace(',', '.');
  const [whole, fraction = ''] = normalized.split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}

function isValidDate(value, hasTime = false) {
  const pattern = hasTime ? /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/ : /^\d{4}-\d{2}-\d{2}$/;
  if (typeof value !== 'string' || !pattern.test(value) || value.startsWith('0000')) return false;
  const date = new Date(hasTime ? value + 'Z' : value + 'T00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, value.length) === value;
}

export function validate(record) {
  if (!record || typeof record !== 'object' || typeof record.id !== 'string' || !record.id || record.id.length > 100) {
    return 'O identificador do plantão é inválido.';
  }
  if (typeof record.clinic !== 'string' || !record.clinic.trim() || record.clinic.length > 100) return 'Informe o nome da clínica.';
  if (!isValidDate(record.start, true) || !isValidDate(record.end, true) || record.end <= record.start) {
    return 'O fim precisa ser depois do início. Se o plantão virou a madrugada, selecione a data seguinte no fim.';
  }
  if (!Number.isInteger(record.cents) || record.cents < 0 || record.cents > 999999999) return 'Informe um valor entre R$ 0,00 e R$ 9.999.999,99.';
  if (typeof record.paid !== 'boolean' || (record.due !== '' && !isValidDate(record.due))) return 'Verifique a previsão de pagamento.';
  if ((!record.paid && record.paidDate !== '') || (record.paidDate !== '' && !isValidDate(record.paidDate))) return 'Verifique a data do pagamento.';
  if (typeof record.notes !== 'string' || record.notes.length > 1000) return 'Use até 1.000 caracteres nas observações.';
  return '';
}

export function paymentStatus(record, date) {
  if (record.paid) return 'paid';
  return record.due && record.due < date ? 'overdue' : 'pending';
}

export function summarize(records) {
  return records.reduce((summary, record) => {
    summary.total += record.cents;
    if (record.paid) {
      summary.received += record.cents;
      summary.paidCount++;
    }
    return summary;
  }, { total: 0, received: 0, paidCount: 0 });
}

export function shiftTime({ start, end }) {
  const minutes = (Date.parse(end + 'Z') - Date.parse(start + 'Z')) / 60_000;
  const hours = Math.floor(minutes / 60);
  const duration = [hours ? hours + 'h' : '', minutes % 60 ? minutes % 60 + 'min' : ''].filter(Boolean).join(' ');
  const finish = start.slice(0, 10) === end.slice(0, 10) ? end.slice(11) : showDate(end) + ' ' + end.slice(11);
  return showDate(start) + ' · ' + start.slice(11) + ' às ' + finish + ' · ' + duration;
}

export function readBackup(input) {
  const data = JSON.parse(input);
  if (data?.format !== 'dirce-plantoes' || data.version !== 1 || !Array.isArray(data.records) || data.records.some(validate)) {
    throw new Error('Formato de backup inválido.');
  }
  const ids = new Set(data.records.map(({ id }) => id));
  if (ids.size !== data.records.length) throw new Error('Backup contém plantões duplicados.');
  return data.records;
}
