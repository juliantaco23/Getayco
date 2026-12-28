export function parseCsv(text) {
  if (typeof text !== 'string') {
    throw new TypeError('El contenido CSV debe ser texto.');
  }

  const input = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];

    if (inQuotes) {
      if (character === '"') {
        if (input[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += character;
      }
    } else if (character === '"') {
      if (field.length > 0) {
        throw new Error('CSV inválido: comillas sin escapar dentro de un campo.');
      }
      inQuotes = true;
    } else if (character === ',') {
      row.push(field);
      field = '';
    } else if (character === '\r' || character === '\n') {
      if (character === '\r' && input[index + 1] === '\n') {
        index += 1;
      }
      row.push(field);
      field = '';
      if (!(row.length === 1 && row[0] === '')) {
        rows.push(row);
      }
      row = [];
    } else {
      field += character;
    }
  }

  if (inQuotes) {
    throw new Error('CSV inválido: comillas sin cerrar.');
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (!(row.length === 1 && row[0] === '')) {
      rows.push(row);
    }
  }

  return rows;
}

export function parseCsvWithHeader(text, expectedColumns) {
  const rows = parseCsv(text);

  if (rows.length === 0) {
    throw new Error('CSV inválido: falta la fila de encabezados.');
  }

  const header = rows[0];
  const matchesHeader =
    header.length === expectedColumns.length &&
    expectedColumns.every((column, index) => header[index] === column);

  if (!matchesHeader) {
    throw new Error(`CSV inválido: se esperaban las columnas ${expectedColumns.join(', ')}.`);
  }

  return rows.slice(1).map((row, index) => {
    if (row.length !== expectedColumns.length) {
      throw new Error(
        `CSV inválido: la fila ${index + 2} tiene ${row.length} columnas y se esperaban ${expectedColumns.length}.`,
      );
    }

    const record = {};
    expectedColumns.forEach((column, columnIndex) => {
      record[column] = row[columnIndex];
    });
    return record;
  });
}
