export class CsvValidationError extends Error {
  constructor(message, { file, row, issues } = {}) {
    super(message);
    this.name = 'CsvValidationError';
    this.file = file;
    this.row = row;
    this.issues = issues;
  }
}

export function decodeCsvBuffer(buffer) {
  const hasUtf8Bom =
    buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf;
  const body = hasUtf8Bom ? buffer.subarray(3) : buffer;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(body);
  } catch {
    return new TextDecoder('windows-1252').decode(body);
  }
}

export function detectDelimiter(text) {
  let semicolons = 0;
  let commas = 0;
  let inQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (character === '"') {
      if (inQuotes && text[index + 1] === '"') {
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes && (character === '\r' || character === '\n')) {
      break;
    } else if (!inQuotes && character === ';') {
      semicolons += 1;
    } else if (!inQuotes && character === ',') {
      commas += 1;
    }
  }

  return semicolons > commas ? ';' : ',';
}

export function parseCsv(text, delimiter = ',') {
  if (typeof text !== 'string') {
    throw new TypeError('El contenido CSV debe ser texto.');
  }
  if (delimiter !== ',' && delimiter !== ';') {
    throw new TypeError('El separador CSV debe ser coma o punto y coma.');
  }

  const input = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let rowNumber = 1;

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
        throw new Error(
          `CSV inválido: fila ${rowNumber}: comillas sin escapar dentro de un campo.`,
        );
      }
      inQuotes = true;
    } else if (character === delimiter) {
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
        rowNumber += 1;
      }
      row = [];
    } else {
      field += character;
    }
  }

  if (inQuotes) {
    throw new Error(`CSV inválido: fila ${rowNumber}: comillas sin cerrar.`);
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (!(row.length === 1 && row[0] === '')) {
      rows.push(row);
    }
  }

  return rows;
}
