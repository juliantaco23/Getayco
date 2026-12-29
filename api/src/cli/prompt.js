const ESCAPE_SEQUENCE = new RegExp(
  `${String.fromCharCode(27)}\\[[0-9;]*[A-Za-z]`,
  'gu',
);

function readRawLine(input, output, promptText, { hidden }) {
  return new Promise((resolve, reject) => {
    output.write(promptText);
    let value = '';
    const wasRaw = input.isRaw;

    const cleanup = () => {
      input.off('data', onData);
      input.setRawMode(Boolean(wasRaw));
      input.pause();
    };

    const onData = (chunk) => {
      const text = String(chunk).replace(ESCAPE_SEQUENCE, '');
      for (const char of text) {
        if (char === '\u0003') {
          cleanup();
          output.write('\n');
          reject(new Error('Cancelado.'));
          return;
        }
        if (char === '\r' || char === '\n') {
          cleanup();
          output.write('\n');
          resolve(value);
          return;
        }
        if (char === '\u007f' || char === '\b') {
          if (value.length > 0) {
            value = value.slice(0, -1);
            if (!hidden) {
              output.write('\b \b');
            }
          }
          continue;
        }
        if (char >= ' ') {
          value += char;
          if (!hidden) {
            output.write(char);
          }
        }
      }
    };

    input.setRawMode(true);
    input.resume();
    input.setEncoding('utf8');
    input.on('data', onData);
  });
}

export function createPrompter({ input = process.stdin, output = process.stdout } = {}) {
  if (!input.isTTY) {
    throw new Error('Este comando requiere una terminal interactiva.');
  }

  return {
    ask(text) {
      return readRawLine(input, output, text, { hidden: false }).then((value) => value.trim());
    },
    askHidden(text) {
      return readRawLine(input, output, text, { hidden: true });
    },
  };
}
